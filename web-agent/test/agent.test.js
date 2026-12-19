import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePublicUrl } from '../src/agent.js';

test('accepts public HTTPS websites', async () => {
  const url = await validatePublicUrl('https://example.com');
  assert.equal(url, 'https://example.com/');
});

test('rejects local, private and non-web targets', async () => {
  await assert.rejects(() => validatePublicUrl('http://localhost'));
  await assert.rejects(() => validatePublicUrl('http://127.0.0.1'));
  await assert.rejects(() => validatePublicUrl('http://192.168.1.10'));
  await assert.rejects(() => validatePublicUrl('file:///etc/passwd'));
});

test('enforces an optional domain allowlist', async () => {
  await assert.rejects(() => validatePublicUrl('https://example.com', ['vallytechsolutions.com']));
  assert.equal(await validatePublicUrl('https://docs.vallytechsolutions.com', ['vallytechsolutions.com']), 'https://docs.vallytechsolutions.com/');
});
