import { Response } from 'express';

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

export function broadcastEvent(
  eventType: 'inventory:updated' | 'order:updated' | 'notification:created' | 'branch:updated',
  payload: any,
  /** branchId: that branch plus every admin. role: only that role. */
  target?: { role?: 'ADMIN' | 'BRANCH'; branchId?: number | null }
) {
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
