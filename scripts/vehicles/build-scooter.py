"""Delivery scooter facing +z. `skin` takes the rider's livery; the riding pose relies on the grips (0.325, 1.06, 0.312), the seat top (y 0.825) and the foot board (y 0.365).
Run: Blender -b -P scripts/vehicles/build-scooter.py -- <output.glb>"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
OUT = sys.argv[sys.argv.index('--') + 1]
W, BLACK, RUB, DGREY, STEEL, CHROME = (1, 1, 1), srgb(0x1b1c20), srgb(0x121316), srgb(0x34373d), srgb(0x8d939a), srgb(0xc6cbd1)
FZ, BZ, R = 0.67, -0.6, 0.235

def spline(keys, n):
    """Smooth rows of numbers."""
    m = len(keys[0]); K = [np.array(k, float) for k in keys]; out = []
    for i in range(n):
        t = i / (n - 1) * (len(K) - 1); k = min(int(t), len(K) - 2); t -= k; g = lambda q: K[q] if 0 <= q < len(K) else (2 * K[0] - K[1] if q < 0 else 2 * K[-1] - K[-2]); a, b, c, d = g(k - 1), g(k), g(k + 1), g(k + 2)
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out

skin, rest, metal, lamp, wheelF, wheelR = Part('skin'), Part('rest'), Part('metal'), Part('lamp'), Part('wheel'), Part('wheel_rear')

# ---- leg shield: a shell with a raised spine and wings that sweep back round the legs
def shield(y, w, z, bulge, sweep, spine): # one row across, from right to left
    row = []
    for i in range(25):
        u = i / 12 - 1; s = abs(u); f = z + bulge * (1 - s * s) - sweep * smooth(0.55, 1.0, s) ** 1.3 + spine * smooth(0.42, 0.3, s); row.append((u * w, y + 0.012 * s * s, f))
    return row
rows = spline([(0.335, 0.115, 0.43, 0.02, 0.015, 0.0), (0.42, 0.15, 0.452, 0.03, 0.03, 0.006), (0.56, 0.187, 0.497, 0.042, 0.055, 0.012), (0.72, 0.202, 0.518, 0.05, 0.08, 0.014), (0.86, 0.188, 0.5, 0.05, 0.075, 0.012), (0.955, 0.145, 0.462, 0.042, 0.05, 0.006), (1.0, 0.085, 0.43, 0.025, 0.02, 0.0)], 26)
outer = [shield(*r) for r in rows]; inner = [[(x * 0.955, y, z - 0.026 - 0.01 * (1 - (x / max(1e-3, r[1])) ** 2)) for x, y, z in o] for o, r in zip(outer, rows)]
skin.loft([o + i[::-1] for o, i in zip(outer, inner)][::1], W)
# black centre insert with a light blade, horn slots
ins = [[(x * k, y, z + 0.004) for x, y, z in o[8:17]] for o, k in zip(outer[6:22], [mix(0.72, 1.0, smooth(0, 5, i)) * mix(1, 0.55, smooth(9, 15, i)) for i in range(16)])]
rest.loft(ins, BLACK, closed=False, caps=False)
for k in range(5): rest.box((0.085 - k * 0.006, 0.006, 0.012), (0, 0.6 + k * 0.017, 0.583 + 0.0014 * k), DGREY, 0.002, 1)
# inner leg panel: glove box, hook, key
ip = spline([(0.38, 0.1, 0.392), (0.5, 0.15, 0.425), (0.7, 0.165, 0.448), (0.86, 0.15, 0.44), (0.96, 0.1, 0.418)], 14)
rest.loft([[(w * (i / 6 - 1), y, z - 0.03 - 0.018 * (1 - (i / 6 - 1) ** 4)) for i in range(13)][::-1] for y, w, z in ip], BLACK, closed=False, caps=False)
rest.box((0.2, 0.13, 0.02), (0, 0.73, 0.392), DGREY, 0.012, 3, Matrix.Rotation(-0.1, 4, 'X')); rest.box((0.05, 0.012, 0.014), (0, 0.782, 0.379), BLACK, 0.004, 2)
metal.tube([(0, 0.87, 0.395), (0, 0.868, 0.365), (0, 0.84, 0.352), (0, 0.832, 0.37)], 0.005, CHROME, 8, 10); metal.cyl(0.014, 0.01, (0.085, 0.86, 0.396), CHROME, 'z', 16)
# front indicators set into the wings
for s in (-1, 1): lamp.tube([(s * 0.12, 0.93, 0.487), (s * 0.158, 0.885, 0.473), (s * 0.183, 0.82, 0.462)], [0.004, 0.009, 0.004], (0.42, 0.13, 0.0), 8, 12)

# ---- handlebar cowl with a round lamp and halo
cowl = spline([(0.388, 0.085, 1.048, 0.034), (0.4, 0.112, 1.05, 0.052), (0.43, 0.118, 1.055, 0.066), (0.485, 0.098, 1.04, 0.071), (0.515, 0.08, 1.032, 0.069)], 12)
sq = lambda a, e: math.copysign(abs(a) ** e, a)
skin.loft([[(w * sq(math.cos(a), 0.75), y + h * sq(math.sin(a), 0.75), z) for a in (2 * math.pi * k / 32 for k in range(32))] for z, w, y, h in cowl], W)
LC = (0, 1.032)
rest.lathe([(0.0, 0.512), (0.05, 0.512), (0.058, 0.523), (0.066, 0.527), (0.071, 0.523), (0.072, 0.505)], (LC[0], LC[1], 0), BLACK, 'z', 40)
ring = lambda r, z, n=40: [(r * math.cos(a), LC[1] + r * math.sin(a), z) for a in (2 * math.pi * k / n for k in range(n))]
lamp.tube(ring(0.0555, 0.5265), 0.0042, (0.36, 0.4, 0.47), 6, closed=True)
for y in (0.021, -0.021): lamp.ball(0.0165, (0, LC[1] + y, 0.514), (0.5, 0.485, 0.43), (1.5, 0.85, 0.55), 18); metal.tube([(0.03 * math.cos(a), LC[1] + y + 0.0175 * math.sin(a), 0.517) for a in (2 * math.pi * k / 24 for k in range(24))], 0.0025, CHROME, 5, closed=True)
# instrument pod, phone holder (their pictures are added in scooter.ts), bars and controls
rest.box((0.2, 0.034, 0.105), (0, 1.086, 0.357), BLACK, 0.014, 3, Matrix.Rotation(-0.5, 4, 'X'))
rest.tube([(0.09, 1.075, 0.35), (0.095, 1.13, 0.345)], 0.008, BLACK, 8); rest.box((0.084, 0.164, 0.012), (0.095, 1.18, 0.335), BLACK, 0.005, 2, Matrix.Rotation(0.42, 4, 'X'))
for s in (-1, 1): rest.box((0.012, 0.03, 0.022), (0.095 + s * 0.043, 1.175, 0.337), DGREY, 0.003, 1, Matrix.Rotation(0.42, 4, 'X'))
metal.tube([(-0.385, 1.055, 0.292), (-0.33, 1.059, 0.312), (-0.24, 1.057, 0.345), (-0.1, 1.05, 0.38), (0.1, 1.05, 0.38), (0.24, 1.057, 0.345), (0.33, 1.059, 0.312), (0.385, 1.055, 0.292)], 0.0115, DGREY, 10, 30)
for s in (-1, 1):
    a, b = Vector((s * 0.268, 1.0585, 0.335)), Vector((s * 0.385, 1.056, 0.292)); d = (b - a)
    prof = [0.0205, 0.019, 0.02, 0.02, 0.0205, 0.0195, 0.022, 0.0215]; rest.tube([a + d * (k / 7) for k in range(8)], prof, RUB, 14)
    for k in range(9): c = a + d * (0.1 + k * 0.09); rest.tube([c + Vector((0, math.cos(q), math.sin(q))) * 0.0208 for q in (2 * math.pi * j / 14 for j in range(14))], 0.0018, DGREY, 4, closed=True)
    metal.cyl(0.021, 0.012, b + d * 0.05, STEEL, 'x', 16, bevel=0.003)
    rest.box((0.055, 0.046, 0.044), (s * 0.232, 1.06, 0.349), BLACK, 0.012, 3, Matrix.Rotation(s * 0.36, 4, 'Y'))
    for k, c in enumerate((0xb81c14, 0xd8d8d8, 0xd89018)): rest.box((0.011, 0.008, 0.006), (s * (0.217 + k * 0.014), 1.066 + (k % 2) * 0.008, 0.327 - k * 0.005), srgb(c), 0.002, 1)
    metal.tube([(s * 0.222, 1.06, 0.373), (s * 0.27, 1.056, 0.39), (s * 0.34, 1.052, 0.37), (s * 0.375, 1.05, 0.348)], [0.007, 0.006, 0.0055, 0.007], STEEL, 8, 14)
    metal.cyl(0.018, 0.028, (s * 0.19, 1.083, 0.365), DGREY, 'y', 14, bevel=0.003)
    rest.tube([(s * 0.21, 1.055, 0.372), (s * 0.17, 1.1, 0.44), (s * 0.1, 1.06, 0.47), (s * 0.075, 0.97, 0.45)], 0.0036, RUB, 6, 14)
    # mirrors: threaded stem, shell, glass
    metal.tube([(s * 0.245, 1.075, 0.352), (s * 0.262, 1.16, 0.37), (s * 0.31, 1.235, 0.385), (s * 0.33, 1.255, 0.39)], 0.0052, BLACK, 8, 14); metal.cyl(0.009, 0.018, (s * 0.246, 1.085, 0.354), STEEL, 'y', 6)
    shell = [(0.0, 0.03), (0.035, 0.026), (0.055, 0.014), (0.062, 0.0), (0.06, -0.004), (0.055, -0.004)]
    rest.bm(lambda b: None, BLACK); t = Part('m').lathe(shell, (0, 0, 0), BLACK, 'z', 28); rest.join(Part('x').add([(x * 1.18, y * 0.76, z) for x, y, z in t.v], t.f, BLACK), (s * 0.345, 1.275, 0.392))
    metal.add([(s * 0.345, 1.275, 0.3895)] + [(s * 0.345 + 0.0555 * 1.18 * math.cos(q), 1.275 + 0.0555 * 0.76 * math.sin(q), 0.3895) for q in (2 * math.pi * k / 28 for k in range(28))], [[0, 1 + (k + 1) % 28, 1 + k] for k in range(28)], srgb(0x5c6673), False)

# ---- foot board: coloured side sills, ribbed mat, battery below
for s in (-1, 1):
    st = spline([(0.45, 0.112, 0.345, 0.03), (0.34, 0.138, 0.325, 0.035), (0.15, 0.158, 0.318, 0.038), (-0.05, 0.163, 0.325, 0.045), (-0.17, 0.155, 0.345, 0.06)], 14)
    skin.loft([[(s * (x + 0.016 * sq(math.cos(a), 0.7)), y + h * sq(math.sin(a), 0.7), z) for a in (2 * math.pi * k / 16 for k in range(16))][::s] for z, x, y, h in st], W)
rest.box((0.31, 0.03, 0.58), (0, 0.346, 0.13), BLACK, 0.01, 2); rest.box((0.27, 0.01, 0.46), (0, 0.362, 0.14), RUB, 0.004, 1)
for k in range(-6, 7): rest.box((0.009, 0.006, 0.42), (k * 0.0195, 0.3685, 0.14), DGREY, 0.002, 1)
rest.box((0.25, 0.11, 0.46), (0, 0.27, 0.1), BLACK, 0.03, 3)
for s in (-1, 1): metal.tube([(s * 0.1, 0.235, 0.36), (s * 0.12, 0.215, 0.1), (s * 0.1, 0.235, -0.2)], 0.011, DGREY, 8, 10)

# ---- body under the seat: dark core, coloured side covers with a crease, tail
def body(z, w, y0, y1, e, x0=0.0): # superellipse, widest above the middle
    out = []
    for k in range(36):
        a = 2 * math.pi * k / 36; c, s = sq(math.cos(a), e), sq(math.sin(a), e); y = (y0 + y1) / 2 + s * (y1 - y0) / 2; g = 1 - 0.28 * max(0, -s) ** 1.6 + 0.0
        out.append((c * w * g, y, z))
    return out
core = spline([(-0.075, 0.09, 0.335, 0.715, 0.55), (-0.12, 0.118, 0.33, 0.735, 0.55), (-0.3, 0.135, 0.35, 0.74, 0.55), (-0.5, 0.118, 0.43, 0.733, 0.6), (-0.7, 0.088, 0.53, 0.73, 0.7), (-0.86, 0.058, 0.6, 0.72, 0.8), (-0.91, 0.035, 0.635, 0.705, 0.9)], 26)
rest.loft([body(*k) for k in core], BLACK)
def cover(s): # panel standing proud of the core, lower edge sweeping up to the tail
    rowz = spline([(-0.115, 0.146, 0.41, 0.722), (-0.2, 0.156, 0.41, 0.73), (-0.3, 0.163, 0.43, 0.735), (-0.46, 0.161, 0.49, 0.732), (-0.62, 0.143, 0.56, 0.73), (-0.78, 0.113, 0.618, 0.728), (-0.89, 0.075, 0.655, 0.72), (-0.935, 0.03, 0.678, 0.71)], 30); o = []; q = []
    for z, w, a, b in rowz:
        line = []
        for k in range(13):
            t = k / 12; y = mix(a, b, t); line.append((w * (1 - 0.2 * (1 - t) ** 2.4 - 0.1 * t ** 5) + 0.007 * math.exp(-((t - 0.56) / 0.09) ** 2), y))
        o.append([(s * x, y, z) for x, y in line]); q.append([(s * (x - 0.034), mix(y, (a + b) / 2, 0.06), z) for x, y in line])
    skin.loft([(m + n[::-1])[::-s] for m, n in zip(o, q)], W)
for s in (-1, 1): cover(s)
for s in (-1, 1): # vents, badge strip, reflector
    for k in range(4): rest.box((0.008, 0.05, 0.008), (s * 0.158, 0.51 + 0.012 * k, -0.235 - k * 0.022), BLACK, 0.002, 1, Matrix.Rotation(0.5, 4, 'X'))
    metal.tube([(s * 0.1585, 0.655, -0.24), (s * 0.166, 0.66, -0.33), (s * 0.1645, 0.668, -0.44)], 0.0035, CHROME, 6, 10); lamp.box((0.006, 0.02, 0.055), (s * 0.158, 0.55, -0.42), (0.22, 0.07, 0.0), 0.004, 2, Matrix.Rotation(-0.3, 4, 'X'))
# saddle: stitched two-step cushion, top at y 0.825
st = spline([(-0.05, 0.05, 0.742, 0.755, 0.8), (-0.08, 0.085, 0.722, 0.79, 0.7), (-0.2, 0.128, 0.718, 0.818, 0.6), (-0.38, 0.15, 0.72, 0.823, 0.55), (-0.5, 0.148, 0.722, 0.829, 0.55), (-0.56, 0.143, 0.724, 0.842, 0.55), (-0.68, 0.13, 0.728, 0.838, 0.6), (-0.74, 0.1, 0.735, 0.818, 0.7), (-0.755, 0.05, 0.75, 0.795, 0.8)], 30)
rest.loft([[(w * sq(math.cos(a), e) * (1 - 0.06 * max(0, math.sin(a)) ** 2), (y0 + y1) / 2 + sq(math.sin(a), e) * (y1 - y0) / 2 - (0.008 * (1 - abs(math.cos(a))) if math.sin(a) > 0 else 0), z) for a in (2 * math.pi * k / 32 for k in range(32))] for z, w, y0, y1, e in st], srgb(0x202125))
for s in (-1, 1): rest.tube([(s * (k[1] * 0.93 + 0.0), k[3] - 0.018, k[0]) for k in st[3:-3]], 0.0032, srgb(0x55585e), 5)
rest.tube([(-0.137, 0.822, -0.535), (-0.08, 0.834, -0.535), (0, 0.832, -0.535), (0.08, 0.834, -0.535), (0.137, 0.822, -0.535)], 0.003, srgb(0x55585e), 5, 12)

# ---- front end: steering stem, fork legs with boots, mudguard, brake disc and calliper
metal.tube([(0, 0.99, 0.42), (0, 0.7, 0.505), (0, 0.55, 0.555)], 0.024, DGREY, 12, 8); metal.box((0.2, 0.034, 0.06), (0, 0.545, 0.558), DGREY, 0.012, 2)
for s in (-1, 1):
    metal.tube([(s * 0.083, 0.56, 0.555), (s * 0.083, 0.4, 0.61)], 0.0125, CHROME, 14); rest.tube([(s * 0.083, 0.45, 0.592), (s * 0.083, 0.42, 0.603)], 0.018, RUB, 14); metal.tube([(s * 0.083, 0.425, 0.602), (s * 0.083, 0.24, 0.664), (s * 0.083, 0.215, 0.672)], 0.0185, DGREY, 14)
def guard(part, z, rr, a0, a1, half, color, n=26, drop=0.02):
    sec = [(u * half, -drop * abs(u) ** 2.6) for u in (k / 5 - 1 for k in range(11))]; sec += [(x * 0.94, h - 0.005) for x, h in sec[::-1]]
    out = []
    for k in range(n + 1):
        a = mix(a0, a1, k / n); e = mix(0.55, 1, smooth(0, 0.12, k / n) * smooth(1, 0.88, k / n)); out.append([(x * e, R + math.sin(a) * (rr + h), z + math.cos(a) * (rr + h)) for x, h in sec])
    part.loft(out, color)
guard(skin, FZ, 0.272, 0.12, 2.5, 0.074, W); guard(rest, BZ, 0.268, 0.5, 3.25, 0.066, BLACK)
for s in (-1, 1): rest.tube([(s * 0.083, 0.36, 0.622), (s * 0.075, 0.45, 0.63)], 0.012, BLACK, 8)
metal.box((0.026, 0.06, 0.045), (-0.052, 0.315, 0.6), srgb(0xb02018), 0.008, 2, Matrix.Rotation(0.5, 4, 'X'))
# ---- rear: swing arm, twin shocks, stand
for s in (-1, 1):
    metal.tube([(s * 0.1, 0.32, -0.2), (s * 0.098, 0.27, -0.38), (s * 0.092, 0.236, BZ)], [0.02, 0.017, 0.016], DGREY, 10, 12); metal.cyl(0.021, 0.014, (s * 0.1, 0.235, BZ), CHROME, 'x', 6, bevel=0.002)
    a, b = Vector((s * 0.112, 0.262, -0.565)), Vector((s * 0.118, 0.525, -0.49)); metal.tube([a, b], 0.0085, CHROME, 8); metal.tube([a, a.lerp(b, 0.38)], 0.015, DGREY, 12); T = (b - a).normalized(); N = Vector((1, 0, 0)); Q = T.cross(N)
    rest.tube([a.lerp(b, 0.22 + 0.68 * t) + (N * math.cos(t * 2 * math.pi * 8) + Q * math.sin(t * 2 * math.pi * 8)) * 0.021 for t in (k / 110 for k in range(111))], 0.0038, srgb(0xb8201a), 5); metal.cyl(0.024, 0.01, a.lerp(b, 0.92), DGREY, 'y', 14)
    metal.tube([(s * 0.06, 0.24, -0.2), (s * 0.13, 0.17, -0.31), (s * 0.15, 0.155, -0.36)], 0.009, DGREY, 8, 10)
metal.tube([(-0.15, 0.155, -0.36), (0.15, 0.155, -0.36)], 0.009, DGREY, 8)
# tail lamp: a wrap-round bar; indicators on stalks; plate holder
rest.box((0.17, 0.05, 0.05), (0, 0.672, -0.905), BLACK, 0.014, 3)
lamp.tube([(-0.078, 0.678, -0.915), (-0.05, 0.68, -0.934), (0, 0.681, -0.939), (0.05, 0.68, -0.934), (0.078, 0.678, -0.915)], 0.0085, (0.55, 0.012, 0.006), 8, 16); lamp.tube([(-0.06, 0.66, -0.922), (0, 0.66, -0.934), (0.06, 0.66, -0.922)], 0.005, (0.1, 0.003, 0.002), 6, 10)
for s in (-1, 1): rest.tube([(s * 0.06, 0.625, -0.87), (s * 0.12, 0.62, -0.88)], 0.007, BLACK, 6); lamp.ball(0.02, (s * 0.135, 0.62, -0.88), (0.24, 0.075, 0.0), (1.25, 0.72, 0.8), 14)
rest.box((0.165, 0.12, 0.007), (0, 0.5, -0.862), BLACK, 0.004, 2, Matrix.Rotation(0.3, 4, 'X')); rest.box((0.06, 0.12, 0.03), (0, 0.585, -0.86), BLACK, 0.01, 2, Matrix.Rotation(0.3, 4, 'X'))
# rack
for s in (-1, 1):
    metal.tube([(s * 0.115, 0.7, -0.62), (s * 0.18, 0.76, -0.6), (s * 0.2, 0.84, -0.59), (s * 0.2, 0.862, -0.64), (s * 0.2, 0.862, -0.92), (s * 0.17, 0.862, -0.975), (s * 0.08, 0.862, -0.985), (0, 0.862, -0.985)], 0.0095, STEEL, 10, 34); metal.tube([(s * 0.09, 0.69, -0.83), (s * 0.17, 0.77, -0.85), (s * 0.2, 0.862, -0.86)], 0.008, STEEL, 8, 12)
for z in (-0.64, -0.76, -0.88): metal.tube([(-0.2, 0.862, z), (0.2, 0.862, z)], 0.007, STEEL, 8)

# ---- wheels, outer faces alike on both sides
def wheel(p, rear):
    h = 0.05; tyre = [(0.158, h * 0.82), (0.175, h * 1.0), (0.2, h * 1.04), (0.218, h * 0.86), (0.229, h * 0.5), (0.231, h * 0.42), (0.226, h * 0.38), (0.226, h * 0.3), (0.2335, h * 0.26), (R, 0)]
    p.lathe(tyre + [(r, -x) for r, x in tyre[::-1][1:]], (0, 0, 0), srgb(0x17181b), 'x', 52)
    for k in range(26): # tread sipes
        for s in (-1, 1): a = 2 * math.pi * (k + 0.25 * s) / 26; p.box((0.02, 0.004, 0.006), (s * 0.034, 0.2225 * math.cos(a), 0.2225 * math.sin(a)), srgb(0x050506), 0, 1, Matrix.Rotation(a, 4, 'X') @ Matrix.Rotation(s * 0.5, 4, 'Y'))
    p.lathe([(0.16, h * 0.8), (0.163, h * 0.9), (0.155, h * 0.92), (0.148, h * 0.6), (0.143, 0), (0.148, -h * 0.6), (0.155, -h * 0.92), (0.163, -h * 0.9), (0.16, -h * 0.8)], (0, 0, 0), srgb(0x6b7078), 'x', 48)
    if rear: # hub motor
        p.lathe([(0.0, 0.046), (0.03, 0.046), (0.034, 0.038), (0.085, 0.034), (0.098, 0.024), (0.102, 0.0), (0.098, -0.024), (0.085, -0.034), (0.034, -0.038), (0.03, -0.046), (0.0, -0.046)], (0, 0, 0), srgb(0x3d4147), 'x', 36)
        for k in range(12):
            a = 2 * math.pi * k / 12
            for s in (-1, 1): p.box((0.004, 0.03, 0.006), (s * 0.0365, 0.062 * math.cos(a), 0.062 * math.sin(a)), srgb(0x25282c), 0.001, 1, Matrix.Rotation(a, 4, 'X'))
    else:
        p.lathe([(0.0, 0.05), (0.022, 0.05), (0.026, 0.036), (0.03, 0.0), (0.026, -0.036), (0.022, -0.05), (0.0, -0.05)], (0, 0, 0), srgb(0x3d4147), 'x', 28)
        p.lathe([(0.06, -0.036), (0.1, -0.036), (0.1, -0.0395), (0.06, -0.0395), (0.06, -0.036)], (0, 0, 0), srgb(0xa4a9b0), 'x', 40)
        for k in range(18): a = 2 * math.pi * k / 18; q = 0.073 + 0.014 * (k % 2); p.cyl(0.0045, 0.005, (-0.0379, q * math.cos(a), q * math.sin(a)), srgb(0x101114), 'x', 8)
    r0 = 0.095 if rear else 0.022
    for k in range(5): # split spokes, swept
        for d in (-0.13, 0.13):
            pts = []
            for t in (0, 0.25, 0.5, 0.75, 1): a = 2 * math.pi * k / 5 + 0.3 * t + d * t; r = mix(r0, 0.15, t); pts.append(Vector((0, r * math.cos(a), r * math.sin(a))))
            pts = curve(pts, 9); rings = []
            for i, c in enumerate(pts):
                T = (pts[min(i + 1, 8)] - pts[max(0, i - 1)]).normalized(); S = Vector((1, 0, 0)).cross(T); w, x = mix(0.0135, 0.0095, i / 8), mix(0.024, 0.031, i / 8)
                rings.append([tuple(c + Vector((x * u, 0, 0)) + S * (w * v)) for u, v in ((1, -0.45), (1, 0.45), (0.6, 1), (-0.6, 1), (-1, 0.45), (-1, -0.45), (-0.6, -1), (0.6, -1))])
            p.loft(rings, srgb(0x777d85))
wheel(wheelF, False); wheel(wheelR, True)
reset()
objs = [p.object(sharp=s) for p, s in ((skin, 38), (rest, 38), (metal, 40), (lamp, 40), (wheelF, 34), (wheelR, 34))]
export(OUT, objs + [lighter(o, o.name + '_far', q) for o, q in zip(objs, (0.16, 0.1, 0.1, 0.18, 0.09, 0.09))])
