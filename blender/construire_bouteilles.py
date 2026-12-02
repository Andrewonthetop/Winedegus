# Construit toutes les bouteilles et les verres du musee, exporte en GLB et fait un rendu de la collection.
# Usage : blender -b --factory-startup -P construire_bouteilles.py
#   models/bouteilles/<id>.glb      bouteille detaillee (verre, vin, capsule en 2 pieces, bouchon, etiquette)
#   models/bouteilles/<id>_lod.glb  version legere pour les casiers
#   models/verres/<type>.glb        verres a vin
#   models/blend/<id>.blend         fichier Blender de chaque bouteille
import bpy, bmesh, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from formes import FORMES, smooth_profile, glass_profile, label_profile

ROOT = os.path.abspath(os.path.join(HERE, ".."))
DATA = json.load(open(os.path.join(ROOT, "data", "bouteilles.json"), encoding="utf-8"))
TEX = os.path.join(HERE, "textures")
OUT_B = os.path.join(ROOT, "models", "bouteilles")
OUT_V = os.path.join(ROOT, "models", "verres")
OUT_BL = os.path.join(ROOT, "models", "blend")
for d in (OUT_B, OUT_V, OUT_BL):
    os.makedirs(d, exist_ok=True)


def hexc(h, a=1.0):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]  # sRGB -> lineaire
    return (*c, a)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0  # pas de fichiers .blend1
    return bpy.context.scene


def lathe(scene, name, profile, segs=128, arc=2 * math.pi, start=0.0, closed=True):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    lens = [0.0]
    for a, b in zip(profile, profile[1:]):
        lens.append(lens[-1] + math.dist(a, b))
    total = lens[-1] or 1.0
    cols = segs if closed else segs + 1
    rings = [[bm.verts.new((r * math.cos(start + arc * j / segs), r * math.sin(start + arc * j / segs), z))
              for j in range(cols)] for (r, z) in profile]
    for i in range(len(profile) - 1):
        for j in range(segs):
            j2 = (j + 1) % cols
            f = bm.faces.new((rings[i][j], rings[i][j2], rings[i + 1][j2], rings[i + 1][j]))
            us, vs = (j / segs, (j + 1) / segs), (lens[i] / total, lens[i + 1] / total)
            for loop, uvv in zip(f.loops, ((us[0], vs[0]), (us[1], vs[0]), (us[1], vs[1]), (us[0], vs[1]))):
                loop[uv].uv = uvv
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def solidify(ob, th, offset=-1.0):
    m = ob.modifiers.new("Epaisseur", "SOLIDIFY")
    m.thickness, m.offset, m.use_even_offset = th, offset, True


