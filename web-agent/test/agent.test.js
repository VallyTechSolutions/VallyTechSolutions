import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePublicUrl } from '../src/agent.js';

const publicDns = async () => [{ address: '93.184.216.34' }];

test('accepts public HTTPS websites without relying on live DNS', async () => {
  const url = await validatePublicUrl('https://example.com', [], publicDns);
  assert.equal(url, 'https://example.com/');
});

test('rejects local, private and non-web targets', async () => {
  await assert.rejects(() => validatePublicUrl('http://localhost', [], publicDns));
  await assert.rejects(() => validatePublicUrl('http://127.0.0.1', [], publicDns));
  await assert.rejects(() => validatePublicUrl('http://192.168.1.10', [], publicDns));
  await assert.rejects(() => validatePublicUrl('file:///etc/passwd', [], publicDns));
});

test('enforces an optional domain allowlist without a live DNS dependency', async () => {
  await assert.rejects(
    () => validatePublicUrl('https://example.com', ['vallytechsolutions.com'], publicDns),
    /outside the configured domain allowlist/
  );
  const url = await validatePublicUrl(
    'https://docs.vallytechsolutions.com',
    ['vallytechsolutions.com'],
    publicDns
  );
  assert.equal(url, 'https://docs.vallytechsolutions.com/');
});

test('blocks a hostname resolving to a private address', async () => {
  const privateDns = async () => [{ address: '192.168.1.20' }];
  await assert.rejects(
    () => validatePublicUrl('https://internal.example.com', [], privateDns),
    /non-public network address/
  );
});
