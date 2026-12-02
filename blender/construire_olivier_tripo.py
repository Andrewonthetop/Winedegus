# Olivier, le sommelier : monte le modele 3D genere (models/pnj/olivier/personnage_brut.glb, maillage statique)
#  1. import, orientation (le personnage doit regarder -Y dans Blender = +Z dans Three.js), pieds au sol
#  2. textures ramenees a 2048 px (jeu web)
#  3. squelette (bassin, buste, tete, bras + avant-bras, cuisses + tibias), poids automatiques
#  4. animations "Marche" / "Repos" (noms attendus par js/pnj.js) ; export models/pnj/olivier.glb
# Usage : blender -b --factory-startup -P construire_olivier_tripo.py [-- --apercu]
import bpy, math, os, sys
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get("MUSEE_ROOT") or os.path.abspath(os.path.join(HERE, ".."))
SRC = os.path.join(ROOT, "models", "pnj", "olivier", "personnage_brut.glb")
OUT = os.path.join(ROOT, "models", "pnj", "olivier.glb")
TEX = int(os.environ.get("TEX", 2048))

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene; scene.render.fps = 24

# ------------------------------------------------------------------ 1. import + orientation
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in scene.objects if o.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
body = bpy.context.view_layer.objects.active; body.name = "Olivier"; body.data.name = "Olivier"
for o in list(scene.objects):
    if o is not body and o.type == "EMPTY": bpy.data.objects.remove(o)
body.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# soudure : le modele genere est decoupe le long des coutures de texture (sommets en double). Sans soudure, les deux
# bords d'une couture recoivent des poids differents et le costume se fissure quand il bouge. Les UV restent intactes.
import bmesh
bm = bmesh.new(); bm.from_mesh(body.data); n0 = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
print("soudure", n0, "->", len(bm.verts), "sommets ; bords ouverts", sum(1 for e in bm.edges if e.is_boundary))
bm.to_mesh(body.data); bm.free(); body.data.update()

# sens du regard : la largeur (epaules) est perpendiculaire au regard, et les chaussures avancent vers l'avant
co = np.array([v.co[:] for v in body.data.vertices])
feet = co[co[:, 2] < co[:, 2].min() + 0.06]
if np.ptp(co[:, 1]) > np.ptp(co[:, 0]):
    ax = "+X" if feet[:, 0].mean() > co[:, 0].mean() else "-X"
else:
    ax = "-Y" if feet[:, 1].mean() < co[:, 1].mean() else "+Y"
ang = {"+X": -90, "-X": 90, "+Y": 180, "-Y": 0}[ax]
print("regard d'origine", ax, "-> rotation", ang)
body.data.transform(Matrix.Rotation(math.radians(ang), 4, "Z"))      # directement sur le maillage (l'import glTF est en quaternions)
co = np.array([v.co[:] for v in body.data.vertices])
body.location = (-(co[:, 0].max() + co[:, 0].min()) / 2, -(co[:, 1].max() + co[:, 1].min()) / 2, -co[:, 2].min())
bpy.ops.object.transform_apply(location=True)
co = np.array([v.co[:] for v in body.data.vertices])
HEIGHT = co[:, 2].max()
print("taille", round(HEIGHT, 3), "largeur", round(np.ptp(co[:, 0]), 3), "profondeur", round(np.ptp(co[:, 1]), 3))

# ------------------------------------------------------------------ 2. textures : visage de la photo (si visage_olivier.py a ete lance), puis allegement
VISAGE = os.path.join(ROOT, "models", "pnj", "olivier", "texture_visage.png")
if os.path.exists(VISAGE):
    vis = bpy.data.images.load(VISAGE)
    for m in body.data.materials:
        for n in (m.node_tree.nodes if m and m.node_tree else []):
            if n.type == "TEX_IMAGE" and n.image and n.image.name.startswith("Color"): n.image = vis
    print("texture du visage :", VISAGE)
for im in bpy.data.images:
    if im.size[0] > TEX: im.scale(TEX, TEX)
for m in body.data.materials:
    if m and m.node_tree:
        for n in m.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED" and not n.inputs["Roughness"].is_linked: n.inputs["Roughness"].default_value = 0.7
            if n.type == "BSDF_PRINCIPLED":       # peau et costume ne sont pas metalliques (la carte du generateur assombrit tout)
                for l in list(n.inputs["Metallic"].links): m.node_tree.links.remove(l)
                n.inputs["Metallic"].default_value = 0.0

