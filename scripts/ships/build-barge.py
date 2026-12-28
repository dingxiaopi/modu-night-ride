"""Self-propelled sand barge of the Yangtze delta, 68 m long, 12.5 m in the beam, bow towards +z, waterline at y 0, deep laden: blue topsides over a rusty
black hull, one long hold heaped with river sand, white wheelhouse right aft. Rust and grain are added by src/river.ts. Run: Blender -b -P scripts/ships/build-barge.py -- <output.glb>"""
import sys, os, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'vehicles'))
from kit import *
from mathutils import noise
OUT = sys.argv[sys.argv.index('--') + 1]; random.seed(8)
L, B = 68.0, 12.5; H = L / 2
BLUE, BLACK, RUST, WHITE, GREEN, GREY, DARK, RED, ORANGE = [srgb(c) for c in (0x2c5c92, 0x1b1c1e, 0x6a2f1a, 0xe4e6e2, 0x2f6b50, 0x8b9094, 0x141517, 0x8c1f18, 0xe8601c)]
hull, sand, glow = Part('hull'), Part('sand'), Part('glow')
fbm = lambda x, y, z, o=4: sum(noise.noise(Vector((x, y, z)) * 2 ** k) / 2 ** k for k in range(o))
tone = lambda c, k: tuple(v * k for v in c)
blend = lambda a, b, t: tuple(mix(p, q, min(1, max(0, t))) for p, q in zip(a, b))
def half(z, y):
    bow = max(0, (z - (H - 10)) / (10 + 1.1 * smooth(0, 4, y))); aft = max(0, (-z - (H - 6)) / 6); up = smooth(-1, 2.4, y)
    return B / 2 * (1 - min(1, bow) ** mix(2.0, 3.1, up)) ** 0.8 * (1 - mix(0.4, 0.16, up) * min(1, aft) ** 2.2)
stem = lambda y: H - 1.6 + 2.6 * smooth(-0.5, 4.4, y)
sheer = lambda z: 2.2 + 1.9 * smooth(-15.4, -16.8, z) + 2.1 * smooth(23.6, 25.4, z) + 0.25 * smooth(26, 34, z)
# ---- shell: rust weeps from the rubbing strake and gathers at the waterline
N, M = 104, 10; ST = [0.5 - 0.5 * math.cos(math.pi * i / N) * 0.35 - 0.65 * (0.5 - i / N) for i in range(N + 1)]
def side(t, k):
    z0 = -H + L * t; top = sheer(z0); y = mix(-0.9, top, k / M); z = -H + (stem(y) + H) * t; return (half(z, y) if t < 1 else 0.0, y, z)
for s in (1, -1):
    for i in range(N):
        for k in range(M):
            q = [side(ST[i], k), side(ST[i + 1], k), side(ST[i + 1], k + 1), side(ST[i], k + 1)]; x, y, z = [sum(p[a] for p in q) / 4 for a in range(3)]
            c = BLUE if y > 1.45 else BLACK
            hull.add([(s * a, b, d) for a, b, d in q], [[0, 1, 2, 3] if s < 0 else [3, 2, 1, 0]], c)
for k in range(M): a, b = side(0, k), side(0, k + 1); hull.add([(-a[0], a[1], a[2]), (a[0], a[1], a[2]), (b[0], b[1], b[2]), (-b[0], b[1], b[2])], [[3, 2, 1, 0]], BLUE if a[1] > 1.4 else BLACK, False)
def lid(z0, z1, y, c, inset=0.12, n=20):
    P = [(max(0.02, half(z, y) - inset), y, z) for z in (mix(z0, z1, i / n) for i in range(n + 1))]; hull.add([(-x, y, z) for x, y, z in P] + P, [[i, i + n + 1, i + n + 2, i + 1] for i in range(n)], c, False)
lid(-H + 0.1, 33.9, 2.12, tone(GREEN, 0.55), n=40); lid(-H + 0.1, -16.2, 3.2, GREEN); lid(24.6, 34.2, 3.4, GREEN)
for z, y0 in ((-16.2, 2.1), (24.6, 2.1)): hull.box((B - 0.5, 1.25, 0.1), (0, y0 + 0.62, z), BLUE, 0.02, 1)
for s in (-1, 1): # rubbing strake, gunwale cap, tyres
    hull.tube([(s * (half(z, 1.45) + 0.05), 1.45, z) for z in (mix(-H + 0.3, H - 1.5, i / 50) for i in range(51))], 0.11, tone(BLACK, 1.4), 6)
    hull.tube([(s * half(z, sheer(z)), sheer(z) + 0.02, z) for z in (mix(-H, H + 0.4, i / 110) for i in range(111))], 0.075, tone(WHITE, 0.75), 6)
    for i, z in enumerate((-31, -27.5, -24, -20.5, -14, -7, 0, 7, 14, 21, 27)):
        x = s * (half(z, 1.2) + 0.2); y = 1.55 if -16 < z < 24 else 2.2
        hull.tube([(x, y + 0.42 * math.cos(a), z + 0.42 * math.sin(a)) for a in (2 * math.pi * k / 14 for k in range(14))], 0.15, DARK, 7, closed=True); hull.tube([(x - s * 0.1, y + 0.4, z), (x - s * 0.18, sheer(z), z)], 0.025, GREY, 4)
