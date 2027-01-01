"""Fabrique de prises d'essai : un visage DESSINÉ par le code, aux défauts connus, pour juger les corrections d'image.

Aucune photo, aucune personne filmée : des polygones posés aux points que lit la passe image (mêmes indices que
`/visages`), un mur neutre et un grain à graine constante. La piste rendue a la forme de `visages.analyser_tranche`.
Numpy seul suffit ; FFmpeg n'est demandé que pour écrire une vidéo (`dossier`).
"""
from __future__ import annotations

import math
import os
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from typing import Any

from aligneur.visages import BOUCHE, INDICES_POINTS, IRIS, LEVRES_INT, OEIL_D, OEIL_G, OVALE, PAS_MAINS, PAS_VISAGE, SOURCIL_D, SOURCIL_G

# Couleurs Lab voulues, en lumière neutre.
PEAUX = {"claire": [78, 10, 16], "moyenne": [66, 14, 22], "foncee": [40, 14, 20]}
MUR_LAB = [80, 0, 0]
BOUCHES = ("fermee", "ouverte", "dents")

# Couleurs du dessin, sRGB 0-255.
LEVRES = (150, 62, 66)
FOND_BOUCHE = (45, 14, 18)
DENTS = (214, 204, 172)
LANGUE = (190, 92, 112)
GENCIVE = (212, 128, 128)
BLANC_OEIL = (228, 226, 222)
IRIS_COULEUR = (62, 44, 32)
POILS = (48, 36, 30)

GRAIN = 0.008  # écart type, en valeurs codées 0-1
GRAINE_POILS = 5  # la barbe a son propre générateur : ses poils ne dépendent pas de `graine`
MARGE_GRAIN = 64
OCTETS_GARDES_MAX = 512 * 1024 * 1024  # au-delà, les images ne sont pas gardées en mémoire

CAS: dict[str, dict[str, Any]] = {
    "trop-blanc": {"exposition": 0.25},
    "trop-sombre": {"exposition": -0.30},
    "jaune": {"temperature": 1.0},
    "lumiere-qui-change": {"derive": 0.15},
    "main-devant-bouche": {"main": True},
    "visage-perdu": {"perdu": (0.5, 1.5)},
    "dents-langue-gencive": {"bouche": "dents"},
    "barbe": {"barbe": True},
}


@dataclass
class PriseEssai:
    images: Any  # (N, H, L, 3), RGB uint8, avant encodage ; None si la prise est trop grande pour être gardée
    chemin: str | None  # fichier vidéo, si `dossier` a été donné
    piste: dict
    peau_lab: list  # valeurs voulues, avant défaut
    mur_lab: list
    temps_sec: Any  # instant de chaque image


# sRGB ↔ CIELAB, illuminant D65.
_RGB_XYZ = ((0.4124564, 0.3575761, 0.1804375), (0.2126729, 0.7151522, 0.0721750), (0.0193339, 0.1191920, 0.9503041))
_BLANC_D65 = (0.95047, 1.0, 1.08883)


def rgb_vers_lab(rgb01):
    import numpy as np

    v = np.asarray(rgb01, np.float64)
    lineaire = np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    xyz = lineaire @ np.array(_RGB_XYZ).T / np.array(_BLANC_D65)
    f = np.where(xyz > (6 / 29) ** 3, np.cbrt(xyz), xyz / (3 * (6 / 29) ** 2) + 4 / 29)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], axis=-1)


def lab_vers_rgb(lab):
    import numpy as np

    L, a, b = np.asarray(lab, np.float64)
    fy = (L + 16) / 116
    f = np.array([fy + a / 500, fy, fy - b / 200])
    xyz = np.where(f > 6 / 29, f**3, 3 * (6 / 29) ** 2 * (f - 4 / 29)) * np.array(_BLANC_D65)
    lineaire = np.clip(np.linalg.inv(np.array(_RGB_XYZ)) @ xyz, 0, 1)
    return np.where(lineaire <= 0.0031308, 12.92 * lineaire, 1.055 * lineaire ** (1 / 2.4) - 0.055)


