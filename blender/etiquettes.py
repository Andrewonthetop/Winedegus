# Genere les etiquettes et les textures de bouchon de toutes les bouteilles (Pillow).
# Usage : python etiquettes.py   -> ecrit blender/textures/etiquette_<id>.png et bouchon_<id>.png
import json, math, os, random, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from formes import label_ratio

DATA = json.load(open(os.path.join(HERE, "..", "data", "bouteilles.json"), encoding="utf-8"))
OUT = os.path.join(HERE, "textures")
os.makedirs(OUT, exist_ok=True)

FONTS = {
    "serif": ["C:/Windows/Fonts/georgia.ttf"], "serif_b": ["C:/Windows/Fonts/georgiab.ttf"],
    "serif_i": ["C:/Windows/Fonts/georgiai.ttf"],
    "moderne": ["C:/Windows/Fonts/segoeuil.ttf", "C:/Windows/Fonts/segoeui.ttf"],
    "moderne_b": ["C:/Windows/Fonts/segoeuisl.ttf", "C:/Windows/Fonts/segoeui.ttf"],
}


def font(kind, size):
    for n in FONTS[kind]:
        try:
            return ImageFont.truetype(n, int(size))
        except OSError:
            pass
    return ImageFont.load_default()


def hexc(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def paper(W, H, col, grain=9):
    img = Image.new("RGB", (W, H), col)
    noise = Image.effect_noise((W, H), 40).convert("L")
    img = Image.blend(img, Image.merge("RGB", [noise] * 3), grain / 255 * 2.2)
    return img.filter(ImageFilter.GaussianBlur(0.6))


# ------------------------------------------------------------------ emblemes (dessins au trait)
def emb_chateau(d, cx, cy, s, c):
    w = int(4 * s)
    d.rectangle([cx - 220 * s, cy - 40 * s, cx + 220 * s, cy + 90 * s], outline=c, width=w)
    for t in (-260, 220):
        d.rectangle([cx + t * s, cy - 100 * s, cx + (t + 40) * s, cy + 90 * s], outline=c, width=w)
        d.polygon([(cx + (t - 8) * s, cy - 100 * s), (cx + (t + 20) * s, cy - 160 * s), (cx + (t + 48) * s, cy - 100 * s)], outline=c, width=w)
    d.polygon([(cx - 230 * s, cy - 40 * s), (cx, cy - 120 * s), (cx + 230 * s, cy - 40 * s)], outline=c, width=w)
    for i in range(-3, 4):
        d.rectangle([cx + (i * 55 - 14) * s, cy - 10 * s, cx + (i * 55 + 14) * s, cy + 30 * s], outline=c, width=max(2, w - 1))
    d.line([cx - 440 * s, cy + 140 * s, cx + 440 * s, cy + 140 * s], fill=c, width=w)
    for i in range(-14, 15):
        d.line([cx + i * 30 * s, cy + 105 * s, cx + i * 30 * s, cy + 140 * s], fill=c, width=max(2, w - 1))


def emb_grappe(d, cx, cy, s, c):
    w = int(4 * s)
    rows = [5, 4, 4, 3, 2, 1]
    r = 22 * s
    for j, n in enumerate(rows):
        for i in range(n):
            x = cx + (i - (n - 1) / 2) * r * 1.9
            y = cy - 60 * s + j * r * 1.7
            d.ellipse([x - r, y - r, x + r, y + r], outline=c, width=w)
    d.line([cx, cy - 110 * s, cx + 10 * s, cy - 150 * s], fill=c, width=w)
    d.polygon([(cx + 10 * s, cy - 140 * s), (cx + 120 * s, cy - 175 * s), (cx + 95 * s, cy - 110 * s)], outline=c, width=w)
    d.arc([cx - 140 * s, cy - 190 * s, cx + 10 * s, cy - 110 * s], 200, 340, fill=c, width=w)


def emb_ecusson(d, cx, cy, s, c):
    w = int(5 * s)
    pts = [(cx - 110 * s, cy - 140 * s), (cx + 110 * s, cy - 140 * s), (cx + 110 * s, cy + 10 * s),
           (cx, cy + 140 * s), (cx - 110 * s, cy + 10 * s)]
    d.polygon(pts, outline=c, width=w)
    d.line([(cx - 105 * s, cy + 20 * s), (cx, cy - 60 * s), (cx + 105 * s, cy + 20 * s)], fill=c, width=w)
    for x, y in ((-50, -100), (50, -100), (0, 60)):
        d.ellipse([cx + (x - 14) * s, cy + (y - 14) * s, cx + (x + 14) * s, cy + (y + 14) * s], fill=c)
    d.arc([cx - 160 * s, cy - 180 * s, cx + 160 * s, cy + 180 * s], 120, 60, fill=c, width=max(2, w - 2))


def emb_moulins(d, cx, cy, s, c):
    w = int(4 * s)
    for k, ox in enumerate((-170, 0, 170)):
        x = cx + ox * s
        sc = 1.15 if k == 1 else 0.9
        d.polygon([(x - 40 * s * sc, cy + 110 * s), (x - 25 * s * sc, cy - 40 * s * sc), (x + 25 * s * sc, cy - 40 * s * sc), (x + 40 * s * sc, cy + 110 * s)], outline=c, width=w)
        hx, hy = x, cy - 40 * s * sc
        for a in (45, 135, 225, 315):
            ra = math.radians(a + k * 10)
            d.line([hx, hy, hx + math.cos(ra) * 95 * s * sc, hy + math.sin(ra) * 95 * s * sc], fill=c, width=w)
    d.line([cx - 330 * s, cy + 110 * s, cx + 330 * s, cy + 110 * s], fill=c, width=w)


def emb_soleil(d, cx, cy, s, c):
    w = int(4 * s)
    r = 65 * s
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=c, width=w)
    for i in range(24):
        a = math.radians(i * 15)
        r1, r2 = 85 * s, (150 if i % 2 == 0 else 115) * s
        d.line([cx + math.cos(a) * r1, cy + math.sin(a) * r1, cx + math.cos(a) * r2, cy + math.sin(a) * r2], fill=c, width=w)


