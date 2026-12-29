import { Router, Response } from 'express';
import { dbQuery } from '../db.js';
import { AuthenticatedRequest, authenticateToken } from '../middleware/auth.js';

const router = Router();

// GET notifications scoped strictly by role & branch_id
router.get('/', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  const isAdmin = req.user!.role === 'ADMIN';
  let rows: any[];
  if (isAdmin) {
    rows = dbQuery.all(
      `SELECT * FROM hq_notifications WHERE recipient_role = 'ADMIN' ORDER BY is_read ASC, id DESC LIMIT 40`
    );
  } else {
    rows = dbQuery.all(
      `SELECT * FROM hq_notifications WHERE recipient_role = 'BRANCH' AND recipient_branch_id = ? ORDER BY is_read ASC, id DESC LIMIT 40`,
      [req.user!.branch_id]
    );
  }
  // Count separately: the list above is capped
  const unread = isAdmin
    ? dbQuery.get(`SELECT COUNT(*) as c FROM hq_notifications WHERE recipient_role = 'ADMIN' AND is_read = 0`)
    : dbQuery.get(
        `SELECT COUNT(*) as c FROM hq_notifications WHERE recipient_role = 'BRANCH' AND recipient_branch_id = ? AND is_read = 0`,
        [req.user!.branch_id]
      );
  return res.json({ notifications: rows, unreadCount: Number(unread?.c || 0) });
});

router.patch('/:id/read', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const n = dbQuery.get(`SELECT * FROM hq_notifications WHERE id = ?`, [id]);
  if (!n) return res.status(404).json({ error: 'Notification not found' });
  const isOwn =
    n.recipient_role === req.user!.role && (n.recipient_role === 'ADMIN' || n.recipient_branch_id === req.user!.branch_id);
  if (!isOwn) {
    return res.status(403).json({ error: 'Access denied' });
  }
  dbQuery.run(`UPDATE hq_notifications SET is_read = 1 WHERE id = ?`, [id]);
  return res.json({ ok: true });
});

router.post('/read-all', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  if (req.user!.role === 'ADMIN') {
    dbQuery.run(`UPDATE hq_notifications SET is_read = 1 WHERE recipient_role = 'ADMIN'`);
  } else {
    dbQuery.run(`UPDATE hq_notifications SET is_read = 1 WHERE recipient_role = 'BRANCH' AND recipient_branch_id = ?`, [
      req.user!.branch_id,
    ]);
  }
  return res.json({ ok: true });
});

export default router;
