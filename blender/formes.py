# Formes des bouteilles (profils de revolution, metres). Pur Python : utilise par Blender ET par le script d'etiquettes.
import math


def smooth_profile(pts, n=6):
    """Catmull-Rom centripete : lisse sans boucle meme si les points sont inegalement espaces."""
    def lerp(a, b, wa, wb):
        return (a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb)
    V = [tuple(p) for p in pts]
    P = [(2 * V[0][0] - V[1][0], 2 * V[0][1] - V[1][1])] + V + [(2 * V[-1][0] - V[-2][0], 2 * V[-1][1] - V[-2][1])]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        t0 = 0.0
        t1 = t0 + max(math.dist(p0, p1), 1e-9) ** 0.5
        t2 = t1 + max(math.dist(p1, p2), 1e-9) ** 0.5
        t3 = t2 + max(math.dist(p2, p3), 1e-9) ** 0.5
        for k in range(n):
            t = t1 + (t2 - t1) * k / n
            a1 = lerp(p0, p1, (t1 - t) / (t1 - t0), (t - t0) / (t1 - t0))
            a2 = lerp(p1, p2, (t2 - t) / (t2 - t1), (t - t1) / (t2 - t1))
            a3 = lerp(p2, p3, (t3 - t) / (t3 - t2), (t - t2) / (t3 - t2))
            b1 = lerp(a1, a2, (t2 - t) / (t2 - t0), (t - t0) / (t2 - t0))
            b2 = lerp(a2, a3, (t3 - t) / (t3 - t1), (t - t1) / (t3 - t1))
            v = lerp(b1, b2, (t2 - t) / (t2 - t1), (t - t1) / (t2 - t1))
            out.append((max(v[0], 0.0), v[1]))
    out.append(tuple(pts[-1]))
    return out


def std_cork(r, top, length=0.042):
    b = top - length
    return [(0.0, b), (r - 0.0005, b), (r, b + 0.0012), (r, top - 0.0012), (r - 0.0005, top), (0.0, top)]


