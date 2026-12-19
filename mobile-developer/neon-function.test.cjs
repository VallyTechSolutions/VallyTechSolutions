'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

function fakePool() {
  const users = new Map(), sessions = new Map(), projects = new Map();
  return {
    async query(sql, values = []) {
      if (sql === 'SELECT 1') return { rows: [{ '?column?': 1 }] };
      if (sql.includes('INSERT INTO users')) {
        const [email, password_salt, password_hash] = values;
        if (users.has(email)) { const error = new Error('duplicate'); error.code = '23505'; throw error; }
        const user = { id: crypto.randomUUID(), email, password_salt, password_hash };
        users.set(email, user); return { rows: [{ id: user.id, email }] };
      }
      if (sql.includes('SELECT id,email,password_salt,password_hash FROM users')) {
        const user = users.get(values[0]); return { rows: user ? [user] : [] };
      }
      if (sql.includes('INSERT INTO sessions')) {
        sessions.set(values[1], { user_id: values[0] }); return { rows: [] };
      }
      if (sql.includes('SELECT u.id, u.email FROM sessions')) {
        const session = sessions.get(values[0]);
        const user = session && [...users.values()].find(item => item.id === session.user_id);
        return { rows: user ? [{ id: user.id, email: user.email }] : [] };
      }
      if (sql.includes('DELETE FROM sessions')) {
        const existed = sessions.delete(values[0]); return { rows: [], rowCount: existed ? 1 : 0 };
      }
      if (sql.includes('SELECT id,name,updated_at FROM projects')) {
        return { rows: [...projects.values()].filter(p => p.owner_id === values[0]).map(({id,name,updated_at}) => ({id,name,updated_at})) };
      }
      if (sql.includes('INSERT INTO projects')) {
        const [owner_id,name,files] = values;
        const p = { id: crypto.randomUUID(), owner_id, name, files: JSON.parse(files), updated_at: new Date().toISOString() };
        projects.set(p.id,p); return { rows: [p] };
      }
      if (sql.includes('SELECT id,name,files,updated_at FROM projects WHERE id=$1 AND owner_id=$2')) {
        const p = projects.get(values[0]); return { rows: p && p.owner_id === values[1] ? [p] : [] };
      }
      if (sql.includes('UPDATE projects SET')) {
        const [name,files,id,owner_id] = values; const p = projects.get(id);
        if (!p || p.owner_id !== owner_id) return { rows: [] };
        Object.assign(p,{name,files:JSON.parse(files)}); return { rows: [p] };
      }
      if (sql.includes('DELETE FROM projects')) {
        const p = projects.get(values[0]);
        if (!p || p.owner_id !== values[1]) return { rows: [], rowCount: 0 };
        projects.delete(values[0]); return { rows: [{id:values[0]}], rowCount: 1 };
      }
      if (sql.includes('SELECT id,name,files FROM projects')) {
        const p = projects.get(values[0]); return { rows: p && p.owner_id === values[1] ? [{id:p.id,name:p.name,files:p.files}] : [] };
      }
      throw new Error('Unexpected SQL in fake Neon pool: ' + sql);
    }
  };
}

async function setup(t, options = {}) {
  const { createHandler } = await import('./neon-function/index.mjs');
  const pool = options.pool || fakePool();
  const handler = createHandler({ pool, env: { APP_ORIGIN: 'https://mobile.example.test', ...(options.env || {}) }, fetchImpl: options.fetchImpl || fetch, logger: { error() {} } });
  const call = async (path, init = {}) => {
    const response = await handler(new Request('https://function.example.test' + path, init));
    const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
    return { response, data, cookie: response.headers.get('set-cookie') };
  };
  return { call, pool };
}

test('Neon handler exposes health and rejects unapproved browser origins', async t => {
  const { call } = await setup(t);
  const health = await call('/api/health');
  assert.equal(health.response.status, 200);
  assert.equal(health.data.database, true);
  const blocked = await call('/api/health', { headers: { origin: 'https://attacker.example' } });
  assert.equal(blocked.response.status, 403);
  assert.equal(blocked.response.headers.get('vary'), 'Origin');
  const allowed = await call('/api/health', { headers: { origin: 'https://mobile.example.test' } });
  assert.equal(allowed.response.headers.get('access-control-allow-origin'), 'https://mobile.example.test');
  const preflight = await call('/api/projects', { method: 'OPTIONS', headers: { origin: 'https://mobile.example.test', 'access-control-request-method': 'POST' } });
  assert.equal(preflight.response.status, 204);
  assert.equal(preflight.response.headers.get('access-control-allow-credentials'), 'true');
  assert.match(preflight.response.headers.get('access-control-allow-methods'), /POST/);
  assert.equal(preflight.response.headers.get('access-control-allow-headers'), 'content-type');
});

