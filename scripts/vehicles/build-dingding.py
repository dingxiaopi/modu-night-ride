"""The little sightseeing tram of Nanjing Road: 6.4 m, open sides, arched bays, clerestory roof, a brass bell over the nose.
Seats and wheel are shared with src/nanjing.ts. Run: Blender -b -P scripts/vehicles/build-dingding.py -- <output.glb>"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
OUT = sys.argv[sys.argv.index('--') + 1]
L, W = 3.2, 1.0
GREEN, CREAM, GOLD, WOOD, DARK, BRASS, RED = srgb(0x0d4a36), srgb(0xe9dcb8), srgb(0xc99a36), srgb(0x8a5428), srgb(0x101114), srgb(0xd9a441), srgb(0x8e1a1c)
body, metal, glow = Part('body'), Part('metal'), Part('glow')
def ring(y, k=1.0, e=0.0):
    """Plan with bowed ends."""
    out = []
    for i in range(13): t = (i / 12 - 0.5) * math.pi; out.append((W * k * math.sin(t) ** 1 if abs(t) < 1.57 else W * k * math.copysign(1, t), y, 2.75 + (0.45 + e) * math.cos(t)))
    return out[::-1] + [(x, y, -z) for x, y, z in out]
def skirt(y0, y1, c, k0=1.0, k1=1.0): body.loft([ring(y0, k0), ring(y1, k1)][::-1], c, caps=False)
skirt(0.3, 0.36, GOLD, 0.97, 1.0); skirt(0.36, 0.95, GREEN); skirt(0.95, 1.0, GOLD, 1.0, 1.015); skirt(1.0, 1.05, CREAM, 1.015, 0.99)
body.add(ring(0.42, 0.98), [list(range(26))], WOOD, False); body.add(ring(0.3, 0.97), [list(range(26))[::-1]], DARK, False)
for s in (-1, 1): # gilt panels along the flank; the kerb side is open at two doorways, closed here by brass gates
    for i in range(5):
        z = -2.2 + i * 1.1; P = [(-0.44, 0.45), (0.44, 0.45), (0.44, 0.86), (-0.44, 0.86)]
        for a, b in zip(P, P[1:] + P[:1]): body.tube([(s * 1.003, a[1], z + a[0]), (s * 1.003, b[1], z + b[0])], 0.008, GOLD, 5)
    zs = [-2.75, -1.65, -0.55, 0.55, 1.65, 2.75]
    for z in zs: metal.cyl(0.032, 1.5, (s * 0.96, 1.78, z), WOOD, 'y', 12); metal.cyl(0.045, 0.06, (s * 0.96, 1.08, z), BRASS, 'y', 12); metal.cyl(0.045, 0.06, (s * 0.96, 2.08, z), BRASS, 'y', 12)
    for a, b in zip(zs, zs[1:]): # arches
        m, r = (a + b) / 2, (b - a) / 2 - 0.03; n = 12; arc = [(m + r * math.cos(t), 2.12 + 0.3 * math.sin(t)) for t in (math.pi * k / n for k in range(n + 1))]
        for x in (0.93, 0.99): body.add([(s * x, y, z) for z, y in arc] + [(s * x, 2.55, z) for z, y in arc], [[k, k + 1, n + 2 + k, n + 1 + k] for k in range(n)], CREAM, False)
        metal.tube([(s * 0.96, y, z) for z, y in arc], 0.03, GOLD, 6)
    metal.tube([(s * 0.97, 1.3, z) for z in (-2.7, 0, 2.7)], 0.016, BRASS, 8)
for e in (-1, 1): # ends: three-light screen, big lamp, bell, bumper
    f = lambda x, y, o=0.0: (x, y, e * (2.75 + (0.45 + o) * math.sqrt(max(0, 1 - (x / W) ** 2)) + 0.0))
    for x in (-0.42, 0.42): metal.tube([f(x, 1.03), f(x, 2.5)], 0.026, WOOD, 8)
    metal.tube([f(x, 2.38, 0.01) for x in np.linspace(-0.96, 0.96, 17)], 0.03, GOLD, 6); metal.tube([f(x, 0.34, 0.06) for x in np.linspace(-0.96, 0.96, 17)], 0.05, DARK, 10)
    body.box((0.94, 0.25, 0.06), (0, 2.6, e * 3.365), GOLD, 0.03, 2); c = f(0, 0.74, 0.03)
    metal.lathe([(0.0, 0.0), (0.1, 0.0), (0.15, 0.05), (0.165, 0.12), (0.15, 0.12), (0.14, 0.08)], (0, 0.74, 3.2) if e > 0 else (0, 0.74, 3.2), BRASS, 'z', 28) if e > 0 else None
    if e > 0: glow.lathe([(0.14, 3.29), (0.1, 3.315), (0.0, 3.325)], (0, 0.74, 0), (0.75, 0.6, 0.36), 'z', 24)
    else:
        for x in (-0.6, 0.6): glow.ball(0.06, (x, 0.72, -3.13), (0.35, 0.01, 0.006), (1, 1, 0.5), 14)
    metal.box((0.06, 0.05, 0.05), (0, 2.78, e * 3.18), BRASS, 0.01, 1)
metal.lathe([(0.02, 2.62), (0.035, 2.6), (0.06, 2.52), (0.075, 2.44), (0.11, 2.4), (0.1, 2.4)][::-1], (0.62, 0, 3.12), BRASS, 'y', 20)
# roof: cream deck with a clerestory and coloured lights
R = [(1.06, 2.55, 0.12), (1.1, 2.6, 0.16), (1.02, 2.68, 0.1), (0.6, 2.76, -0.1)]
body.loft([ring(y, k, e) for k, y, e in R][::-1], CREAM, caps=False); body.add(ring(2.76, 0.6, -0.1), [list(range(26))], CREAM, False); body.add(ring(2.56, 1.05, 0.1), [list(range(26))[::-1]], srgb(0xd8c79c), False)
for s in (-1, 1):
    body.box((0.03, 0.2, 4.4), (s * 0.5, 2.86, 0), GREEN, 0.004, 1)
    for i in range(8): glow.box((0.012, 0.12, 0.42), (s * 0.518, 2.87, -1.93 + i * 0.55), [(0.9, 0.5, 0.12), (0.7, 0.12, 0.08), (0.12, 0.5, 0.25), (0.15, 0.3, 0.7)][i % 4], 0.003, 1)
body.loft([[(x, y, z) for x, y in ((-0.62, 2.96), (-0.4, 3.04), (0, 3.07), (0.4, 3.04), (0.62, 2.96), (0.62, 2.93), (-0.62, 2.93))] for z in (-2.35, 2.35)], CREAM)
for i in range(26): # bulbs round the eaves
    x, y, z = ring(2.6, 1.12, 0.17)[i]; glow.ball(0.026, (x, y, z), (1, 0.75, 0.4), seg=8)
for s in (-1, 1):
    for i in range(16): glow.ball(0.026, (s * 1.12, 2.6, -2.6 + i * 0.347), (1, 0.75, 0.4), seg=8)
for z in (-1.8, -0.6, 0.6, 1.8): glow.ball(0.075, (0, 2.42, z), (0.95, 0.72, 0.42), seg=14); metal.cyl(0.05, 0.05, (0, 2.51, z), BRASS, 'y', 12)
# benches facing forward, seats at 0.84; driver's stand
for z in (-2.35, -1.45, -0.55, 0.35):
    for k in range(5): body.box((1.62, 0.025, 0.07), (0, 0.84, z + 0.17 - k * 0.085), WOOD, 0.008, 1)
    for k in range(4): body.box((1.62, 0.075, 0.022), (0, 1.0 + k * 0.1, z - 0.25 - k * 0.022), WOOD, 0.008, 1)
    for x in (-0.74, 0, 0.74): metal.tube([(x, 0.42, z + 0.12), (x, 0.82, z + 0.18), (x, 0.82, z - 0.2), (x, 1.34, z - 0.33)], 0.018, DARK, 6, 14); metal.tube([(x, 0.42, z - 0.24), (x, 0.82, z - 0.2)], 0.016, DARK, 6)
body.box((0.5, 0.06, 0.42), (0, 0.84, 1.5), RED, 0.025, 3); body.box((0.5, 0.5, 0.06), (0, 1.14, 1.27), RED, 0.025, 3); metal.cyl(0.05, 0.4, (0, 0.62, 1.5), DARK, 'y', 12)
body.box((1.3, 0.62, 0.34), (0, 0.76, 2.62), GREEN, 0.06, 3); body.box((1.34, 0.04, 0.4), (0, 1.08, 2.62), WOOD, 0.015, 2)
C = Vector((0, 1.2, 2.18)); t = Matrix.Translation(C) @ Matrix.Rotation(-math.radians(40), 4, 'X'); P = lambda a, r, h=0: t @ Vector((math.cos(a) * r, h, math.sin(a) * r))
metal.tube([P(2 * math.pi * k / 36, 0.2) for k in range(36)], 0.015, DARK, 8, closed=True); [metal.tube([P(a, 0.0), P(a, 0.2)], 0.012, BRASS, 6) for a in (0.5, 2.6, 4.7)]; metal.tube([P(0, 0), (0, 1.0, 2.5)], 0.02, BRASS, 8)
for s in (-1, 1):
    for z in (-1.9, 1.9): metal.lathe([(0.0, 0.0), (0.1, 0.0), (0.12, 0.03), (0.2, 0.03), (0.24, 0.05), (0.27, 0.03), (0.27, -0.12)] if False else [(0.27, -0.14), (0.27, 0.03), (0.24, 0.05), (0.2, 0.03), (0.12, 0.03), (0.1, 0.05), (0.0, 0.05)], (s * 0.88, 0.27, z), DARK, 'x', 28)
reset(); o = [body.object(sharp=32), metal.object(sharp=38), glow.object(sharp=40)]
export(OUT, o + [lighter(o[1], 'metal_far', 0.18)])
