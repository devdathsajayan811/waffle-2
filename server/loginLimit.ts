import { dbQuery } from './db.js';
import { HttpError } from './http.js';

/**
 * Slows down password guessing. Only wrong passwords count. Kept in the database, so every copy of the server shares
 * the counts and a restart doesn't clear them.
 */
const WINDOW_MS = 15 * 60 * 1000;
/** Per account from one address, so a stranger guessing elsewhere can't lock the real owner out. */
const MAX_PER_ACCOUNT = 10;
/** Per address across all accounts. Higher, because several people can share one connection. */
const MAX_PER_ADDRESS = 50;

/** One IPv6 customer is given a whole /64, so those addresses count as one. */
function addressKey(ip = 'unknown'): string {
  if (ip.includes('.') || !ip.includes(':')) return ip.replace(/^::ffff:/i, '');
  const [head, tail] = ip.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const gap = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  return [...start, ...Array(gap).fill('0'), ...end].slice(0, 4).join(':');
}

const keysFor = (ip: string | undefined, account: string) => {
  const address = addressKey(ip);
  return { account: `${address}|${account.slice(0, 200)}`, address };
};

const countOne = (key: string) =>
  dbQuery.get(
    `INSERT INTO login_failures (key, count, reset_at) VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count, reset_at`,
    [key, Date.now() + WINDOW_MS]
  );
const takeBack = (key: string) => dbQuery.run('UPDATE login_failures SET count = count - 1 WHERE key = ? AND count > 0', [key]);

/**
 * Call before checking a password. The try is counted as wrong straight away, so many guesses sent at the same moment
 * can't all slip in before the first is counted; passwordWasRight() takes it back. Throws 429 after too many.
 */
export async function assertMayTryPassword(ip: string | undefined, account: string) {
  const keys = keysFor(ip, account);
  await dbQuery.run('DELETE FROM login_failures WHERE reset_at <= ?', [Date.now()]);
  const forAccount = await countOne(keys.account);
  const forAddress = await countOne(keys.address);
  const blocked = [
    { entry: forAccount, max: MAX_PER_ACCOUNT },
    { entry: forAddress, max: MAX_PER_ADDRESS },
  ].filter(({ entry, max }) => entry.count > max);
  if (blocked.length === 0) return;

  // A refused try isn't a guess
  await takeBack(keys.account);
  await takeBack(keys.address);
  const minutes = Math.max(1, Math.ceil((Math.max(...blocked.map((b) => b.entry.reset_at)) - Date.now()) / 60000));
  throw new HttpError(429, `Too many wrong passwords. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`);
}

export async function passwordWasRight(ip: string | undefined, account: string) {
  const keys = keysFor(ip, account);
  await dbQuery.run('DELETE FROM login_failures WHERE key = ?', [keys.account]);
  await takeBack(keys.address);
}