test('Neon handler authenticates accounts and isolates each owner project', async t => {
  const { call } = await setup(t);
  const register = async email => {
    const result = await call('/api/auth/register', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'a-very-secure-password' })
    });
    assert.equal(result.response.status, 201);
    return result.cookie.split(';')[0];
  };
  const owner = await register('owner@example.com');
  const other = await register('other@example.com');
  const created = await call('/api/projects', {
    method: 'POST', headers: { cookie: owner, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'First app', files: { 'App.tsx': 'export default function App(){return null;}' } })
  });
  assert.equal(created.response.status, 201);
  const id = created.data.project.id;
  const otherRead = await call('/api/projects/' + id, { headers: { cookie: other } });
  assert.equal(otherRead.response.status, 404);
  const ownerRead = await call('/api/projects/' + id, { headers: { cookie: owner } });
  assert.equal(ownerRead.response.status, 200);
  const duplicate = await call('/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'OWNER@example.com', password: 'a-very-secure-password' })
  });
  assert.equal(duplicate.response.status, 409);
});

test('Neon handler never pretends AI is available without provider credentials', async t => {
  const { call } = await setup(t);
  const registration = await call('/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'builder@example.com', password: 'a-very-secure-password' })
  });
  const cookie = registration.cookie.split(';')[0];
  const result = await call('/api/generate', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ idea: 'A school transport app' })
  });
  assert.equal(result.response.status, 503);
  assert.match(result.data.error, /AI generation is not configured yet/);
});


test('Neon handler exports a saved project as a ZIP stream', async t => {
  const { call } = await setup(t);
  const registration = await call('/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'exporter@example.com', password: 'a-very-secure-password' })
  });
  const cookie = registration.cookie.split(';')[0];
  const created = await call('/api/projects', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Export test', files: { 'App.tsx': 'export default function App(){return null;}', 'README.md': '# Export test' } })
  });
  assert.equal(created.response.status, 201);
  const exported = await call('/api/projects/' + created.data.project.id + '/export', { headers: { cookie } });
  assert.equal(exported.response.status, 200);
  assert.equal(exported.response.headers.get('content-type'), 'application/zip');
  const bytes = new Uint8Array(await exported.response.arrayBuffer());
  assert.ok(bytes.length > 40, 'ZIP response should contain a non-empty archive');
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
});


test('AI assistance requires sign-in and an approved server-side model key', async t => {
  const { call } = await setup(t);
  const anonymous = await call('/api/assist', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'explain', filename: 'App.tsx', source: 'export default function App() {}' })
  });
  assert.equal(anonymous.response.status, 401);
  const registration = await call('/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'assistant@example.com', password: 'a-very-secure-password' })
  });
  const cookie = registration.cookie.split(';')[0];
  const unconfigured = await call('/api/assist', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'debug', filename: 'App.tsx', source: 'export default function App() {}' })
  });
  assert.equal(unconfigured.response.status, 503);
  assert.match(unconfigured.data.error, /existing approved OpenRouter key/);
});

test('AI assistance calls the configured OpenRouter-compatible server endpoint', async t => {
  let captured;
  const { call } = await setup(t, {
    env: { MODEL_API_KEY: 'test-secret', MODEL_NAME: 'test-model' },
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return new Response(JSON.stringify({ choices: [{ message: { content: 'This file exports the app component.' } }] }), {
        status: 200, headers: { 'content-type': 'application/json' }
      });
    }
  });
  const registration = await call('/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'ai-review@example.com', password: 'a-very-secure-password' })
  });
  const cookie = registration.cookie.split(';')[0];
  const result = await call('/api/assist', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'explain', filename: 'App.tsx', source: 'export default function App() {}' })
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.data.result, 'This file exports the app component.');
  assert.equal(captured.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(captured.init.headers.authorization, 'Bearer test-secret');
  assert.match(captured.init.body, /test-model/);
});


