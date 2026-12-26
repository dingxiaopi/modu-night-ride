"""Ocean-going cruise ship, 238 m long, 32 m in the beam, bow towards +z, waterline at y 0. Cabin fronts are drawn by src/liner.ts from position alone:
the `cabins` part is every wall that carries balconies. Run: Blender -b -P scripts/ships/build-liner.py -- <output.glb>"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'vehicles'))
from kit import *
OUT = sys.argv[sys.argv.index('--') + 1]
L, B = 238.0, 32.0; H = L / 2
WHITE, NAVY, RED, TEAK, GLASS, GREY, ORANGE, DARK = srgb(0xf1f3f5), srgb(0x10275a), srgb(0x7a1c18), srgb(0x9a7048), srgb(0x0c1822), srgb(0xaab0b6), srgb(0xf06a18), srgb(0x14171b)
hull, cabins, glow, water = Part('hull'), Part('cabins'), Part('glow'), Part('pool')
def half(z, y):
    """Half breadth: flared bow, full middle, rounded transom."""
    t = max(0, (z - (H - 78 + 8 * smooth(0, 14, y))) / (78 - 8 * smooth(0, 14, y) + 5 * smooth(3, 14, y))); s = max(0, (-z - (H - 12)) / 12)
    return B / 2 * max(0, 1 - min(1, t) ** mix(1.75, 2.7, smooth(0, 14, y))) * (1 - 0.16 * min(1, s) ** 2.2) * mix(0.93, 1, smooth(-1, 3, y))
stem = lambda y: H - 6 + 8.5 * smooth(1, 14.5, y) ** 1.2
N = 64; ST = [0.5 - 0.5 * math.cos(math.pi * i / N) for i in range(N + 1)]
def outline(y): f = stem(y); return [(half(z, y) if z < f - 0.01 else 0.0, y, z) for z in (-H + (f + H) * t for t in ST)]
levels = [-1.0, 0.0, 1.2, 1.21, 1.7, 1.71, 4.5, 7.5, 9.6, 9.61, 10.3, 10.31, 12.5, 14.5]; cols = [RED, RED, RED, WHITE, WHITE, NAVY, NAVY, NAVY, WHITE, srgb(0xc89a3a), WHITE, WHITE, WHITE]
for a, b, c in zip(levels, levels[1:], cols):
    if b - a < 0.05: continue
    for s in (1, -1):
        r = [[(s * x, y, z) for x, y, z in outline(q)] for q in (a, b)]; hull.loft(r if s < 0 else r[::-1], c, closed=False, caps=False)
    A, Bb = outline(a)[0], outline(b)[0]; hull.add([(-A[0], a, -H), (A[0], a, -H), (Bb[0], b, -H), (-Bb[0], b, -H)], [[1, 0, 3, 2]], c, False)
top = outline(13.4); hull.add([(-x, y, z) for x, y, z in top] + top, [[i, i + N + 1, i + N + 2, i + 1] for i in range(N)], TEAK, False)
def plan(z0, z1, w, nose=14.0, blunt=0.42, back=3.0):
    """Deck-house outline, rounded in front, slightly at the back; right side then left."""
    r = []
    for i in range(25):
        z = mix(z0, z1, (0.5 - 0.5 * math.cos(math.pi * i / 24))); f = max(0, (z - (z1 - nose)) / nose); k = max(0, ((z0 + back) - z) / back); r.append((w / 2 * (1 - (1 - blunt) * f ** 2.4) * (1 - 0.12 * k ** 2), z))
    return r + [(-x, z) for x, z in r[::-1]]
def wall(part, r, y0, y1, c, r2=None):
    n = len(r); r2 = r2 or r; part.add([(x, y0, z) for x, z in r] + [(x, y1, z) for x, z in r2], [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)], c, False)
def lid(r, y, c, up=True): f = list(range(len(r))); hull.add([(x, y, z) for x, z in r], [f if not up else f[::-1]], c, False)
def deck(r, y, c=WHITE, t=0.35): wall(hull, r, y, y + t, c); lid(r, y + t, TEAK if c == WHITE else c); lid(r, y, WHITE, False)
# promenade recess with lifeboats, then nine storeys of cabins that step down aft like terraces
r = plan(-H + 8, H - 52, B - 5.0, 20); wall(hull, r, 13.4, 17.4, WHITE)
for s in (-1, 1): glow.box((0.12, 0.12, 150), (s * (B / 2 - 2.42), 17.0, -14), (1, 0.8, 0.5), 0, 1)
y = 17.4; D = 2.9; stories = 9
for k in range(stories):
    back = -H + 6 + (max(0, k - 2) * 4.6); fr = H - 50 - k * 1.5; r = plan(back, fr, B, 20, 0.5); deck(plan(back - 1.2, fr + 0.9, B + 0.9, 20, 0.5), y - 0.18, WHITE, 0.3)
    wall(cabins, r, y + 0.12, y + D - 0.18, WHITE); hull.tube([(x, y + 1.15, back - 1.0) for x in (-12, 0, 12)], 0.05, GREY, 4); y += D
TOP = y; fr = H - 50 - stories * 1.5; deck(plan(-H + 38, fr + 1.5, B + 0.4, 18, 0.5), TOP - 0.18, WHITE, 0.35)
# bridge: full-width band of glass with wings
br = plan(H - 74, H - 53.2, B - 1.0, 10, 0.62); yb = 17.4 + D * 6
wall(hull, plan(H - 76, H - 52.0, B + 0.3, 12, 0.6), yb, yb + 0.9, WHITE); wall(hull, plan(H - 76, H - 51.7, B + 0.4, 12, 0.6), yb + 0.9, yb + 2.3, GLASS, plan(H - 76, H - 51.1, B + 0.9, 12, 0.6)); wall(hull, plan(H - 76, H - 51.0, B + 1.0, 12, 0.6), yb + 2.3, yb + 2.9, WHITE); lid(plan(H - 76, H - 51.0, B + 1.0, 12, 0.6), yb + 2.9, WHITE)
for s in (-1, 1): hull.box((5.0, 2.8, 4.2), (s * (B / 2 + 1.7), yb + 1.45, H - 63), WHITE, 0.5, 3); hull.box((5.1, 1.2, 4.3), (s * (B / 2 + 1.7), yb + 1.7, H - 63), GLASS, 0.1, 1)
# lido: glass screens, pools, deck houses, slide, court, funnel, masts and domes
q = plan(-H + 40, fr, B - 0.8, 18, 0.5)
wall(hull, q, TOP + 0.17, TOP + 2.2, srgb(0x24465a), plan(-H + 40, fr, B - 0.2, 18, 0.5)); glowline = [(x, TOP + 2.25, z) for x, z in q]; glow.tube(glowline, 0.1, (1, 0.78, 0.46), 4, closed=True)
def house(z0, z1, w, y0, h, nose=6): r = plan(z0, z1, w, nose, 0.6); wall(hull, r, y0, y0 + 0.8, WHITE); wall(glow, r, y0 + 0.8, y0 + h - 0.6, (0.36, 0.27, 0.16)); wall(hull, r, y0 + h - 0.6, y0 + h, WHITE); deck(plan(z0 - 0.8, z1 + 0.8, w + 1.6, nose, 0.6), y0 + h, WHITE, 0.25); return y0 + h + 0.25
a = house(28, fr - 3, 24, TOP + 0.17, 3.4, 10); house(38, fr - 9, 16, a, 3.0, 8); house(-52, -28, 22, TOP + 0.17, 3.4, 4)
for z, w, l in ((8, 11, 22), (-72, 9, 7)): hull.box((w + 2.4, 0.9, l + 2.4), (0, TOP + 0.6, z), WHITE, 0.4, 3); water.box((w, 0.1, l), (0, TOP + 1.03, z), (0.05, 0.42, 0.55), 0.02, 1)
for s in (-1, 1):
    for i in range(22): z = -26 + i * 2.35; hull.box((0.7, 0.35, 1.7), (s * 11.2, TOP + 0.45, z), srgb(0x3a7ab8) if i % 3 else WHITE, 0.1, 1)
    for i in range(10): z = -24 + i * 5.2; hull.lathe([(1.25, 2.35), (0.1, 2.95), (0.0, 3.0)], (s * 13.2, TOP, z), srgb(0xd8b46a), 'y', 10); hull.cyl(0.05, 2.6, (s * 13.2, TOP + 1.4, z), GREY, 'y', 5)
hull.tube([(7 + 3.4 * math.cos(t), TOP + 9.5 - t * 0.62, -19 + 3.4 * math.sin(t)) for t in (k * 0.3 for k in range(46))], 0.62, srgb(0x18a0b8), 10); hull.cyl(0.3, 9.4, (7, TOP + 4.8, -19), WHITE, 'y', 10)
fy = TOP + 3.7 # raked funnel with fins, a gold band and floodlit flanks
def fun(k, y): return [(math.cos(t) * 4.6 * k, y, -42 - (y - fy) * 0.42 + math.sin(t) * 7.6 * k) for t in (2 * math.pi * i / 36 for i in range(36))]
F = [(1.06, fy), (1.0, fy + 2), (0.94, fy + 5), (0.9, fy + 7.2), (0.89, fy + 8.6), (0.86, fy + 11), (0.8, fy + 11.8)]
for (k0, y0), (k1, y1), c in zip(F, F[1:], (NAVY, NAVY, NAVY, srgb(0xd8a840), NAVY, DARK)): hull.loft([fun(k0, y0), fun(k1, y1)][::-1], c, caps=False)
hull.add(fun(0.8, fy + 11.8), [list(range(36))[::-1]], DARK, False)
for s in (-1, 1): hull.loft([[(s * (3.9 + d), fy + 7.5 + d * 0.5 + h, -46 + z - d * 0.5) for h, z in ((0, -4), (0.5, 0), (0, 3.6), (-0.3, 0))] for d in (0, 5.5)][::s], WHITE)
for x, z in ((-1.8, -48.5), (1.8, -48.5), (0, -46)): hull.cyl(0.55, 2.4, (x, fy + 12.6, z), GREY, 'y', 12)
my = TOP + 6.9; hull.loft([[(x * k, my + h, H - 72 - h * 0.25 + z * k) for x, z in ((-1.6, -2), (1.6, -2), (1.1, 2), (-1.1, 2))][::-1] for k, h in ((1, 0), (0.55, 7), (0.25, 13))], WHITE)
for h, w in ((5, 7), (8.4, 5.4), (11, 3)): hull.box((w, 0.25, 0.5), (0, my + h, H - 72 - h * 0.25), WHITE, 0.05, 1); hull.box((w * 0.7, 0.35, 0.35), (0, my + h + 0.5, H - 71 - h * 0.25), GREY, 0.05, 1)
for x, z, k in ((-7, 34, 2.1), (7, 34, 2.1), (0, -56, 2.4), (-6, -34, 1.4), (6, -34, 1.4)): hull.ball(k, (x, (a + 3.4 if z > 0 else fy + 0.6) + k * 0.8, z), WHITE, seg=18)
# lifeboats under their davits
for s in (-1, 1):
    for i in range(11):
        z = -80 + i * 13.6; x = s * (B / 2 - 0.6)
        prof = [(-5.0, 0.35), (-4.4, 0.8), (-2.5, 1.0), (2.5, 1.0), (4.2, 0.8), (5.0, 0.3)]; sec = lambda k: [(math.cos(t) * 1.55 * k, math.sin(t) * (1.25 if math.sin(t) < 0 else 1.45) * k) for t in (2 * math.pi * j / 14 for j in range(14))]
        rg = [[(x + px, 15.4 + py, z + dz) for px, py in sec(k)] for dz, k in prof]; hull.loft([g_[::-1] for g_ in rg], ORANGE); hull.box((3.2, 0.9, 8.4), (x, 14.9, z), WHITE, 0.4, 2); hull.box((3.15, 0.35, 6.4), (x, 16.0, z), GLASS, 0.05, 1)
        for e in (-4.2, 4.2): hull.box((0.35, 3.6, 0.35), (s * (B / 2 - 2.3), 15.4, z + e), WHITE, 0.05, 1); hull.box((2.6, 0.3, 0.3), (s * (B / 2 - 1.3), 17.0, z + e), WHITE, 0.05, 1)
# bow: helipad, windlasses, bulwark light; dressed overall with strings of lamps from bow to mast to funnel to stern
hull.cyl(6.0, 0.2, (0, 13.6, H - 34), srgb(0x3a5a48), 'y', 40); [hull.tube([(math.cos(t) * 5.2, 13.75, H - 34 + math.sin(t) * 5.2) for t in (2 * math.pi * k / 40 for k in range(40))], 0.12, WHITE, 4, closed=True)]
for s in (-1, 1): hull.box((0.5, 0.05, 4), (s * 1.3, 13.75, H - 34), WHITE, 0, 1); hull.cyl(0.7, 1.6, (s * 3.2, 14.2, H - 21), GREY, 'x', 14)
hull.box((2.2, 0.05, 0.5), (0, 13.75, H - 34), WHITE, 0, 1)
def string(p, q, sag, n):
    for k in range(n + 1): t = k / n; c = Vector(p).lerp(Vector(q), t); glow.bm(lambda b: bmesh.ops.create_icosphere(b, subdivisions=1, radius=0.2), (1, 0.86, 0.6), Matrix.Translation(c - Vector((0, sag * 4 * t * (1 - t), 0))))
mast, stack = (0, my + 13, H - 75.2), (0, fy + 14, -47); string((0, 15.5, H + 1), mast, 3, 34); string(mast, stack, 7, 46); string(stack, (0, 22, -H + 4), 4, 32)
for z in (H - 70, H - 64): glow.box((0.5, 0.5, 0.5), (0, my + 13.4, H - 75.4), (1, 1, 1), 0, 1)
glow.box((0.6, 0.6, 0.6), (B / 2 + 4.0, yb + 3.2, H - 63), (1, 0.02, 0.01), 0, 1); glow.box((0.6, 0.6, 0.6), (-B / 2 - 4.0, yb + 3.2, H - 63), (0.02, 1, 0.15), 0, 1)
for s in (-1, 1): # portholes in the topsides
    for yy in (4.6, 7.4):
        for i in range(52): z = -100 + i * 3.2; glow.add([(s * (half(z + dz, yy + dy) + 0.05), yy + dy, z + dz) for dy, dz in ((-0.45, -0.45), (-0.45, 0.45), (0.45, 0.45), (0.45, -0.45))], [[0, 1, 2, 3] if s < 0 else [3, 2, 1, 0]], (0.9, 0.62, 0.32) if (i * 7 + int(yy)) % 5 else (0.03, 0.03, 0.035), False)
reset(); o = [p.object(sharp=30, weld=1e-3) for p in (hull, cabins, glow, water)]
export(OUT, o + [lighter(o[0], 'hull_far', 0.22)])
