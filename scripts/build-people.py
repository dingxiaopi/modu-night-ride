"""Builds the whole cast from Microsoft Rocketbox avatars (MIT) as web-sized GLB files.

Run:  Blender -b -P scripts/build-people.py -- <download dir> <output dir> [names, comma separated; "anims" for the clips]

The download dir holds one folder per avatar (<Name>/<Name>.fbx and its *.tga) plus anim/*.fbx, named as in the Rocketbox repository.
All avatars of one sex share a skeleton, so a head can move to another body: the neck opening of the head is
fitted to the opening left in the clothes. Garments are re-dyed in the texture by body region, skin excluded, and hands
are matched to the new face. Bags and glasses become part of the body mesh and cost no extra draw call."""
import bpy, bmesh, sys, os, glob, json, math, struct, tempfile
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

src, out, *rest = sys.argv[sys.argv.index('--') + 1:]
only = set(rest[0].split(',')) if rest else None
os.makedirs(out, exist_ok=True)
tmp = tempfile.mkdtemp()
COLOR, DETAIL = 1024, 512  # texture sizes: colour, and normal/hair maps

# ---- cast list
# dye: (region, colour, options). Regions: top, legs, shoes; options: clip limits contrast (hides prints), hue picks a colour range.
TAN = (1.10, 1.17, 1.38)  # brings the player's tanned face closer to the others
CAST = {
    'rider': dict(body='Male_Adult_10', rider=True),
    'officer': dict(body='Police_Male_05', police=True),
    # men
    'm01': dict(body='Male_Adult_09', skin='limbs', dye=[('top', (0.20, 0.22, 0.25), dict(clip=(0.93, 1.05)))]),
    'm02': dict(body='Business_Male_02'),
    'm03': dict(body='Business_Male_06', head='Business_Male_02', face=dict(jaw=0.05, width=0.02), glasses='black', bag=('sling', (0.05, 0.05, 0.06))),
    'm04': dict(body='Male_Adult_20', head='Male_Adult_10', tone=TAN, dye=[('top', (0.52, 0.54, 0.56), {})], bag=('backpack', (0.07, 0.08, 0.10)), face=dict(width=-0.03)),
    'm05': dict(body='Male_Adult_07', head='Male_Adult_09', dye=[('top', (0.62, 0.63, 0.64), dict(warm=(0.05, 0.1)))], face=dict(jaw=-0.05)),
    'm06': dict(body='Male_Adult_02', head='Male_Adult_10', tone=TAN, dye=[('top', (0.25, 0.30, 0.37), {})], skin='hands', glasses='metal', face=dict(jaw=0.05, long=0.03)),
    'm07': dict(body='Male_Adult_08', waist=0.86, head='Business_Male_02', dye=[('top', (0.62, 0.68, 0.62), {})], face=dict(jaw=-0.06, long=0.03), hair=(0.17, 0.12, 0.09)),
    'm08': dict(body='Male_Adult_14', waist=1.03, head='Business_Male_02', dye=[('top', (0.33, 0.35, 0.42), {})], skin='hands', hair=(0.46, 0.46, 0.47), face=dict(width=0.04, jaw=0.08), glasses='metal'),
    'm09': dict(body='Male_Adult_01', head='Male_Adult_10', tone=TAN, skin='limbs', bag=('backpack', (0.30, 0.33, 0.24)), face=dict(width=0.03, long=-0.03), hair=(0.15, 0.10, 0.07)),
    # women
    'f01': dict(body='Female_Adult_05', head='Female_Adult_03', dye=[('top', (0.74, 0.66, 0.55), dict(warm=(0.02, 0.07)))]),
    'f02': dict(body='Business_Female_03', dye=[('top', (0.30, 0.31, 0.35), {}), ('legs', (0.20, 0.21, 0.24), {})], skin='shins', cuff=0.028, bag=('sling', (0.33, 0.17, 0.10))),
    'f03': dict(body='Female_Adult_08', head='Sports_Female_02', dye=[('top', (0.86, 0.85, 0.82), dict(clip=(0.96, 1.04)))], skin='limbs', bag=('sling', (0.62, 0.52, 0.40))),
    'f04': dict(body='Female_Adult_14', head='Sports_Female_02', waist=0.78, dye=[('top', (0.80, 0.76, 0.69), dict(warm=(0.0, 0.03)))], skin='hands', face=dict(jaw=-0.05, long=0.02)),
    'f05': dict(body='Female_Adult_15', waist=0.9, head='Female_Adult_03', skin='hands', dye=[('top', (0.70, 0.75, 0.80), dict(clip=(0.78, 1.1)))], glasses='metal', face=dict(jaw=-0.04, long=0.02)),
    'f06': dict(body='Female_Adult_12', head='Sports_Female_02', skin='limbs', bag=('backpack', (0.55, 0.30, 0.32)), face=dict(width=0.03), hair=(0.22, 0.14, 0.09)),
    'f07': dict(body='Female_Adult_02', head='Female_Adult_03', skin='limbs', dye=[('top', (0.55, 0.30, 0.31), dict(warm=(-0.02, 0.01)))], face=dict(width=-0.03, long=0.02), glasses='black'),
    'f08': dict(body='Female_Adult_08', head='Female_Adult_03', skin='limbs', dye=[('top', (0.12, 0.13, 0.15), dict(clip=(0.95, 1.05))), ('legs', (0.52, 0.54, 0.58), {})], face=dict(jaw=0.05), hair=(0.16, 0.10, 0.07)),
}
# clip name: (file, start frame, length in frames or None for the whole cycle)
CLIPS = {}
for s in 'mf':
    CLIPS.update({
        s + '_idle': (s + '_idle_breathe_01', 0, None), s + '_walk': (s + '_walk_neutral_01', 0, None), s + '_run': (s + '_run_neutral_01', 0, None),
        s + '_walk2': (s + '_walk_neutral_02', 0, None), s + '_stroll': (s + '_walk_stroll_01', 0, None), s + '_look': (s + '_idle_look_around_01', 0, 300),
        s + '_text': (s + '_cell_phone_textmessage', 150, 240), s + '_call': (s + '_cell_phone_talk_01', 150, 270),
        s + '_talk': (s + '_gestic_talk_neutral_01', 60, 300), s + '_listen': (s + '_gestic_listen_neutral_01', 60, 240),
    })
