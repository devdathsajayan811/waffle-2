import http from 'node:http';
import type { AddressInfo } from 'node:net';

/** One running copy of the Vercel function. Vercel adds the visitor's address the same way. */
const { default: app } = await import('../../api/index');
const server = http.createServer((req, res) => {
  req.headers['x-forwarded-for'] ??= '203.0.113.7';
  app(req, res);
});
server.listen(0, '127.0.0.1', () => process.send!((server.address() as AddressInfo).port));