def emb_rameau(d, cx, cy, s, c):
    w = int(4 * s)
    d.arc([cx - 260 * s, cy - 120 * s, cx + 260 * s, cy + 260 * s], 200, 340, fill=c, width=w)
    for i in range(9):
        a = math.radians(205 + i * 16)
        x, y = cx + math.cos(a) * 260 * s, cy + 70 * s + math.sin(a) * 190 * s
        for side in (-1, 1):
            d.ellipse([x - 14 * s, y + side * 10 * s - 40 * s * (side < 0), x + 14 * s, y + side * 10 * s + 40 * s * (side > 0)], outline=c, width=max(2, w - 1))
    for x, y in ((-60, 20), (40, 0)):
        d.ellipse([cx + (x - 18) * s, cy + (y - 24) * s, cx + (x + 18) * s, cy + (y + 24) * s], fill=c)


def emb_couronne(d, cx, cy, s, c):
    w = int(5 * s)
    pts = [(cx - 150 * s, cy + 60 * s), (cx - 170 * s, cy - 80 * s), (cx - 80 * s, cy - 10 * s), (cx, cy - 120 * s),
           (cx + 80 * s, cy - 10 * s), (cx + 170 * s, cy - 80 * s), (cx + 150 * s, cy + 60 * s)]
    d.polygon(pts, outline=c, width=w)
    d.rectangle([cx - 150 * s, cy + 75 * s, cx + 150 * s, cy + 105 * s], outline=c, width=w)
    for x, y in ((-170, -80), (0, -120), (170, -80)):
        d.ellipse([cx + (x - 16) * s, cy + (y - 34) * s, cx + (x + 16) * s, cy + (y - 2) * s], fill=c)


def emb_maison(d, cx, cy, s, c):
    w = int(4 * s)
    d.rectangle([cx - 130 * s, cy - 20 * s, cx + 130 * s, cy + 120 * s], outline=c, width=w)
    d.polygon([(cx - 150 * s, cy - 20 * s), (cx, cy - 170 * s), (cx + 150 * s, cy - 20 * s)], outline=c, width=w)
    for x0 in (-130, 0):  # colombages
        d.line([cx + x0 * s, cy - 20 * s, cx + (x0 + 130) * s, cy + 120 * s], fill=c, width=w)
        d.line([cx + (x0 + 130) * s, cy - 20 * s, cx + x0 * s, cy + 120 * s], fill=c, width=w)
    d.line([cx, cy - 20 * s, cx, cy + 120 * s], fill=c, width=w)
    d.rectangle([cx - 25 * s, cy - 110 * s, cx + 25 * s, cy - 60 * s], outline=c, width=w)


def emb_etoile(d, cx, cy, s, c):
    w = int(4 * s)
    pts = []
    for i in range(16):
        a = math.radians(i * 22.5 - 90)
        r = (130 if i % 2 == 0 else 45) * s
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    d.polygon(pts, outline=c, width=w)
    d.ellipse([cx - 160 * s, cy - 160 * s, cx + 160 * s, cy + 160 * s], outline=c, width=max(2, w - 2))


