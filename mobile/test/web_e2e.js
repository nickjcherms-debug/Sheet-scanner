// Tests the web/mobile build in phone and tablet emulation with a fake camera. Run: node test/web_e2e.js
const { chromium, devices } = require('playwright');
const POLL = require('../../desktop/test/poll');   // the app's CSP blocks Playwright's string-eval waitForFunction
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const WWW = path.join(__dirname, '..', 'www'), OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const FILL = path.join(__dirname, '..', '..', 'desktop', 'test', 'fill.py');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  PASS' : '  FAIL', m); };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(WWW, p); if (!f.startsWith(WWW) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8765);
(async () => {
  // 1. make a filled sheet image for the fake camera, using the app's own sheet drawing
  let b = await chromium.launch(); let ctx = await b.newContext(); let p = POLL(await ctx.newPage());
  await p.goto('http://localhost:8765/'); await p.waitForFunction(() => window.__T && window.__T.S);
  const a = await p.evaluate(() => JSON.parse(JSON.stringify(__T.S.assessments[0])));
  const png = await p.evaluate(async a => { const svg = __T.SS.sheetSVG(__T.SS.versionView(a, 'A')); const im = new Image(); im.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg.replace('width="215.9mm" height="279.4mm"', 'width="1275" height="1650"')))); await im.decode();
    const c = document.createElement('canvas'); c.width = 1275; c.height = 1650; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1275, 1650); x.drawImage(im, 0, 0, 1275, 1650); return c.toDataURL('image/png'); }, a);
  fs.writeFileSync(path.join(OUT, 'blank.png'), Buffer.from(png.split(',')[1], 'base64'));
  const resp = a.items.map(it => it.t === 'P' ? [2] : it.key.slice()); resp[3] = [(a.items[3].key[0] + 1) % 4];
  const fills = await p.evaluate(({ a, resp }) => { const SS = __T.SS, Lo = SS.L(a), f = []; '424242'.split('').forEach((d, c) => { const [x, y] = SS.idb(c, +d); f.push([x, y, 60, 1.95]); }); resp.forEach((r, i) => r.forEach(k => { const [x, y] = SS.bub(Lo, i, k); f.push([x, y, 60, Lo.r * .93]); })); return f; }, { a, resp });
  const exp = await p.evaluate(({ a, resp }) => __T.SS.score(a, resp), { a, resp });
  fs.writeFileSync(path.join(OUT, 'spec.json'), JSON.stringify({ fills, camera: true }));
  execFileSync('python3', [FILL, path.join(OUT, 'blank.png'), path.join(OUT, 'cam.png'), path.join(OUT, 'spec.json')]);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', path.join(OUT, 'cam.png'), '-t', '5', '-pix_fmt', 'yuv420p', path.join(OUT, 'cam.y4m')]);
  await b.close();

  for (const [label, dev] of [['phone (Pixel 7)', devices['Pixel 7']], ['tablet (Galaxy Tab S4)', devices['Galaxy Tab S4']], ['iPad', devices['iPad Pro 11']]]) {
    console.log(`\n== ${label}`);
    b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + path.join(OUT, 'cam.y4m')] });
    ctx = await b.newContext({ ...dev, permissions: ['camera'], acceptDownloads: true }); p = POLL(await ctx.newPage()); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/'); await p.waitForFunction(() => window.__T && window.__T.S); await p.waitForTimeout(900);
    ok(await p.isVisible('#tour-card'), 'first-run tour appears'); await p.click('#tour-skip');
    await p.evaluate(a => { __T.S.assessments.push(a); __T.S.cur = a.id; return window.api.save(__T.S); }, a);   // same assessment the test sheet was printed from
    const nav = await p.$eval('header nav', n => getComputedStyle(n).position); ok(dev.viewport.width > 820 ? nav !== 'fixed' : nav === 'fixed', `tab bar ${nav === 'fixed' ? 'at the bottom' : 'in the header'} at ${dev.viewport.width}px`);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(over <= 1, 'no sideways scrolling on Home');
    await p.screenshot({ path: path.join(OUT, label.split(' ')[0] + '-home.png') });
    // camera scan
    await p.click('nav [data-v=scan]'); await p.click('#cam-toggle'); await p.waitForTimeout(6500);
    const log = await p.evaluate(() => __T.LOG.map(s => ({ id: s.id, done: !!s.done, s: s.score && s.score.s, iss: (s.issues || []).map(i => i.kind + ' ' + (i.msg || '').slice(0, 90)) })));
    ok(log.length === 1 && log[0].id === '424242' && log[0].done && log[0].s === exp.s, `camera scan scored ID 424242: ${JSON.stringify(log)} (expected ${exp.s})`);
    await p.screenshot({ path: path.join(OUT, label.split(' ')[0] + '-scan.png') });
    await p.click('#cam-toggle');
    // results + export
    await p.click('nav [data-v=results]'); ok(await p.isVisible('text=Question analysis'), 'results show');
    await p.evaluate(() => __T.show('settings')); ok(!(await p.textContent('#v-settings')).includes('Check for a new version'), 'web version has no update check (it updates from the site)'); await p.evaluate(() => __T.show('results'));
    for (const c of await p.$$('[data-csv]')) if (await c.getAttribute('data-csv') !== 'aeries') await c.evaluate(e => { if (e.checked) e.click(); });   // DOM click: on a 412px screen the sticky header sits over the checkbox const dl = p.waitForEvent('download'); await p.click('[data-x=savecsv]'); const d = await dl; const csv = fs.readFileSync(await d.path(), 'utf8'); ok(/^\ufeff?Stu Id,Score/.test(csv) && /424242,/.test(csv), 'Aeries CSV downloads with the score');
    // persistence + backup file round trip
    await p.reload(); await p.waitForFunction(() => window.__T && window.__T.S); await p.waitForTimeout(500);
    ok(await p.evaluate(() => Object.values(__T.S.results).some(R => R['424242'])), 'score still there after closing and reopening');
    await p.click('nav [data-v=settings]'); const dl2 = p.waitForEvent('download'); await p.click('#s-bkexp'); const bk = await (await dl2).path(); ok(JSON.parse(fs.readFileSync(bk, 'utf8')).assessments.length >= 1, 'backup file downloads');
    ok(!(await p.isVisible('#s-syncch')) && !(await p.isVisible('#s-data')), 'desktop-only settings are hidden');
    ok(errs.length === 0, 'no script errors ' + errs.join(' | '));
    await b.close();
  }
  srv.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(2); });
