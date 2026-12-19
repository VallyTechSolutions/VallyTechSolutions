'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateProjectFiles, extractModelFiles, modelPrompt, json } = require('./server');

test('accepts a basic Expo TypeScript project file map', () => {
  const files = validateProjectFiles({
    'package.json': JSON.stringify({ name: 'hello-mobile', dependencies: { expo: '*' } }),
    'App.tsx': 'export default function App(){ return null; }',
    'README.md': '# Hello'
  });
  assert.equal(Object.keys(files).length, 3);
});

test('rejects traversal and absolute file paths', () => {
  assert.throws(() => validateProjectFiles({ '../secrets.txt': 'no' }), /unsafe file path/i);
  assert.throws(() => validateProjectFiles({ '/root.txt': 'no' }), /unsafe file path/i);
});

test('rejects malformed package manifests and unsupported files', () => {
  assert.throws(() => validateProjectFiles({ 'package.json': '{bad' }), /valid JSON/i);
  assert.throws(() => validateProjectFiles({ 'payload.exe': 'binary' }), /unsupported file type/i);
});

test('extracts a JSON file map from a model response', () => {
  const files = extractModelFiles('{"files":{"App.tsx":"export default function App(){return null;}","README.md":"# App"}}');
  assert.equal(files['README.md'], '# App');
});

test('prompt requests a real Expo app and JSON-only output', () => {
  const prompt = modelPrompt({ idea: 'A school transport app', instruction: 'Add a parent view' });
  assert.match(prompt, /Expo React Native/);
  assert.match(prompt, /ONLY valid JSON/);
  assert.match(prompt, /A school transport app/);
});

test('JSON response helper sets safe headers and serializes payloads', () => {
  let status;
  let headers;
  let body;
  const response = {
    writeHead(code, values) { status = code; headers = values; },
    end(value) { body = value; }
  };
  json(response, 201, { ok: true }, { 'x-test': 'yes' });
  assert.equal(status, 201);
  assert.equal(headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(headers['cache-control'], 'no-store');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.equal(headers['x-test'], 'yes');
  assert.deepEqual(JSON.parse(body), { ok: true });
});


function createFakePool() {
  const users = new Map();
  const sessions = new Map();
  const projects = new Map();
  return {
    users, sessions, projects,
    async query(sql, values = []) {
      if (sql === 'SELECT 1') return { rows: [{ '?column?': 1 }] };
      if (sql.includes('INSERT INTO users')) {
        const [email, password_salt, password_hash] = values;
        if (users.has(email)) { const error = new Error('duplicate'); error.code = '23505'; throw error; }
        const user = { id: require('node:crypto').randomUUID(), email, password_salt, password_hash };
        users.set(email, user);
        return { rows: [{ id: user.id, email }] };
      }
      if (sql.includes('SELECT id,email,password_salt,password_hash FROM users')) {
        const user = users.get(values[0]);
        return { rows: user ? [user] : [] };
      }
      if (sql.includes('INSERT INTO sessions')) {
        const [user_id, token_hash] = values;
        sessions.set(token_hash, { user_id, expires_at: Date.now() + 30 * 86400000 });
        return { rows: [] };
      }
      if (sql.includes('SELECT u.id, u.email FROM sessions')) {
        const session = sessions.get(values[0]);
        if (!session || session.expires_at <= Date.now()) return { rows: [] };
        const user = [...users.values()].find(item => item.id === session.user_id);
        return { rows: user ? [{ id: user.id, email: user.email }] : [] };
      }
      if (sql.includes('DELETE FROM sessions')) {
        const existed = sessions.delete(values[0]);
        return { rows: [], rowCount: existed ? 1 : 0 };
      }
      if (sql.includes('SELECT id,name,updated_at FROM projects')) {
        return { rows: [...projects.values()].filter(p => p.owner_id === values[0]).map(({ id, name, updated_at }) => ({ id, name, updated_at })) };
      }
      if (sql.includes('INSERT INTO projects')) {
        const [owner_id, name, files] = values;
        const project = { id: require('node:crypto').randomUUID(), owner_id, name, files: JSON.parse(files), updated_at: new Date().toISOString() };
        projects.set(project.id, project);
        return { rows: [project] };
      }
      if (sql.includes('SELECT id,name,files,updated_at FROM projects WHERE id=$1 AND owner_id=$2')) {
        const p = projects.get(values[0]);
        return { rows: p && p.owner_id === values[1] ? [p] : [] };
      }
      if (sql.includes('UPDATE projects SET')) {
        const [name, files, id, owner_id] = values;
        const p = projects.get(id);
        if (!p || p.owner_id !== owner_id) return { rows: [] };
        Object.assign(p, { name, files: JSON.parse(files), updated_at: new Date().toISOString() });
        return { rows: [p] };
      }
      if (sql.includes('DELETE FROM projects')) {
        const p = projects.get(values[0]);
        if (!p || p.owner_id !== values[1]) return { rows: [], rowCount: 0 };
        projects.delete(values[0]);
        return { rows: [{ id: values[0] }], rowCount: 1 };
      }
      if (sql.includes('SELECT id,name,files FROM projects')) {
        const p = projects.get(values[0]);
        return { rows: p && p.owner_id === values[1] ? [{ id: p.id, name: p.name, files: p.files }] : [] };
      }
      throw new Error('Unexpected SQL in test fake: ' + sql);
    }
  };
}

async function startTestApi(options = {}) {
  const pool = options.pool || createFakePool();
  const server = require('./server').createApp({
    pool,
    env: { APP_ORIGIN: 'http://localhost:4173', ...(options.env || {}) },
    logger: { error() {} },
    fetchImpl: options.fetchImpl
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    pool,
    base: 'http://127.0.0.1:' + address.port,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  };
}

async function apiRequest(api, path, options = {}) {
  const response = await fetch(api.base + path, {
    ...options,
    headers: { ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) }
  });
  const body = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
  return { response, body, cookie: response.headers.get('set-cookie') };
}

const validProject = { name: 'First app', files: { 'App.tsx': 'export default function App(){return null;}' } };

test('account registration, session lookup, login and logout work end to end', async t => {
  const api = await startTestApi();
  t.after(api.close);
  const registered = await apiRequest(api, '/api/auth/register', {
    method: 'POST', body: JSON.stringify({ email: 'Owner@Example.com', password: 'a-very-secure-password' })
  });
  assert.equal(registered.response.status, 201);
  assert.equal(registered.body.user.email, 'owner@example.com');
  assert.match(registered.cookie, /HttpOnly/);
  assert.match(registered.cookie, /Secure/);
  const cookie = registered.cookie.split(';')[0];
  const me = await apiRequest(api, '/api/auth/me', { headers: { cookie } });
  assert.equal(me.body.user.email, 'owner@example.com');
  const duplicate = await apiRequest(api, '/api/auth/register', {
    method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'a-very-secure-password' })
  });
  assert.equal(duplicate.response.status, 409);
  const login = await apiRequest(api, '/api/auth/login', {
    method: 'POST', body: JSON.stringify({ email: 'OWNER@example.com', password: 'a-very-secure-password' })
  });
  assert.equal(login.response.status, 200);
  const badLogin = await apiRequest(api, '/api/auth/login', {
    method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'incorrect-password' })
  });
  assert.equal(badLogin.response.status, 401);
  const logout = await apiRequest(api, '/api/auth/logout', { method: 'POST', headers: { cookie } });
  assert.equal(logout.response.status, 200);
  const afterLogout = await apiRequest(api, '/api/auth/me', { headers: { cookie } });
  assert.equal(afterLogout.body.user, null);
});