class _Geometrie:
    """Proportions du visage, en pixels. Le visage garde sa forme en image verticale comme horizontale."""

    def __init__(self, largeur: int, hauteur: int):
        self.cx, self.cy = largeur / 2, hauteur * 0.45
        self.rx = 0.26 * min(largeur, hauteur * 9 / 16)
        self.ry = 1.35 * self.rx

    def xy(self, dx: float, dy: float) -> tuple[float, float]:
        """Position en parts des demi-axes du visage."""
        return self.cx + dx * self.rx, self.cy + dy * self.ry


def _ellipse(x, y, ax, ay, n=48, depart=0.0, sens=1):
    return [(x + ax * math.cos(depart + sens * 2 * math.pi * k / n), y + ay * math.sin(depart + sens * 2 * math.pi * k / n)) for k in range(n)]


def _points(g: _Geometrie, ouverte: bool) -> dict[int, tuple[float, float]]:
    """Points façon MediaPipe : chaque liste d'indices tourne dans le même sens que sur un vrai maillage."""
    pos: dict[int, tuple[float, float]] = {}

    def poser(indices, x, y, ax, ay, depart, sens):
        pos.update(zip(indices, _ellipse(x, y, ax * g.rx, ay * g.ry, len(indices), depart, sens)))

    poser(OVALE, *g.xy(0, 0), 1.0, 1.0, -math.pi / 2, 1)  # 10 en haut, 152 en bas
    for indices, iris, dx in ((OEIL_G, IRIS[0], -0.38), (OEIL_D, IRIS[1], 0.38)):
        poser(indices, *g.xy(dx, -0.12), 0.2, 0.07, math.pi, -1)  # paupière basse d'abord
        pos[iris] = g.xy(dx, -0.12)
    # Sourcils : contour fermé (bord haut de la tempe vers le nez, bord bas au retour).
    for indices, cote in ((SOURCIL_G, -1), (SOURCIL_D, 1)):
        moitie = len(indices) // 2
        for k, i in enumerate(indices):
            j = k if k < moitie else len(indices) - 1 - k
            u = j / (moitie - 1)
            epaisseur = -0.035 if k < moitie else 0.035
            pos[i] = g.xy(cote * (0.61 - 0.44 * u), -0.31 - 0.03 * math.sin(math.pi * u) + epaisseur)
    poser(BOUCHE, *g.xy(0, 0.5), 0.34, 0.19 if ouverte else 0.075, math.pi, -1)  # 17 en bas, 0 en haut
    poser(LEVRES_INT, *g.xy(0, 0.5), 0.27, 0.13 if ouverte else 0.008, math.pi, -1)  # 14 en bas, 13 en haut
    return pos


def _remplir(img, sommets, couleur, dans=None):
    """Remplit un polygone (règle pair-impair) ; `dans` : masque de l'image entière qui le limite."""
    import numpy as np

    h, w = img.shape[:2]
    p = np.asarray(sommets, np.float64)
    x0, y0 = np.clip(np.floor(p.min(0)).astype(int), 0, (w, h))
    x1, y1 = np.clip(np.ceil(p.max(0)).astype(int) + 1, 0, (w, h))
    if x1 <= x0 or y1 <= y0:
        return
    ys = np.arange(y0, y1) + 0.5
    xs = np.arange(x0, x1) + 0.5
    masque = np.zeros((len(ys), len(xs)), bool)
    for (ax, ay), (bx, by) in zip(p, np.roll(p, -1, axis=0)):
        if ay == by:
            continue
        coupe = (ys >= min(ay, by)) & (ys < max(ay, by))
        xi = ax + (ys - ay) * (bx - ax) / (by - ay)
        masque ^= coupe[:, None] & (xs[None, :] < xi[:, None])
    if dans is not None:
        masque &= dans[y0:y1, x0:x1]
    img[y0:y1, x0:x1][masque] = couleur


