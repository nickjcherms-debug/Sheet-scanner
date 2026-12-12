/* Image reader v2: QR, corner markers, perspective, local grid alignment, bubble darkness, per-sheet calibrated decisions.
   Changes from v1 (measured on a hard benchmark of camera, phone and photocopied sheets):
   - corner markers are chosen as the set that best agrees with the QR code (no more guessing a missing corner)
   - the homography is fitted to every reliable point by least squares
   - each block of bubbles is nudged into place by matching the printed circles
   - ink is measured on the darkest colour channel, so blue, red and green pen count like pencil
   - paper brightness is measured right next to each bubble, so shadows and uneven light cancel out
   - thresholds are calibrated per sheet from its own empty and filled bubbles, so light pencil and dark pen both work */
(function () {
'use strict';
const { MK, MSZ, QR, ID, LAYOUTS, bub, idb, itemPos, PW, PH, TRK } = window.SS;

/* ---------- geometry ---------- */
// Homography (page mm -> image px) from 4+ point pairs, least squares with normalisation.
function fitH(src, dst, wts) {
  const n = src.length; if (n < 4) return null;
  const norm = pts => { const cx = pts.reduce((s, p) => s + p[0], 0) / n, cy = pts.reduce((s, p) => s + p[1], 0) / n; const d = pts.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / n || 1; const k = Math.SQRT2 / d; return { cx, cy, k, p: pts.map(p => [(p[0] - cx) * k, (p[1] - cy) * k]) }; };
  const S = norm(src), D = norm(dst); const M = Array.from({ length: 8 }, () => new Float64Array(8)), v = new Float64Array(8);
  for (let i = 0; i < n; i++) { const [x, y] = S.p[i], [u, w2] = D.p[i], wt = wts ? wts[i] : 1;
    const r1 = [x, y, 1, 0, 0, 0, -u * x, -u * y], r2 = [0, 0, 0, x, y, 1, -w2 * x, -w2 * y];
    for (let a = 0; a < 8; a++) { v[a] += wt * (r1[a] * u + r2[a] * w2); for (let b = 0; b < 8; b++) M[a][b] += wt * (r1[a] * r1[b] + r2[a] * r2[b]); } }
  for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; [v[c], v[p]] = [v[p], v[c]];
    if (Math.abs(M[c][c]) < 1e-12) return null; for (let r = 0; r < 8; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k < 8; k++) M[r][k] -= f * M[c][k]; v[r] -= f * v[c]; } }
  const h = Array.from(v, (val, i) => val / M[i][i]);
  // undo normalisation: H = Dinv * Hn * S
  const Hn = [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]];
  const Sm = [[S.k, 0, -S.k * S.cx], [0, S.k, -S.k * S.cy], [0, 0, 1]], Di = [[1 / D.k, 0, D.cx], [0, 1 / D.k, D.cy], [0, 0, 1]];
  const mul = (A, B) => A.map((r, i) => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const Hm = mul(Di, mul(Hn, Sm)); const z = Hm[2][2];
  return [Hm[0][0] / z, Hm[0][1] / z, Hm[0][2] / z, Hm[1][0] / z, Hm[1][1] / z, Hm[1][2] / z, Hm[2][0] / z, Hm[2][1] / z];
}
const ap = (h, x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function toGray(img) { const d = img.data, g = new Uint8ClampedArray(img.width * img.height); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; return g; }
// "Ink" image: darkest colour channel, so coloured pen reads as dark as pencil.
function toInk(img) { const d = img.data, g = new Uint8ClampedArray(img.width * img.height); for (let i = 0, j = 0; i < g.length; i++, j += 4) { const r = d[j], gg = d[j + 1], b = d[j + 2]; g[i] = r < gg ? (r < b ? r : b) : (gg < b ? gg : b); } return g; }
function components(g, w, h) {
  const W = w + 1, I = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
  const half = Math.max(6, Math.round(Math.max(w, h) / 28)), bin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - half), y1 = Math.min(h, y + half + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - half), x1 = Math.min(w, x + half + 1);
    const sum = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0], v = g[y * w + x]; if (v * (y1 - y0) * (x1 - x0) < sum * .7 && v < 170) bin[y * w + x] = 1; } }
  const out = [], st = new Int32Array(w * h);
  for (let p = 0; p < w * h; p++) { if (bin[p] !== 1) continue; let sp = 0; st[sp++] = p; bin[p] = 2; let area = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (sp) { const q = st[--sp], x = q % w, y = (q - x) / w; area++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && bin[q - 1] === 1) { bin[q - 1] = 2; st[sp++] = q - 1; } if (x < w - 1 && bin[q + 1] === 1) { bin[q + 1] = 2; st[sp++] = q + 1; }
      if (y > 0 && bin[q - w] === 1) { bin[q - w] = 2; st[sp++] = q - w; } if (y < h - 1 && bin[q + w] === 1) { bin[q + w] = 2; st[sp++] = q + w; } }
    if (area >= 12) out.push({ area, cx: sx / area, cy: sy / area, bw: x1 - x0 + 1, bh: y1 - y0 + 1 }); }
  return out;
}
const QRPAGE = [[QR.x, QR.y], [QR.x + QR.s, QR.y], [QR.x + QR.s, QR.y + QR.s], [QR.x, QR.y + QR.s]];
const qrCorners = l => [l.topLeftCorner, l.topRightCorner, l.bottomRightCorner, l.bottomLeftCorner].map(p => [p.x, p.y]);
const solid = (c, lo, hi) => { const r = c.bw / c.bh, fill = c.area / (c.bw * c.bh); return r > .55 && r < 1.8 && fill > .5 && c.bw >= lo && c.bw <= hi && c.bh >= lo && c.bh <= hi; };
const convex = q => { let sgn = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4]; const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (!z) return false; if (!sgn) sgn = Math.sign(z); else if (Math.sign(z) !== sgn) return false; } return true; };
// MK order is TL, TR, BL, BR; polygon order TL, TR, BR, BL
const poly = f => [f[0], f[1], f[3], f[2]];

