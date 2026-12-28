import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { dbQuery } from '../db.js';

if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  console.warn('JWT_SECRET is not set: sign-in tokens use the default key from the source code. Set it before going live.');
}
export const JWT_SECRET = process.env.JWT_SECRET || 'waffle_wisk_secret_key_2026_super_secure';

export type AppRole = 'ADMIN' | 'BRANCH';
export type CanonicalRole = 'ADMIN' | 'BRANCH';

export function normalizeRole(role?: string | null): CanonicalRole {
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return 'ADMIN';
  return 'BRANCH';
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  username: string;
  role: CanonicalRole;
  branch_id?: number | null;
  branch_code?: string | null;
  branch_name?: string | null;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction): any {
  const authHeader = req.headers['authorization'];
  const headerToken = authHeader && authHeader.split(' ')[1];
  const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
  const token = headerToken || queryToken;

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as AuthUser;
    // Verify active user & active branch in DB on every request
    const dbUser = dbQuery.get(
      `SELECT u.id, u.name, u.email, u.username, u.role, u.status, u.branch_id,
              b.branch_code, b.name as branch_name, b.status as branch_status
       FROM users u
       LEFT JOIN hq_branches b ON u.branch_id = b.id
       WHERE u.id = ?`,
      [decoded.id]
    );

    if (!dbUser || dbUser.status !== 'ACTIVE') {
      return res.status(401).json({ error: 'Account is inactive or unavailable' });
    }

    const canonicalRole = normalizeRole(dbUser.role);
    if (canonicalRole === 'BRANCH' && dbUser.branch_status !== 'Active') {
      return res.status(401).json({ error: 'This branch account has been deactivated by Main Admin.' });
    }

    req.user = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      username: dbUser.username,
      role: canonicalRole,
      branch_id: dbUser.branch_id || null,
      branch_code: dbUser.branch_code || null,
      branch_name: dbUser.branch_name || null,
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

export function requireRole(...roles: string[]) {
  const allowed = new Set(roles.map((r) => normalizeRole(r)));
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): any => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowed.has(req.user.role)) {
      return res.status(403).json({
        error: 'Access denied: Insufficient permissions for this action.',
      });
    }
    return next();
  };
}
