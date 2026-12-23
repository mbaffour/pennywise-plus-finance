"""Models and renders the reward art with Blender.

  python render.py <kind> <name> <out folder> [--size 320] [--samples 64] [--spin 28] [--icons <lucide icons folder>]

kind is coin, medal or crest. Without --spin it writes one still. With it, it writes the
frames of a spin that slows down and ends on exactly that still. See README.md.
"""
import argparse, math, sys
from pathlib import Path
import bpy, bmesh

COINS = {  # rank: metal, emblem
    'penny': ('bronze', 'sprout'), 'nickel': ('nickel', 'book-open'), 'dime': ('silver', 'compass'), 'quarter': ('silver', 'clover'),
    'half-dollar': ('silver', 'shield'), 'silver-dollar': ('silver', 'landmark'), 'gold-eagle': ('gold', 'feather'), 'platinum': ('platinum', 'gem'),
}
METALS = {'bronze': ('#c47a45', .30), 'nickel': ('#a9a59c', .34), 'silver': ('#c3c9d3', .24), 'gold': ('#eab03a', .24), 'platinum': ('#a6dcd8', .18)}
CRESTS = {  # colour, metal or stone, roughness
    'newcomer': ('#9a8f86', 0, .55), 'initiate': ('#b0703a', 1, .30), 'builder': ('#a3aebb', 1, .25), 'tracker': ('#dfa51c', 1, .25), 'strategist': ('#2c9a7c', 0, .14),
    'optimizer': ('#2a74c0', 0, .12), 'champion': ('#6c4fcf', 0, .12), 'master': ('#b92a49', 0, .12), 'legend': ('#1d1d27', 0, .10), 'life-architect': ('#f0b429', 1, .14),
}


def rgb(hexa):
    c = [int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c] + [1]


def material(colour, metal=1, rough=.25, coat=0):
    m = bpy.data.materials.new('m'); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = rgb(colour); b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .06
    return m


