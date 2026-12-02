# Olivier, le sommelier : personnage 3D reconstruit a partir d'une planche de vues (face, profil, dos).
#  1. detourage des vues sur fond gris
#  2. sculpture par silhouettes : on garde les voxels qui tombent dans la silhouette de face ET de profil
#     (sections arrondies en super-ellipse), puis remaillage + lissage + allegement
#  3. texture : projection des vues face / dos / profils selon l'orientation de la surface, cuite en une image
#  4. squelette (jambes, bras, buste) + animations "Marche" / "Repos" ; export GLB
# Usage : blender -b --factory-startup -P construire_olivier.py [-- --apercu]
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
DIR = os.path.join(ROOT, "models", "pnj", "olivier")
SHEET = os.path.join(DIR, "planche.webp")
OUT = os.path.join(ROOT, "models", "pnj", "olivier.glb")
HEIGHT, VOX = 1.78, 0.006

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene; scene.render.fps = 24

# ------------------------------------------------------------------ 1. detourage
sheet = bpy.data.images.load(SHEET)
W, H = sheet.size
pix = np.array(sheet.pixels[:], np.float32).reshape(H, W, 4)[::-1][..., :3]
bgc = np.median(np.concatenate([pix[:, :12], pix[:, -12:]], 1), axis=1, keepdims=True)
# la veste noire est eclairee : elle n'est que ~0.05 plus sombre que le fond (bruit du fond < 0.02)
lum = pix.mean(-1); lum_s = lum.copy()
for d in ((1, 0), (-1, 0), (0, 1), (0, -1)): lum_s += np.roll(lum, d, axis=(0, 1))
lum_s /= 5
full = ((bgc.mean(-1) - lum_s) > 0.028) | (np.abs(pix - bgc).max(-1) > 0.06)

def shift(a, dy, dx):
    o = np.zeros_like(a); H_, W_ = a.shape
    o[max(dy, 0):H_ + min(dy, 0), max(dx, 0):W_ + min(dx, 0)] = a[max(-dy, 0):H_ + min(-dy, 0), max(-dx, 0):W_ + min(-dx, 0)]
    return o
def close(m, n=2):
    for _ in range(n):
        g = m.copy()
        for d in ((1, 0), (-1, 0), (0, 1), (0, -1)): g |= shift(m, *d)
        m = g
    for _ in range(n):
        g = m.copy()
        for d in ((1, 0), (-1, 0), (0, 1), (0, -1)): g &= shift(m, *d)
        m = g
    return m
def fill_holes(m):
    bg = ~m; reach = np.zeros_like(bg); reach[0] = bg[0]; reach[-1] = bg[-1]; reach[:, 0] |= bg[:, 0]; reach[:, -1] |= bg[:, -1]
    for _ in range(3000):
        n = reach.copy()
        for d in ((1, 0), (-1, 0), (0, 1), (0, -1)): n |= shift(reach, *d)
        n &= bg
        if (n == reach).all(): break
        reach = n
    return ~reach

occ = full.sum(0) > 3
panels, s0 = [], None
for x, o in enumerate(occ):
    if o and s0 is None: s0 = x
    if not o and s0 is not None:
        if x - s0 > 20: panels.append((s0, x))
        s0 = None
FRONT, SIDE, BACK = panels[0], panels[1], panels[2]

class View:
    def __init__(self, cols, pad=6):
        a, b = cols; self.c0 = a - pad
        self.mask = fill_holes(close(full[:, a - pad:b + pad].copy(), 3))
        rows = np.where(self.mask.sum(1) > 2)[0]; top, bot = rows.min(), rows.max()
        foot = slice(bot - int(0.03 * (bot - top)), bot + 1)
        dark = (bgc[foot].mean(-1) - lum_s[foot, a - pad:b + pad]) > 0.085
        self.mask[foot] &= dark
        rows = np.where(self.mask.sum(1) > 2)[0]; self.top, self.bot = rows.min(), rows.max()
        self.S = HEIGHT / (self.bot - self.top + 1)
        ref = self.mask[self.top + int(0.32 * (self.bot - self.top)): self.top + int(0.5 * (self.bot - self.top))]
        cs = np.where(ref.any(0))[0]
        # centre : milieu de la tete (fiable pour face/dos) ; pour le profil, milieu du torse
        head = self.mask[self.top + 15: self.top + int(0.08 * (self.bot - self.top))]
        hc = np.where(head.any(0))[0]
        self.cx_head = (hc.min() + hc.max()) / 2
        self.cx_torso = (cs.min() + cs.max()) / 2
    def row(self, z): return int(round(self.top + (HEIGHT - z) / self.S))
    def runs(self, z):
        r = self.row(z)
        if r < self.top or r > self.bot: return []
        line = self.mask[r]; out, s = [], None
        for i, v in enumerate(line):
            if v and s is None: s = i
            if not v and s is not None: out.append((s, i - 1)); s = None
        if s is not None: out.append((s, len(line) - 1))
        return [(a, b) for a, b in out if b - a >= 2]

