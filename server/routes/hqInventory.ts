import { Router, Response } from 'express';
import { dbQuery } from '../db.js';
import { AuthenticatedRequest, authenticateToken, requireRole } from '../middleware/auth.js';
import { broadcastEvent } from '../events.js';

const router = Router();

// GET shared central inventory (Role-filtered: BRANCH never sees internal_cost)
router.get('/', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  const { category, search, available_only, sort } = req.query;
  const isAdmin = req.user!.role === 'ADMIN';

  let sql = `
    SELECT m.id, m.sku, m.name, m.category, m.description, m.image_path, m.unit,
           m.quantity_increment, m.low_stock_threshold, m.is_active,
           ${isAdmin ? 'm.internal_cost,' : ''}
           ci.physical_quantity, ci.reserved_quantity,
           ROUND(ci.physical_quantity - ci.reserved_quantity, 4) as available_quantity,
           ci.updated_at
    FROM hq_materials m
    JOIN central_inventory ci ON ci.material_id = m.id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (!isAdmin) {
    sql += ` AND m.is_active = 1`;
  }

  if (category && category !== 'all') {
    sql += ` AND m.category = ?`;
    params.push(category);
  }

  if (available_only === 'true') {
    sql += ` AND ROUND(ci.physical_quantity - ci.reserved_quantity, 4) > 0`;
  }

  if (search && typeof search === 'string' && search.trim()) {
    sql += ` AND (m.name LIKE ? OR m.sku LIKE ? OR m.category LIKE ?)`;
    const term = `%${search.trim()}%`;
    params.push(term, term, term);
  }

  if (sort === 'low_first') {
    sql += ` ORDER BY available_quantity ASC, m.name ASC`;
  } else if (sort === 'high_first') {
    sql += ` ORDER BY available_quantity DESC, m.name ASC`;
  } else {
    sql += ` ORDER BY m.name ASC`;
  }

  const rows = dbQuery.all(sql, params).map((r) => {
    const avail = Number(r.available_quantity || 0);
    const min = Number(r.low_stock_threshold || 0);
    const stock_status = avail <= 0 ? 'Out of Stock' : avail <= min ? 'Low Stock' : 'Available';
    return {
      ...r,
      physical_quantity: isAdmin ? Number(r.physical_quantity) : undefined,
      reserved_quantity: isAdmin ? Number(r.reserved_quantity) : undefined,
      available_quantity: Math.max(0, avail),
      stock_status,
    };
  });

  return res.json(rows);
});

// GET append-only stock movement history (Admin Only)
router.get('/movements', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const { type, material_id, search } = req.query;
  let sql = `
    SELECT sm.*, m.name as material_name, m.sku, m.unit,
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
    params.push(type);
  }
  if (material_id && material_id !== 'all') {
    sql += ` AND sm.material_id = ?`;
    params.push(Number(material_id));
  }
  if (search && typeof search === 'string' && search.trim()) {
    sql += ` AND (m.name LIKE ? OR m.sku LIKE ? OR o.order_number LIKE ? OR b.name LIKE ?)`;
    const t = `%${search.trim()}%`;
    params.push(t, t, t, t);
  }

  sql += ` ORDER BY sm.id DESC LIMIT 200`;
  return res.json(dbQuery.all(sql, params));
});

// POST create new raw material (Admin Only)
router.post('/', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const {
    name,
    sku,
    category,
    image_path,
    description,
    unit,
    quantity_increment,
    initial_stock,
    low_stock_threshold,
    internal_cost,
  } = req.body;

  if (!name || !category || !unit) {
    return res.status(400).json({ error: 'Ingredient name, category, and measurement unit are required' });
  }

  const genSku = sku?.trim() || `MAT-${String(Date.now()).slice(-3)}`;
  if (dbQuery.get(`SELECT id FROM hq_materials WHERE sku = ?`, [genSku])) {
    return res.status(400).json({ error: 'Material ID / SKU already exists' });
  }

  const initQty = Math.max(0, Number(initial_stock || 0));

  const created = dbQuery.transaction(() => {
    const mRes = dbQuery.run(
      `INSERT INTO hq_materials (sku, name, category, description, image_path, unit, quantity_increment, low_stock_threshold, internal_cost)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        genSku,
        name.trim(),
        category,
        description || '',
        image_path || '/assets/premix.jpg',
        unit,
        Number(quantity_increment || 1),
        Number(low_stock_threshold ?? 5),
        Number(internal_cost || 0),
      ]
    );
    const matId = mRes.lastInsertRowid;

    dbQuery.run(
      `INSERT INTO central_inventory (material_id, physical_quantity, reserved_quantity) VALUES (?, ?, 0)`,
      [matId, initQty]
    );

    if (initQty > 0) {
      dbQuery.run(
        `INSERT INTO hq_stock_movements (material_id, transaction_type, physical_delta, reserved_delta, previous_physical, updated_physical, previous_reserved, updated_reserved, responsible_account, reason)
         VALUES (?, 'Stock added', ?, 0, 0, ?, 0, 0, ?, 'Initial material stock')`,
        [matId, initQty, initQty, req.user!.name]
      );
    }

    return dbQuery.get(
      `SELECT m.*, ci.physical_quantity, ci.reserved_quantity, ROUND(ci.physical_quantity - ci.reserved_quantity, 4) as available_quantity
       FROM hq_materials m JOIN central_inventory ci ON ci.material_id = m.id WHERE m.id = ?`,
      [matId]
    );
  });

  broadcastEvent('inventory:updated', { material_id: created.id, action: 'created' });
  return res.status(201).json(created);
});

// PUT edit raw material (Admin Only)
router.put('/:id', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const matId = Number(req.params.id);
  const existing = dbQuery.get(`SELECT * FROM hq_materials WHERE id = ?`, [matId]);
  if (!existing) return res.status(404).json({ error: 'Material not found' });

  const { name, category, description, image_path, unit, quantity_increment, low_stock_threshold, internal_cost, is_active } = req.body;

  dbQuery.run(
    `UPDATE hq_materials
     SET name = ?, category = ?, description = ?, image_path = ?, unit = ?, quantity_increment = ?, low_stock_threshold = ?, internal_cost = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      name ? name.trim() : existing.name,
      category || existing.category,
      description !== undefined ? description : existing.description,
      image_path || existing.image_path,
      unit || existing.unit,
      quantity_increment !== undefined ? Number(quantity_increment) : existing.quantity_increment,
      low_stock_threshold !== undefined ? Number(low_stock_threshold) : existing.low_stock_threshold,
      internal_cost !== undefined ? Number(internal_cost) : existing.internal_cost,
      is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
      matId,
    ]
  );

  const updated = dbQuery.get(
    `SELECT m.*, ci.physical_quantity, ci.reserved_quantity, ROUND(ci.physical_quantity - ci.reserved_quantity, 4) as available_quantity
     FROM hq_materials m JOIN central_inventory ci ON ci.material_id = m.id WHERE m.id = ?`,
    [matId]
  );
  broadcastEvent('inventory:updated', { material_id: matId, action: 'updated' });
  return res.json(updated);
});

