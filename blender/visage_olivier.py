# Olivier : remplace le visage de la texture du modele genere par la photo models/pnj/olivier/photo_visage.webp
#  - la photo est calee sur la tete par 3 reperes (oeil gauche, oeil droit, bouche) : transformation affine
#  - projection de face, fondue sur les bords (ellipse adoucie + orientation de la surface) ; les cheveux 3D sont gardes
#  - les couleurs de la photo sont ajustees a celles de la peau du modele (moyenne / ecart-type par canal)
#  - le resultat est cuit dans la disposition UV d'origine -> models/pnj/olivier/texture_visage.png
# Ensuite : construire_olivier_tripo.py utilise automatiquement texture_visage.png si elle existe.
# Usage : blender -b --factory-startup -P visage_olivier.py
import bpy, os, numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get("MUSEE_ROOT") or os.path.abspath(os.path.join(HERE, ".."))
DIR = os.path.join(ROOT, "models", "pnj", "olivier")
SRC, PHOTO, OUT = (os.path.join(DIR, n) for n in ("personnage_brut.glb", "photo_visage.webp", "texture_visage.png"))

# Reperes, dans le repere du modele brut (il regarde +X ; Y = horizontale de l'image, Z = hauteur)
# et en pixels dans la photo.          (Y, Z) modele          (u, v) photo
REPERES = [((-0.0400, 0.7590), (525.0, 278.5)),   # oeil a gauche de l'image
           (( 0.0350, 0.7590), (630.0, 298.5)),   # oeil a droite de l'image
           ((-0.0025, 0.6925), (565.0, 395.0))]   # milieu de la bouche
# zone remplacee : ellipse (centre, demi-axes) en metres, bord adouci
CY, CZ, RY, RZ, FONDU = -0.002, 0.710, 0.070, 0.118, 0.30

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
body = [o for o in bpy.data.objects if o.type == "MESH"][0]
me = body.data; mw = body.matrix_world
mat = me.materials[0]; nt = mat.node_tree
color_img = next(n.image for n in nt.nodes if n.type == "TEX_IMAGE" and n.image and n.image.name.startswith("Color"))
W_, H_ = color_img.size

# ------------------------------------------------------------------ calage affine modele -> photo
A = np.array([[y, z, 1.0] for (y, z), _ in REPERES]); B = np.array([uv for _, uv in REPERES])
M = np.linalg.solve(A, B)                       # (3x2) : [u v] = [Y Z 1] @ M
photo = bpy.data.images.load(PHOTO); PW, PH = photo.size
ph = np.array(photo.pixels[:], np.float32).reshape(PH, PW, 4)       # ligne 0 = bas de l'image
def photo_uv(y, z):
    u, v = np.array([y, z, 1.0]) @ M
    return u / PW, 1.0 - v / PH

proj = me.uv_layers.new(name="proj")
base_uv = me.uv_layers["UVMap"] if "UVMap" in me.uv_layers else me.uv_layers[0]
co = np.array([(mw @ v.co)[:] for v in me.vertices])
for loop in me.loops:
    p = co[loop.vertex_index]; proj.data[loop.index].uv = photo_uv(p[1], p[2])

# ------------------------------------------------------------------ ajustement des couleurs (peau du visage)
tex = np.array(color_img.pixels[:], np.float32).reshape(H_, W_, 4)
a_s, b_s = [], []
for loop in me.loops:
    p = co[loop.vertex_index]
    if ((p[1] - CY) / RY) ** 2 + ((p[2] - CZ) / RZ) ** 2 < 0.55 and p[0] > 0:
        u, v = base_uv.data[loop.index].uv; a_s.append(tex[int(v * (H_ - 1)), int(u * (W_ - 1)), :3])
        u, v = proj.data[loop.index].uv
        if 0 <= u < 1 and 0 <= v < 1:
            px = ph[int(v * (PH - 1)), int(u * (PW - 1))]
            if px[3] > 0.5: b_s.append(px[:3])
