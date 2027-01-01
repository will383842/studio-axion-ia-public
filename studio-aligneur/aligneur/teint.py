"""Le teint : mesures sur la peau et le mur, réglages fixes de la vidéo, carte de gain de la lumière."""
from __future__ import annotations

import math

from .couleurs import bruit, delta_e00, lab, luminance
from .peau import masques_visage, zone_visage
from .visages import OVALE

# Clarté visée sur la peau, en luminance BT.709 : l'ancienne cible BT.601 (118) × Y709 / Y601 de la peau de référence.
CIBLE_VISAGE_Y = 115.9
GAIN_GLOBAL_MAX = 1.3
GAIN_GLOBAL_MIN = 0.85
ASSOMBRI_FOND = 0.0  # le fond n'est jamais assombri ; non réglable
# Lumière : cou large de 0,6 visage, descendu 0,35 visage sous le menton ; fondu vers l'intérieur de 0,15 visage.
COU_LARGEUR = 0.6
COU_SOUS_MENTON = 0.35
FONDU_LUMIERE = 0.15
# À l'agrandissement, le point k de la carte au 1/8 tombe au pixel 8k + 3,5 : le masque est dessiné en conséquence.
DECALAGE_CARTE = 0.4375
# L'agrandissement cubique porte à 2 points de carte par axe (plus en diagonale) : le fondu part d'un point et demi à
# l'intérieur du remplissage, sinon la lumière déborde de plus de 16 pixels.
RETRAIT_CARTE = 1.5
# Cibles par défaut (sans Look Will de référence) : mur neutre à peine chaud, peau sur la ligne des tons chair.
MUR_AB_DEFAUT = (0.5, 3.0)
TEINTE_PEAU_DEG = 55.0