# ---- hold: ribbed coaming and the sand, dropped by a grab in a row of soft overlapping heaps
Z0, Z1, W = -13.6, 22.6, 5.05
for s in (-1, 1):
    hull.box((0.1, 1.45, Z1 - Z0), (s * W, 2.85, (Z0 + Z1) / 2), BLUE, 0.02, 1); hull.box((0.34, 0.1, Z1 - Z0 + 0.3), (s * (W + 0.05), 3.6, (Z0 + Z1) / 2), tone(BLUE, 0.8), 0.02, 1)
    n = 24
    for i in range(n + 1): z = mix(Z0, Z1, i / n); hull.box((0.26, 1.3, 0.07), (s * (W + 0.16), 2.85, z), BLUE, 0.01, 1)
    hull.tube([(s * 5.98, 3.2, z) for z in (Z0, Z1)], 0.022, tone(WHITE, 0.7), 5); hull.tube([(s * 5.98, 2.72, z) for z in (Z0, Z1)], 0.018, tone(WHITE, 0.7), 5)
    for i in range(19): z = mix(Z0, Z1, i / 18); hull.box((0.045, 1.05, 0.045), (s * 5.98, 2.68, z), tone(WHITE, 0.7), 0, 1)
for z in (Z0, Z1): hull.box((W * 2 + 0.2, 1.45, 0.1), (0, 2.85, z), BLUE, 0.02, 1); hull.box((W * 2 + 0.4, 0.1, 0.34), (0, 3.6, z), tone(BLUE, 0.8), 0.02, 1)
heaps = [(random.uniform(-0.6, 0.6), z, random.uniform(1.0, 1.45), random.uniform(3.4, 4.2)) for z in (-9.6, -4.4, 0.8, 6.2, 11.6, 17.4)]
def heap(x, z):
    e = min(1, (W - abs(x)) / 1.0, (z - Z0) / 1.6, (Z1 - z) / 1.6); g = [h * math.exp(-(((x - a) / 2.9) ** 2 + ((z - b) / r) ** 2)) for a, b, h, r in heaps]; m = sum(v ** 3 for v in g) ** (1 / 3)
    return 3.15 + 0.35 * smooth(0, 1, e) + m * smooth(0, 1, e) + 0.09 * fbm(x * 0.7, z * 0.7, 2) + 0.03 * fbm(x * 2.6, z * 2.6, 5, 3)
nx, nz = 26, 92; G = [[(mix(-W + 0.05, W - 0.05, i / nx), 0, mix(Z0 + 0.05, Z1 - 0.05, j / nz)) for i in range(nx + 1)] for j in range(nz + 1)]
G = [[(x, heap(x, z), z) for x, _, z in r] for r in G]
for j in range(nz):
    for i in range(nx):
        sand.add([G[j][i], G[j + 1][i], G[j + 1][i + 1], G[j][i + 1]], [[0, 1, 2, 3]], srgb(0x94795a))
# ---- accommodation right aft: two white tiers and a wheelhouse, open galleries with rails, lit windows
def rail(pts, y, c=tone(WHITE, 0.85), closed=False):
    for h, r in ((1.0, 0.028), (0.66, 0.016), (0.33, 0.016)): hull.tube([(x, y + h, z) for x, z in pts], r, c, 5, closed=closed)
    P = pts + pts[:1] if closed else pts
    for (a, b), (c_, d) in zip(P, P[1:]):
        k = max(1, round(math.hypot(c_ - a, d - b) / 1.3))
        for i in range(k + 1): hull.box((0.036, 1.0, 0.036), (mix(a, c_, i / k), y + 0.5, mix(b, d, i / k)), c, 0, 1)
