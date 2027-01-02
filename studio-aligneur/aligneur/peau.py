"""La peau : masques du visage, lissage, teint, cernes (passe image)."""
from __future__ import annotations

from .couleurs import lab, luminance
from .visages import BOUCHE, LEVRES_INT, OEIL_D, OEIL_G, OVALE, SOURCIL_D, SOURCIL_G

# Lissage de la peau : facteur d'origine (0,5) ; `parametres.lissagePeau` le règle de 0 (aucun lissage) à 1 (double).
LISSAGE_PEAU_DEFAUT = 0.5


def poly(forme, pts, flou: float = 0.0, dilate: int = 0):
    import cv2
    import numpy as np

    m = np.zeros(forme, np.float32)
    cv2.fillPoly(m, [np.round(pts).astype(np.int32)], 1.0)
    if dilate:
        m = cv2.dilate(m, np.ones((dilate, dilate), np.uint8))
    return cv2.GaussianBlur(m, (0, 0), flou) if flou else m


def masques_visage(forme, P: Points, pts, origine):
    """Peau, cernes, yeux, intérieur de la bouche, dans une zone (y0, x0) ; tailles relatives au visage."""
    import cv2
    import numpy as np

    o = np.array([origine[1], origine[0]], dtype=np.float32)
    L = lambda idx: P.liste(pts, idx) - o  # noqa: E731
    ovale = L(OVALE)
    taille = float(max(ovale[:, 0].max() - ovale[:, 0].min(), 1.0))
    u = max(1, int(taille / 60))
    yeux = np.maximum(poly(forme, L(OEIL_G), dilate=3 * u), poly(forme, L(OEIL_D), dilate=3 * u))
    trous = np.clip(yeux + poly(forme, L(BOUCHE), dilate=4 * u) + poly(forme, L(SOURCIL_G), dilate=3 * u) + poly(forme, L(SOURCIL_D), dilate=3 * u), 0, 1)
    peau = cv2.GaussianBlur(np.clip(poly(forme, ovale) - trous, 0, 1), (0, 0), 3 * u)
    cerne = np.zeros(forme, np.float32)
    for idx in (OEIL_G, OEIL_D):
        e = L(idx)
        x0, x1 = e[:, 0].min(), e[:, 0].max()
        yb, hh = e[:, 1].max(), e[:, 1].max() - e[:, 1].min()
        cv2.ellipse(cerne, (int((x0 + x1) / 2), int(yb + hh * 0.9)), (max(1, int((x1 - x0) * 0.48)), max(1, int(hh * 0.85))), 0, 0, 360, 1.0, -1)
    cerne = cv2.GaussianBlur(cerne * (1 - cv2.GaussianBlur(yeux, (0, 0), u)), (0, 0), 2.5 * u)
    interieur = poly(forme, L(LEVRES_INT))
    return {"peau": peau, "cerne": cerne, "yeux": cv2.GaussianBlur(yeux, (0, 0), u), "bouche": interieur, "taille": taille}


def zone_visage(pts, P: Points, forme_image, marge: float = 0.45):
    ovale = P.liste(pts, OVALE)
    x0, y0 = ovale.min(0)
    x1, y1 = ovale.max(0)
    mx, my = (x1 - x0) * marge, (y1 - y0) * marge
    h, w = forme_image[:2]
    return int(max(0, y0 - my)), int(min(h, y1 + my)), int(max(0, x0 - mx)), int(min(w, x1 + mx))


def facteur_lissage_peau(valeur: float | None) -> float:
    """Facteur du lissage de la peau : 0,5 quand l'option est absente (comportement d'origine), sinon la valeur demandée."""
    return LISSAGE_PEAU_DEFAUT if valeur is None else valeur


def poids_lissage_peau(peau, mine: float, facteur: float):
    """Poids du mélange lissé, dans le masque de la peau : borné à 1,0 (le cran « plus » peut dépasser)."""
    import numpy as np

    return np.clip(peau * facteur * min(mine, 1.2), 0.0, 1.0)


def cote_eclaire(zone, peau):
    """Poids réduit du côté déjà éclairé (évite la tache orangée du prototype sur la joue droite)."""
    import numpy as np

    y = luminance(zone)
    moy = float(y[peau > 0.5].mean()) if (peau > 0.5).any() else 0.5
    return np.clip(1 - (y - moy) / 0.25, 0.5, 1.0)


