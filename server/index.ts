// First, so that settings in .env are in place before any other module reads them
import 'dotenv/config';
import express, { NextFunction, Response } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';

import { closeDb, initDb } from './db.js';
import { distDir, uploadsDir } from './paths.js';
import { authenticateToken, AuthenticatedRequest } from './middleware/auth.js';
import { addSSEClient, closeAllStreams, dataVersion, removeSSEClient } from './events.js';
import { securityHeaders } from './headers.js';
import { handleAsync } from './http.js';
import { missingSettings, onVercel, tursoUrl } from './security.js';
import { redeemTicket } from './session.js';

import authRoutes from './routes/auth.js';
import settingsRoutes from './routes/settings.js';
import auditRoutes from './routes/audit.js';
import statusRoutes from './routes/status.js';

// Waffle HQ Core Routes
import hqInventoryRoutes from './routes/hqInventory.js';
import hqOrdersRoutes from './routes/hqOrders.js';
import hqBranchesRoutes from './routes/hqBranches.js';
import hqNotificationsRoutes from './routes/hqNotifications.js';

export const app = express();
const PORT = process.env.PORT || 5000;

app.disable('x-powered-by');
// Behind a proxy every visitor seems to share one address, which would make them share the wrong-password limit too
const proxies = Number(process.env.TRUST_PROXY || (onVercel ? 1 : 0));
if (Number.isInteger(proxies) && proxies > 0) app.set('trust proxy', proxies);

app.use(securityHeaders);
// The site and its API share one address, so other websites get no access unless they are listed
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
if (allowedOrigins.length) app.use(cors({ origin: allowedOrigins }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/uploads', express.static(uploadsDir));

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
  const missing = missingSettings();
  if (missing.length) {
    const error = `Waffle HQ is not set up yet. Add these in the Vercel project's settings, then redeploy: ${missing.join(', ')}.`;
    console.error(error);
    return res.status(503).json({ error });
  }
  try {
    await ensureDb();
    return next();
  } catch {
    // The cause is already in the server log
    return res.status(500).json({ error: 'Waffle HQ could not start properly. Please try again in a moment.' });
  }
});

// Auth & Settings
app.use('/api/auth', authRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/status', statusRoutes);

// With an online database there can be several copies of the server, and one can't pass news to pages connected to
// another. So pages ask /api/health whether anything changed instead of holding a stream open.
const realtime = tursoUrl ? 'polling' : 'sse';

// Waffle HQ Real-Time SSE Stream
function useStreamTicket(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const token = redeemTicket(req.query.ticket);
  if (token) req.headers.authorization = `Bearer ${token}`;
  next();
}
app.get('/api/hq/events', useStreamTicket, handleAsync(authenticateToken), (req: AuthenticatedRequest, res) => {
  if (realtime === 'polling') return res.status(404).json({ error: 'Live streams are not available here.' });
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const client = addSSEClient(res, req.user!.id, req.user!.role, req.user!.branch_id || null);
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
  return undefined;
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
    realtime,
    time: new Date().toISOString(),
  });
});

// Hosts restart the server when this fails, so it has to touch the database
app.get('/api/health', handleAsync(async (_req, res) => {
  const version = await dataVersion();
  res.json({
    status: 'ok',
    realtime,
    version,
    time: new Date().toISOString(),
  });
}));

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// The built website
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
    return res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = Number(err.status) || 500;
  if (status >= 500) console.error('Express API Error:', err);
  // Internal details stay in the server log
  res.status(status).json({
    error: status >= 500 ? 'Something went wrong. Please try again.' : 'That request could not be read. Please check it and try again.',
  });
});

// Vercel calls the app itself (api/index.ts); everywhere else it has to listen
if (process.env.NODE_ENV !== 'test' && !onVercel) {
  ensureDb()
    .then(() => {
      const server = app.listen(PORT, () => {
        console.log(`Waffle HQ Server running on http://localhost:${PORT}`);
      });
      // Hosts send SIGTERM before a restart or an update: finish what is running, then close the database
      const shutDown = () => {
        server.close(() => {
          closeDb();
          process.exit(0);
        });
        closeAllStreams();
        server.closeIdleConnections();
        setTimeout(() => process.exit(0), 5000).unref();
      };
      process.once('SIGTERM', shutDown);
      process.once('SIGINT', shutDown);
    })
    .catch(() => {
      // Already logged. Stop, so the host shows a failed start instead of a site that never answers
      process.exit(1);
    });
}

export default app;