// POST Add Stock to Central Warehouse (Admin Only)
router.post('/:id/add-stock', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const matId = Number(req.params.id);
  const qtyToAdd = Number(req.body.quantity);
  const notes = (req.body.notes || '').trim();

  if (isNaN(qtyToAdd) || qtyToAdd <= 0) {
    return res.status(400).json({ error: 'Quantity to add must be greater than zero' });
  }

  try {
    const updated = dbQuery.transaction(() => {
      const mat = dbQuery.get(`SELECT * FROM hq_materials WHERE id = ?`, [matId]);
      const inv = dbQuery.get(`SELECT * FROM central_inventory WHERE material_id = ?`, [matId]);
      if (!mat || !inv) throw new Error('Material not found');

      const prevPhys = Number(inv.physical_quantity);
      const prevRes = Number(inv.reserved_quantity);
      const nextPhys = Number((prevPhys + qtyToAdd).toFixed(4));

      dbQuery.run(
        `UPDATE central_inventory SET physical_quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`,
        [nextPhys, matId]
      );

      dbQuery.run(
        `INSERT INTO hq_stock_movements (material_id, transaction_type, physical_delta, reserved_delta, previous_physical, updated_physical, previous_reserved, updated_reserved, responsible_account, reason)
         VALUES (?, 'Stock added', ?, 0, ?, ?, ?, ?, ?, ?)`,
        [matId, qtyToAdd, prevPhys, nextPhys, prevRes, prevRes, req.user!.name, notes || 'Stock added by Main Admin']
      );

      return dbQuery.get(
        `SELECT m.*, ci.physical_quantity, ci.reserved_quantity, ROUND(ci.physical_quantity - ci.reserved_quantity, 4) as available_quantity
         FROM hq_materials m JOIN central_inventory ci ON ci.material_id = m.id WHERE m.id = ?`,
        [matId]
      );
    });

    broadcastEvent('inventory:updated', { material_id: matId, action: 'stock_added' });
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to add stock' });
  }
});

// POST Adjust Stock with Mandatory Reason (Admin Only, prevents < 0 or < reserved)
router.post('/:id/adjust', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const matId = Number(req.params.id);
  const delta = Number(req.body.delta);
  const reason = (req.body.reason || '').trim();

  if (isNaN(delta) || delta === 0) {
    return res.status(400).json({ error: 'Non-zero adjustment quantity is required' });
  }
  if (!reason) {
    return res.status(400).json({ error: 'A mandatory reason is required for stock adjustments' });
  }

  try {
    const updated = dbQuery.transaction(() => {
      const mat = dbQuery.get(`SELECT * FROM hq_materials WHERE id = ?`, [matId]);
      const inv = dbQuery.get(`SELECT * FROM central_inventory WHERE material_id = ?`, [matId]);
      if (!mat || !inv) throw new Error('Material not found');

      const prevPhys = Number(inv.physical_quantity);
      const prevRes = Number(inv.reserved_quantity);
      const nextPhys = Number((prevPhys + delta).toFixed(4));

      if (nextPhys < 0) {
        throw new Error('Adjustment denied: physical stock cannot become negative.');
      }
      if (nextPhys < prevRes) {
        throw new Error(
          `Adjustment denied: ${prevRes} ${mat.unit} are currently reserved for active orders. Cannot reduce physical stock below ${prevRes}.`
        );
      }

      dbQuery.run(
        `UPDATE central_inventory SET physical_quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`,
        [nextPhys, matId]
      );

      dbQuery.run(
        `INSERT INTO hq_stock_movements (material_id, transaction_type, physical_delta, reserved_delta, previous_physical, updated_physical, previous_reserved, updated_reserved, responsible_account, reason)
         VALUES (?, 'Stock adjusted', ?, 0, ?, ?, ?, ?, ?, ?)`,
        [matId, delta, prevPhys, nextPhys, prevRes, prevRes, req.user!.name, reason]
      );

      return dbQuery.get(
        `SELECT m.*, ci.physical_quantity, ci.reserved_quantity, ROUND(ci.physical_quantity - ci.reserved_quantity, 4) as available_quantity
         FROM hq_materials m JOIN central_inventory ci ON ci.material_id = m.id WHERE m.id = ?`,
        [matId]
      );
    });

    broadcastEvent('inventory:updated', { material_id: matId, action: 'stock_adjusted' });
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Stock adjustment failed' });
  }
});

export default router;