// Choose the four corner squares that best agree with the QR code (or, without one, with the page shape).
function findMarkers(comps, qr, w, h) {
  if (qr) {
    const qc = qrCorners(qr.location), H0 = fitH(QRPAGE, qc); if (!H0) return null;
    const s = (dist(qc[0], qc[1]) + dist(qc[1], qc[2]) + dist(qc[2], qc[3]) + dist(qc[3], qc[0])) / 4 / QR.s, m = MSZ * s;
    const cand = comps.filter(c => solid(c, .62 * m, 2.6 * m) && c.area > .5 * m * m && c.area < 4.5 * m * m);   // filled bubbles are under .45 m²
    const lists = MK.map(p => { const pr = ap(H0, p[0], p[1]); const near = cand.map(c => ({ c, d: dist(pr, [c.cx, c.cy]) })).filter(x => x.d < 230 * s);
      // nearest few, plus the biggest solid squares (perspective can push a corner far from the QR-based guess)
      const pick = new Set([...near.slice().sort((a, b) => a.d - b.d).slice(0, 5), ...near.slice().sort((a, b) => b.c.area - a.c.area).slice(0, 3)]);
      return [...pick].map(x => [x.c.cx, x.c.cy]).concat([null]); });
    let best = null;
    for (const a of lists[0]) for (const b of lists[1]) for (const c of lists[2]) for (const d of lists[3]) {
      const f = [a, b, c, d], have = f.filter(Boolean).length; if (have < 3) continue;
      const src = [], dst = []; f.forEach((p, i) => { if (p) { src.push(MK[i]); dst.push(p); } });
      const Hc = fitH(src.concat(QRPAGE), dst.concat(qc), src.map(() => 1).concat([.35, .35, .35, .35])); if (!Hc) continue;
      let err = 0; src.forEach((p, i) => { err += dist(ap(Hc, p[0], p[1]), dst[i]) ** 2; }); qc.forEach((p, i) => { err += .35 * dist(ap(Hc, QRPAGE[i][0], QRPAGE[i][1]), p) ** 2; });
      err = Math.sqrt(err / (src.length + 1.4)) / s + (have === 3 ? 5 : 0);   // rough mm of disagreement; a missing corner costs 5
      const full = MK.map(p => ap(Hc, p[0], p[1])); if (!convex(poly(full))) continue;
      if (!best || err < best.err) best = { err, f, H: Hc };
    }
    if (!best || best.err > 9) return null;
    const pts = MK.map((p, i) => best.f[i] || ap(best.H, p[0], p[1]));
    return { pts, have: best.f.filter(Boolean).length, err: best.err, H: best.f.every(Boolean) ? fitH(MK.concat(QRPAGE), best.f.concat(qc), [1, 1, 1, 1, .35, .35, .35, .35]) : best.H };
  }
  // No QR: pick four solid squares of similar size forming a page-shaped quadrilateral.
  const mn = Math.min(w, h), cand = comps.filter(c => solid(c, mn / 140, mn / 10) && c.area / (c.bw * c.bh) > .7).sort((a, b) => b.area - a.area).slice(0, 14);
  const target = (MK[1][0] - MK[0][0]) / (MK[2][1] - MK[0][1]); let best = null;
  for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) for (let k = j + 1; k < cand.length; k++) for (let l = k + 1; l < cand.length; l++) {
    const g = [cand[i], cand[j], cand[k], cand[l]], ar = g.map(c => c.area); if (Math.max(...ar) / Math.min(...ar) > 2.5) continue;
    const cx = g.reduce((s, c) => s + c.cx, 0) / 4, cy = g.reduce((s, c) => s + c.cy, 0) / 4;
    const o = g.slice().sort((p, q) => Math.atan2(p.cy - cy, p.cx - cx) - Math.atan2(q.cy - cy, q.cx - cx)).map(c => [c.cx, c.cy]);
    if (!convex(o)) continue; const s1 = (dist(o[0], o[1]) + dist(o[2], o[3])) / 2, s2 = (dist(o[1], o[2]) + dist(o[3], o[0])) / 2, ratio = Math.min(s1, s2) / Math.max(s1, s2);
    const size = s1 * s2; if (Math.abs(ratio - target) > .12) continue;
    if (!best || size > best.size) best = { size, o, s1, s2 }; }
  if (!best) return null;
  // orientation unknown: start at the corner nearest the image's top-left, page portrait
  let o = best.o; let start = 0, bd = 1e18; o.forEach((p, i) => { const d = p[0] + p[1]; if (d < bd) { bd = d; start = i; } }); o = o.slice(start).concat(o.slice(0, start));
  if (dist(o[0], o[1]) > dist(o[1], o[2])) o = [o[0], o[3], o[2], o[1]];     // make the first edge the short (top) one
  return { pts: [o[0], o[1], o[3], o[2]], have: 4, err: 0, H: null, noqr: true };
}
function cropCanvas(img, H, x0, y0, x1, y1, ppm, off) {
  const cw = Math.round((x1 - x0) * ppm), ch = Math.round((y1 - y0) * ppm), c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const ctx = c.getContext('2d'), out = ctx.createImageData(cw, ch), d = img.data, W = img.width, Hh = img.height, ox = off ? off[0] : 0, oy = off ? off[1] : 0;
  for (let v = 0; v < ch; v++) for (let u = 0; u < cw; u++) { const [sx, sy] = ap(H, x0 + u / ppm + ox, y0 + v / ppm + oy); const xi = Math.round(sx), yi = Math.round(sy), o = (v * cw + u) * 4;
    if (xi < 0 || yi < 0 || xi >= W || yi >= Hh) { out.data[o] = out.data[o + 1] = out.data[o + 2] = 255; } else { const i = (yi * W + xi) * 4; out.data[o] = d[i]; out.data[o + 1] = d[i + 1]; out.data[o + 2] = d[i + 2]; } out.data[o + 3] = 255; }
  ctx.putImageData(out, 0, 0); return c;
}
function parseQR(t) { t = (t || '').trim(); let m = /^SG([23]):([A-Z0-9]{6}):([SDG])(?::([AB]))?$/.exec(t); if (m) return { id: m[2], layout: m[3], ver: m[4] || '', track: m[1] === '3' }; m = /^SG1:([A-Z0-9]{6})$/.exec(t); return m ? { id: m[1], layout: 'S', ver: '' } : null; }
// Try harder to find the QR code: full size, then smaller copies (jsQR works best when modules are a few pixels wide).
// Fast QR search for live video: the code sits near a corner of the page, so look in small windows around each
// corner of the page outline instead of the whole frame (a full-frame search can take a second on a busy desk).
function subImage(img, x0, y0, w, h) { const out = new ImageData(w, h), s = img.data, d = out.data, W = img.width; for (let y = 0; y < h; y++) d.set(s.subarray(((y0 + y) * W + x0) * 4, ((y0 + y) * W + x0 + w) * 4), y * w * 4); return out; }
function qrNearCorners(img, quad) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), side = Math.min(d(quad[0], quad[1]), d(quad[1], quad[2])), ppm = side / 215.9, r = Math.round(60 * ppm);
  for (let i = 0; i < 4; i++) { const c = quad[i], n1 = quad[(i + 1) % 4], n2 = quad[(i + 3) % 4];
    const pts = [c, [c[0] + (n1[0] - c[0]) * r / d(c, n1), c[1] + (n1[1] - c[1]) * r / d(c, n1)], [c[0] + (n2[0] - c[0]) * r / d(c, n2), c[1] + (n2[1] - c[1]) * r / d(c, n2)]];
    pts.push([pts[1][0] + pts[2][0] - c[0], pts[1][1] + pts[2][1] - c[1]]);
    const x0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[0])) - 10)), y0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[1])) - 10)), x1 = Math.min(img.width, Math.ceil(Math.max(...pts.map(p => p[0])) + 10)), y1 = Math.min(img.height, Math.ceil(Math.max(...pts.map(p => p[1])) + 10));
    if (x1 - x0 < 40 || y1 - y0 < 40) continue;
    const q = jsQR(subImage(img, x0, y0, x1 - x0, y1 - y0).data, x1 - x0, y1 - y0, { inversionAttempts: 'dontInvert' });
    if (q && parseQR(q.data)) { const L = q.location; for (const k of Object.keys(L)) L[k] = { x: L[k].x + x0, y: L[k].y + y0 }; return q; } }
  return null;
}
// Quick QR search on a reduced copy (for a sheet that fills the view, where no page outline is visible).
function qrSmall(img, maxSide = 960) { const big = Math.max(img.width, img.height); if (big <= maxSide) { const q = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' }); return q && parseQR(q.data) ? q : null; }
  const s = maxSide / big, c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); const src = document.createElement('canvas'); src.width = img.width; src.height = img.height; src.getContext('2d').putImageData(img, 0, 0);
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, c.width, c.height); const sm = x.getImageData(0, 0, c.width, c.height);
  const q = jsQR(sm.data, sm.width, sm.height, { inversionAttempts: 'dontInvert' }); if (!q || !parseQR(q.data)) return null; const L = q.location; for (const k of Object.keys(L)) L[k] = { x: L[k].x / s, y: L[k].y / s }; return q; }
