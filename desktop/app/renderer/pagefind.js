/* Page-edge detection (like a document-scanner app): find the sheet's outline in a camera frame or photo,
   then straighten it into an upright, evenly scaled page image before the bubble reader runs.
   Uses OpenCV.js (bundled, works offline), loaded the first time it's needed. */
(function () {
'use strict';
let cvp = null;
function loadCV() {
  if (cvp) return cvp;
  cvp = new Promise((res, rej) => {
    // OpenCV's module object is "thenable" and resolves to itself, so never await it directly.
    const fin = () => { const m = window.cv; try { if (m && m.then) delete m.then; } catch (e) {} clearInterval(poll); res(m); };
    let poll = null;
    const s = document.createElement('script'); s.src = 'lib/opencv.js'; s.async = true;
    s.onload = () => { const c = window.cv; if (!c) return rej(new Error('OpenCV failed to start')); if (c.Mat) return fin(); c.onRuntimeInitialized = fin;
      let n = 0; poll = setInterval(() => { if (window.cv && window.cv.Mat) fin(); else if (++n > 300) { clearInterval(poll); rej(new Error('OpenCV timed out')); } }, 100); };
    s.onerror = () => rej(new Error('OpenCV could not load')); document.head.appendChild(s);
  });
  return cvp;
}
const cvReady = () => window.cv && window.cv.Mat ? window.cv : null;

// Order four points as top-left, top-right, bottom-right, bottom-left (in image space).
function order(pts) {
  const c = pts.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]);
  const sorted = pts.slice().sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]));
  let k = 0, best = 1e18; sorted.forEach((p, i) => { const v = p[0] + p[1]; if (v < best) { best = v; k = i; } });
  return sorted.slice(k).concat(sorted.slice(0, k));   // clockwise from top-left
}
const area = q => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Find the page in an ImageData. Returns {quad (full-res px, TL TR BR BL), frac (share of frame), edge (touches border)} or null.
function findPage(img, maxSide = 640) {
  const cv = cvReady(); if (!cv) return null;
  const s = Math.min(1, maxSide / Math.max(img.width, img.height)), w = Math.round(img.width * s), h = Math.round(img.height * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true });
  const src = document.createElement('canvas'); src.width = img.width; src.height = img.height; src.getContext('2d').putImageData(img, 0, 0); x.drawImage(src, 0, 0, w, h);
  const mats = []; const M = m => { mats.push(m); return m; };
  try {
    const rgba = M(cv.matFromImageData(x.getImageData(0, 0, w, h))), gray = M(new cv.Mat()); cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    const blur = M(new cv.Mat()); cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
    const cands = [];
    const collect = bin => { const cs = M(new cv.MatVector()), hier = M(new cv.Mat()); cv.findContours(bin, cs, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      for (let i = 0; i < cs.size(); i++) { const ct = cs.get(i); const a = cv.contourArea(ct); if (a < w * h * .08) { ct.delete(); continue; }
        const hull = new cv.Mat(); cv.convexHull(ct, hull); const peri = cv.arcLength(hull, true); let quad = null;
        for (const eps of [.02, .03, .045, .06]) { const ap = new cv.Mat(); cv.approxPolyDP(hull, ap, eps * peri, true); if (ap.rows === 4) { quad = []; for (let j = 0; j < 4; j++) quad.push([ap.data32S[j * 2], ap.data32S[j * 2 + 1]]); } ap.delete(); if (quad) break; }
        if (quad) cands.push({ quad: order(quad), a: area(quad) }); hull.delete(); ct.delete(); } };
    // 1) edges: works on any background
    const edges = M(new cv.Mat()); const med = (() => { const d = blur.data; let t = 0; for (let i = 0; i < d.length; i += 7) t += d[i]; return t / Math.ceil(d.length / 7); })();
    cv.Canny(blur, edges, Math.max(20, .5 * med), Math.min(255, 1.2 * med)); const k = M(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5))); cv.dilate(edges, edges, k, new cv.Point(-1, -1), 2); collect(edges);
    // 2) brightness: paper is the large bright region on a darker desk
    const th = M(new cv.Mat()); cv.threshold(blur, th, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU); cv.morphologyEx(th, th, cv.MORPH_CLOSE, k, new cv.Point(-1, -1), 2); collect(th);
    if (!cands.length) return null;
    // the sheet: biggest four-sided outline whose sides look like a letter page (allowing perspective)
    const good = cands.filter(cd => { const q = cd.quad, s1 = (dist(q[0], q[1]) + dist(q[2], q[3])) / 2, s2 = (dist(q[1], q[2]) + dist(q[3], q[0])) / 2, r = Math.min(s1, s2) / Math.max(s1, s2); return r > .5 && r < .98 && cd.a < w * h * .985; })
      .sort((p, q) => q.a - p.a);
    const best = good[0]; if (!best) return null;
    const m = 3, edge = best.quad.some(p => p[0] <= m || p[1] <= m || p[0] >= w - 1 - m || p[1] >= h - 1 - m);
    return { quad: best.quad.map(p => [p[0] / s, p[1] / s]), frac: best.a / (w * h), edge };
  } catch (e) { return null; } finally { mats.forEach(m => { try { m.delete(); } catch (e) {} }); }
}
// Straighten the page into an upright letter-shaped image (about 8 px per mm).
function rectify(img, quad) {
  const cv = cvReady(); if (!cv || !quad) return null;
  const portrait = (dist(quad[0], quad[1]) + dist(quad[2], quad[3])) < (dist(quad[1], quad[2]) + dist(quad[3], quad[0]));
  const W = portrait ? 1700 : 2200, H = portrait ? 2200 : 1700;
  // add a small margin so the corner squares are not cut off when the outline sits on the paper edge
  const c = quad.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]); const q = quad.map(p => [c[0] + (p[0] - c[0]) * 1.015, c[1] + (p[1] - c[1]) * 1.015]);
  const mats = []; const M = m => { mats.push(m); return m; };
  try {
    const src = M(cv.matFromImageData(img)), dst = M(new cv.Mat());
    const from = M(cv.matFromArray(4, 1, cv.CV_32FC2, q.flat())), to = M(cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, W, 0, W, H, 0, H]));
    const T = M(cv.getPerspectiveTransform(from, to)); cv.warpPerspective(src, dst, T, new cv.Size(W, H), cv.INTER_LINEAR, cv.BORDER_REPLICATE);
    return new ImageData(new Uint8ClampedArray(dst.data), W, H);
  } catch (e) { return null; } finally { mats.forEach(m => { try { m.delete(); } catch (e) {} }); }
}
window.SS = Object.assign(window.SS || {}, { loadCV, cvReady, findPage, rectify });
})();
