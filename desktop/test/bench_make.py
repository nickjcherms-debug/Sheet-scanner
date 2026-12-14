# Generate a hard benchmark of filled answer sheets under classroom capture conditions.
import json, random, math, sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

B = os.path.join(os.path.dirname(__file__), 'bench')
N = int(sys.argv[1]) if len(sys.argv) > 1 else 100
SEED = int(sys.argv[2]) if len(sys.argv) > 2 else 1
OUTD = os.path.join(B, sys.argv[3] if len(sys.argv) > 3 else 'set')
os.makedirs(OUTD, exist_ok=True)
geo = json.load(open(os.path.join(B, 'geo.json'))); a = json.load(open(os.path.join(B, 'assessment.json')))
blank = Image.open(os.path.join(B, 'blank.png')).convert('RGB'); W, H = blank.size; PX = W / 215.9
rng = random.Random(SEED); nrng = np.random.default_rng(SEED)
INKS = {'pencil': lambda: (lambda g: (g, g, g + 4))(rng.randint(60, 105)), 'light pencil': lambda: (lambda g: (g, g, g + 4))(rng.randint(125, 165)),
        'black pen': lambda: (30, 30, 38), 'blue pen': lambda: (40, 60, 170), 'red pen': lambda: (190, 40, 50), 'green pen': lambda: (40, 135, 70)}

def mark(d, cx, cy, r, col, cover, off):
    cx += off[0]; cy += off[1]
    n = int(260 * cover)
    for _ in range(n):  # scribble strokes inside the bubble
        ang = rng.random() * 6.283; rr = r * math.sqrt(rng.random()) * (0.6 + 0.4 * cover)
        x, y = (cx + rr * math.cos(ang)) * PX, (cy + rr * math.sin(ang)) * PX
        jit = lambda c: max(0, min(255, c + rng.randint(-14, 14)))
        d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=tuple(jit(c) for c in col))

def perspective(img, outW, outH, quad, bg):
    w, h = img.size; m = []
    for p1, p2 in zip(quad, [(0, 0), (w, 0), (w, h), (0, h)]):
        m.append([p1[0], p1[1], 1, 0, 0, 0, -p2[0] * p1[0], -p2[0] * p1[1]]); m.append([0, 0, 0, p1[0], p1[1], 1, -p2[1] * p1[0], -p2[1] * p1[1]])
    co = np.linalg.solve(np.array(m, float), np.array([(0, 0), (w, 0), (w, h), (0, h)], float).reshape(8))
    out = Image.new('RGB', (outW, outH), bg)
    out.paste(img.transform((outW, outH), Image.PERSPECTIVE, co, Image.BICUBIC), (0, 0), Image.new('L', (w, h), 255).transform((outW, outH), Image.PERSPECTIVE, co, Image.BICUBIC))
    return out

def lighting(img, strength, shadow):
    w, h = img.size; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    ang = rng.random() * 6.283; g = (np.cos(ang) * xx / w + np.sin(ang) * yy / h); g = (g - g.min()) / (g.max() - g.min() + 1e-6)
    L = 1 - strength * g
    if shadow:  # soft shadow of a phone / hand
        cx, cy, rx, ry = rng.uniform(.2, .8) * w, rng.uniform(.2, .8) * h, rng.uniform(.15, .35) * w, rng.uniform(.1, .3) * h
        L *= 1 - shadow * np.exp(-(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2))
    return Image.fromarray(np.clip(np.array(img, np.float32) * L[..., None], 0, 255).astype(np.uint8))

def motion(img, length, ang):
    arr = np.array(img, np.float32); acc = np.zeros_like(arr); n = max(2, int(length))
    for i in range(n):
        t = i - n / 2; dx, dy = int(round(t * math.cos(ang))), int(round(t * math.sin(ang)))
        acc += np.roll(np.roll(arr, dy, 0), dx, 1)
    return Image.fromarray((acc / n).astype(np.uint8))

def noise(img, s):
    return Image.fromarray(np.clip(np.array(img, np.float32) + nrng.normal(0, s, (img.size[1], img.size[0], 3)), 0, 255).astype(np.uint8))