function shrink(img, maxSide) { const big = Math.max(img.width, img.height); if (big <= maxSide) return { im: img, s: 1 };
  const s = maxSide / big, src = document.createElement('canvas'); src.width = img.width; src.height = img.height; src.getContext('2d').putImageData(img, 0, 0);
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, c.width, c.height); return { im: x.getImageData(0, 0, c.width, c.height), s }; }
// Live camera: find the four corner squares on a reduced frame (fast enough to run every tick). With a QR result the
// corners are matched to it (orientation known, one hidden corner allowed); without one, any page-shaped set of four.
// Returns { pts (image px, MK order TL TR BL BR), have, noqr } or null.
function cornersLive(img, q) {
  const { im, s } = shrink(img, 800), comps = components(toGray(im), im.width, im.height);
  const qs = q && { location: Object.fromEntries(Object.entries(q.location).map(([k, p]) => [k, { x: p.x * s, y: p.y * s }])) };
  const mk = findMarkers(comps, qs, im.width, im.height); if (!mk) return null;
  return { pts: mk.pts.map(p => [p[0] / s, p[1] / s]), have: mk.have, noqr: !!mk.noqr };
}
// Read the QR code through the corner squares: straighten just the QR area (trying all four orientations, since
// corners found without a QR code don't know which way is up) and map jsQR's corners back to image pixels.
function qrFromCorners(img, pts) {
  const ppm = 6, x0 = QR.x - 5, y0 = QR.y - 5, x1 = QR.x + QR.s + 5, y1 = QR.y + QR.s + 5;
  for (const o of [[0, 1, 2, 3], [1, 3, 0, 2], [3, 2, 1, 0], [2, 0, 3, 1]]) { const H = fitH(MK, o.map(i => pts[i])); if (!H) continue;
    const c = cropCanvas(img, H, x0, y0, x1, y1, ppm), d = c.getContext('2d').getImageData(0, 0, c.width, c.height), r = jsQR(d.data, c.width, c.height, { inversionAttempts: 'dontInvert' });
    if (r && parseQR(r.data)) { for (const k of Object.keys(r.location)) { const p = r.location[k], [u, v] = ap(H, x0 + p.x / ppm, y0 + p.y / ppm); r.location[k] = { x: u, y: v }; } return r; } }
  // straightening blurs a small QR code further; try the raw pixels in a window around each possible QR position
  for (const o of [[0, 1, 2, 3], [1, 3, 0, 2], [3, 2, 1, 0], [2, 0, 3, 1]]) { const H = fitH(MK, o.map(i => pts[i])); if (!H) continue;
    const b = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(p => ap(H, p[0], p[1])), X0 = Math.max(0, Math.floor(Math.min(...b.map(p => p[0])))), Y0 = Math.max(0, Math.floor(Math.min(...b.map(p => p[1]))));
    const X1 = Math.min(img.width, Math.ceil(Math.max(...b.map(p => p[0])))), Y1 = Math.min(img.height, Math.ceil(Math.max(...b.map(p => p[1])))); if (X1 - X0 < 30 || Y1 - Y0 < 30) continue;
    const r = jsQR(subImage(img, X0, Y0, X1 - X0, Y1 - Y0).data, X1 - X0, Y1 - Y0, { inversionAttempts: 'dontInvert' });
    if (r && parseQR(r.data)) { for (const k of Object.keys(r.location)) r.location[k] = { x: r.location[k].x + X0, y: r.location[k].y + Y0 }; return r; } }
  return null;
}
function findQR(img) {
  const tryIt = (im, inv) => { const q = jsQR(im.data, im.width, im.height, { inversionAttempts: inv }); return q && parseQR(q.data) ? q : null; };
  let q = tryIt(img, 'attemptBoth'); if (q) return q;
  for (const target of [1600, 1100]) { const big = Math.max(img.width, img.height); if (big <= target * 1.15) continue; const s = target / big;
    const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); const src = document.createElement('canvas'); src.width = img.width; src.height = img.height; src.getContext('2d').putImageData(img, 0, 0);
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, c.width, c.height); const sm = x.getImageData(0, 0, c.width, c.height);
    q = tryIt(sm, 'dontInvert'); if (q) { const sc = 1 / s, L = q.location; for (const k of Object.keys(L)) L[k] = { x: L[k].x * sc, y: L[k].y * sc }; return q; } }
  return null;
}

