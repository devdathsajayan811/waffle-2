import { NextFunction, Request, Response } from 'express';
import { demoLoginsAllowed } from './security.js';

/** What a page from this site may load. A new outside service (such as a payment form) has to be added here. */
const CONTENT_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function securityHeaders(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Content-Security-Policy', CONTENT_POLICY);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // Browsers ignore this on plain http
  if (!demoLoginsAllowed) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
  next();
}
