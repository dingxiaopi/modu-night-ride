"""Converts Microsoft Rocketbox avatars (MIT) into web-sized GLB files.
Run: Blender -b -P scripts/build-people.py -- <download dir> <output dir>"""
import bpy, sys, os, glob, tempfile
import numpy as np
src, out = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(out, exist_ok=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def load(path, size, recolor=False, normal=False):
    img = bpy.data.images.load(os.path.abspath(path))
    if normal:  # must precede scaling: changing it drops the pixel buffer
        img.colorspace_settings.name = 'Non-Color'
    img.scale(size, size)
    if recolor:  # turn the red track top into rider yellow
        a = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
        r, g, b = a[:, 0], a[:, 1], a[:, 2]
        red = (r > 0.12) & (r > g * 2.0) & (r > b * 1.7)
        v = np.clip(r * 1.75, 0, 1)
        a[red, 0], a[red, 1], a[red, 2] = v[red], v[red] * 0.78, v[red] * 0.02
        img.pixels[:] = a.ravel()
    img.filepath_raw = os.path.join(tempfile.gettempdir(), 'conv_' + os.path.basename(path).replace('.tga', '.png'))
    img.file_format = 'PNG'
    img.save()
    return img

for d in sorted(glob.glob(src + '/*_*_*')):
    name = os.path.basename(d)
    reset()
    bpy.ops.import_scene.fbx(filepath=f'{d}/{name}.fbx')
    size = 1024 if name == 'Male_Adult_10' else 512
    tex = {os.path.basename(p): p for p in glob.glob(d + '/*.tga')}
    find = lambda k: next((p for n, p in tex.items() if k in n), None)
    for m in bpy.data.materials:
        low = m.name.lower()
        part = 'head' if 'head' in low else 'opacity' if ('opac' in low or 'hair' in low) else 'body'
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        o, b = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeBsdfPrincipled')
        nt.links.new(b.outputs[0], o.inputs[0])
        b.inputs['Roughness'].default_value = 0.55 if part == 'head' else 0.8
        if 'equip' in low or 'pistol' in low:  # belt gear: plain black, no texture needed
            m.name = 'gear'
            b.inputs['Base Color'].default_value = (0.012, 0.012, 0.014, 1)
            continue
        m.name = part
        c = find(part + '_color')
        if c:
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = load(c, size, recolor=(name == 'Male_Adult_10' and part == 'body'))
            nt.links.new(t.outputs[0], b.inputs['Base Color'])
            if part == 'opacity':
                nt.links.new(t.outputs[1], b.inputs['Alpha'])
        n = find(part + '_normal')
        if n and part != 'opacity':
            t, nm = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeNormalMap')
            t.image = load(n, size, normal=True)
            nt.links.new(t.outputs[0], nm.inputs['Color'])
            nt.links.new(nm.outputs[0], b.inputs['Normal'])
    print('AVATAR', name, [(o.name, o.type, len(o.data.vertices) if o.type == 'MESH' else len(o.data.bones) if o.type == 'ARMATURE' else 0) for o in bpy.data.objects], [m.name for m in bpy.data.materials])
    bpy.ops.export_scene.gltf(filepath=f'{out}/{name}.glb', export_format='GLB', export_image_format='WEBP', export_image_quality=82,
                              export_animations=False, export_skins=True, export_morph=False)

for f in sorted(glob.glob(src + '/anim/*.fbx')):
    reset()
    bpy.ops.import_scene.fbx(filepath=f)
    name = os.path.basename(f)[:-4]
    for o in list(bpy.data.objects):
        if o.type == 'MESH':
            bpy.data.objects.remove(o)
    acts = [(a.name, tuple(a.frame_range)) for a in bpy.data.actions]
    print('ANIM', name, acts, [(o.name, o.type) for o in bpy.data.objects][:4])
    for a in bpy.data.actions:
        a.name = name
    bpy.ops.export_scene.gltf(filepath=f'{out}/{name}.glb', export_format='GLB', export_animations=True, export_force_sampling=True,
                              export_frame_step=2, export_optimize_animation_size=True)
