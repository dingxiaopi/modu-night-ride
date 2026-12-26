"""Old Shanghai trolleybus: rounded cream-and-red body in the manner of the 1950s. Doors, axles, floor and seats match build-bus.py, whose saloon and wheels it borrows.
The trolley poles hinge at (+-0.3, 3.42, -0.6) and are drawn by src/trolley.ts. Run: Blender -b -P scripts/vehicles/build-trolley.py -- <output.glb>"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
OUT = sys.argv[sys.argv.index('--') + 1]
L, W = 5.25, 1.25
FRONT, REAR, RW = 2.75, -2.6, 0.48
DOORS = [(3.42, 4.5), (-0.75, 0.62)]
RUBBER, GREY, CHROME, DARK, WHITE = srgb(0x141518), srgb(0x4a4d52), srgb(0xcdd2d8), (0.003, 0.003, 0.003), (1, 1, 1)
SILL, HEAD = 1.06, 2.2

def curve_end(x, d, n, m=2.2): u = min(1, abs(x) / W); return -d * (1 - (1 - u ** n) ** (1 / m))
# the nose swells at the belt and leans back above it; the tail is drawn in like a boat's
nose = lambda y: 0.10 * smooth(0.95, 0.3, y) + 0.30 * smooth(1.05, 2.95, y) ** 1.25
tail = lambda y: 0.12 * smooth(0.95, 0.3, y) + 0.34 * smooth(1.0, 2.95, y) ** 1.2
side = lambda y: 1 - 0.035 * smooth(1.0, 2.6, y) - 0.02 * smooth(0.8, 0.28, y)
FZ = lambda x, y: L + curve_end(x, 0.62, 3.8) - nose(y)
BZ = lambda x, y: -(L + curve_end(x, 0.6, 3.6)) + tail(y)
def put(x, y, z): return (x * side(y), y, z - nose(y) * smooth(4.1, 4.75, z) + tail(y) * smooth(-4.1, -4.75, z))
XS = [0, 0.05, 0.3, 0.55, 0.75, 0.88, 0.98, 1.06, 1.12, 1.16, 1.19, 1.215, 1.235, 1.247]
PANES = {1: [(3.44, 4.42), (2.16, 3.3), (0.76, 2.02), (-0.74, 0.62), (-2.24, -0.88), (-3.68, -2.38), (-4.56, -3.82)],
         -1: [(2.16, 3.28), (0.8, 2.02), (-2.24, -0.92), (-3.68, -2.38), (-4.56, -3.82)]}
ROWS = [0.28, 0.33, 0.45, 0.6, 0.76, 0.9, 1.0, SILL, 1.35, 1.7, 2.0, HEAD, 2.32, 2.42]
def ring(y, inset=0.0):
    k = 1 - inset / W; f = [(x * k, L + curve_end(x, 0.62, 3.8) - inset) for x in XS]; r = [(x * k, -(L + curve_end(x, 0.6, 3.6)) + inset) for x in XS]
    sd = {s: sorted({z for a in PANES[s] for z in a} | {z for d in DOORS if s < 0 for z in (*d, sum(d) / 2 - 0.03, sum(d) / 2 + 0.03)} | {4.63, 4.2, 2.75, 1.4, 0, -1.6, -3.1, -4.65}, reverse=True) for s in (1, -1)}
    p = f + [(W * k, z) for z in sd[1]] + r[::-1] + [(-x, z) for x, z in r[1:]] + [(-W * k, z) for z in sd[-1][::-1]] + [(-x, z) for x, z in f[::-1][:-1]]
    return [put(x, y, z) for x, z in p], p
rows = [(y, ring(y)) for y in ROWS]
for a in range(10, 91, 10): q = math.radians(a); y = 2.42 + 0.5 * math.sin(q); rows.append((y, ring(y, 0.5 * (1 - math.cos(q)) ** 1.1)))
paint, trim, glass, lamp, brake, glow = (Part(n) for n in ('paint', 'trim', 'glass', 'lamp', 'brake', 'glow'))
plan = rows[0][1][1]; n = len(plan); allv = [p for _, r in rows for p in r[0]]; bk = {'paint': [], 'glass': [], 'trim': []}
for i in range(len(rows) - 1):
    y = (rows[i][0] + rows[i + 1][0]) / 2
    for k in range(n):
        j = (k + 1) % n; x, z = (plan[k][0] + plan[j][0]) / 2, (plan[k][1] + plan[j][1]) / 2; s = 1 if x > 0 else -1; flank = abs(x) > 1.2 and -4.65 < z < 4.63; kind = 'paint'
        door = flank and s < 0 and next((d for d in DOORS if d[0] < z < d[1]), None)
        if door:
            if 0.33 < y < HEAD + 0.12: kind = 'trim' if abs(z - sum(door) / 2) < 0.03 else 'glass' if y > 0.9 else 'paint'
        elif SILL < y < HEAD:
            if flank: kind = 'glass' if any(a < z < b for a, b in PANES[s]) else 'paint'
            elif z > 0: kind = 'glass' if 0.05 < abs(x) < 1.12 else 'paint'     # split screen
            elif y > 1.35: kind = 'glass' if 0.05 < abs(x) < 0.98 else 'paint'
        bk[kind].append([i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k])
def used(faces):
    m = {}; v = []; f = []
    for q in faces:
        for i in q:
            if i not in m: m[i] = len(v); v.append(allv[i])
        f.append([m[i] for i in q])
    return v, f
paint.add(*used(bk['paint']), WHITE); glass.add(*used(bk['glass']), WHITE); trim.add(*used(bk['trim']), RUBBER); paint.add(rows[-1][1][0], [list(range(n))], WHITE, False)

def on(face, x, y, o=0.0):
    e = 0.002; sg = 1 if face is FZ else -1; v = Vector((-(face(x + e, y) - face(x - e, y)) / (2 * e), -(face(x, y + e) - face(x, y - e)) / (2 * e), 1)) * sg; v.normalize(); return Vector((x * side(y), y, face(x, y))) + v * o, v
flank = lambda s: (lambda z, y, o=0.0: Vector((s * (W * side(y) + o), y, z)))
def window(at, x0, x1, y0, y1, r=0.12):
    """Rounded corners in body colour and a rubber-and-chrome surround."""
    path = []
    for cx, cy, a, qx, qy in ((x1 - r, y1 - r, 0, x1, y1), (x0 + r, y1 - r, 90, x0, y1), (x0 + r, y0 + r, 180, x0, y0), (x1 - r, y0 + r, 270, x1, y0)):
        arc = [(cx + r * math.cos(math.radians(a + d)), cy + r * math.sin(math.radians(a + d))) for d in range(0, 91, 15)]; path += arc
        vs = [at(qx, qy, 0.002)] + [at(px, py, 0.002) for px, py in arc]; paint.add(vs, [[0, i + 1, i + 2] for i in range(len(arc) - 1)], WHITE, False)
    dense = []
    for a, b in zip(path, path[1:] + path[:1]):
        k = max(1, round(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2)); dense += [(mix(a[0], b[0], i / k), mix(a[1], b[1], i / k)) for i in range(k)]
    trim.tube([at(px, py, 0.004) for px, py in dense], 0.017, RUBBER, 6, closed=True); trim.tube([at(px, py, 0.016) for px, py in dense], 0.006, CHROME, 5, closed=True)
for s in (-1, 1):
    for a, b in PANES[s]:
        window(flank(s), a, b, SILL, HEAD); trim.tube([flank(s)(a + 0.03, 1.88, 0.006), flank(s)(b - 0.03, 1.88, 0.006)], 0.011, CHROME, 5)
    window(lambda x, y, o, s=s: on(FZ, s * x, y, o)[0], 0.05, 1.12, SILL, HEAD, 0.14); window(lambda x, y, o, s=s: on(BZ, s * x, y, o)[0], 0.05, 0.98, 1.35, HEAD, 0.14)
for d in DOORS:
    c = sum(d) / 2; at = flank(-1)
    for a, b in ((d[0], c - 0.03), (c + 0.03, d[1])): window(at, a, b, 0.9, HEAD + 0.12, 0.08); trim.tube([at(a + 0.09, 1.0, 0.03), at(a + 0.09, 1.7, 0.03)], 0.011, CHROME, 6)
    trim.box((0.07, 0.03, d[1] - d[0]), (-1.22, 0.33, c), srgb(0x8a6a20), 0.006, 1)
# chrome belt that dives to a point on the nose, bumpers, grille whiskers, emblem
belt = lambda x: 1.0 - 0.36 * (1 - smooth(0, 1.0, abs(x)))
trim.tube([on(FZ, x, belt(x), 0.006)[0] for x in np.linspace(-1.2, 1.2, 49)], 0.013, CHROME, 6)
for s in (-1, 1):
    for a, b in ([(-4.6, 4.6)] if s > 0 else [(-4.6, -0.78), (0.65, 3.39)]): trim.tube([flank(s)(z, 1.0, 0.006) for z in np.linspace(a, b, 12)], 0.013, CHROME, 6)
trim.tube([on(BZ, x, 1.0, 0.006)[0] for x in np.linspace(-1.2, 1.2, 25)], 0.013, CHROME, 6)
for F in (FZ, BZ):
    trim.tube([on(F, x, 0.42, 0.05)[0] for x in np.linspace(-1.2, 1.2, 33)], 0.055, CHROME, 12)
    for s in (-1, 1): trim.box((0.07, 0.2, 0.07), on(F, s * 0.45, 0.42, 0.11)[0], CHROME, 0.03, 3)
for k in range(4): trim.tube([on(FZ, x, 0.54 + k * 0.045 - 0.0, 0.01)[0] for x in np.linspace(-0.42 + k * 0.05, 0.42 - k * 0.05, 11)], 0.009, CHROME, 6)
p, v = on(FZ, 0, 0.88, 0.012); m = Matrix.Translation(p) @ v.to_track_quat('Z', 'Y').to_matrix().to_4x4()
trim.bm(lambda b: bmesh.ops.create_cone(b, cap_ends=True, segments=28, radius1=0.1, radius2=0.09, depth=0.02), CHROME, m); trim.bm(lambda b: bmesh.ops.create_cone(b, cap_ends=True, segments=28, radius1=0.078, radius2=0.078, depth=0.026), srgb(0x9a1016), m)
def round_lamp(F, x, y, r, col, target=lamp, rim=0.016):
    p, v = on(F, x, y, 0.01); m = Matrix.Translation(p) @ v.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    trim.tube([m @ Vector((math.cos(a) * r, math.sin(a) * r, 0.012)) for a in (2 * math.pi * k / 28 for k in range(28))], rim, CHROME, 8, closed=True)
    vs = [m @ Vector((0, 0, 0.012 + r * 0.32))]; fs = []
    for i in range(1, 5):
        for k in range(24): a = 2 * math.pi * k / 24; q = i / 4; vs.append(m @ Vector((math.cos(a) * r * q, math.sin(a) * r * q, 0.012 + r * 0.32 * (1 - q * q))))
    fs += [[0, 1 + k, 1 + (k + 1) % 24] for k in range(24)] + [[1 + (i - 1) * 24 + k, 1 + i * 24 + k, 1 + i * 24 + (k + 1) % 24, 1 + (i - 1) * 24 + (k + 1) % 24] for i in range(1, 4) for k in range(24)]; target.add(vs, fs, col)
for s in (-1, 1):
    round_lamp(FZ, s * 0.84, 0.76, 0.115, (0.62, 0.52, 0.34)); round_lamp(FZ, s * 0.52, 0.72, 0.062, (0.16, 0.13, 0.08), rim=0.01); round_lamp(FZ, s * 1.06, 1.0, 0.035, (0.3, 0.1, 0.0), rim=0.007)
    round_lamp(BZ, s * 0.92, 0.82, 0.06, (0.3, 0.008, 0.005), rim=0.01); round_lamp(BZ, s * 0.92, 0.82, 0.05, WHITE, brake, 0.001); round_lamp(BZ, s * 0.92, 0.66, 0.045, (0.22, 0.075, 0.0), rim=0.009)
    # arches, wells, mirrors, wipers
    for z in (FRONT, REAR):
        A0 = -0.36; pr = [(0, -0.05), (0.004, 0.012), (0.03, 0.03), (0.065, 0.024), (0.085, 0), (0.085, -0.05)]
        rs = [[(s * (W * side(RW) + h), RW + (0.565 + r) * math.sin(a), z + (0.565 + r) * math.cos(a)) for r, h in pr] for a in (mix(A0, math.pi - A0, k / 36) for k in range(37))]; paint.loft([q if s < 0 else q[::-1] for q in rs], WHITE, caps=False)
        trim.loft([[(s * h, RW + 0.57 * math.sin(a), z + 0.57 * math.cos(a)) for h in (1.2, 0.7)] for a in (mix(A0, math.pi - A0, k / 24) for k in range(25))], DARK, closed=False, caps=False); trim.cyl(0.575, 0.02, (s * 0.7, RW, z), DARK, 'x', 32)
    trim.tube([(s * 1.2, 1.75, 4.62), (s * 1.34, 1.8, 4.86), (s * 1.42, 1.86, 4.95)], 0.013, CHROME, 8, 10); trim.lathe([(0.0, 4.985), (0.08, 4.975), (0.105, 4.95), (0.1, 4.93), (0.0, 4.93)][::-1], (s * 1.42, 1.86, 0), srgb(0x5a5f66), 'z', 24)
    a = on(FZ, s * 0.2, SILL + 0.02, 0.03)[0]; b = on(FZ, s * 0.72, 1.62, 0.028)[0]; trim.tube([a, b], 0.007, CHROME, 5); c = on(FZ, s * 0.62, 1.32, 0.02)[0]; d = on(FZ, s * 0.82, 1.92, 0.02)[0]; trim.tube([c, b, d], 0.007, RUBBER, 5)
trim.box((2.3, 0.05, 9.9), (0, 0.29, 0), DARK, 0.01, 1); trim.box((1.1, 0.2, 9.0), (0, 0.2, -0.2), DARK, 0.04, 1)
trim.box((0.46, 0.15, 0.02), on(BZ, 0, 0.62, 0.02)[0], srgb(0x0a3aa8), 0.005, 1); trim.box((0.46, 0.13, 0.02), on(FZ, 0, 0.42, 0.115)[0], srgb(0x0a3aa8), 0.005, 1)
# roll-sign housing above the screen; sign itself comes from trolley.ts
glow_y = 2.5; vs = []
paint.loft([[(x * w, y, z) for x, y in ((-1, 2.36), (-1, 2.62), (-0.92, 2.7), (0.92, 2.7), (1, 2.62), (1, 2.36))][::-1] for z, w in ((4.2, 0.6), (5.02, 0.66), (5.05, 0.64))], WHITE)
trim.box((1.22, 0.235, 0.012), (0, 2.52, 5.052), RUBBER, 0.004, 1)
# roof: walkway boards, resistor box, ventilators, pole base with springs, rope catchers on the tail
for x in (-0.62, -0.5, 0.5, 0.62): trim.box((0.08, 0.025, 6.4), (x, 2.96, -1.0), srgb(0x6a4c2c), 0.006, 1)
for z in (-3.8, -2.2, 1.0, 2.0): trim.box((1.4, 0.03, 0.05), (0, 2.935, z), GREY, 0.006, 1)
paint.box((0.95, 0.2, 1.5), (0, 3.03, 1.6), WHITE, 0.08, 4)
for k in range(9): trim.box((0.97, 0.012, 0.03), (0, 3.03, 1.05 + k * 0.137), GREY, 0.003, 1)
for z in (3.1, 0.2, -3.6): paint.cyl(0.17, 0.1, (0, 2.99, z), WHITE, 'y', 24, 0.12, 0.02)
trim.box((1.0, 0.09, 0.75), (0, 3.02, -0.6), GREY, 0.02, 2)
for s in (-1, 1):
    trim.cyl(0.06, 0.34, (s * 0.3, 3.22, -0.6), RUBBER, 'y', 16, 0.045); trim.ball(0.075, (s * 0.3, 3.42, -0.6), GREY)
    for o in (-0.09, 0.09): trim.tube([(s * 0.3 + o + 0.022 * math.cos(t), 3.17 + 0.022 * math.sin(t), -0.28 + t * 0.0062) for t in (k * 0.5 for k in range(100))], 0.006, CHROME, 4)
    q, v = on(BZ, s * 0.5, 1.16, 0.06); trim.cyl(0.085, 0.07, q, GREY, 'z', 20, bevel=0.012)
for a in (0.0, 0.06): trim.tube([(1.0, 1.25, -4.98 + a * 0), (1.0, 2.5, -4.86), (0.96, 2.85, -4.6)], 0.012, CHROME, 6, 14) if a == 0 else [trim.tube([(0.8, y, -5.03 + tail(y)), (1.0, y, -4.96 + tail(y) * 0.95)], 0.009, CHROME, 5) for y in np.arange(1.35, 2.6, 0.28)]
for s in (-1, 1): glow.box((0.1, 0.014, 8.0), (s * 0.62, 2.588, -0.6), (1, 0.8, 0.5), 0.005, 1)
reset(); o = [p.object(sharp=38) for p in (paint, trim, glass, lamp, brake, glow)]
export(OUT, o + [lighter(o[1], 'trim_far', 0.12)])
