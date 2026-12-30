import { Response } from 'express';
import { dbQuery } from './db.js';

export interface SSEClient {
  id: number;
  userId: number;
  res: Response;
  role: 'ADMIN' | 'BRANCH';
  branchId: number | null;
}

let nextClientId = 1;
const clients = new Set<SSEClient>();

export function addSSEClient(res: Response, userId: number, role: 'ADMIN' | 'BRANCH', branchId: number | null): SSEClient {
  const client: SSEClient = { id: nextClientId++, userId, res, role, branchId };
  clients.add(client);
  return client;
}

export function removeSSEClient(client: SSEClient) {
  clients.delete(client);
}

/** Hang up an account's live connections. Its pages reconnect only if they are still signed in. */
export function closeUserStreams(userId: number) {
  for (const client of [...clients]) {
    if (client.userId !== userId) continue;
    clients.delete(client);
    client.res.end();
  }
}

export function closeAllStreams() {
  for (const client of clients) client.res.end();
  clients.clear();
}

/** Goes up with every change, so a page can ask cheaply whether it is out of date. */
export async function dataVersion(): Promise<number> {
  return Number((await dbQuery.get(`SELECT value FROM app_meta WHERE key = 'data_version'`))?.value ?? 0);
}

/** Call after the change is saved, and await it: a serverless host may freeze the server once the reply is sent. */
export async function broadcastEvent(
  eventType: 'inventory:updated' | 'order:updated' | 'notification:created' | 'branch:updated',
  payload: any,
  /** branchId: that branch plus every admin. role: only that role. */
  target?: { role?: 'ADMIN' | 'BRANCH'; branchId?: number | null }
) {
  // The change itself is already saved, so failing to announce it must not be reported as a failure
  await dbQuery
    .run(`UPDATE app_meta SET value = value + 1 WHERE key = 'data_version'`)
    .catch((err) => console.error('Could not announce a change:', err));
  const data = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    if (target?.role && client.role !== target.role) continue;
    if (target?.branchId && client.role === 'BRANCH' && client.branchId !== target.branchId) continue;
    try {
      client.res.write(data);
    } catch {
      clients.delete(client);
    }
  }
}
