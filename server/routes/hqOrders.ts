import { Response } from 'express';
import { attachRows, dbQuery } from '../db.js';
import { AuthenticatedRequest, authenticateToken } from '../middleware/auth.js';
import { broadcastEvent } from '../events.js';
import { createRouter, HttpError, sendError, text } from '../http.js';
import { priceOrder } from '../pricing.js';
import {
  OrderStatus,
  canTransition,
  isCountedUnit,
  isMultipleOfStep,
  isOrderStatus,
  orderableQuantity,
  roleMayTransition,
  roundQty,
} from '../../shared/rules.js';

const router = createRouter();

const ORDER_SELECT = `
  SELECT o.*, b.branch_code, b.name as branch_name, b.location as branch_location, b.contact_person, b.phone as branch_phone
  FROM hq_orders o
  JOIN hq_branches b ON o.branch_id = b.id
`;

async function hydrateOrders(orders: any[]) {
  return attachRows(await attachRows(orders, 'items', 'hq_order_items'), 'history', 'hq_order_status_history');
}

async function loadOrder(orderId: number) {
  return (await hydrateOrders([await dbQuery.get(`${ORDER_SELECT} WHERE o.id = ?`, [orderId])]))[0];
}

async function notifyAdmin(type: string, title: string, message: string, ref: { orderId?: number; materialId?: number }) {
  await dbQuery.run(
    `INSERT INTO hq_notifications (recipient_role, type, related_order_id, related_material_id, title, message)
     VALUES ('ADMIN', ?, ?, ?, ?, ?)`,
    [type, ref.orderId ?? null, ref.materialId ?? null, title, message]
  );
}

async function notifyBranch(branchId: number, type: string, orderId: number, title: string, message: string) {
  await dbQuery.run(
    `INSERT INTO hq_notifications (recipient_role, recipient_branch_id, type, related_order_id, title, message)
     VALUES ('BRANCH', ?, ?, ?, ?, ?)`,
    [branchId, type, orderId, title, message]
  );
}

// GET orders (ADMIN sees all with filters; BRANCH sees ONLY its own branch_id)
// `from` (inclusive) and `to` (exclusive) are ISO instants, so the caller's own day boundaries are respected.
router.get('/', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const { status, branch_id, search, from, to } = req.query;
  const isAdmin = req.user!.role === 'ADMIN';

  let sql = `${ORDER_SELECT} WHERE 1=1`;
  const params: any[] = [];

  if (!isAdmin) {
    sql += ` AND o.branch_id = ?`;
    params.push(req.user!.branch_id);
  } else if (branch_id && branch_id !== 'all') {
    sql += ` AND o.branch_id = ?`;
    params.push(Number(branch_id));
  }

  if (status && status !== 'all') {
    if (status === 'Completed') {
      sql += ` AND o.status = 'Delivered'`;
    } else if (status === 'Cancelled') {
      sql += ` AND o.status IN ('Cancelled', 'Rejected')`;
    } else if (status === 'New') {
      sql += ` AND o.status = 'Order Placed'`;
    } else {
      sql += ` AND o.status = ?`;
      params.push(String(status));
    }
  }

  if (from) {
    sql += ` AND datetime(o.created_at) >= datetime(?)`;
    params.push(String(from));
  }
  if (to) {
    sql += ` AND datetime(o.created_at) < datetime(?)`;
    params.push(String(to));
  }
  if (typeof search === 'string' && search.trim()) {
    sql += ` AND (o.order_number LIKE ? OR b.name LIKE ? OR b.branch_code LIKE ?)`;
    const t = `%${search.trim()}%`;
    params.push(t, t, t);
  }

  sql += ` ORDER BY o.id DESC`;
  return res.json(await hydrateOrders(await dbQuery.all(sql, params)));
});