vf, vs, vb = View(FRONT), View(SIDE), View(BACK)
cxf, cys, cxb = vf.cx_head, vs.cx_torso, vb.cx_head
def runs_m(view, z, cx): return [((a - cx) * view.S, (b - cx) * view.S) for a, b in view.runs(z)]
ARMPIT = next(z for z in np.arange(1.45, 1.0, -0.005) if len(runs_m(vf, z, cxf)) >= 3)
TORSO = [r for r in runs_m(vf, ARMPIT - 0.01, cxf) if r[0] < 0 < r[1]][0]      # largeur du torse sous les bras
SHOULDER_TOP = ARMPIT + 0.26

# ------------------------------------------------------------------ 2. sculpture par silhouettes
xs = np.arange(-0.48, 0.48, VOX); ys = np.arange(-0.34, 0.34, VOX); zs = np.arange(0.0, HEIGHT + VOX, VOX)
X, Y = np.meshgrid(xs, ys, indexing="ij")
V = np.zeros((len(xs), len(ys), len(zs)), bool)
P = 2.6                                     # super-ellipse : entre ellipse (2) et rectangle
for k, z in enumerate(zs):
    occz = np.zeros(X.shape, bool)
    if z < 0.115:
        # chaussures modelisees : largeur prise aux chevilles, profil de soulier (le bout avance pres du sol)
        if z < 0.004: continue
        t = z / 0.115
        for (a, b) in vf.runs(0.12):
            x0, x1 = (a - cxf) * vf.S - 0.012, (b - cxf) * vf.S + 0.012
            xc, hx = (x0 + x1) / 2, (x1 - x0) / 2 * (0.82 + 0.18 * (1 - t))
            ytoe, yheel = -0.125 - 0.06 * (1 - t) ** 1.5 if t < 0.85 else -0.06, 0.105
            yc, hy = (ytoe + yheel) / 2, (yheel - ytoe) / 2
            occz |= (np.abs((X - xc) / hx) ** 3 + np.abs((Y - yc) / hy) ** 3) <= 1.0
        V[:, :, k] = occz
        continue
    fr = vf.runs(z); sr = vs.runs(z)
    if not fr or not sr: continue
    parts = []
    for (a, b) in fr:
        x0, x1 = (a - cxf) * vf.S, (b - cxf) * vf.S
        if ARMPIT <= z <= SHOULDER_TOP and x0 < 0 < x1 and (x0 < TORSO[0] - 0.02 or x1 > TORSO[1] + 0.02):
            # au niveau des epaules : torse au centre + haut des bras arrondis de chaque cote
            k_ = (z - ARMPIT) / (SHOULDER_TOP - ARMPIT); t0, t1 = TORSO[0] - 0.01 - 0.03 * k_, TORSO[1] + 0.01 + 0.03 * k_
            parts += [(x0, min(t0 + 0.03, x1), 'membre'), (t0, t1, 'torse'), (max(t1 - 0.03, x0), x1, 'membre')]
        else:
            parts.append((x0, x1, 'torse' if x0 < 0 < x1 else ('membre' if len(fr) >= 3 else 'jambe')))
    for (x0, x1, kind) in parts:
        if x1 - x0 < 0.004: continue
        xc, hx = (x0 + x1) / 2, (x1 - x0) / 2 + VOX * 0.5
        limb = kind == 'membre'                        # bras et mains : section ronde
        for (c, d) in sr:
            # profil : le personnage regarde vers la droite de l'image = -Y
            y0, y1 = -(d - cys) * vs.S, -(c - cys) * vs.S
            yc, hy = (y0 + y1) / 2, (y1 - y0) / 2 + VOX * 0.5
            if limb:                              # bras / mains : section ronde, pas l'epaisseur du torse
                hy = min(hy, hx * 1.15); yc = yc * 0.3 + 0.01
            occz |= (np.abs((X - xc) / hx) ** P + np.abs((Y - yc) / hy) ** P) <= 1.0
    V[:, :, k] = occz
