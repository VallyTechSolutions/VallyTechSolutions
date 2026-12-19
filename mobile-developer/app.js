const defaults = {
  html: '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>My first app</title>\n<link rel="stylesheet" href="styles.css">\n</head>\n<body>\n<main><h1>My first app</h1><p>Your idea starts here.</p><button id="start">Get started</button></main>\n<script src="app.js"></script>\n</body>\n</html>',
  css: '*{box-sizing:border-box}\nbody{margin:0;font-family:system-ui,sans-serif;background:#f3f6fb;color:#14243a}\nmain{max-width:480px;margin:10vh auto;padding:32px}\nbutton{border:0;border-radius:10px;padding:12px 18px;background:#1677d2;color:white}',
  js: "document.querySelector('#start')?.addEventListener('click',()=>alert('Your app is ready to grow.'));"
};
const files = {...defaults};
let current = 'html', mode = 'build';
const $ = id => document.getElementById(id);
const hints = {
  build: 'Create a starter project from your description.',
  debug: 'Run basic checks on the selected source file.',
  explain: 'Get a plain-language guide to the selected source.',
  review: 'Check project files and common requirements.'
};
function showFile() {
  $('codeEditor').value = files[current];
  document.querySelectorAll('.file-tab').forEach(b => b.classList.toggle('active', b.dataset.file === current));
  $('editorStatus').textContent = 'Editing ' + current;
}
function showResult(title, body) {
  $('resultHeading').textContent = title;
  $('resultBody').textContent = body;
}
function setMode(next) {
  mode = next;
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  $('runMode').textContent = {build:'Generate starter',debug:'Check for issues',explain:'Explain this file',review:'Review project'}[mode];
  $('modeHint').textContent = hints[mode];
}
document.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('.file-tab').forEach(b => b.addEventListener('click', () => {
  files[current] = $('codeEditor').value;
  current = b.dataset.file;
  showFile();
}));
$('codeEditor').addEventListener('input', () => {
  files[current] = $('codeEditor').value;
  $('editorStatus').textContent = 'Unsaved edits';
});
$('runMode').addEventListener('click', () => {
  files[current] = $('codeEditor').value;
  const idea = $('idea').value.trim();
  if (mode === 'build') {
    if (!idea) { showResult('Add your app idea first', 'Describe what the app should do, who it helps and its main features.'); return; }
    $('projectTitle').textContent = idea.slice(0, 36);
    files.html = defaults.html.replace('My first app', idea.split(/[.!?]/)[0].slice(0, 48));
    current = 'html';
    showFile();
    showResult('Starter workspace prepared', 'A basic HTML, CSS and JavaScript starter is loaded. This is a local template, not AI-generated production code. A connected generation service is a later development phase.');
  } else if (mode === 'debug') {
    const code = files[current], issues = [];
    if (current === 'html' && !/<html[\s>]/i.test(code)) issues.push('HTML document root is missing.');
    if (current === 'html' && !/name=["']viewport["']/i.test(code)) issues.push('Add a responsive viewport meta tag.');
    if ((code.match(/\{/g) || []).length !== (code.match(/\}/g) || []).length) issues.push('Opening and closing brace counts do not match.');
    showResult('Basic debug check', issues.length ? issues.join('\n') : 'No obvious issues found by basic checks. This is not a full runtime test or security audit.');
  } else if (mode === 'explain') {
    const explanations = {
      html: 'HTML defines the screen structure and content.',
      css: 'CSS controls layout, spacing, colours, typography and responsive behaviour.',
      js: 'JavaScript adds behaviour and interaction.'
    };
    showResult('File overview', explanations[current] + '\nSelected file length: ' + files[current].length + ' characters. Code-aware AI explanations are planned for a later phase.');
  } else {
    const checks = [
      ['HTML file', !!files.html.trim()],
      ['CSS file', !!files.css.trim()],
      ['JavaScript file', !!files.js.trim()],
      ['Viewport meta tag', /name=["']viewport["']/i.test(files.html)],
      ['Stylesheet linked', /styles\.css/.test(files.html)],
      ['JavaScript linked', /app\.js/.test(files.html)]
    ];
    showResult('Project review', checks.map(([name, ok]) => (ok ? '✓ ' : '• ') + name + (ok ? ' — present' : ' — needs attention')).join('\n') + '\nStarter completeness only; device, accessibility and security testing are not connected.');
  }
});
$('newProject').addEventListener('click', () => {
  Object.assign(files, defaults);
  $('idea').value = '';
  $('projectTitle').textContent = 'Untitled mobile project';
  current = 'html';
  showFile();
  showResult('New local project', 'A fresh starter workspace is ready.');
});
$('saveProject').addEventListener('click', () => {
  files[current] = $('codeEditor').value;
  try {
    localStorage.setItem('vt-mobile-developer-project', JSON.stringify({files, idea:$('idea').value, title:$('projectTitle').textContent}));
    $('editorStatus').textContent = 'Saved in this browser';
    showResult('Project saved', 'Saved in this browser on this device only. This is not cloud storage or account sync.');
  } catch (error) {
    showResult('Could not save', 'Browser storage is unavailable or full. Copy your code before leaving.');
  }
});
try {
  const saved = JSON.parse(localStorage.getItem('vt-mobile-developer-project') || 'null');
  if (saved && saved.files) {
    Object.assign(files, saved.files);
    $('idea').value = saved.idea || '';
    $('projectTitle').textContent = saved.title || 'Untitled mobile project';
  }
} catch (error) {}
showFile();
