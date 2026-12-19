const defaults = {
  html: '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>My first app</title>\n<link rel="stylesheet" href="styles.css">\n</head>\n<body>\n<main><h1>My first app</h1><p>Your idea starts here.</p><button id="start">Get started</button></main>\n<script src="app.js"></script>\n</body>\n</html>',
  css: '*{box-sizing:border-box}\nbody{margin:0;font-family:system-ui,sans-serif;background:#f3f6fb;color:#14243a}\nmain{max-width:480px;margin:10vh auto;padding:32px}\nbutton{border:0;border-radius:10px;padding:12px 18px;background:#1677d2;color:white}',
  js: "document.querySelector('#start')?.addEventListener('click',()=>alert('Your app is ready to grow.'));"
};
const files = {...defaults};
const nativeStarterFiles = {
  'App.tsx': `import React from 'react';
import { SafeAreaView, StatusBar, StyleSheet, Text, Pressable, View } from 'react-native';

export default function App() {
  const [count, setCount] = React.useState(0);
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.card}>
        <Text style={styles.eyebrow}>YOUR EXPO APP</Text>
        <Text style={styles.title}>Your idea starts here.</Text>
        <Text style={styles.body}>This is a real React Native starter screen. Describe your app and use the AI builder when the server is connected.</Text>
        <Pressable accessibilityRole="button" onPress={() => setCount(value => value + 1)} style={styles.button}>
          <Text style={styles.buttonText}>Tap count: {count}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f2f5fa', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#ffffff', borderRadius: 20, padding: 24, gap: 16, elevation: 2 },
  eyebrow: { color: '#1769aa', fontSize: 12, fontWeight: '700', letterSpacing: 1.5 },
  title: { color: '#10243a', fontSize: 28, fontWeight: '800' },
  body: { color: '#53657a', fontSize: 16, lineHeight: 24 },
  button: { backgroundColor: '#0b65b5', borderRadius: 12, padding: 14, alignItems: 'center' },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '700' }
});`,
  'package.json': JSON.stringify({name:'my-vallytech-app',version:'1.0.0',private:true,main:'node_modules/expo/AppEntry.js',scripts:{start:'expo start',android:'expo start --android',ios:'expo start --ios',web:'expo start --web',typecheck:'tsc --noEmit'},dependencies:{expo:'~54.0.0',react:'19.1.0','react-native':'0.81.4'},devDependencies:{'@types/react':'~19.1.10',typescript:'~5.9.2'}},null,2),
  'app.json': JSON.stringify({expo:{name:'My VallyTech App',slug:'my-vallytech-app',version:'1.0.0',orientation:'portrait',userInterfaceStyle:'light',splash:{backgroundColor:'#f2f5fa'},ios:{supportsTablet:true},android:{adaptiveIcon:{backgroundColor:'#f2f5fa'}},web:{bundler:'metro'}}},null,2),
  'tsconfig.json': JSON.stringify({extends:'expo/tsconfig.base',compilerOptions:{strict:true}},null,2),
  'README.md': '# My VallyTech Mobile App\n\nA native cross-platform Expo React Native starter project.\n\n## Run locally\n\n1. Install Node.js and npm.\n2. Run `npm install`.\n3. Run `npx expo start`.\n4. Open with Expo Go or a configured Android/iOS simulator.\n\nThis is a starter project, not an AI-generated app. AI generation, cloud accounts, and native build automation become available only after their independent services are connected and tested.\n'
};
let nativeFiles = {...nativeStarterFiles};
let current = 'App.tsx', mode = 'build', currentProjectId = null, signedInUser = null;
const API_BASE = String(window.VT_MOBILE_API_BASE || '').replace(/\/+$/, '');
const $ = id => document.getElementById(id);
const hints = {
  build: 'Describe your app and generate a real Expo React Native project.',
  debug: 'Run structural diagnostics on the project files.',
  explain: 'Get a plain-language guide to the selected source.',
  review: 'Check project structure and risky patterns.',
  preview: 'Open the isolated web preview where supported. Native device preview is a later build milestone.'
};
async function api(path, options = {}) {
  if (!API_BASE) throw new Error('The independent Mobile Developer API is not connected to this workspace yet.');
  const response = await fetch(API_BASE + path, {
    ...options,
    credentials: 'include',
    headers: {'content-type':'application/json', ...(options.headers || {})}
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The server request failed (' + response.status + ').');
  return data;
}
function activeFiles() { return nativeFiles || files; }
function renderFileControls() {
  const native = !!nativeFiles;
  $('starterFileTabs').hidden = native;
  $('projectFileSelect').hidden = !native;
  if (native) {
    const select = $('projectFileSelect');
    select.innerHTML = '';
    Object.keys(nativeFiles).sort().forEach(name => {
      const option = document.createElement('option');
      option.value = name; option.textContent = name; select.appendChild(option);
    });
    if (!nativeFiles[current]) current = Object.keys(nativeFiles).sort()[0];
    select.value = current;
  }
}
function showFile() {
  const source = activeFiles();
  if (!source[current]) current = Object.keys(source)[0];
  $('codeEditor').value = source[current] || '';
  renderFileControls();
  if (!nativeFiles) document.querySelectorAll('.file-tab').forEach(b => b.classList.toggle('active', b.dataset.file === current));
  $('editorStatus').textContent = 'Editing ' + current;
}
function showResult(title, body) {
  $('resultHeading').textContent = title;
  $('resultBody').textContent = body;
}
function setMode(next) {
  mode = next;
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  $('runMode').textContent = {build:'Generate app with AI',debug:'Run AI debugging analysis',explain:'Explain this file with AI',review:'Run AI code review',preview:'Open safe preview'}[mode];
  $('modeHint').textContent = hints[mode];
}
function diagnostics() {
  return nativeFiles ? window.MobileProjectChecks.analyzeNative(nativeFiles) : window.MobileProjectChecks.analyze(files);
}
async function runAIAssistance(selectedMode) {
  if (!API_BASE) return showResult('AI service unavailable', 'The independent Mobile Developer API is not configured.');
  if (!signedInUser) return showResult('Sign in required', 'Sign in to use AI Explain, Debug and Review.');
  persistCurrentEditor();
  $('runMode').disabled = true;
  $('runMode').textContent = 'Analysing…';
  try {
    const data = await api('/api/assist', {method:'POST',body:JSON.stringify({mode:selectedMode,filename:current,source:activeFiles()[current],projectSummary:$('idea').value.trim()})});
    const titles = {explain:'AI file explanation',debug:'AI debugging analysis',review:'AI code review'};
    showResult(titles[selectedMode], data.result + '\\n\\nNote: This is AI-assisted source analysis, not a substitute for running dependency checks, tests, or a native device build.');
  } catch (error) { showResult('AI assistance could not complete', error.message); }
  finally {
    $('runMode').disabled = false;
    $('runMode').textContent = {build:'Generate app with AI',debug:'Run AI debugging analysis',explain:'Explain this file with AI',review:'Run AI code review',preview:'Open safe preview'}[mode];
  }
}
function openPreview() {
  if (nativeFiles) {
    showResult('Native preview not available yet', 'This project contains Expo/React Native files. A real native preview requires the native build and device-preview pipeline, which is not connected yet.');
    return;
  }
  const source = files.html.replace(/<link\b[^>]*href=["'][^"']*styles\.css["'][^>]*>/ig, '').replace(/<script\b[^>]*src=["'][^"']*app\.js["'][^>]*>\s*<\/script>/ig, '');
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
async function refreshAccount() {
  if (!API_BASE) {
    $('accountStatus').textContent = 'Account service not connected. Your work remains local to this browser until the independent backend is deployed.';
    return;
  }
  try {
    const data = await api('/api/auth/me');
    signedInUser = data.user;
    $('accountStatus').textContent = signedInUser ? 'Signed in as ' + signedInUser.email : 'Sign in or create an account to keep projects in your private workspace.';
    $('signIn').hidden = !!signedInUser;
    $('createAccount').hidden = !!signedInUser;
    $('signOut').hidden = !signedInUser;
    if (signedInUser) await loadProjects(); else $('projectList').hidden = true;
  } catch (error) {
    $('accountStatus').textContent = 'Account service unavailable: ' + error.message;
  }
}
async function loadProjects() {
  try {
    const data = await api('/api/projects');
    const select = $('projectList');
    select.innerHTML = '<option value="">Choose a saved project</option>';
    data.projects.forEach(project => {
      const option = document.createElement('option');
      option.value = project.id; option.textContent = project.name;
      select.appendChild(option);
    });
    select.hidden = !data.projects.length;
    if (currentProjectId) select.value = currentProjectId;
  } catch (error) { $('accountStatus').textContent = 'Could not load saved projects: ' + error.message; }
}
async function openSavedProject(id) {
  if (!id) return;
  try {
    const data = await api('/api/projects/' + id);
    nativeFiles = data.project.files; currentProjectId = data.project.id;
    $('projectTitle').textContent = data.project.name;
    $('idea').value = data.project.name;
    $('changeRequest').hidden = false; $('changeRequestLabel').hidden = false;
    current = nativeFiles['App.tsx'] ? 'App.tsx' : Object.keys(nativeFiles)[0];
    showFile();
    showResult('Project opened', 'Loaded the saved project from your private Mobile Developer account.');
  } catch (error) { showResult('Could not open project', error.message); }
}
async function authenticate(register) {
  try {
    const email = $('accountEmail').value.trim();
    const password = $('accountPassword').value;
    const data = await api(register ? '/api/auth/register' : '/api/auth/login', {method:'POST',body:JSON.stringify({email,password})});
    signedInUser = data.user;
    $('accountPassword').value = '';
    await refreshAccount();
    showResult(register ? 'Account created' : 'Signed in', 'Your private project workspace is ready. Project data is stored in the independent Mobile Developer service.');
  } catch (error) { showResult('Account request failed', error.message); }
}
function persistCurrentEditor() { activeFiles()[current] = $('codeEditor').value; }
async function generateProject() {
  const idea = $('idea').value.trim();
  if (!idea) return showResult('Add your app idea first', 'Describe what the app should do, who it helps and its main features.');
  if (!API_BASE) return showResult('AI engine not connected', 'The independent Mobile Developer API URL is not configured. No template will be presented as AI-generated.');
  if (!signedInUser) return showResult('Sign in required', 'Create an account or sign in before generating and saving a private app project.');
  persistCurrentEditor();
  $('runMode').disabled = true;
  $('runMode').textContent = 'Generating…';
  showResult('Generating your Expo app', 'Connecting to the configured free AI model. This request has a 120-second limit. Your starter files will remain unchanged unless valid generated project files are returned.');
  try {
    const requestedChange = $('changeRequest').value.trim();
    // Build mode with no change instruction means create a new app, even if
    // the workspace previously had a project selected. Only an explicit
    // change request should route this action through the smaller edit stage.
    const isNewProject = mode === 'build' && !requestedChange;
    if (isNewProject) {
      nativeFiles = {};
      currentProjectId = null;
    }
    const stages = !isNewProject
      ? [{key:'edit',label:'Applying your requested change',instruction:requestedChange || 'Make one focused improvement to the existing Expo app. Return only changed files.'}]
      : [
          {key:'foundation',label:'Building the Expo foundation',instruction:"STAGE 1 OF 2. Generate ONLY App.tsx and package.json. App.tsx must be a complete, polished, working Expo React Native app implementing the user's brief. Keep code concise and use only core Expo/React Native components unless essential. package.json must be valid and runnable. Return exactly these two files in the JSON files object. Do not generate README, app.json, tsconfig or any other files."},
          {key:'setup',label:'Preparing project setup files',instruction:'STAGE 2 OF 2. The saved App.tsx and package.json already exist. Generate ONLY app.json, tsconfig.json and README.md with concise valid Expo setup and run instructions. Do not repeat or modify App.tsx or package.json. Return exactly these three files in the JSON files object.'}
        ];
    if (isNewProject) nativeFiles = {};
    let cloudSaveMessage = 'Cloud saving has not yet been verified.';
    for (let stageIndex=0; stageIndex<stages.length; stageIndex++) {
      const stage = stages[stageIndex];
      $('runMode').textContent = stage.label + '…';
      showResult(stage.label, 'This is a separate short AI request. Each completed stage is saved to your private workspace before the next stage begins.');
      const data = await api('/api/generate', {
        method:'POST',
        signal: AbortSignal.timeout(80000),
        body:JSON.stringify({idea,files:Object.keys(nativeFiles).length ? nativeFiles : undefined,instruction:stage.instruction,stage:stage.key})
      });
      if (!data.files || typeof data.files !== 'object' || !Object.keys(data.files).length) {
        throw new Error('The AI returned no project files for ' + stage.label.toLowerCase() + '. Earlier completed stages are preserved.');
      }
      if (stageIndex===0 && !requestedChange && (!data.files['App.tsx'] || !data.files['package.json'])) {
        throw new Error('The foundation stage did not return both App.tsx and package.json. No incomplete project was saved.');
      }
      nativeFiles = {...nativeFiles,...data.files};
      if (!nativeFiles['App.tsx'] || !nativeFiles['package.json']) {
        throw new Error('The project foundation is incomplete. Please retry this stage.');
      }
      current = 'App.tsx';
      $('projectTitle').textContent = idea.slice(0,36);
      $('changeRequest').hidden = false; $('changeRequestLabel').hidden = false;
      showFile();
      const projectName = idea.slice(0,100) || 'Untitled mobile project';
      const savePath = currentProjectId ? '/api/projects/' + currentProjectId : '/api/projects';
      const saved = await api(savePath, {method:currentProjectId ? 'PUT' : 'POST',body:JSON.stringify({name:projectName,files:nativeFiles})});
      currentProjectId = saved.project.id;
      $('projectTitle').textContent = saved.project.name;
      $('exportProject').hidden = false;
      $('editorStatus').textContent = 'Saved to your account';
      cloudSaveMessage = 'Stage ' + (stageIndex+1) + ' was saved to your private cloud workspace.';
      await loadProjects();
    }
    $('changeRequest').value = '';
    $('runMode').textContent = 'Apply AI change';
    showResult('AI project generated and saved', Object.keys(nativeFiles).length + ' validated files are now saved in your private cloud workspace. ' + cloudSaveMessage + ' Native build and device testing remain separate release checks.');
  } catch (error) {
    const message = error.name === 'TimeoutError' || error.name === 'AbortError'
      ? 'This generation stage exceeded its 80-second request window. Any earlier completed stage remains saved in your private cloud workspace. Retry to continue without losing that work.'
      : error.message + (currentProjectId ? ' Your last completed stage remains saved in your private cloud workspace.' : '');
    showResult('Generation could not complete', message);
  } finally {
    $('runMode').disabled = false;
    $('runMode').textContent = nativeFiles ? 'Apply AI change' : 'Generate app with AI';
  }
}
document.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('.file-tab').forEach(b => b.addEventListener('click', () => {
  persistCurrentEditor(); current = b.dataset.file; showFile();
}));
$('projectFileSelect').addEventListener('change', () => { persistCurrentEditor(); current = $('projectFileSelect').value; showFile(); });
$('codeEditor').addEventListener('input', () => {
  persistCurrentEditor();
  $('editorStatus').textContent = 'Unsaved edits';
});
$('runMode').addEventListener('click', async () => {
  persistCurrentEditor();
  if (mode === 'build') return generateProject();
  if (mode === 'debug' || mode === 'review' || mode === 'explain') return runAIAssistance(mode);
  if (mode === 'preview') {
    const result = diagnostics();
    if (!result.ok) return showResult('Preview blocked by structural errors', result.issues.join('\n'));
    openPreview();
    if (!nativeFiles) showResult('Isolated browser preview opened', 'Your web preview is running in a sandboxed frame. Network requests and access to the parent page are blocked. This is not a native mobile emulator.');
  }
});
$('newProject').addEventListener('click', () => {
  Object.assign(files, defaults); nativeFiles = {...nativeStarterFiles}; currentProjectId = null; $('exportProject').hidden = true;
  $('idea').value = ''; $('changeRequest').value = ''; $('changeRequest').hidden = true; $('changeRequestLabel').hidden = true; $('projectTitle').textContent = 'Untitled mobile project';
  $('runMode').textContent = 'Generate app with AI'; $('previewPanel').hidden = true; current = 'App.tsx'; showFile();
  showResult('New project', 'A fresh Expo React Native starter project is ready. This is a starter template, not AI generation. Connect the independent server and sign in to generate and save AI-built projects.');
});
$('saveProject').addEventListener('click', async () => {
  persistCurrentEditor();
  if (nativeFiles && API_BASE && signedInUser) {
    try {
      const name = $('projectTitle').textContent || 'Untitled mobile project';
      const path = currentProjectId ? '/api/projects/' + currentProjectId : '/api/projects';
      const data = await api(path, {method:currentProjectId ? 'PUT' : 'POST',body:JSON.stringify({name,files:nativeFiles})});
      currentProjectId = data.project.id;
      $('exportProject').hidden = false;
      $('editorStatus').textContent = 'Saved to your account';
      await loadProjects();
      return showResult('Project saved securely', 'Saved to your authenticated Mobile Developer account. This is separate from BizAssist and VallyTech Cloud.');
    } catch (error) { return showResult('Cloud save unavailable', error.message); }
  }
  try {
    localStorage.setItem('vt-mobile-developer-project', JSON.stringify({files,nativeFiles,idea:$('idea').value,title:$('projectTitle').textContent}));
    $('editorStatus').textContent = 'Saved in this browser';
    showResult('Saved locally', 'Saved in this browser on this device only. This is not account storage or a cloud backup.');
  } catch (error) { showResult('Could not save', 'Browser storage is unavailable or full. Copy your code before leaving.'); }
});
$('signIn').addEventListener('click', () => authenticate(false));
$('createAccount').addEventListener('click', () => authenticate(true));
$('projectList').addEventListener('change', () => openSavedProject($('projectList').value));
$('exportProject').addEventListener('click', async () => {
  if (!currentProjectId || !API_BASE) return;
  try {
    const response = await fetch(API_BASE + '/api/projects/' + currentProjectId + '/export', {credentials:'include'});
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Project export failed.');
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'vallytech-mobile-project.zip';
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(objectUrl);
    showResult('Project source exported', 'Your saved Expo project files were packaged into a ZIP archive.');
  } catch (error) { showResult('Export failed', error.message); }
});
$('signOut').addEventListener('click', async () => {
  try { await api('/api/auth/logout',{method:'POST',body:'{}'}); signedInUser=null; await refreshAccount(); showResult('Signed out','Your local project copy remains in this browser.'); }
  catch (error) { showResult('Sign out failed',error.message); }
});
try {
  const saved = JSON.parse(localStorage.getItem('vt-mobile-developer-project') || 'null');
  if (saved && saved.files) {
    Object.assign(files, saved.files); nativeFiles = saved.nativeFiles || null;
    $('idea').value = saved.idea || ''; $('projectTitle').textContent = saved.title || 'Untitled mobile project';
    if (nativeFiles) current = nativeFiles['App.tsx'] ? 'App.tsx' : Object.keys(nativeFiles)[0];
  }
} catch (error) {}
showFile();
refreshAccount();
