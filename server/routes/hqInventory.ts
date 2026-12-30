import { Response } from 'express';
import { dbQuery } from '../db.js';
import { AuthenticatedRequest, authenticateToken, requireRole } from '../middleware/auth.js';
import { shopTax } from '../pricing.js';
import { GST_RATES, GstStatus } from '../../shared/gst.js';
import { rupeesToPaise, saleProblem } from '../../shared/pricing.js';
import { broadcastEvent } from '../events.js';
import { createRouter, HttpError, sendError, text } from '../http.js';
import { CATEGORIES, UNITS, isCountedUnit, orderableQuantity, roundQty, stockStatus } from '../../shared/rules.js';

const router = createRouter();

const MATERIAL_SELECT = `
  SELECT m.*, ci.physical_quantity, ci.reserved_quantity, ci.updated_at as stock_updated_at,
         (SELECT sm.created_at FROM hq_stock_movements sm WHERE sm.material_id = m.id ORDER BY sm.created_at DESC, sm.id DESC LIMIT 1) as last_change_at,
         (SELECT sm.responsible_account FROM hq_stock_movements sm WHERE sm.material_id = m.id ORDER BY sm.created_at DESC, sm.id DESC LIMIT 1) as last_change_by
  FROM hq_materials m
  JOIN central_inventory ci ON ci.material_id = m.id
`;

type Viewer = 'ADMIN' | 'OWN' | 'CUSTOMER';

/** Shape a row for the API. Branches never see cost, physical or reserved figures, and only customers see prices. */
export function presentMaterial(row: any, viewer: Viewer, gstStatus: GstStatus) {
  const { internal_cost, physical_quantity, reserved_quantity, stock_updated_at, created_at, price_paise, gst_rate, hsn_code, last_change_at, last_change_by, ...rest } = row;
  const isAdmin = viewer === 'ADMIN';
  const available = Math.max(0, roundQty(Number(physical_quantity) - Number(reserved_quantity)));
  return {
    ...rest,
    updated_at: stock_updated_at,
    available_quantity: available,
    orderable_quantity: orderableQuantity(available, Number(row.quantity_increment)),
    stock_status: stockStatus(available, Number(row.low_stock_threshold), Number(row.quantity_increment)),
    ...(viewer !== 'OWN' && {
      price_paise,
      gst_rate: isAdmin || gstStatus === 'REGULAR' ? gst_rate : null,
      sale_problem: saleProblem(row, gstStatus),
    }),
    ...(isAdmin && {
      hsn_code,
      internal_cost: Number(internal_cost || 0),
      physical_quantity: Number(physical_quantity),
      reserved_quantity: Number(reserved_quantity),
      last_change_at,
      last_change_by,
    }),
  };
}

const loadMaterial = async (id: number) => presentMaterial(await dbQuery.get(`${MATERIAL_SELECT} WHERE m.id = ?`, [id]), 'ADMIN', (await shopTax()).gst_status);

// GET shared central inventory (Role-filtered: BRANCH never sees internal_cost)
router.get('/', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const { category, search, available_only, sort } = req.query;
  const isAdmin = req.user!.role === 'ADMIN';
  const viewer: Viewer = isAdmin ? 'ADMIN' : req.user!.branch_ownership === 'CUSTOMER' ? 'CUSTOMER' : 'OWN';
  const { gst_status } = await shopTax();

  let sql = `${MATERIAL_SELECT} WHERE 1=1`;
  const params: any[] = [];

  if (!isAdmin) sql += ` AND m.is_active = 1`;
  if (category && category !== 'all') {
    sql += ` AND m.category = ?`;
    params.push(String(category));
  }
  if (typeof search === 'string' && search.trim()) {
    sql += ` AND (m.name LIKE ? OR m.sku LIKE ? OR m.category LIKE ?)`;
    const term = `%${search.trim()}%`;
    params.push(term, term, term);
  }
  sql += ` ORDER BY m.name COLLATE NOCASE ASC`;

  let rows = (await dbQuery.all(sql, params)).map((r) => presentMaterial(r, viewer, gst_status));
  if (available_only === 'true') rows = rows.filter((r) => r.orderable_quantity > 0);
  if (sort === 'low_first') rows.sort((a, b) => a.available_quantity - b.available_quantity);
  if (sort === 'high_first') rows.sort((a, b) => b.available_quantity - a.available_quantity);
  return res.json(rows);
});

