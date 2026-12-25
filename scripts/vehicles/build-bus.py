"""City bus, 10.5 m, low floor, electric. Run: Blender -b -P scripts/vehicles/build-bus.py -- <output.glb>
Meshes: paint (livery is drawn by src/bus.ts), trim, glass, lamp, brake, saloon (light baked in), wheel. The seat positions are shared with src/bus.ts."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
OUT = sys.argv[sys.argv.index('--') + 1]
L, W = 5.25, 1.25
FRONT, REAR, RW = 2.75, -2.6, 0.48
DOORS = [(3.42, 4.62), (-0.75, 0.62)]
SILL, HEAD = 1.03, 2.43
GLOSS, RUBBER, GREY, STEEL, CHROME = srgb(0x07080a), srgb(0x141518), srgb(0x33363b), srgb(0x8f959c), srgb(0xc4c9cf)

# ---- outer surface
def nose(x, d=0.55, n=5.0, m=2.2, bow=0.06):
    u = min(1, abs(x) / W); return -bow * u * u - (d - bow) * (1 - (1 - u ** n) ** (1 / m))
rake = lambda y: 0.17 * smooth(0.95, 2.9, y) ** 1.2 + 0.035 * smooth(0.5, 0.28, y) - 0.03 * smooth(0.42, 0.5, y) * smooth(0.72, 0.62, y)
tumble = lambda y: 1 - 0.022 * smooth(1.0, 2.7, y)
def place(x, y, z):
    """Leans the nose back and the flanks in."""
    return (x * tumble(y), y, z - rake(y) * smooth(4.2, 4.9, z) + 0.05 * smooth(1.2, 2.8, y) * smooth(-4.8, -5.2, z))
front = lambda x, y: L + nose(x) - rake(y)
back = lambda x, y: -(L + nose(x, 0.24, 9, 2.5, 0.03)) + 0.05 * smooth(1.2, 2.8, y)
XF = [0, 0.2, 0.4, 0.6, 0.76, 0.9, 1.0, 1.07, 1.12, 1.16, 1.19, 1.215, 1.235, 1.247]
XR = [0, 0.3, 0.6, 0.85, 1.0, 1.09, 1.15, 1.19, 1.22, 1.24]
POSTS = {1: [(4.34, 4.7), (3.36, 3.45), (2.02, 2.1), (0.62, 0.7), (-0.86, -0.78), (-2.42, -2.34), (-3.88, -3.8), (-5.01, -4.9)],
         -1: [(4.62, 4.7), (3.33, 3.42), (2.02, 2.1), (0.62, 0.71), (-0.84, -0.75), (-2.42, -2.34), (-3.88, -3.8), (-5.01, -4.9)]}
ROWS = [0.27, 0.31, 0.43, 0.56, 0.72, 0.86, 0.975, SILL, 1.3, 1.65, 2.0, 2.25, HEAD, 2.5, 2.62]
def ring(y, inset=0.0):
    """Closed outline at a height: list of (x, z, zone)."""
    k = 1 - inset / W; p = []
    f = [(x * k, L + nose(x) - inset) for x in XF]; r = [(x * k, -(L + nose(x, 0.24, 9, 2.5, 0.03)) + inset) for x in XR]
    side = {s: sorted({z for a in POSTS[s] for z in a} | {z for d in DOORS if s < 0 for z in (*d, sum(d) / 2 - 0.03, sum(d) / 2 + 0.03)} | {4.7, 4.0, 2.75, 1.4, 0, -1.6, -3.1, -4.4, -5.01}, reverse=True) for s in (1, -1)}
    p += f + [(W * k, z) for z in side[1]] + r[::-1] + [(-x, z) for x, z in r[1:]] + [(-W * k, z) for z in side[-1][::-1]] + [(-x, z) for x, z in f[::-1][:-1]]
    return [place(x, y, z) for x, z in p], [(x, z) for x, z in p]
rows = [ring(y) for y in ROWS]
for a in (18, 36, 54, 72, 90): # roof edge
    q = math.radians(a); rows.append(ring(2.62 + 0.27 * math.sin(q), 0.24 * (1 - math.cos(q)) + 0.0))
paint, trim, glass = Part('paint'), Part('trim'), Part('glass')
WHITE = (1, 1, 1); plan = rows[0][1]; n = len(plan); allv = [p for r in rows for p in r[0]]
ys = [r[0][0][1] for r in rows]
buckets = {'paint': [], 'gloss': [], 'glass': []}
for i in range(len(rows) - 1):
    y = (ys[i] + ys[i + 1]) / 2
    for k in range(n):
        j = (k + 1) % n; x, z = (plan[k][0] + plan[j][0]) / 2, (plan[k][1] + plan[j][1]) / 2; s = 1 if x > 0 else -1
        quad = [i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k]
        kind = 'paint'; flank = -5.01 < z < 4.7 and abs(x) > 1.2; door = s < 0 and flank and next((d for d in DOORS if d[0] < z < d[1]), None)
        if z >= 4.7 or (z > 4.6 and not flank):
            if SILL < y < HEAD: kind = 'glass' if abs(x) < 1.2 else 'gloss'
            elif 0.975 < y < SILL or HEAD < y < 2.9: kind = 'gloss'
        elif flank:
            if door:
                mid = abs(z - sum(door) / 2) < 0.03
                if 0.31 < y < HEAD: kind = 'gloss' if mid or y < 0.43 else 'glass'
                elif y > HEAD and y < 2.5: kind = 'gloss'
            elif SILL < y < HEAD: kind = 'gloss' if any(a < z < b for a, b in POSTS[s]) else 'glass'
            elif 0.975 < y < SILL or HEAD < y < 2.5: kind = 'gloss'
        else: # tail
            if 1.3 < y < HEAD: kind = 'glass' if abs(x) < 1.09 else 'gloss'
            elif HEAD < y < 2.62 and abs(x) < 1.15: kind = 'gloss'
        buckets[kind].append(quad)
def used(faces):
    m = {}; v = []; f = []
    for q in faces:
        for i in q:
            if i not in m: m[i] = len(v); v.append(allv[i])
        f.append([m[i] for i in q])
    return v, f
paint.add(*used(buckets['paint']), WHITE); trim.add(*used(buckets['gloss']), GLOSS); glass.add(*used(buckets['glass']), WHITE)
top = rows[-1][0]; paint.add(top, [list(range(n))], WHITE, False) # roof deck

# ---- things laid on the surface
def patch(part, face, outline, off, color, rim=None, rings=(1, 0.8, 0.45)):
    """A smooth-edged plate following the nose or tail. `outline` is a list of (x, y)."""
    P = [Vector((*p, 0)) for p in outline]; c = sum(P, Vector()) / len(P); sg = 1 if face is front else -1
    def at(p, o):
        z = face(p.x, p.y); e = 0.002; nx = -(face(p.x + e, p.y) - face(p.x - e, p.y)) / (2 * e); ny = -(face(p.x, p.y + e) - face(p.x, p.y - e)) / (2 * e)
        nn = Vector((nx, ny, 1)) if sg > 0 else Vector((-nx, -ny, -1)); nn.normalize(); q = Vector((p.x, p.y, z)) + nn * o; return tuple(q)
    m = len(P); vs = [at(p, -0.004) for p in P]
    for k in rings: vs += [at(c + (p - c) * (k if k < 1 else 0.985), off) for p in P]
    vs.append(at(c, off)); fs = []
    for r in range(len(rings)):
        for i in range(m): j = (i + 1) % m; fs.append([r * m + i, r * m + j, (r + 1) * m + j, (r + 1) * m + i])
    fs += [[len(rings) * m + i, len(rings) * m + (i + 1) % m, len(vs) - 1] for i in range(m)]
    area = sum(P[i].x * P[(i + 1) % m].y - P[(i + 1) % m].x * P[i].y for i in range(m))
    if (area > 0) != (sg > 0): fs = [f[::-1] for f in fs]
    part.add(vs, fs, color); return at
def rrect(x0, y0, x1, y1, r, n=5, skew=0.0):
    out = []
    for cx, cy, a in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)):
        for k in range(n + 1): t = math.radians(a + 90 * k / n); out.append((cx + r * math.cos(t), cy + r * math.sin(t)))
    return [(x + skew * (y - y0), y) for x, y in out]
def on(face, x, y, o=0.0):
    e = 0.002; sg = 1 if face is front else -1; nx = -(face(x + e, y) - face(x - e, y)) / (2 * e); ny = -(face(x, y + e) - face(x, y - e)) / (2 * e)
    v = Vector((nx, ny, 1)) if sg > 0 else Vector((-nx, -ny, -1)); v.normalize(); return Vector((x, y, face(x, y))) + v * o, v
lamp, brake = Part('lamp'), Part('brake')
def disc(part, face, x, y, r, o, color, h=0.006, seg=20):
    p, v = on(face, x, y, o); m = Matrix.Translation(p) @ v.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    part.bm(lambda b: bmesh.ops.create_cone(b, cap_ends=True, segments=seg, radius1=r, radius2=r * 0.96, depth=h), color, m)
def bowl(part, face, x, y, r, color):
    p, v = on(face, x, y, 0.006); m = Matrix.Translation(p) @ v.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    part.bm(lambda b: bmesh.ops.create_cone(b, cap_ends=False, segments=24, radius1=r * 0.6, radius2=r, depth=0.016), color, m, flip=True)
    pts = [m @ Vector((math.cos(a) * r, math.sin(a) * r, 0.008)) for a in (2 * math.pi * k / 24 for k in range(24))]; part.tube(pts, 0.0045, CHROME, 6, closed=True)
for s in (-1, 1):
    f = lambda pts: [(s * x, y) for x, y in pts]
    patch(trim, front, f([(0.56, 0.66), (0.62, 0.61), (0.9, 0.62), (1.1, 0.67), (1.185, 0.77), (1.19, 0.85), (1.12, 0.88), (0.9, 0.855), (0.7, 0.8), (0.58, 0.74)]), 0.006, GLOSS)
    for x, y, r in ((0.7, 0.712, 0.042), (0.84, 0.728, 0.047), (0.98, 0.75, 0.042)):
        bowl(trim, front, s * x, y, r, srgb(0x9aa0a8)); disc(lamp, front, s * x, y, r * 0.5, 0.009, (0.95, 0.93, 0.86) if x < 0.95 else (0.12, 0.12, 0.13), 0.012)
    lamp.tube([on(front, s * x, y, 0.012)[0] for x, y in ((0.585, 0.752), (0.72, 0.812), (0.9, 0.85), (1.06, 0.868), (1.15, 0.86))], 0.0075, (0.55, 0.6, 0.68), 6, 16)
    lamp.tube([on(front, s * x, y, 0.012)[0] for x, y in ((1.07, 0.7), (1.13, 0.745), (1.165, 0.81))], 0.011, (0.32, 0.11, 0.0), 6, 8)
    patch(trim, front, f(rrect(0.66, 0.4, 0.98, 0.5, 0.045)), 0.004, GLOSS); disc(lamp, front, s * 0.82, 0.45, 0.026, 0.01, (0.2, 0.19, 0.17))
    # tail: a tall stack of three lamps in a dark housing
    patch(trim, back, f(rrect(0.985, 0.78, 1.165, 1.46, 0.05)), 0.008, GLOSS)
    for y0, y1, c in ((1.2, 1.41, (0.22, 0.006, 0.004)), (1.02, 1.17, (0.13, 0.045, 0.0)), (0.83, 0.99, (0.07, 0.07, 0.07))):
        patch(lamp, back, f(rrect(1.01, y0, 1.14, y1, 0.03, 4)), 0.013, c)
    lamp.tube([on(back, s * x, y, 0.017)[0] for x, y in ((1.012, 1.2), (1.012, 1.4), (1.075, 1.412), (1.138, 1.4), (1.138, 1.2))], 0.006, (0.5, 0.012, 0.006), 6, 20)
    patch(brake, back, f(rrect(1.02, 1.21, 1.13, 1.4, 0.03, 4)), 0.016, WHITE)
    patch(trim, back, f(rrect(0.9, 0.38, 1.12, 0.43, 0.02, 3)), 0.006, srgb(0x5a0806))
patch(brake, back, rrect(-0.42, 2.44, 0.42, 2.475, 0.015, 3), 0.009, WHITE)
patch(trim, front, rrect(-0.5, 0.36, 0.5, 0.52, 0.05), 0.004, GLOSS)                                    # lower intake with bars
for y in (0.4, 0.44, 0.48): trim.tube([on(front, x, y, 0.009)[0] for x in (-0.47, -0.2, 0.2, 0.47)], 0.006, GREY, 6, 8)
patch(trim, front, rrect(-0.235, 0.565, 0.235, 0.715, 0.012, 3), 0.012, srgb(0x0a3aa8))                 # plate, lettered in bus.ts
trim.tube([on(front, x, 0.9, 0.004)[0] for x in (-0.95, -0.5, 0, 0.5, 0.95)], 0.007, CHROME, 6, 20)
patch(trim, front, [(0.075 * math.cos(a), 0.815 + 0.045 * math.sin(a)) for a in (2 * math.pi * k / 28 for k in range(28))], 0.009, CHROME); patch(trim, front, [(0.06 * math.cos(a), 0.815 + 0.032 * math.sin(a)) for a in (2 * math.pi * k / 28 for k in range(28))], 0.012, GLOSS)
# engine cover: louvres, handle, plate
patch(trim, back, rrect(-0.82, 0.5, 0.82, 1.0, 0.05), 0.004, srgb(0x111215))
for k in range(9): trim.box((1.52, 0.03, 0.022), (0, 0.545 + k * 0.051, back(0, 0.6) - 0.012), GREY, 0.006, 1, Matrix.Rotation(0.5, 4, 'X'))
patch(trim, back, rrect(-0.235, 1.09, 0.235, 1.235, 0.012, 3), 0.01, srgb(0x0a3aa8))
trim.tube([(-0.12, 0.43, back(0, 0.43) - 0.005), (-0.1, 0.43, back(0, 0.43) - 0.035), (0.1, 0.43, back(0, 0.43) - 0.035), (0.12, 0.43, back(0, 0.43) - 0.005)], 0.008, CHROME, 6, 10)
for s in (-1, 1): trim.box((0.3, 0.09, 0.1), (s * 0.95, 0.31, -5.17), RUBBER, 0.03)
# wipers: jointed arms and long blades
for s, x0, x1 in ((1, 0.12, 0.98), (-1, -0.22, -1.0)):
    a = on(front, x0, 1.045, 0.02)[0]; b = on(front, mix(x0, x1, 0.52), 1.2, 0.045)[0]; trim.ball(0.022, a, RUBBER, seg=10)
    trim.tube([a, mix(a, b, 0.5) + Vector((0, 0, 0.012)), b], 0.0085, RUBBER, 6, 8); trim.tube([on(front, mix(x0, x1, t) + s * 0.02, 1.1 + 0.2 * t, 0.018)[0] for t in (0.06, 0.3, 0.6, 1)], 0.007, RUBBER, 5, 14)
# mirrors on curved arms
for s in (-1, 1):
    P = [place(s * 1.2, 2.52, 4.72), (s * 1.36, 2.5, 4.98), (s * 1.43, 2.38, 5.1), (s * 1.43, 2.24, 5.1)]
    trim.tube(P, 0.02, RUBBER, 10, 14); trim.box((0.2, 0.4, 0.11), (s * 1.43, 2.04, 5.1), RUBBER, 0.045, 4); trim.box((0.165, 0.2, 0.006), (s * 1.43, 2.115, 5.043), srgb(0x39434f), 0.003, 1); trim.box((0.165, 0.11, 0.006), (s * 1.43, 1.93, 5.043), srgb(0x39434f), 0.003, 1)
    lamp.box((0.012, 0.09, 0.03), (s * 1.532, 2.06, 5.11), (0.3, 0.1, 0.0), 0.005)
# arches: rolled lip, dark well
for s in (-1, 1):
    for z in (FRONT, REAR):
        R = 0.565; pr = [(0.0, -0.03), (0.004, 0.016), (0.02, 0.024), (0.045, 0.022), (0.06, 0.0), (0.06, -0.03)]; a0 = -0.38
        rings = [[(s * (W + h), RW + (R + r) * math.sin(a), z + (R + r) * math.cos(a)) for r, h in pr] for a in (mix(a0, math.pi - a0, k / 36) for k in range(37))]
        trim.loft([r if s < 0 else r[::-1] for r in rings], RUBBER, caps=False)
        well = [[(s * h, RW + (R + 0.01) * math.sin(a), z + (R + 0.01) * math.cos(a)) for h in (W - 0.01, 0.7)] for a in (mix(a0, math.pi - a0, k / 24) for k in range(25))]
        trim.loft([r if s > 0 else r[::-1] for r in well], (0.002, 0.002, 0.002), closed=False, caps=False)
        trim.cyl(R + 0.01, 0.02, (s * 0.7, RW, z), (0.002, 0.002, 0.002), 'x', 32)
trim.box((2.3, 0.05, 10.0), (0, 0.27, 0), (0.002, 0.002, 0.002), 0.01, 1); trim.box((1.2, 0.2, 9.0), (0, 0.2, -0.2), (0.003, 0.003, 0.003), 0.04, 1)
# door leaves: seals and grab bars; step edge
for a, b in DOORS:
    for z in (a + 0.02, (a + b) / 2 - 0.03, (a + b) / 2 + 0.03, b - 0.02): trim.box((0.03, 2.0, 0.03), (-(W * 0.99) + 0.008, 1.42, z), RUBBER, 0.008, 1)
    for z in ((a + b) / 2 - 0.12, (a + b) / 2 + 0.12): trim.tube([(-1.2, 0.8, z), (-1.17, 0.82, z), (-1.165, 1.2, z), (-1.17, 1.58, z), (-1.2, 1.6, z)], 0.012, srgb(0xe0a020), 8, 12)
    trim.box((0.06, 0.03, b - a), (-1.23, 0.32, (a + b) / 2), srgb(0xd8a010), 0.005, 1)
# side markers, charging flap, gutter
for s in (-1, 1):
    for z in (4.0, 1.25, -1.35, -4.3):
        if s < 0 and any(a - 0.1 < z < b + 0.1 for a, b in DOORS): z += 1.0 if z > 0 else -0.6
        lamp.box((0.012, 0.03, 0.085), (s * (W + 0.002), 0.4, z), (0.16, 0.055, 0.0), 0.004)
    trim.tube([place(s * (W + 0.004), 2.6, z) for z in (4.6, 2, 0, -2, -4.9)], 0.009, srgb(0xb9bec4), 6, 12)
# roof: battery fairing, air conditioning with louvres and fans, aerials
def fairing(w, h, z0, z1, y0, color):
    sec = lambda k, i: [(x * k, y0 + (y - 0) * i, None) for x, y in ((-w / 2, 0), (-w / 2 + 0.03, h * 0.55), (-w / 2 + 0.12, h * 0.92), (-w / 4, h), (0, h * 1.02), (w / 4, h), (w / 2 - 0.12, h * 0.92), (w / 2 - 0.03, h * 0.55), (w / 2, 0))]
    st = [(z0, 0.93, 0.05), (z0 + 0.06, 0.965, 0.55), (z0 + 0.2, 0.99, 0.92), (z0 + 0.4, 1, 1), (z1 - 0.4, 1, 1), (z1 - 0.2, 0.99, 0.92), (z1 - 0.06, 0.965, 0.55), (z1, 0.93, 0.05)]
    paint.loft([[(x, y, z) for x, y, _ in sec(k, i)][::-1] for z, k, i in st], color, closed=False, caps=False)
fairing(1.95, 0.27, -3.6, -0.5, 2.87, WHITE); fairing(1.9, 0.25, 1.0, 3.5, 2.87, WHITE)
for z in (-2.7, -1.4): trim.cyl(0.27, 0.02, (0, 3.15, z), GREY, 'y', 32); trim.cyl(0.24, 0.022, (0, 3.152, z), srgb(0x0c0d0f), 'y', 32); [trim.box((0.48, 0.008, 0.014), (0, 3.166, z), GREY, 0.003, 1, Matrix.Rotation(k * math.pi / 4, 4, 'Y')) for k in range(4)]
for s in (-1, 1):
    for k in range(5): trim.box((0.02, 0.018, 1.5), (s * (0.95 - k * 0.006), 2.92 + k * 0.026, 2.25), GREY, 0.004, 1)
trim.ball(0.05, (0.3, 2.9, 4.1), RUBBER, (1, 0.8, 1.8), 14)

# ---- saloon
sal = Part('saloon'); FLOOR, SEAT, SHADE, RAIL, PANEL, CEIL = srgb(0x62666b), srgb(0x2563ae), srgb(0x3f7cc6), srgb(0xeea818), srgb(0xb9bcbe), srgb(0xe2e2de)
def sheet(o, u, v, nu, nv, color, part=sal):
    o, u, v = Vector(o), Vector(u), Vector(v); part.add([o + u * (i / nu) + v * (j / nv) for j in range(nv + 1) for i in range(nu + 1)], [[j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i] for j in range(nv) for i in range(nu)], color)
sheet((-1.2, 0.4, 4.9), (2.4, 0, 0), (0, 0, -6.1), 12, 34, FLOOR); sheet((-1.2, 0.61, -1.2), (2.4, 0, 0), (0, 0, -3.8), 12, 22, FLOOR); sheet((-1.2, 0.4, -1.2), (2.4, 0, 0), (0, 0.21, 0), 12, 2, RAIL)
for s in (-1, 1):
    for a, b in ([(-5.0, 4.9)] if s > 0 else [(-5.0, -0.75), (0.62, 3.42)]):
        m = max(2, int((b - a) / 0.2)); o, v = ((s * 1.19, 0.4, a), (0, 0, b - a)); sheet(o, v, (0, 0.62, 0), m, 4, PANEL) if s < 0 else sheet((s * 1.19, 0.4, b), (0, 0, a - b), (0, 0.62, 0), m, 4, PANEL)
    q = [(1.185, 2.44), (1.12, 2.5), (0.95, 2.56), (0.86, 2.585), (0.5, 2.6)]
    rr = [[(s * x, y, z) for x, y in q] for z in np.linspace(4.7, -5.0, 48)]; sal.loft(rr if s > 0 else [r[::-1] for r in rr], CEIL, closed=False, caps=False)
    for z in (-4.0, -2.0, 0.0, 2.0): # adverts above the windows
        a = Vector((s * 1.15, 2.468, z - 0.45)); sheet(a if s > 0 else a + Vector((0, 0, 0.9)), (0, 0, 0.9 * s), (-s * 0.13, 0.075, 0), 4, 1, srgb([0xd05030, 0x2a7a60, 0x2a50a0, 0xd0a030][int(z / 2) + 2]))
sheet((-0.5, 2.6, -5.0), (1.0, 0, 0), (0, 0, 9.7), 5, 48, CEIL)
sheet((1.19, 0.6, -5.0), (-2.38, 0, 0), (0, 0.72, 0), 12, 4, PANEL)
seat = Part('seat')
def shape(rows_, color, flip=False):
    N = 9; vs = []; fs = []
    for (y, z, w, dip) in rows_:
        for i in range(N): u = i / (N - 1) * 2 - 1; e = 1 - abs(u) ** 6; vs.append((u * w, y - dip * (1 - u * u) + 0.012 * abs(u) ** 3, z))
    return vs, [[j * N + i, j * N + i + 1, (j + 1) * N + i + 1, (j + 1) * N + i] for j in range(len(rows_) - 1) for i in range(N - 1)]
base = [(0.40, 0.235, 0.17, 0.0), (0.428, 0.225, 0.185, 0.004), (0.436, 0.17, 0.19, 0.012), (0.43, 0.05, 0.19, 0.018), (0.432, -0.09, 0.19, 0.014), (0.47, -0.17, 0.19, 0.006)]
backp = [(0.47, -0.17, 0.19), (0.58, -0.2, 0.192), (0.75, -0.235, 0.19), (0.88, -0.262, 0.18), (0.955, -0.283, 0.16), (0.985, -0.3, 0.12)]
v, f = shape(base, SEAT); seat.add(v, [q[::-1] for q in f], SEAT)
N = 9; vs = [((i / 4 - 1) * w, y, z - 0.022 * (1 - (i / 4 - 1) ** 2)) for y, z, w in backp for i in range(N)]
fs = [[j * N + i, j * N + i + 1, (j + 1) * N + i + 1, (j + 1) * N + i] for j in range(5) for i in range(8)]
seat.add(vs, [q[::-1] for q in fs], SEAT); seat.add([(x, y, z - 0.03) for x, y, z in vs], fs, srgb(0x1c4c88))
seat.box((0.3, 0.36, 0.014), (0, 0.735, -0.234), SHADE, 0.006, 1, Matrix.Rotation(-0.17, 4, 'X')); seat.box((0.3, 0.014, 0.28), (0, 0.434, 0.05), SHADE, 0.006, 1)
seat.tube([(-0.12, 0.95, -0.3), (-0.11, 1.02, -0.315), (0, 1.035, -0.32), (0.11, 1.02, -0.315), (0.12, 0.95, -0.3)], 0.0125, RAIL, 7, 12)
for s in (-1, 1):
    k = 0; z = -4.3
    while z < 2.6:
        if s > 0 or z < -1.3 or z > 1.1:
            y = 0.62 if z < -1.2 else 0.42
            for o in (-0.2, 0.2): sal.join(seat, (s * 0.76 + o, y, z))
            sal.box((0.6, 0.05, 0.3), (s * 0.79, y + 0.37, z), GREY, 0.015, 1); sal.box((0.06, 0.36, 0.24), (s * 0.79, y + 0.18, z), GREY, 0.015, 1)
        z += 0.86
    for z in (FRONT, REAR): sal.box((0.42, 0.62, 1.3), (s * 0.99, 0.72 if z < 0 else 0.7, z), PANEL, 0.06, 2) if z > 0 else None
for x, z in ((-0.36, -0.95), (-0.36, 0.82), (0.36, -0.1), (-0.36, 3.1), (0.36, 1.9), (-0.36, -2.9), (0.36, -2.9)):
    y0 = 0.61 if z < -1.2 else 0.4; sal.tube([(x, y0, z), (x, 1.2, z), (x, 1.9, z), (x, 2.58, z)], 0.017, RAIL, 10); sal.cyl(0.035, 0.02, (x, y0 + 0.012, z), RAIL, 'y', 12)
for s in (-1, 1):
    sal.tube([(s * 0.4, 2.56, 2.95), (s * 0.4, 2.2, 2.85), (s * 0.4, 2.17, 0), (s * 0.4, 2.2, -4.2), (s * 0.4, 2.56, -4.3)], 0.015, RAIL, 8, 30)
    z = -3.8
    while z < 2.7:
        sal.box((0.024, 0.15, 0.028), (s * 0.4, 2.1, z), srgb(0x33363a), 0.006, 1); sal.bm(lambda b: bmesh.ops.create_uvsphere(b, u_segments=4, v_segments=3, radius=0.001), RAIL)
        sal.tube([(s * 0.4, 1.965 + 0.055 * math.cos(a), z + 0.055 * math.sin(a)) for a in (2 * math.pi * k / 14 for k in range(14))], 0.0085, srgb(0xe6e3da), 6, closed=True); z += 0.52
# validator by the front door, screen behind the driver
sal.box((0.13, 0.22, 0.1), (-0.36, 1.28, 3.1), srgb(0x2a66c0), 0.025, 3); sal.box((0.1, 0.1, 0.006), (-0.36, 1.31, 3.153), srgb(0x9fe0ff), 0.004, 1)
sal.box((0.7, 0.4, 0.05), (0.62, 2.18, 3.36), srgb(0x101114), 0.015, 2)
# ---- driver's place
D = 0.68
sal.box((1.02, 0.1, 1.25), (0.68, 0.44, 4.05), srgb(0x2c2f34), 0.02, 2)                                              # platform
sal.loft([[(D + x * w, 0.86 + y, 3.92 + z) for x, y in ((-1, 0), (-0.93, 0.05), (-0.6, 0.075), (0, 0.062), (0.6, 0.075), (0.93, 0.05), (1, 0), (0.85, -0.05), (-0.85, -0.05))] for z, w in ((-0.24, 0.2), (-0.2, 0.24), (0, 0.255), (0.18, 0.25), (0.25, 0.2))], srgb(0x23262b))
sal.loft([[(D + x * w, y + 0.0, 3.66 - (y - 0.92) * 0.16 + d) for x, d in ((-1, 0.03), (-0.85, 0.075), (-0.5, 0.05), (0, 0.035), (0.5, 0.05), (0.85, 0.075), (1, 0.03), (0.8, -0.045), (-0.8, -0.045))] for y, w in ((0.9, 0.2), (0.97, 0.235), (1.2, 0.25), (1.4, 0.235), (1.52, 0.2), (1.56, 0.15))], srgb(0x23262b))
sal.loft([[(D + x * w, y, 3.555 + d) for x, d in ((-1, 0), (-0.8, 0.045), (0, 0.05), (0.8, 0.045), (1, 0), (0.8, -0.04), (-0.8, -0.04))] for y, w in ((1.58, 0.1), (1.61, 0.13), (1.7, 0.135), (1.76, 0.12), (1.78, 0.08))], srgb(0x2b2f35))
sal.cyl(0.05, 0.34, (D, 0.66, 3.9), GREY, 'y', 14); sal.box((0.4, 0.06, 0.42), (D, 0.8, 3.9), GREY, 0.02, 2)
# binnacle wrapping round the wheel
arc = [(math.radians(a), r) for a, r in ((-62, 0.62), (-40, 0.6), (-18, 0.6), (0, 0.61), (18, 0.6), (40, 0.6), (62, 0.62))]
def dash(r0, y): return [(min(1.165, D + math.sin(a) * (r + r0)), y, 4.18 + math.cos(a) * (r + r0)) for a, r in arc]
sal.loft([dash(0.0, 0.5), dash(0.0, 0.9), dash(-0.02, 1.0), dash(0.02, 1.075), dash(0.12, 1.115), dash(0.24, 1.11), dash(0.3, 1.05), dash(0.3, 0.5)], srgb(0x3a3e45), closed=False, caps=False)
sal.box((1.25, 0.72, 0.4), (-0.28, 0.72, 4.83), srgb(0x3d4148), 0.08, 3); sal.box((0.5, 0.72, 0.5), (0.95, 0.72, 4.72), srgb(0x3d4148), 0.08, 3)
glow = Part('glow')
tl = Matrix.Rotation(math.radians(-58), 4, 'X')
sal.box((0.36, 0.17, 0.03), (D, 1.125, 4.77), srgb(0x0b0c0e), 0.02, 2, Matrix.Rotation(math.radians(-32), 4, 'X') @ Matrix.Rotation(math.pi, 4, 'Y'))
glow.box((0.3, 0.12, 0.004), (D, 1.133, 4.75), (0.05, 0.16, 0.24), 0.002, 1, Matrix.Rotation(math.radians(32), 4, 'X'))
for x, c in ((-0.1, (0.7, 0.8, 0.9)), (0.1, (0.7, 0.8, 0.9))): glow.tube([(D + x + 0.042 * math.cos(a), 1.136 + 0.036 * math.sin(a), 4.745 + 0.022 * math.sin(a)) for a in (math.radians(q) for q in range(-40, 230, 27))], 0.0025, c, 4)
sal.box((0.2, 0.14, 0.02), (D - 0.52, 1.2, 4.5), srgb(0x0b0c0e), 0.012, 2, Matrix.Rotation(math.radians(38), 4, 'Y') @ Matrix.Rotation(math.radians(16), 4, 'X')); glow.box((0.175, 0.115, 0.004), (D - 0.512, 1.2, 4.488), (0.06, 0.2, 0.32), 0.002, 1, Matrix.Rotation(math.radians(38), 4, 'Y') @ Matrix.Rotation(math.radians(16), 4, 'X'))
# steering wheel: centre, radius and tilt are used for the driver's hands in bus.ts
C, R_, T = Vector((D, 1.16, 4.36)), 0.225, math.radians(28)
tilt = Matrix.Translation(C) @ Matrix.Rotation(-T, 4, 'X')
P = lambda a, r, h=0.0: tilt @ Vector((math.cos(a) * r, h, math.sin(a) * r))
sal.tube([P(2 * math.pi * k / 40, R_) for k in range(40)], 0.0165, srgb(0x111214), 10, closed=True)
for a in (90, 215, 325): sal.tube([P(math.radians(a), 0.05, -0.02), P(math.radians(a), 0.13, -0.016), P(math.radians(a), R_, 0)], [0.02, 0.014, 0.013], srgb(0x1a1c1f), 8, 8)
sal.bm(lambda b: bmesh.ops.create_cone(b, cap_ends=True, segments=24, radius1=0.075, radius2=0.06, depth=0.04), srgb(0x1a1c1f), tilt @ Matrix.Translation((0, -0.015, 0)) @ Matrix.Rotation(-math.pi / 2, 4, 'X'))
sal.tube([P(0, 0, -0.03), P(0, 0, -0.2), (D, 0.55, 4.62)], [0.03, 0.035, 0.05], srgb(0x1a1c1f), 12, 10)
sal.box((0.09, 0.1, 0.03), (D - 0.09, 0.53, 4.68), srgb(0x111214), 0.01, 1, Matrix.Rotation(-0.6, 4, 'X')); sal.box((0.09, 0.1, 0.03), (D + 0.1, 0.53, 4.68), srgb(0x111214), 0.01, 1, Matrix.Rotation(-0.6, 4, 'X'))
# partition: solid behind, half gate towards the aisle, glass above; fare box; sun blind; rear-view mirror
sal.box((1.02, 1.0, 0.035), (0.68, 0.92, 3.4), srgb(0x3a3e44), 0.012, 1); glass.box((0.98, 0.95, 0.008), (0.68, 1.92, 3.4), WHITE, 0.002, 1)
sal.box((0.035, 0.75, 0.72), (0.17, 0.82, 3.78), srgb(0x3a3e44), 0.015, 2); sal.tube([(0.17, 0.45, 3.42), (0.17, 1.35, 3.42), (0.17, 1.42, 3.5), (0.17, 1.42, 4.05), (0.17, 1.35, 4.13), (0.17, 0.45, 4.13)], 0.016, RAIL, 8, 30)
sal.tube([(0.17, 0.42, 3.4), (0.17, 1.4, 3.4), (0.17, 2.58, 3.4)], 0.018, RAIL, 10)
sal.box((0.24, 0.62, 0.3), (0.02, 0.73, 4.42), srgb(0xb0b5bb), 0.03, 3); sal.box((0.24, 0.2, 0.26), (0.02, 1.13, 4.42), srgb(0xd8a21c), 0.03, 3); sal.box((0.14, 0.012, 0.03), (0.02, 1.232, 4.42), srgb(0x0a0a0a), 0.003, 1)
sal.box((0.95, 0.3, 0.012), (0.62, 2.28, 4.93), srgb(0x17191c), 0.004, 1, Matrix.Rotation(-0.1, 4, 'X')); sal.box((0.34, 0.12, 0.03), (0.0, 2.32, 4.8), srgb(0x101114), 0.02, 2)
# lamps: two flush strips and a small one over the doors
for s in (-1, 1): glow.box((0.1, 0.014, 8.2), (s * 0.62, 2.588, -0.6), (1, 0.98, 0.9), 0.005, 1)
for a, b in DOORS: glow.box((0.05, 0.012, 0.8), (-1.0, 2.545, (a + b) / 2), (0.7, 0.68, 0.62), 0.004, 1)

# ---- wheel, outer face towards -x: ten-hole steel disc, hub, nuts, deep tyre
def wheel(rear):
    w = Part('wheel_rear' if rear else 'wheel'); r, h = RW, 0.14; tyre, rim, dark = srgb(0x15161a), srgb(0xa9aeb5), srgb(0x0b0c0e); w_ = []
    prof = [(0.27, h), (0.3, h * 1.02), (0.36, h * 1.08), (0.42, h * 1.04), (0.455, h * 0.9), (r, h * 0.72), (r, h * 0.42), (0.47, h * 0.4), (0.47, h * 0.32), (r, h * 0.3), (r, -h * 0.3), (0.47, -h * 0.32), (0.47, -h * 0.4), (r, -h * 0.42), (r, -h * 0.72), (0.455, -h * 0.9), (0.42, -h * 1.04), (0.36, -h * 1.08), (0.3, -h * 1.02), (0.285, -h * 0.98)]
    w.lathe(prof, (0, 0, 0), tyre, 'x', 56)
    face = [(0.29, -h * 1.0), (0.285, -h * 1.1), (0.272, -h * 1.1), (0.264, -h * 0.9), (0.255, -h * 0.55)]
    if rear: face += [(0.245, h * 0.1), (0.21, h * 0.25), (0.15, h * 0.2), (0.12, h * 0.1), (0.115, -h * 0.5), (0.1, -h * 0.62), (0.0, -h * 0.64)]
    else: face += [(0.235, -h * 0.5), (0.2, -h * 0.72), (0.165, -h * 0.98), (0.12, -h * 1.02), (0.095, -h * 1.04), (0.085, -h * 1.35), (0.06, -h * 1.45), (0.0, -h * 1.47)]
    w.lathe(face, (0, 0, 0), rim, 'x', 56)
    for k in range(10):
        a = 2 * math.pi * k / 10; q = 0.21; x = h * (0.24 if rear else -0.645)
        n_ = Vector((-1, 0, 0)) if rear else Vector((-1, 0.0, 0)); w.ball(0.027, (x + 0.004, q * math.cos(a), q * math.sin(a)), dark, (0.35 if rear else 0.62, 1.0, 1.0), 14)
        b = a + math.pi / 10; q = 0.142; x = h * (0.18 if rear else -1.0); w.cyl(0.0125, 0.03, (x - 0.012, q * math.cos(b), q * math.sin(b)), srgb(0x6d7278), 'x', 6)
    if not rear: w.tube([(-h * 1.03, 0.142 * math.cos(a), 0.142 * math.sin(a)) for a in (2 * math.pi * k / 30 for k in range(30))], 0.004, srgb(0xc23a1c), 5, closed=True)
    return w

reset()
objs = {}
for p, sharp in ((paint, 40), (trim, 35), (glass, 40), (lamp, 40), (brake, 40), (glow, 40), (wheel(False), 32), (wheel(True), 32)): objs[p.name] = p.object(sharp=sharp)
objs['saloon'] = sal.object(sharp=38)

# ---- bake the saloon's own light into its colours
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 700; sc.cycles.device = 'CPU'
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.02, 0.022, 0.03, 1)
for o in objs.values(): material(o, 'm_' + o.name)
for o in ('glass', 'brake', 'wheel', 'wheel_rear', 'lamp', 'glow'): objs[o].hide_render = True
for m in ('m_paint', 'm_trim', 'm_saloon'): bpy.data.materials[m].node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1; bpy.data.materials[m].node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
def area(x, y, z, sx, sz, e):
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sz; l.energy = e; l.color = (1, 0.97, 0.9)
    o = bpy.data.objects.new('a', l); o.location = (x, -z, y); sc.collection.objects.link(o)
for s in (-1, 1): area(s * 0.62, 2.57, -0.6, 0.12, 8.2, 95)
area(0.68, 2.5, 4.3, 0.4, 0.3, 14)
o = objs['saloon']; b = o.data.color_attributes.new('Bake', 'FLOAT_COLOR', 'CORNER')
o.data.color_attributes.active_color = b
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT', 'COLOR'}, target='VERTEX_COLORS', save_mode='INTERNAL')
d = np.empty(len(o.data.loops) * 4, np.float32); b.data.foreach_get('color', d); d = d.reshape(-1, 4)
# corners that share a point and a colour share their light: no speckles
vi = np.empty(len(o.data.loops), np.int64); o.data.loops.foreach_get('vertex_index', vi); base = np.empty(len(o.data.loops) * 4, np.float32); o.data.color_attributes['Color'].data.foreach_get('color', base)
nrm = np.empty(len(o.data.loops) * 3, np.float32); o.data.corner_normals.foreach_get('vector', nrm)
key = np.column_stack([vi, np.round(base.reshape(-1, 4)[:, :3] * 200), np.round(nrm.reshape(-1, 3) * 4)]).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
tot = np.zeros((inv.max() + 1, 3)); np.add.at(tot, inv, d[:, :3]); d[:, :3] = (tot / np.bincount(inv)[:, None])[inv]
print('bake mean', d[:, :3].mean(), 'p95', np.percentile(d[:, :3], 95))
d[:, :3] = np.clip(d[:, :3] * 0.62 / np.percentile(d[:, :3], 95), 0, 1); d[:, 3] = 1
o.data.color_attributes['Color'].data.foreach_set('color', d.ravel()); o.data.color_attributes.remove(o.data.color_attributes['Bake']); o.data.color_attributes.active_color = o.data.color_attributes['Color']; o.data.color_attributes.render_color_index = 0
for k, q in (('trim', 0.16), ('saloon', 0.16), ('wheel', 0.14), ('wheel_rear', 0.14)): objs[k + '_far'] = lighter(objs[k], k + '_far', q)
export(OUT, list(objs.values()))