def _masque(forme, sommets):
    import numpy as np

    m = np.zeros(forme, np.uint8)
    _remplir(m, sommets, 1)
    return m.astype(bool)


def _couleur(rgb255):
    import numpy as np

    return np.array(rgb255, np.float32) / 255.0


def _poils(img, zone, peau):
    """Poils verticaux de 1 à 2 px de long, sombres ou clairs, limités à `zone`."""
    import numpy as np

    rng = np.random.Generator(np.random.PCG64(GRAINE_POILS))
    lignes, colonnes = np.nonzero(zone)
    for part, couleur in ((0.2, _couleur(POILS) * 0.4), (0.1, peau * 0.9)):
        choisis = rng.random(len(lignes)) < part
        y, x = lignes[choisis], colonnes[choisis]
        img[y, x] = couleur
        longs = rng.random(len(y)) < 0.5
        y, x = y[longs] + 1, x[longs]
        dedans = y < zone.shape[0]
        y, x = y[dedans], x[dedans]
        img[y[zone[y, x]], x[zone[y, x]]] = couleur


def _dessiner_visage(mur, g: _Geometrie, pos, peau, bouche: str, barbe: bool):
    import numpy as np

    img = mur.copy()
    forme = img.shape[:2]

    def contour(indices):
        return [pos[i] for i in indices]

    _remplir(img, contour(OVALE), peau)
    # Nez : un simple trait d'ombre.
    _remplir(img, [g.xy(0.0, -0.02), g.xy(0.09, 0.22), g.xy(-0.04, 0.23), g.xy(0.03, 0.19)], peau * 0.82)
    if barbe:
        menton = [g.xy(-0.95, 0.22), g.xy(-0.4, 0.4), g.xy(0.0, 0.31), g.xy(0.4, 0.4), g.xy(0.95, 0.22), g.xy(0.8, 1.05), g.xy(-0.8, 1.05)]
        zone = _masque(forme, menton) & _masque(forme, contour(OVALE))
        img[zone] = _couleur(POILS) * 0.7 + peau * 0.3
        _poils(img, zone, peau)
    for oeil, iris in ((OEIL_G, IRIS[0]), (OEIL_D, IRIS[1])):
        _remplir(img, contour(oeil), _couleur(BLANC_OEIL))
        _remplir(img, _ellipse(*pos[iris], 0.075 * g.rx, 0.055 * g.ry), _couleur(IRIS_COULEUR), dans=_masque(forme, contour(oeil)))
    for sourcil in (SOURCIL_G, SOURCIL_D):
        _remplir(img, contour(sourcil), _couleur(POILS))
    _remplir(img, contour(BOUCHE), _couleur(LEVRES))
    if bouche != "fermee":
        _remplir(img, contour(LEVRES_INT), _couleur(FOND_BOUCHE))
    if bouche == "dents":
        dedans = _masque(forme, contour(LEVRES_INT))

        def bande(haut, bas, couleur):
            _remplir(img, [g.xy(-0.3, haut), g.xy(0.3, haut), g.xy(0.3, bas), g.xy(-0.3, bas)], _couleur(couleur), dans=dedans)

        _remplir(img, _ellipse(*g.xy(0, 0.6), 0.2 * g.rx, 0.07 * g.ry), _couleur(LANGUE), dans=dedans)
        bande(0.36, 0.41, GENCIVE)
        bande(0.41, 0.49, DENTS)
        bande(0.605, 0.64, DENTS)
        for k in range(-3, 4):  # séparations des dents du haut
            _remplir(img, [g.xy(k * 0.06 - 0.003, 0.41), g.xy(k * 0.06 + 0.003, 0.41), g.xy(k * 0.06 + 0.003, 0.49), g.xy(k * 0.06 - 0.003, 0.49)], _couleur(DENTS) * np.float32(0.7), dans=dedans)
    return img