def window(x, y, z, w, h, side_, lit): # frame, then the pane just proud of the wall
    f, p = (0.05, h + 0.14, w + 0.14), (0.06, h, w)
    if side_ in 'fb': f, p = f[::-1], p[::-1]
    hull.box(f, (x, y, z), DARK, 0.01, 1); glow.box(p, (x, y, z), tone((1.0, 0.66, 0.34), lit) if lit > 0.05 else (0.012, 0.018, 0.028), 0, 1)
def tier(w, z0, z1, y, h, c, over=0.75):
    hull.box((w, h, z1 - z0), (0, y + h / 2, (z0 + z1) / 2), c, 0.08, 2); hull.box((w + over * 2, 0.12, z1 - z0 + over * 2), (0, y + h + 0.06, (z0 + z1) / 2), tone(WHITE, 0.9), 0.03, 1); hull.box((w + over * 2 + 0.02, 0.05, z1 - z0 + over * 2 + 0.02), (0, y + h + 0.02, (z0 + z1) / 2), BLUE, 0, 1)
tier(9.6, -30.6, -17.6, 3.2, 2.45, WHITE); tier(7.8, -28.8, -18.4, 5.77, 2.35, WHITE, 0.9)
for s in (-1, 1):
    for i in range(6): 
        if i != 3: window(s * 4.8, 4.75, -29.3 + i * 2.1, 0.85, 0.7, 's', random.choice((0, 0.5, 0.95, 0.75)))
        if i < 5 and i != 2: window(s * 3.9, 7.2, -27.7 + i * 2.05, 0.9, 0.8, 's', random.choice((0, 0.9, 0.6, 0.3)))
    hull.box((0.06, 1.9, 0.8), (s * 4.81, 4.2, -23.0), tone(BLUE, 0.7), 0.02, 1); hull.box((0.06, 1.85, 0.78), (s * 3.91, 6.75, -23.6), tone(BLUE, 0.7), 0.02, 1); glow.ball(0.09, (s * 4.95, 5.4, -22.3), (1.6, 1.2, 0.7), seg=8)
    hull.tube([(s * 3.97, 7.0 + 0.27 * math.cos(a), -22.6 + 0.27 * math.sin(a)) for a in (2 * math.pi * k / 14 for k in range(14))], 0.065, ORANGE, 6, closed=True)
for x in (-3.2, -1.1, 1.1, 3.2): window(x, 4.75, -17.6, 0.9, 0.7, 'f', random.choice((0, 0.7, 0.4)))
for x in (-2.7, -0.9, 0.9, 2.7): window(x, 7.2, -18.4, 0.95, 0.8, 'f', random.choice((0.2, 0.8, 0.5)))
rail([(-5.45, -31.2), (5.45, -31.2), (5.45, -17.0), (-5.45, -17.0)], 5.77, closed=True); rail([(-4.7, -29.6), (4.7, -29.6), (4.7, -17.6), (-4.7, -17.6)], 8.24, closed=True)
# wheelhouse: raked glass all round under a peaked roof
yw, zw0, zw1, ww = 8.24, -25.2, -18.9, 6.6
hull.box((ww, 1.0, zw1 - zw0), (0, yw + 0.5, (zw0 + zw1) / 2), WHITE, 0.06, 2); hull.box((ww + 1.5, 0.2, zw1 - zw0 + 1.7), (0, yw + 2.45, (zw0 + zw1) / 2 + 0.2), WHITE, 0.08, 2); hull.box((ww + 1.54, 0.07, zw1 - zw0 + 1.74), (0, yw + 2.36, (zw0 + zw1) / 2 + 0.2), BLUE, 0.01, 1)
lo = [(-ww / 2, zw0), (ww / 2, zw0), (ww / 2, zw1), (-ww / 2, zw1)]; hi = [(-ww / 2 - 0.12, zw0 - 0.05), (ww / 2 + 0.12, zw0 - 0.05), (ww / 2 + 0.12, zw1 + 0.38), (-ww / 2 - 0.12, zw1 + 0.38)]
for i in range(4):
    a, b, c, d = lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]; n = 5
    for k in range(n):
        P = lambda t, u: (mix(mix(a[0], b[0], t), mix(d[0], c[0], t), u), yw + 1.0 + 1.36 * u, mix(mix(a[1], b[1], t), mix(d[1], c[1], t), u)); t0, t1 = k / n, (k + 1) / n
        for u0, u1, g in ((0, 0.45, 0.10), (0.45, 1, 0.19)): glow.add([P(t0, u0), P(t1, u0), P(t1, u1), P(t0, u1)], [[0, 1, 2, 3]], (g, g * 0.72, g * 0.45), False) # dim, so the helmsman can see out
        hull.tube([P(t0, 0), P(t0, 1)], 0.055, WHITE, 6)