CLIPS['m_sit'] = ('m_sit_chair_breathe_01', 0, 120)


# ---- textures: numpy arrays, rows bottom-up like UV space
def read(path, size):
    img = bpy.data.images.load(os.path.abspath(path))
    img.colorspace_settings.name = 'Non-Color'  # keep stored values; must precede scaling, which drops the buffer
    img.alpha_mode = 'CHANNEL_PACKED'
    img.scale(size, size)
    a = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)
    bpy.data.images.remove(img)
    return a


def write(name, a, data=False):
    h, w = a.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    img.alpha_mode = 'CHANNEL_PACKED'
    img.pixels[:] = np.clip(a, 0, 1).astype(np.float32).ravel()
    img.filepath_raw = os.path.join(tmp, name + '.png')
    img.file_format = 'PNG'
    img.save()
    return img


def find(d, part, kind):
    return next((p for p in sorted(glob.glob(d + '/*.tga')) if f'{part}_{kind}' in os.path.basename(p).lower()), None)


lum = lambda a: a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11


# ---- meshes
def part_of(name):
    low = name.lower()
    return 'gear' if 'equip' in low or 'pistol' in low else 'head' if 'head' in low else 'opacity' if 'opac' in low or 'hair' in low else 'body'


def load_avatar(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=f'{src}/{name}/{name}.fbx')
    new = [o for o in bpy.data.objects if o not in before]
    mesh, arm = next(o for o in new if o.type == 'MESH'), next(o for o in new if o.type == 'ARMATURE')
    for i, m in enumerate(mesh.data.materials):
        part = part_of(m.name)
        m.name = name + ':' + part
    return mesh, arm


parts = lambda o: [m.name.split(':')[1].split('.')[0] for m in o.data.materials]


def world(o):
    v = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get('co', v)
    M = np.array(o.matrix_world)
    return v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]


def set_world(o, v):
    M = np.linalg.inv(np.array(o.matrix_world))
    o.data.vertices.foreach_set('co', (v @ M[:3, :3].T + M[:3, 3]).ravel())
    o.data.update()


def neck_loop(o):
    """Vertices shared by the head and body materials: the opening of the collar."""
    p, head, body = parts(o), set(), set()
    for f in o.data.polygons:
        (head if p[f.material_index] == 'head' else body if p[f.material_index] == 'body' else set()).update(f.vertices)
    return sorted(head & body)


def drop(o, unwanted):
    p, bm = parts(o), bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if p[f.material_index] in unwanted], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data)
    bm.free()


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def dominant(o):
    names, r = [g.name.replace('Bip01 ', '') for g in o.vertex_groups], []
    for v in o.data.vertices:
        r.append(names[max(v.groups, key=lambda g: g.weight).group] if v.groups else '')
    return np.array(r)


def raster(o, part, size, values):
    """Per-texel interpolation of per-vertex `values` for one material, plus a coverage mask."""
    me, p = o.data, parts(o)
    img, cover = np.zeros((size, size, values.shape[1]), np.float32), np.zeros((size, size), bool)
    uv = me.uv_layers[0].data
    me.calc_loop_triangles()
    for t in me.loop_triangles:
        if p[t.material_index] != part:
            continue
        q = np.array([uv[i].uv[:] for i in t.loops]) % 1.0001 * size - 0.5
        x0, y0 = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0)
        x1, y1 = np.minimum(np.ceil(q.max(0)).astype(int) + 2, size)
        (ax, ay), (bx, by), (cx, cy) = q
        det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(det) < 1e-9 or x1 <= x0 or y1 <= y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        a = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / det
        b = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / det
        c, e = 1 - a - b, 1.5 / math.sqrt(max(abs(det), 1))  # slight overdraw covers the island borders
        m = (a > -e) & (b > -e) & (c > -e)
        w = np.stack([a, b, c], -1)[m]
        img[Y[m], X[m]] = w @ values[list(t.vertices)]
        cover[Y[m], X[m]] = True
    return img, cover


# ---- head swap
def fit_head(body, head, tex):
    """Bends the neck of `head` so that its opening lands on the opening of `body`, then tucks a skin skirt inside."""
    lb, ld = neck_loop(body), neck_loop(head)
    vb, wb = world(body), [{body.vertex_groups[g.group].name: g.weight for g in body.data.vertices[i].groups} for i in lb]
    pb = vb[lb]
    drop(body, {'head', 'opacity', 'gear'} - {'gear'})
    mark = head.data.attributes.new('neck', 'INT', 'POINT')
    for i in ld:
        mark.data[i].value = 1
    drop(head, {'body', 'gear'})
    vd = world(head)
    ld = [i for i, a in enumerate(head.data.attributes['neck'].data) if a.value]
    cb, cd = (pb.min(0) + pb.max(0)) / 2, (vd[ld].min(0) + vd[ld].max(0)) / 2
    ang = lambda p, c: np.arctan2(p[:, 0] - c[0], -(p[:, 1] - c[1]))
    ab, ad = ang(pb, cb), ang(vd[ld], cd)
    order = np.argsort(ab)
    # position and weights on the garment opening at the angle of each head vertex
    A = np.concatenate([ab[order] - 2 * np.pi, ab[order], ab[order] + 2 * np.pi])
    I = np.concatenate([order] * 3)
    k = np.searchsorted(A, ad)
    i0, i1, f = I[k - 1], I[k], (ad - A[k - 1]) / np.maximum(A[k] - A[k - 1], 1e-9)
    goal = pb[i0] * (1 - f[:, None]) + pb[i1] * f[:, None]
    # displacement field: constant along the neck angle, fading out towards the jaw
    od = np.argsort(ad)
    AD, D = np.concatenate([ad[od] - 2 * np.pi, ad[od], ad[od] + 2 * np.pi]), np.concatenate([(goal - vd[ld])[od]] * 3)
    ZL = np.concatenate([vd[ld][od, 2]] * 3)
    # only the skin of the neck may bend: the connected piece that holds the opening
    near = [[] for _ in vd]
    for e in head.data.edges:
        a, b = e.vertices
        near[a].append(b); near[b].append(a)
    piece, todo = set(ld), list(ld)
    while todo:
        for j in near[todo.pop()]:
            if j not in piece:
                piece.add(j); todo.append(j)
    n = np.array(sorted(piece))
    th = ang(vd[n], cd)
    disp = np.stack([np.interp(th, AD, D[:, j]) for j in range(3)], 1)
    z0, chin = np.interp(th, AD, ZL), head_z(head) + (0.012 if vd[:, 2].max() < 1.76 else 0.004)
    top = chin + 0.05 * smooth(vd[n, 1], cd[1] - 0.05, cd[1] + 0.06)  # the nape reaches higher than the throat
    w = 1 - smooth(vd[n, 2], z0, np.maximum(top, z0 + 0.03))
    uv, size = {}, tex.shape[0]  # hair that is modelled in one piece with the neck keeps its place
    for l, d in zip(head.data.loops, head.data.uv_layers[0].data):
        uv[l.vertex_index] = d.uv
    w *= [smooth(lum(tex[int(uv[i].y % 1 * (size - 1)), int(uv[i].x % 1 * (size - 1))]), 0.14, 0.26) for i in n]
    vd[n] += disp * w[:, None]
    vd[ld] = goal
    set_world(head, vd)
    for j, i in enumerate(ld):  # same weights on both sides, or the seam opens in motion
        for g in head.vertex_groups:
            g.remove([i])
        for ws, s in ((wb[i0[j]], 1 - f[j]), (wb[i1[j]], f[j])):
            for g, x in ws.items():
                (head.vertex_groups.get(g) or head.vertex_groups.new(name=g)).add([i], x * s, 'ADD')
    bm = bmesh.new()
    bm.from_mesh(head.data)
    lay = bm.verts.layers.int['neck']
    edges = [e for e in bm.edges if e.is_boundary and e.verts[0][lay] and e.verts[1][lay]]
    ext = bmesh.ops.extrude_edge_only(bm, edges=edges)['geom']
    M, Mi = head.matrix_world, head.matrix_world.inverted()
    for v in ext:
        if isinstance(v, bmesh.types.BMVert):
            p = M @ v.co
            p.x += (cb[0] - p.x) * 0.1; p.y += (cb[1] - p.y) * 0.1; p.z -= 0.014
            v.co = Mi @ p
    bm.to_mesh(head.data)
    bm.free()


