# Render camera frames of answer sheets for teacher simulations.
# usage: sim_make.py jobs.json   (each job: blank, out, W, H, fills [[xmm,ymm,rad,r,g,b,alpha]], place {cx,cy,ppm,rot,tilt}, bg, light, blur, noise)
import sys, json, random, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
jobs = json.load(open(sys.argv[1])); cache = {}
def sheet(blank, fills, seed):
    rnd = random.Random(seed)
    if blank not in cache: cache[blank] = Image.open(blank).convert('RGB')
    im = cache[blank].copy(); S = im.width / 215.9; ov = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    for x, y, rad, r, g, b, al in fills:
        for _ in range(int(150 * rad * rad / 3.6)):
            a = rnd.random() * 6.283; rr = rad * rnd.random() ** .5; px, py = (x + rr * math.cos(a)) * S, (y + rr * math.sin(a)) * S
            j = rnd.randint(-10, 10); d.ellipse([px - 2.4, py - 2.4, px + 2.4, py + 2.4], fill=(max(0, r + j), max(0, g + j), max(0, b + j), al))
    im.paste(ov, (0, 0), ov); return im
def solve(src, dst):
    m = []
    for (x, y), (u, v) in zip(dst, src): m += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
    return np.linalg.solve(np.array(m, float), np.array(src, float).reshape(8))
for k, j in enumerate(jobs):
    W, H = j['W'], j['H']; rnd = random.Random(k * 31 + 7)
    bgc = j.get('bg', [70, 60, 52]); bg = Image.new('RGB', (W, H), tuple(bgc))
    # desk texture
    arr = np.array(bg).astype(float); arr += np.random.default_rng(k).normal(0, 6, (H, W, 1)); bg = Image.fromarray(np.clip(arr, 0, 255).astype('uint8'))
    if j.get('blank'):
        sh = sheet(j['blank'], j.get('fills', []), k); p = j['place']; ppm = p['ppm']; w, h = 215.9 * ppm, 279.4 * ppm
        cx, cy, rot, tilt = p['cx'], p['cy'], math.radians(p.get('rot', 0)), p.get('tilt', 0)
        pts = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
        # tilt: top edge narrower (camera not straight above)
        pts = [(x * (1 - tilt * (0.5 - (y + h / 2) / h)), y) for x, y in pts]
        quad = [(cx + x * math.cos(rot) - y * math.sin(rot), cy + x * math.sin(rot) + y * math.cos(rot)) for x, y in pts]
        co = solve([(0, 0), (sh.width, 0), (sh.width, sh.height), (0, sh.height)], quad)
        warped = sh.transform((W, H), Image.PERSPECTIVE, co, Image.BICUBIC); mask = Image.new('L', sh.size, 255).transform((W, H), Image.PERSPECTIVE, co, Image.BICUBIC)
        bg.paste(warped, (0, 0), mask)
        if j.get('hand'):   # a hand/finger holding the bottom edge
            d = ImageDraw.Draw(bg); hx, hy = quad[3][0] * .6 + quad[2][0] * .4, (quad[3][1] + quad[2][1]) / 2; d.ellipse([hx - 60, hy - 40, hx + 60, hy + 140], fill=(205, 160, 130))
    img = np.array(bg).astype(float)
    lg = j.get('light', 0)
    if lg: yy, xx = np.mgrid[0:H, 0:W]; img *= (1 - lg * (xx / W))[..., None]   # shadow across the page
    img += np.random.default_rng(k + 99).normal(0, j.get('noise', 4), img.shape)
    out = Image.fromarray(np.clip(img, 0, 255).astype('uint8'))
    if j.get('blur'): out = out.filter(ImageFilter.GaussianBlur(j['blur']))
    if j['out'].endswith('.jpg'): out.save(j['out'], quality=j.get('q', 85))
    else: out.save(j['out'])
print('made', len(jobs))
