import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleGenerateRequest } from './server/generate.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3847;
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  fs.createReadStream(filePath).pipe(res);
}

function safeDecodePath(rawUrl) {
  const pathOnly = (rawUrl || '/').split('?')[0] || '/';
  try {
    return decodeURIComponent(pathOnly);
  } catch {
    return null;
  }
}

function serveStatic(req, res) {
  const decoded = safeDecodePath(req.url);
  if (decoded === null) {
    res.statusCode = 400;
    res.end('Bad request');
    return;
  }

  const safePath = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST, safePath === '/' ? 'index.html' : safePath);

  if (!filePath.startsWith(DIST)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  try {
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      sendFile(res, filePath);
      return;
    }
  } catch {
    res.statusCode = 400;
    res.end('Bad request');
    return;
  }

  const indexPath = path.join(DIST, 'index.html');
  if (fs.existsSync(indexPath)) {
    sendFile(res, indexPath);
    return;
  }

  res.statusCode = 404;
  res.end('Not found');
}

const server = http.createServer(async (req, res) => {
  try {
    const decoded = safeDecodePath(req.url);
    if (decoded === null) {
      res.statusCode = 400;
      res.end('Bad request');
      return;
    }
    const urlPath = path.posix.normalize(decoded).replace(/^(\.\.)+/, '');

    if (urlPath === '/api/generate') {
      await handleGenerateRequest(req, res);
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res);
      return;
    }
    res.statusCode = 405;
    res.end('Method not allowed');
  } catch {
    res.statusCode = 500;
    res.end('Server error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Five-Person Resolution listening on http://${HOST}:${PORT}`);
});
