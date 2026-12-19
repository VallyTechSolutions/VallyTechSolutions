const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('./checks.js');

const valid = {
  html: '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="styles.css"></head><body><script src="app.js"></script></body></html>',
  css: 'body { color: navy; }',
  js: "document.querySelector('button')?.addEventListener('click', () => {});"
};

test('accepts a structurally complete starter project', () => {
  const result = analyze(valid);
  assert.equal(result.ok, true);
  assert.deepEqual(result.issues, []);
});

test('reports missing HTML document root', () => {
  const result = analyze({...valid, html: '<body>hello</body>'});
  assert.equal(result.ok, false);
  assert.match(result.issues.join(' '), /document root/i);
});

test('reports unbalanced CSS braces', () => {
  const result = analyze({...valid, css: 'body { color: red;'});
  assert.equal(result.ok, false);
  assert.match(result.issues.join(' '), /CSS brace/i);
});

test('warns about remote scripts and dynamic code execution', () => {
  const result = analyze({...valid, html: '<html><script src="https://example.com/app.js"></script></html>', js: 'eval("alert(1)")'});
  assert.ok(result.warnings.some(x => /remote script/i.test(x)));
  assert.ok(result.warnings.some(x => /dynamic code execution/i.test(x)));
});
