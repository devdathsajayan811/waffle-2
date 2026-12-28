import app from '../server/index.js';

export default function handler(req: any, res: any) {
  // Normalize path if Vercel catch-all ([...all]) passes segments in req.query.all
  if (req.query?.all && (!req.url || req.url.includes('[...all]'))) {
    const segs = Array.isArray(req.query.all) ? req.query.all.join('/') : String(req.query.all);
    const qsIdx = req.url?.indexOf('?') ?? -1;
    const rawQuery = qsIdx >= 0 ? req.url.slice(qsIdx) : '';
    req.url = `/api/${segs}${rawQuery}`;
  } else if (req.url && !req.url.startsWith('/api') && !req.url.startsWith('/uploads')) {
    req.url = req.url === '/' ? '/api' : `/api${req.url.startsWith('/') ? req.url : `/${req.url}`}`;
  }
  return app(req, res);
}
