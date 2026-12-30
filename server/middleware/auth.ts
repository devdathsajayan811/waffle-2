import { Request, Response, NextFunction } from 'express';
import { dbQuery } from '../db.js';
import { TokenPayload, readToken } from '../session.js';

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
  /** CUSTOMER branches buy; OWN ones are the shop's carts and are never charged */
  branch_ownership?: 'OWN' | 'CUSTOMER' | null;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export async function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<any> {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  let decoded: TokenPayload;
  try {
    decoded = readToken(token);
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }

  try {
    // Verify active user & active branch in DB on every request
    const dbUser = await dbQuery.get(
      `SELECT u.id, u.name, u.email, u.username, u.role, u.status, u.branch_id, u.token_version,
              b.branch_code, b.name as branch_name, b.status as branch_status, b.ownership as branch_ownership
       FROM users u
       LEFT JOIN hq_branches b ON u.branch_id = b.id
       WHERE u.id = ?`,
      [decoded.id]
    );

    if (!dbUser || dbUser.status !== 'ACTIVE') {
      return res.status(401).json({ error: 'Account is inactive or unavailable' });
    }

    if ((decoded.v ?? 0) !== Number(dbUser.token_version)) {
      return res.status(401).json({ error: 'The password for this account was changed. Please sign in again.' });
    }

    const canonicalRole = normalizeRole(dbUser.role);
    if (canonicalRole === 'BRANCH' && dbUser.branch_status !== 'Active') {
      return res.status(401).json({ error: 'The warehouse admin has switched off this branch account.' });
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
      branch_ownership: dbUser.branch_ownership || null,
    };
    return next();
  } catch (err) {
    // The database could not answer. That says nothing about the session, so don't sign anyone out.
    return next(err);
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
