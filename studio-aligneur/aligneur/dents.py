"""Les dents (passe image).

`fondu_dents` et `retoucher_dents` : le calcul d'origine (seuil d'ouverture, fondu sur 3 images).
`poids_bouche`, `plafond_dents` et `retoucher_dents_douces` : le calcul doux (C-06), sans seuil net ni état d'une image
à l'autre. Rien ne les appelle encore (`pilotage/journal/C-06.md`).
"""
from __future__ import annotations

from .couleurs import lab


def fondu_dents(poids: float, bouche: float) -> float:
    """Poids des dents à l'image suivante : un tiers de pas par image vers 1 (bouche ouverte) ou 0."""
    cible = 1.0 if bouche > 0.25 else 0.0
    return poids + max(-1 / 3, min(1 / 3, cible - poids))


def retoucher_dents(zone, m: dict, poids: float, cran: float, u: int) -> None:
    """Dents moins jaunes et un peu plus claires, EN PLACE dans la zone ; jamais plus claires que le blanc des yeux."""
    import cv2
    import numpy as np

    zh, zw = zone.shape[:2]
    lignes, colonnes = np.nonzero(m["bouche"] > 0.5)
    if poids > 0.01 and lignes.size > 20:
        # Seulement le rectangle de la bouche ; plafond = blanc des yeux (90e centile de leur clarté), moins 2.
        yeux = m["yeux"] > 0.6
        yeux_l = lab(np.clip(zone[yeux][None], 0, 1))[0, :, 0] if yeux.any() else np.zeros(0)
        plafond = float(np.percentile(yeux_l, 90)) - 2 if yeux_l.size > 10 else 85.0
        b0, b1 = max(0, lignes.min() - 2 * u), min(zh, lignes.max() + 2 * u + 1)
        c0, c1 = max(0, colonnes.min() - 2 * u), min(zw, colonnes.max() + 2 * u + 1)
        L = lab(np.clip(zone[b0:b1, c0:c1], 0, 1))
        chroma = np.hypot(L[..., 1], L[..., 2])
        dents = (m["bouche"][b0:b1, c0:c1] * (L[..., 0] > 45) * (chroma < 30)).astype(np.float32)
        force = cv2.GaussianBlur(dents, (0, 0), 0.8 * u) * poids * cran
        L[..., 2] *= 1 - 0.55 * force
        L[..., 1] *= 1 - 0.3 * force
        L[..., 0] = np.minimum(L[..., 0] + 7 * force, np.maximum(L[..., 0], plafond))
        zone[b0:b1, c0:c1] = cv2.cvtColor(L, cv2.COLOR_Lab2RGB)


# ----------------------------------------------------------------------------------------------------------------------
# Calcul doux (C-06)
# ----------------------------------------------------------------------------------------------------------------------

JAUNE_MAX = 0.40
CLARTE_MAX = 7.0
OUVERTURE_DOUCE = (0.18, 0.32)
# Jaune (b) sous lequel rien n'est retiré, et à partir duquel le réglage s'applique entier.
JAUNE_DOUX = (3.0, 8.0)
IMAGES_MOYENNEES = 5
# Rétrécissement du masque de l'intérieur des lèvres, en pixels d'une image de 1080 de large.
RETRAIT_LEVRES_PX = 2


def _doux(x, debut: float, fin: float):
    """Passage doux de 0 (à `debut`) à 1 (à `fin`) ; `fin < debut` : passage de 1 à 0."""
    import numpy as np

    t = np.clip((x - debut) / (fin - debut), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def poids_bouche(t, bouche, cadence: float) -> tuple:
    """Courbe (instants, poids 0 à 1) de toute la vidéo : ouverture moyennée sur 5 images, puis passage doux.

    Calculée une fois : deux tranches lisent la même valeur au même instant (`np.interp`), sans marche au raccord."""
    import numpy as np

    t = np.asarray(t, np.float64)
    if not t.size:
        return t, t.copy()
    instants = t[0] + np.arange(int(np.floor((t[-1] - t[0]) * cadence)) + 1) / cadence
    ouverture = np.interp(instants, t, np.asarray(bouche, np.float64))
    bord = IMAGES_MOYENNEES // 2
    moyenne = np.convolve(np.pad(ouverture, bord, mode="edge"), np.full(IMAGES_MOYENNEES, 1 / IMAGES_MOYENNEES), mode="valid")
    return instants, _doux(moyenne, *OUVERTURE_DOUCE)


def plafond_dents(mesures) -> float | None:
    """Clarté à ne pas dépasser : le blanc de l'œil (90e centile, moins 2), médiane des images de mesure.

    `mesures` : couples (zone RGB 0-1 APRÈS la correction de lumière, masques du visage). None si non mesurable."""
    import numpy as np

    valeurs = []
    for zone, m in mesures:
        yeux = m["yeux"] > 0.6
        if int(yeux.sum()) > 10:
            valeurs.append(float(np.percentile(lab(np.clip(zone[yeux][None], 0, 1))[0, :, 0], 90)) - 2)
    return float(np.median(valeurs)) if valeurs else None


def retoucher_dents_douces(zone, m: dict, poids: float, reglage: dict, peau_l: float, plafond_l: float | None, u: int) -> None:
    """Dents moins jaunes et un peu plus claires, EN PLACE. `reglage` : {"jaune", "clarte"}, bornés ici aussi.

    Un pixel est une dent par degrés : clair par rapport à la peau, peu rouge (ni langue ni gencive), peu coloré.
    `m["largeur_image"]` : largeur de l'image traitée (1080 si absente). `u` n'est pas utilisé : aucun flou, pour que
    rien ne déborde sur les lèvres."""
    import cv2
    import numpy as np

    jaune = min(max(float(reglage["jaune"]), 0.0), JAUNE_MAX)
    clarte = min(max(float(reglage["clarte"]), 0.0), CLARTE_MAX)
    if poids <= 0.01 or not (jaune or clarte) or peau_l <= 0:
        return
    retrait = max(1, int(round(RETRAIT_LEVRES_PX * m.get("largeur_image", 1080) / 1080)))
    noyau = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * retrait + 1, 2 * retrait + 1))
    bouche = cv2.erode((m["bouche"] > 0.5).astype(np.uint8), noyau)
    lignes, colonnes = np.nonzero(bouche)
    if not lignes.size:
        return
    rectangle = (slice(lignes.min(), lignes.max() + 1), slice(colonnes.min(), colonnes.max() + 1))
    morceau = zone[rectangle]
    L = lab(np.clip(morceau, 0, 1))
    force = (
        bouche[rectangle]
        * _doux(L[..., 0] / peau_l, 0.60, 0.80)
        * _doux(L[..., 1], 22.0, 12.0)
        * _doux(np.hypot(L[..., 1], L[..., 2]), 40.0, 30.0)
        * min(poids, 1.0)
    ).astype(np.float32)
    touches = force > 0
    if not touches.any():
        return
    plafond = plafond_l if plafond_l is not None else min(1.15 * peau_l, 85.0)
    # Le jaune n'est retiré que par degrés : rien à b = 3 (dents déjà blanches), entièrement à partir de b = 8.
    L[..., 2] *= 1 - jaune * force * _doux(L[..., 2], *JAUNE_DOUX)
    L[..., 0] = np.minimum(L[..., 0] + clarte * force, np.maximum(L[..., 0], plafond))
    # Seuls les pixels touchés sont réécrits : les autres restent à l'octet.
    morceau[touches] = cv2.cvtColor(L, cv2.COLOR_Lab2RGB)[touches]
