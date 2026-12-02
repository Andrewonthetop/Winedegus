# Rigge le sommelier (modele statique) : squelette simple + animations "Marche" et "Repos", export GLB.
# Usage : blender -b --factory-startup -P construire_pnj.py
import bpy, math, os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
SRC = os.path.join(ROOT, "models", "pnj", "sommelier_source.glb")
OUT = os.path.join(ROOT, "models", "pnj", "sommelier.glb")
HEIGHT = 1.78

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.render.fps = 24
bpy.ops.import_scene.gltf(filepath=SRC)
body = [o for o in scene.objects if o.type == "MESH"][0]
body.name = "Sommelier"
for o in list(scene.objects):
    if o is not body and o.type == "EMPTY" and not o.children:
        bpy.data.objects.remove(o)
body.parent = None

# pieds au sol, taille reelle
bpy.context.view_layer.objects.active = body
body.select_set(True)
zmin = min((body.matrix_world @ v.co).z for v in body.data.vertices)
body.location.z -= zmin
bpy.ops.object.transform_apply(location=True, rotation=True, scale=False)
s = HEIGHT / body.dimensions.z
body.scale = (s, s, s)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
bpy.ops.object.shade_smooth()

HIP, KNEE, ANKLE, CHEST = 0.46 * HEIGHT, 0.26 * HEIGHT, 0.035 * HEIGHT, 0.72 * HEIGHT
LEG_X = 0.055 * HEIGHT

# ------------------------------------------------------------------ squelette
arm_data = bpy.data.armatures.new("Squelette")
arm = bpy.data.objects.new("Squelette", arm_data)
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones


def bone(name, head, tail, parent=None):
    b = eb.new(name)
    b.head, b.tail, b.roll = Vector(head), Vector(tail), 0.0
    if parent:
        b.parent = eb[parent]
    return b


bone("Racine", (0, 0, 0), (0, 0, 0.2))
bone("Bassin", (0, 0, HIP), (0, 0, HIP + 0.1), "Racine")
bone("Buste", (0, 0, HIP + 0.1), (0, 0, CHEST), "Bassin")
for side, sx in (("G", 1), ("D", -1)):
    bone("Cuisse_" + side, (sx * LEG_X, 0, HIP), (sx * LEG_X, 0, KNEE), "Bassin")
    bone("Tibia_" + side, (sx * LEG_X, 0, KNEE), (sx * LEG_X, 0, ANKLE), "Cuisse_" + side)
bpy.ops.object.mode_set(mode="OBJECT")

# ------------------------------------------------------------------ poids (calcules a la main)
def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


groups = {n: body.vertex_groups.new(name=n) for n in ("Bassin", "Buste", "Cuisse_G", "Cuisse_D", "Tibia_G", "Tibia_D")}
for v in body.data.vertices:
    x, z = v.co.x, v.co.z
    leg = smooth(HIP + 0.04, HIP - 0.12, z)        # 1 sous les hanches, 0 au-dessus
    left = smooth(-0.035, 0.035, x)                  # transition douce au milieu du tablier
    shin = smooth(KNEE + 0.06, KNEE - 0.06, z)
    upper = 1.0 - leg
    chest = smooth(HIP + 0.05, CHEST, z) * upper
    w = {
        "Bassin": upper - chest, "Buste": chest,
        "Cuisse_G": leg * left * (1 - shin), "Tibia_G": leg * left * shin,
        "Cuisse_D": leg * (1 - left) * (1 - shin), "Tibia_D": leg * (1 - left) * shin,
    }
    for n, val in w.items():
        if val > 1e-4:
            groups[n].add([v.index], val, "REPLACE")
body.parent = arm
mod = body.modifiers.new("Squelette", "ARMATURE")
mod.object = arm

# ------------------------------------------------------------------ animations
arm.animation_data_create()
pb = arm.pose.bones
for p in pb:
    p.rotation_mode = "XYZ"


def key_all(frame):
    for p in pb:
        p.keyframe_insert("rotation_euler", frame=frame)
        p.keyframe_insert("location", frame=frame)


def reset_pose():
    for p in pb:
        p.rotation_euler = (0, 0, 0)
        p.location = (0, 0, 0)


def make_action(name, frames, pose_fn):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for f in frames:
        reset_pose()
        pose_fn(f)
        key_all(f)
    # boucle parfaite
    for fc in getattr(act, "fcurves", []):
        for k in fc.keyframe_points:
            k.interpolation = "BEZIER"
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, int(frames[0]), act)
    arm.animation_data.action = None
    return act


CYCLE = 24  # 1 s par cycle de deux pas


def walk(f):
    ph = 2 * math.pi * f / CYCLE
    swing = math.radians(22)
    for side, sgn in (("G", 1), ("D", -1)):
        a = math.sin(ph) * sgn
        pb["Cuisse_" + side].rotation_euler.x = a * swing
        # le genou plie quand la jambe revient vers l'avant
        bend = max(0.0, math.cos(ph) * sgn) * math.radians(28)
        pb["Tibia_" + side].rotation_euler.x = -bend
    pb["Racine"].location.y = abs(math.sin(ph)) * 0.025   # leger rebond (axe Y de l'os racine = vertical)
    pb["Bassin"].rotation_euler.y = math.sin(ph) * math.radians(4)
    pb["Buste"].rotation_euler.y = -math.sin(ph) * math.radians(5)
    pb["Buste"].rotation_euler.x = math.radians(3)


def idle(f):
    ph = 2 * math.pi * f / 72
    pb["Buste"].rotation_euler.x = math.sin(ph) * math.radians(1.2)
    pb["Buste"].rotation_euler.y = math.sin(ph * 0.5) * math.radians(1.5)
    pb["Bassin"].rotation_euler.y = math.sin(ph * 0.5 + 1) * math.radians(1.0)


make_action("Marche", list(range(0, CYCLE + 1, 2)), walk)
make_action("Repos", list(range(0, 73, 6)), idle)

# ------------------------------------------------------------------ export
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
body.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=False,
                          export_animations=True, export_animation_mode="NLA_TRACKS",
                          export_image_format="JPEG", export_jpeg_quality=85)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "models", "blend", "sommelier.blend"))

# apercu : 4 poses de la marche
if "--apercu" in os.sys.argv:
    arm.animation_data.action = bpy.data.actions["Marche"]
    for t in arm.animation_data.nla_tracks:
        t.mute = True
    w = bpy.data.worlds.new("W"); scene.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.6, 0.6, 0.6, 1)
    cam = bpy.data.objects.new("C", bpy.data.cameras.new("C")); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = 2.0
    cam.location = (3.5, -0.6, 0.9); cam.rotation_euler = (Vector((0, 0, 0.9)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 300, 420
    for f in (0, 6, 12, 18):
        scene.frame_set(f)
        scene.render.filepath = os.path.join(os.environ.get("APERCU_DIR", ROOT), f"pnj_marche_{f:02d}.png")
        bpy.ops.render.render(write_still=True)
print("OK pnj")
