// Build the web/mobile version of Sheet Scanner from the desktop app's renderer.
// Output: www/ (served by GitHub Pages and bundled into the Android app).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SRC = path.resolve(__dirname, '..', 'desktop', 'app', 'renderer'), WEBSRC = path.join(__dirname, 'web-src'), OUT = path.join(__dirname, 'www');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const copyDir = (a, b) => { fs.mkdirSync(b, { recursive: true }); for (const f of fs.readdirSync(a)) { const s = path.join(a, f), d = path.join(b, f); fs.statSync(s).isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d); } };
copyDir(SRC, OUT);
fs.copyFileSync(path.join(__dirname, 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js'), path.join(OUT, 'capacitor.js'));
for (const f of ['api-web.js', 'mobile.css', 'sw.js', 'register-sw.js', 'manifest.webmanifest', 'install.html', 'auth.html', 'account-config.json', 'privacy.html', 'terms.html']) fs.copyFileSync(path.join(WEBSRC, f), path.join(OUT, f));
for (const f of fs.readdirSync(path.join(WEBSRC, 'icons'))) { fs.mkdirSync(path.join(OUT, 'icons'), { recursive: true }); fs.copyFileSync(path.join(WEBSRC, 'icons', f), path.join(OUT, 'icons', f)); }
let html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
const head = `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#9d2235">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Sheet Scanner">
<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="stylesheet" href="mobile.css">`;
html = html.replace('<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css">\n' + head)
  .replace("connect-src", "connect-src")
  .replace('<script src="lib/jsQR.js"></script>', '<script src="capacitor.js"></script>\n<script src="api-web.js"></script>\n<script src="register-sw.js"></script>\n<script src="lib/jsQR.js"></script>');
if (!html.includes('api-web.js')) throw new Error('script injection failed');
fs.writeFileSync(path.join(OUT, 'index.html'), html);
// service worker cache list with a content hash, so a new release replaces the old offline copy
const files = []; (function walk(d, rel) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f), r = rel ? rel + '/' + f : f; if (fs.statSync(p).isDirectory()) walk(p, r); else if (f !== 'sw.js') files.push(r); } })(OUT, '');
const hash = crypto.createHash('sha1'); files.sort().forEach(f => hash.update(f).update(fs.readFileSync(path.join(OUT, f)))); const ver = hash.digest('hex').slice(0, 10);
let sw = fs.readFileSync(path.join(OUT, 'sw.js'), 'utf8').replace('__VERSION__', ver).replace('__FILES__', JSON.stringify(['./', ...files]));
fs.writeFileSync(path.join(OUT, 'sw.js'), sw);
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log(`www built: ${files.length} files, cache ${ver}`);