test('generation normalizes a copied Bearer prefix and returns validated Expo files', async t => {
  let captured;
  const { call } = await setup(t, {
    env: { MODEL_API_KEY: '  Bearer test-secret  ', MODEL_NAME: 'test-model' },
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ files: {
        'App.tsx': 'export default function App(){return null;}',
        'package.json': JSON.stringify({ name: 'generated-app', version: '1.0.0' })
      } }) } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
  });
  const registration = await call('/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'generator@example.com', password: 'a-very-secure-password' })
  });
  const cookie = registration.cookie.split(';')[0];
  const result = await call('/api/generate', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ idea: 'A small business app' })
  });
  assert.equal(result.response.status, 200);
  assert.ok(result.data.files['App.tsx']);
  assert.ok(result.data.files['package.json']);
  assert.equal(captured.init.headers.authorization, 'Bearer test-secret');
  assert.match(captured.init.body, /"max_tokens":3000/);
  assert.match(captured.init.body, /"reasoning":\{"effort":"none","exclude":true\}/);
});

test('generation forwards foundation, setup and edit stages to the correct token budgets', async t => {
  const budgets = [];
  const { call } = await setup(t, {
    env: { MODEL_API_KEY: 'test-secret', MODEL_NAME: 'test-model' },
    fetchImpl: async (url, init) => {
      budgets.push(JSON.parse(init.body).max_tokens);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ files: {
        'App.tsx': 'export default function App(){return null;}',
        'package.json': JSON.stringify({ name: 'stage-test', version: '1.0.0' })
      } }) } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
  });
  const registration = await call('/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'stage-budgets@example.com', password: 'a-very-secure-password' })
  });
  const cookie = registration.cookie.split(';')[0];
  for (const stage of ['foundation', 'setup', 'edit']) {
    const result = await call('/api/generate', {
      method: 'POST', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        idea: 'A small business app',
        stage,
        ...(stage === 'edit' ? { files: { 'App.tsx': 'export default function App(){return null;}' } } : {})
      })
    });
    assert.equal(result.response.status, 200);
  }
  assert.deepEqual(budgets, [4000, 1200, 3000]);
});

test('generation reports the provider reason for an authentication rejection without exposing the key', async t => {
  const { call } = await setup(t, {
    env: { MODEL_API_KEY: 'test-secret', MODEL_NAME: 'test-model' },
    fetchImpl: async () => new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), {
      status: 401, headers: { 'content-type': 'application/json' }
    })
  });
  const registration = await call('/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'authcheck@example.com', password: 'a-very-secure-password' })
  });
  const cookie = registration.cookie.split(';')[0];
  const result = await call('/api/generate', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ idea: 'A small business app' })
  });
  assert.equal(result.response.status, 502);
  assert.match(result.data.error, /Invalid API key/);
  assert.match(result.data.error, /HTTP 401/);
  assert.doesNotMatch(result.data.error, /test-secret/);
});

test('generation accepts OpenRouter text content blocks as well as string content', async t => {
  const generated = {
    files: {
      'App.tsx': 'export default function App(){return null;}',
      'package.json': JSON.stringify({ name: 'content-block-app', version: '1.0.0' })
    }
  };
  const { call } = await setup(t, {
    env: { MODEL_API_KEY: 'test-secret', MODEL_NAME: 'test-model' },
    fetchImpl: async () => new Response(JSON.stringify({
      id: 'response-content-block',
      model: 'test-model',
      choices: [{ finish_reason: 'stop', message: { content: [{ type: 'text', text: JSON.stringify(generated) }] } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  });
  const registration = await call('/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'content-block@example.com', password: 'a-very-secure-password' })
  });
  const cookie = registration.cookie.split(';')[0];
  const result = await call('/api/generate', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ idea: 'A small business app' })
  });
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.data.files, generated.files);
});

test('generation explains a non-text provider response without exposing response internals', async t => {
  const { call } = await setup(t, {
    env: { MODEL_API_KEY: 'test-secret', MODEL_NAME: 'test-model' },
    fetchImpl: async () => new Response(JSON.stringify({
      id: 'response-no-text',
      model: 'test-model',
      choices: [{ finish_reason: 'length', message: { content: null, reasoning: 'private reasoning must not be returned' } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  });
  const registration = await call('/api/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'no-text@example.com', password: 'a-very-secure-password' })
  });
  const cookie = registration.cookie.split(';')[0];
  const result = await call('/api/generate', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ idea: 'A small business app' })
  });
  assert.equal(result.response.status, 502);
  assert.match(result.data.error, /no usable text/);
  assert.match(result.data.error, /finish reason: length/);
  assert.doesNotMatch(result.data.error, /private reasoning|test-secret|response-no-text/);
});