// GET append-only stock movement history (Admin Only)
router.get('/movements', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  const { type, material_id, search } = req.query;
  let sql = `
    SELECT sm.*, m.name as material_name, m.sku, m.unit, m.image_path,
           b.branch_code, b.name as branch_name,
           o.order_number
    FROM hq_stock_movements sm
    JOIN hq_materials m ON sm.material_id = m.id
    LEFT JOIN hq_branches b ON sm.branch_id = b.id
    LEFT JOIN hq_orders o ON sm.order_id = o.id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (type && type !== 'all') {
    sql += ` AND sm.transaction_type = ?`;
    params.push(String(type));
  }
  if (material_id && material_id !== 'all') {
    sql += ` AND sm.material_id = ?`;
    params.push(Number(material_id));
  }
  if (typeof search === 'string' && search.trim()) {
    sql += ` AND (m.name LIKE ? OR m.sku LIKE ? OR o.order_number LIKE ? OR b.name LIKE ? OR b.branch_code LIKE ?)`;
    const t = `%${search.trim()}%`;
    params.push(t, t, t, t, t);
  }

  sql += ` ORDER BY sm.created_at DESC, sm.id DESC LIMIT 500`;
  return res.json(await dbQuery.all(sql, params));
});

function readNumber(value: unknown, label: string, opts: { min: number; exclusive?: boolean }): number {
  const n = typeof value === 'string' && !value.trim() ? NaN : Number(value);
  if (!Number.isFinite(n) || n < opts.min || (opts.exclusive && n <= opts.min)) {
    throw new HttpError(400, `${label} must be a number ${opts.exclusive ? 'greater than' : 'of at least'} ${opts.min}.`);
  }
  return roundQty(n);
}

function requireWhole(qty: number, unit: string, label: string) {
  if (isCountedUnit(unit) && !Number.isInteger(qty)) {
    throw new HttpError(400, `${label} must be a whole number, because this material is counted in ${unit.toLowerCase()}.`);
  }
}

/** Blank clears it, so an item can go back to "not priced". Not supplied keeps what is saved. */
function readSelling(body: any, existing?: any) {
  const supplied = (key: string) => body[key] !== undefined;
  const blank = (key: string) => body[key] === null || text(body[key]) === '';

  let price: number | null = existing?.price_paise ?? null;
  if (supplied('selling_price')) {
    price = blank('selling_price') ? null : rupeesToPaise(body.selling_price);
    if (price === null && !blank('selling_price')) {
      throw new HttpError(400, 'Selling price must be more than ₹0, with at most two decimals. Leave it blank if there is no price yet.');
    }
  }
  let rate: number | null = existing?.gst_rate ?? null;
  if (supplied('gst_rate')) {
    rate = blank('gst_rate') ? null : Number(body.gst_rate);
    if (rate !== null && rate !== existing?.gst_rate && !(GST_RATES as readonly number[]).includes(rate)) {
      throw new HttpError(400, `GST rate must be one of ${GST_RATES.join('%, ')}%.`);
    }
  }
  let hsn: string = existing?.hsn_code ?? '';
  if (supplied('hsn_code')) {
    hsn = text(body.hsn_code);
    if (hsn && !/^(\d{4}|\d{6}|\d{8})$/.test(hsn)) throw new HttpError(400, 'HSN code must be 4, 6 or 8 digits.');
  }
  return { price, rate, hsn };
}

/** Validate create/edit input. On edit, anything not supplied keeps its existing value. */
function readMaterial(body: any, existing?: any) {
  const pick = (key: string, fallback: unknown) => (body[key] !== undefined ? body[key] : existing ? existing[key] : fallback);
  const name = text(pick('name', ''));
  const category = text(pick('category', ''));
  const unit = text(pick('unit', ''));

  if (!name) throw new HttpError(400, 'Ingredient name is required.');
  // An existing material may carry an older category or unit; only new values are restricted
  if (category !== existing?.category && !(CATEGORIES as readonly string[]).includes(category)) {
    throw new HttpError(400, 'Please choose a valid category.');
  }
  if (unit !== existing?.unit && !(UNITS as readonly string[]).includes(unit)) {
    throw new HttpError(400, 'Please choose a valid measurement unit.');
  }

  const step = readNumber(pick('quantity_increment', 1), 'Order step', { min: 0, exclusive: true });
  requireWhole(step, unit, 'Order step');

  return {
    ...readSelling(body, existing),
    name,
    category,
    unit,
    step,
    description: text(pick('description', '')),
    image: text(pick('image_path', '')) || '/assets/premix.jpg',
    threshold: readNumber(pick('low_stock_threshold', 5), 'Low-stock threshold', { min: 0 }),
    cost: readNumber(pick('internal_cost', 0) ?? 0, 'Internal cost', { min: 0 }),
  };
}

async function nextSku(): Promise<string> {
  let n = Number((await dbQuery.get(`SELECT COALESCE(MAX(id), 0) as m FROM hq_materials`))?.m || 0) + 1;
  while (await dbQuery.get(`SELECT id FROM hq_materials WHERE sku = ?`, [`MAT-${String(n).padStart(3, '0')}`])) n++;
  return `MAT-${String(n).padStart(3, '0')}`;
}

/** Change physical stock and write the matching ledger row. */
async function changePhysical(matId: number, delta: number, type: 'Stock added' | 'Stock adjusted', actor: string, reason: string) {
  const mat = await dbQuery.get(`${MATERIAL_SELECT} WHERE m.id = ?`, [matId]);
  if (!mat) throw new HttpError(404, 'Material not found');
  requireWhole(delta, mat.unit, 'Quantity');

  const prevPhys = Number(mat.physical_quantity);
  const reserved = Number(mat.reserved_quantity);
  const nextPhys = roundQty(prevPhys + delta);

  if (nextPhys < 0) {
    throw new HttpError(409, `You can't remove more than the ${prevPhys} ${mat.unit} in the warehouse.`);
  }
  if (nextPhys < reserved) {
    throw new HttpError(
      409,
      `${reserved} ${mat.unit} are reserved for open orders, so stock can't go below that. Reject an order first to free some up.`
    );
  }

  await dbQuery.run(`UPDATE central_inventory SET physical_quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`, [nextPhys, matId]);
  await dbQuery.run(
    `INSERT INTO hq_stock_movements (material_id, transaction_type, physical_delta, reserved_delta, previous_physical, updated_physical, previous_reserved, updated_reserved, responsible_account, reason)
     VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
    [matId, type, delta, prevPhys, nextPhys, reserved, reserved, actor, reason]
  );
  return loadMaterial(matId);
}

// POST save shelf counts (Admin Only). Each count names the figure it was checked against, and if any of those has
// moved since, nothing is saved: a count must never silently overwrite a delivery or dispatch made meanwhile.
router.post('/counts', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows: any[] = Array.isArray(req.body.counts) ? req.body.counts : [];
    if (!rows.length) throw new HttpError(400, 'There are no counts to save.');
    if (new Set(rows.map((r) => Number(r?.material_id))).size !== rows.length) {
      throw new HttpError(400, 'Each ingredient can be counted only once.');
    }

    const updated = await dbQuery.transaction(async () => {
      const work: Array<{ mat: any; counted: number; expected: number; reason: string }> = [];
      for (const r of rows) {
        const mat = await dbQuery.get(`${MATERIAL_SELECT} WHERE m.id = ?`, [Number(r?.material_id)]);
        if (!mat) throw new HttpError(404, 'Material not found');
        const counted = readNumber(r.counted, `The count of ${mat.name}`, { min: 0 });
        requireWhole(counted, mat.unit, `The count of ${mat.name}`);
        const reason = text(r.reason);
        if (!reason) throw new HttpError(400, `Say what happened to ${mat.name}.`);
        work.push({ mat, counted, expected: readNumber(r.expected, 'The figure you checked against', { min: 0 }), reason });
      }

      const conflicts = work
        .filter(({ mat, expected }) => roundQty(Number(mat.physical_quantity)) !== expected)
        .map(({ mat }) => ({
          material_id: mat.id,
          name: mat.name,
          unit: mat.unit,
          physical_quantity: Number(mat.physical_quantity),
          changed_at: mat.last_change_at,
          changed_by: mat.last_change_by,
        }));
      if (conflicts.length) {
        throw new HttpError(409, `${conflicts.map((c) => c.name).join(', ')} changed while you were counting. Nothing was saved.`, { conflicts });
      }

      const saved = [];
      for (const { mat, counted, reason } of work) {
        const delta = roundQty(counted - Number(mat.physical_quantity));
        if (delta === 0) saved.push(await loadMaterial(mat.id));
        else saved.push(await changePhysical(mat.id, delta, 'Stock adjusted', req.user!.name, reason));
      }
      return saved;
    });

    await broadcastEvent('inventory:updated', { action: 'stock_counted' });
    return res.json(updated);
  } catch (err) {
    return sendError(res, err, 'Failed to save the counts');
  }
});

// POST create new raw material (Admin Only)
router.post('/', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const m = readMaterial(req.body);
    const initial = readNumber(req.body.initial_stock ?? 0, 'Initial stock', { min: 0 });
    requireWhole(initial, m.unit, 'Initial stock');

    const created = await dbQuery.transaction(async () => {
      const sku = text(req.body.sku).toUpperCase() || await nextSku();
      if (await dbQuery.get(`SELECT id FROM hq_materials WHERE UPPER(sku) = ?`, [sku])) {
        throw new HttpError(409, `Material ID ${sku} is already in use.`);
      }
      const matId = (await dbQuery.run(
        `INSERT INTO hq_materials (sku, name, category, description, image_path, unit, quantity_increment, low_stock_threshold, internal_cost, price_paise, gst_rate, hsn_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [sku, m.name, m.category, m.description, m.image, m.unit, m.step, m.threshold, m.cost, m.price, m.rate, m.hsn]
      )).lastInsertRowid;
      await dbQuery.run(`INSERT INTO central_inventory (material_id, physical_quantity, reserved_quantity) VALUES (?, 0, 0)`, [matId]);
      return initial > 0
        ? await changePhysical(matId, initial, 'Stock added', req.user!.name, 'Initial material stock')
        : await loadMaterial(matId);
    });

    await broadcastEvent('inventory:updated', { material_id: created.id, action: 'created' });
    return res.status(201).json(created);
  } catch (err) {
    return sendError(res, err, 'Failed to create material');
  }
});