# Les 21 points MediaPipe Hands, en parts des demi-axes du visage : poignet, pouce, puis quatre doigts (base → bout).
_POINTS_MAIN = ((0.0, 0.8), (-0.18, 0.75), (-0.29, 0.69), (-0.37, 0.62), (-0.42, 0.55)) + tuple(
    (-0.3 + 0.2 * k, y) for k in range(4) for y in (0.48, 0.37, 0.26, 0.16)
)
_PAUME = (0, 5, 9, 13, 17)


def _dessiner_main(img, g: _Geometrie, peau):
    """Une main ouverte devant la bouche : paume (pouce replié dedans) et quatre doigts."""
    teinte = peau * 0.92
    _remplir(img, _ellipse(*g.xy(0, 0.6), 0.46 * g.rx, 0.24 * g.ry), teinte)
    for k in range(4):
        x, y = g.xy(-0.3 + 0.2 * k, 0.34)
        _remplir(img, _ellipse(x, y, 0.085 * g.rx, 0.22 * g.ry), teinte if k % 2 else teinte * 0.95)


def _main_lue(g: _Geometrie, largeur: int, hauteur: int, t: float) -> dict:
    """La main dessinée, telle que `visages.analyser_tranche` la rend (côté inconnu : absent)."""
    pos = [g.xy(dx, dy) for dx, dy in _POINTS_MAIN]
    points = [[round(float(x) / largeur, 4), round(float(y) / hauteur, 4), 0.0] for x, y in pos]
    x, y = (sum(points[i][axe] for i in _PAUME) / len(_PAUME) for axe in (0, 1))
    return {"t": round(t, 3), "x": round(x, 4), "y": round(y, 4), "ouverte": True, "points": points}


def _temps(n: int, ips: int, cadence_variable: bool, graine: int):
    """Instants des images, et l'expression FFmpeg `setpts` qui les reproduit (même formule des deux côtés)."""
    import numpy as np

    k = np.arange(n, dtype=np.float64)
    if not cadence_variable:
        return k / ips, None
    phase = float(graine % 7)
    # Écarts entre 0,4 et 1,6 image : la dérivée de k + 0,35 sin(1,7 k) reste positive.
    temps = (k + 0.35 * (np.sin(1.7 * k + phase) - math.sin(phase))) / ips
    expression = f"(N+0.35*(sin(1.7*N+{phase})-sin({phase})))/{ips}/TB"
    return temps, expression