def head_z(o):
    arm = o.find_armature()
    return (arm.matrix_world @ arm.data.bones['Bip01 Head'].head_local).z


def shape_face(o, width=0, jaw=0, long=0):
    """Small changes of proportion, so that people who share a face do not read as twins."""
    p, use = parts(o), set()
    for f in o.data.polygons:
        if p[f.material_index] in ('head', 'opacity'):
            use.update(f.vertices)
    i, v = np.array(sorted(use)), world(o)
    z = head_z(o)
    up = v[i, 2] - z  # 0 at the neck joint, about 0.1 at the eyes
    front = smooth(-v[i, 1], -0.02 if z > 1.55 else -0.1, 0.06 if z > 1.55 else -0.02)
    v[i, 0] *= 1 + width * smooth(up, 0.0, 0.07) + jaw * smooth(up, -0.01, 0.025) * (1 - smooth(up, 0.05, 0.1)) * front
    v[i, 2] += long * 1.2 * np.minimum(up - 0.1, 0) * smooth(up, -0.01, 0.03) * front + long * 0.6 * np.maximum(up - 0.1, 0)
    set_world(o, v)


# ---- accessories, coloured from a patch hidden in an unused corner of the body texture
def free_patch(cover, n):
    k = np.pad(np.cumsum(np.cumsum(cover, 0), 1), ((1, 0), (1, 0)))
    s = k[n:, n:] - k[:-n, n:] - k[n:, :-n] + k[:-n, :-n]
    y, x = np.unravel_index(np.argmin(s[2:-2, 2:-2]), s[2:-2, 2:-2].shape)
    return x + 2, y + 2, s[2:-2, 2:-2].min()


def rounded(w, h, d, bulge=0.25, seg=10):
    """Soft box, w × d × h, centred at the origin."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg * 2, v_segments=seg, radius=1)
    for v in bm.verts:
        c = v.co.normalized()
        s = lambda t, e: math.copysign(abs(t) ** e, t)
        v.co = Vector((s(c.x, bulge + 0.15) * w / 2, s(c.y, bulge + 0.3) * d / 2, s(c.z, bulge) * h / 2))
    return bm


def ribbon(bm, pts, normals, half, thick):
    rows = []
    for i, (p, n) in enumerate(zip(pts, normals)):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        s = t.cross(n).normalized() * half
        rows.append([bm.verts.new(q) for q in (p - s, p - s * 0.9 + n * thick, p + s * 0.9 + n * thick, p + s)])
    for a, b in zip(rows, rows[1:]):
        for j in range(3):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))


def tube(bm, pts, r, sides=5, closed=False):
    n, rows = len(pts), []
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % n if closed else min(i + 1, n - 1)] - pts[(i - 1) % n if closed else max(i - 1, 0)]).normalized()
        a = t.cross(Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((0, 1, 0))).normalized()
        b = t.cross(a)
        rows.append([bm.verts.new(p + (a * math.cos(k * 2 * math.pi / sides) + b * math.sin(k * 2 * math.pi / sides)) * r) for k in range(sides)])
    for i in range(n if closed else n - 1):
        for k in range(sides):
            bm.faces.new((rows[i][k], rows[(i + 1) % n][k], rows[(i + 1) % n][(k + 1) % sides], rows[i][(k + 1) % sides]))


def attach(body, bm, uv, weight):
    """Adds `bm` (world space) as its own object using the body material; weight is a bone name, or None to follow the clothes."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('extra')
    lay = bm.loops.layers.uv.new(body.data.uv_layers[0].name)
    for f in bm.faces:
        f.smooth = True
        for l in f.loops:
            l[lay].uv = uv
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('extra', me)
    bpy.context.scene.collection.objects.link(o)
    me.transform(body.matrix_world.inverted())
    o.matrix_world = body.matrix_world
    for m in body.data.materials:
        me.materials.append(m)
    k = parts(body).index('body')
    for f in me.polygons:
        f.material_index = k
    if weight:
        o.vertex_groups.new(name=weight).add(range(len(me.vertices)), 1, 'REPLACE')
    else:
        vb = world(body)
        for i, p in enumerate(world(o)):
            for g in body.data.vertices[int(np.argmin(((vb - p) ** 2).sum(1)))].groups:
                name = body.vertex_groups[g.group].name
                (o.vertex_groups.get(name) or o.vertex_groups.new(name=name)).add([i], g.weight, 'REPLACE')
    return o