// PUT edit or archive/restore a raw material (Admin Only)
router.put('/:id', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  const matId = Number(req.params.id);
  try {
    const updated = await dbQuery.transaction(async () => {
      const existing = await dbQuery.get(`${MATERIAL_SELECT} WHERE m.id = ?`, [matId]);
      if (!existing) throw new HttpError(404, 'Material not found');
      const m = readMaterial(req.body, existing);

      // Relabelling "10 Bottles" as "10 Kilograms" would silently falsify the stock count
      if (m.unit !== existing.unit && (Number(existing.physical_quantity) > 0 || Number(existing.reserved_quantity) > 0)) {
        throw new HttpError(409, `The unit can't change while there is stock. Adjust stock to 0 ${existing.unit} first.`);
      }

      const isActive = req.body.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active;
      await dbQuery.run(
        `UPDATE hq_materials
         SET name = ?, category = ?, description = ?, image_path = ?, unit = ?, quantity_increment = ?, low_stock_threshold = ?, internal_cost = ?, price_paise = ?, gst_rate = ?, hsn_code = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [m.name, m.category, m.description, m.image, m.unit, m.step, m.threshold, m.cost, m.price, m.rate, m.hsn, isActive, matId]
      );
      return loadMaterial(matId);
    });
    await broadcastEvent('inventory:updated', { material_id: matId, action: 'updated' });
    return res.json(updated);
  } catch (err) {
    return sendError(res, err, 'Failed to update material');
  }
});

// POST Add Stock to Central Warehouse (Admin Only)
router.post('/:id/add-stock', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  const matId = Number(req.params.id);
  try {
    const qty = readNumber(req.body.quantity, 'Quantity to add', { min: 0, exclusive: true });
    const updated = await dbQuery.transaction(() =>
      changePhysical(matId, qty, 'Stock added', req.user!.name, text(req.body.notes) || 'Stock received')
    );
    await broadcastEvent('inventory:updated', { material_id: matId, action: 'stock_added' });
    return res.json(updated);
  } catch (err) {
    return sendError(res, err, 'Failed to add stock');
  }
});

// POST Adjust Stock with Mandatory Reason (Admin Only, prevents < 0 or < reserved)
router.post('/:id/adjust', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  const matId = Number(req.params.id);
  try {
    const delta = roundQty(Number(req.body.delta));
    const reason = text(req.body.reason);
    if (!Number.isFinite(delta) || delta === 0) throw new HttpError(400, 'Enter how much the count changes by.');
    if (!reason) throw new HttpError(400, 'A reason is required for stock adjustments.');

    const updated = await dbQuery.transaction(() => changePhysical(matId, delta, 'Stock adjusted', req.user!.name, reason));
    await broadcastEvent('inventory:updated', { material_id: matId, action: 'stock_adjusted' });
    return res.json(updated);
  } catch (err) {
    return sendError(res, err, 'Stock adjustment failed');
  }
});

export default router;
