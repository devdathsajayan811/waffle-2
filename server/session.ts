import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { dbQuery } from './db.js';
import { closeUserStreams } from './events.js';
import { JWT_SECRET } from './security.js';

/** What a login token says. `v` must match the account's token_version, or the token has been cancelled. */
export interface TokenPayload {
  id: number;
  v?: number;
}

export async function issueToken(userId: number): Promise<string> {
  const v = Number((await dbQuery.get('SELECT token_version FROM users WHERE id = ?', [userId]))?.token_version || 0);
  return jwt.sign({ id: userId, v } satisfies TokenPayload, JWT_SECRET, { expiresIn: '24h' });
}

export const readToken = (token: string) => jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as TokenPayload;

/** Cancels every login token this account has, on every device, and closes its live connections. */
export async function endSessions(userId: number) {
  await dbQuery.run('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [userId]);
  closeUserStreams(userId);
}

/**
 * Browsers can't send a header when opening a live-update stream, and a login token in the address would end up in
 * server logs. So the page swaps its token for a ticket that works once, within 30 seconds, for that stream only.
 */
const TICKET_MS = 30_000;
const tickets = new Map<string, { token: string; expiresAt: number }>();

export function issueTicket(token: string): string {
  for (const [id, t] of tickets) if (t.expiresAt <= Date.now()) tickets.delete(id);
  const id = crypto.randomBytes(24).toString('hex');
  tickets.set(id, { token, expiresAt: Date.now() + TICKET_MS });
  return id;
}

export function redeemTicket(id: unknown): string | undefined {
  if (typeof id !== 'string') return undefined;
  const ticket = tickets.get(id);
  tickets.delete(id);
  return ticket && ticket.expiresAt > Date.now() ? ticket.token : undefined;
}