def cling(tree, pts, centre, gap):
    """Projects guide points onto the clothes from outside, towards `centre(p)`."""
    P, N = [], []
    for p in pts:
        d = (centre(p) - p).normalized()
        hit, n, _, _ = tree.ray_cast(p, d)
        if hit is None:
            hit, n, _, _ = tree.find_nearest(p)
        n = n if n.dot(d) < 0 else -n
        P.append(hit + n * gap); N.append(n)
    even = lambda Q: [Q[0]] + [(a + b * 2 + c) / 4 for a, b, c in zip(Q, Q[1:], Q[2:])] + [Q[-1]]
    for _ in range(14):  # pull tight, then push back out of the cloth
        P = even(P)
        for i, p in enumerate(P):
            hit, n, _, d = tree.find_nearest(p)
            out_ = (p - hit).dot(n)
            if out_ < gap:
                P[i] = p + n * (gap - out_)
    for _ in range(4):
        N = [n.normalized() for n in even(N)]
    return P, N


def spline(keys, n):
    keys, r = [Vector(k) for k in keys], []
    for i in range(n):
        t = i / (n - 1) * (len(keys) - 1)
        k = min(int(t), len(keys) - 2)
        a, b, c, d = keys[max(k - 1, 0)], keys[k], keys[k + 1], keys[min(k + 2, len(keys) - 1)]
        u = t - k
        r.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    return r


def body_tree(body):
    v, p = world(body), parts(body)
    return BVHTree.FromPolygons([Vector(q) for q in v], [tuple(f.vertices) for f in body.data.polygons if p[f.material_index] == 'body'])


def add_bag(body, arm, kind, uv, uv2):
    J = lambda b: arm.matrix_world @ arm.data.bones['Bip01 ' + b].head_local
    tree, s2, sh = body_tree(body), J('Spine2'), J('L UpperArm')
    made, up = [], J('Neck').z
    if kind == 'backpack':
        back = tree.ray_cast(Vector((0, 1, s2.z)), Vector((0, -1, 0)))[0].y
        mid = Vector((0, back + 0.065, s2.z - 0.035))
        for (w, h, d), at, u in (((0.30, 0.44, 0.16), mid, uv), ((0.235, 0.2, 0.07), mid + Vector((0, 0.078, -0.09)), uv), ((0.2, 0.012, 0.018), mid + Vector((0, 0.103, 0.022)), uv2), ((0.012, 0.075, 0.012), mid + Vector((0.07, 0.088, 0.09)), uv2)):
            bm = rounded(w, h, d, seg=8 if w > 0.2 else 4)
            bmesh.ops.translate(bm, verts=bm.verts, vec=at)
            made.append(attach(body, bm, u, 'Bip01 Spine2'))
        for x in (-1, 1):
            keys = [(x * 0.075, back + 0.03, up - 0.09), (x * 0.115, back - 0.03, up + 0.08), (x * 0.135, -0.05, up + 0.1), (x * 0.135, -0.32, up - 0.1), (x * 0.135, -0.4, s2.z), (x * 0.26, -0.25, s2.z - 0.13), (x * 0.36, 0.02, s2.z - 0.17), (x * 0.17, back + 0.06, s2.z - 0.2)]
            P, N = cling(tree, spline(keys, 34), lambda p: Vector((p.x * 0.55, 0.01, min(p.z, up - 0.1) - 0.02)), 0.004)
            P[-1] = Vector((x * 0.12, back + 0.03, s2.z - 0.22)); P[0] = Vector((x * 0.07, back + 0.02, up - 0.1))
            bm = bmesh.new()
            ribbon(bm, P, N, 0.021, 0.007)
            made.append(attach(body, bm, uv, None))
    else:  # cross-body bag: strap over the left shoulder, pouch at the right hip
        hip = J('Pelvis').z + 0.09
        v, bones = world(body), dominant(body)
        side = v[(np.abs(v[:, 2] - hip) < 0.07) & np.isin(bones, ('Pelvis', 'Spine', 'Spine1', 'R Thigh', 'L Thigh')), 0].min()
        at = Vector((side - 0.036, -0.03, hip))
        for (w, h, d), o, u in (((0.21, 0.155, 0.075), Vector(), uv), ((0.2, 0.075, 0.03), Vector((0, -0.031, 0.036)), uv), ((0.03, 0.02, 0.012), Vector((0, -0.05, 0.004)), uv2)):
            bm = rounded(w, h, d, bulge=0.2, seg=8 if w > 0.1 else 4)
            bmesh.ops.translate(bm, verts=bm.verts, vec=o)
            bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(-math.pi / 2, 3, 'Z'))
            bmesh.ops.translate(bm, verts=bm.verts, vec=at)
            made.append(attach(body, bm, u, 'Bip01 Pelvis'))
        keys = [(at.x, at.y - 0.09, hip + 0.07), (-0.2, -0.45, hip + 0.16), (-0.01, -0.5, s2.z), (0.125, -0.3, up - 0.06), (0.135, 0.0, up + 0.12), (0.115, 0.35, up - 0.05), (-0.02, 0.5, s2.z), (-0.22, 0.4, hip + 0.16), (at.x, at.y + 0.09, hip + 0.07)]
        P, N = cling(tree, spline(keys, 46), lambda p: Vector((p.x * 0.4, 0.01, min(p.z, up - 0.09) - 0.01)), 0.005)
        P[0], P[-1] = Vector(keys[0]), Vector(keys[-1])
        bm = bmesh.new()
        ribbon(bm, P, N, 0.011, 0.005)
        made.append(attach(body, bm, uv, None))
    return made


