import { Response } from 'express';

export interface SSEClient {
  id: number;
  res: Response;
  role: 'ADMIN' | 'BRANCH';
  branchId: number | null;
}

let nextClientId = 1;
const clients = new Set<SSEClient>();

export function addSSEClient(res: Response, role: 'ADMIN' | 'BRANCH', branchId: number | null): SSEClient {
  const client: SSEClient = { id: nextClientId++, res, role, branchId };
  clients.add(client);
  return client;
}

export function removeSSEClient(client: SSEClient) {
  clients.delete(client);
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
