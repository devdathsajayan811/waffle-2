import { Router, Response } from 'express';
import { dbQuery } from '../db.js';
import { AuthenticatedRequest, authenticateToken, requireRole } from '../middleware/auth.js';
import { broadcastEvent } from '../events.js';

const router = Router();

function hydrateOrders(orders: any[]) {
  return orders.map((o) => ({
    ...o,
    items: dbQuery.all(`SELECT * FROM hq_order_items WHERE order_id = ? ORDER BY id ASC`, [o.id]),
    history: dbQuery.all(`SELECT * FROM hq_order_status_history WHERE order_id = ? ORDER BY id ASC`, [o.id]),
  }));
}

// GET orders (ADMIN sees all with filters; BRANCH sees ONLY its own branch_id)
router.get('/', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  const { status, branch_id, search, start_date, end_date } = req.query;
  const isAdmin = req.user!.role === 'ADMIN';

  let sql = `
    SELECT o.*, b.branch_code, b.name as branch_name, b.location as branch_location, b.contact_person, b.phone as branch_phone
    FROM hq_orders o
    JOIN hq_branches b ON o.branch_id = b.id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (!isAdmin) {
    if (!req.user!.branch_id) return res.status(403).json({ error: 'No branch linked to account' });
    sql += ` AND o.branch_id = ?`;
    params.push(req.user!.branch_id);
  } else if (branch_id && branch_id !== 'all') {
    sql += ` AND o.branch_id = ?`;
    params.push(Number(branch_id));
  }

  if (status && status !== 'all') {
    if (status === 'New') {
      sql += ` AND o.status IN ('Order Placed', 'Approved')`;
    } else if (status === 'Completed') {
      sql += ` AND o.status = 'Delivered'`;
    } else if (status === 'Cancelled') {
      sql += ` AND o.status IN ('Cancelled', 'Rejected')`;
    } else {
      sql += ` AND o.status = ?`;
      params.push(status);
    }
  }

  if (start_date) {
    sql += ` AND DATE(o.created_at) >= ?`;
    params.push(start_date);
  }
  if (end_date) {
    sql += ` AND DATE(o.created_at) <= ?`;
    params.push(end_date);
  }
  if (search && typeof search === 'string' && search.trim()) {
    sql += ` AND (o.order_number LIKE ? OR b.name LIKE ? OR b.branch_code LIKE ?)`;
    const t = `%${search.trim()}%`;
    params.push(t, t, t);
  }

  sql += ` ORDER BY o.id DESC`;
  const rows = dbQuery.all(sql, params);
  return res.json(hydrateOrders(rows));
});

// GET single order (Enforces strict branch ownership!)
router.get('/:id', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  const idParam = req.params.id;
  const order = dbQuery.get(
    `SELECT o.*, b.branch_code, b.name as branch_name, b.location as branch_location, b.contact_person, b.phone as branch_phone
     FROM hq_orders o
     JOIN hq_branches b ON o.branch_id = b.id
     WHERE o.id = ? OR o.order_number = ?`,
    [Number(idParam) || -1, idParam]
  );
  if (!order) return res.status(404).json({ error: 'Order not found' });

  if (req.user!.role === 'BRANCH' && order.branch_id !== req.user!.branch_id) {
    return res.status(403).json({ error: 'Access denied: You can only view orders belonging to your own branch.' });
  }

  return res.json(hydrateOrders([order])[0]);
});

// POST confirm & place internal branch order (Atomic reservation + Idempotency protection)
router.post('/', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  const { items, notes, idempotency_key } = req.body;

  // Derive branch strictly from authenticated account (never trust client-supplied branch_id for BRANCH role)
  const targetBranchId = req.user!.role === 'BRANCH' ? req.user!.branch_id : Number(req.body.branch_id);
  if (!targetBranchId) {
    return res.status(400).json({ error: 'Branch account is required to place an order' });
  }

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Please add at least one raw material to your basket.' });
  }

  // Merge duplicate material_id lines safely
  const merged = new Map<number, number>();
  for (const line of items) {
    const mId = Number(line.material_id);
    const qty = Number(line.quantity);
    if (!mId || isNaN(qty) || qty <= 0) {
      return res.status(400).json({ error: 'Every material line must have a valid positive quantity.' });
    }
    merged.set(mId, Number(((merged.get(mId) || 0) + qty).toFixed(4)));
  }

  try {
    const outcome = dbQuery.transaction(() => {
      // Idempotency protection against double-click or retry
      if (idempotency_key) {
        const existing = dbQuery.get(
          `SELECT o.*, b.branch_code, b.name as branch_name, b.location as branch_location
           FROM hq_orders o JOIN hq_branches b ON o.branch_id = b.id
           WHERE o.idempotency_key = ?`,
          [idempotency_key]
        );
        if (existing) {
          return { idempotent: true, order: hydrateOrders([existing])[0] };
        }
      }

      const branch = dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [targetBranchId]);
      if (!branch || branch.status !== 'Active') {
        throw new Error('Branch account is inactive and cannot place orders.');
      }

      // Generate next WW-ORD-XXXX
      const countRow = dbQuery.get(`SELECT COALESCE(MAX(id), 0) as maxId FROM hq_orders`);
      const nextNum = Number(countRow?.maxId || 0) + 1;
      const orderNumber = `WW-ORD-${String(nextNum).padStart(4, '0')}`;

      const orderRes = dbQuery.run(
        `INSERT INTO hq_orders (order_number, branch_id, requested_by_user_id, requested_by_name, status, notes, idempotency_key)
         VALUES (?, ?, ?, ?, 'Order Placed', ?, ?)`,
        [orderNumber, targetBranchId, req.user!.id, req.user!.name, (notes || '').trim(), idempotency_key || null]
      );
      const orderId = orderRes.lastInsertRowid;

      const lowAlerts: Array<{ id: number; name: string; available: number; unit: string }> = [];

      // Validate and atomically reserve ALL ingredients
      for (const [matId, qty] of merged.entries()) {
        const mat = dbQuery.get(
          `SELECT m.*, ci.physical_quantity, ci.reserved_quantity
           FROM hq_materials m
           JOIN central_inventory ci ON ci.material_id = m.id
           WHERE m.id = ? AND m.is_active = 1`,
          [matId]
        );
        if (!mat) {
          throw new Error(`Material ID ${matId} is no longer active.`);
        }

        const prevPhys = Number(mat.physical_quantity);
        const prevRes = Number(mat.reserved_quantity);
        const avail = Number((prevPhys - prevRes).toFixed(4));

        if (avail < qty) {
          if (avail <= 0) {
            throw new Error(`${mat.name} is no longer available. Another branch has ordered the remaining stock.`);
          }
          throw new Error(
            `Insufficient stock for ${mat.name}. Available: ${avail} ${mat.unit}, requested: ${qty} ${mat.unit}.`
          );
        }

        // Atomic conditional reserve update
        const upd = dbQuery.run(
          `UPDATE central_inventory
           SET reserved_quantity = ROUND(reserved_quantity + ?, 4), updated_at = CURRENT_TIMESTAMP
           WHERE material_id = ? AND ROUND(physical_quantity - reserved_quantity, 4) >= ?`,
          [qty, matId, qty]
        );
        if (upd.changes !== 1) {
          throw new Error(`${mat.name} stock changed concurrently. Please review your basket.`);
        }

        const nextRes = Number((prevRes + qty).toFixed(4));
        const nextAvail = Number((prevPhys - nextRes).toFixed(4));

        dbQuery.run(
          `INSERT INTO hq_order_items (order_id, material_id, material_name_snapshot, image_path_snapshot, quantity, unit_snapshot)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [orderId, matId, mat.name, mat.image_path, qty, mat.unit]
        );

        dbQuery.run(
          `INSERT INTO hq_stock_movements (material_id, transaction_type, physical_delta, reserved_delta, previous_physical, updated_physical, previous_reserved, updated_reserved, order_id, branch_id, responsible_account, reason)
           VALUES (?, 'Stock reserved', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [matId, qty, prevPhys, prevPhys, prevRes, nextRes, orderId, targetBranchId, req.user!.name, `Reserved for ${orderNumber}`]
        );

        if (nextAvail <= Number(mat.low_stock_threshold)) {
          lowAlerts.push({ id: matId, name: mat.name, available: nextAvail, unit: mat.unit });
        }
      }

      dbQuery.run(
        `INSERT INTO hq_order_status_history (order_id, previous_status, updated_status, updated_by, notes)
         VALUES (?, NULL, 'Order Placed', ?, ?)`,
        [orderId, req.user!.name, (notes || '').trim() || 'Order submitted']
      );

      dbQuery.run(
        `INSERT INTO hq_notifications (recipient_role, type, related_order_id, title, message)
         VALUES ('ADMIN', 'ORDER_NEW', ?, ?, ?)`,
        [orderId, `New order ${orderNumber}`, `${branch.name} (${branch.branch_code}) placed an order for ${merged.size} material(s).`]
      );

      for (const al of lowAlerts) {
        dbQuery.run(
          `INSERT INTO hq_notifications (recipient_role, type, related_material_id, title, message)
           VALUES ('ADMIN', ?, ?, ?, ?)`,
          [
            al.available <= 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK',
            al.id,
            al.available <= 0 ? `${al.name} is now out of stock` : `${al.name} is running low`,
            `Available central stock: ${al.available} ${al.unit}.`,
          ]
        );
      }

      const fullOrder = dbQuery.get(
        `SELECT o.*, b.branch_code, b.name as branch_name, b.location as branch_location
         FROM hq_orders o JOIN hq_branches b ON o.branch_id = b.id WHERE o.id = ?`,
        [orderId]
      );
      return { idempotent: false, order: hydrateOrders([fullOrder])[0] };
    });

    if (!outcome.idempotent) {
      broadcastEvent('inventory:updated', { order_id: outcome.order.id, action: 'reserved' });
      broadcastEvent('order:updated', { order_id: outcome.order.id, status: 'Order Placed', branch_id: outcome.order.branch_id });
      broadcastEvent('notification:created', { recipient_role: 'ADMIN' }, { role: 'ADMIN' });
    }

    return res.status(outcome.idempotent ? 200 : 201).json(outcome.order);
  } catch (err: any) {
    return res.status(409).json({ error: err.message || 'Could not place order due to insufficient stock' });
  }
});

// PATCH update order status (Strict lifecycle transitions + atomic dispatch/release)
router.patch('/:id/status', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  const orderId = Number(req.params.id);
  const { status, notes } = req.body;
  const isAdmin = req.user!.role === 'ADMIN';

  const valid = ['Approved', 'Preparing', 'Dispatched', 'Delivered', 'Cancelled', 'Rejected'];
  if (!valid.includes(status)) {
    return res.status(400).json({ error: 'Invalid order status' });
  }

  try {
    const updatedOrder = dbQuery.transaction(() => {
      const order = dbQuery.get(
        `SELECT o.*, b.branch_code, b.name as branch_name
         FROM hq_orders o JOIN hq_branches b ON o.branch_id = b.id WHERE o.id = ?`,
        [orderId]
      );
      if (!order) throw new Error('Order not found');

      if (!isAdmin && order.branch_id !== req.user!.branch_id) {
        const err: any = new Error('Access denied: Cannot modify another branch order.');
        err.status = 403;
        throw err;
      }

      const prev = order.status;
      if (prev === status) {
        throw new Error(`Order is already '${status}'.`);
      }

      const items = dbQuery.all(`SELECT * FROM hq_order_items WHERE order_id = ?`, [orderId]);

      if (status === 'Approved') {
        if (!isAdmin) throw Object.assign(new Error('Only Main Admin can approve orders'), { status: 403 });
        if (prev !== 'Order Placed') throw new Error(`Cannot approve order from '${prev}'`);
        dbQuery.run(`UPDATE hq_orders SET status = 'Approved', approved_at = CURRENT_TIMESTAMP WHERE id = ?`, [orderId]);
        dbQuery.run(
          `INSERT INTO hq_notifications (recipient_role, recipient_branch_id, type, related_order_id, title, message)
           VALUES ('BRANCH', ?, 'ORDER_APPROVED', ?, ?, ?)`,
          [order.branch_id, orderId, `Order ${order.order_number} approved`, 'Your order has been approved and queued for packing.']
        );
      } else if (status === 'Preparing') {
        if (!isAdmin) throw Object.assign(new Error('Only Main Admin can mark preparing'), { status: 403 });
        if (!['Order Placed', 'Approved'].includes(prev)) throw new Error(`Cannot prepare order from '${prev}'`);
        dbQuery.run(
          `UPDATE hq_orders SET status = 'Preparing', approved_at = COALESCE(approved_at, CURRENT_TIMESTAMP), preparing_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [orderId]
        );
        dbQuery.run(
          `INSERT INTO hq_notifications (recipient_role, recipient_branch_id, type, related_order_id, title, message)
           VALUES ('BRANCH', ?, 'ORDER_PREPARING', ?, ?, ?)`,
          [order.branch_id, orderId, `Packing ${order.order_number}`, "We're packing your ingredients at the central warehouse."]
        );
      } else if (status === 'Dispatched') {
        if (!isAdmin) throw Object.assign(new Error('Only Main Admin can dispatch orders'), { status: 403 });
        if (!['Approved', 'Preparing'].includes(prev)) {
          throw new Error('Order must be Approved or Preparing before Dispatch');
        }

        // Atomically deduct physical_quantity AND release reserved_quantity in one transaction
        for (const item of items) {
          const inv = dbQuery.get(`SELECT * FROM central_inventory WHERE material_id = ?`, [item.material_id]);
          const qty = Number(item.quantity);
          if (!inv || Number(inv.physical_quantity) < qty || Number(inv.reserved_quantity) < qty) {
            throw new Error(`Insufficient physical or reserved stock to dispatch ${item.material_name_snapshot}`);
          }

          const prevPhys = Number(inv.physical_quantity);
          const prevRes = Number(inv.reserved_quantity);
          const nextPhys = Number((prevPhys - qty).toFixed(4));
          const nextRes = Number((prevRes - qty).toFixed(4));

          const upd = dbQuery.run(
            `UPDATE central_inventory
             SET physical_quantity = ?, reserved_quantity = ?, updated_at = CURRENT_TIMESTAMP
             WHERE material_id = ? AND physical_quantity >= ? AND reserved_quantity >= ?`,
            [nextPhys, nextRes, item.material_id, qty, qty]
          );
          if (upd.changes !== 1) throw new Error(`Dispatch conflict for ${item.material_name_snapshot}`);

          dbQuery.run(
            `INSERT INTO hq_stock_movements (material_id, transaction_type, physical_delta, reserved_delta, previous_physical, updated_physical, previous_reserved, updated_reserved, order_id, branch_id, responsible_account, reason)
             VALUES (?, 'Stock dispatched', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [item.material_id, -qty, -qty, prevPhys, nextPhys, prevRes, nextRes, orderId, order.branch_id, req.user!.name, `Dispatched ${order.order_number}`]
          );
        }

        dbQuery.run(`UPDATE hq_orders SET status = 'Dispatched', dispatched_at = CURRENT_TIMESTAMP WHERE id = ?`, [orderId]);
        dbQuery.run(
          `INSERT INTO hq_notifications (recipient_role, recipient_branch_id, type, related_order_id, title, message)
           VALUES ('BRANCH', ?, 'ORDER_DISPATCHED', ?, ?, ?)`,
          [order.branch_id, orderId, `${order.order_number} is on the way!`, 'Your ingredients have been dispatched. Confirm receipt on arrival.']
        );
      } else if (status === 'Delivered') {
        if (prev !== 'Dispatched') {
          throw new Error('Order must be Dispatched before confirming delivery');
        }
        dbQuery.run(
          `UPDATE hq_orders SET status = 'Delivered', delivered_at = CURRENT_TIMESTAMP, delivered_by_name = ? WHERE id = ?`,
          [req.user!.name, orderId]
        );
        dbQuery.run(
          `INSERT INTO hq_notifications (recipient_role, type, related_order_id, title, message)
           VALUES ('ADMIN', 'ORDER_DELIVERED', ?, ?, ?)`,
          [orderId, `${order.order_number} delivered`, `${order.branch_name} confirmed receipt of delivery.`]
        );
      } else if (status === 'Cancelled' || status === 'Rejected') {
        if (status === 'Rejected' && !isAdmin) {
          throw Object.assign(new Error('Only Main Admin can reject orders'), { status: 403 });
        }
        if (!['Order Placed', 'Approved', 'Preparing'].includes(prev)) {
          throw new Error(`Orders in '${prev}' status cannot be ${status.toLowerCase()} directly.`);
        }

        // Release reserved stock back to available immediately
        for (const item of items) {
          const inv = dbQuery.get(`SELECT * FROM central_inventory WHERE material_id = ?`, [item.material_id]);
          if (inv) {
            const qty = Number(item.quantity);
            const prevPhys = Number(inv.physical_quantity);
            const prevRes = Number(inv.reserved_quantity);
            const nextRes = Math.max(0, Number((prevRes - qty).toFixed(4)));
            dbQuery.run(
              `UPDATE central_inventory SET reserved_quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`,
              [nextRes, item.material_id]
            );
            dbQuery.run(
              `INSERT INTO hq_stock_movements (material_id, transaction_type, physical_delta, reserved_delta, previous_physical, updated_physical, previous_reserved, updated_reserved, order_id, branch_id, responsible_account, reason)
               VALUES (?, 'Reservation released', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [item.material_id, -(prevRes - nextRes), prevPhys, prevPhys, prevRes, nextRes, orderId, order.branch_id, req.user!.name, `${status} ${order.order_number}`]
            );
          }
        }

        dbQuery.run(`UPDATE hq_orders SET status = ?, cancelled_at = CURRENT_TIMESTAMP WHERE id = ?`, [status, orderId]);

        if (status === 'Cancelled') {
          dbQuery.run(
            `INSERT INTO hq_notifications (recipient_role, type, related_order_id, title, message)
             VALUES ('ADMIN', 'ORDER_CANCELLED', ?, ?, ?)`,
            [orderId, `${order.order_number} cancelled`, `${order.branch_name} cancelled this order; reserved stock was released.`]
          );
        } else {
          dbQuery.run(
            `INSERT INTO hq_notifications (recipient_role, recipient_branch_id, type, related_order_id, title, message)
             VALUES ('BRANCH', ?, 'ORDER_REJECTED', ?, ?, ?)`,
            [order.branch_id, orderId, `${order.order_number} rejected`, notes ? `Reason: ${notes}` : 'Main Admin rejected this order and released stock.']
          );
        }
      }

      dbQuery.run(
        `INSERT INTO hq_order_status_history (order_id, previous_status, updated_status, updated_by, notes)
         VALUES (?, ?, ?, ?, ?)`,
        [orderId, prev, status, req.user!.name, (notes || '').trim() || `Status updated to ${status}`]
      );

      const resOrder = dbQuery.get(
        `SELECT o.*, b.branch_code, b.name as branch_name, b.location as branch_location
         FROM hq_orders o JOIN hq_branches b ON o.branch_id = b.id WHERE o.id = ?`,
        [orderId]
      );
      return hydrateOrders([resOrder])[0];
    });

    broadcastEvent('inventory:updated', { order_id: orderId, status });
    broadcastEvent('order:updated', { order_id: orderId, status, branch_id: updatedOrder.branch_id });
    broadcastEvent('notification:created', { order_id: orderId });

    return res.json(updatedOrder);
  } catch (err: any) {
    return res.status(err.status || 400).json({ error: err.message || 'Failed to update order status' });
  }
});

export default router;