# ------------------------------------------------------------------ 3. reperes du corps (mesures sur le maillage)
def slab(z, dz=0.012): return co[np.abs(co[:, 2] - z) < dz]
def gaps_x(z):                  # morceaux le long de X a la hauteur z
    s = slab(z)
    if len(s) == 0: return []
    xs = np.sort(s[:, 0]); parts, a = [], xs[0]
    for p, q in zip(xs[:-1], xs[1:]):
        if q - p > 0.025: parts.append((a, p)); a = q
    parts.append((a, xs[-1])); return parts
# entrejambe : en montant depuis les genoux, premiere hauteur ou le centre est plein
crotch = next((z for z in np.arange(0.55, 1.1, 0.005) if any(a < 0 < b for a, b in gaps_x(z))), 0.48 * HEIGHT)
# cou : hauteur la plus etroite entre le haut du buste et la tete ; epaules juste en dessous (contours exterieurs, symetriques)
def half_w(z):
    sl = slab(z); return np.abs(sl[:, 0]).max() if len(sl) else 0.0
zz = np.arange(0.80 * HEIGHT, 0.92 * HEIGHT, 0.005)
NECK = float(zz[int(np.argmin([half_w(z) for z in zz]))])
SH_Z = NECK - 0.12
shoulder_half = max(half_w(z) for z in np.arange(SH_Z - 0.06, SH_Z + 0.02, 0.01))
sh_x = [-0.72 * shoulder_half, 0.72 * shoulder_half]
armpit = SH_Z - 0.08
torso = (-0.78 * shoulder_half, 0.78 * shoulder_half)
legs = [p for p in gaps_x(crotch - 0.15) if (p[1] - p[0]) > 0.05]
lx = np.mean([abs((a + b) / 2) for a, b in legs[:2]]) if len(legs) >= 2 else 0.095
leg_x = [-lx, lx]
# mains : point le plus bas des bras (sommets loin du torse, au-dessus des genoux)
side = co[(np.abs(co[:, 0]) > torso[1] + 0.02) & (co[:, 2] > crotch - 0.3)]
hand_z = side[:, 2].min() if len(side) else crotch - 0.1
hands = {s_: side[(np.sign(side[:, 0]) == sg) & (side[:, 2] < hand_z + 0.1)] for s_, sg in (("D", -1), ("G", 1))}
HIP, ANKLE = crotch + 0.06, 0.09
KNEE = (HIP + ANKLE) / 2 + 0.02
print("entrejambe", round(crotch, 3), "cou", round(NECK, 3), "epaules", round(SH_Z, 3), [round(float(v), 3) for v in sh_x], "jambes", [round(float(v), 3) for v in leg_x], "mains", round(float(hand_z), 3))

# ------------------------------------------------------------------ squelette
arm_data = bpy.data.armatures.new("Squelette"); arm = bpy.data.objects.new("Squelette", arm_data); scene.collection.objects.link(arm)
bpy.ops.object.select_all(action="DESELECT"); arm.select_set(True)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="EDIT"); eb = arm_data.edit_bones
def bone(n, h, t, p=None, deform=True):
    b = eb.new(n); b.head, b.tail, b.roll = Vector(h), Vector(t), 0; b.use_deform = deform
    if p: b.parent = eb[p]
    return b
bone("Racine", (0, 0, 0), (0, 0, 0.2), deform=False)
bone("Bassin", (0, 0, HIP - 0.04), (0, 0, HIP + 0.12), "Racine")
bone("Buste", (0, 0, HIP + 0.12), (0, 0, NECK), "Bassin")
bone("Tete", (0, 0, NECK), (0, 0, HEIGHT), "Buste")
for s_, lx, sx in (("D", leg_x[0], sh_x[0]), ("G", leg_x[1], sh_x[1])):
    bone("Cuisse_" + s_, (lx, 0, HIP), (lx, -0.01, KNEE), "Bassin")
    bone("Tibia_" + s_, (lx, -0.01, KNEE), (lx, 0.01, ANKLE), "Cuisse_" + s_)
    h = hands[s_]; hx = float(h[:, 0].mean()) if len(h) else sx * 1.5; hy = float(h[:, 1].mean()) if len(h) else 0.0
    elbow = Vector(((sx + hx) / 2, 0.02, (SH_Z + hand_z) / 2 + 0.02))
    bone("Bras_" + s_, (sx, 0, SH_Z), elbow, "Buste")
    bone("AvantBras_" + s_, elbow, (hx, hy, hand_z), "Bras_" + s_)
bpy.ops.object.mode_set(mode="OBJECT")

