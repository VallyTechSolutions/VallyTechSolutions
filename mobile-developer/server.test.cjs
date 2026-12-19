'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateProjectFiles, extractModelFiles, modelPrompt } = require('./server');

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
