(function (root) {
  function count(source, token) { return (source.match(token) || []).length; }
  function balance(source, open, close, label, issues) {
    const a=count(source,open), b=count(source,close);
    if(a!==b) issues.push(label+" delimiters are unbalanced ("+a+" opening, "+b+" closing).");
  }
  function analyze(files) {
    const issues=[], warnings=[];
    const html=files.html||"", css=files.css||"", js=files.js||"";
    if(!html.trim()) issues.push("index.html is empty.");
    if(!/<html\b/i.test(html)) issues.push("HTML document root is missing.");
    if(!/<meta\s+[^>]*name=["']viewport["']/i.test(html)) warnings.push("Add a viewport meta tag for mobile layouts.");
    if(!/href=["'][^"]*styles\.css["']/i.test(html)) warnings.push("styles.css is not linked from index.html.");
    if(!/src=["'][^"]*app\.js["']/i.test(html)) warnings.push("app.js is not linked from index.html.");
    balance(css,/\{/g,/\}/g,"CSS brace",issues);
    balance(js,/\{/g,/\}/g,"JavaScript brace",issues);
    if(/<script\b[^>]*src=["']https?:/i.test(html)) warnings.push("The page loads a remote script; review this dependency before release.");
    if(/\beval\s*\(|new\s+Function\s*\(/.test(js)) warnings.push("Dynamic code execution was detected; review before release.");
    if(/\bfetch\s*\(|XMLHttpRequest/.test(js)) warnings.push("Network access is present; verify endpoints and permissions.");
    return {ok:issues.length===0,issues,warnings,summary:issues.length?"Checks found issues.":warnings.length?"No blocking structural issue found; review the warnings.":"No obvious structural issues found."};
  }
  function analyzeNative(files) {
    const issues=[], warnings=[];
    let manifest=null, config=null;
    try { manifest=JSON.parse(files['package.json'] || ''); } catch { issues.push('package.json is missing or invalid JSON.'); }
    try { config=JSON.parse(files['app.json'] || ''); } catch { warnings.push('app.json is missing or invalid JSON; Expo app identity and native settings need review.'); }
    const dependencies={...(manifest?.dependencies||{}),...(manifest?.devDependencies||{})};
    if (!manifest?.name) issues.push('package.json must define a project name.');
    if (!dependencies.expo) issues.push('Expo dependency is missing from package.json.');
    if (!dependencies['react-native']) warnings.push('react-native dependency is not declared; verify the generated Expo dependency set.');
    if (!files['App.tsx'] && !files['app/index.tsx']) issues.push('Expo entry point App.tsx or app/index.tsx is missing.');
    if (!files['README.md']) warnings.push('README.md should include setup and run instructions.');
    const expo=config?.expo;
    if (expo && !expo.slug) warnings.push('Expo app slug is missing.');
    if (expo && !expo.android?.package) warnings.push('Android application ID is not configured yet.');
    if (expo && !expo.ios?.bundleIdentifier) warnings.push('iOS bundle identifier is not configured yet.');
    return {ok:issues.length===0,issues,warnings,summary:issues.length?'Native project checks found issues.':warnings.length?'Native project structure looks plausible; review the warnings.':'Native project structure checks passed.'};
  }
  const api={analyze,analyzeNative};
  if(typeof module!=="undefined"&&module.exports) module.exports=api;
  else root.MobileProjectChecks=api;
})(typeof globalThis!=="undefined"?globalThis:this);