# poids automatiques (chaleur des os) ; si ca echoue, enveloppes
bpy.ops.object.select_all(action="DESELECT"); body.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
empty = sum(1 for v in body.data.vertices if not v.groups)
print("sommets sans poids", empty, "/", len(body.data.vertices))
if empty > 0.05 * len(body.data.vertices):
    print("poids automatiques incomplets -> enveloppes")
    for g in list(body.vertex_groups): body.vertex_groups.remove(g)
    bpy.ops.object.parent_set(type="ARMATURE_ENVELOPE")

# ------------------------------------------------------------------ 4. animations (rotations dans le repere du monde)
arm.animation_data_create(); pb = arm.pose.bones
for p in pb: p.rotation_mode = "QUATERNION"
def rot(name, axis, deg):
    rest = arm.data.bones[name].matrix_local.to_3x3()
    q = (rest.inverted() @ Matrix.Rotation(math.radians(deg), 3, axis) @ rest).to_quaternion()
    pb[name].rotation_quaternion = pb[name].rotation_quaternion @ q
def make_action(name, frames, fn):
    act = bpy.data.actions.new(name); act.use_fake_user = True; arm.animation_data.action = act
    for f in frames:
        for p in pb: p.rotation_quaternion = (1, 0, 0, 0); p.location = (0, 0, 0)
        fn(f)
        for p in pb: p.keyframe_insert("rotation_quaternion", frame=f); p.keyframe_insert("location", frame=f)
    tr = arm.animation_data.nla_tracks.new(); tr.name = name; tr.strips.new(name, int(frames[0]), act)
    arm.animation_data.action = None
def walk(f):
    ph = 2 * math.pi * f / 24
    for s_, sg in (("G", 1), ("D", -1)):
        rot("Cuisse_" + s_, "X", math.sin(ph) * sg * 24)
        rot("Tibia_" + s_, "X", -max(0.0, math.cos(ph) * sg) * 32)
    for s_, sg in (("G", -1), ("D", 1)):            # bras opposes aux jambes, coude legerement plie
        rot("Bras_" + s_, "X", math.sin(ph) * sg * 16)
        rot("AvantBras_" + s_, "X", -8 - max(0.0, math.sin(ph) * -sg) * 14)
    pb["Racine"].location.y = abs(math.sin(ph)) * 0.022
    rot("Buste", "Z", math.sin(ph) * 4); rot("Bassin", "Z", -math.sin(ph) * 3)
def idle(f):
    ph = 2 * math.pi * f / 72
    rot("Buste", "X", math.sin(ph) * 1.0); rot("Tete", "Z", math.sin(ph * 0.5) * 4); rot("Tete", "X", math.sin(ph) * 1.5)
    rot("Bras_D", "X", math.sin(ph) * 2); rot("Bras_G", "X", math.sin(ph + 1) * 2)
    rot("AvantBras_D", "X", -4); rot("AvantBras_G", "X", -4)
make_action("Marche", list(range(0, 25, 2)), walk)
make_action("Repos", list(range(0, 73, 6)), idle)

bpy.ops.object.select_all(action="DESELECT"); arm.select_set(True); body.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=False, export_animations=True,
                          export_animation_mode="NLA_TRACKS", export_image_format="JPEG", export_jpeg_quality=88)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "models", "blend", "olivier.blend"))
print("OK olivier", os.path.getsize(OUT))

# ------------------------------------------------------------------ apercu
if "--apercu" in sys.argv:
    wld = bpy.data.worlds.new("W"); scene.world = wld; wld.use_nodes = True
    wld.node_tree.nodes["Background"].inputs["Color"].default_value = (0.4, 0.4, 0.4, 1)
    cam = bpy.data.objects.new("C", bpy.data.cameras.new("C")); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = 2.0
    scene.render.engine = "BLENDER_EEVEE"; scene.render.resolution_x, scene.render.resolution_y = 300, 400
    for t in arm.animation_data.nla_tracks: t.mute = True
    for name, ang_, act, fr in (("face", 0, "Repos", 0), ("profil", 90, "Repos", 0), ("marche_a", 70, "Marche", 6), ("marche_b", 0, "Marche", 18), ("marche_c", 200, "Marche", 12), ("marche_d", 330, "Marche", 0)):
        arm.animation_data.action = bpy.data.actions[act]; scene.frame_set(fr)
        a = math.radians(ang_); cam.location = (3 * math.sin(a), -3 * math.cos(a), 0.95)
        cam.rotation_euler = (Vector((0, 0, 0.95)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(os.environ.get("APERCU_DIR", ROOT), f"olivier_{name}.png"); bpy.ops.render.render(write_still=True)
