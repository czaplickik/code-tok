#!/usr/bin/env node
// code-tok: TikTok-style feed for AI code review findings. Zero dependencies.
// Usage: node server.js [findings.json]   (default: .code-tok/findings.json, fallback: examples/findings.json)
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 4269;
const ROOT = __dirname;
const WORK_DIR = path.resolve(process.cwd(), '.code-tok');

function resolveFindings() {
  if (process.argv[2]) return path.resolve(process.cwd(), process.argv[2]);
  const local = path.join(WORK_DIR, 'findings.json');
  if (fs.existsSync(local)) return local;
  return path.join(ROOT, 'examples', 'findings.json');
}

const findingsPath = resolveFindings();
const decisionsPath = path.join(path.dirname(findingsPath) === path.join(ROOT, 'examples') ? WORK_DIR : path.dirname(findingsPath), 'decisions.json');

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body, null, 2));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'index.html')), 'text/html; charset=utf-8');
  }

  if (req.method === 'GET' && url.pathname === '/api/review') {
    try {
      // Re-read on every request so a fresh review shows up after a reload.
      // `key` identifies this exact review; the page polls it to notice a new /code-tok run.
      const raw = fs.readFileSync(findingsPath, 'utf8');
      const key = require('crypto').createHash('sha1').update(raw).digest('hex').slice(0, 12);
      return send(res, 200, { ...JSON.parse(raw), key });
    } catch (e) {
      return send(res, 500, { error: `Cannot read ${findingsPath}: ${e.message}` });
    }
  }

  if (req.method === 'GET' && url.pathname === '/api/decisions') {
    try { return send(res, 200, JSON.parse(fs.readFileSync(decisionsPath, 'utf8'))); }
    catch { return send(res, 200, { decisions: [] }); }
  }

  if (req.method === 'POST' && url.pathname === '/api/decisions') {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try {
        const data = JSON.parse(raw);
        fs.mkdirSync(path.dirname(decisionsPath), { recursive: true });
        fs.writeFileSync(decisionsPath, JSON.stringify({ savedAt: new Date().toISOString(), ...data }, null, 2));
        console.log(`[code-tok] decisions saved -> ${decisionsPath}`);
        send(res, 200, { ok: true, path: decisionsPath });
      } catch (e) {
        send(res, 400, { error: e.message });
      }
    });
    return;
  }

  send(res, 404, { error: 'not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[code-tok] findings:  ${findingsPath}`);
  console.log(`[code-tok] decisions: ${decisionsPath}`);
  console.log(`[code-tok] open http://localhost:${PORT}`);
});
