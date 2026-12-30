import { Response } from 'express';
import { dbQuery } from '../db.js';
import { broadcastEvent } from '../events.js';
import { createRouter, text } from '../http.js';
import { STATES, gstinProblem, isGstStatus, looksLikePhone } from '../../shared/gst.js';
import { AuthenticatedRequest, authenticateToken, requireRole } from '../middleware/auth.js';
import { tursoUrl } from '../security.js';

const router = createRouter();

function settingsProblem(next: any, saved: any): string | null {
  if (next.phone && next.phone !== saved.phone && !looksLikePhone(next.phone)) return "That phone number doesn't look right.";
  if (next.default_gst_percent > 100) return 'default_gst_percent must be at most 100';
  if (!isGstStatus(next.gst_status)) return 'Please choose a GST status.';
  if (next.state_code && !STATES[next.state_code]) return 'Please choose a state from the list.';
  if (next.gst_status === 'UNREGISTERED' && next.gstin) return 'An unregistered shop has no GSTIN. Remove it, or choose another GST status.';
  if ((next.gst_status === 'REGULAR' || next.gst_status === 'COMPOSITION') && !(next.gstin && next.state_code)) {
    return 'A GST-registered shop needs its GSTIN and state.';
  }
  return gstinProblem(next.gstin, next.state_code);
}

// Get Business Settings
router.get('/', authenticateToken, async (_req, res) => {
  const settings = await dbQuery.get('SELECT * FROM business_settings WHERE id = 1');
  return res.json(settings);
});

// When the data was last backed up (Admin Only)
router.get('/backups', authenticateToken, requireRole('ADMIN'), async (_req, res) => {
  if (tursoUrl) return res.json({ online: true, count: 0, last: null });
  const { listBackups } = await import('../backup.js');
  const backups = listBackups();
  return res.json({ online: false, count: backups.length, last: backups[0]?.createdAt ?? null });
});

// Update Business Settings (Admin Only)
router.put('/', authenticateToken, requireRole('ADMIN'), async (req: AuthenticatedRequest, res: Response) => {
  // Only fields present in the request change; everything else keeps its saved value
  const fields = ['business_name', 'logo_url', 'address', 'phone', 'email', 'gstin', 'gst_status', 'state_code', 'currency_symbol', 'receipt_footer'];
  const numeric = ['default_gst_percent', 'low_stock_threshold_default'];
  const changes: Array<[string, string | number]> = [];
  for (const f of fields) if (req.body[f] !== undefined) changes.push([f, f === 'gstin' ? text(req.body[f]).toUpperCase() : text(req.body[f])]);
  if (req.body.price_includes_gst !== undefined) changes.push(['price_includes_gst', req.body.price_includes_gst ? 1 : 0]);
  for (const f of numeric) {
    if (req.body[f] === undefined) continue;
    const n = Number(req.body[f]);
    if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: `${f} must be a positive number` });
    changes.push([f, n]);
  }
  if (changes.some(([f, v]) => f === 'business_name' && !v)) {
    return res.status(400).json({ error: 'Brand name is required' });
  }
  const saved = await dbQuery.get('SELECT * FROM business_settings WHERE id = 1');
  const next = { ...saved, ...Object.fromEntries(changes) };
  const problem = settingsProblem(next, saved);
  if (problem) return res.status(400).json({ error: problem });

  if (changes.length) {
    await dbQuery.run(
      `UPDATE business_settings SET ${changes.map(([f]) => `${f} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = 1`,
      changes.map(([, v]) => v)
    );
  }

  // What customers pay may have changed
  if (['gst_status', 'state_code', 'price_includes_gst'].some((k) => next[k] !== saved[k])) {
    await broadcastEvent('inventory:updated', { action: 'tax_changed' });
  }

  const updated = await dbQuery.get('SELECT * FROM business_settings WHERE id = 1');

  await dbQuery.run(
    `INSERT INTO audit_logs (action, user_id, user_name, user_role, description) VALUES (?, ?, ?, ?, ?)`,
    ['UPDATE_SETTINGS', req.user!.id, req.user!.name, req.user!.role, 'Updated business settings & POS configuration']
  );

  return res.json(updated);
});

export default router;
