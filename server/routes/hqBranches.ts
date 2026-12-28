import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { dbQuery } from '../db.js';
import { AuthenticatedRequest, authenticateToken, requireRole } from '../middleware/auth.js';
import { BLOCKED_PASSWORD_MESSAGE, isBlockedPassword } from '../security.js';
import { broadcastEvent } from '../events.js';
import { HttpError, sendError, text } from '../http.js';
import { presentMaterial } from './hqInventory.js';

const router = Router();

// GET Admin Overview Bento Dashboard
router.get('/overview', authenticateToken, requireRole('ADMIN'), (_req: AuthenticatedRequest, res: Response) => {
  const activeBranches = Number(dbQuery.get(`SELECT COUNT(*) as c FROM hq_branches WHERE status = 'Active'`)?.c || 0);
  const totalBranches = Number(dbQuery.get(`SELECT COUNT(*) as c FROM hq_branches`)?.c || 0);
  const totalMaterials = Number(dbQuery.get(`SELECT COUNT(*) as c FROM hq_materials WHERE is_active = 1`)?.c || 0);
  const pendingOrders = Number(
    dbQuery.get(`SELECT COUNT(*) as c FROM hq_orders WHERE status IN ('Order Placed', 'Approved', 'Preparing')`)?.c || 0
  );

  const alerts = dbQuery
    .all(
      `SELECT m.*, ci.physical_quantity, ci.reserved_quantity
       FROM hq_materials m JOIN central_inventory ci ON ci.material_id = m.id
       WHERE m.is_active = 1 ORDER BY m.name COLLATE NOCASE`
    )
    .map((r) => presentMaterial(r, true))
    .filter((m) => m.stock_status !== 'Available')
    .sort((a, b) => a.orderable_quantity - b.orderable_quantity);

  const statusCounts = Object.fromEntries(
    dbQuery.all(`SELECT status, COUNT(*) as c FROM hq_orders GROUP BY status`).map((r) => [r.status, Number(r.c)])
  );

  // Everything the warehouse still has to act on, oldest first
  const queue = dbQuery
    .all(
      `SELECT o.*, b.branch_code, b.name as branch_name
       FROM hq_orders o JOIN hq_branches b ON o.branch_id = b.id
       WHERE o.status IN ('Order Placed', 'Approved', 'Preparing') ORDER BY o.id ASC`
    )
    .map((o) => ({ ...o, items: dbQuery.all(`SELECT * FROM hq_order_items WHERE order_id = ?`, [o.id]) }));

  const recentOrders = dbQuery.all(
    `SELECT o.*, b.branch_code, b.name as branch_name
     FROM hq_orders o
     JOIN hq_branches b ON o.branch_id = b.id
     ORDER BY o.id DESC LIMIT 8`
  ).map((o) => ({
    ...o,
    items: dbQuery.all(`SELECT * FROM hq_order_items WHERE order_id = ?`, [o.id]),
  }));

  const branches = dbQuery.all(
    `SELECT b.*,
            (SELECT COUNT(*) FROM hq_orders o WHERE o.branch_id = b.id) as total_orders,
            (SELECT COUNT(*) FROM hq_orders o WHERE o.branch_id = b.id AND o.status IN ('Order Placed', 'Approved', 'Preparing', 'Dispatched')) as pending_orders,
            (SELECT MAX(o.created_at) FROM hq_orders o WHERE o.branch_id = b.id) as last_order_date
     FROM hq_branches b ORDER BY b.id ASC`
  );

  return res.json({
    metrics: {
      activeBranches,
      totalBranches,
      totalMaterials,
      pendingOrders,
      lowStockCount: alerts.length,
    },
    alerts,
    statusCounts,
    queue,
    recentOrders,
    branches,
  });
});

// GET all branches (Admin Only)
router.get('/', authenticateToken, requireRole('ADMIN'), (_req: AuthenticatedRequest, res: Response) => {
  const branches = dbQuery.all(
    `SELECT b.*,
            u.username as login_username, u.email as login_email, u.last_login,
            (SELECT COUNT(*) FROM hq_orders o WHERE o.branch_id = b.id) as total_orders,
            (SELECT COUNT(*) FROM hq_orders o WHERE o.branch_id = b.id AND o.status IN ('Order Placed', 'Approved', 'Preparing', 'Dispatched')) as pending_orders,
            (SELECT MAX(o.created_at) FROM hq_orders o WHERE o.branch_id = b.id) as last_order_date
     FROM hq_branches b
     LEFT JOIN users u ON u.branch_id = b.id AND u.role = 'BRANCH'
     ORDER BY b.id ASC`
  );
  return res.json(branches);
});

// GET single branch detail (Admin Only)
router.get('/:id', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const branchId = Number(req.params.id);
  const branch = dbQuery.get(
    `SELECT b.*, u.id as user_id, u.username as login_username, u.email as login_email, u.last_login
     FROM hq_branches b
     LEFT JOIN users u ON u.branch_id = b.id AND u.role = 'BRANCH'
     WHERE b.id = ?`,
    [branchId]
  );
  if (!branch) return res.status(404).json({ error: 'Branch not found' });

  const orders = dbQuery.all(`SELECT * FROM hq_orders WHERE branch_id = ? ORDER BY id DESC`, [branchId]).map((o) => ({
    ...o,
    items: dbQuery.all(`SELECT * FROM hq_order_items WHERE order_id = ?`, [o.id]),
  }));

  // Ingredient quantity summaries grouped by measurement unit
  const unitSummaries = dbQuery.all(
    `SELECT oi.unit_snapshot as unit, ROUND(SUM(oi.quantity), 2) as total_quantity, COUNT(DISTINCT oi.material_id) as distinct_materials
     FROM hq_order_items oi
     JOIN hq_orders o ON oi.order_id = o.id
     WHERE o.branch_id = ? AND o.status NOT IN ('Cancelled', 'Rejected')
     GROUP BY oi.unit_snapshot
     ORDER BY total_quantity DESC`,
    [branchId]
  );

  const ingredientTotals = dbQuery.all(
    `SELECT oi.material_name_snapshot as material_name, oi.unit_snapshot as unit, oi.image_path_snapshot as image_path,
            ROUND(SUM(oi.quantity), 2) as total_quantity
     FROM hq_order_items oi
     JOIN hq_orders o ON oi.order_id = o.id
     WHERE o.branch_id = ? AND o.status NOT IN ('Cancelled', 'Rejected')
     GROUP BY oi.material_id, oi.unit_snapshot
     ORDER BY total_quantity DESC`,
    [branchId]
  );

  return res.json({
    branch,
    orders,
    unitSummaries,
    ingredientTotals,
  });
});