/* ---------- corner refinement ----------
   Each corner square has a white margin around it on the page. Search near where the current fit puts it for the spot
   where a dark 6 mm square sits inside a white ring; this finds squares that touch a dark table edge in the photo. */
function refineCorners(g, w, h, H, qr) {
  const inner = [], ringP = []; for (let y = -2.6; y <= 2.61; y += .65) for (let x = -2.6; x <= 2.61; x += .65) inner.push([x, y]);
  for (let i = 0; i < 24; i++) { const t = 2 * Math.PI * i / 24, r = 5.4 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))); ringP.push([r * Math.cos(t) * .9, r * Math.sin(t) * .9]); }
  let Hc = H;
  for (let pass = 0; pass < 2; pass++) {
    const px = sampler(g, w, h, Hc, [0, 0]), found = [];
    for (const [mx, my] of MK) { let best = null, bv = -1e9; const R = pass ? 2 : 7, st = pass ? .25 : .5;
      for (let dy = -R; dy <= R + 1e-9; dy += st) for (let dx = -R; dx <= R + 1e-9; dx += st) { let a = 0, b = 0; for (const [x, y] of inner) a += px(mx + dx + x, my + dy + y); for (const [x, y] of ringP) b += px(mx + dx + x, my + dy + y); const v = b / ringP.length - a / inner.length; if (v > bv) { bv = v; best = [dx, dy]; } }
      found.push(bv > 35 ? ap(Hc, mx + best[0], my + best[1]) : null); }
    const src = [], dst = [], wt = []; found.forEach((p, i) => { if (p) { src.push(MK[i]); dst.push(p); wt.push(1); } });
    if (qr) { const qc = qrCorners(qr.location); QRPAGE.forEach((p, i) => { src.push(p); dst.push(qc[i]); wt.push(.35); }); }
    if (src.length < 4 || found.filter(Boolean).length < 3) return pass ? Hc : null;
    const Hn = fitH(src, dst, wt); if (!Hn) return pass ? Hc : null; Hc = Hn;
  }
  return Hc;
}
/* ---------- locate the sheet ---------- */
function sampler(g, w, h, H, off) {
  return (x, y) => { const [u, v] = ap(H, x + off[0], y + off[1]); const x0 = Math.max(0, Math.min(w - 2, Math.floor(u))), y0 = Math.max(0, Math.min(h - 2, Math.floor(v))), fx = Math.min(1, Math.max(0, u - x0)), fy = Math.min(1, Math.max(0, v - y0)), i = y0 * w + x0;
    return g[i] * (1 - fx) * (1 - fy) + g[i + 1] * fx * (1 - fy) + g[i + w] * (1 - fx) * fy + g[i + w + 1] * fx * fy; };
}
function locate(img, qrHint) {
  const w = img.width, h = img.height, g = toGray(img);
  let qr = qrHint && parseQR(qrHint.data) ? qrHint : findQR(img); let code = qr ? parseQR(qr.data) : null;
  const comps = components(g, w, h);
  let mk = findMarkers(comps, qr, w, h);
  if (!mk && qr) mk = findMarkers(comps, null, w, h);   // QR found but corners disagree: fall back to the page shape
  if (!mk) return { ok: false, error: 'The four corner squares could not be found.' };
  let H = mk.H || fitH(MK, mk.pts); if (!H) return { ok: false, error: 'The sheet is too distorted to read.' };
  if (mk.noqr) { // find orientation by reading the QR in each of the four possible orientations
    const p = mk.pts, orders = [[0, 1, 2, 3], [1, 3, 0, 2], [3, 2, 1, 0], [2, 0, 3, 1]];
    for (const o of orders) { const Hc = fitH(MK, o.map(i => p[i])); if (!Hc) continue; const c = cropCanvas(img, Hc, QR.x - 6, QR.y - 6, QR.x + QR.s + 6, QR.y + QR.s + 6, 8), d = c.getContext('2d').getImageData(0, 0, c.width, c.height), q2 = jsQR(d.data, c.width, c.height);
      if (q2 && parseQR(q2.data)) { H = Hc; code = parseQR(q2.data); break; } }
  }
  if (!mk.noqr) H = refineCorners(g, w, h, H, qr) || H;
  const ink = toInk(img);
  const ppm = dist(ap(H, 0, 0), ap(H, 100, 0)) / 100;
  const pxG = sampler(g, w, h, H, [0, 0]);
  const wp = []; for (let x = 20; x < 196; x += 3) { wp.push(pxG(x, 108.5)); wp.push(pxG(x, 262.5)); } wp.sort((a, b) => a - b); const white = wp[Math.floor(wp.length * .8)];
  if (white < 45) return { ok: false, error: 'The image is too dark to read.' };
  return { ok: true, H, code, img, ink, g, w, h, white, ppm, markers: mk.have, fitErr: mk.err };
}