def add_glasses(body, arm, head, uv):
    J = lambda b: arm.matrix_world @ arm.data.bones['Bip01 ' + b].head_local
    e = J('LEye')
    v, p = world(head), parts(head)
    tree = BVHTree.FromPolygons([Vector(q) for q in v], [tuple(f.vertices) for f in head.data.polygons if p[f.material_index] == 'head'])
    hit = tree.ray_cast(Vector((0, -1, e.z + 0.002)), Vector((0, 1, 0)))[0]  # bridge of the nose
    y = hit.y - 0.0005
    cheek = min(tree.ray_cast(Vector((e.x * s, -1, e.z - 0.014)), Vector((0, 1, 0)))[0].y for s in (1.0, 1.35)) - 0.001
    y = min(y, cheek)
    r, bm = 0.0013, bmesh.new()
    w, h = 0.0245, 0.0185
    for x in (-1, 1):
        ring = []
        for k in range(20):
            a = k / 20 * 2 * math.pi
            c, s = math.cos(a), math.sin(a)
            q = (abs(c) ** 3.2 + abs(s) ** 3.2) ** (-1 / 3.2)
            ring.append(Vector((x * e.x * 1.03 + c * q * w, y + 0.10 * (abs(x * e.x * 1.03 + c * q * w) ** 1.6), e.z - 0.003 + s * q * h)))
        tube(bm, ring, r, 5, True)
        out_x = e.x * 1.03 + w
        side = tree.ray_cast(Vector((x * 0.3, y + 0.075, e.z + 0.004)), Vector((-x, 0, 0)))[0]
        ear = abs(side.x) if side else 0.075
        y0 = y + 0.10 * out_x ** 1.6
        tube(bm, spline([(x * out_x, y0, e.z + 0.006), (x * (max(ear, out_x) + 0.002), y0 + 0.012, e.z + 0.006), (x * (ear + 0.003), y + 0.075, e.z + 0.005), (x * (ear + 0.001), y + 0.105, e.z - 0.004)], 9), r, 4)
    tube(bm, spline([(-(e.x * 1.03 - w), y, e.z + 0.001), (0, y - 0.002, e.z + 0.005), (e.x * 1.03 - w, y, e.z + 0.001)], 6), r, 5)
    return [attach(body, bm, uv, 'Bip01 Head')]


# ---- garments
WAIST = {'M': 0.93, 'F': 0.95}


def region_maps(body, arm):
    bones, v = dominant(body), world(body)
    code = np.zeros(len(v))
    for i, b in enumerate(bones):
        code[i] = 1 if 'Finger' in b or b.endswith('Hand') else 2 if 'Forearm' in b else 3 if 'UpperArm' in b or 'Clavicle' in b else 5 if 'Thigh' in b or 'Calf' in b else 6 if 'Foot' in b or 'Toe' in b else 4
    val = np.concatenate([v, *[(code == k)[:, None].astype(float) for k in range(1, 7)]], 1)
    wrist = np.zeros(len(v))  # distance past the wrist joint, along the hand
    for s in 'LR':
        a, b = (np.array(arm.matrix_world @ arm.data.bones[f'Bip01 {s} {k}'].head_local) for k in ('Hand', 'Finger2'))
        near = v[:, 0] * a[0] > 0
        wrist[near] = ((v[near] - a) @ (b - a)) / np.linalg.norm(b - a)
    img, cover = raster(body, 'body', COLOR, np.concatenate([val, wrist[:, None]], 1))
    return img[..., :3], img[..., 3:9].argmax(-1) + 1, cover, img[..., 9]


def skin_mask(tex, zone, cover, wrist, height, ref, where, cuff):
    allowed = (1, 2, 3, 4, 5, 6) if where == 'limbs' else (1,)
    rgb = np.maximum(tex[..., :3], 0.004)
    ch, rc = rgb / rgb.sum(-1, keepdims=True), ref / ref.sum()
    L = lum(rgb) / lum(ref)
    k = np.where(np.isin(zone, (2, 3)) & (where == 'limbs') | (height < 0.43), 1.7, 1.0)  # bare arms and legs vary more
    m = 1 - smooth(np.abs(ch - rc).sum(-1), 0.045 * k, 0.085 * k)
    m *= smooth(L, 0.25, 0.45) * (1 - smooth(L, 1.7, 2.1)) * (rgb[..., 0] > rgb[..., 2] * 1.12)
    hand = (zone == 1) & (wrist > 0.03)  # nearer the wrist only the colour tells skin from cuff
    m = np.where(hand & cover, np.maximum(m, smooth(L, 0.2, 0.35) * (rgb[..., 0] > rgb[..., 2] * 1.05)), m)
    return m * (np.isin(zone, allowed) | (where == 'shins') & (height < 0.43)) * ((zone != 1) | (wrist > cuff)) * cover


def dye(tex, mask, colour, clip=None, warm=None):
    """Replaces the colour and keeps the weave and folds."""
    rgb = tex[..., :3]
    if warm:  # only where red exceeds blue by this much, e.g. a sweater but not the blue shirt or jeans next to it
        mask = mask * smooth(rgb[..., 0] - rgb[..., 2], *warm)
    sel = mask > 0.5
    if not sel.any():
        return
    L = lum(rgb)
    L = L / np.median(L[sel])
    if clip:
        L = np.clip(L, *clip)
    c = np.array(colour)[None, None]
    new = np.where(L[..., None] < 1, c * L[..., None], c + (1 - c) * (1 - np.exp(-(L[..., None] - 1) * c)))
    tex[..., :3] = rgb * (1 - mask[..., None]) + new * mask[..., None]


# ---- GLB packing: smaller vertex formats than Blender writes
def read_glb(path):
    d = open(path, 'rb').read()
    n = struct.unpack('<I', d[12:16])[0]
    return json.loads(d[20:20 + n]), d[28 + n:]


TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def accessor(j, b, i):
    a = j['accessors'][i]
    v, t, w = j['bufferViews'][a['bufferView']], TYPES[a['componentType']], WIDTH[a['type']]
    return np.frombuffer(b, t, a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w)


