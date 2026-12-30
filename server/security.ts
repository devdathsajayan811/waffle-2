import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const { NODE_ENV, VERCEL, NOW_BUILDER } = process.env;

/** Vercel has no permanent disk and runs several copies of the server at once. */
export const onVercel = !!(VERCEL || NOW_BUILDER);

/**
 * Demo logins are off unless asked for: only `npm run dev` / `npm run server` (which pass --demo) and the tests
 * turn them on. Any other way of starting the server counts as live, so a host that forgets NODE_ENV is still safe.
 */
export const demoLoginsAllowed =
  !onVercel && NODE_ENV !== 'production' && (NODE_ENV === 'test' || process.argv.includes('--demo'));

/** The online database. Never used in development, so sample data and experiments can't reach the live shop. */
export const tursoUrl = demoLoginsAllowed ? '' : (process.env.TURSO_DATABASE_URL || '').trim();

/** Passwords of the seeded accounts. They are public: they are in this repository and its README. */
const DEMO_PASSWORDS = ['admin123', 'cart123', 'staff123', 'warehouse123', 'manager123'];

/** True for a published password that must not open, or be given to, any account here. */
export const isBlockedPassword = (password: string) => !demoLoginsAllowed && DEMO_PASSWORDS.includes(password);
export const BLOCKED_PASSWORD_MESSAGE = 'That is a published demo password. Choose a different one.';

export const hasDemoPassword = (hash: string) => DEMO_PASSWORDS.some((p) => bcrypt.compareSync(p, hash));

/** Signing keys that have appeared in this repository, so anyone could know them. */
const PUBLISHED_KEYS = ['waffle-hq-development-only', 'waffle_wisk_secret_key_2026_super_secure'];

function resolveJwtSecret(): string {
  const configured = process.env.JWT_SECRET || '';
  if (configured && (demoLoginsAllowed || !PUBLISHED_KEYS.includes(configured))) {
    if (!demoLoginsAllowed && configured.length < 32) console.warn('JWT_SECRET is short. Use at least 32 random characters.');
    return configured;
  }
  if (demoLoginsAllowed) return 'waffle-hq-development-only';
  // A key from the source code would let anyone forge an admin session without a password
  console.warn('JWT_SECRET is not set, or is a published one. Using a random key, so everyone is signed out whenever the server restarts.');
  return crypto.randomBytes(48).toString('hex');
}
export const JWT_SECRET = resolveJwtSecret();

/** Settings an online copy can't work without. Without a fixed key, for example, each copy would refuse the others' sign-ins. */
export function missingSettings(): string[] {
  if (!onVercel) return [];
  return ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'JWT_SECRET'].filter((name) =>
    name === 'JWT_SECRET' ? JWT_SECRET !== process.env.JWT_SECRET : !process.env[name]?.trim()
  );
}
