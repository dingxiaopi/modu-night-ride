"""Stonework of the Bund: the Custom House clock tower, the dome of the old bank, giant columns, and window and cornice pieces placed on every old front by src/stonework.ts.
Tower and dome carry their floodlighting baked into the colours. Run: Blender -b -P scripts/bund/build-bund.py -- <output.glb>"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'vehicles'))
from kit import *
OUT = sys.argv[sys.argv.index('--') + 1]
STONE, PALE, DARK, BRONZE, IRON = (0.5, 0.41, 0.3), (0.58, 0.49, 0.37), (0.006, 0.008, 0.013), (0.10, 0.07, 0.04), (0.012, 0.012, 0.013)

def grid(p, o, u, v, step, color):
    """Flat panel cut finely enough to hold baked light."""
    o, u, v = Vector(o), Vector(u), Vector(v); nu, nv = max(1, round(u.length / step)), max(1, round(v.length / step))
    p.add([o + u * (i / nu) + v * (j / nv) for j in range(nv + 1) for i in range(nu + 1)], [[j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i] for j in range(nv) for i in range(nu)], color)
def slab(p, w, y0, y1, z0, z1, x=0.0, color=STONE, step=0.6):
    """Block standing against a wall that faces +z: front, sides, top and underside."""
    a, b = x - w / 2, x + w / 2; d = z1 - z0
    grid(p, (a, y0, z1), (w, 0, 0), (0, y1 - y0, 0), step, color); grid(p, (b, y0, z1), (0, 0, -d), (0, y1 - y0, 0), step, color); grid(p, (a, y0, z0), (0, 0, d), (0, y1 - y0, 0), step, color)
    grid(p, (a, y1, z1), (w, 0, 0), (0, 0, -d), step, color); grid(p, (a, y0, z0), (w, 0, 0), (0, 0, d), step, color)
def spin(p, f):
    """Runs `f` for one front and turns it to all four."""
    q = Part('q'); f(q)
    for k in range(4):
        c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][k]; n = len(p.v); p.v += [(x * c + z * s, y, z * c - x * s) for x, y, z in q.v]; p.f += [[i + n for i in t] for t in q.f]; p.c += q.c; p.s += q.s
def cornice(p, w, y, out, h=1.0, dent=0.0):
    """Moulded course round a square stage of half width w; mitred corners."""
    prof = [(0, 0), (0.12, 0.02), (0.18, 0.2), (0.34, 0.3), (0.42, 0.52), (0.86, 0.56), (0.88, 0.74), (1.0, 0.84), (1.0, 1.0), (0, 1.02)]
    def f(q):
        for (a, b), (c, d) in zip(prof, prof[1:]):
            r0, r1 = w + a * out, w + c * out; n = max(2, round(2 * w / 0.7)); vs = [(mix(-r0, r0, i / n), y + b * h, r0) for i in range(n + 1)] + [(mix(-r1, r1, i / n), y + d * h, r1) for i in range(n + 1)]
            q.add(vs, [[i, i + 1, n + 2 + i, n + 1 + i] for i in range(n)], PALE)
        if dent:
            n = round(2 * w / dent)
            for i in range(n): slab(q, dent * 0.5, y + 0.3 * h, y + 0.54 * h, w, w + 0.75 * out, (i + 0.5) * dent - n * dent / 2, PALE, 2)
    spin(p, f)
def opening(q, x, y0, y1, w, z, arched=False, lit=None, deep=0.5):
    """Window cut in a wall at depth z: surround, dark pane, mullions, sill."""
    n = 10; r = w / 2; top = y1 - r if arched else y1
    head = [(x + r * math.cos(a), top + r * math.sin(a)) for a in (math.pi * k / n for k in range(n + 1))] if arched else [(x + r, y1), (x - r, y1)]
    ring = [(x + r, y0)] + head + [(x - r, y0)]; R = [(x + (px - x) * (1 + 0.32 / r) if abs(px - x) > 1e-6 else px, py if py == y0 else top + (py - top) * (1 + 0.32 / r) if arched else py + 0.32) for px, py in ring]
    m = len(ring); vs = [(a, b, z + 0.14) for a, b in R] + [(a, b, z + 0.14) for a, b in ring] + [(a, b, z + 0.004) for a, b in ring] + [(a, b, z) for a, b in R]
    q.add(vs, [[m + i, i, i + 1, m + i + 1] for i in range(m - 1)] + [[2 * m + i, m + i, m + i + 1, 2 * m + i + 1] for i in range(m - 1)] + [[i, 3 * m + i, 3 * m + i + 1, i + 1] for i in range(m - 1)], PALE, False)
    q.add([(a, b, z + 0.02) for a, b in ring], [list(range(m))], lit or DARK, False)
    q.box((0.07, y1 - y0, 0.05), (x, (y0 + y1) / 2, z + 0.045), BRONZE, 0, 1); q.box((w, 0.07, 0.05), (x, y0 + (top - y0) * 0.62, z + 0.045), BRONZE, 0, 1)
    slab(q, w + 0.9, y0 - 0.28, y0, z, z + 0.32, x, PALE, 2)
LIT = (0.9, 0.62, 0.32)

# ---- Custom House tower, y measured from the pavement
T = Part('tower')
def shaft(w, y0, y1, step=0.55): spin(T, lambda q: grid(q, (-w, y0, w), (2 * w, 0, 0), (0, y1 - y0, 0), step, STONE)); spin(T, lambda q: q.add([(-w, y1, w), (w, y1, w), (0, y1, 0)], [[0, 1, 2]], STONE))
W1, W2, W3 = 8.2, 7.2, 6.6
shaft(W1, 28, 44)
def low(q):
    for s in (-1, 1): slab(q, 2.0, 28, 43.2, W1, W1 + 0.35, s * (W1 - 1.0)); slab(q, 0.75, 33.5, 42.4, W1, W1 + 0.28, s * 2.05); slab(q, 0.75, 33.5, 42.4, W1, W1 + 0.28, s * 5.5)
    for x in (-3.8, 0, 3.8): opening(q, x, 33.6, 36.6, 1.7, W1); opening(q, x, 38.4, 42.0, 1.7, W1, True, LIT if x == 0 else None)
spin(T, low); cornice(T, W1, 43.2, 0.8, 1.2, 0.62)
shaft(W2, 44, 52.5)
def second(q):
    for s in (-1, 1): slab(q, 1.7, 44.3, 51.4, W2, W2 + 0.42, s * (W2 - 0.85)); slab(q, 1.3, 51.4, 52.6, W2 - 0.3, W2 + 0.55, s * (W2 - 0.85), PALE)
    for x in (-4.0, -2.0, 0, 2.0, 4.0): slab(q, 0.34, 45.0, 51.0, W2, W2 + 0.3, x + 1.0 if x < 4 else x + 1.0, STONE, 1); opening(q, x, 45.4, 50.6, 1.05, W2, True)
    slab(q, 0.34, 45.0, 51.0, W2, W2 + 0.3, -5.0, STONE, 1)
spin(T, second); cornice(T, W2, 51.6, 0.75, 1.0, 0.5)
# clock stage: the dial (hung by city.ts at 6.75 m) sits in a round frame between coupled piers
shaft(W3, 52.5, 65)
def clock(q):
    for s in (-1, 1):
        slab(q, 1.35, 52.6, 63.4, W3, W3 + 0.5, s * (W3 - 0.68)); slab(q, 1.6, 63.0, 63.5, W3, W3 + 0.68, s * (W3 - 0.68), PALE); slab(q, 1.6, 52.6, 53.5, W3, W3 + 0.68, s * (W3 - 0.68), PALE)
        for y in range(54, 63): slab(q, 1.38, y + 0.93, y + 1.0, W3, W3 + 0.44, s * (W3 - 0.68), (0.2, 0.16, 0.12), 2)
    n = 64
    for r0, r1, z0, z1 in ((4.12, 4.2, 0.17, 0.42), (4.2, 4.42, 0.42, 0.42), (4.42, 4.7, 0.42, 0.24), (4.7, 4.95, 0.24, 0.24), (4.95, 5.05, 0.24, 0.0)):
        vs = [(r * math.cos(a), 58.2 + r * math.sin(a), W3 + z) for r, z in ((r0, z0), (r1, z1)) for a in (2 * math.pi * k / n for k in range(n))]; q.add(vs, [[k, n + k, n + (k + 1) % n, (k + 1) % n] for k in range(n)], PALE)
    for a in range(0, 360, 90): c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); q.box((0.75, 0.75, 0.5), (4.85 * c, 58.2 + 4.85 * s, W3 + 0.22), PALE, 0.06, 1, Matrix.Rotation(math.radians(a), 4, 'Z'))
spin(T, clock); cornice(T, W3, 64.0, 1.15, 1.5, 0.55)
# parapet, corner turrets, open belfry
def parapet(q):
    slab(q, 2 * W3 + 1.6, 65.5, 65.85, W3 + 0.15, W3 + 0.75, 0, PALE, 1); slab(q, 2 * W3 + 1.6, 66.75, 67.0, W3 + 0.15, W3 + 0.75, 0, PALE, 1)
    for i in range(15): x = (i - 7) * 0.72; q.lathe([(0.11, 65.85), (0.17, 66.0), (0.2, 66.2), (0.1, 66.5), (0.15, 66.75)], (x, 0, W3 + 0.45), PALE, 'y', 8)
spin(T, parapet)
for sx in (-1, 1):
    for sz in (-1, 1):
        x, z = sx * 6.35, sz * 6.35; T.box((1.7, 2.6, 1.7), (x, 66.7, z), STONE, 0.05, 1); T.box((2.05, 0.35, 2.05), (x, 68.1, z), PALE, 0.08, 1); T.box((1.25, 1.5, 1.25), (x, 69.0, z), STONE, 0.05, 1); T.box((1.5, 0.25, 1.5), (x, 69.85, z), PALE, 0.06, 1)
        T.lathe([(0.62, 69.95), (0.55, 70.5), (0.2, 71.9), (0.28, 72.1), (0.2, 72.4), (0.02, 73.0)], (x, 0, z), PALE, 'y', 12)
W4 = 4.9; shaft(W4 - 0.9, 65, 74)
def belfry(q):
    slab(q, 2 * W4, 65, 66.6, W4 - 0.9, W4); slab(q, 2 * W4, 72.4, 74, W4 - 0.9, W4)
    for x in (-3.0, -1.0, 1.0, 3.0): q.lathe([(0.42, 66.6), (0.42, 66.85), (0.34, 67.0), (0.33, 69), (0.28, 71.6), (0.36, 71.75), (0.42, 72.1), (0.42, 72.4)], (x, 0, W4 - 0.38), PALE, 'y', 14)
    for s in (-1, 1): slab(q, 1.0, 66.6, 72.4, W4 - 0.9, W4 + 0.02, s * (W4 - 0.5))
    for x in (-2.0, 0, 2.0): q.add([(x - 0.75, 66.7, W4 - 0.88), (x + 0.75, 66.7, W4 - 0.88), (x + 0.75, 71.4, W4 - 0.88), (x, 72.2, W4 - 0.88), (x - 0.75, 71.4, W4 - 0.88)], [[0, 1, 2, 3, 4]], (0.02, 0.018, 0.016), False)
spin(T, belfry); cornice(T, W4, 73.2, 0.7, 1.0, 0.45)
# the crown steps in, with buttresses at the corners of every stage
for w, y0, y1 in ((4.0, 74, 77.4), (3.1, 77.4, 80.4), (2.2, 80.4, 83.0)):
    shaft(w, y0, y1, 0.45); cornice(T, w, y1 - 0.55, 0.32, 0.6)
    def fr(q, w=w, y0=y0, y1=y1):
        for s in (-1, 1): slab(q, 0.7, y0, y1 - 0.4, w, w + 0.34, s * (w - 0.35)); slab(q, 0.46, y1 - 0.4, y1 + 0.75, w - 0.35, w + 0.22, s * (w - 0.35), PALE)
        k = 3 if w > 3 else 1
        for i in range(k): x = (i - (k - 1) / 2) * 1.7; q.add([(x - 0.38, y0 + 0.5, w + 0.015), (x + 0.38, y0 + 0.5, w + 0.015), (x + 0.38, y1 - 1.1, w + 0.015), (x - 0.38, y1 - 1.1, w + 0.015)], [[0, 1, 2, 3]], (0.012, 0.012, 0.014), False)
    spin(T, fr)
T.lathe([(1.7, 83.0), (1.7, 83.4), (1.35, 83.6), (1.25, 85.2), (1.5, 85.4), (1.4, 85.7), (1.0, 86.6), (0.45, 87.4), (0.3, 87.6), (0.32, 88.0), (0.12, 88.5), (0.07, 88.6), (0.045, 97)], (0, 0, 0), PALE, 'y', 20)

# ---- dome of the old bank, y from the roof
D = Part('dome'); COP = (0.46, 0.36, 0.24)
spin(D, lambda q: grid(q, (-12.5, 0, 12.5), (25, 0, 0), (0, 3, 0), 0.8, STONE)); spin(D, lambda q: q.add([(-12.5, 3, 12.5), (12.5, 3, 12.5), (0, 3, 0)], [[0, 1, 2]], STONE)); cornice(D, 12.5, 2.3, 0.6, 0.9)
def turned(p, prof, color, seg=80, step=0.6):
    out = [prof[0]]
    for a, b in zip(prof, prof[1:]):
        n = max(1, round(math.hypot(b[0] - a[0], b[1] - a[1]) / step)); out += [(mix(a[0], b[0], k / n), mix(a[1], b[1], k / n)) for k in range(1, n + 1)]
    p.lathe(out, (0, 0, 0), color, 'y', seg)
turned(D, [(10.9, 3), (10.9, 3.9), (10.6, 4.0), (8.4, 4.05), (8.4, 10.2)], STONE)
for i in range(20): # colonnade, with a window between every pair
    a = 2 * math.pi * (i + 0.5) / 20; x, z = math.cos(a) * 9.75, math.sin(a) * 9.75
    D.lathe([(0.56, 4.05), (0.56, 4.25), (0.47, 4.35), (0.5, 4.45), (0.42, 4.6), (0.41, 6.4), (0.35, 9.2), (0.42, 9.3), (0.38, 9.45), (0.52, 9.75), (0.58, 9.8), (0.58, 10.0)], (x, 0, z), PALE, 'y', 16)
    b = 2 * math.pi * i / 20; m = Matrix.Rotation(math.pi / 2 - b, 4, 'Y')
    pts = [(-0.62, 5.2), (0.62, 5.2), (0.62, 8.0)] + [(0.62 * math.cos(t), 8.0 + 0.62 * math.sin(t)) for t in (math.pi * k / 8 for k in range(1, 8))] + [(-0.62, 8.0)]
    D.add([tuple(m @ Vector((px, py, 8.47))) for px, py in pts], [list(range(len(pts)))], LIT if i % 3 == 0 else (0.05, 0.04, 0.035), False)
turned(D, [(8.4, 10.0), (10.35, 10.0), (10.35, 10.45), (10.55, 10.55), (10.55, 10.9), (11.2, 11.0), (11.25, 11.35), (11.45, 11.5), (11.45, 11.8), (10.2, 11.9), (10.2, 12.9), (10.4, 13.0), (10.4, 13.2), (9.85, 13.3)], PALE)
for i in range(60): a = 2 * math.pi * i / 60; D.box((0.34, 0.26, 0.55), (math.cos(a) * 10.75, 10.75, math.sin(a) * 10.75), PALE, 0, 1, Matrix.Rotation(math.pi / 2 - a, 4, 'Y'))
R = 9.8; seg = 96; prof = [(math.cos(t) * R, 13.25 + math.sin(t) * R * 1.1) for t in (k / 26 * 1.43 for k in range(27))]
vs = []
for r, y in prof:
    for k in range(seg): rib = max(0, 1 - abs((k % 6) - 0.0) / 1.0) if k % 6 < 3 else max(0, 1 - (6 - k % 6)); q = r * (1 + 0.028 * rib); a = 2 * math.pi * k / seg; vs.append((math.cos(a) * q, y + 0.12 * rib, math.sin(a) * q))
D.add(vs, [[i * seg + k, (i + 1) * seg + k, (i + 1) * seg + (k + 1) % seg, i * seg + (k + 1) % seg] for i in range(26) for k in range(seg)], COP)
turned(D, [(1.75, 23.8), (1.95, 24.0), (1.95, 24.4), (1.5, 24.5)], PALE, 32); turned(D, [(0.95, 24.5), (0.95, 27.0)], (0.9, 0.6, 0.3), 24)
for i in range(8): a = 2 * math.pi * i / 8; D.lathe([(0.17, 24.5), (0.13, 24.7), (0.12, 26.6), (0.18, 26.9)], (math.cos(a) * 1.3, 0, math.sin(a) * 1.3), PALE, 'y', 8)
turned(D, [(1.4, 26.9), (1.65, 27.0), (1.65, 27.3), (1.3, 27.4), (1.1, 28.0), (0.6, 28.7), (0.25, 29.0), (0.3, 29.4), (0.1, 29.8), (0.05, 34)], COP, 32)

# ---- giant fluted column, 1 m of shaft height to be stretched: base 0..0.9, capital from 1.9 (see stonework.ts)
def column(r=0.76):
    c = Part('column'); N = 80
    c.box((2.05, 0.3, 2.05), (0, 0.15, 0), PALE, 0.03, 1); c.lathe([(0.98, 0.3), (1.02, 0.4), (0.98, 0.5), (0.86, 0.54), (0.84, 0.62), (0.92, 0.68), (0.94, 0.74), (0.9, 0.8), (0.82, 0.82), (r + 0.02, 0.9)], (0, 0, 0), PALE, 'y', 40)
    rings = []
    for y, k in ((0.9, 1.0), (1.0, 1.0), (1.33, 0.985), (1.66, 0.93), (1.9, 0.86)):
        rings.append([(math.cos(a) * r * k * f, y, math.sin(a) * r * k * f) for j in range(N) for a, f in [(2 * math.pi * j / N, (1.0, 0.955, 0.94, 0.955)[j % 4])]])
    c.loft([q[::-1] for q in rings], STONE, caps=False)
    c.lathe([(0.66, 1.9), (0.72, 1.95), (0.68, 2.0), (0.68, 2.12), (0.86, 2.3)], (0, 0, 0), PALE, 'y', 40)
    for s in (-1, 1): # scrolls of the capital
        for t in (-1, 1): c.cyl(0.3, 1.36, (s * 0.68, 2.2, 0), PALE, 'z', 22, bevel=0.03) if t > 0 else None
        for z in (-0.69, 0.69): c.tube([(s * 0.68 + (0.29 - 0.023 * k) * math.cos(k * 0.62) * s, 2.2 + (0.29 - 0.023 * k) * math.sin(k * 0.62), z) for k in range(12)], 0.03, STONE, 5)
    c.box((1.36, 0.16, 1.34), (0, 2.38, 0), PALE, 0.03, 1); c.box((1.95, 0.2, 1.7), (0, 2.55, 0), PALE, 0.05, 2)
    return c
col = column()

# ---- pieces for ordinary fronts: x along the wall, z out of it, y from the bottom of the storey. The opening is 1.512 x 2.76 m, its sill at 0.92 (facade.glsl.ts)
A, Y0, Y1 = 0.756, 0.92, 3.68
def frame(p, z=0.13, w=0.2):
    sec = [(0.0, -0.05), (0.0, z * 0.75), (w * 0.35, z * 0.75), (w * 0.4, z), (w * 0.85, z), (w, z * 0.7), (w, -0.05)]
    path = [(A, Y0), (A, Y1), (-A, Y1), (-A, Y0)]
    out = lambda i, d: [(A + d, Y0), (A + d, Y1 + d), (-A - d, Y1 + d), (-A - d, Y0)][i]
    p.loft([[(out(i, d)[0], out(i, d)[1], h) for d, h in sec] for i in range(4)], PALE, closed=False, caps=False)
def sill(p, w=2.35):
    p.box((w, 0.15, 0.36), (0, Y0 - 0.075, 0.13), PALE, 0.03, 1); p.box((w - 0.2, 0.09, 0.22), (0, Y0 - 0.19, 0.08), STONE, 0.02, 1)
    for s in (-1, 1): p.box((0.19, 0.34, 0.2), (s * (w / 2 - 0.26), Y0 - 0.4, 0.07), STONE, 0.05, 1)
def key(p, y=Y1): p.add([(-0.13, y - 0.03, 0.0), (0.13, y - 0.03, 0.0), (0.19, y + 0.42, 0.0), (-0.19, y + 0.42, 0.0), (-0.13, y - 0.03, 0.17), (0.13, y - 0.03, 0.17), (0.19, y + 0.42, 0.23), (-0.19, y + 0.42, 0.23)], [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [3, 0, 4, 7], [2, 3, 7, 6]], PALE, False)
def hood(p, kind):
    y = Y1 + 0.24; p.box((2.15, 0.22, 0.14), (0, y + 0.11, 0.05), STONE, 0.01, 1)
    for s in (-1, 1): p.loft([[(s * (0.96 + u * 0.09), y - 0.3 + a, b) for a, b in ((0, 0), (0, 0.06), (0.14, 0.12), (0.34, 0.2), (0.52, 0.26), (0.52, 0))][::s] for u in (-1, 1)], PALE)
    prof = [(0, 0.0), (0.0, 0.2), (0.07, 0.24), (0.07, 0.33), (0.15, 0.36), (0.15, 0.0)]; p.box((2.5, 0.14, 0.4), (0, y + 0.29, 0.16), PALE, 0.025, 1)
    if kind == 'tri':
        for s in (-1, 1): p.box((1.42, 0.13, 0.38), (s * 0.62, y + 0.62, 0.15), PALE, 0.02, 1, Matrix.Rotation(-s * 0.4, 4, 'Z'))
        p.add([(-1.05, y + 0.36, 0.08), (1.05, y + 0.36, 0.08), (0, y + 0.8, 0.08)], [[0, 1, 2]], STONE, False)
    elif kind == 'seg':
        rr = 1.75; c = y + 0.36 - rr * math.cos(0.74); ang = [mix(-0.74, 0.74, k / 10) for k in range(11)]
        p.loft([[(math.sin(a) * (rr + d), c + math.cos(a) * (rr + d), h) for d, h in ((-0.13, 0), (-0.13, 0.32), (0.0, 0.36), (0.0, 0))] for a in ang][::-1], PALE)
        p.add([(math.sin(a) * (rr - 0.1), c + math.cos(a) * (rr - 0.1), 0.08) for a in ang[::-1]], [list(range(11))[::-1]], STONE, False)
plain, tri, segm, balc, arch, cor = (Part(n) for n in ('win_plain', 'win_tri', 'win_seg', 'win_balcony', 'win_arch', 'modillion'))
frame(plain); sill(plain); key(plain)
frame(tri); sill(tri); hood(tri, 'tri'); frame(segm); sill(segm); hood(segm, 'seg')
frame(balc); key(balc); balc.box((3.0, 0.2, 0.95), (0, 0.62, 0.42), PALE, 0.04, 1); balc.box((2.8, 0.12, 0.8), (0, 0.47, 0.36), STONE, 0.02, 1)
for s in (-1, 1): balc.loft([[(s * (1.05 + u * 0.12), y, z) for y, z in ((-0.35, 0), (-0.3, 0.1), (0.05, 0.22), (0.2, 0.5), (0.41, 0.66), (0.41, 0))][::s] for u in (-1, 1)], PALE)
rail = [(-1.42, 0.02), (-1.42, 0.82), (1.42, 0.82), (1.42, 0.02)]
for y, r in ((0.78, 0.018), (1.62, 0.026)): [balc.tube([(a[0], y, a[1]), (b[0], y, b[1])], r, IRON, 4) for a, b in zip(rail, rail[1:])]
for a, b in zip(rail, rail[1:]):
    n = round(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.142)
    for k in range(n + 1): x, z = mix(a[0], b[0], k / n), mix(a[1], b[1], k / n); balc.tube([(x, 0.74, z), (x, 1.6, z)], 0.011, IRON, 3, caps=False)
# round-headed ground floor opening (storey 0): voussoirs and keystone
yc = Y1 - A
for k in range(9):
    a0, a1 = math.pi * k / 9 + 0.012, math.pi * (k + 1) / 9 - 0.012; r0, r1 = A, A + (0.52 if k == 4 else 0.4); h = 0.2 if k == 4 else 0.11
    P = [(r * math.cos(a), yc + r * math.sin(a)) for r, a in ((r0, a0), (r1, a0), (r1, (a0 + a1) / 2), (r1, a1), (r0, a1), (r0, (a0 + a1) / 2))]; arch.loft([[(x, y, z) for x, y in P] for z in (-0.03, h)], PALE if k % 2 == 0 else STONE)
arch.box((1.95, 0.16, 0.26), (0, Y0 - 0.08, 0.09), PALE, 0.03, 1)
for s in (-1, 1): arch.box((0.3, 0.2, 0.14), (s * (A + 0.13), yc - 0.02, 0.05), PALE, 0.02, 1)
# four brackets and a dentil band, 3.6 m long, hung under a cornice (top at y 0)
for i in range(4): x = (i - 1.5) * 0.9; cor.loft([[(x + u * 0.13, y, z) for y, z in ((-0.5, 0), (-0.46, 0.12), (-0.3, 0.2), (-0.2, 0.52), (-0.1, 0.74), (0, 0.76), (0, 0))] for u in (-1, 1)], PALE)
for i in range(16): cor.box((0.13, 0.14, 0.14), ((i - 7.5) * 0.225, -0.62, 0.05), PALE, 0, 1)

reset()
parts = [T, D, col, plain, tri, segm, balc, arch, cor]; o = {p.name: p.object(sharp=30, weld=1e-4, fix=True) for p in parts}
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 420; sc.cycles.device = 'CPU'; sc.cycles.max_bounces = 4
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; bg = sc.world.node_tree.nodes['Background']; WARM = (1, 0.6, 0.27)
for q in o.values(): material(q, 'm'); q.hide_render = True
n = bpy.data.materials['m'].node_tree.nodes['Principled BSDF'].inputs; n['Roughness'].default_value = 1; n['Specular IOR Level'].default_value = 0
lights = []
def flood(x, y, z, dx, dz, e, size=0.7, up=1.0, c=WARM):
    l = bpy.data.lights.new('f', 'AREA'); l.shape = 'RECTANGLE'; l.size = size; l.size_y = 0.3; l.energy = e; l.color = c; l.spread = math.radians(150); q = bpy.data.objects.new('f', l); q.location = (x, -z, y)
    q.rotation_euler = Vector((dx, -dz, up)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(q); lights.append(q)
def ring(w, y, off, e, xs):
    for x in xs:
        for c, s in ((1, 0), (0, 1), (-1, 0), (0, -1)): X, Z = x, w + off; flood(X * c + Z * s, y, Z * c - X * s, -0.32 * s, -0.32 * c, e)
def bake(name, scale, sky):
    q = o[name]; q.hide_render = False; bg.inputs[0].default_value = (*sky, 1); b = q.data.color_attributes.new('Bake', 'FLOAT_COLOR', 'CORNER'); q.data.color_attributes.active_color = b
    bpy.ops.object.select_all(action='DESELECT'); q.select_set(True); bpy.context.view_layer.objects.active = q
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT', 'COLOR'}, target='VERTEX_COLORS')
    N = len(q.data.loops); d = np.empty(N * 4, np.float32); b.data.foreach_get('color', d); d = d.reshape(-1, 4); base = np.empty(N * 4, np.float32); q.data.color_attributes['Color'].data.foreach_get('color', base); base = base.reshape(-1, 4)
    vi = np.empty(N, np.int64); q.data.loops.foreach_get('vertex_index', vi); nm = np.empty(N * 3, np.float32); q.data.corner_normals.foreach_get('vector', nm)
    k_ = np.column_stack([vi, np.round(base[:, :3] * 200), np.round(nm.reshape(-1, 3) * 4)]).astype(np.int64); _, inv = np.unique(k_, axis=0, return_inverse=True); inv = inv.ravel(); tot = np.zeros((inv.max() + 1, 3)); np.add.at(tot, inv, d[:, :3]); d[:, :3] = (tot / np.bincount(inv)[:, None])[inv]
    glow = base[:, 0] > 0.85; print('bake', name, 'mean', d[:, :3].mean(0), 'p90', np.percentile(d[:, 0], 90)); d[:, :3] *= scale; d[glow, :3] = base[glow, :3] * 0.75; d[:, :3] = np.clip(d[:, :3], 0, 1); d[:, 3] = 1
    q.data.color_attributes['Color'].data.foreach_set('color', d.ravel()); q.data.color_attributes.remove(q.data.color_attributes['Bake']); q.data.color_attributes.active_color = q.data.color_attributes['Color']; q.hide_render = True
    while lights: l = lights.pop(); bpy.data.objects.remove(l)
NIGHT = (0.16, 0.105, 0.06)
ring(W1, 31, 1.9, 420, (-6.5, -2.2, 2.2, 6.5)); ring(W2, 44.6, 0.75, 95, (-5.6, -3, 0, 3, 5.6)); ring(W3, 52.8, 0.95, 210, (-5.6, 5.6)); ring(W3, 53.2, 0.95, 60, (-2, 2)); ring(W4, 66.2, 0.95, 80, (-3.4, 0, 3.4)); ring(4.0, 74.4, 0.75, 46, (-2.4, 2.4)); ring(3.1, 77.7, 0.6, 34, (-1.6, 1.6)); ring(2.2, 80.8, 0.6, 28, (0,)); ring(1.3, 83.8, 0.6, 14, (0,))
bake('tower', 1.25, NIGHT)
for k in range(24): a = 2 * math.pi * k / 24; flood(math.cos(a) * 10.75, 4.3, math.sin(a) * 10.75, -0.35 * math.cos(a), -0.35 * math.sin(a), 42, 0.5); flood(math.cos(a) * 14.5, 10.5, math.sin(a) * 14.5, -0.75 * math.cos(a), -0.75 * math.sin(a), 150, 0.8)
for k in range(6): a = 2 * math.pi * k / 6; flood(math.cos(a) * 1.75, 24.6, math.sin(a) * 1.75, -0.3 * math.cos(a), -0.3 * math.sin(a), 9, 0.2)
ring(12.5, 0.2, 1.2, 90, (-9, -3, 3, 9)); bake('dome', 1.0, NIGHT)
# the small pieces only take soft shade: light from below and in front, as from the floods on the pavement
for name in ('column', 'win_plain', 'win_tri', 'win_seg', 'win_balcony', 'win_arch', 'modillion'):
    s = bpy.data.lights.new('s', 'SUN'); s.energy = 2.6; s.angle = 0.7; q = bpy.data.objects.new('s', s); q.rotation_euler = Vector((0.12, 0.75, 1.0)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(q); lights.append(q)
    wall = None
    if name != 'column': # the wall behind casts its shade too
        me = bpy.data.meshes.new('wall'); me.from_pydata([(-3, 0.0, -3), (3, 0.0, -3), (3, 0.0, 7), (-3, 0.0, 7)], [], [[0, 1, 2, 3]]); wall = bpy.data.objects.new('wall', me); sc.collection.objects.link(wall)
    bake(name, 1.0, (0.72, 0.72, 0.72))
    if wall: bpy.data.objects.remove(wall)
for k, q in (('tower', 0.14), ('dome', 0.16)): o[k + '_far'] = lighter(o[k], k + '_far', q)
export(OUT, list(o.values()))
