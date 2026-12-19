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
  debug: 'Run structural diagnostics on the project files.',
  explain: 'Get a plain-language guide to the selected source.',
  review: 'Check project structure and risky patterns.',
  preview: 'Run the web version in an isolated browser preview.'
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
  $('runMode').textContent = {build:'Generate starter',debug:'Run project checks',explain:'Explain this file',review:'Review project',preview:'Open safe preview'}[mode];
  $('modeHint').textContent = hints[mode];
}
function diagnostics() {
  return window.MobileProjectChecks.analyze(files);
}
function openPreview() {
  const source = files.html
    .replace(/<link\b[^>]*href=["'][^"']*styles\.css["'][^>]*>/ig, '')
    .replace(/<script\b[^>]*src=["'][^"']*app\.js["'][^>]*>\s*<\/script>/ig, '');
  const style = '<style>' + files.css.replace(/<\/style/ig, '<\\/style') + '</style>';
  const script = '<script>' + files.js.replace(/<\/script/ig, '<\\/script') + '<\/script>';
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src \'none\'; object-src \'none\'; frame-src \'none\'; form-action \'none\'; base-uri \'none\'">';
  let doc = source;
  if (/<head\b[^>]*>/i.test(doc)) doc = doc.replace(/<head\b[^>]*>/i, match => match + policy + style);
  else doc = policy + style + doc;
  if (/<\/body>/i.test(doc)) doc = doc.replace(/<\/body>/i, script + '</body>');
  else doc += script;
  $('appPreview').srcdoc = doc;
  $('previewPanel').hidden = false;
  $('previewPanel').scrollIntoView({behavior:'smooth',block:'start'});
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
    showResult('Starter workspace prepared', 'A local starter template is loaded. AI app generation is not connected yet; no AI-generated project is being claimed.');
  } else if (mode === 'debug' || mode === 'review') {
    const result = diagnostics();
    const lines = [
      result.summary,
      ...result.issues.map(x => 'ERROR: ' + x),
      ...result.warnings.map(x => 'WARNING: ' + x)
    ];
    if (mode === 'review') lines.push('These are structural browser-side checks, not a native Android/iOS build, dependency installation, automated app test or security certification.');
    showResult(mode === 'debug' ? 'Project diagnostics' : 'Project review', lines.join('\n'));
  } else if (mode === 'explain') {
    const explanations = {
      html: 'HTML defines the screen structure and content.',
      css: 'CSS controls layout, spacing, colours, typography and responsive behaviour.',
      js: 'JavaScript adds behaviour and interaction.'
    };
    showResult('File overview', explanations[current] + '\nSelected file length: ' + files[current].length + ' characters. AI code-aware explanations are not connected yet.');
  } else if (mode === 'preview') {
    const result = diagnostics();
    if (!result.ok) { showResult('Preview blocked by structural errors', result.issues.join('\n')); return; }
    openPreview();
    showResult('Isolated browser preview opened', 'Your web preview is running in a sandboxed frame. Network requests and access to the parent page are blocked. This is not a native mobile emulator.');
  }
});
$('newProject').addEventListener('click', () => {
  Object.assign(files, defaults);
  $('idea').value = '';
  $('projectTitle').textContent = 'Untitled mobile project';
  current = 'html';
  $('previewPanel').hidden = true;
  showFile();
  showResult('New local project', 'A fresh starter workspace is ready.');
});
$('saveProject').addEventListener('click', () => {
  files[current] = $('codeEditor').value;
  try {
    localStorage.setItem('vt-mobile-developer-project', JSON.stringify({files, idea:$('idea').value, title:$('projectTitle').textContent}));
    $('editorStatus').textContent = 'Saved in this browser';
    showResult('Project saved', 'Saved in this browser on this device only. This is not account storage or VallyTech Cloud.');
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
