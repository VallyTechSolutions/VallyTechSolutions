import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { createBrowserAgent } from './agent.js';

const port = Number(process.env.PORT || 8080);
const token = process.env.WEB_AGENT_TOKEN || '';
const maxBody = 16000;
const allowedDomains = (process.env.ALLOWED_DOMAINS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const agent = createBrowserAgent({
  headless: process.env.BROWSER_HEADLESS !== 'false',
  timeoutMs: Math.min(60000, Math.max(5000, Number(process.env.NAVIGATION_TIMEOUT_MS || 30000))),
  maxTextChars: Math.min(20000, Math.max(1000, Number(process.env.MAX_PAGE_TEXT_CHARS || 12000))),
  allowedDomains
});

function send(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  res.end(JSON.stringify(body));
}
function authorized(req) {
  if (!token) return false;
  const supplied = req.headers.authorization || '';
  const expected = 'Bearer ' + token;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
async function readBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > maxBody) throw Object.assign(new Error('Request body is too large.'), { status: 413 });
  }
  try { return raw ? JSON.parse(raw) : {}; }
  catch { throw Object.assign(new Error('Request body must be valid JSON.'), { status: 400 }); }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { ok: true, service: 'VallyTech Web Agent', browser: 'Playwright', capabilities: ['public-web-research', 'page-text', 'links'] });
  }
  if (req.method !== 'POST' || url.pathname !== '/api/research') return send(res, 404, { error: 'Route not found.' });
  if (!authorized(req)) return send(res, 401, { error: 'A valid Web Agent bearer token is required.' });
  try {
    const body = await readBody(req);
    if (typeof body.url !== 'string' || body.url.length > 2048) return send(res, 400, { error: 'Provide one website URL (maximum 2048 characters).' });
    const result = await agent.research(body.url);
    return send(res, 200, { ok: true, result });
  } catch (error) {
    return send(res, error.status || 422, { error: error.message || 'Research failed.' });
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log('VallyTech Web Agent listening on port ' + port);
});
