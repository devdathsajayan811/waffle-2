import { Router, Response } from 'express';
import { dbQuery } from '../db.js';
import { text } from '../http.js';
import { AuthenticatedRequest, authenticateToken, requireRole } from '../middleware/auth.js';

const router = Router();

// Get Business Settings
router.get('/', authenticateToken, (_req, res) => {
  const settings = dbQuery.get('SELECT * FROM business_settings WHERE id = 1');
  return res.json(settings);
});

// Update Business Settings (Admin Only)
router.put('/', authenticateToken, requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  // Only fields present in the request change; everything else keeps its saved value
  const fields = ['business_name', 'logo_url', 'address', 'phone', 'email', 'gstin', 'currency_symbol', 'receipt_footer'];
  const numeric = ['default_gst_percent', 'low_stock_threshold_default'];
  const changes: Array<[string, string | number]> = [];
  for (const f of fields) if (req.body[f] !== undefined) changes.push([f, text(req.body[f])]);
  for (const f of numeric) {
    if (req.body[f] === undefined) continue;
    const n = Number(req.body[f]);
    if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: `${f} must be a positive number` });
    changes.push([f, n]);
  }
  if (changes.some(([f, v]) => f === 'business_name' && !v)) {
    return res.status(400).json({ error: 'Brand name is required' });
  }
  if (changes.length) {
    dbQuery.run(
      `UPDATE business_settings SET ${changes.map(([f]) => `${f} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = 1`,
      changes.map(([, v]) => v)
    );
  }

  const updated = dbQuery.get('SELECT * FROM business_settings WHERE id = 1');

  dbQuery.run(
    `INSERT INTO audit_logs (action, user_id, user_name, user_role, description) VALUES (?, ?, ?, ?, ?)`,
    ['UPDATE_SETTINGS', req.user!.id, req.user!.name, req.user!.role, 'Updated business settings & POS configuration']
  );

  return res.json(updated);
});

export default router;
