"""Shikumen lane house, one bay 4.2 m wide and 16.4 m deep: stone gate and forecourt at +z, back rooms at -z. Placed in rows by src/lilong.ts.
Pieces come in four finishes, told apart by name: _brick, _tile, _solid, _pane. Run: Blender -b -P scripts/bund/build-lilong.py -- <output.glb>"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'vehicles'))
from kit import *
OUT = sys.argv[sys.argv.index('--') + 1]
GREY, RED, STONE, PALE, WOOD, PAINT, BLACK, TILE, IRON, BRASS, ZINC, GREEN = srgb(0x77706a), srgb(0x84402e), srgb(0x827868), srgb(0x988c78), srgb(0x4a2c1c), srgb(0x561c14), srgb(0x120f0e), srgb(0x34363a), srgb(0x1c1d1f), srgb(0x8a6a34), srgb(0x8a9094), srgb(0x2f5a44)
GLASS = (1, 1, 1); W = 2.1; made = {}
def P(name):
    if name not in made: made[name] = Part(name)
    return made[name]
def wall(n, x0, x1, y0, y1, z, face, holes=(), c=GREY):
    """Upright wall at depth z looking along `face` (+1 or -1), with rectangular openings (x0, x1, y0, y1) and their reveals."""
    xs = sorted({x0, x1, *[h[k] for h in holes for k in (0, 1)]}); ys = sorted({y0, y1, *[h[k] for h in holes for k in (2, 3)]}); p = P(n + '_brick')
    for a, b in zip(xs, xs[1:]):
        for d, e in zip(ys, ys[1:]):
            m, k = (a + b) / 2, (d + e) / 2
            if any(h[0] < m < h[1] and h[2] < k < h[3] for h in holes): continue
            q = [(a, d, z), (b, d, z), (b, e, z), (a, e, z)]; p.add(q, [[0, 1, 2, 3] if face > 0 else [3, 2, 1, 0]], c, False)
    for h in holes: # reveals
        g = z - 0.22 * face; a, b, d, e = h
        for q in ([(a, d, z), (a, e, z), (a, e, g), (a, d, g)], [(b, e, z), (b, d, z), (b, d, g), (b, e, g)], [(a, e, z), (b, e, z), (b, e, g), (a, e, g)], [(b, d, z), (a, d, z), (a, d, g), (b, d, g)]): p.add(q, [[0, 1, 2, 3] if face > 0 else [3, 2, 1, 0]], tuple(v * 0.6 for v in c), False)
def window(n, x0, x1, y0, y1, z, face, cols, rows, frame=WOOD, bars=False):
    s, g = P(n + '_solid'), P(n + '_pane'); d = z - 0.16 * face; w = x1 - x0
    q = [(x0, y0, d), (x1, y0, d), (x1, y1, d), (x0, y1, d)]
    for i in range(cols): # one pane per light, so each can be lit or curtained by itself
        a, b = x0 + w * i / cols, x0 + w * (i + 1) / cols; r = [(a, y0, d), (b, y0, d), (b, y1, d), (a, y1, d)]; g.add(r, [[0, 1, 2, 3] if face > 0 else [3, 2, 1, 0]], GLASS, False)
    e = d + 0.03 * face
    for i in range(cols + 1): s.box((0.055, y1 - y0, 0.07), (x0 + w * i / cols, (y0 + y1) / 2, e), frame, 0, 1)
    for j in range(rows + 1): s.box((w, 0.05 if j in (0, rows) else 0.03, 0.06), ((x0 + x1) / 2, y0 + (y1 - y0) * j / rows, e), frame, 0, 1)
    s.box((w + 0.24, 0.08, 0.2), ((x0 + x1) / 2, y0 - 0.04, z + 0.05 * face), STONE, 0.015, 1); s.box((w + 0.3, 0.16, 0.08), ((x0 + x1) / 2, y1 + 0.08, z + 0.015 * face), STONE, 0.015, 1)
    if bars:
        for i in range(int(w / 0.13)): s.cyl(0.008, y1 - y0, (x0 + 0.07 + i * 0.13, (y0 + y1) / 2, z + 0.03 * face), IRON, 'y', 5)

# ---- the house itself
C = 'core'
F, S = 5.8, 8.2 # house front, forecourt wall
wall(C, -W, W, 0, 7.05, F, 1, [(-1.7, 1.7, 4.35, 6.55), (-1.5, 1.5, 0.35, 3.1)]); window(C, -1.7, 1.7, 4.35, 6.55, F, 1, 6, 4, PAINT); window(C, -1.5, 1.5, 0.35, 3.1, F, 1, 6, 5, PAINT)
s = P('core_solid')
for x in (-1.93, 1.93): # louvred shutters folded back
    s.box((0.4, 2.2, 0.045), (x, 5.45, F + 0.05), PAINT, 0.008, 1)
    for k in range(13): s.box((0.32, 0.02, 0.03), (x, 4.5 + k * 0.16, F + 0.08), tuple(v * 1.5 for v in PAINT), 0, 1)
s.box((4.2, 0.26, 0.1), (0, 3.75, F + 0.05), STONE, 0.02, 1); s.box((4.2, 0.12, 0.16), (0, 6.98, F + 0.06), PALE, 0.02, 1)
for side in (-1, 1): # party walls across the forecourt
    P('core_brick').box((0.22, 4.5, S - F), (side * (W - 0.0), 2.25, (S + F) / 2), GREY, 0, 1); s.box((0.34, 0.1, S - F), (side * W, 4.55, (S + F) / 2), TILE, 0.02, 1)
s.add([(-W, 0.02, F), (W, 0.02, F), (W, 0.02, S), (-W, 0.02, S)], [[3, 2, 1, 0]], srgb(0x57534e), False)
s.lathe([(0.24, 0.02), (0.3, 0.3), (0.27, 0.42), (0.23, 0.42), (0.2, 0.36), (0.0, 0.36)], (1.4, 0, 7.5), srgb(0x4a2a1c), 'y', 16)
for k in range(9): s.ball(0.2, (1.4 + 0.2 * math.cos(k * 2.4), 0.62 + 0.06 * k, 7.5 + 0.2 * math.sin(k * 2.4)), GREEN, (1, 0.7, 1), 8)
# roof: two slopes of small grey tiles, a ridge, gutters, a dormer
RIDGE, EF, EB = (9.75, 1.0), (6.95, F + 0.55), (6.95, -4.45)
def slope(a, b, c=TILE, x0=-W, x1=W, n=1): P('core_tile').add([(x0, a[0], a[1]), (x1, a[0], a[1]), (x1, b[0], b[1]), (x0, b[0], b[1])], [[0, 1, 2, 3] if a[1] > b[1] else [3, 2, 1, 0]], c, False)
slope(EF, RIDGE); slope(EB, RIDGE)
for e, sg in ((EF, 1), (EB, -1)): s.add([(-W, e[0], e[1]), (W, e[0], e[1]), (W, e[0] - 0.1, e[1] - 0.02 * sg), (-W, e[0] - 0.1, e[1] - 0.02 * sg)], [[3, 2, 1, 0] if sg > 0 else [0, 1, 2, 3]], BLACK, False); s.tube([(-W, e[0] - 0.08, e[1] + 0.05 * sg), (W, e[0] - 0.08, e[1] + 0.05 * sg)], 0.06, ZINC, 8, caps=False)
s.box((4.2, 0.24, 0.22), (0, 9.84, 1.0), TILE, 0.05, 2); s.box((4.2, 0.06, 0.32), (0, 9.99, 1.0), srgb(0x44474c), 0.02, 1)
d0, d1 = 3.9, 2.2 # dormer ("tiger window")
for x in (-0.75, 0.75): P('core_brick').add([(x, 7.95, d0), (x, 8.95, d0), (x, 9.15, d1), (x, 8.95, d1 - 0.2), (x, 8.2, d0 - 0.5)], [[0, 1, 2, 3, 4] if x < 0 else [4, 3, 2, 1, 0]], GREY, False)
wall(C, -0.75, 0.75, 7.85, 9.0, d0, 1, [(-0.55, 0.55, 8.15, 8.88)]); window(C, -0.55, 0.55, 8.15, 8.88, d0, 1, 2, 2, WOOD)
P('core_brick').add([(-0.75, 9.0, d0), (0.75, 9.0, d0), (0, 9.45, d0)], [[0, 1, 2]], GREY, False)
for sg in (-1, 1): P('core_tile').add([(sg * 0.95, 8.9, d0 + 0.2), (0, 9.52, d0 + 0.2), (0, 9.52, d1 - 0.6), (sg * 0.95, 8.9, d1)], [[0, 1, 2, 3] if sg > 0 else [3, 2, 1, 0]], TILE, False)
P('core_brick').box((0.6, 1.5, 0.45), (1.45, 9.7, -0.4), GREY, 0, 1); s.box((0.72, 0.1, 0.57), (1.45, 10.48, -0.4), STONE, 0.02, 1); [s.cyl(0.09, 0.35, (1.45 + o, 10.7, -0.4), srgb(0x8a4a30), 'y', 10, 0.075) for o in (-0.15, 0.15)]
# rear wing: pavilion room below, drying terrace on top
R = -8.2; s.add([(-W, 6.5, -4.0), (W, 6.5, -4.0), (W, 6.5, R), (-W, 6.5, R)], [[0, 1, 2, 3]], srgb(0x5c5852), False)
wall(C, -W, W, 6.5, 6.95, -4.0, -1); wall(C, -W, W, 6.5, 7.35, R, -1); wall(C, -W, W, 6.5, 7.35, R + 0.2, 1); s.box((4.2, 0.09, 0.32), (0, 7.4, R + 0.1), STONE, 0.02, 1)
for x in (-1.9, 1.9):
    s.cyl(0.028, 1.9, (x, 7.45, -5.0), WOOD, 'y', 6); s.cyl(0.028, 1.9, (x, 7.45, -7.6), WOOD, 'y', 6); s.tube([(x, 8.35, -4.9), (x, 8.35, -7.8)], 0.025, WOOD, 6)
for z in (-5.4, -6.4, -7.4): s.tube([(-2.05, 8.4, z), (2.05, 8.4, z)], 0.018, srgb(0xa88a50), 6)
s.lathe([(0.3, 6.5), (0.3, 7.4), (0.05, 7.55), (0.0, 7.55)], (1.3, 0, -4.6), ZINC, 'y', 16)

# ---- forecourt wall with its stone gate, in two patterns
for kind in ('gate_a', 'gate_b'):
    wall(kind, -W, W, 0, 4.6, S, 1, [(-0.82, 0.82, 0, 2.95)]); q = P(kind + '_solid'); wall(kind, -W, W, 0, 4.6, S - 0.26, -1, [(-0.82, 0.82, 0, 2.95)])
    q.box((4.2, 0.14, 0.44), (0, 4.62, S - 0.13), STONE, 0.02, 1); q.box((4.2, 0.12, 0.34), (0, 4.74, S - 0.13), TILE, 0.03, 1)
    P(kind + '_brick').box((4.2, 0.13, 0.05), (0, 3.95, S + 0.015), RED, 0, 1); q.box((4.2, 0.35, 0.06), (0, 0.175, S + 0.02), STONE, 0.012, 1)
    for x in (-1, 1): # jambs and lintel of dressed granite
        q.box((0.26, 2.95, 0.34), (x * 0.94, 1.475, S - 0.04), PALE, 0.02, 1); q.box((0.34, 0.3, 0.42), (x * 0.94, 0.15, S), STONE, 0.02, 1)
        q.box((0.3, 3.35, 0.12), (x * 1.24, 1.67, S + 0.05), STONE, 0.015, 1); q.box((0.42, 0.16, 0.24), (x * 1.24, 3.38, S + 0.08), PALE, 0.02, 1); q.box((0.36, 0.1, 0.18), (x * 1.24, 3.24, S + 0.07), PALE, 0.02, 1)
    q.box((2.14, 0.28, 0.36), (0, 3.08, S - 0.03), PALE, 0.02, 1); q.box((1.7, 0.09, 0.5), (0, 0.045, S), STONE, 0.015, 1)
    if kind == 'gate_a': # triangular pediment with a carved wreath
        q.box((2.9, 0.12, 0.3), (0, 3.52, S + 0.1), PALE, 0.02, 1); q.add([(-1.3, 3.58, S + 0.05), (1.3, 3.58, S + 0.05), (0, 4.28, S + 0.05)], [[0, 1, 2]], STONE, False)
        for x in (-1, 1): q.box((1.56, 0.12, 0.28), (x * 0.7, 3.95, S + 0.09), PALE, 0.02, 1, Matrix.Rotation(-x * 0.49, 4, 'Z'))
        q.tube([(0.2 * math.cos(a), 3.83 + 0.15 * math.sin(a), S + 0.08) for a in (2 * math.pi * k / 18 for k in range(18))], 0.03, PALE, 6, closed=True)
        for x in (-1, 1): q.tube([(x * 0.24, 3.76, S + 0.07), (x * 0.45, 3.82, S + 0.09), (x * 0.68, 3.72, S + 0.07), (x * 0.92, 3.7, S + 0.06)], [0.045, 0.04, 0.03, 0.012], PALE, 6, 10)
    else: # half-round tympanum
        a_ = [math.pi * k / 16 for k in range(17)]; q.box((2.9, 0.12, 0.3), (0, 3.52, S + 0.1), PALE, 0.02, 1)
        q.add([(1.02 * math.cos(a), 3.58 + 0.72 * math.sin(a), S + 0.05) for a in a_], [list(range(17))], STONE, False)
        q.loft([[((1.05 + u) * math.cos(a), 3.58 + (0.74 + u) * math.sin(a), S + h) for u, h in ((0, 0.0), (0, 0.18), (0.14, 0.24), (0.2, 0.14), (0.2, 0.0))][::-1] for a in a_], PALE)
        for k in range(9): a = math.pi * (k + 0.5) / 9; q.tube([(0.16 * math.cos(a), 3.6 + 0.13 * math.sin(a), S + 0.07), (0.86 * math.cos(a), 3.6 + 0.6 * math.sin(a), S + 0.07)], [0.035, 0.02], PALE, 5)
        q.ball(0.15, (0, 3.62, S + 0.06), PALE, (1, 1, 0.5), 12)
    for x in (-1, 1): # black lacquered leaves, brass rings
        q.box((0.8, 2.86, 0.06), (x * 0.405, 1.5, S - 0.12), BLACK, 0.01, 1)
        for k in (-1, 0, 1): q.box((0.006, 2.8, 0.004), (x * 0.405 + k * 0.2, 1.5, S - 0.088), srgb(0x2c2624), 0, 1)
        q.cyl(0.07, 0.03, (x * 0.13, 1.42, S - 0.08), BRASS, 'z', 16); q.tube([(x * 0.13 + 0.075 * math.cos(a), 1.36 + 0.075 * math.sin(a), S - 0.05) for a in (2 * math.pi * k / 16 for k in range(16))], 0.012, BRASS, 6, closed=True)
    q.box((0.24, 0.32, 0.12), (1.62, 1.5, S + 0.07), GREEN if kind == 'gate_a' else srgb(0x2a5a88), 0.01, 1); q.box((0.16, 0.02, 0.01), (1.62, 1.6, S + 0.135), BLACK, 0, 1) # letter box
    q.box((0.2, 0.13, 0.02), (-1.55, 2.15, S + 0.02), srgb(0x1a4a9a), 0.004, 1)

# ---- the back: kitchen door, small windows, pipes; or a one-bay shop on the street
wall('back_a', -W, W, 0, 6.5, R, -1, [(-1.6, -0.5, 1.15, 2.3), (0.55, 1.45, 0, 2.2), (-1.45, -0.25, 4.1, 5.5), (0.5, 1.5, 4.1, 5.5)]); b = P('back_a_solid')
window('back_a', -1.6, -0.5, 1.15, 2.3, R, -1, 2, 2, WOOD, True); window('back_a', -1.45, -0.25, 4.1, 5.5, R, -1, 3, 3, WOOD); window('back_a', 0.5, 1.5, 4.1, 5.5, R, -1, 2, 3, WOOD)
b.cyl(0.02, 0.04, (0.66, 1.05, R + 0.1), BRASS, 'z', 8); b.box((1.1, 0.12, 0.3), (1.0, 0.06, R - 0.05), STONE, 0.02, 1)
for x in (-1.95, 1.92): b.tube([(x, 6.6, R - 0.07), (x, 0.25, R - 0.07), (x, 0.12, R - 0.2)], 0.045, ZINC, 8); [b.box((0.14, 0.03, 0.06), (x, y, R - 0.05), IRON, 0, 1) for y in (1.4, 3.4, 5.4)]
# plank door with rails, a wired glass light, hinges and a lock
for k in range(6): b.box((0.143, 1.62, 0.04), (0.63 + k * 0.148, 0.83, R + 0.15), tuple(v * (0.85 + 0.1 * (k % 3)) for v in PAINT), 0.008, 1)
for y, h in ((0.12, 0.18), (0.95, 0.13), (1.6, 0.1), (2.14, 0.1)): b.box((0.9, h, 0.03), (1.0, y, R + 0.12), PAINT, 0.008, 1)
for x in (0.6, 1.0, 1.4): b.box((0.07, 0.5, 0.035), (x, 1.87, R + 0.13), PAINT, 0.006, 1)
P('back_a_pane').add([(1.42, 1.64, R + 0.16), (0.58, 1.64, R + 0.16), (0.58, 2.1, R + 0.16), (1.42, 2.1, R + 0.16)], [[0, 1, 2, 3]], GLASS, False)
for y in (0.3, 1.5): b.box((0.24, 0.035, 0.012), (1.32, y, R + 0.1), IRON, 0.003, 1)
b.box((0.07, 0.11, 0.05), (0.66, 1.02, R + 0.1), BRASS, 0.008, 2)
# corrugated awning on a light iron frame
n = 44; prof = lambda z, y, t: [(0.32 + 1.36 * i / n, y + 0.018 * math.sin(i * math.pi / 2) + t, z) for i in range(n + 1)]
b.loft([prof(R - 0.02, 2.62, 0), prof(R - 0.35, 2.52, 0), prof(R - 0.68, 2.4, 0)], srgb(0x5f8a86), closed=False, caps=False)
for x in (0.36, 1.64): b.tube([(x, 2.58, R), (x, 2.36, R - 0.66)], 0.011, IRON, 6); b.tube([(x, 2.12, R), (x, 2.38, R - 0.6)], 0.009, IRON, 6)
b.tube([(0.32, 2.36, R - 0.66), (1.68, 2.36, R - 0.66)], 0.011, IRON, 6)
# terrazzo sink: a real basin on two brick piers, with a waste pipe
rr = lambda w, d, y, r=0.05: [(-1.05 + sx * (w / 2 - r) + r * math.cos(math.radians(a + q)), y, R - 0.28 + sz * (d / 2 - r) + r * math.sin(math.radians(a + q))) for sx, sz, a in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for q in (0, 30, 60, 90)]
T_ = srgb(0x8f8a7e); b.loft([rr(0.7, 0.4, 0.5), rr(0.78, 0.46, 0.56), rr(0.82, 0.5, 0.76), rr(0.82, 0.5, 0.79), rr(0.74, 0.42, 0.79, 0.04), rr(0.72, 0.4, 0.76, 0.04), rr(0.62, 0.3, 0.6, 0.04), rr(0.5, 0.2, 0.585, 0.04)][::-1], T_, caps=False); b.add(rr(0.5, 0.2, 0.585, 0.04), [list(range(16))[::-1]], srgb(0x4a4843), False); b.add(rr(0.7, 0.4, 0.5), [list(range(16))], srgb(0x4a4843), False)
for x in (-1.32, -0.78): P('back_a_brick').box((0.13, 0.5, 0.36), (x, 0.25, R - 0.22), GREY, 0, 1)
b.tube([(-1.05, 0.52, R - 0.28), (-1.05, 0.34, R - 0.28), (-1.0, 0.28, R - 0.2), (-0.95, 0.12, R - 0.1)], 0.022, ZINC, 8, 12); b.lathe([(0.12, 0.0), (0.15, 0.2), (0.155, 0.21), (0.14, 0.2), (0.11, 0.02), (0, 0.02)], (-0.4, 0, R - 0.3), srgb(0x3a7ab0), 'y', 20)
b.tube([(-1.05, 1.1, R - 0.03), (-1.05, 1.1, R - 0.2), (-1.05, 1.0, R - 0.24)], 0.014, BRASS, 6)
P('back_a_brick').box((4.2, 0.13, 0.05), (0, 3.02, R - 0.01), RED, 0, 1); P('back_a_brick').box((4.2, 0.13, 0.05), (0, 5.85, R - 0.01), RED, 0, 1)
wall('back_b', -W, W, 2.95, 6.5, R, -1, [(-1.5, 1.5, 4.2, 5.7)], RED); window('back_b', -1.5, 1.5, 4.2, 5.7, R, -1, 5, 3, WOOD); b = P('back_b_solid')
wall('back_b', -W, -1.85, 0, 2.95, R, -1, (), RED); wall('back_b', 1.85, W, 0, 2.95, R, -1, (), RED)
b.box((3.7, 0.45, 0.12), (0, 0.22, R + 0.06), WOOD, 0.01, 1); b.box((3.7, 0.07, 0.3), (0, 0.48, R - 0.02), WOOD, 0.01, 1)
for x in (-1.8, -0.6, 0.6, 1.8): b.box((0.08, 2.4, 0.1), (x, 1.7, R + 0.06), WOOD, 0.01, 1)
b.box((3.7, 0.08, 0.1), (0, 2.25, R + 0.06), WOOD, 0.01, 1)
for x in (-1.2, 0, 1.2): P('back_b_pane').add([(x + 0.56, 0.5, R + 0.1), (x - 0.56, 0.5, R + 0.1), (x - 0.56, 2.9, R + 0.1), (x + 0.56, 2.9, R + 0.1)], [[0, 1, 2, 3]], (1, 0.5, 0.2), False)
b.box((3.9, 0.12, 0.6), (0, 3.0, R - 0.25), srgb(0x3a4a40), 0.02, 1); b.box((3.5, 0.62, 0.1), (0, 3.42, R - 0.07), srgb(0x2a1a12), 0.02, 1)
for x in (-1.98,): b.tube([(x, 6.6, R - 0.07), (x, 0.2, R - 0.07)], 0.045, ZINC, 8)

# ---- gable at the end of a row, looking +x at x = 0
E = P('end_brick'); prof = [(S, 0), (S, 4.6), (F, 4.6), (F, 7.2), (1.0, 10.05), (-4.2, 7.2), (-4.2, 7.35), (R, 7.35), (R, 0)]
E.add([(0, y, z) for z, y in prof], [list(range(len(prof)))[::-1]], GREY, False); e = P('end_solid')
for a, c_ in zip(prof[1:], prof[2:-1]): e.tube([(0.02, a[1] + 0.05, a[0]), (0.02, c_[1] + 0.05, c_[0])], 0.1, STONE, 6)
for y in (3.75, 6.4): E.box((0.05, 0.13, 9.8), (0.01, y, 0.85), RED, 0, 1)
P('end_pane').add([(0.03, 7.6, 1.45), (0.03, 7.6, 0.55), (0.03, 8.6, 0.55), (0.03, 8.6, 1.45)], [[0, 1, 2, 3]], GLASS, False); e.tube([(0.05, 8.1 + 0.62 * math.sin(a), 1.0 + 0.55 * math.cos(a)) for a in (2 * math.pi * k / 24 for k in range(24))], 0.06, STONE, 6, closed=True)
e.box((0.05, 1.0, 0.05), (0.05, 8.1, 1.0), WOOD, 0, 1); e.box((0.05, 0.05, 0.9), (0.05, 8.1, 1.0), WOOD, 0, 1); e.box((0.04, 0.5, 7), (0.02, 0.25, 0), STONE, 0.01, 1)

# ---- gateway over the entrance: two piers, a round arch, a room above. 5.2 m between walls, passage along z
G = 'arch'; g = P('arch_solid'); H = 2.6
for z, f in ((1.6, 1), (-1.6, -1)):
    n = 20; arc = [(1.95 * math.cos(math.pi * k / n), 2.75 + 1.75 * math.sin(math.pi * k / n)) for k in range(n + 1)]
    for s_ in (0, 1): # brick on either side of the arch, then above
        part = arc[:n // 2 + 1] if s_ == 0 else arc[n // 2:]; sx = 1 if s_ == 0 else -1; P('arch_brick').add([(x, y, z) for x, y in part] + [(sx * H, y, z) for x, y in part], [([k, n // 2 + 1 + k, n // 2 + 2 + k, k + 1] if s_ == 0 else [k, n // 2 + 1 + k, n // 2 + 2 + k, k + 1])[::(1 if f > 0 else -1)] for k in range(n // 2)], RED, False)
        P('arch_brick').add([(sx * 1.95, 0, z), (sx * H, 0, z), (sx * H, 2.75, z), (sx * 1.95, 2.75, z)], [[0, 1, 2, 3][::sx * f]], RED, False)
    wall(G, -H, H, 4.5, 8.0, z, f, [(-1.7, -0.6, 5.9, 7.3), (0.6, 1.7, 5.9, 7.3)], RED); window(G, -1.7, -0.6, 5.9, 7.3, z, f, 2, 3, PAINT); window(G, 0.6, 1.7, 5.9, 7.3, z, f, 2, 3, PAINT)
    g.loft([[((1.95 + u) * math.cos(a), 2.75 + (1.75 + u) * math.sin(a), z + f * h) for u, h in ((0, -0.05), (0, 0.12), (0.3, 0.12), (0.34, 0.0))][::f] for a in (math.pi * k / 24 for k in range(25))], PALE)
    g.box((0.4, 0.62, 0.3), (0, 4.72, z + f * 0.1), PALE, 0.03, 1); g.box((5.2, 0.16, 0.3), (0, 5.55, z + f * 0.08), PALE, 0.02, 1); g.box((5.2, 0.22, 0.45), (0, 8.0, z + f * 0.12), PALE, 0.03, 1)
    for x in (-1, 1): g.box((0.5, 0.35, 0.3), (x * 2.2, 2.65, z + f * 0.05), PALE, 0.02, 1); g.box((0.62, 0.5, 0.2), (x * 2.28, 0.25, z + f * 0.05), STONE, 0.02, 1)
    g.loft([[(x, 8.1 + y, z + f * h) for x, y in ((-1.5, 0), (-1.4, 0.5), (-0.8, 0.62), (-0.45, 1.05), (0.45, 1.05), (0.8, 0.62), (1.4, 0.5), (1.5, 0))] for h in (-0.1, 0.14)][::f], PALE)
for x in (-1, 1): P('arch_brick').add([(x * 1.95, 0, 1.6), (x * 1.95, 0, -1.6), (x * 1.95, 2.75, -1.6), (x * 1.95, 2.75, 1.6)], [[0, 1, 2, 3][::-x]], RED, False)
v = [(1.95 * math.cos(math.pi * k / 20), 2.75 + 1.75 * math.sin(math.pi * k / 20)) for k in range(21)]; g.add([(x, y, 1.6) for x, y in v] + [(x, y, -1.6) for x, y in v], [[k, k + 1, 22 + k, 21 + k] for k in range(20)], srgb(0x8a8276), True)
g.add([(-H, 8.1, 1.6), (H, 8.1, 1.6), (H, 8.1, -1.6), (-H, 8.1, -1.6)], [[0, 1, 2, 3]], TILE, False)

# ---- things people keep in a lane
o = P('things_solid')
def stool(x, z): o.box((0.34, 0.04, 0.24), (x, 0.42, z), srgb(0x8a5a30), 0.01, 1); [o.box((0.035, 0.42, 0.035), (x + a * 0.13, 0.2, z + c * 0.08), srgb(0x7a4c28), 0, 1) for a in (-1, 1) for c in (-1, 1)]
o.box((0.7, 0.05, 0.7), (0, 0.6, 0), srgb(0x7a4a26), 0.01, 1); [o.box((0.045, 0.58, 0.045), (a * 0.29, 0.29, c * 0.29), srgb(0x6a3e1e), 0, 1) for a in (-1, 1) for c in (-1, 1)]; o.box((0.46, 0.02, 0.5), (0, 0.635, 0), srgb(0xd8b878), 0.004, 1)
for k in range(14): o.cyl(0.022, 0.014, (-0.18 + (k * 5 % 9) * 0.045, 0.652, -0.2 + (k * 7 % 10) * 0.045), srgb(0xb02a20) if k % 2 else srgb(0x20242a), 'y', 12)
for x, z in ((0, 0.62), (0, -0.62), (0.85, 0.1), (-0.95, 0.35)): stool(x, z)
o.cyl(0.05, 0.13, (0.27, 0.69, 0.26), srgb(0xd8dcd8), 'y', 12); o.lathe([(0.1, 0.0), (0.11, 0.28), (0.07, 0.34), (0.05, 0.4), (0.0, 0.42)], (0.75, 0, -0.5), srgb(0xb02a24), 'y', 14)
o = P('stove_solid'); o.lathe([(0.2, 0.05), (0.22, 0.42), (0.19, 0.46), (0.1, 0.46), (0.1, 0.36), (0, 0.36)], (0, 0, 0), srgb(0x4a4640), 'y', 18); o.lathe([(0.09, 0.47), (0.15, 0.5), (0.16, 0.6), (0.12, 0.68), (0.04, 0.7), (0, 0.72)], (0, 0, 0), ZINC, 'y', 18); o.tube([(0.14, 0.58, 0), (0.24, 0.66, 0), (0.26, 0.7, 0)], [0.025, 0.018, 0.014], ZINC, 8, 8)
for k in range(12): o.cyl(0.055, 0.09, (-0.5 + (k % 3) * 0.12, 0.05 + (k // 6) * 0.095, -0.05 + (k // 3 % 2) * 0.12), BLACK, 'y', 12)
o.lathe([(0.17, 0), (0.2, 0.26), (0.21, 0.27)], (0.62, 0, 0.1), srgb(0xa03028), 'y', 16)
o = P('lamp_solid'); o.tube([(0, 3.95, 0), (0, 4.25, 0.25), (0, 4.3, 0.6), (0, 4.12, 0.72)], 0.018, IRON, 6, 14); o.lathe([(0.2, 3.98), (0.17, 4.04), (0.05, 4.1), (0.035, 4.16), (0.0, 4.16)], (0, 0, 0.74), GREEN, 'y', 20); o.box((0.12, 0.3, 0.03), (0, 4.0, 0.01), IRON, 0.005, 1)
P('lampglow_solid').ball(0.075, (0, 3.96, 0.74), (1, 1, 1), seg=12)
o = P('pots_solid')
def leaf(x, y, z, r, j, k):
    """A folded blade on an arching stem; no two pots grow alike."""
    t = j * 2.39996 + k; up = ((j * 7) % 13) / 13; rise = r * (0.7 + 2.3 * up); out = r * (0.35 + 1.25 * (1 - up) + 0.2 * math.sin(j * 5.1)); l = r * (0.85 if k % 2 == 0 else 1.15); w = l * (0.26 if k % 2 == 0 else 0.13)
    c, s_ = math.cos(t), math.sin(t); base = (x + c * out * 0.5, y + rise * 0.8, z + s_ * out * 0.5); at = lambda f, side, h: (base[0] + c * f * l - s_ * side * w, base[1] + h * l, base[2] + s_ * f * l + c * side * w)
    v = [at(0, 0, 0), at(0.45, 1, 0.3), at(0.45, 0, 0.22), at(0.45, -1, 0.3), at(1, 0, 0.12 - 0.3 * (1 - up))]; g = [srgb(q) for q in (0x3c6a34, 0x2f5a30, 0x55803c, 0x274a2a)][(j + k) % 4]
    o.add(v, [[0, 1, 2], [0, 2, 3], [1, 4, 2], [2, 4, 3]], g, False); o.tube([(x, y - 0.02, z), base], 0.005, srgb(0x3a4a26), 4, caps=False)
for k, (x, z, r) in enumerate(((0, 0, 0.17), (0.4, 0.05, 0.13), (0.72, -0.02, 0.15), (-0.36, 0.04, 0.12))): o.lathe([(r * 0.7, 0), (r, r * 1.5), (r * 1.08, r * 1.6), (r * 0.9, r * 1.6), (0, r * 1.45)], (x, 0, z), srgb(0x9a5434) if k % 2 == 0 else srgb(0x4a6a78), 'y', 14); [leaf(x, r * 1.5, z, r, j, k) for j in range(26 + 6 * (k % 2))]
reset(); out = []
for n, p in made.items(): out.append(p.object(sharp=30, weld=1e-4, fix=True))
export(OUT, out + [lighter(x, x.name + '_far', 0.12) for x in out if x.name in ('core_solid', 'gate_a_solid', 'gate_b_solid', 'back_a_solid', 'back_b_solid')])