/** Sign-in accepts a username, an email or a branch ID, so no value may be shared between accounts. */
function assertSignInFree(value: string, label: string) {
  const taken =
    dbQuery.get(`SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)`, [value, value]) ||
    dbQuery.get(`SELECT id FROM hq_branches WHERE LOWER(branch_code) = LOWER(?)`, [value]);
  if (taken) throw new HttpError(409, `${label} "${value}" is already in use.`);
}

function nextBranchCode(): string {
  let n = Number(dbQuery.get(`SELECT COALESCE(MAX(id), 0) as m FROM hq_branches`)?.m || 0) + 1;
  while (dbQuery.get(`SELECT id FROM hq_branches WHERE branch_code = ?`, [`WW-${String(n).padStart(3, '0')}`])) n++;
  return `WW-${String(n).padStart(3, '0')}`;
}

// POST create new branch + login credentials (Admin Only)
router.post('/', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const [name, location, contact, phone] = ['name', 'location', 'contact_person', 'phone'].map((k) => text(req.body[k]));
  const username = text(req.body.username).toLowerCase();
  const password = String(req.body.password ?? '');

  if (!name || !location || !contact || !username) {
    return res.status(400).json({ error: 'Branch name, location, contact person and login username are required.' });
  }
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (isBlockedPassword(password)) return res.status(400).json({ error: BLOCKED_PASSWORD_MESSAGE });

  try {
    const created = dbQuery.transaction(() => {
      const code = text(req.body.branch_code).toUpperCase() || nextBranchCode();
      const email = text(req.body.email).toLowerCase() || `${username}@waffleandwhisk.com`;
      assertSignInFree(code, 'Branch ID');
      assertSignInFree(username, 'Username');
      assertSignInFree(email, 'Email');

      const branchId = dbQuery.run(
        `INSERT INTO hq_branches (branch_code, name, location, contact_person, phone, status) VALUES (?, ?, ?, ?, ?, 'Active')`,
        [code, name, location, contact, phone]
      ).lastInsertRowid;
      dbQuery.run(
        `INSERT INTO users (name, email, username, phone, password_hash, role, status, branch_id)
         VALUES (?, ?, ?, ?, ?, 'BRANCH', 'ACTIVE', ?)`,
        [name, email, username, phone, bcrypt.hashSync(password, 10), branchId]
      );
      return dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [branchId]);
    });

    broadcastEvent('branch:updated', { branch_id: created.id }, { role: 'ADMIN' });
    return res.status(201).json(created);
  } catch (err) {
    return sendError(res, err, 'Failed to create branch');
  }
});

// PUT edit branch or toggle Active/Inactive (Admin Only)
router.put('/:id', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const branchId = Number(req.params.id);
  const existing = dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [branchId]);
  if (!existing) return res.status(404).json({ error: 'Branch not found' });

  const { status } = req.body;
  if (status !== undefined && status !== 'Active' && status !== 'Inactive') {
    return res.status(400).json({ error: 'Status must be Active or Inactive.' });
  }
  const nextStatus = status ?? existing.status;
  const [name, location, contact] = ['name', 'location', 'contact_person'].map((k) => text(req.body[k]) || existing[k]);
  const phone = req.body.phone !== undefined ? text(req.body.phone) : existing.phone;

  dbQuery.transaction(() => {
    dbQuery.run(`UPDATE hq_branches SET name = ?, location = ?, contact_person = ?, phone = ?, status = ? WHERE id = ?`, [
      name,
      location,
      contact,
      phone,
      nextStatus,
      branchId,
    ]);
    dbQuery.run(`UPDATE users SET status = ?, name = ? WHERE branch_id = ? AND role = 'BRANCH'`, [
      nextStatus === 'Active' ? 'ACTIVE' : 'DISABLED',
      name,
      branchId,
    ]);
  });

  broadcastEvent('branch:updated', { branch_id: branchId, status: nextStatus }, { branchId });
  return res.json(dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [branchId]));
});

// POST reset branch password (Admin Only)
router.post('/:id/reset-password', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const branchId = Number(req.params.id);
  const new_password = String(req.body.new_password ?? '');
  if (new_password.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }
  if (isBlockedPassword(new_password)) return res.status(400).json({ error: BLOCKED_PASSWORD_MESSAGE });
  const user = dbQuery.get(`SELECT id FROM users WHERE branch_id = ? AND role = 'BRANCH'`, [branchId]);
  if (!user) return res.status(404).json({ error: 'Branch login account not found' });

  dbQuery.run(`UPDATE users SET password_hash = ? WHERE id = ?`, [bcrypt.hashSync(new_password, 10), user.id]);
  return res.json({ message: 'Branch login password reset successfully' });
});

export default router;
