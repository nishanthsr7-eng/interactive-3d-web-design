/**
 * Zero-dependency static server for dist/ (run `npm run build` first). Used for local development and
 * for driving the page in a browser during verification.
 */

import { createServer } from 'node:http';
import { createReadStream, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.env.PORT) || 5173;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

/**
 * The site-wide `/*` block of dist/_headers (CSP, framing, etc.), applied to
 * every local response so a policy that would break the page in production
 * breaks it here first. Path-specific Cache-Control rules are not mirrored.
 */
function globalHeaders() {
  let text = '';
  try {
    text = readFileSync(path.join(ROOT, '_headers'), 'utf8');
  } catch {
    return {};
  }
  const headers = {};
  let inGlobal = false;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      inGlobal = line.trim() === '/*';
      continue;
    }
    const i = line.indexOf(':');
    // HSTS is meaningless over http://localhost; skip it rather than confuse.
    const name = line.slice(0, i).trim();
    if (inGlobal && i > 0 && name !== 'Strict-Transport-Security') {
      headers[name] = line.slice(i + 1).trim();
    }
  }
  return headers;
}

const GLOBAL_HEADERS = globalHeaders();

createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(req.url.split('?')[0]);
    let file = path.join(ROOT, url === '/' ? 'index.html' : url);

    // Never serve outside dist/
    if (!file.startsWith(ROOT)) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    let info = await stat(file).catch(() => null);
    if (info?.isDirectory()) {
      file = path.join(file, 'index.html');
      info = await stat(file).catch(() => null);
    }
    // Same as Cloudflare Pages: a missing path gets dist/404.html, status 404.
    let status = 200;
    if (!info) {
      file = path.join(ROOT, '404.html');
      info = await stat(file).catch(() => null);
      status = 404;
    }
    if (!info) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }

    const ext = path.extname(file).toLowerCase();
    res.writeHead(status, {
      ...GLOBAL_HEADERS,
      'content-type': TYPES[ext] || 'application/octet-stream',
      'content-length': info.size,
      'cache-control': ext === '.webp' ? 'public, max-age=3600' : 'no-cache',
    });
    createReadStream(file).pipe(res);
  } catch (err) {
    res.writeHead(500, { 'content-type': 'text/plain' }).end(String(err));
  }
}).listen(PORT, () => {
  console.log(`VINCI dev server  ->  http://localhost:${PORT}`);
});