def material(name, color=(1, 1, 1, 1), rough=0.5, metal=0.0, transmission=0.0, ior=1.45, image=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    b = mat.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Transmission Weight"].default_value = transmission
    b.inputs["IOR"].default_value = ior
    if image:
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(image)
        img.pack()
        tex.image = img
        mat.node_tree.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    return mat


def wine_profile(prof, fill, off):
    """Le vin suit l'interieur du verre (decale jusqu'au milieu de la paroi) et s'arrete au niveau de remplissage."""
    out = []
    for i, (r, z) in enumerate(prof):
        a, c = prof[max(i - 1, 0)], prof[min(i + 1, len(prof) - 1)]
        tr, tz = c[0] - a[0], c[1] - a[1]
        l = math.hypot(tr, tz) or 1.0
        nr, nz = tz / l, -tr / l
        p = (max(r - nr * off, 0.0), z - nz * off)
        if out and p[1] > fill:
            q = out[-1]
            t = (fill - q[1]) / (p[1] - q[1])
            out.append((q[0] + (p[0] - q[0]) * t, fill))
            break
        out.append(p)
    out.append((0.0, fill))
    return out


def export(objs, path, images="JPEG"):
    """Textures en JPEG (5 a 10x plus legeres que PNG). images="NONE" : la version LOD reprend celles de la bouteille detaillee."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True,
                              export_image_format=images, export_jpeg_quality=85)


def build_bottle(b, lod=False):
    scene = reset()
    f = FORMES[b["forme"]]
    segs = 14 if lod else 72   # 72 segments : invisible a l'oeil meme de pres
    n = 1 if lod else 4        # version casier : profil brut, tres legere
    prof = glass_profile(b["forme"], n)
    objs = []

    glass = lathe(scene, "Verre", prof, segs)
    if not lod:
        solidify(glass, f["epaisseur"])
        glass.data.materials.append(material("Verre_Bouteille", hexc(b["verreCouleur"]), 0.04, 0, 1.0, 1.52))
    else:
        glass.data.materials.append(material("Verre_LOD", hexc(b["lodCouleur"]), 0.12))
    objs.append(glass)

    if not lod:
        wine = lathe(scene, "Vin", wine_profile(prof, f["remplissage"], f["epaisseur"] / 2), 48)
        wine.data.materials.append(material("Vin", hexc(b["vin"]), 0.03, 0, 1.0, 1.34))
        objs.append(wine)

    capmat = material("Capsule_Metal", hexc(b["capsule"]), 0.3, b["capsuleMetal"])
    cap_prof = smooth_profile(f["capsule"], 2 if lod else 4)
    top = [p for p in cap_prof if p[1] >= f["coupe"]]
    skirt = [p for p in cap_prof if p[1] <= f["coupe"]]
    for name, part in (("Capsule", skirt), ("Capsule_Haut", top)):
        ob = lathe(scene, name, part[::-1], segs)  # profil remis dans le sens montant
        if not lod:
            solidify(ob, 0.0004, 1.0)
        ob.data.materials.append(capmat)
        objs.append(ob)

    if not lod:
        cork = lathe(scene, "Bouchon", f["bouchon"], 40)
        cork.data.materials.append(material("Liege", rough=0.9, image=os.path.join(TEX, f"bouchon_{b['id']}.png")))
        objs.append(cork)

    arc = math.radians(f["etiquette"][2])
    label = lathe(scene, "Etiquette", label_profile(b["forme"]), 12 if lod else 64, arc=arc,
                  start=-math.pi / 2 - arc / 2, closed=False)
    if not lod:
        solidify(label, 0.00012, 1.0)
    label.data.materials.append(material("Etiquette", rough=0.85, image=os.path.join(TEX, f"etiquette_{b['id']}.png")))
    objs.append(label)

    root = bpy.data.objects.new("Bouteille_" + b["id"], None)
    scene.collection.objects.link(root)
    for o in objs:
        o.parent = root
    if not lod:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_BL, b["id"] + ".blend"))
    export([root] + objs, os.path.join(OUT_B, b["id"] + ("_lod" if lod else "") + ".glb"), "NONE" if lod else "JPEG")


def build_glass(kind, g):
    scene = reset()
    prof = smooth_profile(g["outer"], 5) + smooth_profile(g["inner"], 5)
    ob = lathe(scene, "Verre_a_Vin", prof, 64)
    ob.data.materials.append(material("Verre_Cristal", (1, 1, 1, 1), 0.0, 0, 1.0, 1.5))
    export([ob], os.path.join(OUT_V, kind + ".glb"))


for b in DATA["bouteilles"]:
    build_bottle(b)
    build_bottle(b, lod=True)
    print("bouteille ok", b["id"])
for kind, g in DATA["verres"].items():
    build_glass(kind, g)
    print("verre ok", kind)

# ------------------------------------------------------------------ rendu de la collection
if "--no-render" not in sys.argv:
    scene = reset()
    n = len(DATA["bouteilles"])
    for i, b in enumerate(DATA["bouteilles"]):
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_B, b["id"] + ".glb"))
        for o in bpy.context.selected_objects:
            if o.parent is None:
                o.location.x = (i - (n - 1) / 2) * 0.105
    bpy.ops.mesh.primitive_plane_add(size=6)
    bpy.context.active_object.data.materials.append(material("Sol", (0.03, 0.02, 0.015, 1), 0.3))
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.015, 0.012, 0.01, 1)
    from mathutils import Vector
    for name, loc, size, e, col in (("Key", (-0.6, -1.4, 1.0), 1.2, 180, (1, 0.9, 0.78)),
                                     ("Rim", (0.8, 1.0, 0.8), 1.0, 120, (0.85, 0.9, 1)),
                                     ("Back", (0, 1.4, 0.3), 2.5, 60, (1, 0.92, 0.8))):
        ld = bpy.data.lights.new(name, "AREA")
        ld.size, ld.energy, ld.color = size, e, col
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        scene.collection.objects.link(lo)
        lo.rotation_euler = (Vector((0, 0, 0.15)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.lens = 55
    scene.collection.objects.link(cam)
    cam.location = (0, -2.25, 0.32)
    cam.rotation_euler = (Vector((0, 0, 0.16)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.cycles.transmission_bounces = 16
    scene.cycles.max_bounces = 16
    scene.render.resolution_x, scene.render.resolution_y = 1800, 640
    scene.render.filepath = os.path.join(ROOT, "models", "collection_blender.png")
    bpy.ops.render.render(write_still=True)
print("OK construire_bouteilles")