def _ouvrir_encodeur(dossier: str, largeur: int, hauteur: int, ips: int, setpts: str | None):
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg absent : impossible d'écrire la vidéo.")
    os.makedirs(dossier, exist_ok=True)
    descripteur, chemin = tempfile.mkstemp(prefix="prise-", suffix=".mp4", dir=dossier)
    os.close(descripteur)
    filtres = "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"
    cadence = []
    if setpts:
        filtres += f",settb=1/90000,setpts='{setpts}'"
        cadence = ["-fps_mode", "passthrough", "-enc_time_base", "1/90000", "-video_track_timescale", "90000"]
    commande = ["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{largeur}x{hauteur}", "-r", str(ips), "-i", "pipe:0",
                "-vf", filtres, *cadence, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16", "-bf", "0", chemin]
    return subprocess.Popen(commande, stdin=subprocess.PIPE), chemin


def fabriquer_prise(carnation="moyenne", exposition=0.0, temperature=0.0, derive=0.0,
                    bouche="fermee", main=False, perdu=None, *,
                    barbe=False, largeur=270, hauteur=480, duree_sec=2.0, ips=25,
                    cadence_variable=False, graine=1, dossier=None) -> PriseEssai:
    """Une prise au visage dessiné. `exposition`, `temperature` et `derive` sont des défauts appliqués à l'image codée ;
    `perdu` = (début, fin) en secondes sans visage ; `dossier` : écrit aussi la vidéo (largeur et hauteur paires)."""
    import numpy as np

    if carnation not in PEAUX:
        raise ValueError(f"carnation inconnue : {carnation}")
    if bouche not in BOUCHES:
        raise ValueError(f"bouche inconnue : {bouche}")
    if dossier and (largeur % 2 or hauteur % 2):
        raise ValueError(f"vidéo impossible en {largeur}x{hauteur} : largeur et hauteur doivent être paires.")
    n = max(1, int(round(duree_sec * ips)))
    gardees = n * largeur * hauteur * 3 <= OCTETS_GARDES_MAX
    if not gardees and not dossier:
        raise ValueError("prise trop grande pour la mémoire : donner `dossier`.")
    temps, setpts = _temps(n, ips, cadence_variable, graine)

    g = _Geometrie(largeur, hauteur)
    peau = lab_vers_rgb(PEAUX[carnation]).astype(np.float32)
    pos = _points(g, bouche != "fermee")
    points = [[round(float(pos[i][0]) / largeur, 4), round(float(pos[i][1]) / hauteur, 4)] for i in INDICES_POINTS]
    ovale = np.array([pos[i] for i in OVALE])
    (bx0, by0), (bx1, by1) = np.maximum(ovale.min(0), 0).astype(int), ovale.max(0).astype(int)

    mur = np.empty((hauteur, largeur, 3), np.float32)
    mur[:] = lab_vers_rgb(MUR_LAB).astype(np.float32)
    scenes: dict[bool, Any] = {}

    def scene(vu: bool):
        if vu not in scenes:
            img = _dessiner_visage(mur, g, pos, peau, bouche, barbe) if vu else mur.copy()
            if main:
                _dessiner_main(img, g, peau)
            scenes[vu] = img
        return scenes[vu]

    # Un seul champ de grain, lu à un décalage différent pour chaque image.
    rng = np.random.Generator(np.random.PCG64(graine))
    champ = rng.standard_normal((hauteur + MARGE_GRAIN, largeur + MARGE_GRAIN), dtype=np.float32) * np.float32(GRAIN)
    decalages = rng.integers(0, MARGE_GRAIN, size=(n, 2))

    images = np.empty((n, hauteur, largeur, 3), np.uint8) if gardees else None
    piste: dict[str, Any] = {"index": 0, "t": [], "points": [], "trouve": [], "luminances": [], "mains": []}
    encodeur, chemin = _ouvrir_encodeur(dossier, largeur, hauteur, ips, setpts) if dossier else (None, None)
    try:
        for k in range(n):
            t = float(temps[k])
            vu = not (perdu and perdu[0] <= t < perdu[1])
            dy, dx = decalages[k]
            f = scene(vu) + champ[dy: dy + hauteur, dx: dx + largeur, None]
            avance = t / float(temps[-1]) if n > 1 else 0.0
            lumiere = (1 + exposition) * (1 + derive * avance)
            f *= np.array([lumiere * (1 + 0.12 * temperature), lumiere, lumiere * (1 - 0.12 * temperature)], np.float32)
            np.clip(f, 0, 1, out=f)
            f *= 255
            f += 0.5
            code = f.astype(np.uint8)
            if images is not None:
                images[k] = code
            if encodeur:
                encodeur.stdin.write(code.data)
            if k % PAS_VISAGE == 0:
                piste["t"].append(round(t, 3))
                piste["points"].append([list(p) for p in points] if vu else [[0.0, 0.0] for _ in points])
                piste["trouve"].append(vu)
                if vu:
                    zone = code[by0:by1, bx0:bx1].astype(np.float32)
                    piste["luminances"].append(float((zone[..., 0] * 0.299 + zone[..., 1] * 0.587 + zone[..., 2] * 0.114).mean()))
            if main and k % PAS_MAINS == 0:
                piste["mains"].append(_main_lue(g, largeur, hauteur, t))
    finally:
        if encodeur:
            encodeur.stdin.close()
            code_retour = encodeur.wait()
    if encodeur and code_retour != 0:
        raise RuntimeError(f"ffmpeg a échoué (code {code_retour}).")
    return PriseEssai(images, chemin, piste, list(PEAUX[carnation]), list(MUR_LAB), temps)