# roof gear: mast with radar and lamps, aerials, searchlight, funnel, flag
yr = yw + 2.55; hull.cyl(0.1, 3.6, (0, yr + 1.8, -23.4), WHITE, 'y', 10, r2=0.06); hull.box((2.6, 0.08, 0.1), (0, yr + 2.5, -23.4), WHITE, 0.01, 1); hull.box((1.9, 0.14, 0.2), (0, yr + 1.75, -22.9), WHITE, 0.04, 2); hull.cyl(0.16, 0.3, (0, yr + 1.5, -22.9), GREY, 'y', 10)
for x in (-2.7, -2.2, 2.5): hull.tube([(x, yr, -24.4), (x, yr + 2.9 + x * 0.2, -24.4)], 0.018, WHITE, 4)
hull.cyl(0.22, 0.34, (1.6, yr + 0.45, -19.4), GREY, 'z', 14); hull.cyl(0.04, 0.4, (1.6, yr + 0.15, -19.4), GREY, 'y', 6)
hull.box((1.9, 2.6, 2.2), (0, 9.3, -28.2), BLUE, 0.2, 3); hull.box((1.94, 0.5, 2.24), (0, 9.8, -28.2), WHITE, 0.1, 2)
for x in (-0.4, 0.4): hull.cyl(0.17, 1.0, (x, 11.0, -28.5), DARK, 'y', 10)
hull.tube([(0, 5.8, -32.9), (0, 8.6, -33.5)], 0.03, WHITE, 6); fl = [(mix(0, 0.16, u) * math.sin(u * 7), 8.45 - v * 0.85 - 0.12 * u, -33.5 - u * 1.3) for v in (0, 1) for u in (i / 8 for i in range(9))]; hull.add(fl, [[i, i + 1, i + 10, i + 9] for i in range(8)], srgb(0xd01818))
# working gear on the after deck and forecastle
for s in (-1, 1):
    for z in (-32.2, 27.4, 30.2): 
        for d in (-0.28, 0.28): hull.cyl(0.13, 0.6, (s * 3.4 * (0.75 if z > 30 else 1), 3.6, z + d), DARK, 'y', 10, bevel=0.03)
    hull.cyl(0.42, 0.9, (s * 1.35, 4.0, 29.2), tone(GREEN, 0.7), 'x', 16, bevel=0.05); hull.box((0.25, 0.9, 0.9), (s * 0.75, 3.85, 29.2), GREY, 0.05, 1)
    x = half(31.4, 2.2); hull.box((0.18, 0.95, 0.22), (s * (x + 0.1), 2.3, 31.4), DARK, 0.04, 1); hull.box((0.2, 0.2, 0.9), (s * (x + 0.12), 1.85, 31.4), DARK, 0.06, 1)
hull.cyl(0.09, 5.2, (0, 6.0, 26.4), WHITE, 'y', 10, r2=0.05); hull.box((1.4, 0.07, 0.08), (0, 7.6, 26.4), WHITE, 0.01, 1); hull.box((2.0, 1.1, 1.6), (0, 3.9, 25.9), BLUE, 0.06, 2)
hull.lathe([(0.0, 0.0), (0.5, 0.02), (0.62, 0.1), (0.4, 0.28), (0.0, 0.32)], (2.4, 3.4, 26.6), srgb(0xb79a63), 'y', 14)
for a, b in (((0, 8.4, 26.4), (0, yr + 3.3, -23.4)),): hull.tube([Vector(a).lerp(Vector(b), t) - Vector((0, 4 * 1.1 * t * (1 - t), 0)) for t in (i / 24 for i in range(25))], 0.014, DARK, 4)
for p, c, r in (((0, 8.7, 26.4), (4, 3.8, 3.2), 0.13), ((0, yr + 3.7, -23.4), (4, 3.8, 3.2), 0.13), ((ww / 2 + 0.8, yr - 0.4, -20), (3.5, 0.06, 0.03), 0.13), ((-ww / 2 - 0.8, yr - 0.4, -20), (0.05, 3.2, 0.5), 0.13), ((0, 6.4, -31.4), (2.4, 1.7, 0.9), 0.12), ((0, 5.35, -17.35), (2.4, 1.7, 0.9), 0.12)): glow.ball(r, p, c, seg=10)
reset(); o = [p.object(sharp=32, weld=1e-3) for p in (hull, sand, glow)]
export(OUT, o + [lighter(o[0], 'hull_far', 0.2)])