EMBLEMES = dict(chateau=emb_chateau, grappe=emb_grappe, ecusson=emb_ecusson, moulins=emb_moulins, soleil=emb_soleil,
                rameau=emb_rameau, couronne=emb_couronne, maison=emb_maison, etoile=emb_etoile)


def fit(d, text, kind, size, maxw):
    f = font(kind, size)
    while d.textlength(text, font=f) > maxw and size > 10:
        size *= 0.94
        f = font(kind, size)
    return f


def make_label(b):
    e = b["etiquette"]
    H = 1024
    W = int(round(label_ratio(b["forme"]) * H))
    fond, encre, accent, rouge = (hexc(e[k]) for k in ("fond", "encre", "accent", "rouge"))
    img = paper(W, H, fond, 5 if sum(fond) < 150 else 9)
    d = ImageDraw.Draw(img)
    modern = e["police"] == "moderne"
    reg, bold, ital = ("moderne", "moderne_b", "moderne") if modern else ("serif", "serif_b", "serif_i")
    cx = W / 2
    m = 0.04 * H
    if modern:
        d.rectangle([m, m, W - m, H - m], outline=accent, width=3)
    else:
        d.rectangle([m, m, W - m, H - m], outline=accent, width=8)
        d.rectangle([m + 22, m + 22, W - m - 22, H - m - 22], outline=accent, width=2)

    def ctext(y, s, f, fill):
        w = d.textlength(s, font=f)
        d.text((cx - w / 2, y), s, font=f, fill=fill)

    maxw = W - 2 * m - 80
    ctext(0.09 * H, e["haut"], fit(d, e["haut"], reg, 52, maxw), accent)
    sc = min(0.9, (W - 2 * m) / 1100)
    EMBLEMES[e["embleme"]](d, cx, 0.36 * H, sc, encre)
    nom = b["nom"].upper() if modern else b["nom"]
    ctext(0.54 * H, nom, fit(d, nom, bold, 104, maxw), encre)
    ctext(0.69 * H, b["millesime"].upper() if not b["millesime"][0].isdigit() else b["millesime"], font(bold, 100), rouge)
    ctext(0.82 * H, e["bas"], fit(d, e["bas"], ital, 54, maxw), encre)
    small = font(reg, 40)
    d.text((m + 50, H - m - 80), "75 cl", font=small, fill=encre)
    w = d.textlength(e["degre"], font=small)
    d.text((W - m - 50 - w, H - m - 80), e["degre"], font=small, fill=encre)
    img.save(os.path.join(OUT, f"etiquette_{b['id']}.png"))


def make_cork(b, champagne):
    rnd = random.Random(b["id"])
    CW, CH = 1024, 660
    c = paper(CW, CH, (196, 160, 110), 30)
    cd = ImageDraw.Draw(c)
    for _ in range(900):  # pores du liege
        x, y, s = rnd.randint(0, CW), rnd.randint(0, CH), rnd.randint(2, 9)
        t = rnd.randint(70, 120)
        cd.ellipse([x, y, x + s * rnd.uniform(1, 2.5), y + s], fill=(t, t * 3 // 4, t // 2))
    c = c.filter(ImageFilter.GaussianBlur(1.0))
    cd = ImageDraw.Draw(c)
    txt = b["nom"].upper()
    f = fit(cd, txt, "serif_b", 64, CW - 40)
    w = cd.textlength(txt, font=f)
    cd.text(((CW - w) / 2, CH * 0.42), txt, font=f, fill=(92, 40, 30))
    if not champagne:  # taches de vin en bas
        tint = hexc(b["vin"])
        for _ in range(400):
            x, y = rnd.randint(0, CW), rnd.randint(CH - 70, CH)
            cd.ellipse([x, y, x + 14, y + 10], fill=tint)
    c.save(os.path.join(OUT, f"bouchon_{b['id']}.png"))


for b in DATA["bouteilles"]:
    make_label(b)
    make_cork(b, b["forme"] == "champagne")
    print("ok", b["id"], round(label_ratio(b["forme"]), 3))

# vignettes pour la boutique (models/etiquettes/<id>.jpg)
VIG = os.path.join(HERE, "..", "models", "etiquettes")
os.makedirs(VIG, exist_ok=True)
for b in DATA["bouteilles"]:
    im = Image.open(os.path.join(OUT, f"etiquette_{b['id']}.png")).convert("RGB")
    im.thumbnail((360, 280)); im.save(os.path.join(VIG, b["id"] + ".jpg"), quality=86)
print("vignettes ok")