// GET single order (Enforces strict branch ownership!)
router.get('/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const idParam = String(req.params.id);
  const order = await dbQuery.get(`${ORDER_SELECT} WHERE o.id = ? OR o.order_number = ?`, [Number(idParam) || -1, idParam]);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  if (req.user!.role === 'BRANCH' && order.branch_id !== req.user!.branch_id) {
    return res.status(403).json({ error: 'Access denied: You can only view orders belonging to your own branch.' });
  }

  return res.json((await hydrateOrders([order]))[0]);
});

/** Merges repeated materials. Throws if any line is unusable. */
function readItems(items: unknown): Map<number, number> {
  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, 'Please add at least one raw material to your basket.');
  }
  const merged = new Map<number, number>();
  for (const line of items) {
    const mId = Number(line?.material_id);
    const qty = Number(line?.quantity);
    if (!Number.isInteger(mId) || mId <= 0 || !Number.isFinite(qty) || qty <= 0) {
      throw new HttpError(400, 'Every material line must have a valid positive quantity.');
    }
    merged.set(mId, roundQty((merged.get(mId) || 0) + qty));
  }
  return merged;
}

// POST what this basket would cost. Saves nothing.
router.post('/quote', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const branch = await dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [
      req.user!.role === 'BRANCH' ? req.user!.branch_id : Number(req.body.branch_id),
    ]);
    if (!branch) throw new HttpError(400, 'Branch account is required');
    const priced = await priceOrder(branch, readItems(req.body.items));
    if (!priced) return res.json({ charge_type: 'TRANSFER' });
    return res.json({
      charge_type: 'SALE',
      gst_status: priced.rules.gst_status,
      price_includes_gst: priced.rules.price_includes_gst ? 1 : 0,
      ...priced.totals,
      items: [...priced.lines].map(([material_id, l]) => ({ material_id, ...l })),
    });
  } catch (err) {
    return sendError(res, err, 'Could not work out the total. Please try again.');
  }
});