MODES = (sys.argv[4].split(',') if len(sys.argv) > 4 else ['cam720', 'cam1080', 'cam1080', 'motion', 'phone', 'phone', 'copier'])
truths = []
for s in range(N):
    mode = MODES[s % len(MODES)]; ink = rng.choice(list(INKS)); col = INKS[ink]()
    sheet = blank.copy(); d = ImageDraw.Draw(sheet)
    sid = ''.join(str(rng.randint(0, 9)) for _ in range(6))
    for c, dg in enumerate(sid): mark(d, *geo['id'][c][int(dg)], 2.0, col, rng.uniform(.75, 1), (rng.uniform(-.4, .4), rng.uniform(-.4, .4)))
    ans = []
    for i, it in enumerate(a['items']):
        if rng.random() < .03: ans.append(None); continue
        k = rng.randrange(it['n']); ans.append(k)
        cover = rng.uniform(.6, 1.0) if rng.random() < .85 else rng.uniform(.45, .6)
        off = (rng.uniform(-.5, .5), rng.uniform(-.5, .5)) if rng.random() < .3 else (0, 0)
        mark(d, *geo['items'][i][k], geo['r'] * rng.uniform(.85, 1.08), col, cover, off)
        if rng.random() < .05:  # erased earlier answer, faint residue
            e = (k + 1 + rng.randrange(it['n'] - 1)) % it['n']; g = rng.randint(200, 228); mark(d, *geo['items'][i][e], geo['r'] * .9, (g, g, g), .7, (0, 0))
    # printing: fit-to-page scaling and photocopying
    sc = rng.uniform(.94, 1.0) if rng.random() < .6 else 1.0
    if sc < 1: small = sheet.resize((int(W * sc), int(H * sc)), Image.LANCZOS); page = Image.new('RGB', (W, H), (255, 255, 255)); page.paste(small, ((W - small.width) // 2, (H - small.height) // 2)); sheet = page
    copied = mode == 'copier' or rng.random() < .4
    if copied:
        arr = np.array(sheet.filter(ImageFilter.GaussianBlur(1.0)), np.float32); tint = rng.uniform(228, 246)
        arr = arr / 255 * (tint - 25) + 25; arr += nrng.normal(0, 6, arr.shape)
        sp = nrng.random(arr.shape[:2]) < .0008; arr[sp] = 60
        sheet = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    # curled / bent paper: smooth non-linear warp of a few millimetres (phone photos of sheets that don't lie flat)
    if mode in ('curl', 'phone') and (mode == 'curl' or rng.random() < .5):
        arr = np.array(sheet); hh, ww = arr.shape[:2]; yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32)
        A = rng.uniform(1.5, 4.0) * PX; Bm = rng.uniform(1.0, 3.0) * PX; ph1, ph2 = rng.random() * 6.28, rng.random() * 6.28
        sx = xx + A * np.sin(np.pi * yy / hh * rng.uniform(.8, 1.6) + ph1) * (xx / ww)
        sy = yy + Bm * np.sin(np.pi * xx / ww * rng.uniform(.8, 1.6) + ph2) * (yy / hh)
        sx = np.clip(sx, 0, ww - 1).astype(np.int32); sy = np.clip(sy, 0, hh - 1).astype(np.int32)
        sheet = Image.fromarray(arr[sy, sx])
    # capture
    if mode == 'copier':
        dpi = rng.choice([150, 200]); img = sheet.resize((int(W * dpi / 300), int(H * dpi / 300)), Image.LANCZOS).rotate(rng.uniform(-2, 2), expand=True, fillcolor=(250, 250, 250))
    else:
        if mode in ('phone', 'curl'): outW, outH, ph = 3000, 4000, rng.uniform(3000, 3700); persp = rng.uniform(.04, .1)
        elif mode == 'cam720': outW, outH, ph = 1280, 720, rng.uniform(640, 705); persp = rng.uniform(.01, .04)
        else: outW, outH, ph = 1920, 1080, rng.uniform(920, 1060); persp = rng.uniform(.01, .04)
        pw = ph * W / H; cx, cy = outW / 2 + rng.uniform(-.05, .05) * outW, outH / 2 + rng.uniform(-.02, .02) * outH
        rot = rng.uniform(-6, 6) if mode not in ('phone', 'curl') else rng.choice([0, 90, 180, 270]) + rng.uniform(-8, 8)
        base = [(-pw / 2, -ph / 2), (pw / 2, -ph / 2), (pw / 2, ph / 2), (-pw / 2, ph / 2)]
        quad = []
        for x, y in base:
            x += rng.uniform(-persp, persp) * pw; y += rng.uniform(-persp, persp) * ph
            rr = math.radians(rot); quad.append((cx + x * math.cos(rr) - y * math.sin(rr), cy + x * math.sin(rr) + y * math.cos(rr)))
        xs = [q[0] for q in quad]; ys = [q[1] for q in quad]; f = min(1.0, .94 * outW / (max(xs) - min(xs)), .94 * outH / (max(ys) - min(ys)))
        if f < 1:  # a teacher frames the whole sheet: shrink about the centre so it fits the picture
            quad = [(cx + (x - cx) * f, cy + (y - cy) * f) for x, y in quad]; pw *= f; ph *= f
        mx = min(0, min(q[0] for q in quad) - 10, outW - 10 - max(q[0] for q in quad)); my = 0
        if min(q[0] for q in quad) < 5: quad = [(x + 5 - min(q[0] for q in quad), y) for x, y in quad]
        if max(q[0] for q in quad) > outW - 5: quad = [(x - (max(q[0] for q in quad) - outW + 5), y) for x, y in quad]
        if min(q[1] for q in quad) < 5: quad = [(x, y + 5 - min(q[1] for q in quad)) for x, y in quad]
        if max(q[1] for q in quad) > outH - 5: quad = [(x, y - (max(q[1] for q in quad) - outH + 5)) for x, y in quad]
        small = sheet.resize((int(pw), int(ph)), Image.LANCZOS)
        img = perspective(small, outW, outH, quad, tuple(rng.randint(30, 110) for _ in range(3)))
        img = lighting(img, rng.uniform(.1, .4), rng.uniform(.15, .4) if rng.random() < .6 else 0)
        if mode == 'occl':  # a thumb holding the sheet covers one corner square (not the QR corner)
            k = rng.choice([0, 2, 3]); P = quad[k]; A = quad[(k + 1) % 4]; B = quad[(k + 3) % 4]
            ex = ((A[0] - P[0]) / pw, (A[1] - P[1]) / pw); ey = ((B[0] - P[0]) / ph, (B[1] - P[1]) / ph); mm = pw / 215.9
            tx = P[0] + ex[0] * 12 * mm + ey[0] * 12 * mm; ty = P[1] + ex[1] * 12 * mm + ey[1] * 12 * mm
            d = ImageDraw.Draw(img); r1, r2 = rng.uniform(11, 15) * mm, rng.uniform(18, 26) * mm
            d.ellipse([tx - r1, ty - r2 * .6, tx + r1, ty + r2 * 1.4], fill=tuple(int(c * rng.uniform(.8, 1)) for c in (205, 160, 130)))
        img = img.filter(ImageFilter.GaussianBlur(rng.uniform(.4, 1.3)))
        if mode == 'motion': img = motion(img, rng.uniform(5, 12), rng.random() * 6.283)
        if mode == 'glare':  # specular hot spot from a document-camera LED or ceiling light, clipped to white, over the answer area
            arr = np.array(img, np.float32); yy, xx = np.mgrid[0:outH, 0:outW].astype(np.float32)
            for _ in range(rng.randint(1, 2)):
                u, v = rng.uniform(.2, .8), rng.uniform(.45, .85); gx = sum(q[0] for q in quad) / 4 + (u - .5) * pw; gy = sum(q[1] for q in quad) / 4 + (v - .5) * ph
                rx, ry = rng.uniform(.04, .09) * pw, rng.uniform(.03, .06) * ph
                arr += 400 * np.exp(-(((xx - gx) / rx) ** 2 + ((yy - gy) / ry) ** 2))[..., None]
            img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
        img = noise(img, rng.uniform(2, 6))
    name = f'{s:03d}_{mode}.jpg'; img.save(os.path.join(OUTD, name), quality=rng.randint(70, 88))
    truths.append({'file': name, 'mode': mode, 'ink': ink, 'scale': round(sc, 3), 'copied': copied, 'id': sid, 'ans': ans})
json.dump(truths, open(os.path.join(OUTD, 'truth.json'), 'w'))
print('made', N, 'in', OUTD)