a_s, b_s = np.array(a_s), np.array(b_s)
gain = a_s.std(0) / np.maximum(b_s.std(0), 1e-4); gain = 0.5 + 0.5 * gain     # on garde une partie du contraste de la photo
off = a_s.mean(0) - b_s.mean(0) * gain
print("peau modele", a_s.mean(0).round(3), "photo", b_s.mean(0).round(3), "gain", gain.round(3), "points", len(a_s), len(b_s))
# on garde surtout les teintes naturelles de la photo : seulement 30 % du rapprochement vers la peau du modele
K = 0.30
corr = ph.copy(); corr[..., :3] = np.clip(ph[..., :3] * (1 - K) + (ph[..., :3] * gain + off) * K, 0, 1)
pc = bpy.data.images.new("photo_corrigee", PW, PH, alpha=True); pc.pixels[:] = corr.ravel()

# ------------------------------------------------------------------ cuisson : texture d'origine + photo, melangees par un masque
bake = bpy.data.images.new("texture_visage", W_, H_)
N, L = nt.nodes, nt.links
saved = [(l.from_socket, l.to_socket) for l in L]
out = next(n for n in N if n.type == "OUTPUT_MATERIAL")
emit = N.new("ShaderNodeEmission"); L.new(emit.outputs[0], out.inputs["Surface"])
def uvtex(img, uvname, ext="CLIP"):
    u = N.new("ShaderNodeUVMap"); u.uv_map = uvname
    t = N.new("ShaderNodeTexImage"); t.image = img; t.extension = ext; L.new(u.outputs[0], t.inputs[0]); return t
t_base = uvtex(color_img, base_uv.name, "REPEAT"); t_ph = uvtex(pc, "proj")
def mnode(op, a, b=None, va=None, vb=None):
    m = N.new("ShaderNodeMath"); m.operation = op
    if a is not None: L.new(a, m.inputs[0])
    else: m.inputs[0].default_value = va
    if b is not None: L.new(b, m.inputs[1])
    elif vb is not None: m.inputs[1].default_value = vb
    return m.outputs[0]
geo = N.new("ShaderNodeNewGeometry"); pos = N.new("ShaderNodeSeparateXYZ"); L.new(geo.outputs["Position"], pos.inputs[0])
nor = N.new("ShaderNodeSeparateXYZ"); L.new(geo.outputs["Normal"], nor.inputs[0])
dy = mnode("DIVIDE", mnode("SUBTRACT", pos.outputs["Y"], vb=CY), vb=RY)
dz = mnode("DIVIDE", mnode("SUBTRACT", pos.outputs["Z"], vb=CZ), vb=RZ)
r2 = mnode("ADD", mnode("MULTIPLY", dy, dy), mnode("MULTIPLY", dz, dz))
ell = N.new("ShaderNodeMapRange"); L.new(mnode("SQRT", r2), ell.inputs["Value"])
ell.inputs["From Min"].default_value = 1.0 - FONDU; ell.inputs["From Max"].default_value = 1.0
ell.inputs["To Min"].default_value = 1.0; ell.inputs["To Max"].default_value = 0.0; ell.interpolation_type = "SMOOTHSTEP"
face = N.new("ShaderNodeMapRange"); L.new(nor.outputs["X"], face.inputs["Value"])      # surface tournee vers l'avant (+X)
face.inputs["From Min"].default_value = -0.40; face.inputs["From Max"].default_value = 0.05; face.interpolation_type = "SMOOTHSTEP"
mask = mnode("MULTIPLY", mnode("MULTIPLY", ell.outputs[0], face.outputs[0]), t_ph.outputs["Alpha"])
mix = N.new("ShaderNodeMix"); mix.data_type = "RGBA"
L.new(mask, mix.inputs["Factor"]); L.new(t_base.outputs["Color"], mix.inputs[6]); L.new(t_ph.outputs["Color"], mix.inputs[7])
L.new(mix.outputs[2], emit.inputs["Color"])
target = N.new("ShaderNodeTexImage"); target.image = bake; N.active = target; target.select = True
me.uv_layers.active = base_uv
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 1; sc.cycles.device = "CPU"; sc.render.bake.margin = 8
bpy.ops.object.select_all(action="DESELECT"); body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.bake(type="EMIT")
bake.filepath_raw = OUT; bake.file_format = "PNG"; bake.save()
print("OK visage", OUT)
