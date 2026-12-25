"""Shared bicycle facing +z. Pure white takes the operator's colour in src/street.ts. Run: Blender -b -P scripts/vehicles/build-bike.py -- <output.glb>"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
OUT = sys.argv[sys.argv.index('--') + 1]
W, DARK, GREY, ALU, RED, CASE = (1, 1, 1), srgb(0x131417), srgb(0x4a4e54), srgb(0xb9bec4), srgb(0xc01810), srgb(0x24272b)
R, F, B = 0.33, 0.55, -0.52

def wheel(p, z, fine, rear):
    n = 44 if fine else 18
    w = 0.021
    if fine:
        p.lathe([(R - 0.045, w * 0.75), (R - 0.03, w), (R - 0.012, w * 0.86), (R - 0.003, w * 0.5), (R, 0), (R - 0.003, -w * 0.5), (R - 0.012, -w * 0.86), (R - 0.03, -w), (R - 0.045, -w * 0.75), (R - 0.045, w * 0.75)], (0, R, z), DARK, 'x', n)
        p.lathe([(R - 0.044, 0.0165), (R - 0.05, 0.0175), (R - 0.062, 0.013), (R - 0.066, 0), (R - 0.062, -0.013), (R - 0.05, -0.0175), (R - 0.044, -0.0165)], (0, R, z), ALU, 'x', n)
        for i in range(20): # laced spokes
            a = 2 * math.pi * i / 20; s = 0.03 if i % 2 else -0.03; b = a + (0.75 if (i // 2) % 2 else -0.75)
            p.tube([(s, R + math.sin(b) * 0.032, z + math.cos(b) * 0.032), (0, R + math.sin(a) * (R - 0.062), z + math.cos(a) * (R - 0.062))], 0.0016, ALU, 3, caps=False)
        p.lathe([(0, 0.05), (0.014, 0.05), (0.016, 0.04), (0.034, 0.038), (0.034, 0.03), (0.022, 0.024), (0.022, -0.024), (0.034, -0.03), (0.034, -0.038), (0.016, -0.04), (0.014, -0.05), (0, -0.05)], (0, R, z), GREY, 'x', 18)
        for s in (-1, 1): p.cyl(0.009, 0.014, (s * 0.074, R, z), ALU, 'x', 6)
    else:
        p.lathe([(R - 0.04, 0.018), (R - 0.018, 0.021), (R, 0), (R - 0.018, -0.021), (R - 0.04, -0.018)], (0, R, z), DARK, 'x', n)
        p.lathe([(R - 0.04, 0.012), (R - 0.062, 0), (R - 0.04, -0.012)], (0, R, z), ALU, 'x', n); p.cyl(0.03, 0.08, (0, R, z), GREY, 'x', 6)
        for i in range(5): p.box((0.004, 0.55, 0.006), (0, R, z), ALU, 0, 1, Matrix.Rotation(i * math.pi / 5, 4, 'X'))

def guard(p, z, a0, a1, fine):
    n = 26 if fine else 8; q = R + 0.028
    sec = [(-0.034, -0.012), (-0.03, -0.001), (-0.016, 0.006), (0, 0.008), (0.016, 0.006), (0.03, -0.001), (0.034, -0.012), (0.028, -0.004), (0, 0.004), (-0.028, -0.004)] if fine else [(-0.034, -0.008), (0, 0.008), (0.034, -0.008), (0, 0.002)]
    p.loft([[(x, R + math.sin(a) * (q + h), z + math.cos(a) * (q + h)) for x, h in sec] for a in (mix(a0, a1, k / n) for k in range(n + 1))], W)

def build(fine):
    p = Part('near' if fine else 'far'); S = 14 if fine else 6
    t = lambda pts, r, c, n=16, seg=None: p.tube(pts, r, c, seg or S, n if fine else max(3, n // 4))
    wheel(p, F, fine, False); wheel(p, B, fine, True)
    # low-step frame: one fat hydroformed beam from the head tube to the bottom bracket, then up into the seat tube
    beam = curve([(0, 0.765, 0.335), (0, 0.65, 0.3), (0, 0.46, 0.17), (0, 0.355, 0.02), (0, 0.325, -0.1)], 18 if fine else 6)
    rings = []
    for i, c in enumerate(beam):
        u = i / (len(beam) - 1); d = ((beam[min(i + 1, len(beam) - 1)] - beam[max(i - 1, 0)])).normalized(); up = Vector((0, d.z, -d.y)) * -1
        w, h = mix(0.03, 0.036, math.sin(u * math.pi)), mix(0.052, 0.04, u); m = S if fine else 6
        rings.append([tuple(c + Vector((w * math.copysign(abs(math.cos(a)) ** 0.7, math.cos(a)), 0, 0)) + up * h * math.copysign(abs(math.sin(a)) ** 0.7, math.sin(a))) for a in (2 * math.pi * k / m for k in range(m))])
    p.loft(rings, W)
    t([(0, 0.3, -0.085), (0, 0.5, -0.135), (0, 0.7, -0.19)], 0.027, W, 6); t([(0, 0.655, 0.325), (0, 0.79, 0.293), (0, 0.9, 0.266)], 0.031, W, 6)
    if fine: p.tube([(0, 0.6, 0.255), (0, 0.52, 0.1), (0, 0.5, -0.03), (0, 0.53, -0.135)], 0.015, W, 10, 14); p.cyl(0.04, 0.085, (0, 0.315, -0.09), W, 'x', 18, bevel=0.006)
    t([(0, 0.7, -0.19), (0, 0.8, -0.217), (0, 0.885, -0.24)], 0.0145, ALU, 4)
    if fine: p.cyl(0.033, 0.03, (0, 0.7, -0.19), CASE, 'y', 16, bevel=0.004); p.tube([(0.03, 0.7, -0.19), (0.055, 0.705, -0.2), (0.07, 0.7, -0.235)], 0.006, ALU, 6, 8)
    for x in (-1, 1): # stays, dropouts, fork
        t([(x * 0.03, 0.315, -0.11), (x * 0.056, 0.31, -0.24), (x * 0.066, R, B)], 0.0115, W, 9, 8 if fine else 4); t([(x * 0.024, 0.6, -0.165), (x * 0.05, 0.52, -0.29), (x * 0.066, R + 0.005, B)], 0.0095, W, 9, 8 if fine else 4)
        t([(x * 0.03, 0.695, 0.33), (x * 0.052, 0.66, 0.35), (x * 0.058, 0.5, 0.44), (x * 0.06, R, F)], [0.017, 0.017, 0.013, 0.012] if fine else 0.014, W, 12, 10 if fine else 4)
        if fine: p.box((0.007, 0.04, 0.04), (x * 0.066, R, B), GREY, 0.003, 1); p.box((0.007, 0.036, 0.036), (x * 0.06, R, F), GREY, 0.003, 1); p.tube([(x * 0.03, R + 0.31, z0) if False else (x * 0.036, R + 0.02, z0), (x * 0.036, R + 0.19, z0 + dz)], 0.003, GREY, 4) if (z0 := B) and (dz := -0.29) else None
    if fine: p.box((0.075, 0.035, 0.05), (0, 0.695, 0.325), W, 0.012, 3)
    guard(p, F, 0.45, 2.7, fine); guard(p, B, 0.8, 3.1, fine)
    # bars: riser stem, swept bar, grips, levers, bell, cables
    t([(0, 0.88, 0.27), (0, 0.98, 0.244), (0, 1.035, 0.24)], 0.0155, ALU, 6)
    t([(-0.295, 1.075, 0.09), (-0.24, 1.078, 0.16), (-0.13, 1.06, 0.225), (0, 1.035, 0.245), (0.13, 1.06, 0.225), (0.24, 1.078, 0.16), (0.295, 1.075, 0.09)], 0.0115, CASE, 26, 10 if fine else 5)
    for x in (-1, 1):
        if fine:
            p.tube([(x * 0.215, 1.077, 0.185), (x * 0.25, 1.078, 0.15), (x * 0.3, 1.075, 0.084)], [0.017, 0.0185, 0.0165], DARK, 12, 8)
            p.box((0.03, 0.026, 0.026), (x * 0.195, 1.073, 0.2), CASE, 0.007, 2); p.tube([(x * 0.195, 1.066, 0.212), (x * 0.235, 1.06, 0.212), (x * 0.285, 1.056, 0.15)], [0.006, 0.005, 0.0045], ALU, 6, 8)
            p.tube([(x * 0.18, 1.07, 0.215), (x * 0.12, 1.1, 0.3), (x * 0.05, 1.0, 0.345), (x * 0.03, 0.82, 0.335)], 0.0028, DARK, 5, 14)
        else: p.box((0.03, 0.03, 0.1), (x * 0.262, 1.077, 0.135), DARK, 0, 1, Matrix.Rotation(-x * 0.65, 4, 'Y'))
    # saddle: wide tail, narrow nose, dropped flanks
    N = 16 if fine else 7; prof = [(-0.355, 0.035, 0.915, 0.012), (-0.34, 0.075, 0.925, 0.028), (-0.29, 0.098, 0.925, 0.04), (-0.22, 0.088, 0.914, 0.04), (-0.15, 0.05, 0.912, 0.036), (-0.08, 0.03, 0.915, 0.03), (-0.045, 0.022, 0.91, 0.022), (-0.03, 0.01, 0.9, 0.01)]
    sec = [[(w * math.copysign(abs(math.cos(a)) ** 0.8, math.cos(a)), y + (h * 0.42 * math.sin(a) if math.sin(a) > 0 else h * 1.05 * math.sin(a)), z) for a in (2 * math.pi * k / N for k in range(N))][::-1] for z, w, y, h in prof]
    p.loft([r[::-1] for r in sec], DARK)
    if fine:
        for x in (-1, 1): p.tube([(x * 0.045, 0.885, -0.31), (x * 0.028, 0.872, -0.24), (x * 0.02, 0.88, -0.1)], 0.004, ALU, 6, 8); p.tube([(x * 0.05 + 0.012 * math.cos(q), 0.862 + 0.009 * q / 3, -0.315 + 0.012 * math.sin(q)) for q in (k * 0.55 for k in range(30))], 0.0025, ALU, 4)
        # moulded basket: solid rim and corners, slots between
        def rim(k, o=0.0):
            w, z0, z1, y = mix(0.135, 0.18, k) + o, mix(0.37, 0.355, k) - o, mix(0.575, 0.64, k) + o, mix(0.76, 0.985, k); r = 0.04; q = []
            for cx, cz, a in ((w - r, z1 - r, 0), (-w + r, z1 - r, 90), (-w + r, z0 + r, 180), (w - r, z0 + r, 270)): q += [(cx + r * math.cos(math.radians(a + d)), y, cz + r * math.sin(math.radians(a + d))) for d in (0, 30, 60, 90)]
            return q
        for k, r in ((0, 0.0055), (0.5, 0.0045), (1, 0.0085)): p.tube(rim(k), r, CASE, 6, closed=True)
        lo, hi = rim(0), rim(1); L = len(lo)
        for i in range(L):
            for f in ((0, 0.2, 0.4, 0.6, 0.8) if (Vector(hi[i]) - Vector(hi[(i + 1) % L])).length > 0.08 else (0,)):
                a = Vector(lo[i]).lerp(Vector(lo[(i + 1) % L]), f); b = Vector(hi[i]).lerp(Vector(hi[(i + 1) % L]), f); p.tube([a, b], 0.0032, CASE, 4, caps=False)
        for i in range(6): z = mix(0.385, 0.56, i / 5); p.tube([(-0.13, 0.76, z), (0.13, 0.76, z)], 0.003, CASE, 4, caps=False)
        for x in (-0.07, 0, 0.07): p.tube([(x, 0.759, 0.372), (x, 0.759, 0.573)], 0.003, CASE, 4, caps=False)
        p.box((0.2, 0.095, 0.01), (0, 0.885, 0.622), W, 0.012, 3, Matrix.Rotation(0.28, 4, 'X')); p.tube([(0, 0.8, 0.3), (0, 0.79, 0.37)], 0.012, CASE, 8)
        # chain case, crank, pedals, stand
        p.loft([[(-0.076 + dx, 0.316 + r * math.sin(a), c + r * math.cos(a)) for a, r, c in [(math.radians(d), 0.088, -0.09) for d in range(-90, 91, 15)] + [(math.radians(d), 0.052, B) for d in range(90, 271, 15)]] for dx in (-0.01, 0.012)], CASE)
        p.cyl(0.05, 0.004, (-0.0885, 0.316, -0.09), W, 'x', 28); p.cyl(0.018, 0.02, (-0.09, 0.316, -0.09), ALU, 'x', 14, bevel=0.003); p.cyl(0.018, 0.02, (0.052, 0.316, -0.09), ALU, 'x', 14, bevel=0.003)
        for x, a in ((-1, 0.9), (1, 0.9 + math.pi)):
            e = Vector((x * 0.108, 0.316 - math.cos(a) * 0.165, -0.09 + math.sin(a) * 0.165)); p.tube([(x * (0.098 if x < 0 else 0.06), 0.316, -0.09), e], [0.013, 0.0095], ALU, 8)
            p.box((0.09, 0.02, 0.068), e + Vector((x * 0.058, 0, 0)), DARK, 0.006, 2)
            for d in (-0.036, 0.036): p.box((0.06, 0.011, 0.005), e + Vector((x * 0.058, 0, d)), srgb(0xff8a10), 0.002, 1)
        p.tube([(0.05, 0.3, -0.4), (0.075, 0.28, -0.42), (0.165, 0.012, -0.5)], 0.0095, GREY, 8, 8); p.ball(0.014, (0.168, 0.014, -0.502), DARK, seg=8)
        # smart lock round the rear wheel, code plate, lamps, bell
        p.tube([(0.052 * math.cos(a), 0.612 + 0.062 * math.sin(a) * 0.72, -0.33 - 0.062 * math.sin(a) * 0.7) for a in (math.radians(d) for d in range(-50, 231, 14))], 0.0165, CASE, 10)
        p.box((0.12, 0.085, 0.05), (0, 0.558, -0.295), CASE, 0.018, 3, Matrix.Rotation(-0.7, 4, 'X')); p.box((0.05, 0.05, 0.004), (0, 0.578, -0.27), srgb(0xf2f2f2), 0.002, 1, Matrix.Rotation(-0.7, 4, 'X')); p.box((0.012, 0.006, 0.004), (0.043, 0.575, -0.27), srgb(0x40ff80), 0.001, 1)
        m = Matrix.Translation((0, 1.066, 0.258)) @ Matrix.Rotation(-0.75, 4, 'X')
        p.bm(lambda b: (bmesh.ops.create_cube(b, size=1), bmesh.ops.scale(b, vec=(0.086, 0.012, 0.09), verts=b.verts), bmesh.ops.bevel(b, geom=b.edges[:], offset=0.005, segments=2, profile=0.5, affect='EDGES')), W, m)
        rng = np.random.RandomState(4)
        p.bm(lambda b: (bmesh.ops.create_cube(b, size=1), bmesh.ops.scale(b, vec=(0.066, 0.002, 0.066), verts=b.verts)), srgb(0xf4f4f4), m @ Matrix.Translation((0, 0.0066, 0)))
        for i in range(9):
            for j in range(9):
                eye = (i < 3 and j < 3) or (i < 3 and j > 5) or (i > 5 and j < 3)
                if (eye and not ((i in (1, 7)) and (j in (1, 7)) and False)) or (not eye and rng.rand() < 0.45): p.bm(lambda b: bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=0.0031), srgb(0x0a0a0a), m @ Matrix.Translation(((i - 4) * 0.0063, 0.0079, (j - 4) * 0.0063)) @ Matrix.Rotation(-math.pi / 2, 4, 'X'))
        p.ball(0.021, (0.115, 1.085, 0.232), ALU, (1, 0.8, 1), 14); p.cyl(0.024, 0.045, (0, 0.735, 0.385), CASE, 'z', 18, 0.028, 0.004); p.cyl(0.022, 0.004, (0, 0.735, 0.409), srgb(0xf6f0dc), 'z', 18)
        p.box((0.07, 0.034, 0.02), (0, 0.5, B - 0.33), CASE, 0.007, 2); p.box((0.058, 0.024, 0.01), (0, 0.5, B - 0.341), RED, 0.004, 1)
    else:
        sl = lambda k: [(x * mix(0.14, 0.18, k), mix(0.76, 0.985, k), z) for x, z in ((-1, mix(0.37, 0.355, k)), (1, mix(0.37, 0.355, k)), (1, mix(0.575, 0.64, k)), (-1, mix(0.575, 0.64, k)))]
        for k in (0.0, 0.55, 0.96): p.loft([sl(k), sl(k + 0.05)], CASE, caps=False)
        for i in range(4):
            for f in (0, 0.33, 0.66): p.tube([Vector(sl(0)[i]).lerp(Vector(sl(0)[(i + 1) % 4]), f), Vector(sl(1)[i]).lerp(Vector(sl(1)[(i + 1) % 4]), f)], 0.004, CASE, 3, caps=False)
        p.box((0.2, 0.095, 0.01), (0, 0.885, 0.63), W, 0, 1, Matrix.Rotation(0.28, 4, 'X')); p.box((0.02, 0.09, 0.5), (-0.076, 0.32, -0.3), CASE, 0, 1); p.box((0.11, 0.1, 0.06), (0, 0.57, -0.31), CASE, 0, 1); p.box((0.07, 0.034, 0.02), (0, 0.5, B - 0.33), RED, 0, 1)
        p.tube([(0.06, 0.3, -0.4), (0.165, 0.012, -0.5)], 0.01, GREY, 4); p.box((0.32, 0.03, 0.03), (0, 0.316, -0.09), DARK, 0, 1)
    return p
reset()
export(OUT, [build(True).object(sharp=40), build(False).object(sharp=40)])
