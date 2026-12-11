// Teacher simulations on phones and tablets: a class set with live camera auto-scan, phone photos uploaded
// afterwards, two periods, makeups days later, messy sheets, and emailing the CSV files.
// Android setups run in Chromium device emulation; iPhone/iPad use Chromium with iOS screen sizes, touch and user agent
// (WebKit could not be downloaded here). Run: node test/teacher_sim.js [setupKey]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const WWW = path.join(__dirname, '..', 'www'), OUT = path.join(__dirname, 'sim'); fs.mkdirSync(OUT, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(WWW, p); if (!f.startsWith(WWW) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8766);
let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = n => Math.floor(rnd() * n), jit = (a, b) => a + (b - a) * rnd();
const SETUPS = [
  { key: 'android-phone', label: 'Android phone held over the desk', dev: 'Pixel 7', W: 1080, H: 1920, place: () => ({ cx: jit(500, 580), cy: jit(900, 1020), ppm: jit(3.6, 4.3), rot: jit(-9, 9), tilt: jit(.03, .1) }), light: .25, hand: true },
  { key: 'tablet-stand', label: 'Android tablet on a stand', dev: 'Galaxy Tab S9', W: 1920, H: 1080, place: () => ({ cx: jit(900, 1020), cy: 540, ppm: jit(3.3, 3.6), rot: jit(-4, 4), tilt: jit(.08, .14) }), light: .1 },
  { key: 'iphone-safari', label: 'iPhone, Safari web app', dev: 'iPhone 15', W: 1080, H: 1920, place: () => ({ cx: jit(500, 580), cy: jit(900, 1020), ppm: jit(3.5, 4.2), rot: jit(-10, 10), tilt: jit(.03, .1) }), light: .3, hand: true },
  { key: 'ipad-stand', label: 'iPad on a stand', dev: 'iPad Pro 11', W: 1920, H: 1080, place: () => ({ cx: jit(900, 1020), cy: 540, ppm: jit(3.3, 3.6), rot: jit(-4, 4), tilt: jit(.08, .14) }), light: .1 },
  { key: 'phone-doccam', label: 'Phone as the document camera (on a stand)', dev: 'Pixel 7', W: 1080, H: 1920, place: () => ({ cx: 540, cy: jit(940, 980), ppm: jit(4.6, 4.85), rot: jit(-2, 2), tilt: .02 }), light: 0 } ];