def mesurer_image(rgb01, P: Points, pts) -> dict | None:
    """Mesures d'une image : peau (Lab, Y, bruit), mur (Lab : au-dessus des épaules, loin du visage)."""
    import numpy as np

    if pts is None:
        return None
    y0, y1, x0, x1 = zone_visage(pts, P, rgb01.shape, 0.1)
    zone = rgb01[y0:y1, x0:x1]
    if zone.size == 0:
        return None
    m = masques_visage(zone.shape[:2], P, pts, (y0, x0))
    peau = m["peau"] > 0.6
    if peau.sum() < 100:
        return None
    lab_zone = lab(zone)
    h, w = rgb01.shape[:2]
    haut_visage = int(P.liste(pts, OVALE)[:, 1].min())
    mur = np.zeros((h, w), bool)
    bande_haute = max(4, int(haut_visage * 0.8))
    mur[: bande_haute, : max(1, x0 - int(0.1 * w))] = True
    mur[: bande_haute, min(w - 1, x1 + int(0.1 * w)) :] = True
    mesure = {
        "peauLab": [float(lab_zone[..., k][peau].mean()) for k in range(3)],
        "peauY": float(luminance(zone)[peau].mean() * 255),
        "bruitPeau": bruit(luminance(zone), m["peau"]),
    }
    if mur.sum() > 500:
        echant = rgb01[mur][:: max(1, int(mur.sum() // 20000))]
        lab_mur = lab(echant.reshape(-1, 1, 3)).reshape(-1, 3)
        mesure["murLab"] = [float(np.median(lab_mur[:, k])) for k in range(3)]
        mesure["murRgb"] = [float(np.median(echant[:, k])) for k in range(3)]
    return mesure


# Lot G : teinte demandée au monteur (« plus chaud », « plus froid ») : gains rouge / bleu doux, appliqués à toute l'image.
TEINTES = {"plus-chaud": (1.04, 1.0, 0.95), "plus-froid": (0.96, 1.0, 1.05)}


def reglages_video(mesures: list[dict], crans: dict, reference: dict | None, teinte: str | None = None) -> dict:
    """Gains FIXES pour toute la vidéo (aucun pompage) : exposition, balance des blancs du mur, décalage de la peau."""
    import numpy as np

    ok = [m for m in mesures if m]
    if not ok:
        return {"gain": 1.0, "balance": list(TEINTES.get(teinte or "", (1.0, 1.0, 1.0))), "decalagePeau": [0.0, 0.0], "peauY": None}
    lum = crans.get("lumiere", 1.0)
    coul = crans.get("couleurs", 1.0)
    peau_y = float(np.median([m["peauY"] for m in ok]))
    cible = CIBLE_VISAGE_Y + (lum - 1.0) * 12
    gain = float(np.clip((cible / max(peau_y, 1.0)) ** 1.0, GAIN_GLOBAL_MIN, GAIN_GLOBAL_MAX))
    # Balance des blancs mesurée sur le MUR (von Kries en lumière linéaire), partielle (70 % × cran couleurs).
    balance = [1.0, 1.0, 1.0]
    murs = [m["murRgb"] for m in ok if "murRgb" in m]
    if murs:
        r, g, b = (float(np.median([x[k] for x in murs])) ** 2.2 for k in range(3))
        cible_ab = tuple(reference["murLab"][1:]) if reference and "murLab" in reference else MUR_AB_DEFAUT
        # Mur neutre (gris de même luminance), puis la légère chaleur visée vient du décalage Lab de la peau / LUT.
        moyenne = (r + g + b) / 3
        # Un mur blanc ou gris (chroma ≤ 10) est ramené au neutre à 50 % ; un mur franchement coloré (chroma ≥ 20) est
        # une vraie couleur du décor : on n'y touche pas. Gains bornés à ± 12 %.
        murs_lab = [m["murLab"] for m in ok if "murLab" in m]
        chroma_mur = float(np.median([math.hypot(x[1], x[2]) for x in murs_lab])) if murs_lab else 0.0
        force = min(1.0, 0.5 * coul) * float(np.clip((20 - chroma_mur) / 10, 0, 1))
        balance = [float(np.clip(1 + force * (moyenne / max(x, 1e-4) - 1), 0.88, 1.12)) for x in (r, g, b)]
        balance = [float(x * (1 + 0.004 * cible_ab[1] * (1 if k == 0 else -1 if k == 2 else 0))) for k, x in enumerate(balance)]
    # Peau : vers la référence (Look Will), sinon sur la ligne des tons chair (teinte 55°), chroma gardé.
    peau_lab = np.median(np.array([m["peauLab"] for m in ok]), axis=0)
    if reference and "peauLab" in reference:
        cible_a, cible_b = reference["peauLab"][1], reference["peauLab"][2]
    else:
        chroma = max(math.hypot(peau_lab[1], peau_lab[2]), 16.0)
        cible_a = chroma * math.cos(math.radians(TEINTE_PEAU_DEG))
        cible_b = chroma * math.sin(math.radians(TEINTE_PEAU_DEG))
    if teinte in TEINTES:
        balance = [float(np.clip(x * g, 0.85, 1.15)) for x, g in zip(balance, TEINTES[teinte])]
    da = float(np.clip((cible_a - peau_lab[1]) * 0.6 * coul, -6, 6))
    db = float(np.clip((cible_b - peau_lab[2]) * 0.6 * coul, -6, 6))
    return {"gain": round(gain, 4), "balance": [round(x, 4) for x in balance], "decalagePeau": [round(da, 3), round(db, 3)], "peauY": round(peau_y, 1)}


# Teint visé (`visage.peauCible`) : la peau arrive toujours au même point, mesuré là où l'image finit (après la LUT).
GAIN_CIBLE = (0.72, 1.35)
DECALAGE_MAX = 6.0
TOURS_CIBLE = 4  # corrections au plus, donc cinq rendus d'essai
TOURS_D_OFFICE = 2  # corrections faites même cible atteinte ; au-delà, seulement tant qu'elle ne l'est pas
DELTA_E_ATTEINT = 3.0
CLARTE_ATTEINTE = 0.04  # part de la clarté visée à laquelle la boucle doit aussi arriver pour s'arrêter
BRULE_MAX = 0.05  # part de la peau à 0,98 ou plus dans la prise au-delà de laquelle le blanc est dit brûlé
GAIN_PLANCHER_BRULE = 0.9  # en dessous, une peau brûlée sortirait grise
# Pixel brûlé : un canal à 0,98 ou plus ET une peau presque blanche. Un rouge seul en butée sur une peau encore
# colorée se rattrape ; le compter empêcherait une carnation moyenne surexposée d'atteindre la cible.
SEUIL_BRULE = 0.98
CLARTE_BRULE = 0.9
TEINTE_CIBLE = {"plus-chaud": (1.0, 4.0), "plus-froid": (-1.0, -4.0)}  # ajouté à (a, b) de la cible


def cible_deplacee(cible: dict, teinte: str | None) -> tuple[float, float, float]:
    """Cible (L, a, b), déplacée par « plus chaud » / « plus froid ». Avec une cible, `TEINTES` ne s'applique pas."""
    da, db = TEINTE_CIBLE.get(teinte or "", (0.0, 0.0))
    return float(cible["L"]), float(cible["a"]) + da, float(cible["b"]) + db


def _luma(clarte: float) -> float:
    """Valeur codée (sRGB) d'un gris de clarté `clarte` (L de CIELAB) : c'est sur elle que le gain agit."""
    y = ((clarte + 16) / 116) ** 3 if clarte > 8 else clarte / 903.3
    return 12.92 * y if y <= 0.0031308 else 1.055 * y ** (1 / 2.4) - 0.055


def part_brulee(pixels) -> float:
    """Part des pixels de peau (R'G'B' [0, 1], forme (n, 3)) brûlés dans la prise."""
    if len(pixels) == 0:
        return 0.0
    return float(((pixels.max(1) >= SEUIL_BRULE) & (luminance(pixels) >= CLARTE_BRULE)).mean())


def _tient(essai: tuple, cible: tuple) -> bool:
    """Un essai (ΔE00, réglages, Lab) tient la cible : écart de couleur ET clarté."""
    return essai[0] <= DELTA_E_ATTEINT and abs(essai[2][0] - cible[0]) <= CLARTE_ATTEINTE * cible[0]


def regler_vers_cible(mesurer, depart: dict, cible: tuple, sauter_si_juste: bool = False) -> tuple[dict, dict]:
    """Réglages qui amènent la peau sur `cible` (L, a, b), et le compte rendu. PUR.

    `mesurer(reglages)` rend le Lab de la peau du rendu d'essai, ou None (peau illisible). `depart` : les réglages de
    `reglages_video` (appelé sans teinte), avec en option `partBrulee` (part de la peau à 0,98 ou plus dans la prise) et
    `retoucheCoupee` (le décalage de teinte n'est pas appliqué : seule l'exposition suit). Ces deux clés ne sont ni
    transmises à `mesurer` ni rendues. Les corrections au-delà de `TOURS_D_OFFICE` ne servent qu'à une cible pas encore
    atteinte : une prise déjà bonne ne coûte rien de plus. Le meilleur des essais est gardé ; la balance n'est pas touchée.

    `sauter_si_juste` : un essai de plus, sans correction (gain 1, aucun décalage, balance de départ). S'il tient la
    cible (couleur à `DELTA_E_ATTEINT` ou moins ET clarté), ces réglages neutres sont gardés et le compte rendu porte `corrige: False` ; au-delà, le calcul habituel.

    Raison d'une cible approchée : « trop-clair », « trop-sombre », « couleur » (la clarté y est, la teinte bute),
    « retouche-coupee » ou « peau-illisible »."""
    reglages = {k: v for k, v in depart.items() if k not in ("partBrulee", "retoucheCoupee")}
    coupee = bool(depart.get("retoucheCoupee"))
    brulee = depart.get("partBrulee", 0.0) > BRULE_MAX
    bas = max(GAIN_CIBLE[0], GAIN_PLANCHER_BRULE) if brulee else GAIN_CIBLE[0]
    borne = lambda x, mini, maxi: float(min(maxi, max(mini, x)))  # noqa: E731
    if brulee:  # le plancher vaut dès le premier essai : il peut être le meilleur, donc celui qu'on garde
        reglages["gain"] = max(reglages["gain"], bas)

    if sauter_si_juste:
        neutre = {**reglages, "gain": 1.0, "decalagePeau": [0.0, 0.0]}
        lu = mesurer(neutre)
        ecart = None if lu is None else delta_e00(tuple(lu), tuple(cible))
        if ecart is not None and _tient((ecart, neutre, lu), cible):
            raison = "retouche-coupee" if coupee else "trop-clair" if brulee else None
            return neutre, {"cible": "approchee" if raison else "atteinte", "raison": raison, "deltaE00": round(ecart, 2), "tours": 0, "corrige": False}

    essais = []  # (ΔE00, réglages, Lab mesuré)
    suivant = reglages
    for tour in range(TOURS_CIBLE + 1):
        lu = mesurer(suivant)
        if lu is None:
            break
        essais.append((delta_e00(tuple(lu), tuple(cible)), suivant, lu))
        # La clarté compte aussi : un écart de teinte faible peut cacher une peau encore trop sombre ou trop claire.
        atteint = tour >= TOURS_D_OFFICE and any(_tient(e, cible) for e in essais)
        if tour == TOURS_CIBLE or essais[-1][0] == 0 or atteint:
            break
        gain = borne(suivant["gain"] * _luma(cible[0]) / max(_luma(lu[0]), 1e-3), bas, GAIN_CIBLE[1])
        decalage = suivant["decalagePeau"] if coupee else [
            round(borne(d + cible[k] - lu[k], -DECALAGE_MAX, DECALAGE_MAX), 3) for k, d in zip((1, 2), suivant["decalagePeau"])
        ]
        suivant = {**suivant, "gain": round(gain, 4), "decalagePeau": decalage}

    if not essais:
        return reglages, {"cible": "approchee", "raison": "peau-illisible", "deltaE00": None, "tours": 0}
    ecart, meilleur, lu = min(essais, key=lambda e: (not _tient(e, cible), e[0]))  # les deux tenus passent devant
    atteinte = _tient((ecart, meilleur, lu), cible) and not coupee and not brulee
    if atteinte:
        raison = None
    elif coupee:
        raison = "retouche-coupee"
    elif brulee:
        raison = "trop-clair"
    elif ecart <= DELTA_E_ATTEINT:  # la couleur tient : c'est la clarté qui manque
        raison = "trop-clair" if lu[0] > cible[0] else "trop-sombre"
    elif delta_e00((lu[0], cible[1], cible[2]), tuple(cible)) <= DELTA_E_ATTEINT:  # la clarté seule est bonne
        raison = "couleur"
    elif meilleur["gain"] <= bas:
        raison = "trop-clair"
    elif meilleur["gain"] >= GAIN_CIBLE[1]:
        raison = "trop-sombre"
    else:  # la clarté manque sans que le gain soit en butée : le sens de la prise de départ le dit
        raison = "trop-clair" if essais[0][2][0] > cible[0] else "trop-sombre"
    return meilleur, {"cible": "atteinte" if atteinte else "approchee", "raison": raison, "deltaE00": round(ecart, 2), "tours": len(essais) - 1}


def masque_visage_cou(forme, ovale):
    """Masque [0, 1] de l'ovale réuni au cou : 0 hors de la forme, bord doux vers l'intérieur. `ovale` : en pixels."""
    import cv2
    import numpy as np

    cx, cy = ovale[:, 0].mean(), ovale[:, 1].mean()
    fw = float(ovale[:, 0].max() - ovale[:, 0].min())
    fh = float(ovale[:, 1].max() - ovale[:, 1].min())
    m = np.zeros(forme, np.uint8)
    demi = COU_LARGEUR * fw / 2
    bas = float(ovale[:, 1].max()) + COU_SOUS_MENTON * fh
    cou = np.array([[cx - demi, cy], [cx + demi, cy], [cx + demi, bas], [cx - demi, bas]], np.float32)
    # Sommets au seizième de pixel de la carte (`shift=4`) : un pixel de la carte en vaut huit de l'image.
    for forme_pleine in (ovale, cou):
        cv2.fillPoly(m, [np.round(forme_pleine * 16).astype(np.int32)], 1, cv2.LINE_8, 4)
    d = np.maximum(cv2.distanceTransform(m, cv2.DIST_L2, cv2.DIST_MASK_PRECISE) - RETRAIT_CARTE, 0)
    t = np.clip(d / max(FONDU_LUMIERE * fh, 1e-6), 0, 1).astype(np.float32)
    return t * t * (3 - 2 * t)


def carte_gain(h: int, w: int, gain_global: float, ovale, cran: float):
    """Gain de la lumière au 1/8 de l'image (h, w). `ovale` : points du visage en pixels de l'image, ou None."""
    import numpy as np

    petit = (max(8, w // 8), max(8, h // 8))
    yy, xx = np.mgrid[0 : petit[1], 0 : petit[0]].astype(np.float32)
    gain = np.full((petit[1], petit[0]), gain_global, np.float32)
    if ovale is not None:
        ovale = ovale / 8.0
        cx, cy = ovale[:, 0].mean(), ovale[:, 1].mean()
        fw = float(ovale[:, 0].max() - ovale[:, 0].min())
        fh = float(ovale[:, 1].max() - ovale[:, 1].min())
        lx, ly, r = cx - 0.35 * fw, cy - 0.25 * fw, fw * 1.6
        cle_lum = np.exp(-(((xx - lx) ** 2 + (yy - ly) ** 2) / (2 * r * r)))
        visage = np.exp(-(((xx - cx) / (0.9 * fw)) ** 2 + ((yy - cy) / (0.9 * fh)) ** 2))
        gain = gain * (1 + 0.22 * cran * cle_lum * visage * masque_visage_cou(gain.shape, ovale - DECALAGE_CARTE))
    return gain