/* ---------- timing dots ----------
   Find each row's dot on both edges (within ±2.6 mm of where the corner fit puts it). Rows whose dots disagree with
   their neighbours are smoothed, so one smudge can't throw a row off. Returns Map(rowY -> {l:[dx,dy], r:[dx,dy]}). */
function trackDots(loc, rows) {
  const px = sampler(loc.g, loc.w, loc.h, loc.H, [0, 0]), inner = [], ringP = [];
  for (let y = -.7; y <= .71; y += .35) for (let x = -.7; x <= .71; x += .35) inner.push([x, y]);
  for (let i = 0; i < 16; i++) { const t = 2 * Math.PI * i / 16; ringP.push([2.1 * Math.cos(t), 2.1 * Math.sin(t)]); }
  const find = (x0, y0) => { let best = null, bv = -1e9;
    for (let dy = -2.6; dy <= 2.61; dy += .2) for (let dx = -2.6; dx <= 2.61; dx += .2) { let a = 0, b = 0; for (const [x, y] of inner) a += px(x0 + dx + x, y0 + dy + y); for (const [x, y] of ringP) b += px(x0 + dx + x, y0 + dy + y); const v = b / ringP.length - a / inner.length; if (v > bv) { bv = v; best = [dx, dy]; } }
    return bv > 30 ? best : null; };
  const raw = rows.map(y => ({ y, l: find(TRK.xL, y), r: find(TRK.xR, y) }));
  const good = raw.filter(r => r.l && r.r); if (good.length < Math.max(4, rows.length * .5)) return null;
  // smooth: replace a dot that jumps more than 0.8 mm from the median of its neighbours
  const fix = side => raw.forEach((r, i) => { const nb = raw.slice(Math.max(0, i - 3), i + 4).filter(q => q !== r && q[side]).map(q => q[side]); if (!nb.length) return;
    const med = [0, 1].map(k => { const v = nb.map(p => p[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; });
    if (!r[side] || Math.hypot(r[side][0] - med[0], r[side][1] - med[1]) > .8) r[side] = med; });
  fix('l'); fix('r');
  const out = new Map(); raw.forEach(r => { if (r.l && r.r) out.set(+r.y.toFixed(2), { l: r.l, r: r.r }); }); return out;
}
/* ---------- alignment and scoring ---------- */
const ring = (r, n) => Array.from({ length: n }, (_, i) => [r * Math.cos(2 * Math.PI * i / n), r * Math.sin(2 * Math.PI * i / n)]);
const disk = r => { const o = []; const st = Math.max(.18, r / 6); for (let y = -r; y <= r + 1e-9; y += st) for (let x = -r; x <= r + 1e-9; x += st) if (x * x + y * y <= r * r) o.push([x, y]); return o; };
// Nudge a block of bubbles (a column of questions, or the ID grid) so the printed circles line up: up to ±1.4 mm.
function alignBlock(loc, centers, r) {
  const outline = ring(r, 16), inner = ring(r * .55, 8), outer = ring(r + .55, 16); let best = [0, 0], bv = -1e9;
  const sub = centers.length > 40 ? centers.filter((_, i) => i % 2 === 0) : centers;
  const evalAt = (dx, dy) => { const px = sampler(loc.g, loc.w, loc.h, loc.H, [dx, dy]); let s = 0;
    for (const [cx, cy] of sub) { let o = 0, b = 0; for (const [ox, oy] of outline) o += px(cx + ox, cy + oy); for (const [ox, oy] of outer) b += px(cx + ox, cy + oy); s += b / outer.length - o / outline.length; } return s; };
  for (let dy = -1.4; dy <= 1.41; dy += .35) for (let dx = -1.4; dx <= 1.41; dx += .35) { const v = evalAt(dx, dy); if (v > bv) { bv = v; best = [dx, dy]; } }
  const b0 = best.slice(); for (let dy = -.3; dy <= .31; dy += .1) for (let dx = -.3; dx <= .31; dx += .1) { const v = evalAt(b0[0] + dx, b0[1] + dy); if (v > bv) { bv = v; best = [b0[0] + dx, b0[1] + dy]; } }
  return best;
}
// Darkness of one bubble relative to the paper just above and below it.
function bubbleScore(px, cx, cy, inner, gapUp, gapDn) {
  let t = 0; for (const [dx, dy] of inner) t += px(cx + dx, cy + dy); const ins = t / inner.length;
  const bg = [px(cx - 1.2, cy - gapUp), px(cx, cy - gapUp), px(cx + 1.2, cy - gapUp), px(cx - 1.2, cy + gapDn), px(cx, cy + gapDn), px(cx + 1.2, cy + gapDn)].sort((a, b) => b - a);
  const white = Math.max(25, (bg[0] + bg[1] + bg[2]) / 3);
  return Math.max(0, Math.min(1, 1 - ins / white));
}
// Glare: a hot spot from a lamp or the camera's LEDs clips paper and pencil alike to white, so a filled bubble reads
// as empty. A bubble is under glare when a quarter of its inside, or the paper beside it, is clipped while the sheet's
// normal paper isn't (if the whole sheet is that bright, glare can't be told apart and nothing is flagged).
function glareAt(px, cx, cy, inner, gapUp, gapDn, on) {
  if (!on) return false; let n = 0; for (const [dx, dy] of inner) if (px(cx + dx, cy + dy) >= 248) n++;
  const bg = [px(cx - 1.2, cy - gapUp), px(cx, cy - gapUp), px(cx + 1.2, cy - gapUp), px(cx - 1.2, cy + gapDn), px(cx, cy + gapDn), px(cx + 1.2, cy + gapDn)].sort((p, q) => q - p);
  return n >= inner.length * .25 || (bg[0] + bg[1] + bg[2]) / 3 >= 250;
}
function scoreBubbles(loc, a) {
  const Lo = LAYOUTS[SS.layoutKey(a)], inner = disk(Lo.r * .62), innerID = disk(ID.r * .62);
  // align each question column and the ID grid separately
  const cols = {}; a.items.forEach((it, i) => { const c = Math.floor(i / Lo.rows); (cols[c] = cols[c] || []).push(i); });
  const offs = {}; for (const [c, list] of Object.entries(cols)) { const centers = []; list.forEach(i => { for (let k = 0; k < Math.min(a.items[i].n, 4); k++) centers.push(bub(Lo, i, k)); }); offs[c] = alignBlock(loc, centers, Lo.r); }
  const idCenters = []; for (let c = 0; c < 6; c++) for (let d = 0; d < 10; d++) idCenters.push(idb(c, d)); const idOff = alignBlock(loc, idCenters, ID.r);
  loc.offs = offs; loc.idOff = idOff;
  // timing dots: pin every row by the dots at both ends, then blend between them across the row
  const trk = loc.code && loc.code.track && !window.__NOTRACK ? trackDots(loc, SS.trackRows(a)) : null; loc.trk = trk;
  const offAt = (x, y, fallback) => { const t = trk && trk.get(+y.toFixed(2)); if (!t) return fallback; const f = Math.max(0, Math.min(1, (x - TRK.xL) / (TRK.xR - TRK.xL))); return [t.l[0] + (t.r[0] - t.l[0]) * f, t.l[1] + (t.r[1] - t.l[1]) * f]; };
  loc.offAt = offAt;
  const pxBase = sampler(loc.ink, loc.w, loc.h, loc.H, [0, 0]), pxG = sampler(loc.g, loc.w, loc.h, loc.H, [0, 0]), gOn = loc.white <= 236, glare = { items: new Set(), ids: new Set() };
  const items = a.items.map((it, i) => { const c = Math.floor(i / Lo.rows); const r = [];
    for (let k = 0; k < it.n; k++) { const [x, y] = bub(Lo, i, k), o = offAt(x, y, offs[c]); r.push(bubbleScore((X, Y) => pxBase(X + o[0], Y + o[1]), x, y, inner, Lo.dy / 2, Lo.dy / 2));
      if (glareAt((X, Y) => pxG(X + o[0], Y + o[1]), x, y, inner, Lo.dy / 2, Lo.dy / 2, gOn)) glare.items.add(i); } return r; });
  const ids = []; for (let c = 0; c < 6; c++) { const r = []; for (let d = 0; d < 10; d++) { const [x, y] = idb(c, d), o = offAt(x, y, idOff), up = d === 0 ? 3.6 : ID.dy / 2, dn = d === 9 ? 3.6 : ID.dy / 2; r.push(bubbleScore((X, Y) => pxBase(X + o[0], Y + o[1]), x, y, innerID, up, dn));
    if (glareAt((X, Y) => pxG(X + o[0], Y + o[1]), x, y, innerID, up, dn, gOn)) glare.ids.add(c); } ids.push(r); }
  return { items, ids, Lo, glare };
}
function median(a) { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 0; }
// Otsu split of the sheet's bubble scores -> typical empty and typical filled darkness.
function calibrate(all) {
  const s = all.filter(v => isFinite(v)).sort((a, b) => a - b); const n = s.length; if (!n) return { base: 0, top: .5 };
  let bestT = .3, bv = -1; const pre = [0]; for (const v of s) pre.push(pre[pre.length - 1] + v);
  for (let i = 1; i < n; i++) { const w0 = i / n, w1 = 1 - w0, m0 = pre[i] / i, m1 = (pre[n] - pre[i]) / (n - i), v = w0 * w1 * (m0 - m1) ** 2; if (v > bv && s[i] - s[i - 1] >= 0) { bv = v; bestT = (s[i - 1] + s[i]) / 2; } }
  const lo = s.filter(v => v < bestT), hi = s.filter(v => v >= bestT); const base = median(lo.length ? lo : s);
  let top = hi.length >= 3 ? median(hi) : base + .45;
  if (top - base < .16) top = base + .45;   // no clear filled cluster (almost blank sheet): use a fixed scale
  return { base, top };
}
function thresholds(sens) { const s = Math.max(-3, Math.min(3, +sens || 0)); return { FILL: .5 - s * .05, FAINT: .27 - s * .03, GAP: .4 }; }
function single(z, T) {
  const o = z.map((d, i) => [d, i]).sort((a, b) => b[0] - a[0]), [t, ti] = o[0], s2 = o[1] ? o[1][0] : -1;
  if (t >= T.FILL) { if (s2 >= T.FILL && t - s2 < .55) return { v: [], is: 'multi', sug: o.filter(x => x[0] >= T.FILL).map(x => x[1]).sort((a, b) => a - b) };
    if (s2 >= T.FAINT + .1 && t - s2 < T.GAP) return { v: [], is: 'unclear', sug: [ti] }; return { v: [ti] }; }
  if (t >= T.FAINT) return { v: [], is: 'light', sug: [ti] }; return { v: [], is: 'blank', sug: [] };
}
function multi(z, T) {
  const ch = [], fa = []; z.forEach((d, i) => { if (d >= T.FILL) ch.push(i); else if (d >= T.FAINT + .05) fa.push(i); });
  if (fa.length) return { v: [], is: 'light', sug: [...ch, ...fa].sort((a, b) => a - b) }; if (!ch.length) return { v: [], is: 'blank', sug: [] }; return { v: ch };
}
function decide(sc, a, sens) {
  const T = thresholds(sens), all = []; sc.items.forEach((r, i) => { if (!(a.items[i].t === 'P' && a.saMode === 'screen')) all.push(...r); }); sc.ids.forEach(r => all.push(...r));
  const { base, top } = calibrate(all), z = v => (v - base) / (top - base);
  const gl = sc.glare || { items: new Set(), ids: new Set() };
  const digits = sc.ids.map((r, c) => { if (gl.ids.has(c)) return null; const res = single(r.map(z), T); return res.v.length ? res.v[0] : null; });
  const resp = [], issues = [];
  a.items.forEach((it, i) => { if (it.t === 'P' && a.saMode === 'screen') { resp[i] = null; return; } const zs = sc.items[i].map(z); const res = it.t === 'S' ? multi(zs, T) : single(zs, T);
    if (gl.items.has(i)) { resp[i] = null; issues.push({ i, is: 'glare', sug: res.v.length ? res.v : res.sug }); }
    else if (res.is) { resp[i] = null; issues.push({ i, is: res.is, sug: res.sug }); } else resp[i] = res.v; });
  return { digits, id: digits.every(d => d !== null) ? digits.join('') : null, resp, issues, base, top };
}
// Combine several camera frames of the same sheet: average each bubble's darkness.
function fuseScores(list) {
  if (list.length === 1) return list[0]; const avg = rows => rows[0].map((r, i) => r.map((_, k) => rows.reduce((s, x) => s + x[i][k], 0) / rows.length));
  const glare = { items: new Set(list.flatMap(x => x.glare ? [...x.glare.items] : [])), ids: new Set(list.flatMap(x => x.glare ? [...x.glare.ids] : [])) };   // glare in any frame
  return { items: avg(list.map(x => x.items)), ids: avg(list.map(x => x.ids)), Lo: list[0].Lo, glare };
}
// Sharpness of a frame (mean gradient over the QR area): low when the sheet is moving or out of focus.
function sharpness(img, q) {
  const qc = qrCorners(q.location), xs = qc.map(p => p[0]), ys = qc.map(p => p[1]); const x0 = Math.max(1, Math.floor(Math.min(...xs))), x1 = Math.min(img.width - 2, Math.ceil(Math.max(...xs))), y0 = Math.max(1, Math.floor(Math.min(...ys))), y1 = Math.min(img.height - 2, Math.ceil(Math.max(...ys)));
  const d = img.data, W = img.width; let s = 0, n = 0; const L = i => d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = y * W + x; s += Math.abs(L(i + 1) - L(i - 1)) + Math.abs(L(i + W) - L(i - W)); n++; }
  const side = dist(qc[0], qc[1]); return n ? (s / n) * Math.min(1, side / 120) : 0;   // normalised so small QR images aren't penalised twice
}
const offFor = (loc, a, i) => { const Lo = LAYOUTS[SS.layoutKey(a)], fb = (loc.offs && loc.offs[Math.floor(i / Lo.rows)]) || [0, 0]; if (!loc.offAt) return fb; const [x, y] = bub(Lo, i, 0); return loc.offAt(x + Lo.bdx, y, fb); };
function itemCrop(loc, a, i) { const Lo = LAYOUTS[SS.layoutKey(a)], p = itemPos(Lo, i), it = a.items[i]; return cropCanvas(loc.img, loc.H, p.x0 - 1, p.y - Lo.dy / 2, p.x0 + Lo.bx + (it.n - 1) * Lo.bdx + 5, p.y + Lo.dy / 2, Lo.key === 'D' ? 10 : 8, offFor(loc, a, i)).toDataURL('image/jpeg', .85); }
// Handwritten ID boxes above the bubbles: read each digit with a small neural network (digits.js).
// Same steps as norm8() in test/train_digits.py: ink box -> padded square -> 8x8 averages -> scale to 0..16.
function norm8(ink, w, h) {
  let x0 = w, x1 = -1, y0 = h, y1 = -1, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink[y * w + x] > .35) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (n < 4) return null; x1++; y1++;
  const cw = x1 - x0, ch = y1 - y0, S = Math.floor(Math.max(cw, ch) * 1.15) + 1, sq = new Float32Array(S * S), oy = (S - ch) >> 1, ox = (S - cw) >> 1;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) sq[(y + oy) * S + x + ox] = ink[(y + y0) * w + x + x0];
  const out = new Float32Array(64); let mx = 1e-6;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const a0 = Math.floor(i * S / 8), a1 = Math.max(Math.floor((i + 1) * S / 8), a0 + 1), b0 = Math.floor(j * S / 8), b1 = Math.max(Math.floor((j + 1) * S / 8), b0 + 1); let t = 0;
    for (let a = a0; a < a1; a++) for (let b = b0; b < b1; b++) t += sq[a * S + b]; out[i * 8 + j] = t / ((a1 - a0) * (b1 - b0)); if (out[i * 8 + j] > mx) mx = out[i * 8 + j]; }
  for (let k = 0; k < 64; k++) out[k] = Math.min(1, Math.max(0, out[k] / mx)) * 16; return out;
}
function classify(v) { const M = window.SS_DIGITS; if (!M || !v) return null; const h = M.b1.map((b, j) => { let t = b; const r = M.W1[j]; for (let i = 0; i < 64; i++) t += r[i] * v[i]; return t > 0 ? t : 0; });
  const z = M.b2.map((b, k) => { let t = b; const r = M.W2[k]; for (let j = 0; j < h.length; j++) t += r[j] * h[j]; return t; }); const m = Math.max(...z), e = z.map(x => Math.exp(x - m)), s = e.reduce((p, q) => p + q, 0);
  let best = 0; for (let k = 1; k < 10; k++) if (e[k] > e[best]) best = k; return { d: best, p: e[best] / s }; }
