import { RequestHandler, Response, Router } from 'express';

/** An error whose message is safe and useful to show to the person using the app. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: Record<string, unknown>) {
    super(message);
  }
}

export function sendError(res: Response, err: unknown, fallback: string) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.details });
  console.error(fallback, err);
  return res.status(500).json({ error: fallback });
}

/** Express 4 ignores a handler that fails while waiting, which would leave the page loading for ever. */
export const handleAsync =
  (handler: (...args: Parameters<RequestHandler>) => unknown): RequestHandler =>
  (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res, next))
      .catch(next);
  };

/** An Express router whose handlers may be async. */
export function createRouter(): Router {
  const router = Router();
  for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
    const add = router[method].bind(router) as (path: string, ...handlers: RequestHandler[]) => Router;
    (router as any)[method] = (path: string, ...handlers: RequestHandler[]) => add(path, ...handlers.map(handleAsync));
  }
  return router;
}

/** Trimmed string from untrusted request input. */
export const text = (value: unknown): string => (value === undefined || value === null ? '' : String(value).trim());