test('project routes require a session and enforce owner-only access', async t => {
  const api = await startTestApi();
  t.after(api.close);
  const unauthenticated = await apiRequest(api, '/api/projects');
  assert.equal(unauthenticated.response.status, 401);

  async function register(email) {
    const result = await apiRequest(api, '/api/auth/register', {
      method: 'POST', body: JSON.stringify({ email, password: 'another-secure-password' })
    });
    return result.cookie.split(';')[0];
  }
  const ownerCookie = await register('owner@example.com');
  const otherCookie = await register('other@example.com');
  const created = await apiRequest(api, '/api/projects', {
    method: 'POST', headers: { cookie: ownerCookie }, body: JSON.stringify(validProject)
  });
  assert.equal(created.response.status, 201);
  const projectId = created.body.project.id;
  const ownerList = await apiRequest(api, '/api/projects', { headers: { cookie: ownerCookie } });
  assert.equal(ownerList.body.projects.length, 1);
  const otherList = await apiRequest(api, '/api/projects', { headers: { cookie: otherCookie } });
  assert.equal(otherList.body.projects.length, 0);
  const otherRead = await apiRequest(api, '/api/projects/' + projectId, { headers: { cookie: otherCookie } });
  assert.equal(otherRead.response.status, 404);
  const otherUpdate = await apiRequest(api, '/api/projects/' + projectId, {
    method: 'PUT', headers: { cookie: otherCookie }, body: JSON.stringify({ ...validProject, name: 'Stolen' })
  });
  assert.equal(otherUpdate.response.status, 404);
  const ownerUpdate = await apiRequest(api, '/api/projects/' + projectId, {
    method: 'PUT', headers: { cookie: ownerCookie }, body: JSON.stringify({ ...validProject, name: 'Updated app' })
  });
  assert.equal(ownerUpdate.response.status, 200);
  assert.equal(ownerUpdate.body.project.name, 'Updated app');
  const otherDelete = await apiRequest(api, '/api/projects/' + projectId, { method: 'DELETE', headers: { cookie: otherCookie } });
  assert.equal(otherDelete.response.status, 404);
  const ownerDelete = await apiRequest(api, '/api/projects/' + projectId, { method: 'DELETE', headers: { cookie: ownerCookie } });
  assert.equal(ownerDelete.response.status, 200);
});

test('AI generation requires sign-in and reports missing provider configuration honestly', async t => {
  const api = await startTestApi();
  t.after(api.close);
  const anonymous = await apiRequest(api, '/api/generate', {
    method: 'POST', body: JSON.stringify({ idea: 'A school transport app' })
  });
  assert.equal(anonymous.response.status, 401);
  const registered = await apiRequest(api, '/api/auth/register', {
    method: 'POST', body: JSON.stringify({ email: 'builder@example.com', password: 'another-secure-password' })
  });
  const result = await apiRequest(api, '/api/generate', {
    method: 'POST', headers: { cookie: registered.cookie.split(';')[0] },
    body: JSON.stringify({ idea: 'A school transport app' })
  });
  assert.equal(result.response.status, 503);
  assert.match(result.body.error, /AI generation is not configured yet/);
});