print("voxels", int(V.sum()))

# surface des voxels -> maillage (faces entre plein et vide)
nx, ny, nz = V.shape
def vid(i, j, k): return (i * (ny + 1) + j) * (nz + 1) + k
quads = []
Vp = np.pad(V, 1)
for axis in range(3):
    a = Vp[1:-1, 1:-1, 1:-1]
    for sgn in (1, -1):
        nb = np.roll(Vp, -sgn, axis=axis)[1:-1, 1:-1, 1:-1]
        I, J, K = np.nonzero(a & ~nb)
        o = 1 if sgn > 0 else 0
        if axis == 0: c = [(I + o, J, K), (I + o, J + 1, K), (I + o, J + 1, K + 1), (I + o, J, K + 1)]
        if axis == 1: c = [(I, J + o, K), (I, J + o, K + 1), (I + 1, J + o, K + 1), (I + 1, J + o, K)]
        if axis == 2: c = [(I, J, K + o), (I + 1, J, K + o), (I + 1, J + 1, K + o), (I, J + 1, K + o)]
        q = np.stack([vid(*cc) for cc in c], 1)
        if sgn < 0: q = q[:, ::-1]
        quads.append(q)
quads = np.concatenate(quads)
used, inv = np.unique(quads, return_inverse=True)
inv = inv.reshape(quads.shape)
ii = used // ((ny + 1) * (nz + 1)); jj = (used // (nz + 1)) % (ny + 1); kk = used % (nz + 1)
verts = np.stack([xs[0] + ii * VOX - VOX / 2, ys[0] + jj * VOX - VOX / 2, kk * VOX - VOX / 2], 1)
me = bpy.data.meshes.new("Olivier"); me.from_pydata(verts.tolist(), [], inv.tolist())
body = bpy.data.objects.new("Olivier", me); scene.collection.objects.link(body)
bpy.context.view_layer.objects.active = body; body.select_set(True)
for name, kind, cfg in (("Remaillage", "REMESH", dict(mode="VOXEL", voxel_size=0.0065)),
                        ("Lissage", "SMOOTH", dict(factor=0.9, iterations=14)),
                        ("Allegement", "DECIMATE", dict(ratio=0.22))):
    m = body.modifiers.new(name, kind)
    for k_, v_ in cfg.items(): setattr(m, k_, v_)
    bpy.ops.object.modifier_apply(modifier=m.name)
bpy.ops.object.shade_smooth()
print("sommets", len(body.data.vertices), "faces", len(body.data.polygons))

# ------------------------------------------------------------------ 3. texture projetee puis cuite
def uv_of(view, u, z):            # pixel (colonne locale, ligne) -> UV dans la planche
    col = view.c0 + u; row = view.top + (HEIGHT - z) / view.S
    return (col / W, 1 - row / H)
mesh = body.data
uvs = {n: mesh.uv_layers.new(name=n) for n in ("proj_face", "proj_dos", "proj_droit", "proj_gauche")}
for loop in mesh.loops:
    v = mesh.vertices[loop.vertex_index].co
    uvs["proj_face"].data[loop.index].uv = uv_of(vf, v.x / vf.S + cxf, v.z)
    uvs["proj_dos"].data[loop.index].uv = uv_of(vb, -v.x / vb.S + cxb, v.z)
    uvs["proj_droit"].data[loop.index].uv = uv_of(vs, -v.y / vs.S + cys, v.z)      # cote droit (-X) = vue de profil
    uvs["proj_gauche"].data[loop.index].uv = uv_of(vs, -v.y / vs.S + cys, v.z)     # cote gauche : meme vue (symetrie)
bake_uv = mesh.uv_layers.new(name="UVMap")
mesh.uv_layers.active = bake_uv
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
bpy.ops.object.mode_set(mode="OBJECT")

bake_img = bpy.data.images.new("olivier_texture", 2048, 2048)
mat = bpy.data.materials.new("Olivier"); mat.use_nodes = True
nt = mat.node_tree; N = nt.nodes; Lk = nt.links
for n in list(N): N.remove(n)
out = N.new("ShaderNodeOutputMaterial"); emit = N.new("ShaderNodeEmission"); Lk.new(emit.outputs[0], out.inputs["Surface"])
geo = N.new("ShaderNodeNewGeometry"); sep = N.new("ShaderNodeSeparateXYZ"); Lk.new(geo.outputs["Normal"], sep.inputs[0])
def math_node(op, a, b=None, val=None):
    m = N.new("ShaderNodeMath"); m.operation = op
    Lk.new(a, m.inputs[0]) if not isinstance(a, float) else setattr(m.inputs[0], "default_value", a)
    if b is not None: Lk.new(b, m.inputs[1])
    if val is not None: m.inputs[1].default_value = val
    return m.outputs[0]
