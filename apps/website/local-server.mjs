/**
 * UXONIC Local Dev Server
 * Serves static files + all /api/* routes (same handlers as Vercel)
 * Run: node local-server.mjs
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const BOOK = path.resolve(ROOT, '../book');
const BOOK_ADMIN = new Map([
  ['/admin/books.html', 'admin/books.html'],
  ['/admin/books.js', 'admin/books.js'],
  ['/admin/assets/books.css', 'admin/assets/books.css'],
]);
const PORT = Number(process.env.PORT || 5501);

// Load .env.local into process.env for API handlers
try {
  const envPath = path.join(ROOT, '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (m) process.env[m[1].trim()] = m[2].trim();
    }
  }
} catch (_) {}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
};

const REWRITES = {
  '/admin': '/admin/index.html',
  '/admin/': '/admin/index.html',
  '/admin/dashboard': '/admin/dashboard.html',
  '/admin/applications': '/admin/applications.html',
  '/admin/jobs': '/admin/jobs.html',
  '/admin/contacts': '/admin/contacts.html',
  '/admin/work': '/admin/work.html',
  '/admin/content': '/admin/content.html',
  '/admin/settings': '/admin/settings.html',
  '/admin/books': '/admin/books.html',
  '/privacy': '/privacy/index.html',
  '/refund-policy': '/refund-policy/index.html',
  '/shipping-policy': '/shipping-policy/index.html',
  '/contact': '/contact/index.html',
  '/copy-code': '/copy-code/index.html',
  '/copy-code/': '/copy-code/index.html',
  '/terms': '/terms/index.html',
  '/internship': '/internship/index.html',
  '/careers': '/careers/index.html',
  '/books': '/books/index.html',
  '/books/crm': '/books/crm/index.html',
  '/books/billing': '/books/billing/index.html',
  '/books/erp': '/books/erp/index.html',
  '/books/hr': '/books/hr/index.html',
  '/careers.html': '/careers/index.html',
  '/internship.html': '/internship/index.html',
  '/erp': '/erp/index.html',
  '/erp/': '/erp/index.html',
  '/erp/login': '/erp/login.html',
  '/erp/me': '/erp/me.html',
  '/erp/client': '/erp/client.html',
};

const API_ROUTES = {
  '/api/contact': './api/contact.js',
  '/api/apply': './api/apply.js',
  '/api/jobs': './api/jobs.js',
  '/api/admin/send-otp': './api/admin/send-otp.js',
  '/api/admin/verify-otp': './api/admin/verify-otp.js',
  '/api/admin/stats': './api/admin/stats.js',
  '/api/admin/jobs': './api/admin/jobs.js',
  '/api/admin/contacts': './api/admin/contacts.js',
  '/api/admin/applications': './api/admin/applications.js',
  '/api/admin/settings': './api/admin/settings.js',
  '/api/admin/books': './api/admin/books.js',
  '/api/erp': './api/erp.js',
};

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function makeVercelRes(res, req) {
  let statusCode = 200;
  const headers = {
    'Access-Control-Allow-Origin': (req?.headers?.origin || '*'),
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Admin-Token',
  };
  const api = {
    setHeader(k, v) { headers[k] = v; return api; },
    status(code) { statusCode = code; return api; },
    json(data) {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      res.writeHead(statusCode, headers);
      res.end(JSON.stringify(data));
    },
    end(data) {
      res.writeHead(statusCode, headers);
      res.end(data ?? '');
    },
  };
  return api;
}

async function handleApi(req, res, urlPath, query) {
  const rel = API_ROUTES[urlPath];
  if (!rel) {
    res.writeHead(404, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ success: false, message: 'API route not found: ' + urlPath }));
    return;
  }

  const mod = await import(pathToFileURL(path.join(ROOT, rel)).href);
  const handler = mod.default;
  const vercelRes = makeVercelRes(res, req);
  const ctype = (req.headers['content-type'] || '').toLowerCase();

  // Multipart (internship apply) — pass original request stream to formidable
  if (ctype.includes('multipart/form-data')) {
    req.query = query;
    req.body = undefined;
    await handler(req, vercelRes);
    return;
  }

  const raw = await readRawBody(req);
  let body = {};
  if (raw.length) {
    try { body = JSON.parse(raw.toString('utf8')); } catch { body = {}; }
  }

  const vercelReq = {
    method: req.method,
    headers: req.headers,
    url: req.url,
    query,
    body,
    socket: req.socket,
  };
  await handler(vercelReq, vercelRes);
}

function serveStatic(req, res) {
  let urlPath = req.url.split('?')[0];
  if (REWRITES[urlPath]) urlPath = REWRITES[urlPath];
  if (urlPath.endsWith('/')) urlPath += 'index.html'; // folder URLs: /careers/ → /careers/index.html

  // Mount only public Books assets; app source, database and secrets are never mounted.
  let base = ROOT;
  let relative = urlPath.replace(/^\/+/, '');
  if (urlPath.startsWith('/books/')) {
    base = path.join(BOOK, 'marketing');
    relative = urlPath.slice('/books/'.length);
  } else if (BOOK_ADMIN.has(urlPath)) {
    base = path.join(BOOK, 'integrations/website');
    relative = BOOK_ADMIN.get(urlPath);
  }
  const filePath = path.resolve(base, relative);
  const inside = path.relative(base, filePath);
  if (inside.startsWith('..') || path.isAbsolute(inside) || inside.split(path.sep).some(part => part.startsWith('.'))) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found: ' + urlPath);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const [pathname, qs] = req.url.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Admin-Token',
    });
    res.end();
    return;
  }

  try {
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, pathname, query);
      return;
    }
    serveStatic(req, res);
  } catch (err) {
    console.error('Server error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify({ success: false, message: err.message || 'Server error' }));
    }
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🚀 UXONIC Local Server → http://127.0.0.1:${PORT}`);
  console.log(`🌐 Site:     http://127.0.0.1:${PORT}/`);
  console.log(`🔐 Admin:    http://127.0.0.1:${PORT}/admin`);
  console.log(`💼 Careers:  http://127.0.0.1:${PORT}/careers`);
  console.log(`📝 Content:  http://127.0.0.1:${PORT}/admin/content\n`);
});