FORMES = {
    # Bordelaise : epaules marquees, 75 cl
    "bordeaux": dict(
        verre=[(0.000, 0.024), (0.012, 0.021), (0.024, 0.012), (0.031, 0.005), (0.0350, 0.0012), (0.0368, 0.0),
               (0.0375, 0.004), (0.0375, 0.04), (0.0375, 0.2), (0.0371, 0.21), (0.0345, 0.222), (0.0275, 0.235),
               (0.0200, 0.245), (0.0158, 0.255), (0.0146, 0.265), (0.0146, 0.29), (0.0156, 0.292), (0.0159, 0.2965),
               (0.0153, 0.300), (0.0098, 0.300)],
        epaisseur=0.0032, remplissage=0.248,
        capsule=[(0.0, 0.3036), (0.014, 0.3036), (0.0161, 0.3026), (0.0165, 0.299), (0.0165, 0.295), (0.016, 0.2915),
                 (0.0151, 0.2885), (0.0151, 0.268), (0.0157, 0.26), (0.0163, 0.255)],
        coupe=0.2885, bouchon=std_cork(0.0111, 0.2962), etiquette=(0.075, 0.155, 160)),

    # Bourguignonne : epaules tombantes, plus large
    "bourgogne": dict(
        verre=[(0.0, 0.026), (0.013, 0.023), (0.026, 0.013), (0.034, 0.0055), (0.0385, 0.0012), (0.0395, 0.0),
               (0.0402, 0.004), (0.0402, 0.03), (0.0402, 0.115), (0.0398, 0.13), (0.038, 0.152), (0.034, 0.178),
               (0.028, 0.205), (0.0215, 0.23), (0.017, 0.25), (0.015, 0.265), (0.0147, 0.275), (0.0147, 0.29),
               (0.0157, 0.292), (0.016, 0.2965), (0.0154, 0.3), (0.0099, 0.3)],
        epaisseur=0.0032, remplissage=0.232,
        capsule=[(0.0, 0.3036), (0.0141, 0.3036), (0.0162, 0.3026), (0.0166, 0.299), (0.0166, 0.295), (0.0161, 0.2915),
                 (0.0152, 0.2885), (0.0152, 0.272), (0.0157, 0.264), (0.0166, 0.257), (0.0178, 0.251)],
        coupe=0.2885, bouchon=std_cork(0.0112, 0.2962), etiquette=(0.035, 0.115, 150)),

    # Champenoise : verre epais, piqure profonde, bouchon champignon, coiffe longue
    "champagne": dict(
        verre=[(0.0, 0.04), (0.012, 0.037), (0.025, 0.025), (0.035, 0.01), (0.041, 0.002), (0.0435, 0.0),
               (0.0442, 0.005), (0.0442, 0.04), (0.0442, 0.15), (0.0435, 0.165), (0.04, 0.182), (0.0335, 0.202),
               (0.0255, 0.222), (0.019, 0.242), (0.0158, 0.258), (0.015, 0.27), (0.015, 0.283), (0.0168, 0.2855),
               (0.0172, 0.2915), (0.0165, 0.2955), (0.01, 0.296)],
        epaisseur=0.005, remplissage=0.248,
        capsule=[(0.0, 0.3215), (0.0105, 0.3212), (0.0142, 0.3185), (0.0155, 0.312), (0.0153, 0.302), (0.0172, 0.297),
                 (0.0177, 0.2915), (0.0173, 0.2852), (0.0156, 0.283), (0.0156, 0.27), (0.0164, 0.258), (0.0196, 0.242),
                 (0.0261, 0.222), (0.0341, 0.202), (0.0365, 0.195)],
        coupe=0.275,
        bouchon=[(0.0, 0.254), (0.0094, 0.254), (0.0098, 0.256), (0.0098, 0.2965), (0.013, 0.2975), (0.0148, 0.302),
                 (0.015, 0.312), (0.0138, 0.318), (0.01, 0.3205), (0.0, 0.321)],
        etiquette=(0.055, 0.13, 140)),

    # Flute d'Alsace : haute et elancee, 35 cm
    "alsace": dict(
        verre=[(0.0, 0.022), (0.012, 0.0195), (0.023, 0.011), (0.03, 0.005), (0.034, 0.0012), (0.035, 0.0),
               (0.0357, 0.004), (0.0357, 0.04), (0.0357, 0.15), (0.0352, 0.17), (0.0335, 0.195), (0.03, 0.225),
               (0.025, 0.255), (0.02, 0.282), (0.0165, 0.305), (0.015, 0.32), (0.0147, 0.33), (0.0147, 0.34),
               (0.0157, 0.342), (0.016, 0.3465), (0.0154, 0.35), (0.0099, 0.35)],
        epaisseur=0.003, remplissage=0.285,
        capsule=[(0.0, 0.3536), (0.0141, 0.3536), (0.0162, 0.3526), (0.0166, 0.349), (0.0166, 0.345), (0.0161, 0.3415),
                 (0.0152, 0.3385), (0.0152, 0.33), (0.0156, 0.32), (0.0167, 0.31), (0.0178, 0.302)],
        coupe=0.3385, bouchon=std_cork(0.0113, 0.3462), etiquette=(0.06, 0.15, 150)),

    # Provencale "a corset" : taille cintree, verre extra-blanc
    "provence": dict(
        verre=[(0.0, 0.022), (0.012, 0.0195), (0.023, 0.011), (0.03, 0.005), (0.0345, 0.0012), (0.0355, 0.0),
               (0.0362, 0.004), (0.036, 0.03), (0.0335, 0.07), (0.0315, 0.1), (0.0325, 0.13), (0.0342, 0.16),
               (0.0335, 0.185), (0.029, 0.215), (0.0225, 0.243), (0.0172, 0.265), (0.015, 0.28), (0.0147, 0.29),
               (0.0147, 0.3), (0.0157, 0.302), (0.016, 0.3065), (0.0154, 0.31), (0.0099, 0.31)],
        epaisseur=0.0032, remplissage=0.255,
        capsule=[(0.0, 0.3136), (0.0141, 0.3136), (0.0162, 0.3126), (0.0166, 0.309), (0.0166, 0.305), (0.0161, 0.3015),
                 (0.0152, 0.2985), (0.0152, 0.288), (0.0157, 0.28), (0.0168, 0.272)],
        coupe=0.2985, bouchon=std_cork(0.0111, 0.3062), etiquette=(0.095, 0.17, 140)),
}


def glass_profile(forme, n=6):
    return smooth_profile(FORMES[forme]["verre"], n)


def label_profile(forme, gap=0.00035):
    """Portion du profil exterieur couverte par l'etiquette, decalee un peu vers l'exterieur."""
    f = FORMES[forme]
    z0, z1, _ = f["etiquette"]
    prof = glass_profile(forme, 8)
    out = []
    for i in range(len(prof) - 1):
        (r0, a), (r1, b) = prof[i], prof[i + 1]
        if b <= a:
            continue
        for z in (z0, z1):
            if a < z <= b and not any(abs(p[1] - z) < 1e-9 for p in out):
                out.append((r0 + (r1 - r0) * (z - a) / (b - a), z))
        if z0 < b < z1:
            out.append((r1, b))
    out.sort(key=lambda p: p[1])
    return [(r + gap, z) for r, z in out]


def label_ratio(forme):
    """Rapport largeur/hauteur de l'image d'etiquette pour qu'elle ne soit pas deformee."""
    prof = label_profile(forme)
    arc = math.radians(FORMES[forme]["etiquette"][2])
    length = sum(math.dist(a, b) for a, b in zip(prof, prof[1:]))
    r_avg = sum(p[0] for p in prof) / len(prof)
    return arc * r_avg / length