def lathe(profile, segments, mat, radius=lambda a, r: r, smooth=30):
    """Turns a list of (radius, z) round the z axis. `radius` can change it by angle, for ridges."""
    bm = bmesh.new(); rings = []
    for r, z in profile:
        if r < 1e-6: rings.append([bm.verts.new((0, 0, z))]); continue
        rings.append([bm.verts.new((radius(a, r) * math.cos(a), radius(a, r) * math.sin(a), z)) for a in (2 * math.pi * (i + .5) / segments for i in range(segments))])
    for p, q in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            quad = [p[i % len(p)], p[j % len(p)], q[j % len(q)], q[i % len(q)]]
            bm.faces.new(list(dict.fromkeys(quad)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('lathe'); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    if smooth: me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(smooth))
    o = bpy.data.objects.new('lathe', me); bpy.context.collection.objects.link(o); return o


def emblem(path, z, size, mat, back=False):
    """A line icon as a raised, rounded line."""
    from svgelements import SVG, Path as P, Shape
    cu = bpy.data.curves.new('emblem', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .062; cu.bevel_resolution = 5; cu.use_fill_caps = True; k = size / 12
    for shape in SVG.parse(str(path)).elements():
        if not isinstance(shape, Shape): continue
        for sub in P(shape).as_subpaths():
            sub = P(sub); n = max(12, int(sub.length() * 5)); pts = [sub.point(i / n) for i in range(n + 1)]
            closed = abs(pts[0] - pts[-1]) < .01
            if closed: pts.pop()
            sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1); sp.use_cyclic_u = closed
            for q, p in zip(sp.points, pts): q.co = ((p.x - 12) * k, (12 - p.y) * k, 0, 1)
            if not closed:  # round ends
                for p in (pts[0], pts[-1]):
                    bpy.ops.mesh.primitive_uv_sphere_add(radius=.062, segments=24, ring_count=12, location=((p.x - 12) * k, (12 - p.y) * k, 0)); s = bpy.context.object; s.data.materials.append(mat); s.data.shade_smooth(); s['cap'] = 1
    cu.materials.append(mat); o = bpy.data.objects.new('emblem', cu); bpy.context.collection.objects.link(o)
    hold = bpy.data.objects.new('hold', None); bpy.context.collection.objects.link(hold)
    for x in [o] + [s for s in bpy.context.collection.objects if s.get('cap') and not s.parent]: x.parent = hold
    hold.scale = (1, 1, .8); hold.location.z = z
    if back: hold.rotation_euler.y = math.pi; hold.location.z = -z
    return hold


def mirrored(front):  # a profile from the middle of the face to the edge, and back again underneath
    return front + [(r, -z) for r, z in reversed(front)]


def coin(name, icons):
    metal, icon = COINS[name]; colour, rough = METALS[metal]
    polished, field = material(colour, 1, rough), material(colour, 1, rough + .16)
    face = [(0, .075), (.74, .075), (.765, .10), (.80, .10), (.825, .085), (.845, .13), (.865, .145), (.955, .145), (.985, .13), (1, .105)]
    body = lathe(mirrored(face), 720, field, lambda a, r: r - (.014 if r > .99 and math.sin(a * 120) > 0 else 0))
    body.data.materials.append(polished)
    for p in body.data.polygons:
        if math.hypot(*p.center[:2]) > .75: p.material_index = 1
    parts = [body]
    for back in (False, True): parts.append(emblem(Path(icons) / f'{icon}.svg', .085, .62, polished, back))
    return parts


def medal(name):
    colour, rough = METALS[name]
    face = [(0, .07), (.70, .07), (.73, .13), (.77, .145), (.80, .13), (.83, .115), (.93, .10), (.985, .07), (1, .03)]
    wave = lambda a, r: r * (1 - .045 * max(0, (r - .8) / .2) * (1 - abs(math.sin(a * 8))) ** 1.0 * 2)
    body = lathe(mirrored(face), 960, material(colour, 1, rough), wave)
    body.data.materials.append(material(colour, 1, .5))
    for p in body.data.polygons:
        if math.hypot(*p.center[:2]) < .70: p.material_index = 1
    return [body]


def crest(name):
    colour, metal, rough = CRESTS[name]
    face = [(0, .20), (.60, .20), (.63, .185), (.66, .20), (.70, .20), (.96, .06), (1, .02)]
    return [lathe(mirrored(face), 6, material(colour, metal, rough, 0 if metal or name == 'newcomer' else .8), smooth=0)]


def softbox(at, size, power, colour='#ffffff'):
    d = bpy.data.lights.new('box', 'AREA'); d.shape = 'RECTANGLE'; d.size, d.size_y = size; d.energy = power; d.color = rgb(colour)[:3]
    o = bpy.data.objects.new('box', d); o.location = at; o.visible_camera = False; bpy.context.collection.objects.link(o)
    c = o.constraints.new('TRACK_TO'); c.target = AIM; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'


a = argparse.ArgumentParser(); a.add_argument('kind'); a.add_argument('name'); a.add_argument('out'); a.add_argument('--size', type=int, default=320)
a.add_argument('--samples', type=int, default=64); a.add_argument('--spin', type=int, default=0); a.add_argument('--icons', default='icons'); A = a.parse_args()
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene
AIM = bpy.data.objects.new('aim', None); S.collection.objects.link(AIM)
turn = bpy.data.objects.new('turn', None); S.collection.objects.link(turn)
for o in {'coin': lambda: coin(A.name, A.icons), 'medal': lambda: medal(A.name), 'crest': lambda: crest(A.name)}[A.kind](): o.parent = turn

# The camera looks down the z axis. Large lights give metal something to reflect.
softbox((-3.2, 3.6, 4.2), (3, 3), 230); softbox((3.8, .6, 3), (1.2, 4), 90, '#dfe8ff'); softbox((0, -4, 2.4), (4, 1.2), 50, '#ffe9d2'); softbox((-.4, 1.2, 7), (2.2, 2.2), 45)
S.world = bpy.data.worlds.new('w'); S.world.use_nodes = True
bg = next(n for n in S.world.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.32, .34, .38, 1); bg.inputs[1].default_value = .8
cam = bpy.data.cameras.new('c'); cam.lens = 85; co = bpy.data.objects.new('c', cam); co.location = (0, 0, 5.35); S.collection.objects.link(co); S.camera = co
S.render.engine = 'CYCLES'; S.cycles.samples = A.samples; S.cycles.use_denoising = True; S.cycles.max_bounces = 6; S.render.film_transparent = True
S.render.resolution_x = S.render.resolution_y = A.size; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; S.view_settings.view_transform = 'Standard'

rest = (math.radians(-12), math.radians(24), 0) if A.kind == 'coin' else (0, 0, 0)
out = Path(A.out); out.mkdir(parents=True, exist_ok=True); n = max(1, A.spin)
for i in range(n):
    left = (1 - (i + 1) / n) ** 2.6        # fast at first, still at the end
    turn.rotation_euler = (rest[0], rest[1] - left * 2 * math.pi * 1.5 if A.kind == 'coin' else rest[1] - left * 2 * math.pi, 0)
    S.render.filepath = str(out / (f'{A.name}-{i:02}.png' if A.spin else f'{A.name}.png')); bpy.ops.render.render(write_still=True)
