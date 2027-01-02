"""Gardes du visage (passe image) : quand la retouche doit s'effacer. Calculs purs, numpy seul en tête.

Le poids final d'un pixel est `confiance × garde du masque × (1 − main) × support` ; à 0, l'image reçue est rendue telle
quelle. Rien ici ne déplace un pixel : la forme du visage n'est jamais changée.
"""
from __future__ import annotations

import math

import numpy as np

from .couleurs import luminance
from .media import IMAGES_PAR_SEC
from .visages import PAS_MAINS

# Montée et descente de la confiance, et de la garde du masque (1/6 par image au plus).
FONDU_IMAGES = 6
# Au-delà de cette part d'instants incertains, la retouche du visage est coupée pour toute la vidéo.
PART_INCERTAINE_MAX = 0.10
# Aire plausible de l'ovale, en part de la médiane des images sûres.
SURFACE = (0.60, 1.15)
# Part maximale des pixels du masque loin de la peau de la vidéo.
HORS_PEAU_MAX = 0.05
# Élargissement de la main (les 21 points suivent les os, pas la peau), en part de la largeur du visage.
MARGE_MAIN = 0.10
# Deux lectures des mains plus espacées que cela ne sont pas reliées.
TROU_MAIN_SEC = 0.5


def confiance_retouche(t, trouve, cadence) -> tuple[list, list]:
    """Courbe (temps, valeur 0 à 1) pour toute la vidéo, à lire par `np.interp`.

    Une lecture sans visage met à 0 tout l'intervalle entre ses deux lectures voisines (les images du milieu sont
    incertaines) ; de part et d'autre, la valeur remonte en `FONDU_IMAGES` images, du côté sûr.
    """
    t = [float(x) for x in t]
    if not t:
        return [0.0], [1.0]
    n = len(t)
    duree = FONDU_IMAGES / cadence
    zeros: list[list[float]] = []
    for i, vu in enumerate(trouve):
        if vu:
            continue
        a = t[i - 1] if i else t[0]
        b = t[i + 1] if i + 1 < n else t[-1] + duree
        if zeros and a <= zeros[-1][1]:
            zeros[-1][1] = max(zeros[-1][1], b)
        else:
            zeros.append([a, b])
    if not zeros:
        return [t[0]], [1.0]
    instants = set()
    for i, (a, b) in enumerate(zeros):
        instants.update((a, b))
        # Avant la première zone nulle et après la dernière : la rampe ne déborde pas des lectures.
        if a > t[0]:
            instants.add(a - duree)
        if b < t[-1]:
            instants.add(b + duree)
        if i:
            instants.add((zeros[i - 1][1] + a) / 2)
    temps = sorted(instants)
    valeurs = [min(1.0, min(max(a - x, x - b, 0.0) for a, b in zeros) / duree) for x in temps]
    return temps, valeurs


def aires_ovale(ovales):
    """Aire de chaque ovale (N, P, 2), en pixels² (formule du lacet)."""
    o = np.asarray(ovales, np.float64)
    x, y = o[..., 0], o[..., 1]
    return 0.5 * np.abs((x * np.roll(y, -1, axis=-1) - y * np.roll(x, -1, axis=-1)).sum(-1))


def surface_mediane(surfaces, trouve) -> float:
    """Médiane des aires des lectures où le visage est trouvé ; 0 sans aucune."""
    sures = np.asarray(surfaces, np.float64)[np.asarray(trouve, bool)]
    return float(np.median(sures)) if sures.size else 0.0


def dans_la_surface(aire: float, mediane: float) -> bool:
    return mediane > 0 and SURFACE[0] * mediane <= aire <= SURFACE[1] * mediane


def surface_plausible(surfaces, trouve) -> list[bool]:
    """Aire de l'ovale entre 60 % et 115 % de la médiane des images sûres ; faux sans visage."""
    mediane = surface_mediane(surfaces, trouve)
    return [bool(vu) and dans_la_surface(float(s), mediane) for s, vu in zip(surfaces, trouve)]


def part_incertaine(trouve, surfaces) -> float:
    """Part (0 à 1) des lectures sans visage ou à l'ovale d'aire invraisemblable."""
    sures = surface_plausible(surfaces, trouve)
    return 1.0 - sum(sures) / len(sures) if sures else 0.0


def _mains_a(mains, t: float) -> list:
    """Mains à cacher à l'instant `t` : jamais une interpolation, une main va vite."""
    instants = sorted({float(m["t"]) for m in mains})
    avant = max((x for x in instants if x <= t), default=None)
    apres = min((x for x in instants if x >= t), default=None)
    gardes = set()
    if avant is not None and apres is not None and apres - avant <= TROU_MAIN_SEC:
        gardes.update((avant, apres))
    # Une lecture isolée vaut pour les instants qui la séparent de la lecture voisine, où aucune main n'a été vue.
    periode = PAS_MAINS / IMAGES_PAR_SEC
    gardes.update(x for x in (avant, apres) if x is not None and abs(x - t) <= periode + 1e-6)
    return [m for m in mains if float(m["t"]) in gardes]


