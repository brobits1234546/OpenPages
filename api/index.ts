import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server/app.ts';

interface VercelIncomingMessage extends IncomingMessage {
  body?: unknown;
  _body?: boolean;
}

const app = createApiApp();

export default function handler(
  req: VercelIncomingMessage,
  res: ServerResponse
): unknown {
  // Restore /api/<route> when Vercel rewrites /api/(.*) -> /api/index?__path=$1
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      if (parsed.searchParams.has('__path')) {
        const subPath = parsed.searchParams.get('__path') ?? '';
        parsed.searchParams.delete('__path');
        const remainingQs = parsed.searchParams.toString();
        const normalizedSub = subPath.replace(/^\/+/, '');
        req.url = `/api/${normalizedSub}${remainingQs ? `?${remainingQs}` : ''}`;
      }
    } catch {
      // Keep req.url unchanged if malformed
    }
  }

  // If Vercel runtime pre-parsed the body stream, signal Express body-parser not to re-read
  if (req.body !== undefined) {
    if (
      typeof req.body === 'string' &&
      String(req.headers['content-type'] ?? '').includes('application/json')
    ) {
      try {
        req.body = req.body.trim() ? JSON.parse(req.body) : {};
      } catch {
        // Leave string body as-is if invalid JSON
      }
    }
    req._body = true;
  }

  return app(
    req as unknown as Parameters<typeof app>[0],
    res as unknown as Parameters<typeof app>[1]
  );
}