function readWritten(loc) {
  if (!window.SS_DIGITS || !loc || !loc.H) return null; const ppm = 9, off = loc.idOff || [0, 0], out = [];
  for (let c = 0; c < 6; c++) { const cx = ID.x + c * ID.dx, x0 = cx - 3.3, y0 = 42, cw = Math.round(6.6 * ppm), ch = Math.round(8.6 * ppm);
    const can = cropCanvas(loc.img, loc.H, x0, y0, x0 + 6.6, y0 + 8.6, ppm, off), px = can.getContext('2d').getImageData(0, 0, cw, ch).data, g = new Float32Array(cw * ch);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = Math.min(px[j], px[j + 1], px[j + 2]);
    const dark = v => v < 150;
    // find the printed box: the innermost long dark row/column near each side, then look only inside it
    const rowD = y => { let n = 0; for (let x = 0; x < cw; x++) n += dark(g[y * cw + x]); return n / cw; }, colD = x => { let n = 0; for (let y = 0; y < ch; y++) n += dark(g[y * cw + x]); return n / ch; };
    let top = -1, bot = ch, lef = -1, rig = cw;
    for (let y = 0; y < ch * .4; y++) if (rowD(y) > .55) top = y; for (let y = ch - 1; y > ch * .6; y--) if (rowD(y) > .55) bot = y;
    for (let x = 0; x < cw * .4; x++) if (colD(x) > .55) lef = x; for (let x = cw - 1; x > cw * .6; x--) if (colD(x) > .55) rig = x;
    if (top < 0 || bot >= ch || lef < 0 || rig >= cw) { out.push(null); continue; }   // box outline not found: don't guess
    const m = 3, X0 = lef + m, X1 = rig - m, Y0 = top + m, Y1 = bot - m, iw = X1 - X0, ih = Y1 - Y0; if (iw < 10 || ih < 10) { out.push(null); continue; }
    const inner = []; let lo = 255; for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const v = g[y * cw + x]; inner.push(v); if (v < lo) lo = v; }
    const vals = inner.slice().sort((p, q) => p - q), white = vals[Math.floor(vals.length * .7)];
    if (white - lo < 45) { out.push(null); continue; }   // empty box
    const ink = new Float32Array(iw * ih); for (let i = 0; i < ink.length; i++) ink[i] = Math.min(1, Math.max(0, (white - inner[i]) / (white - lo)));
    // remove leftover bits of the box outline (long straight runs along a row or column), then require real handwriting
    for (let y = 0; y < ih; y++) { let n = 0; for (let x = 0; x < iw; x++) n += ink[y * iw + x] > .5; if (n > iw * .6) for (let x = 0; x < iw; x++) ink[y * iw + x] = 0; }
    for (let x = 0; x < iw; x++) { let n = 0; for (let y = 0; y < ih; y++) n += ink[y * iw + x] > .5; if (n > ih * .6) for (let y = 0; y < ih; y++) ink[y * iw + x] = 0; }
    let inkN = 0; for (let i = 0; i < ink.length; i++) inkN += ink[i] > .5; if (inkN < ink.length * .03 || white - lo < 70) { out.push(null); continue; }
    const v = norm8(ink, iw, ih); out.push(classify(v)); }
  return out;
}
function idCrop(loc) { return cropCanvas(loc.img, loc.H, 17, 36, 66, 106, 5, loc.idOff).toDataURL('image/jpeg', .85); }
function pageCrop(loc) { return cropCanvas(loc.img, loc.H, 0, 0, PW, PH, 2).toDataURL('image/jpeg', .8); }
// Locate with a fallback: if the corner squares or QR code can't be found in the raw picture, find the page
// outline, straighten the page, and try again on the straightened image.
function locateSmart(img, qrHint, opt = {}) {
  let loc = opt.preferRect ? { ok: false } : locate(img, qrHint);
  if (loc.ok && loc.code) return loc;
  if (!(SS.cvReady && SS.cvReady())) return loc.ok || opt.preferRect === undefined ? loc : locate(img, qrHint);
  const pg = opt.quad ? { quad: opt.quad } : SS.findPage(img);
  if (pg) { const r = SS.rectify(img, pg.quad); if (r) { const l2 = locate(r); if (l2.ok && (l2.code || !loc.ok)) { const q = pg.quad, dd = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]); l2.rectified = true; l2.srcPpm = Math.min((dd(q[0], q[1]) + dd(q[2], q[3])) / 2, (dd(q[1], q[2]) + dd(q[3], q[0])) / 2) / 215.9; return l2; } } }
  if (opt.preferRect) loc = locate(img, qrHint);
  if (!loc.ok) loc.pageFound = !!pg;
  return loc;
}
window.SS = Object.assign(window.SS, { cornersLive, qrFromCorners, qrNearCorners, qrSmall, readWritten, norm8, classify, locateSmart, locate, scoreBubbles, decide, fuseScores, sharpness, findQR, itemCrop, idCrop, pageCrop, parseQR, qrCorners, thresholds, cropCanvas, offFor, _ap: ap, _comps: components });
})();
