import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { attachRows, dbQuery } from '../db.js';
import { AuthenticatedRequest, authenticateToken, requireRole } from '../middleware/auth.js';
import { BLOCKED_PASSWORD_MESSAGE, isBlockedPassword } from '../security.js';
import { broadcastEvent } from '../events.js';
import { endSessions } from '../session.js';
import { createRouter, HttpError, sendError, text } from '../http.js';
import { shopTax } from '../pricing.js';
import { STATES, gstinProblem, indianMobile, looksLikePhone } from '../../shared/gst.js';
import { presentMaterial } from './hqInventory.js';

const router = createRouter();

// GET Admin Overview Bento Dashboard
router.get('/overview', authenticateToken, requireRole('ADMIN'), async (_req: AuthenticatedRequest, res: Response) => {
  const activeBranches = Number((await dbQuery.get(`SELECT COUNT(*) as c FROM hq_branches WHERE status = 'Active'`))?.c || 0);
  const totalBranches = Number((await dbQuery.get(`SELECT COUNT(*) as c FROM hq_branches`))?.c || 0);
  const totalMaterials = Number((await dbQuery.get(`SELECT COUNT(*) as c FROM hq_materials WHERE is_active = 1`))?.c || 0);
  const pendingOrders = Number(
    (await dbQuery.get(`SELECT COUNT(*) as c FROM hq_orders WHERE status IN ('Order Placed', 'Approved', 'Preparing')`))?.c || 0
  );

  const { gst_status } = await shopTax();
  const alerts = (await dbQuery
    .all(
      `SELECT m.*, ci.physical_quantity, ci.reserved_quantity
       FROM hq_materials m JOIN central_inventory ci ON ci.material_id = m.id
       WHERE m.is_active = 1 ORDER BY m.name COLLATE NOCASE`
    ))
    .map((r) => presentMaterial(r, 'ADMIN', gst_status))
    .filter((m) => m.stock_status !== 'Available')
    .sort((a, b) => a.orderable_quantity - b.orderable_quantity);

  const statusCounts = Object.fromEntries(
    (await dbQuery.all(`SELECT status, COUNT(*) as c FROM hq_orders GROUP BY status`)).map((r) => [r.status, Number(r.c)])
  );

  // Everything the warehouse still has to act on, oldest first
  const queue = await attachRows(
    await dbQuery.all(
      `SELECT o.*, b.branch_code, b.name as branch_name
       FROM hq_orders o JOIN hq_branches b ON o.branch_id = b.id
       WHERE o.status IN ('Order Placed', 'Approved', 'Preparing') ORDER BY o.id ASC`
    ),
    'items',
    'hq_order_items'
  );

  const recentOrders = await attachRows(
    await dbQuery.all(
    `SELECT o.*, b.branch_code, b.name as branch_name
     FROM hq_orders o
     JOIN hq_branches b ON o.branch_id = b.id
     ORDER BY o.id DESC LIMIT 8`
    ),
    'items',
    'hq_order_items'
  );

  const branches = await dbQuery.all(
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
router.get('/', authenticateToken, requireRole('ADMIN'), async (_req: AuthenticatedRequest, res: Response) => {
  const branches = await dbQuery.all(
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
router.get('/:id', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  const branchId = Number(req.params.id);
  const branch = await dbQuery.get(
    `SELECT b.*, u.id as user_id, u.username as login_username, u.email as login_email, u.last_login
     FROM hq_branches b
     LEFT JOIN users u ON u.branch_id = b.id AND u.role = 'BRANCH'
     WHERE b.id = ?`,
    [branchId]
  );
  if (!branch) return res.status(404).json({ error: 'Branch not found' });

  const orders = await attachRows(await dbQuery.all(`SELECT * FROM hq_orders WHERE branch_id = ? ORDER BY id DESC`, [branchId]), 'items', 'hq_order_items');

  // Ingredient quantity summaries grouped by measurement unit
  const unitSummaries = await dbQuery.all(
    `SELECT oi.unit_snapshot as unit, ROUND(SUM(oi.quantity), 2) as total_quantity, COUNT(DISTINCT oi.material_id) as distinct_materials
     FROM hq_order_items oi
     JOIN hq_orders o ON oi.order_id = o.id
     WHERE o.branch_id = ? AND o.status NOT IN ('Cancelled', 'Rejected')
     GROUP BY oi.unit_snapshot
     ORDER BY total_quantity DESC`,
    [branchId]
  );

  const ingredientTotals = await dbQuery.all(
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

/** Who the branch belongs to and, for a customer, what a bill needs. On edit, anything not supplied keeps its value. */
function readOwner(body: any, existing?: any) {
  const pick = (key: string): string => (body[key] !== undefined ? text(body[key]) : (existing?.[key] ?? ''));
  const ownership = pick('ownership');
  if (ownership !== 'OWN' && ownership !== 'CUSTOMER') {
    throw new HttpError(400, 'Choose whether this is your own cart or a separate business.');
  }
  const owner = {
    ownership,
    legal_name: pick('legal_name'),
    gstin: pick('gstin').toUpperCase(),
    state_code: pick('state_code'),
    billing_address: pick('billing_address'),
    whatsapp: pick('whatsapp'),
  };
  if (owner.state_code && !STATES[owner.state_code]) throw new HttpError(400, 'Please choose a state from the list.');
  const problem = gstinProblem(owner.gstin, owner.state_code);
  if (problem) throw new HttpError(400, problem);
  if (owner.whatsapp) {
    const mobile = indianMobile(owner.whatsapp);
    if (!mobile) throw new HttpError(400, 'WhatsApp number must be a 10-digit Indian mobile number.');
    owner.whatsapp = mobile;
  }
  if (ownership === 'CUSTOMER') {
    if (!owner.state_code) throw new HttpError(400, "Choose the customer's state. It decides which GST applies.");
    if (!owner.whatsapp) throw new HttpError(400, 'Add a WhatsApp number. Bills will be sent to it.');
  }
  return owner;
}

function assertPhone(phone: string) {
  if (phone && !looksLikePhone(phone)) throw new HttpError(400, "That phone number doesn't look right.");
}

/** Sign-in accepts a username, an email or a branch ID, so no value may be shared between accounts. */
async function assertSignInFree(value: string, label: string) {
  const taken =
    await dbQuery.get(`SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)`, [value, value]) ||
    await dbQuery.get(`SELECT id FROM hq_branches WHERE LOWER(branch_code) = LOWER(?)`, [value]);
  if (taken) throw new HttpError(409, `${label} "${value}" is already in use.`);
}

async function nextBranchCode(): Promise<string> {
  let n = Number((await dbQuery.get(`SELECT COALESCE(MAX(id), 0) as m FROM hq_branches`))?.m || 0) + 1;
  while (await dbQuery.get(`SELECT id FROM hq_branches WHERE branch_code = ?`, [`WW-${String(n).padStart(3, '0')}`])) n++;
  return `WW-${String(n).padStart(3, '0')}`;
}

// POST create new branch + login credentials (Admin Only)
router.post('/', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  const [name, location, contact, phone] = ['name', 'location', 'contact_person', 'phone'].map((k) => text(req.body[k]));
  const username = text(req.body.username).toLowerCase();
  const password = String(req.body.password ?? '');

  if (!name || !location || !contact || !username) {
    return res.status(400).json({ error: 'Branch name, location, contact person and login username are required.' });
  }
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (isBlockedPassword(password)) return res.status(400).json({ error: BLOCKED_PASSWORD_MESSAGE });

  try {
    assertPhone(phone);
    const owner = readOwner(req.body);
    const passwordHash = bcrypt.hashSync(password, 10);
    const created = await dbQuery.transaction(async () => {
      const code = text(req.body.branch_code).toUpperCase() || await nextBranchCode();
      const email = text(req.body.email).toLowerCase() || `${username}@waffleandwhisk.com`;
      await assertSignInFree(code, 'Branch ID');
      await assertSignInFree(username, 'Username');
      await assertSignInFree(email, 'Email');

      const branchId = (await dbQuery.run(
        `INSERT INTO hq_branches (branch_code, name, location, contact_person, phone, status, ownership, legal_name, gstin, state_code, billing_address, whatsapp)
         VALUES (?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, ?)`,
        [code, name, location, contact, phone, owner.ownership, owner.legal_name, owner.gstin, owner.state_code, owner.billing_address, owner.whatsapp]
      )).lastInsertRowid;
      await dbQuery.run(
        `INSERT INTO users (name, email, username, phone, password_hash, role, status, branch_id)
         VALUES (?, ?, ?, ?, ?, 'BRANCH', 'ACTIVE', ?)`,
        [name, email, username, phone, passwordHash, branchId]
      );
      return await dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [branchId]);
    });

    await broadcastEvent('branch:updated', { branch_id: created.id }, { role: 'ADMIN' });
    return res.status(201).json(created);
  } catch (err) {
    return sendError(res, err, 'Failed to create branch');
  }
});

// PUT edit branch or toggle Active/Inactive (Admin Only)
router.put('/:id', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  const branchId = Number(req.params.id);
  const existing = await dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [branchId]);
  if (!existing) return res.status(404).json({ error: 'Branch not found' });

  const { status } = req.body;
  if (status !== undefined && status !== 'Active' && status !== 'Inactive') {
    return res.status(400).json({ error: 'Status must be Active or Inactive.' });
  }
  const nextStatus = status ?? existing.status;
  const [name, location, contact] = ['name', 'location', 'contact_person'].map((k) => text(req.body[k]) || existing[k]);
  const phone = req.body.phone !== undefined ? text(req.body.phone) : existing.phone;
  let owner: ReturnType<typeof readOwner>;
  try {
    if (phone !== existing.phone) assertPhone(phone);
    owner = readOwner(req.body, existing);
  } catch (err) {
    return sendError(res, err, 'Failed to update branch');
  }

  await dbQuery.transaction(async () => {
    await dbQuery.run(`UPDATE hq_branches SET name = ?, location = ?, contact_person = ?, phone = ?, status = ?,
       ownership = ?, legal_name = ?, gstin = ?, state_code = ?, billing_address = ?, whatsapp = ? WHERE id = ?`, [
      name,
      location,
      contact,
      phone,
      nextStatus,
      owner.ownership,
      owner.legal_name,
      owner.gstin,
      owner.state_code,
      owner.billing_address,
      owner.whatsapp,
      branchId,
    ]);
    await dbQuery.run(`UPDATE users SET status = ?, name = ? WHERE branch_id = ? AND role = 'BRANCH'`, [
      nextStatus === 'Active' ? 'ACTIVE' : 'DISABLED',
      name,
      branchId,
    ]);
  });

  await broadcastEvent('branch:updated', { branch_id: branchId, status: nextStatus }, { branchId });
  // After the event above, so open pages learn why they were signed out
  if (nextStatus === 'Inactive' && existing.status === 'Active') {
    for (const u of await dbQuery.all(`SELECT id FROM users WHERE branch_id = ? AND role = 'BRANCH'`, [branchId])) await endSessions(u.id);
  }
  return res.json(await dbQuery.get(`SELECT * FROM hq_branches WHERE id = ?`, [branchId]));
});

// POST reset branch password (Admin Only)
router.post('/:id/reset-password', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  const branchId = Number(req.params.id);
  const new_password = String(req.body.new_password ?? '');
  if (new_password.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }
  if (isBlockedPassword(new_password)) return res.status(400).json({ error: BLOCKED_PASSWORD_MESSAGE });
  const user = await dbQuery.get(`SELECT id FROM users WHERE branch_id = ? AND role = 'BRANCH'`, [branchId]);
  if (!user) return res.status(404).json({ error: 'Branch login account not found' });

  const hash = bcrypt.hashSync(new_password, 10);
  await dbQuery.transaction(async () => {
    await dbQuery.run(`UPDATE users SET password_hash = ? WHERE id = ?`, [hash, user.id]);
    await endSessions(user.id);
  });
  return res.json({ message: 'Branch login password reset successfully' });
});

export default router;
