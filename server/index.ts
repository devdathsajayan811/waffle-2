// First, so that settings in .env are in place before any other module reads them
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import { initDb } from './db.js';
import { authenticateToken, AuthenticatedRequest } from './middleware/auth.js';
import { addSSEClient, removeSSEClient } from './events.js';

import authRoutes from './routes/auth.js';
import settingsRoutes from './routes/settings.js';
import auditRoutes from './routes/audit.js';
import statusRoutes from './routes/status.js';

// Waffle HQ Core Routes
import hqInventoryRoutes from './routes/hqInventory.js';
import hqOrdersRoutes from './routes/hqOrders.js';
import hqBranchesRoutes from './routes/hqBranches.js';
import hqNotificationsRoutes from './routes/hqNotifications.js';

const serverDir =
  typeof __dirname !== 'undefined'
    ? __dirname
    : typeof import.meta !== 'undefined' && import.meta.url
      ? path.dirname(fileURLToPath(import.meta.url))
      : path.resolve(process.cwd(), 'server');

export const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const uploadsPath = process.env.VERCEL ? '/tmp/uploads' : path.resolve(serverDir, '../uploads');
app.use('/uploads', express.static(uploadsPath));

let dbInitPromise: Promise<void> | null = null;
function ensureDb(): Promise<void> {
  dbInitPromise ??= initDb().catch((err) => {
    console.error('Database init error:', err);
    dbInitPromise = null;
    throw err;
  });
  return dbInitPromise;
}

app.use(async (_req, res, next) => {
  try {
    await ensureDb();
    next();
  } catch (err: any) {
    res.status(500).json({ error: `Database initialization failed: ${err?.message || err}` });
  }
});

// Auth & Settings
app.use('/api/auth', authRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/status', statusRoutes);

// Waffle HQ Real-Time SSE Stream
app.get('/api/hq/events', authenticateToken, (req: AuthenticatedRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const client = addSSEClient(res, req.user!.role, req.user!.branch_id || null);
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, role: req.user!.role })}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write('event: heartbeat\ndata: {}\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    removeSSEClient(client);
  });
});

// Waffle HQ Core APIs
app.use('/api/hq/inventory', hqInventoryRoutes);
app.use('/api/hq/orders', hqOrdersRoutes);
app.use('/api/hq/branches', hqBranchesRoutes);
app.use('/api/hq/notifications', hqNotificationsRoutes);

app.get('/api', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Waffle HQ API',
    realtime: process.env.VERCEL ? 'polling' : 'sse',
    time: new Date().toISOString(),
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    realtime: process.env.VERCEL ? 'polling' : 'sse',
    time: new Date().toISOString(),
  });
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Serve built frontend in non-Vercel production hosts (Render, Railway, Fly, VPS)
const distPath = path.resolve(serverDir, '../dist');
if (!process.env.VERCEL && fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
    return res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Express API Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
  });
});

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  ensureDb()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Waffle HQ Server running on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to initialize database:', err);
    });
}

export default app;
