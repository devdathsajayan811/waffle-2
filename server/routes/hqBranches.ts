import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { dbQuery } from '../db.js';
import { AuthenticatedRequest, authenticateToken, requireRole } from '../middleware/auth.js';
import { broadcastEvent } from '../events.js';

const router = Router();

// GET Admin Overview Bento Dashboard
router.get('/overview', authenticateToken, requireRole('ADMIN'), (_req: AuthenticatedRequest, res: Response) => {
  const activeBranches = Number(dbQuery.get(`SELECT COUNT(*) as c FROM hq_branches WHERE status = 'Active'`)?.c || 0);
  const totalBranches = Number(dbQuery.get(`SELECT COUNT(*) as c FROM hq_branches`)?.c || 0);
  const totalMaterials = Number(dbQuery.get(`SELECT COUNT(*) as c FROM hq_materials WHERE is_active = 1`)?.c || 0);
  const pendingOrders = Number(
    dbQuery.get(`SELECT COUNT(*) as c FROM hq_orders WHERE status IN ('Order Placed', 'Approved', 'Preparing')`)?.c || 0
  );

  const alerts = dbQuery.all(
    `SELECT m.id, m.sku, m.name, m.category, m.image_path, m.unit, m.low_stock_threshold,
            ci.physical_quantity, ci.reserved_quantity,
            ROUND(ci.physical_quantity - ci.reserved_quantity, 4) as available_quantity
     FROM hq_materials m
     JOIN central_inventory ci ON ci.material_id = m.id
     WHERE m.is_active = 1 AND ROUND(ci.physical_quantity - ci.reserved_quantity, 4) <= m.low_stock_threshold
     ORDER BY available_quantity ASC`
  );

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

// POST create new branch + login credentials (Admin Only)
router.post('/', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const { name, branch_code, location, contact_person, phone, username, email, password } = req.body;
  if (!name || !location || !contact_person || !username || !password) {
    return res.status(400).json({ error: 'Branch name, location, contact person, login ID, and password are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const nextIdx = Number(dbQuery.get(`SELECT COALESCE(MAX(id), 0) as m FROM hq_branches`)?.m || 0) + 1;
  const code = (branch_code || `WW-${String(nextIdx).padStart(3, '0')}`).trim().toUpperCase();

  if (dbQuery.get(`SELECT id FROM hq_branches WHERE branch_code = ?`, [code])) {
    return res.status(400).json({ error: `Branch ID '${code}' already exists.` });
  }
  const cleanUser = username.trim().toLowerCase();
  const cleanEmail = (email || `${cleanUser}@waffleandwhisk.com`).trim().toLowerCase();

  if (dbQuery.get(`SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?`, [cleanUser, cleanEmail])) {
    return res.status(400).json({ error: 'Login username or email is already in use.' });
  }

  const created = dbQuery.transaction(() => {
    const bRes = dbQuery.run(
      `INSERT INTO hq_branches (branch_code, name, location, contact_person, phone, status) VALUES (?, ?, ?, ?, ?, 'Active')`,
      [code, name.trim(), location.trim(), contact_person.trim(), phone || '']
    );
    const branchId = bRes.lastInsertRowid;
    const hash = bcrypt.hashSync(password, 10);

    dbQuery.run(
      `INSERT INTO users (name, email, username, phone, password_hash, role, status, branch_id)
       VALUES (?, ?, ?, ?, ?, 'BRANCH', 'ACTIVE', ?)`,
      [name.trim(), cleanEmail, cleanUser, phone || '', hash, branchId]
    );

    return dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [branchId]);
  });

  broadcastEvent('branch:updated', { branch_id: created.id });
  return res.status(201).json(created);
});

// PUT edit branch or toggle Active/Inactive (Admin Only)
router.put('/:id', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const branchId = Number(req.params.id);
  const existing = dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [branchId]);
  if (!existing) return res.status(404).json({ error: 'Branch not found' });

  const { name, location, contact_person, phone, status } = req.body;
  const nextStatus = status === 'Inactive' ? 'Inactive' : status === 'Active' ? 'Active' : existing.status;

  dbQuery.transaction(() => {
    dbQuery.run(
      `UPDATE hq_branches SET name = ?, location = ?, contact_person = ?, phone = ?, status = ? WHERE id = ?`,
      [
        name ? name.trim() : existing.name,
        location ? location.trim() : existing.location,
        contact_person ? contact_person.trim() : existing.contact_person,
        phone !== undefined ? phone : existing.phone,
        nextStatus,
        branchId,
      ]
    );

    dbQuery.run(
      `UPDATE users SET status = ?, name = ? WHERE branch_id = ? AND role = 'BRANCH'`,
      [nextStatus === 'Active' ? 'ACTIVE' : 'DISABLED', name ? name.trim() : existing.name, branchId]
    );
  });

  broadcastEvent('branch:updated', { branch_id: branchId, status: nextStatus });
  return res.json(dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [branchId]));
});

// POST reset branch password (Admin Only)
router.post('/:id/reset-password', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const branchId = Number(req.params.id);
  const { new_password } = req.body;
  if (!new_password || new_password.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }
  const user = dbQuery.get(`SELECT id FROM users WHERE branch_id = ? AND role = 'BRANCH'`, [branchId]);
  if (!user) return res.status(404).json({ error: 'Branch login account not found' });

  dbQuery.run(`UPDATE users SET password_hash = ? WHERE id = ?`, [bcrypt.hashSync(new_password, 10), user.id]);
  return res.json({ message: 'Branch login password reset successfully' });
});

export default router;