const only = process.argv[2];
const MESSY = ['clean', 'clean', 'clean', 'erasure', 'pen', 'light', 'clean', 'erasure'];
(async () => {
  let b = await chromium.launch(), p = await (await b.newContext()).newPage();
  await p.goto('http://localhost:8766/'); await p.waitForFunction(() => window.__T && window.__T.S);
  const a = await p.evaluate(() => JSON.parse(JSON.stringify(__T.S.assessments[0])));
  const png = await p.evaluate(async a => { const svg = __T.SS.sheetSVG(__T.SS.versionView(a, 'A')); const im = new Image(); im.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg.replace('width="215.9mm" height="279.4mm"', 'width="1700" height="2200"')))); await im.decode();
    const c = document.createElement('canvas'); c.width = 1700; c.height = 2200; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1700, 2200); x.drawImage(im, 0, 0, 1700, 2200); return c.toDataURL('image/png'); }, a);
  const BLANK = path.join(OUT, 'blank.png'); fs.writeFileSync(BLANK, Buffer.from(png.split(',')[1], 'base64'));
  // the class: 35 students, two periods
  const students = Array.from({ length: 35 }, (_, k) => { const skill = jit(.45, .97), messy = MESSY[k % MESSY.length];
    const resp = a.items.map(it => it.t === 'P' ? [pick(it.n)] : it.t === 'S' ? (rnd() < skill ? it.key.slice() : [pick(it.n)]) : rnd() < skill ? it.key.slice() : [(it.key[0] + 1 + pick(it.n - 1)) % it.n]);
    return { id: String(200101 + k * 37), period: k < 18 ? 'Period 1' : 'Period 3', resp, messy }; });
  const fillsFor = async st => p.evaluate(({ a, st }) => { const SS = __T.SS, Lo = SS.L(a), f = [], ink = st.messy === 'pen' ? [30, 40, 140, 255] : st.messy === 'light' ? [150, 150, 150, 255] : [55, 55, 55, 255], r0 = st.messy === 'light' ? .8 : .93;
    st.id.split('').forEach((d, c) => { const [x, y] = SS.idb(c, +d); f.push([x, y, 1.95 * r0, ...ink]); });
    st.resp.forEach((r, i) => r.forEach(k => { const [x, y] = SS.bub(Lo, i, k); f.push([x, y, Lo.r * r0, ...ink]); }));
    if (st.messy === 'erasure') [2, 6, 9].forEach(i => { const it = a.items[i]; if (it.t === 'P') return; const k = (st.resp[i][0] + 1) % it.n, [x, y] = SS.bub(Lo, i, k); f.push([x, y, Lo.r * .85, 175, 175, 175, 255]); });
    return f; }, { a, st });
  for (const st of students) { st.fills = await fillsFor(st); st.exp = await p.evaluate(({ a, r }) => __T.SS.score(a, r), { a, r: st.resp }); }
  await b.close();
  const report = [];
  for (const S of SETUPS) { if (only && S.key !== only) continue;
    const dir = path.join(OUT, S.key); fs.mkdirSync(dir, { recursive: true }); console.log(`\n== ${S.label} (${S.dev})`);
    const live = students.slice(0, 12), upl = students.slice(12, 33), makeup = students.slice(33);
    // video: each sheet slides in (2 blurred frames), is held 2.4 s, then removed (0.9 s of desk)
    const jobs = [], list = [], FPS = 10; let t = 0; const timeline = [];
    jobs.push({ W: S.W, H: S.H, out: path.join(dir, 'desk.png'), light: S.light }); const seq = [];
    const addSheet = (st, tag) => { const pl = S.place(); const f = n => path.join(dir, `${tag}_${st.id}_${n}.png`);
      jobs.push({ W: S.W, H: S.H, blank: BLANK, fills: st.fills, place: { ...pl, cx: pl.cx + (S.W > S.H ? 500 : 0), cy: pl.cy + (S.W > S.H ? 0 : 700) }, out: f(0), blur: 6, light: S.light, hand: S.hand });
      jobs.push({ W: S.W, H: S.H, blank: BLANK, fills: st.fills, place: { ...pl, cx: pl.cx + (S.W > S.H ? 120 : 0), cy: pl.cy + (S.W > S.H ? 0 : 160) }, out: f(1), blur: 3, light: S.light, hand: S.hand });
      jobs.push({ W: S.W, H: S.H, blank: BLANK, fills: st.fills, place: pl, out: f(2), light: S.light, blur: .6 });
      seq.push([f(0), .1], [f(1), .1], [f(2), 2.4], [path.join(dir, 'desk.png'), .9]); if (tag === 'L') timeline.push({ id: st.id, t0: t + .2 }); t += 3.5; };
    seq.push([path.join(dir, 'desk.png'), 1.5]); t += 1.5;
    live.forEach(st => addSheet(st, 'L')); addSheet(live[0], 'R');   // the last one is a sheet that was already scanned
    const ujobs = upl.map((st, k) => ({ W: 1512, H: 2016, blank: BLANK, fills: st.fills, place: { cx: jit(720, 790), cy: jit(980, 1040), ppm: jit(6, 6.9), rot: jit(-12, 12), tilt: jit(.02, .12) }, out: path.join(dir, `photo_${st.id}.jpg`), light: jit(0, .35), hand: k % 4 === 0, q: 80 }));
    const mjobs = []; const mseq = [[path.join(dir, 'desk.png'), 1.5]]; const mtime = [];
    let mt = 1.5; for (const st of [...makeup, students[5]]) { const pl = S.place(), f = path.join(dir, `M_${st.id}.png`); mjobs.push({ W: S.W, H: S.H, blank: BLANK, fills: st.fills, place: pl, out: f, light: S.light, blur: .6 }); mseq.push([f, 2.4], [path.join(dir, 'desk.png'), .9]); mtime.push({ id: st.id, t0: mt }); mt += 3.3; }
    fs.writeFileSync(path.join(dir, 'jobs.json'), JSON.stringify([...jobs, ...ujobs, ...mjobs])); execFileSync('python3', [path.join(__dirname, 'sim_make.py'), path.join(dir, 'jobs.json')]);
    const toY4M = (sq, name) => { const lst = sq.map(([f, d]) => `file '${f}'\nduration ${d}`).join('\n') + `\nfile '${sq[sq.length - 1][0]}'\n`; fs.writeFileSync(path.join(dir, name + '.txt'), lst);
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, name + '.txt'), '-vf', `fps=${FPS},format=yuv420p`, path.join(dir, name + '.y4m')]); return path.join(dir, name + '.y4m'); };
    const vid = toY4M(seq, 'class'), mvid = toY4M(mseq, 'makeup');
    const prof = path.join(dir, 'profile'); fs.rmSync(prof, { recursive: true, force: true });
    const open = async video => { const ctx = await chromium.launchPersistentContext(prof, { ...devices[S.dev], permissions: ['camera'], acceptDownloads: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + video, '--autoplay-policy=no-user-gesture-required'] });
      const pg = ctx.pages()[0] || await ctx.newPage(); pg.errs = []; pg.on('pageerror', e => pg.errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') pg.errs.push(m.text()); });
      await pg.goto('http://localhost:8766/'); await pg.waitForFunction(() => window.__T && window.__T.S); await pg.waitForTimeout(700); return { ctx, pg }; };
    const R = { setup: S.label, device: S.dev, friction: [], errs: [] };
    // ---------- day 1, period 1: live auto-scan ----------
    let { ctx, pg } = await open(vid);
    if (await pg.isVisible('#tour-card')) await pg.click('#tour-skip');
    await pg.evaluate(() => { for (const sh of document.styleSheets) { try { for (const r of sh.cssRules) if (r.media && /coarse/.test(r.media.mediaText)) { const st = document.createElement('style'); st.textContent = [...r.cssRules].map(x => x.cssText).join('\n'); document.head.appendChild(st); } } catch (e) {} } });   // emulation does not report a coarse pointer
    await pg.evaluate(({ a, rosters }) => { __T.S.assessments.push(a); __T.S.cur = a.id; __T.S.rosters = rosters; return window.api.save(__T.S); }, { a, rosters: ['Period 1', 'Period 3'].map((n, i) => ({ id: 'p' + i, name: n, ids: students.filter(s => s.period === n).map(s => s.id), updated: Date.now() })) });
    await pg.click('nav [data-v=scan]');
    const t0 = Date.now(); await pg.evaluate(() => { window.__caps = []; const n0 = __T.LOG.length; let t = performance.now(); document.querySelector('#video').addEventListener('playing', () => { t = performance.now(); }, { once: true }); setInterval(() => { while (__T.LOG.length > n0 + __caps.length) { const s = __T.LOG[__T.LOG.length - n0 - __caps.length - 1]; __caps.push({ ms: performance.now() - t, id: s.id, done: !!s.done, rej: !!s.rejected, same: !!s.dupSame, issues: (s.issues || []).map(i => i.kind + (i.is ? ':' + i.is : '')) }); } }, 50); window.__st = []; let last = ''; setInterval(() => { const x = document.querySelector('#status').textContent; if (x !== last) { last = x; __st.push([Math.round(performance.now() - t), x]); } }, 60); });
    await pg.click('#cam-toggle'); const startedAt = Date.now();
    await pg.waitForTimeout(2600); await pg.screenshot({ path: path.join(dir, 'scan-live.png') });
    await pg.waitForTimeout(Math.max(0, (t + 1.2) * 1000 - (Date.now() - startedAt)));
    await pg.click('#cam-toggle');
    const caps = await pg.evaluate(() => __caps), status = await pg.evaluate(() => __st); fs.writeFileSync(path.join(dir, 'live-trace.json'), JSON.stringify({ timeline, caps, status }));
    // ---------- period 3: photos taken with the camera app, uploaded together ----------
    const files = upl.map(st => path.join(dir, `photo_${st.id}.jpg`)); const u0 = Date.now();
    await pg.setInputFiles('#files', files); await pg.waitForFunction(n => /page.* read/.test(document.querySelector('#status').textContent), files.length, { timeout: 240000 });
    const upMs = Date.now() - u0; const upSummary = await pg.textContent('#status2');
    // review screen
    await pg.click('nav [data-v=review]'); await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(dir, 'review.png') });
    const qn = await pg.evaluate(() => __T.Q.length), qIssues = await pg.evaluate(() => __T.Q.map(sh => ({ id: sh.id, src: sh.src, issues: sh.issues.map(i => i.kind + (i.is ? ':' + i.is : '') + ' ' + (i.msg || '').slice(0, 80)) })));
    // results and email for each period
    await pg.click('nav [data-v=results]'); await pg.waitForTimeout(300);
    const emails = [];
    for (const per of ['p0', 'p1']) { await pg.selectOption('#r-roster', per); await pg.waitForTimeout(200); const dls = []; const h = d => dls.push(d.suggestedFilename()); pg.on('download', h);
      await pg.click('[data-x=email]'); await pg.waitForTimeout(2600); pg.off('download', h); emails.push({ per, files: dls, toast: await pg.textContent('#toast') }); }
    await pg.screenshot({ path: path.join(dir, 'results.png'), fullPage: true });
    // friction checks on each main screen
    for (const v of ['home', 'scan', 'review', 'results', 'settings']) { await pg.click(`nav [data-v=${v}]`); await pg.waitForTimeout(250);
      const fr = await pg.evaluate(v => { const out = []; if (v === 'home' && !matchMedia('(pointer:coarse)').matches) out.push('touch-size rules not active (pointer is not coarse)'); const over = document.documentElement.scrollWidth - innerWidth; if (over > 1) out.push(`${v}: page scrolls sideways by ${over}px`);
        const sec = document.querySelector('#v-' + v) || document.body; const small = [...sec.querySelectorAll('button, select, input:not([type=checkbox]):not([type=radio]):not([type=file]), a.btn')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && r.height < 40; });
        if (small.length) out.push(`${v}: ${small.length} control(s) under 40px tall (${[...new Set(small.slice(0, 4).map(e => (e.textContent || e.id || e.tagName).trim().slice(0, 18)))].join(', ')})`);
        const wide = [...sec.querySelectorAll('table')].filter(t => t.getBoundingClientRect().right > innerWidth + 1 && !t.closest('.scroll, [style*=overflow]')); if (wide.length) out.push(`${v}: ${wide.length} table(s) run off screen`);
        return out; }, v); R.friction.push(...fr); }
    R.errs.push(...pg.errs); await ctx.close();
    // ---------- a few days later: makeups (and one student who already turned theirs in) ----------
    ({ ctx, pg } = await open(mvid)); await pg.click('nav [data-v=scan]');
    await pg.evaluate(() => { window.__caps = []; const n0 = __T.LOG.length; setInterval(() => { while (__T.LOG.length > n0 + __caps.length) { const s = __T.LOG[__T.LOG.length - n0 - __caps.length - 1]; __caps.push({ id: s.id, done: !!s.done, rej: !!s.rejected, same: !!s.dupSame }); } }, 50); });
    await pg.click('#cam-toggle'); await pg.waitForTimeout((mt + 1.2) * 1000); await pg.click('#cam-toggle');
    const mcaps = await pg.evaluate(() => __caps); const results = await pg.evaluate(id => __T.S.results[id] || {}, a.id); const persisted = await pg.evaluate(() => __T.Q.length);
    R.errs.push(...pg.errs); await ctx.close();
    // ---------- grade the run ----------
    const byId = Object.fromEntries(students.map(s => [s.id, s]));
    const judge = list => { let right = 0, review = 0, wrong = 0, missed = 0; const notes = []; list.forEach(st => { const r = results[st.id];
        if (!r) { const inQ = [...caps].some(c => c.id === st.id && !c.done); if (inQ) review++; else missed++; return; }
        if (Math.abs(r.s - st.exp.s) < .01) right++; else { wrong++; notes.push(`${st.id} (${st.messy}) stored ${r.s}, expected ${st.exp.s}`); } }); return { right, review, wrong, missed, notes }; };
    const liveCaps = caps.filter(c => c.id || !c.done);
    const lat = timeline.map(tl => { const c = caps.find(c => c.id === tl.id && !c.rej); return c ? Math.round(c.ms / 100) / 10 - tl.t0 : null; }).filter(x => x !== null);
    R.live = { sheets: live.length, captures: caps.length, ...judge(live), repeatRejected: caps.some(c => c.id === live[0].id && c.rej), extraCaptures: caps.filter(c => c.rej && c.id !== live[0].id).length, secondsToCapture: lat.length ? +(lat.reduce((s, x) => s + x, 0) / lat.length).toFixed(1) : null, statuses: [...new Set(status.map(s => s[1]))] };
    R.upload = { photos: upl.length, seconds: +(upMs / 1000).toFixed(1), perPhoto: +(upMs / 1000 / upl.length).toFixed(2), summary: upSummary, ...judge(upl) };
    R.review = { waiting: qn, persistedAfterReopen: persisted, items: qIssues };
    R.makeup = { captures: mcaps, newScored: makeup.filter(s => results[s.id]).length, repeatRejected: mcaps.some(c => c.id === students[5].id && c.rej) };
    R.email = emails.map(e => ({ period: e.per === 'p0' ? 'Period 1' : 'Period 3', files: e.files.length, names: e.files, toast: e.toast }));
    R.byMessy = {}; [...live, ...upl].forEach(st => { const r = results[st.id], k = st.messy, o = R.byMessy[k] || (R.byMessy[k] = { n: 0, right: 0, wrong: 0, notScored: 0 }); o.n++; if (!r) o.notScored++; else if (Math.abs(r.s - st.exp.s) < .01) o.right++; else o.wrong++; });
    console.log(JSON.stringify(R, null, 1)); report.push(R);
  }
  fs.writeFileSync(path.join(OUT, 'report' + (only ? '-' + only : '') + '.json'), JSON.stringify(report, null, 1)); srv.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
