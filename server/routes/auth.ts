import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { dbQuery } from '../db.js';
import { createRouter, HttpError, sendError, text } from '../http.js';
import { assertMayTryPassword, passwordWasRight } from '../loginLimit.js';
import { endSessions, issueTicket, issueToken } from '../session.js';
import { BLOCKED_PASSWORD_MESSAGE, isBlockedPassword } from '../security.js';
import { AuthenticatedRequest, authenticateToken, normalizeRole } from '../middleware/auth.js';

const router = createRouter();

// Unified Login (Auto-detects ADMIN vs BRANCH role)
router.post('/login', async (req, res) => {
  const term = text(req.body.identifier);
  const password = String(req.body.password ?? '');

  if (!term || !password) {
    return res.status(400).json({ error: 'Account ID / email and password are required' });
  }

  const user = await dbQuery.get(
    `SELECT u.*, b.branch_code, b.name as branch_name, b.location as branch_location, b.contact_person, b.phone as branch_phone, b.status as branch_status, b.ownership as branch_ownership
     FROM users u
     LEFT JOIN hq_branches b ON u.branch_id = b.id
     WHERE (LOWER(u.email) = LOWER(?) OR LOWER(u.username) = LOWER(?) OR LOWER(b.branch_code) = LOWER(?))`,
    [term, term, term]
  );

  // One count per account, however it was typed: username, email or branch ID
  const account = user ? `user:${user.id}` : term.toLowerCase();
  try {
    await assertMayTryPassword(req.ip, account);
  } catch (err) {
    return sendError(res, err, 'Sign-in failed');
  }

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "That ID and password don't match an account. Check both and try again." });
  }

  await passwordWasRight(req.ip, account);

  const canonicalRole = normalizeRole(user.role);
  if (user.status !== 'ACTIVE' || (canonicalRole === 'BRANCH' && user.branch_status !== 'Active')) {
    return res.status(403).json({ error: 'This account is switched off. Ask the warehouse admin to turn it back on.' });
  }

  if (isBlockedPassword(password)) {
    return res.status(403).json({
      error:
        canonicalRole === 'ADMIN'
          ? 'Demo passwords are switched off on this site. Set ADMIN_PASSWORD on the server and restart it.'
          : 'Demo passwords are switched off on this site. Ask the warehouse admin to set a new one for your branch.',
    });
  }

  await dbQuery.run('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);

  await dbQuery.run(
    'INSERT INTO audit_logs (action, user_id, user_name, user_role, description) VALUES (?, ?, ?, ?, ?)',
    ['LOGIN', user.id, user.name, canonicalRole, `${user.name} signed into Waffle HQ.`]
  );

  const payload = {
    status: user.status,
    branch_status: user.branch_status || null,
    contact_person: user.contact_person || null,
    branch_phone: user.branch_phone || null,
    id: user.id,
    name: user.name,
    email: user.email,
    username: user.username,
    role: canonicalRole,
    branch_id: user.branch_id || null,
    branch_code: user.branch_code || null,
    branch_name: user.branch_name || null,
    branch_location: user.branch_location || null,
    branch_ownership: user.branch_ownership || null,
  };

  const token = await issueToken(user.id);
  const settings = await dbQuery.get('SELECT * FROM business_settings WHERE id = 1');

  return res.json({
    token,
    user: payload,
    settings,
  });
});

// Get Current User Profile
router.get('/me', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
  const user = await dbQuery.get(
    `SELECT u.id, u.name, u.email, u.username, u.phone, u.role, u.status, u.branch_id, u.created_at, u.last_login,
            b.branch_code, b.name as branch_name, b.location as branch_location, b.contact_person, b.phone as branch_phone, b.status as branch_status, b.ownership as branch_ownership
     FROM users u
     LEFT JOIN hq_branches b ON u.branch_id = b.id
     WHERE u.id = ?`,
    [req.user.id]
  );
  if (!user) return res.status(404).json({ error: 'User not found' });
  const settings = await dbQuery.get('SELECT * FROM business_settings WHERE id = 1');
  return res.json({
    user: { ...user, role: normalizeRole(user.role) },
    settings,
  });
});

// Swap the login token for a one-use ticket that opens the live-update stream
router.post('/stream-ticket', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  return res.json({ ticket: issueTicket(req.headers.authorization!.split(' ')[1]) });
});

// Change Password (signs out every other device)
router.post('/change-password', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const [currentPassword, newPassword, confirmPassword] = ['currentPassword', 'newPassword', 'confirmPassword'].map((k) =>
    String(req.body[k] ?? '')
  );

  if (!currentPassword || !newPassword || !confirmPassword) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'New password and confirmation do not match' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long' });
  }
  if (isBlockedPassword(newPassword)) return res.status(400).json({ error: BLOCKED_PASSWORD_MESSAGE });

  const user = await dbQuery.get('SELECT * FROM users WHERE id = ?', [req.user!.id]);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const account = `user:${user.id}`;
  try {
    await assertMayTryPassword(req.ip, account);
    if (!bcrypt.compareSync(currentPassword, user.password_hash)) throw new HttpError(400, 'Current password is incorrect');
  } catch (err) {
    return sendError(res, err, 'Failed to change password');
  }
  await passwordWasRight(req.ip, account);

  const newHash = bcrypt.hashSync(newPassword, 10);
  await dbQuery.transaction(async () => {
    await dbQuery.run('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, user.id]);
    await endSessions(user.id);
  });

  // A new token keeps this device signed in
  return res.json({ message: 'Password updated successfully', token: await issueToken(user.id) });
});

export default router;