def adoucir_peau(zone, peau, u: int, garde=None):
    """Version lissée de la zone (grain en partie gardé) et poids `cote`, réduit du côté déjà éclairé.
    `garde` (gardes du visage) : poids 0 à 1 du lissage, calculé sur le détail fin."""
    import cv2
    import numpy as np

    zh, zw = zone.shape[:2]
    cote = cote_eclaire(zone, peau)
    # Lissage : on garde 75 % du grain naturel (jamais de netteté sur la peau).
    petite = cv2.resize(zone, (max(2, zw // 2), max(2, zh // 2)), interpolation=cv2.INTER_AREA)
    lisse = cv2.bilateralFilter(petite, 9, 0.16, max(2.0, 1.5 * u / 2))
    # Le grain est à l'échelle de 1 à 2 pixels : séparation des fréquences à σ = 2.
    detail = zone - cv2.GaussianBlur(zone, (0, 0), 2.0)
    douce = cv2.resize(cv2.GaussianBlur(lisse, (0, 0), 0.75 * u), (zw, zh), interpolation=cv2.INTER_LINEAR) + detail * 0.75
    if garde is not None:
        douce = zone + (douce - zone) * garde(detail)[..., None]
    return douce, cote


def garde_barbe(peau, ovale):
    """Garde du lissage : la barbe (texture forte) reste intacte, dans le bas du visage seulement. `ovale` : en pixels
    de la zone."""
    import numpy as np

    from .gardes_visage import poids_barbe

    haut, bas = float(ovale[:, 1].min()), float(ovale[:, 1].max())
    milieu, fondu = (haut + bas) / 2, max((bas - haut) * 0.1, 1.0)
    rampe = np.clip((np.arange(peau.shape[0], dtype=np.float32) - milieu) / fondu, 0, 1)[:, None]

    def garde(detail):
        return 1 - rampe * (1 - poids_barbe(detail, peau))

    return garde


def forme_cou(forme, ovale, sous: float):
    """Forme visage et cou (celle de la lumière) sous la ligne `sous`, le bas de la bouche : son bord doux fait descendre
    le poids à 0 vers le bas du cou. `ovale` : en pixels de la zone."""
    import numpy as np

    from .teint import masque_visage_cou

    hauteur = float(ovale[:, 1].max() - ovale[:, 1].min())
    depart = np.clip((np.arange(forme[0], dtype=np.float32) - sous) / max(0.05 * hauteur, 1.0), 0, 1)
    return masque_visage_cou(forme, ovale) * depart[:, None].astype(np.float32)


def tons_de_peau(zone, peau_lab):
    """1 sur la peau de la vidéo, 0 hors de ses tons (un col de chemise n'est jamais teinté)."""
    import numpy as np

    from .gardes_visage import ECART_PEAU, ecart_peau

    d = ecart_peau(lab(np.clip(zone, 0, 1)), peau_lab)
    return np.clip((ECART_PEAU - d) / (ECART_PEAU / 2), 0, 1).astype(np.float32)


def teinter_peau(zone, m: dict, cote, mine: float, decalage, cernes: float | None = None, teinte=None):
    """Teint, cernes et décalage Lab de la peau, sur la zone déjà lissée. `teinte` : masque de la teinte quand elle se
    prolonge au cou (gardes du visage) ; absent : le masque de la peau."""
    import cv2
    import numpy as np

    peau = m["peau"] if teinte is None else teinte
    cernes = mine if cernes is None else cernes
    # Teint : plus lumineux, plus chaud, un peu plus coloré (dans le seul masque de la peau).
    if mine:
        hsv = cv2.cvtColor(np.clip(zone, 0, 1), cv2.COLOR_RGB2HSV)
        hsv[..., 1] = np.clip(hsv[..., 1] * (1 + 0.14 * mine * peau * cote), 0, 1)
        hsv[..., 2] = np.clip(hsv[..., 2] * (1 + 0.06 * mine * peau * cote), 0, 1)
        zone = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)
        chaud = (peau * cote * mine)[..., None]
        zone = zone * (1 + chaud * np.array([0.035, 0.0, -0.025], np.float32))
    # Cernes : éclaircies et moins violettes.
    if cernes:
        c = (m["cerne"] * cernes)[..., None]
        zone = zone * (1 + 0.11 * c)
        gris = zone.mean(2, keepdims=True)
        zone = zone * (1 - 0.22 * c) + gris * np.array([1.04, 1.0, 0.97], np.float32) * 0.22 * c
    # Peau vers la teinte visée (Look Will ou ligne des tons chair) : décalage Lab fixe pour la vidéo.
    da, db = decalage
    if da or db:
        L = lab(np.clip(zone, 0, 1))
        L[..., 1] += da * peau
        L[..., 2] += db * peau
        zone = cv2.cvtColor(L, cv2.COLOR_Lab2RGB)
    return zone
