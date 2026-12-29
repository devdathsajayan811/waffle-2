import { HttpError } from './http.js';

/**
 * Slows down password guessing. Only wrong passwords count. Kept in memory, so it covers one server process and
 * starts again when that process restarts.
 */
const WINDOW_MS = 15 * 60 * 1000;
/** Per account from one address, so a stranger guessing elsewhere can't lock the real owner out. */
const MAX_PER_ACCOUNT = 10;
/** Per address across all accounts. Higher, because several people can share one connection. */
const MAX_PER_ADDRESS = 50;

const failures = new Map<string, { count: number; resetAt: number }>();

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
  return { account: `${address}|${account}`, address };
};

function current(key: string) {
  const entry = failures.get(key);
  if (entry && entry.resetAt <= Date.now()) {
    failures.delete(key);
    return undefined;
  }
  return entry;
}

/** Throws 429 once there have been too many wrong passwords. Call it before checking the password. */
export function assertMayTryPassword(ip: string | undefined, account: string) {
  const keys = keysFor(ip, account);
  const blocked = [
    { entry: current(keys.account), max: MAX_PER_ACCOUNT },
    { entry: current(keys.address), max: MAX_PER_ADDRESS },
  ].filter(({ entry, max }) => entry && entry.count >= max);
  if (blocked.length === 0) return;
  const minutes = Math.ceil((Math.max(...blocked.map((b) => b.entry!.resetAt)) - Date.now()) / 60000);
  throw new HttpError(429, `Too many wrong passwords. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`);
}

export function recordWrongPassword(ip: string | undefined, account: string) {
  if (failures.size > 5000) for (const key of [...failures.keys()]) current(key);
  const keys = keysFor(ip, account);
  for (const key of [keys.account, keys.address]) {
    const entry = current(key);
    if (entry) entry.count++;
    else failures.set(key, { count: 1, resetAt: Date.now() + WINDOW_MS });
  }
}

export function clearWrongPasswords(ip: string | undefined, account: string) {
  failures.delete(keysFor(ip, account).account);
}