def weight(comp, sign):           # max(0, sign*n)^4
    s_ = math_node("MULTIPLY", sep.outputs[comp], val=sign)
    return math_node("POWER", math_node("MAXIMUM", s_, val=0.0), val=9.0)
w = {"proj_face": weight("Y", -1), "proj_dos": weight("Y", 1), "proj_droit": weight("X", -1), "proj_gauche": weight("X", 1)}
pos = N.new("ShaderNodeSeparateXYZ"); Lk.new(geo.outputs["Position"], pos.inputs[0])
head_m = math_node("GREATER_THAN", pos.outputs["Z"], val=1.5)
front_half = math_node("MINIMUM", math_node("MAXIMUM", math_node("MULTIPLY", math_node("ADD", pos.outputs["Y"], val=-0.025), val=-30.0), val=0.0), val=1.0)
kill = math_node("MULTIPLY", head_m, front_half)                     # 1 = avant de la tete
keep = math_node("SUBTRACT", 1.0, kill)
for side_ in ("proj_droit", "proj_gauche"): w[side_] = math_node("MULTIPLY", w[side_], keep)
w["proj_face"] = math_node("ADD", w["proj_face"], math_node("MULTIPLY", kill, val=0.05))
total = math_node("ADD", math_node("ADD", w["proj_face"], w["proj_dos"]), math_node("ADD", w["proj_droit"], w["proj_gauche"]))
total = math_node("ADD", total, val=1e-4)
acc = None
for name, wt in w.items():
    uvn = N.new("ShaderNodeUVMap"); uvn.uv_map = name
    tex = N.new("ShaderNodeTexImage"); tex.image = sheet; tex.extension = "EXTEND"; Lk.new(uvn.outputs[0], tex.inputs[0])
    nw = math_node("DIVIDE", wt, total)
    mix = N.new("ShaderNodeVectorMath"); mix.operation = "SCALE"; Lk.new(tex.outputs["Color"], mix.inputs[0]); Lk.new(nw, mix.inputs["Scale"])
    if acc is None: acc = mix.outputs[0]
    else:
        add = N.new("ShaderNodeVectorMath"); add.operation = "ADD"; Lk.new(acc, add.inputs[0]); Lk.new(mix.outputs[0], add.inputs[1]); acc = add.outputs[0]
Lk.new(acc, emit.inputs["Color"])
target = N.new("ShaderNodeTexImage"); target.image = bake_img; N.active = target; target.select = True
body.data.materials.append(mat)
scene.render.engine = "CYCLES"; scene.cycles.samples = 1; scene.cycles.device = "CPU"
scene.render.bake.margin = 6
bpy.ops.object.bake(type="EMIT")
bake_img.filepath_raw = os.path.join(DIR, "olivier_texture.png"); bake_img.file_format = "PNG"; bake_img.save()
# materiau final : texture cuite
for n in list(N): N.remove(n)
out = N.new("ShaderNodeOutputMaterial"); bsdf = N.new("ShaderNodeBsdfPrincipled"); Lk.new(bsdf.outputs[0], out.inputs["Surface"])
tex = N.new("ShaderNodeTexImage"); tex.image = bake_img; Lk.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.62
for n in list(uvs): mesh.uv_layers.remove(mesh.uv_layers[n])

# ------------------------------------------------------------------ 4. squelette
def runs_x(view, z, cx):      # parties de la vue de face a la hauteur z, en metres
    return [((a - cx) * view.S, (b - cx) * view.S) for a, b in view.runs(z)]