def masque_mains(mains, t, forme, origine, echelle, largeur_visage):
    """1 sur la main, bord doux, dans une zone `forme` = (h, w) ; `None` s'il n'y en a pas.

    `mains` : lectures de la piste (x, y relatifs à la source) ; `echelle` : (largeur, hauteur) de la source ;
    `origine` : (y0, x0) de la zone, en pixels de la source.
    """
    vues = [m for m in _mains_a(mains, t) if m.get("points")]
    if not vues:
        return None
    import cv2

    h, w = forme
    marge = max(1.0, MARGE_MAIN * largeur_visage)
    # Le masque est doux : il se calcule sur une toile réduite (marge d'environ 8 pixels), puis s'agrandit.
    r = max(1, int(marge // 8))
    m_px = max(1, int(math.ceil(marge / r)))
    bord = 3 * m_px  # la toile déborde de la zone : une main au bord garde sa marge
    ph, pw = -(-h // r), -(-w // r)
    toile = np.zeros((ph + 2 * bord, pw + 2 * bord), np.uint8)
    for main in vues:
        pts = np.array([[p[0], p[1]] for p in main["points"]], np.float64) * np.array(echelle, np.float64)
        pts = (pts - np.array([origine[1], origine[0]], np.float64)) / r + bord
        cv2.fillConvexPoly(toile, cv2.convexHull(np.round(pts).astype(np.int32)), 1)
    if not toile.any():
        return None
    # Le bord doux est au-delà de la marge : toute la main élargie reste à 1.
    doux_px = max(1, m_px // 2)
    rayon = m_px + doux_px
    large = cv2.dilate(toile, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rayon + 1, 2 * rayon + 1)))
    flou = cv2.GaussianBlur(large.astype(np.float32), (0, 0), doux_px / 2)[bord : bord + ph, bord : bord + pw]
    m = cv2.resize(flou, (pw * r, ph * r), interpolation=cv2.INTER_LINEAR)[:h, :w]
    return m if float(m.max()) > 0 else None


# Barbe : écart moyen du détail fin de la luminance (0 à 1), relevé sur les prises fabriquées après anti-grain
# (voir `tests/test_gardes_visage.py`, `test_reglage_du_seuil_de_barbe`).
TEXTURE_PEAU = 0.008
TEXTURE_BARBE = 0.025


def texture(detail, peau):
    """Écart moyen local du détail fin, calculé sur la peau seule (les bords du masque n'y comptent pas)."""
    import cv2

    d = np.abs(detail if detail.ndim == 2 else luminance(detail))
    dedans = (peau > 0.5).astype(np.float32)
    h, w = dedans.shape
    sigma = max(2.0, min(h, w) / 60)
    # Une moyenne locale : calculée sur une image réduite, puis agrandie.
    r = max(1, int(sigma // 2))
    petit = (max(1, w // r), max(1, h // r))
    somme, poids = (cv2.GaussianBlur(cv2.resize(x, petit, interpolation=cv2.INTER_AREA), (0, 0), sigma / r) for x in (d.astype(np.float32) * dedans, dedans))
    return cv2.resize(somme / np.maximum(poids, 1e-6), (w, h), interpolation=cv2.INTER_LINEAR)


def poids_barbe(detail, peau):
    """1 sur peau lisse, 0 sur texture forte, passage progressif."""
    x = np.clip((TEXTURE_BARBE - texture(detail, peau)) / (TEXTURE_BARBE - TEXTURE_PEAU), 0, 1).astype(np.float32)
    return x * x * (3 - 2 * x)


# Distance en (a, b) Lab au-delà de laquelle un pixel n'est plus de la peau de la vidéo. La clarté n'entre pas : la
# lumière la change. Relevé sur les prises fabriquées : voir `test_reglage_de_l_ecart_a_la_peau`.
ECART_PEAU = 16.0


def ecart_peau(lab_zone, peau_lab):
    """Distance (a, b) de chaque pixel à la peau de la vidéo."""
    return np.hypot(lab_zone[..., 1] - peau_lab[1], lab_zone[..., 2] - peau_lab[2])


# Une barbe (brune, noire, grise, blanche ou rousse) reste entre le gris et le ton de la peau, en (a, b) ; au-delà de
# cette distance, c'est une couleur d'objet. La clarté seule ne dit rien : un objet bleu foncé est sombre aussi.
ECART_BARBE = 12.0
PORTEE_BARBE = 2.0  # une barbe rousse est plus colorée que la peau : jusqu'à deux fois sa couleur


def couleur_de_barbe(lab_zone, peau_lab):
    """Vrai où la couleur est compatible avec des poils : peu colorée, ou dans les tons de la peau de la vidéo."""
    ab = lab_zone[..., 1:3]
    peau = np.array(peau_lab[1:3], np.float32)
    part = np.clip((ab @ peau) / max(float(peau @ peau), 1e-6), 0, PORTEE_BARBE)
    return np.linalg.norm(ab - part[..., None] * peau, axis=-1) <= ECART_BARBE


def hors_peau(lab_zone, masque, peau_lab) -> float:
    """Part des pixels du masque loin de la peau de la vidéo."""
    dedans = masque > 0.5
    n = int(dedans.sum())
    return float((ecart_peau(lab_zone[dedans], peau_lab) > ECART_PEAU).sum()) / n if n else 0.0