// POST confirm & place internal branch order (Atomic reservation + Idempotency protection)
router.post('/', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const notes = text(req.body.notes);
  const idempotencyKey = text(req.body.idempotency_key) || null;

  // Derive branch strictly from authenticated account (never trust client-supplied branch_id for BRANCH role)
  const targetBranchId = req.user!.role === 'BRANCH' ? req.user!.branch_id : Number(req.body.branch_id);
  if (!targetBranchId) {
    return res.status(400).json({ error: 'Branch account is required to place an order' });
  }

  try {
    const merged = readItems(req.body.items);
    const outcome = await dbQuery.transaction(async () => {
      // Idempotency protection against double-click or retry (keys belong to one branch only)
      if (idempotencyKey) {
        const existing = await dbQuery.get(`SELECT id, branch_id FROM hq_orders WHERE idempotency_key = ?`, [idempotencyKey]);
        if (existing) {
          if (existing.branch_id !== targetBranchId) throw new HttpError(409, 'Please refresh and submit your basket again.');
          return { idempotent: true, order: await loadOrder(existing.id) };
        }
      }

      const branch = await dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [targetBranchId]);
      if (!branch || branch.status !== 'Active') {
        throw new HttpError(403, 'Branch account is inactive and cannot place orders.');
      }

      // Prices come from the database, never from the request. The total the person saw must still be right.
      const priced = await priceOrder(branch, merged);
      if (priced && req.body.expected_total_paise !== priced.totals.total_paise) {
        throw new HttpError(409, 'The price has changed. Please check the new total and order again.');
      }

      const nextNum = Number((await dbQuery.get(`SELECT COALESCE(MAX(id), 0) as maxId FROM hq_orders`))?.maxId || 0) + 1;
      const orderNumber = `WW-ORD-${String(nextNum).padStart(4, '0')}`;

      const orderId = (await dbQuery.run(
        `INSERT INTO hq_orders (order_number, branch_id, requested_by_user_id, requested_by_name, status, notes, idempotency_key,
           charge_type, gst_status, price_includes_gst, shop_state, place_state, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise)
         VALUES (?, ?, ?, ?, 'Order Placed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderNumber, targetBranchId, req.user!.id, req.user!.name, notes, idempotencyKey,
          priced ? 'SALE' : 'TRANSFER', priced?.rules.gst_status, priced?.rules.price_includes_gst, priced?.rules.shop_state, priced?.rules.place_state,
          priced?.totals.taxable_paise, priced?.totals.cgst_paise, priced?.totals.sgst_paise, priced?.totals.igst_paise, priced?.totals.total_paise,
        ]
      )).lastInsertRowid;

      const lowAlerts: Array<{ id: number; name: string; available: number; unit: string }> = [];

      // Validate and atomically reserve ALL ingredients
      for (const [matId, qty] of merged.entries()) {
        const mat = await dbQuery.get(
          `SELECT m.*, ci.physical_quantity, ci.reserved_quantity
           FROM hq_materials m
           JOIN central_inventory ci ON ci.material_id = m.id
           WHERE m.id = ?`,
          [matId]
        );
        if (!mat) throw new HttpError(409, 'One of these materials no longer exists. Please remove it and try again.');
        if (!mat.is_active) throw new HttpError(409, `${mat.name} is no longer offered. Please remove it from your basket.`);

        const step = Number(mat.quantity_increment) || 1;
        if (!isMultipleOfStep(qty, step) || (isCountedUnit(mat.unit) && !Number.isInteger(qty))) {
          throw new HttpError(400, `${mat.name} is ordered in steps of ${step} ${mat.unit}. ${qty} is not a valid quantity.`);
        }

        const prevPhys = Number(mat.physical_quantity);
        const prevRes = Number(mat.reserved_quantity);
        const avail = roundQty(prevPhys - prevRes);

        if (avail < qty) {
          const max = orderableQuantity(avail, step);
          throw new HttpError(
            409,
            max <= 0
              ? `${mat.name} is out of stock. Another branch may have ordered the last of it.`
              : `Not enough ${mat.name}: you asked for ${qty} ${mat.unit} and ${max} can be ordered.`
          );
        }

        const nextRes = roundQty(prevRes + qty);
        const nextAvail = roundQty(prevPhys - nextRes);

        // Atomic conditional reserve update
        const upd = await dbQuery.run(
          `UPDATE central_inventory
           SET reserved_quantity = ?, updated_at = CURRENT_TIMESTAMP
           WHERE material_id = ? AND ROUND(physical_quantity - reserved_quantity, 4) >= ?`,
          [nextRes, matId, qty]
        );
        if (upd.changes !== 1) {
          throw new HttpError(409, `${mat.name} stock changed while you were ordering. Please review your basket.`);
        }

        const line = priced?.lines.get(matId);
        await dbQuery.run(
          `INSERT INTO hq_order_items (order_id, material_id, material_name_snapshot, image_path_snapshot, quantity, unit_snapshot,
             price_paise, gst_rate, hsn_code, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderId, matId, mat.name, mat.image_path, qty, mat.unit,
            line?.price_paise, line?.gst_rate, line?.hsn_code, line?.taxable_paise, line?.cgst_paise, line?.sgst_paise, line?.igst_paise, line?.total_paise,
          ]
        );

        await dbQuery.run(
          `INSERT INTO hq_stock_movements (material_id, transaction_type, physical_delta, reserved_delta, previous_physical, updated_physical, previous_reserved, updated_reserved, order_id, branch_id, responsible_account, reason)
           VALUES (?, 'Stock reserved', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [matId, qty, prevPhys, prevPhys, prevRes, nextRes, orderId, targetBranchId, req.user!.name, `Reserved for ${orderNumber}`]
        );

        // Alert only when this order crosses a line, not on every order while stock stays low
        const threshold = Number(mat.low_stock_threshold);
        const ranOut = orderableQuantity(nextAvail, step) <= 0;
        if (ranOut || (avail > threshold && nextAvail <= threshold)) {
          lowAlerts.push({ id: matId, name: mat.name, available: ranOut ? 0 : nextAvail, unit: mat.unit });
        }
      }

      await dbQuery.run(
        `INSERT INTO hq_order_status_history (order_id, previous_status, updated_status, updated_by, notes)
         VALUES (?, NULL, 'Order Placed', ?, ?)`,
        [orderId, req.user!.name, notes]
      );

      await notifyAdmin(
        'ORDER_NEW',
        `New order ${orderNumber}`,
        `${branch.name} (${branch.branch_code}) ordered ${merged.size} ${merged.size === 1 ? 'material' : 'materials'}.`,
        { orderId }
      );
      for (const al of lowAlerts) {
        await notifyAdmin(
          al.available <= 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK',
          al.available <= 0 ? `${al.name} is now out of stock` : `${al.name} is running low`,
          `Available central stock: ${al.available} ${al.unit}.`,
          { materialId: al.id }
        );
      }

      return { idempotent: false, order: await loadOrder(orderId) };
    });

    if (!outcome.idempotent) {
      await broadcastEvent('inventory:updated', { action: 'reserved' });
      await broadcastEvent(
        'order:updated',
        { order_id: outcome.order.id, status: 'Order Placed', branch_id: outcome.order.branch_id },
        { branchId: outcome.order.branch_id }
      );
      await broadcastEvent('notification:created', {}, { role: 'ADMIN' });
    }

    return res.status(outcome.idempotent ? 200 : 201).json(outcome.order);
  } catch (err) {
    return sendError(res, err, 'Could not place this order. Please try again.');
  }
});

const STATUS_TIMESTAMP: Partial<Record<OrderStatus, string>> = {
  Approved: 'approved_at',
  Preparing: 'preparing_at',
  Dispatched: 'dispatched_at',
  Delivered: 'delivered_at',
  Cancelled: 'cancelled_at',
  Rejected: 'cancelled_at',
};

/** Move an order's stock: dispatch takes it out of the warehouse, release hands the reservation back. */
async function settleStock(order: any, kind: 'dispatch' | 'release', actor: string, reason: string) {
  const items = await dbQuery.all(`SELECT * FROM hq_order_items WHERE order_id = ?`, [order.id]);
  for (const item of items) {
    const qty = Number(item.quantity);
    const inv = await dbQuery.get(`SELECT * FROM central_inventory WHERE material_id = ?`, [item.material_id]);
    const prevPhys = Number(inv?.physical_quantity ?? 0);
    const prevRes = Number(inv?.reserved_quantity ?? 0);
    if (!inv || prevRes < qty || prevPhys < qty) {
      throw new HttpError(409, `Stock records for ${item.material_name_snapshot} don't cover this order. Check its stock history.`);
    }

    const physDelta = kind === 'dispatch' ? -qty : 0;
    const nextPhys = roundQty(prevPhys + physDelta);
    const nextRes = roundQty(prevRes - qty);
    await dbQuery.run(
      `UPDATE central_inventory SET physical_quantity = ?, reserved_quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`,
      [nextPhys, nextRes, item.material_id]
    );
    await dbQuery.run(
      `INSERT INTO hq_stock_movements (material_id, transaction_type, physical_delta, reserved_delta, previous_physical, updated_physical, previous_reserved, updated_reserved, order_id, branch_id, responsible_account, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.material_id,
        kind === 'dispatch' ? 'Stock dispatched' : 'Reservation released',
        physDelta,
        -qty,
        prevPhys,
        nextPhys,
        prevRes,
        nextRes,
        order.id,
        order.branch_id,
        actor,
        reason,
      ]
    );
  }
}

// PATCH update order status (lifecycle is defined once, in shared/rules.ts)
router.patch('/:id/status', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const orderId = Number(req.params.id);
  const status = req.body.status;
  const notes = text(req.body.notes);
  const { role, name: actor } = req.user!;

  if (!isOrderStatus(status) || status === 'Order Placed') {
    return res.status(400).json({ error: 'Invalid order status' });
  }

  try {
    const updatedOrder = await dbQuery.transaction(async () => {
      const order = await dbQuery.get(`${ORDER_SELECT} WHERE o.id = ?`, [orderId]);
      if (!order) throw new HttpError(404, 'Order not found');
      if (role === 'BRANCH' && order.branch_id !== req.user!.branch_id) {
        throw new HttpError(403, 'Access denied: Cannot modify another branch order.');
      }

      const prev = order.status as OrderStatus;
      if (prev === status) throw new HttpError(409, `This order is already ${status.toLowerCase()}.`);
      if (!canTransition(prev, status)) {
        throw new HttpError(409, `An order that is "${prev}" can't be changed to "${status}".`);
      }
      if (!roleMayTransition(prev, status, role)) {
        throw new HttpError(
          403,
          status === 'Cancelled' ? 'Only the branch can cancel its order. Reject it instead.' : 'Only the Main Admin can do this.'
        );
      }
      if (status === 'Rejected' && !notes) {
        throw new HttpError(400, 'Please give the branch a reason for rejecting this order.');
      }

      if (status === 'Dispatched') await settleStock(order, 'dispatch', actor, `Dispatched ${order.order_number}`);
      if (status === 'Cancelled' || status === 'Rejected') {
        await settleStock(order, 'release', actor, `${status} ${order.order_number}`);
      }

      await dbQuery.run(`UPDATE hq_orders SET status = ?, ${STATUS_TIMESTAMP[status]} = CURRENT_TIMESTAMP WHERE id = ?`, [status, orderId]);
      if (status === 'Delivered') {
        await dbQuery.run(`UPDATE hq_orders SET delivered_by_name = ? WHERE id = ?`, [actor, orderId]);
      }
      await dbQuery.run(
        `INSERT INTO hq_order_status_history (order_id, previous_status, updated_status, updated_by, notes) VALUES (?, ?, ?, ?, ?)`,
        [orderId, prev, status, actor, notes]
      );

      // Tell the other side what happened
      const num = order.order_number;
      const suffix = notes ? ` Note: ${notes}` : '';
      if (role === 'BRANCH') {
        if (status === 'Delivered') {
          await notifyAdmin('ORDER_DELIVERED', `${num} delivered`, `${order.branch_name} confirmed receipt.`, { orderId });
        } else {
          await notifyAdmin('ORDER_CANCELLED', `${num} cancelled`, `${order.branch_name} cancelled this order. Its reserved stock is available again.`, { orderId });
        }
      } else {
        const messages: Partial<Record<OrderStatus, [string, string, string]>> = {
          Approved: ['ORDER_APPROVED', `${num} approved`, `Your order is approved and queued for packing.${suffix}`],
          Preparing: ['ORDER_PREPARING', `${num} is being packed`, `The warehouse is packing your ingredients.${suffix}`],
          Dispatched: ['ORDER_DISPATCHED', `${num} is on the way`, `Confirm receipt when it reaches your cart.${suffix}`],
          Delivered: ['ORDER_DELIVERED', `${num} marked delivered`, `The Main Admin marked this order as delivered.${suffix}`],
          Rejected: ['ORDER_REJECTED', `${num} rejected`, `Reason: ${notes}`],
        };
        const [type, title, message] = messages[status]!;
        await notifyBranch(order.branch_id, type, orderId, title, message);
      }

      return loadOrder(orderId);
    });

    const target = { branchId: updatedOrder.branch_id };
    if (['Dispatched', 'Cancelled', 'Rejected'].includes(status)) await broadcastEvent('inventory:updated', { action: status });
    await broadcastEvent('order:updated', { order_id: orderId, status, branch_id: updatedOrder.branch_id }, target);
    await broadcastEvent('notification:created', {}, target);

    return res.json(updatedOrder);
  } catch (err) {
    return sendError(res, err, 'Failed to update order status');
  }
});

export default router;