# entrejambe : premiere hauteur (en descendant depuis la ceinture) ou le centre est vide
crotch = next(z for z in np.arange(1.0, 0.4, -0.005) if not any(x0 < 0 < x1 for x0, x1 in runs_x(vf, z, cxf)))
# aisselles : premiere hauteur (en descendant) avec 3 morceaux (bras / torse / bras)
armpit = next(z for z in np.arange(1.45, 1.0, -0.005) if len(runs_x(vf, z, cxf)) >= 3)
legs_r = runs_x(vf, crotch - 0.12, cxf)
leg_x = [(a + b) / 2 for a, b in legs_r[:2]] if len(legs_r) >= 2 else [-0.09, 0.09]
torso = [r for r in runs_x(vf, armpit, cxf) if r[0] < 0 < r[1]][0]
HIP, KNEE, ANKLE = crotch + 0.07, (crotch + 0.07 + 0.09) / 2, 0.09
SH_Z = armpit + 0.08
sh_x = [torso[0] + 0.03, torso[1] - 0.03]
arm_r = [r for r in runs_x(vf, armpit - 0.25, cxf) if not (r[0] < 0 < r[1])]
hand_z = max(0.6, armpit - 0.62)
print("entrejambe", round(crotch, 3), "aisselles", round(armpit, 3), "jambes", [round(v, 3) for v in leg_x])

arm_data = bpy.data.armatures.new("Squelette"); arm = bpy.data.objects.new("Squelette", arm_data); scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="EDIT"); eb = arm_data.edit_bones
def bone(n, h, t, p=None):
    b = eb.new(n); b.head, b.tail, b.roll = Vector(h), Vector(t), 0
    if p: b.parent = eb[p]
bone("Racine", (0, 0, 0), (0, 0, 0.2)); bone("Bassin", (0, 0, HIP), (0, 0, HIP + 0.1), "Racine")
bone("Buste", (0, 0, HIP + 0.1), (0, 0, SH_Z), "Bassin"); bone("Tete", (0, 0, SH_Z + 0.05), (0, 0, HEIGHT), "Buste")
for side, x, sx in (("D", leg_x[0], sh_x[0]), ("G", leg_x[1], sh_x[1])):
    bone("Cuisse_" + side, (x, 0, HIP), (x, 0, KNEE), "Bassin"); bone("Tibia_" + side, (x, 0, KNEE), (x, 0, ANKLE), "Cuisse_" + side)
    hx = sx + (-0.16 if side == "D" else 0.16)
    bone("Bras_" + side, (sx, 0, SH_Z), (hx, 0, hand_z), "Buste")
bpy.ops.object.mode_set(mode="OBJECT")

