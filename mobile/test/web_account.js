// Web app / iPhone-iPad / Android-web: Google sign-in by redirect, Drive app-file sync. Google is stubbed with routes.
const { chromium, devices } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const WWW = path.join(__dirname, '..', 'www'); const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(WWW, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8769);
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  PASS' : '  FAIL', m); };
const DRIVE = {}; let n = 0;
async function stub(ctx) {
  await ctx.route('https://nickjcherms-debug.github.io/**/account-config.json', r => r.fulfill({ json: { webClientId: 'web-1.apps.googleusercontent.com', authUrl: 'https://auth.test/o/oauth2/v2/auth', redirect: 'http://localhost:8769/auth.html' } }));
  await ctx.route('https://auth.test/**', r => { const u = new URL(r.request().url()); ok(u.searchParams.get('response_type') === 'token' && /drive\.appdata/.test(u.searchParams.get('scope')) && u.searchParams.get('redirect_uri') === 'http://localhost:8769/auth.html', 'goes to Google with the app-data Drive scope');
    r.fulfill({ status: 302, headers: { location: `${u.searchParams.get('redirect_uri')}#access_token=WEBTOKEN&expires_in=3599&token_type=Bearer&state=${encodeURIComponent(u.searchParams.get('state'))}` } }); });
  await ctx.route(u => /googleapis\.com$/.test(u.hostname), async r => { const q = r.request(), u = new URL(q.url()); if (q.headers().authorization !== 'Bearer WEBTOKEN') return r.fulfill({ status: 401, json: {} });
    if (u.pathname === '/v1/userinfo') return r.fulfill({ json: { email: 'teacher@example.org', name: 'Test Teacher' } });
    if (u.pathname === '/drive/v3/files' && q.method() === 'GET') return r.fulfill({ json: { files: Object.keys(DRIVE).map(id => ({ id })) } });
    let m = u.pathname.match(/^\/drive\/v3\/files\/(\w+)$/); if (m) return r.fulfill({ status: 200, contentType: 'application/json', body: DRIVE[m[1]] });
    if (u.pathname === '/upload/drive/v3/files') { const parts = q.postData().split(/--ssb\w+/); const id = 'W' + (++n); DRIVE[id] = parts[2].split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, ''); return r.fulfill({ json: { id } }); }
    m = u.pathname.match(/^\/upload\/drive\/v3\/files\/(\w+)$/); if (m) { DRIVE[m[1]] = q.postData(); return r.fulfill({ json: { id: m[1] } }); }
    r.fulfill({ status: 404, json: {} }); });
}
(async () => { const b = await chromium.launch();
  for (const [label, dev] of [['iPhone (Safari web app)', devices['iPhone 15']], ['Android tablet (browser)', devices['Galaxy Tab S9']]]) { console.log('\n== ' + label);
    const ctx = await b.newContext({ ...dev }); await stub(ctx); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8769/'); await p.waitForFunction(() => window.__T && window.__T.S); await p.waitForTimeout(700); if (await p.isVisible('#tour-card')) await p.click('#tour-skip');
    const nA = await p.evaluate(() => __T.S.assessments.length);
    await p.click('nav [data-v=settings]'); ok(await p.isVisible('#acct-in'), 'Settings shows Sign in with Google');
    p.on('framenavigated', f => { if (f === p.mainFrame()) console.log('   nav', f.url().slice(0, 90)); }); p.on('console', m => console.log('   con', m.text().slice(0, 150))); await p.click('#acct-in'); await p.waitForURL(/localhost:8769\/(#settings)?$/, { timeout: 15000 }); await p.waitForFunction(() => window.__T && window.__T.S);
    await p.waitForFunction(() => { const s = window.__T && window.__T.settings && __T.settings().account; return s && s.synced; }, null, { timeout: 15000 });
    ok((await p.evaluate(() => __T.settings().account.email)) === 'teacher@example.org', 'back in the app and signed in');
    const lib = JSON.parse(DRIVE[Object.keys(DRIVE)[0]]); ok(lib.assessments.length >= nA, `assessments saved to Google (${lib.assessments.length})`);
    ok(!JSON.stringify(lib).includes('"results"'), 'no scores uploaded');
    ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs.slice(0, 2))); await ctx.close(); }
  ok(JSON.parse(DRIVE[Object.keys(DRIVE)[0]]).assessments.length === 2, 'the second device merged its assessment with the first one\'s');
  await b.close(); srv.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); })().catch(e => { console.error(e); process.exit(1); });