class Glb:
    def __init__(self, j):
        self.j, self.bin = j, bytearray()
        j['accessors'], j['bufferViews'] = [], []

    def view(self, data, stride=None, target=None):
        self.bin += b'\0' * (-len(self.bin) % 4)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if stride:
            v['byteStride'] = stride
        if target:
            v['target'] = target
        self.bin += data
        self.j['bufferViews'].append(v)
        return len(self.j['bufferViews']) - 1

    def add(self, a, kind, norm=False, vertex=False, index=False, bounds=False):
        t = next(k for k, v in TYPES.items() if v == a.dtype.type)
        n, w = a.shape
        size = a.itemsize * w
        if vertex and size % 4:
            pad = np.zeros((n, -(-size // 4) * 4 // a.itemsize), a.dtype)
            pad[:, :w] = a
            r = {'bufferView': self.view(pad.tobytes(), pad.shape[1] * a.itemsize, 34962)}
        else:
            r = {'bufferView': self.view(a.tobytes(), target=34962 if vertex else 34963 if index else None)}
        r.update(componentType=t, count=n, type=kind)
        if norm:
            r['normalized'] = True
        if bounds:
            r['min'], r['max'] = a.min(0).tolist(), a.max(0).tolist()
        self.j['accessors'].append(r)
        return len(self.j['accessors']) - 1

    def save(self, path):
        self.j['buffers'] = [{'byteLength': len(self.bin)}]
        s = json.dumps(self.j, separators=(',', ':'), ensure_ascii=False).encode()
        s += b' ' * (-len(s) % 4)
        self.bin += b'\0' * (-len(self.bin) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(s) + len(self.bin)) + struct.pack('<II', len(s), 0x4E4F534A) + s + struct.pack('<II', len(self.bin), 0x004E4942) + self.bin)


def pack(path):
    j, b = read_glb(path)
    old = json.loads(json.dumps(j))
    g = Glb(j)
    for m in j['meshes']:
        for p in m['primitives']:
            at = p['attributes']
            for k, i in list(at.items()):
                a = accessor(old, b, i)
                if k == 'POSITION':
                    at[k] = g.add(a, 'VEC3', vertex=True, bounds=True)
                elif k == 'NORMAL':
                    at[k] = g.add(np.round(a * 127).astype(np.int8), 'VEC3', True, True)
                elif k == 'TEXCOORD_0':
                    ok = a.min() >= 0 and a.max() <= 1
                    at[k] = g.add(np.round(a * 65535).astype(np.uint16), 'VEC2', True, True) if ok else g.add(a, 'VEC2', vertex=True)
                elif k == 'JOINTS_0':
                    at[k] = g.add(a.astype(np.uint8), 'VEC4', vertex=True)
                elif k == 'WEIGHTS_0':
                    w = a / a.sum(1, keepdims=True)
                    q = np.round(w * 255).astype(int)
                    q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1)
                    at[k] = g.add(q.astype(np.uint8), 'VEC4', True, True)
                else:
                    del at[k]
            p['indices'] = g.add(accessor(old, b, p['indices']).astype(np.uint16), 'SCALAR', index=True)
    for s in j['skins']:
        s['inverseBindMatrices'] = g.add(accessor(old, b, s['inverseBindMatrices']), 'MAT4')
    for im in j.get('images', []):
        v = old['bufferViews'][im['bufferView']]
        im['bufferView'] = g.view(b[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
    for k in ('extensionsUsed', 'extensionsRequired'):
        j[k] = sorted({*j.get(k, []), 'KHR_mesh_quantization'})
    g.save(path)


# ---- build one person
def build(name, body, head=None, dye_=(), skin='hands', face=None, hair=None, glasses=None, bag=None, rider=False, police=False, waist=None, tone=None, cuff=-1):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sex = 'F' if 'Female' in body else 'M'
    o, arm = load_avatar(body)
    dirs = {'body': f'{src}/{body}', 'head': f'{src}/{head or body}', 'opacity': f'{src}/{head or body}'}
    tex = {p: read(find(d, p, 'color'), COLOR if p != 'opacity' else DETAIL) for p, d in dirs.items() if find(d, p, 'color')}
    nrm = {p: read(find(d, p, 'normal'), DETAIL) for p, d in dirs.items() if p != 'opacity' and find(d, p, 'normal')}
    pos, zone, cover, wrist = region_maps(o, arm)
    bt = tex['body']
    hands = bt[(zone == 1) & cover][:, :3]
    ref = np.median(hands[lum(hands) > np.percentile(lum(hands), 30)], 0)
    skin_ = skin_mask(bt, zone, cover, wrist, pos[..., 2], ref, skin, cuff)
    waist = waist or WAIST[sex]

    if head:
        donor, arm2 = load_avatar(head)
        vd, loop = world(donor), neck_loop(donor)
        img, hc = raster(donor, 'head', COLOR, vd)
        ht = tex['head']
        if tone:
            m = smooth(lum(ht), 0.18, 0.4) * smooth(ht[..., 0] - ht[..., 2], 0.05, 0.16)
            ht[..., :3] *= 1 + (np.array(tone) - 1) * m[..., None]
        lo = vd[loop][:, 2].max()
        throat = hc & (img[..., 2] < lo + 0.03) & (img[..., 1] < 0.06) & (lum(ht) > 0.25)
        tone = np.median(ht[throat][:, :3], 0)
        own = world(o)[neck_loop(o)]
        at_neck = (skin_ > 0.5) & (zone == 4) & (pos[..., 2] > own[:, 2].min() - 0.03)
        ref2 = np.median(bt[at_neck][:, :3], 0) if at_neck.sum() > 200 else ref
        if lum(ref2) < 0.7 * lum(ref):  # a brown collar, not skin
            skin_ = skin_ * (zone != 4)
            ref2 = ref
        up = img[..., 2] - head_z(donor)
        cheek = hc & (up > 0.02) & (up < 0.07) & (img[..., 1] < -0.04) & (lum(ht) > 0.35)
        limbs = tone * 0.3 + np.median(ht[cheek][:, :3], 0) * 0.7  # throats are painted warmer than faces
        gain = np.where((zone == 4)[..., None], tone / ref2, limbs / ref)
        print('SKIN', name, 'hand', ref.round(3), 'collar', ref2.round(3), at_neck.sum(), 'throat', tone.round(3), 'limbs', limbs.round(3))
        bt[..., :3] = bt[..., :3] * (1 + (gain - 1) * skin_[..., None])
        fit_head(o, donor, tex['head'])
    else:
        donor = o
        img, hc = raster(o, 'head', COLOR, world(o))
    if hair:
        eyes = [np.array(arm.matrix_world @ arm.data.bones['Bip01 ' + e].head_local) for e in ('LEye', 'REye')]
        far = np.min([np.linalg.norm(img - e, axis=-1) for e in eyes], 0)
        for p, near in (('head', smooth(far, 0.022, 0.03)), ('opacity', 1)):
            if p in tex:
                t = tex[p]
                L = lum(t)
                m = (1 - smooth(L, 0.2, 0.32)) * near if p == 'head' else 1 - smooth(L, 0.4, 0.6)
                c = np.array(hair) * (0.35 + 0.65 * np.clip(L / 0.16, 0, 1.7))[..., None]
                t[..., :3] = t[..., :3] * (1 - m[..., None]) + c * m[..., None]
    if face:
        shape_face(donor, **face)

    for part, colour, opt in dye_:
        where = {'top': (zone != 6) & ((pos[..., 2] > waist) | np.isin(zone, (2, 3))) & (zone != 1) | (zone == 1) & (skin_ < 0.3), 'legs': (pos[..., 2] <= waist) & ((skin != 'shins') | (pos[..., 2] > 0.43)) & np.isin(zone, (4, 5)), 'shoes': zone == 6}[part]
        dye(bt, where * cover * (1 - skin_), colour, **opt)
    if rider:  # turn the red track top into courier yellow
        r, g, b = bt[..., 0].copy(), bt[..., 1], bt[..., 2]
        red, v = (r > 0.12) & (r > g * 2.0) & (r > b * 1.7), np.clip(r * 1.75, 0, 1)
        bt[red, 0], bt[red, 1], bt[red, 2] = v[red], v[red] * 0.78, v[red] * 0.02
    if police:
        uniform(tex, nrm, pos, zone, cover, skin_)

    extras = []
    if bag or glasses:
        n = 24
        x, y, used = free_patch(cover, n)
        if used:
            print('WARNING', name, 'patch overlaps', used)
        main, trim = np.array(bag[1] if bag else (0, 0, 0)), np.array({'black': (0.03, 0.03, 0.035), 'metal': (0.30, 0.29, 0.28), None: (0.55, 0.53, 0.5)}[glasses])
        bt[y:y + n, x:x + n // 2, :3], bt[y:y + n, x + n // 2:x + n, :3] = main, trim
        q = DETAIL / COLOR
        nrm['body'][int(y * q):int((y + n) * q) + 1, int(x * q):int((x + n) * q) + 1, :3] = (0.5, 0.5, 1)
        uv, uv2 = ((x + n / 4) / COLOR, (y + n / 2) / COLOR), ((x + n * 3 / 4) / COLOR, (y + n / 2) / COLOR)
        if bag:
            extras += add_bag(o, arm, bag[0], uv, uv2)
        if glasses:
            extras += add_glasses(o, arm, donor, uv2)

    # one mesh, one skeleton
    bpy.ops.object.select_all(action='DESELECT')
    for q in {o, donor, *extras}:
        q.select_set(True)
    bpy.context.view_layer.objects.active = o
    if len({o, donor, *extras}) > 1:
        bpy.ops.object.join()
    if head:
        bpy.data.objects.remove(arm2)
    me = o.data
    for a in list(me.attributes):
        if a.name == 'neck':
            me.attributes.remove(a)

    # materials: merge slots that came from different files
    final, slot = [], {}
    names = parts(o)
    idx = np.array([f.material_index for f in me.polygons])
    for p in ('body', 'head', 'opacity', 'gear'):
        if any(names[i] == p for i in set(idx)):
            slot[p] = len(final)
            final.append(material(p, name, tex, nrm))
    me.materials.clear()
    for m in final:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', [slot[names[i]] for i in idx])
    o.name = me.name = 'near'

    # simplified copy for the distance, on the same skeleton
    far = o.copy()
    far.data = me.copy()
    far.name = far.data.name = 'far'
    bpy.context.scene.collection.objects.link(far)
    bpy.context.view_layer.objects.active = far
    far.modifiers.new('d', 'DECIMATE').ratio = 0.2
    while far.modifiers[0].name != 'd':
        bpy.ops.object.modifier_move_to_index(modifier='d', index=0)
    bpy.ops.object.modifier_apply(modifier='d')
    far.data.validate()
    print('AVATAR', name, 'faces', len(me.polygons), 'far', len(far.data.polygons))
    path = f'{out}/{name}.glb'
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_image_format='WEBP', export_image_quality=80, export_animations=False, export_skins=True, export_morph=False)
    pack(path)
    print('SIZE', name, os.path.getsize(path) // 1024, 'KB')


def material(part, name, tex, nrm):
    m = bpy.data.materials.new(part)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o, b = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(b.outputs[0], o.inputs[0])
    b.inputs['Roughness'].default_value = 0.55 if part == 'head' else 0.8
    if part == 'gear':
        b.inputs['Base Color'].default_value = (0.012, 0.012, 0.014, 1)
        return m
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = write(f'{name}_{part}_color', tex[part])
    nt.links.new(t.outputs[0], b.inputs['Base Color'])
    if part == 'opacity':
        nt.links.new(t.outputs[1], b.inputs['Alpha'])
    if part in nrm:
        t, n = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeNormalMap')
        t.image = write(f'{name}_{part}_normal', nrm[part], True)
        nt.links.new(t.outputs[0], n.inputs['Color'])
        nt.links.new(n.outputs[0], b.inputs['Normal'])
    return m


def uniform(tex, nrm, pos, zone, cover, skin_):
    """Invented duty uniform: light blue shirt, dark navy trousers and cap. All naval badges and braid are painted over."""
    b, h = tex['body'], tex['head']
    navy, blue, silver = np.array((0.075, 0.095, 0.16)), np.array((0.56, 0.69, 0.84)), np.array((0.66, 0.68, 0.71))
    Y, X = np.mgrid[0:COLOR, 0:COLOR] / COLOR
    Y = 1 - Y  # from the top, as seen in an image editor
    box = lambda x0, y0, x1, y1: (X > x0) & (X < x1) & (Y > y0) & (Y < y1)
    L, sat = lum(b), b[..., :3].max(-1) - b[..., :3].min(-1)
    tabs = box(0.275, 0.475, 0.37, 0.59) | box(0.625, 0.475, 0.72, 0.59)
    shirt = cover & (zone != 1) & ~tabs & (sat < 0.12) & (L > 0.16) & (pos[..., 2] > 0.95)
    b[shirt, :3] = blue * np.clip(L[shirt] / 0.93, 0, 1.05)[:, None]
    legs = cover & (zone == 5) | cover & (zone == 4) & (pos[..., 2] < 1.0) & (L < 0.16)
    b[legs, :3] = navy * np.clip(L[legs] / 0.11, 0.35, 1.9)[:, None]
    dark = tabs & ((L < 0.3) | (sat > 0.12))
    b[dark, :3] = navy
    for x0, x1 in ((0.322, 0.327), (0.334, 0.339), (0.661, 0.666), (0.673, 0.678)):  # two plain bars
        b[dark & (X > x0) & (X < x1) & (Y > 0.485) & (Y < 0.58), :3] = silver
    H = lum(h)
    hsat = h[..., :3].max(-1) - h[..., :3].min(-1)
    crown = (hsat < 0.1) & (H > 0.3) & (box(0.19, 0.585, 0.81, 0.85) | box(0.71, 0.62, 1, 0.92))
    h[crown, :3] = navy * 1.15 * np.clip(H[crown] / 0.88, 0.3, 1.1)[:, None]
    badge, visor, strap = box(0.112, 0.585, 0.25, 0.757) & ~crown, box(0.33, 0.645, 0.665, 0.77) & ~crown, box(0.36, 0.795, 0.79, 0.915)
    skin = (h[..., 0] > 0.45) & (h[..., 2] > 0.25) & (hsat > 0.12)
    h[badge, :3] = navy
    h[visor & ~skin & (hsat > 0.06), :3] = (0.022, 0.022, 0.026)
    gold = strap & (hsat > 0.12)
    h[gold, :3] = silver * np.clip(H[gold] / 0.5, 0.3, 1.25)[:, None]
    q = COLOR // DETAIL
    for m in (badge, visor & ~skin):
        nrm['head'][m[::q, ::q], :3] = (0.5, 0.5, 1)
    disc = np.hypot((X - 0.176) / 1.0, (Y - 0.678) / 1.25)  # plain round button in place of the crest
    ring = disc < 0.027
    h[ring, :3] = silver * (0.72 + 0.4 * smooth(0.678 - Y[ring], -0.03, 0.03))[:, None]
    h[(disc > 0.019) & (disc < 0.0215), :3] = navy * 2


# ---- animation: every clip in one file, 15 samples per second, 16-bit rotations
KEEP = ('Pelvis', 'Spine', 'Neck', 'Head', 'Clavicle', 'Arm', 'Forearm', 'Hand', 'Finger', 'Thigh', 'Calf', 'Foot', 'Toe')


def clips():
    nodes, index, anims = [], {}, []
    g = Glb({'asset': {'version': '2.0'}, 'scene': 0})
    for name, (file, start, length) in CLIPS.items():
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=f'{src}/anim/{file}.fbx')
        for o in list(bpy.data.objects):
            if o.type == 'MESH':
                bpy.data.objects.remove(o)
        path = f'{tmp}/{name}.glb'
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=True, export_force_sampling=True, export_optimize_animation_size=False)
        j, b = read_glb(path)
        tracks = {}
        for a in j['animations']:
            for c in a['channels']:
                n, p = j['nodes'][c['target']['node']]['name'], c['target']['path']
                s = a['samplers'][c['sampler']]
                v = accessor(j, b, s['output'])
                if n == 'Bip01' and p == 'translation' or p == 'rotation' and n.startswith('Bip01') and 'Nub' not in n and 'Footsteps' not in n and (n == 'Bip01' or any(k in n for k in KEEP)):
                    if (n, p) not in tracks or len(v) > len(tracks[n, p][1]):
                        tracks[n, p] = accessor(j, b, s['input'])[:, 0], v
        total = max(t[-1] for t, _ in tracks.values())
        t0 = min(start / 30, max(0, total - (length or 0) / 30))
        span = min(length / 30 if length else total, total - t0)
        fade = 0.7 if length else 0
        n = max(2, round((span - fade) * 15) + 1)
        T = np.linspace(0, span - fade, n)
        ch, sm = [], []
        time = g.add(T.astype(np.float32)[:, None], 'SCALAR', bounds=True)
        for (bone, p), (t, v) in tracks.items():
            v = v.astype(np.float64)
            if p == 'rotation':  # neighbouring samples must stay on the same side of the sphere
                flip = np.cumprod(np.concatenate([[1], np.where((v[1:] * v[:-1]).sum(1) < 0, -1, 1)]))
                v = v * flip[:, None]
            at = lambda q: np.stack([np.interp(q, t, v[:, k]) for k in range(v.shape[1])], 1)
            r = at(t0 + T)
            if fade:  # cross-fade the tail into the lead-in, so the excerpt loops without a jump
                w = smooth(T, T[-1] - fade, T[-1])[:, None]
                lead = at(np.maximum(t0 + T - T[-1], 0))
                if p == 'rotation':
                    lead = lead * np.where((lead * r).sum(1, keepdims=True) < 0, -1, 1)
                r = r * (1 - w) + lead * w
            if bone not in index:
                index[bone] = len(nodes)
                nodes.append({'name': bone})
            if p == 'rotation':
                r /= np.linalg.norm(r, axis=1, keepdims=True)
                o_ = g.add(np.round(r * 32767).astype(np.int16), 'VEC4', True)
            else:
                o_ = g.add(r.astype(np.float32), 'VEC3')
            ch.append({'sampler': len(sm), 'target': {'node': index[bone], 'path': p}})
            sm.append({'input': time, 'output': o_, 'interpolation': 'LINEAR'})
        anims.append({'name': name, 'channels': ch, 'samplers': sm})
        print('CLIP', name, 'source', round(float(total), 1), 's, used', round(float(span - fade), 2), 's,', len(ch), 'tracks')
    g.j.update(nodes=nodes, scenes=[{'nodes': list(range(len(nodes)))}], animations=anims)
    g.save(f'{out}/anims.glb')
    print('SIZE anims', os.path.getsize(f'{out}/anims.glb') // 1024, 'KB')


for name, spec in CAST.items():
    if not only or name in only:
        build(name, **{('dye_' if k == 'dye' else k): v for k, v in spec.items()})
if not only or 'anims' in only:
    clips()
