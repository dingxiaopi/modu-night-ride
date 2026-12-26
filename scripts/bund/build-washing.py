"""Washing hung out to dry, and an air-conditioner's outdoor unit. Garments are cut flat, sewn front to back and dropped by Blender's cloth solver, so the folds are real.
Every garment hangs from y 0 with the pole along x. White cloth is dyed in src/lilong.ts. Run: Blender -b -P scripts/bund/build-washing.py -- <output.glb>"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'vehicles'))
from kit import *
from mathutils.geometry import delaunay_2d_cdt
OUT = sys.argv[sys.argv.index('--') + 1]
reset(); sc = bpy.context.scene
def inside(p, poly):
    c = False; j = len(poly) - 1
    for i in range(len(poly)):
        a, b = poly[i], poly[j]
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: c = not c
        j = i
    return c
def cut(poly, step):
    """Triangles filling an outline, about `step` apart."""
    rim = []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        n = max(1, round(math.hypot(b[0] - a[0], b[1] - a[1]) / step)); rim += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    xs = [p[0] for p in poly]; ys = [p[1] for p in poly]; pts = [Vector(p) for p in rim]; j = 0; y = min(ys) + step * 0.6
    while y < max(ys):
        x = min(xs) + (step / 2 if j % 2 else 0)
        while x < max(xs):
            if inside((x, y), poly) and min(math.hypot(x - q[0], y - q[1]) for q in rim) > step * 0.55: pts.append(Vector((x, y)))
            x += step
        y += step * 0.87; j += 1
    v, e, f, *_ = delaunay_2d_cdt(pts, [], [list(range(len(rim)))], 1, 1e-5); return v, f, len(rim)
def sew(name, poly, pin, step=0.03, double=True, frames=70, puff=0.0, shrink=-0.03, stiff=6, gap=0.012, seed=1):
    """`pin(x, y)` gives how firmly a point is held."""
    v, f, rim = cut(poly, step); n = len(v); rng = np.random.RandomState(seed); V = [(p.x, -gap * (0 if i < rim else 1) + rng.uniform(-.002, .002), p.y) for i, p in enumerate(v)]; F = [tuple(t) for t in f]
    if double:
        back = [i if i < rim else n + i - rim for i in range(n)]; V += [(p.x, gap + rng.uniform(-.002, .002), p.y) for i, p in enumerate(v) if i >= rim]; F += [tuple(back[i] for i in reversed(t)) for t in f]
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); flat = np.array([(p[0], p[2], p[1]) for p in V])
    g = o.vertex_groups.new(name='pin')
    for i, p in enumerate(V):
        w = pin(p[0], p[2])
        if w > 0: g.add([i], w, 'REPLACE')
    c = o.modifiers.new('c', 'CLOTH'); s = c.settings; s.quality = 8; s.mass = 0.18; s.tension_stiffness = 14; s.compression_stiffness = 8; s.shear_stiffness = 4; s.bending_stiffness = 0.04 * stiff; s.vertex_group_mass = 'pin'; s.shrink_min = shrink; s.air_damping = 1.5
    if puff: s.use_pressure = True; s.uniform_pressure_force = puff
    c.collision_settings.use_collision = False; c.collision_settings.use_self_collision = double; c.collision_settings.self_distance_min = 0.004; c.point_cache.frame_end = frames
    w = bpy.data.objects.new('wind', None); w.field if False else None
    for fr in range(1, frames + 1): sc.frame_set(fr)
    dg = bpy.context.evaluated_depsgraph_get(); m2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); P = np.empty(len(m2.vertices) * 3); m2.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    bpy.data.objects.remove(o); sc.frame_set(1); print(name, len(V), 'drop', P[:, 2].min().round(2), 'depth', np.ptp(P[:, 1]).round(3)); return P, F, flat
made = []
def part(name, P, F, tone, extra=None, thin=0.35):
    """Bakes tone(x, y of the flat pattern, side) into colours, thickens nothing, thins the mesh."""
    p = Part(name); FL = tone[1]; fn = tone[0]
    for t in F: q = [Vector((P[i][0], P[i][2], -P[i][1])) for i in t]; c = [FL[i] for i in t]; x, y, d = (sum(a[k] for a in c) / len(c) for k in range(3)); p.add(q, [list(range(len(t)))], fn(x, y, d))
    o = p.object(sharp=80, weld=1e-4); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = thin; bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.modifier_apply(modifier='d')
    if extra: # hanger, pegs: joined in, coloured themselves
        h = extra.object(sharp=40); bpy.ops.object.select_all(action='DESELECT'); h.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.join()
    made.append(o); return o
WHITE = (1, 1, 1); mir = lambda half: half + [(-x, y) for x, y in reversed(half) if abs(x) > 1e-6]
def hanger(w=0.2, y=-0.1):
    h = Part('h'); c = srgb(0x2f6aa8); h.tube([(-w, y - 0.045, 0), (-w * 0.5, y - 0.012, 0), (0, y + 0.012, 0), (w * 0.5, y - 0.012, 0), (w, y - 0.045, 0)], 0.006, c, 6, 14); h.tube([(-w, y - 0.045, 0), (0, y - 0.06, 0), (w, y - 0.045, 0)], 0.004, c, 5, 8)
    h.tube([(0, y + 0.012, 0), (0, y + 0.07, 0), (0.02, y + 0.1, 0), (0.0, y + 0.13, 0), (-0.024, y + 0.112, 0)], 0.0035, srgb(0x9aa0a6), 5, 14); return h
def pegs(xs):
    h = Part('p')
    for i, x in enumerate(xs): c = srgb([0xc83a30, 0x2a7ac0, 0xe0b030, 0x3a9a58][i % 4]); h.box((0.012, 0.075, 0.03), (x, -0.012, 0.0), c, 0.003, 1); h.box((0.014, 0.012, 0.04), (x, 0.012, 0), c, 0.003, 1)
    return h
on_hanger = lambda y0: (lambda x, y: 1.0 if y > y0 - 0.02 - abs(x) * 0.28 and abs(x) < 0.21 else 0.0)

# T-shirt
tee = mir([(0.0, -0.165), (0.05, -0.155), (0.085, -0.115), (0.1, -0.1), (0.22, -0.145), (0.4, -0.27), (0.335, -0.365), (0.245, -0.3), (0.25, -0.5), (0.255, -0.78), (0, -0.79)])
P, F, fl = sew('tee', tee, on_hanger(-0.1), puff=0.6)
part('tee_solid', P, F, (lambda x, y, d: (0.8, 0.8, 0.8) if (math.hypot(x, (y + 0.075) * 1.1) < 0.112) or y < -0.765 or (abs(x) > 0.33 and y < -0.05 and (abs(x) - 0.33) * 0.7 + (y + 0.36) * -0.72 > 0.045) else WHITE, fl), hanger())
# long-sleeved shirt with collar, placket, buttons, pocket and cuffs
shirt = mir([(0.0, -0.125), (0.06, -0.105), (0.09, -0.095), (0.225, -0.145), (0.3, -0.24), (0.345, -0.48), (0.385, -0.72), (0.31, -0.735), (0.262, -0.5), (0.238, -0.33), (0.245, -0.55), (0.262, -0.82), (0.2, -0.86), (0, -0.84)])
P, F, fl = sew('shirt', shirt, on_hanger(-0.1), puff=0.5, seed=4)
def st(x, y, d):
    if d < 0 and abs(x) < 0.014 and y < -0.13: return (0.86, 0.86, 0.86)
    if y > -0.15 and abs(x) < 0.1: return (0.92, 0.92, 0.92)
    if y < -0.67 and abs(x) > 0.3: return (0.85, 0.85, 0.85)
    if d < 0 and 0.06 < x < 0.17 and -0.4 < y < -0.27: return (0.9, 0.9, 0.9)
    return WHITE
ex = hanger(); near = lambda x, y: P[min((i for i in range(len(P)) if fl[i][2] < 0), key=lambda i: (fl[i][0] - x) ** 2 + (fl[i][1] - y) ** 2)]
for k in range(6): q = near(0, -0.2 - k * 0.11); ex.ball(0.0075, (q[0], q[2], -q[1] + 0.004), srgb(0xd8d4c8), (1, 1, 0.5), 8)
for s in (-1, 1): # stand-up collar
    ex.add([(s * 0.012, -0.135, 0.03), (s * 0.085, -0.075, 0.012), (s * 0.075, -0.045, -0.03), (0, -0.04, -0.045), (0, -0.075, -0.04), (s * 0.07, -0.13, 0.035)], [[0, 1, 5], [1, 2, 4], [2, 3, 4], [0, 4, 1]], (0.93, 0.93, 0.93), False)
part('shirt_solid', P, F, (st, fl), ex)
# trousers pegged by the waistband
tr = [(-0.21, -0.02), (0.21, -0.02), (0.235, -0.25), (0.225, -0.6), (0.2, -1.02), (0.055, -1.02), (0.03, -0.6), (0.0, -0.32), (-0.03, -0.6), (-0.055, -1.02), (-0.2, -1.02), (-0.225, -0.6), (-0.235, -0.25)]
P, F, fl = sew('trousers', tr, lambda x, y: 1.0 if y > -0.045 and min(abs(x - a) for a in (-0.17, 0.0, 0.17)) < 0.03 else 0.0, puff=0.5, seed=7)
part('trousers_solid', P, F, (lambda x, y, d: (0.8, 0.8, 0.8) if y > -0.06 or y < -0.985 or (d < 0 and 0.1 < abs(x) < 0.19 and abs(y + 0.09 + (abs(x) - 0.1) * 0.8) < 0.02) or (abs(x) < 0.012 and y > -0.2) else WHITE, fl), pegs((-0.17, 0, 0.17)))
# towel and bed sheet thrown over the pole; a flowered dress; a row of socks and small things on a clip ring
def draped(name, w, front, back, step, seed, thin):
    """One sheet folded over the bamboo: solved as two hanging halves joined at the top."""
    poly = [(-w / 2, 0), (w / 2, 0), (w / 2, -front), (-w / 2, -front)]
    A, FA, fa = sew(name + 'f', poly, lambda x, y: 1.0 if y > -0.02 else 0.0, step, False, 60, shrink=-0.06, seed=seed, stiff=2); poly2 = [(-w / 2, 0), (w / 2, 0), (w / 2, -back), (-w / 2, -back)]; Bk, FB, fb = sew(name + 'b', poly2, lambda x, y: 1.0 if y > -0.02 else 0.0, step, False, 60, shrink=-0.05, seed=seed + 5, stiff=2)
    fall = lambda Q, s: [(p[0], p[1] * 1.0 + s * (0.022 + 0.05 * min(1, -p[2] * 1.2) * 0.35), p[2]) for p in Q]
    # gather into pleats that deepen towards the hem
    ple = lambda Q, s: [(p[0] * (1 - 0.05 * min(1, -p[2])), p[1] + s * 0.028 * min(1, -p[2] * 1.4) * math.sin(p[0] * (17 / w) + s + 1.2 * math.sin(p[0] * 5 / w)), p[2]) for p in Q]
    PP = ple(fall(A, -1), -1) + ple(fall(Bk, 1), 1); FF = FA + [tuple(i + len(A) for i in reversed(t)) for t in FB]; FL = np.vstack([fa, fb]); arch = Part('a'); n = max(8, round(w / 0.04))
    arch.loft([[(-w / 2 + w * i / n, 0.024 * math.sin(a) - 0.002, 0.026 * math.cos(a)) for a in (math.pi * k / 6 for k in range(7))] for i in range(n + 1)], WHITE, closed=False, caps=False)
    part(name + '_solid', PP, FF, (lambda x, y, d: (0.86, 0.86, 0.86) if abs(abs(x) - w / 2) < 0.03 or y < -min(front, back) + 0.0 and False else WHITE, FL), arch, thin)
def slack(name, w, h, n, deep, seed, nu, nv):
    """Wet cloth held by `n` pegs: scalloped between them, pleats fanning out below, an uneven hem."""
    p = Part(name + '_solid'); r = np.random.RandomState(seed); a, b, c = r.uniform(0, 6.28, 3); G = []
    for j in range(nv + 1):
        v = j / nv; row = []
        for i in range(nu + 1):
            u = i / nu; t = u * (n - 1); q = t - math.floor(t); sag = math.sin(math.pi * q) ** 2; x = (u - 0.5) * w; g = v ** 0.65
            z = g * deep * (math.sin(2 * math.pi * t * 1.5 + a + 0.9 * math.sin(3 * u + b) + 0.5 * v) + 0.55 * math.sin(2 * math.pi * t * 2.6 + c - 1.1 * v)) + deep * 0.5 * sag * (1 - v) * math.sin(math.pi * v * 1.4 + 0.5)
            y = -v * h - sag * 0.075 * h ** 0.5 * (1 - 0.45 * v) - v * v * (0.05 * math.sin(4.3 * u + b) + 0.045 * (2 * u - 1) ** 2 * h)
            x = x * (1 - 0.13 * v ** 0.8 * (0.6 + 0.4 * math.sin(2 * v + a))) + 0.025 * v * math.sin(2 * math.pi * t * 1.5 + a + 1.3); row.append((x, y, z))
        G.append(row)
    f = lambda j, i: j * (nu + 1) + i; tone = []
    for j in range(nv):
        for i in range(nu): z = G[j][i][2] / (deep * 1.5); k = 0.8 + 0.2 * max(-1, min(1, z)); k *= 0.86 if j == 0 or j >= nv - 1 else 1; tone.append(k)
    n0 = len(p.v); p.v += [q for row in G for q in row]
    for j in range(nv):
        for i in range(nu): p.f.append([f(j, i), f(j + 1, i), f(j + 1, i + 1), f(j, i + 1)]); p.c.append((tone[j * nu + i],) * 3); p.s.append(True)
    p.join(pegs([(k / (n - 1) - 0.5) * w * 0.985 for k in range(n)])); o = p.object(sharp=85); made.append(o)
slack('towel', 0.4, 0.72, 2, 0.028, 11, 18, 16); slack('sheet', 1.3, 1.15, 5, 0.05, 23, 52, 20)
dr = mir([(0.0, -0.2), (0.05, -0.17), (0.075, -0.1), (0.115, -0.1), (0.15, -0.19), (0.185, -0.28), (0.16, -0.46), (0.235, -0.8), (0.3, -1.1), (0, -1.13)])
P, F, fl = sew('dress', dr, lambda x, y: 1.0 if y > -0.15 and 0.05 < abs(x) < 0.15 else 0.0, puff=0.9, seed=21)
part('dress_solid', P, F, (lambda x, y, d: (0.78, 0.78, 0.78) if abs(y + 0.465) < 0.02 or y < -1.09 else WHITE, fl), hanger(0.14))
s = Part('small_solid'); s.tube([(0, 0.03, 0), (0.015, 0.05, 0), (0, 0.07, 0), (-0.02, 0.055, 0)], 0.003, srgb(0x9aa0a6), 5, 10); s.tube([(0.24 * math.cos(a), -0.12, 0.15 * math.sin(a)) for a in (2 * math.pi * k / 24 for k in range(24))], 0.006, srgb(0x3a8ac0), 6, closed=True)
for a in range(4): t = a * math.pi / 2 + 0.4; s.tube([(0, 0.03, 0), (0.24 * math.cos(t), -0.12, 0.15 * math.sin(t))], 0.002, srgb(0xd0d4d8), 4)
for k in range(9): # socks and briefs on their clips
    t = 2 * math.pi * k / 9; x, z = 0.24 * math.cos(t), 0.15 * math.sin(t); s.box((0.014, 0.04, 0.02), (x, -0.135, z), srgb([0xe06080, 0x60a0d0, 0xf0d060][k % 3]), 0.003, 1); c = [srgb(q) for q in (0xe8e6e0, 0x30343c, 0x9a4048, 0x5a7a9a)][k % 4]; r = Matrix.Rotation(-t + 0.5, 4, 'Y')
    rg = []
    for y, dz, w, d in ((-0.15, 0, 0.036, 0.008), (-0.2, 0, 0.034, 0.012), (-0.27, 0.002, 0.031, 0.013), (-0.31, 0.012, 0.034, 0.016), (-0.335, 0.045, 0.03, 0.016), (-0.345, 0.085, 0.02, 0.01)): rg.append([Vector((x, 0, z)) + r @ Vector((d * math.cos(q), y + 0.4 * w * math.sin(q) * (1 if y < -0.3 else 0), dz + w * math.sin(q) * (1 if y > -0.3 else 0.5))) for q in (2 * math.pi * j / 10 for j in range(10))])
    s.loft(rg, c)
made.append(s.object(sharp=50, fix=True))

# ---- outdoor unit of an air conditioner: 0.82 x 0.56 x 0.3 m, wall behind at z 0, on angle brackets
CASE, SHADE, DARK, STEEL, FOAM = srgb(0xc9c7bc), srgb(0x9f9d92), srgb(0x15171a), srgb(0x6e6a64), srgb(0xb8b4a4)
a = Part('aircon_solid'); X, Y, Z0, Z1 = 0.41, 0.56, 0.1, 0.4; cx, cy, R = -0.1, 0.285, 0.215
a.box((2 * X, Y - 0.03, Z1 - Z0 - 0.012), (0, Y / 2 - 0.01, (Z0 + Z1) / 2 - 0.006), CASE, 0.022, 3); a.box((2 * X + 0.024, 0.032, Z1 - Z0 + 0.018), (0, Y - 0.014, (Z0 + Z1) / 2), CASE, 0.014, 3); a.box((2 * X + 0.006, 0.03, Z1 - Z0 + 0.004), (0, 0.018, (Z0 + Z1) / 2), SHADE, 0.008, 2)
a.lathe([(R + 0.03, Z1 - 0.012), (R + 0.024, Z1 + 0.006), (R + 0.008, Z1 + 0.01), (R, Z1 - 0.002), (R - 0.004, Z1 - 0.005)][::1], (cx, cy, 0), SHADE, 'z', 40)
a.add([(cx, cy, Z1 - 0.004)] + [(cx + (R - 0.002) * math.cos(t), cy + (R - 0.002) * math.sin(t), Z1 - 0.004) for t in (2 * math.pi * k / 40 for k in range(40))], [[0, 1 + k, 1 + (k + 1) % 40] for k in range(40)], (0.004, 0.0045, 0.005), False)
for b in range(3): # swept fan blades
    rows = []
    for i in range(6): r = 0.05 + 0.145 * i / 5; t0 = 2 * math.pi * b / 3 + 0.5 * i / 5; rows.append([(cx + r * math.cos(t0 + u * (1.0 - 0.25 * i / 5)), cy + r * math.sin(t0 + u * (1.0 - 0.25 * i / 5)), Z1 - 0.003 + 0.007 * u) for u in (0, 0.33, 0.66, 1.0)])
    a.loft(rows, srgb(0x3a3f44), closed=False, caps=False)
a.lathe([(0.052, Z1), (0.05, Z1 + 0.014), (0.03, Z1 + 0.02), (0.0, Z1 + 0.021)], (cx, cy, 0), srgb(0x2c3034), 'z', 20)
for k in range(1, 7): r = 0.06 + (R - 0.06) * k / 6.4; a.tube([(cx + r * math.cos(t), cy + r * math.sin(t), Z1 + 0.022 + 0.004 * (1 - k / 7)) for t in (2 * math.pi * j / 36 for j in range(36))], 0.0026, SHADE, 4, closed=True)
for k in range(16): t = 2 * math.pi * k / 16; a.tube([(cx + 0.055 * math.cos(t), cy + 0.055 * math.sin(t), Z1 + 0.026), (cx + (R + 0.004) * math.cos(t + 0.18), cy + (R + 0.004) * math.sin(t + 0.18), Z1 + 0.012)], 0.0026, SHADE, 4)
a.box((0.004, Y - 0.07, 0.004), (0.205, Y / 2 - 0.01, Z1 - 0.005), srgb(0x5a584f), 0, 1)
for k in range(9): a.box((0.13, 0.008, 0.012), (0.305, 0.1 + k * 0.026, Z1 - 0.004), SHADE, 0.003, 1, Matrix.Rotation(0.5, 4, 'X')); a.box((0.012, 0.01, 0.18), (-X - 0.001, 0.1 + k * 0.042, (Z0 + Z1) / 2), SHADE, 0.003, 1)
a.box((0.1, 0.045, 0.004), (0.305, 0.45, Z1 - 0.004), srgb(0x3a5a8a), 0.004, 1); a.box((0.05, 0.034, 0.003), (0.29, 0.385, Z1 - 0.005), srgb(0xd8c040), 0.002, 1)
a.box((0.075, 0.2, 0.16), (X + 0.028, 0.22, Z0 + 0.12), CASE, 0.02, 2) # valve cover, pipes and drain
a.tube([(X + 0.04, 0.16, Z0 + 0.08), (X + 0.12, 0.1, Z0 + 0.05), (X + 0.16, 0.2, 0.05), (X + 0.16, 0.62, 0.045), (X + 0.14, 0.78, 0.03), (X + 0.14, 0.8, -0.05)], 0.026, FOAM, 8, 26); a.tube([(X + 0.04, 0.12, Z0 + 0.1), (X + 0.14, 0.05, Z0 + 0.06), (X + 0.19, 0.18, 0.04), (X + 0.185, 0.6, 0.04), (X + 0.15, 0.8, 0.02)], 0.009, DARK, 6, 22)
for y in (0.3, 0.48, 0.66): a.box((0.08, 0.018, 0.06), (X + 0.165, y, 0.045), srgb(0xd8d6cc), 0.006, 1)
a.tube([(0.1, 0.0, Z0 + 0.1), (0.12, -0.14, Z0 + 0.05), (0.11, -0.3, 0.05), (0.13, -0.55, 0.03)], 0.008, srgb(0xa8a69c), 6, 14)
for x in (-0.27, 0.27): a.box((0.035, 0.035, Z1), (x, -0.02, Z1 / 2), STEEL, 0.004, 1); a.box((0.035, 0.36, 0.012), (x, -0.16, 0.006), STEEL, 0.003, 1); a.tube([(x, -0.31, 0.01), (x, -0.035, Z1 - 0.06)], 0.012, STEEL, 6); a.cyl(0.012, 0.03, (x, 0.006, Z1 - 0.08), DARK, 'y', 8)
made.append(a.object(sharp=35, fix=True))
f = Part('aircon_far'); f.box((0.84, 0.56, 0.3), (0, 0.28, 0.25), CASE, 0, 1); f.cyl(R, 0.01, (cx, cy, 0.405), srgb(0x24272a), 'z', 14); f.box((0.6, 0.03, 0.4), (0, -0.02, 0.2), STEEL, 0, 1); made.append(f.object(sharp=30))
made.append(lighter(made[-2], 'aircon_mid', 0.2)); made += [lighter(o, o.name + '_far', 0.22) for o in made[:7]]
export(OUT, made)
