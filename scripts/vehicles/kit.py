"""Shared helpers for the vehicle models. Everything is built in the game's axes (x left, y up, z forward, metres) and turned for Blender on export."""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Vector, Matrix

def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t
def srgb(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

class Part:
    """A growing mesh with one colour per face corner. Colours are linear."""
    def __init__(self, name): self.name, self.v, self.f, self.c, self.s = name, [], [], [], []
    def add(self, verts, faces, color, smooth_=True):
        n = len(self.v); self.v += [tuple(p) for p in verts]
        color = srgb(color) if isinstance(color, int) else color
        for f in faces: self.f.append([i + n for i in f]); self.c.append(color); self.s.append(smooth_)
        return self
    def bm(self, make, color, m=None, smooth_=True, flip=False):
        """`make` fills a bmesh."""
        b = bmesh.new(); make(b)
        if m is not None: b.transform(m)
        if flip: bmesh.ops.reverse_faces(b, faces=b.faces)
        b.verts.index_update()
        self.add([v.co.copy() for v in b.verts], [[v.index for v in f.verts] for f in b.faces], color, smooth_); b.free()
        return self
    def box(self, size, at, color, r=0.01, seg=2, rot=None):
        def make(b):
            bmesh.ops.create_cube(b, size=1); bmesh.ops.scale(b, vec=size, verts=b.verts)
            q = min(r, min(size) * 0.49)
            if q > 1e-4: bmesh.ops.bevel(b, geom=b.edges[:], offset=q, segments=seg, profile=0.5, affect='EDGES')
        m = Matrix.Translation(at)
        if rot: m = m @ rot
        return self.bm(make, color, m)
    def cyl(self, r, h, at, color, axis='y', seg=24, r2=None, bevel=0.0, caps=True):
        def make(b):
            bmesh.ops.create_cone(b, cap_ends=caps, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
            if bevel: bmesh.ops.bevel(b, geom=[e for e in b.edges if len(e.link_faces) == 2 and any(len(f.verts) > 4 for f in e.link_faces)], offset=bevel, segments=2, profile=0.5, affect='EDGES')
        m = {'z': Matrix.Identity(4), 'y': Matrix.Rotation(-math.pi / 2, 4, 'X'), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y')}[axis]
        return self.bm(make, color, Matrix.Translation(at) @ m)
    def ball(self, r, at, color, scale=(1, 1, 1), seg=20):
        return self.bm(lambda b: bmesh.ops.create_uvsphere(b, u_segments=seg, v_segments=max(6, seg * 2 // 3), radius=r), color, Matrix.Translation(at) @ Matrix.Diagonal((*scale, 1)))
    def tube(self, pts, r, color, seg=8, n=None, closed=False, caps=True):
        """Swept circle along a smooth curve through `pts`; `r` may be a list."""
        P = [Vector(p) for p in pts]
        if n: P = curve(P, n, closed)
        m = len(P); R = [r] * m if not isinstance(r, (list, tuple)) else [mix(r[min(len(r) - 1, int(k * (len(r) - 1) / (m - 1)))], r[min(len(r) - 1, int(k * (len(r) - 1) / (m - 1)) + 1)], (k * (len(r) - 1) / (m - 1)) % 1) for k in range(m)]
        T = [((P[(i + 1) % m] if closed or i < m - 1 else P[i]) - (P[i - 1] if closed or i else P[i])).normalized() for i in range(m)]
        up = Vector((0, 1, 0)) if abs(T[0].y) < 0.9 else Vector((1, 0, 0))
        N = (up - T[0] * up.dot(T[0])).normalized(); vs = []; fs = []
        for i in range(m):
            if i: N = (N - T[i] * N.dot(T[i])).normalized()
            B = T[i].cross(N)
            vs += [P[i] + (N * math.cos(a) + B * math.sin(a)) * R[i] for a in (2 * math.pi * k / seg for k in range(seg))]
        for i in range(m if closed else m - 1):
            j = (i + 1) % m
            for k in range(seg): fs.append([i * seg + k, i * seg + (k + 1) % seg, j * seg + (k + 1) % seg, j * seg + k])
        if caps and not closed: fs += [list(range(seg))[::-1], [(m - 1) * seg + k for k in range(seg)]]
        return self.add(vs, fs, color)
    def lathe(self, prof, at, color, axis='x', seg=48, colors=None):
        """Turned shape: `prof` is [(radius, along)]; faces look outwards when it runs along the axis."""
        vs = []; n = len(prof)
        for r, h in prof:
            for k in range(seg):
                a = 2 * math.pi * k / seg; p = {'x': (h, r * math.cos(a), r * math.sin(a)), 'y': (r * math.sin(a), h, r * math.cos(a)), 'z': (r * math.cos(a), r * math.sin(a), h)}[axis]
                vs.append((p[0] + at[0], p[1] + at[1], p[2] + at[2]))
        base = len(self.v); self.v += vs
        for i in range(n - 1):
            c = colors[i] if colors else color; c = srgb(c) if isinstance(c, int) else c
            for k in range(seg): self.f.append([base + i * seg + k, base + i * seg + (k + 1) % seg, base + (i + 1) * seg + (k + 1) % seg, base + (i + 1) * seg + k]); self.c.append(c); self.s.append(True)
        return self
    def loft(self, rings, color, closed=True, caps=True):
        """Skin over rings of equal length."""
        n = len(rings[0]); vs = [p for r in rings for p in r]; fs = []
        for i in range(len(rings) - 1):
            for k in range(n if closed else n - 1): fs.append([i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k])
        if caps: fs += [list(range(n))[::-1], [(len(rings) - 1) * n + k for k in range(n)]]
        return self.add(vs, fs, color)
    def mirror(self):
        """Adds the mirror image across x = 0."""
        n = len(self.v); m = len(self.f); self.v += [(-x, y, z) for x, y, z in self.v[:n]]
        for i in range(m): self.f.append([k + n for k in reversed(self.f[i])]); self.c.append(self.c[i]); self.s.append(self.s[i])
        return self
    def join(self, o, at=(0, 0, 0)):
        n = len(self.v); self.v += [(x + at[0], y + at[1], z + at[2]) for x, y, z in o.v]
        self.f += [[k + n for k in f] for f in o.f]; self.c += o.c; self.s += o.s
        return self
    def object(self, name=None, sharp=35, weld=1e-5, fix=False):
        me = bpy.data.meshes.new(name or self.name); me.from_pydata([(x, -z, y) for x, y, z in self.v], [], self.f)
        col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        k = 0; data = np.empty(len(me.loops) * 4, np.float32)
        for f, c in zip(self.f, self.c):
            for _ in f: data[k:k + 4] = (*c, 1); k += 4
        col.data.foreach_set('color', data)
        me.polygons.foreach_set('use_smooth', self.s)
        b = bmesh.new(); b.from_mesh(me)
        bmesh.ops.remove_doubles(b, verts=b.verts, dist=weld)
        bmesh.ops.dissolve_degenerate(b, dist=1e-6, edges=b.edges)
        if fix: # closed pieces are turned to face outwards; open sheets stay as they were made
            todo = set(b.faces)
            while todo:
                isle, front = set(), [todo.pop()]
                while front:
                    f = front.pop(); isle.add(f)
                    for e in f.edges:
                        for g in e.link_faces:
                            if g in todo: todo.discard(g); front.append(g)
                if all(len(e.link_faces) == 2 for f in isle for e in f.edges): bmesh.ops.recalc_face_normals(b, faces=list(isle))
        for e in b.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp): e.smooth = False
        b.to_mesh(me); b.free()
        o = bpy.data.objects.new(name or self.name, me); bpy.context.scene.collection.objects.link(o)
        return o

def curve(P, n, closed=False):
    """Centripetal-ish Catmull-Rom through P, n points."""
    P = [Vector(p) for p in P]; m = len(P); out = []; spans = m if closed else m - 1
    for i in range(n):
        t = i / (n if closed else n - 1) * spans; k = min(int(t), spans - 1); t -= k
        g = lambda q: P[q % m] if closed else (P[q] if 0 <= q < m else (P[0] * 2 - P[1] if q < 0 else P[-1] * 2 - P[-2]))
        a, b, c, d = g(k - 1), g(k), g(k + 1), g(k + 2)
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def material(o, name='m'):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; n = m.node_tree
    if not n.nodes.get('vc'):
        a = n.nodes.new('ShaderNodeVertexColor'); a.name = 'vc'; a.layer_name = 'Color'
        n.links.new(a.outputs['Color'], n.nodes['Principled BSDF'].inputs['Base Color'])
    o.data.materials.clear(); o.data.materials.append(m)
def lighter(o, name, ratio):
    """A decimated copy for the distance."""
    c = o.copy(); c.data = o.data.copy(); c.name = name; bpy.context.scene.collection.objects.link(c)
    m = c.modifiers.new('d', 'DECIMATE'); m.ratio = ratio
    bpy.context.view_layer.objects.active = c; bpy.ops.object.select_all(action='DESELECT'); c.select_set(True); bpy.ops.object.modifier_apply(modifier='d')
    return c
def count(o): o.data.calc_loop_triangles(); return len(o.data.loop_triangles)
def export(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True); material(o); print(f'{o.name:16s} {count(o):7d} triangles')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials='EXPORT',
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_animations=False)
