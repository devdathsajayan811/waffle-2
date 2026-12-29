import { Response } from 'express';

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

/** Trimmed string from untrusted request input. */
export const text = (value: unknown): string => (value === undefined || value === null ? '' : String(value).trim());