def sm(e0, e1, v): t = max(0.0, min(1.0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t)
G_ = {n: body.vertex_groups.new(name=n) for n in ("Bassin", "Buste", "Tete", "Cuisse_D", "Cuisse_G", "Tibia_D", "Tibia_G", "Bras_D", "Bras_G")}
mid = (leg_x[0] + leg_x[1]) / 2
for v in body.data.vertices:
    x, z = v.co.x, v.co.z
    # bras : hors du torse (vue de face) sous l'epaule
    arm_w, arm_side = 0.0, None
    if z < SH_Z + 0.02 and z > crotch - 0.25 and (z > HIP + 0.1 or abs(x) > 0.215):   # sous la taille : seule la main suit le bras
        tr = [TORSO]
        if tr:
            t0, t1 = tr[0]
            if x < t0 + 0.01: arm_side, arm_w = "D", sm(t0 + 0.04, t0 - 0.01, x)
            elif x > t1 - 0.01: arm_side, arm_w = "G", sm(t1 - 0.04, t1 + 0.01, x)
        arm_w *= sm(SH_Z + 0.02, armpit - 0.02, z)
        if z < HIP + 0.1: arm_w *= sm(0.215, 0.235, abs(x))
    leg = sm(HIP + 0.03, crotch - 0.03, z) * (1 - arm_w)
    right = 1 - sm(mid - 0.03, mid + 0.03, x)
    shin = sm(KNEE + 0.06, KNEE - 0.06, z)
    head = sm(SH_Z + 0.02, SH_Z + 0.1, z)
    rest = max(0.0, 1 - leg - arm_w)
    chest = sm(HIP + 0.05, SH_Z, z) * rest
    ws = {"Bassin": rest - chest, "Buste": chest * (1 - head), "Tete": chest * head,
          "Cuisse_D": leg * right * (1 - shin), "Tibia_D": leg * right * shin, "Cuisse_G": leg * (1 - right) * (1 - shin), "Tibia_G": leg * (1 - right) * shin}
    if arm_side: ws["Bras_" + arm_side] = arm_w
    for n, wv in ws.items():
        if wv > 1e-4: G_[n].add([v.index], wv, "REPLACE")
body.parent = arm; mdf = body.modifiers.new("Squelette", "ARMATURE"); mdf.object = arm

# ------------------------------------------------------------------ animations (rotations exprimees dans le repere du monde)
arm.animation_data_create(); pb = arm.pose.bones
for p in pb: p.rotation_mode = "QUATERNION"
def rot(name, axis, deg):
    rest = arm.data.bones[name].matrix_local.to_3x3()
    R = Matrix.Rotation(math.radians(deg), 3, axis)
    q = (rest.inverted() @ R @ rest).to_quaternion()
    pb[name].rotation_quaternion = pb[name].rotation_quaternion @ q
def make_action(name, frames, fn):
    act = bpy.data.actions.new(name); act.use_fake_user = True; arm.animation_data.action = act
    for f in frames:
        for p in pb: p.rotation_quaternion = (1, 0, 0, 0); p.location = (0, 0, 0)
        fn(f)
        for p in pb: p.keyframe_insert("rotation_quaternion", frame=f); p.keyframe_insert("location", frame=f)
    tr = arm.animation_data.nla_tracks.new(); tr.name = name; tr.strips.new(name, int(frames[0]), act)
    arm.animation_data.action = None
def arms_relaxed():          # la planche est en pose "A" : on rapproche les bras du corps
    rot("Bras_D", "Y", -9); rot("Bras_G", "Y", 9)
def walk(f):
    ph = 2 * math.pi * f / 24
    for side, sg in (("G", 1), ("D", -1)):
        rot("Cuisse_" + side, "X", math.sin(ph) * sg * 24)
        rot("Tibia_" + side, "X", -max(0.0, math.cos(ph) * sg) * 30)
    arms_relaxed()
    rot("Bras_G", "X", -math.sin(ph) * 16); rot("Bras_D", "X", math.sin(ph) * 16)
    pb["Racine"].location.y = abs(math.sin(ph)) * 0.022
    rot("Buste", "Z", math.sin(ph) * 4); rot("Bassin", "Z", -math.sin(ph) * 3)
def idle(f):
    ph = 2 * math.pi * f / 72
    arms_relaxed()
    rot("Buste", "X", math.sin(ph) * 1.0); rot("Tete", "Z", math.sin(ph * 0.5) * 4); rot("Tete", "X", math.sin(ph) * 1.5)
    rot("Bras_D", "X", math.sin(ph) * 2); rot("Bras_G", "X", math.sin(ph + 1) * 2)
make_action("Marche", list(range(0, 25, 2)), walk)
make_action("Repos", list(range(0, 73, 6)), idle)

bpy.ops.object.select_all(action="DESELECT"); arm.select_set(True); body.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=False, export_animations=True,
                          export_animation_mode="NLA_TRACKS", export_image_format="JPEG", export_jpeg_quality=88)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "models", "blend", "olivier.blend"))
print("OK olivier")

# ------------------------------------------------------------------ apercu
if "--apercu" in sys.argv:
    wld = bpy.data.worlds.new("W"); scene.world = wld; wld.use_nodes = True
    wld.node_tree.nodes["Background"].inputs["Color"].default_value = (0.25, 0.24, 0.23, 1)
    for n, loc, e in (("K", (-1.5, -2.5, 2.5), 450), ("F", (1.8, -1.5, 1.5), 200), ("R", (0, 2.5, 2.5), 250)):
        ld = bpy.data.lights.new(n, "AREA"); ld.size = 2; ld.energy = e; lo = bpy.data.objects.new(n, ld); lo.location = loc
        scene.collection.objects.link(lo); lo.rotation_euler = (Vector((0, 0, 1)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cam = bpy.data.objects.new("C", bpy.data.cameras.new("C")); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = 2.0
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 360, 640
    arm.animation_data.action = bpy.data.actions["Repos"]
    for t in arm.animation_data.nla_tracks: t.mute = True
    for name, ang, act, fr in (("face", 0, "Repos", 0), ("trois_quarts", 40, "Repos", 0), ("profil", 90, "Repos", 0), ("dos", 180, "Repos", 0), ("marche", 70, "Marche", 6)):
        arm.animation_data.action = bpy.data.actions[act]; scene.frame_set(fr)
        a = math.radians(ang); cam.location = (3 * math.sin(a), -3 * math.cos(a), 0.95)
        cam.rotation_euler = (Vector((0, 0, 0.95)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(os.environ.get("APERCU_DIR", DIR), f"olivier_{name}.png"); bpy.ops.render.render(write_still=True)
