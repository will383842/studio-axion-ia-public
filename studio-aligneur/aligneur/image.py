"""
Route `/image` (plan facecam v4, lot B ; n° 7, 8, 9, 17, 34) : l'image de la vidéo face caméra, en DEUX étapes.

ÉTAPE « passe » (par défaut) — UNE SEULE passe Python sur la BANDE UTILE de la prise (≈ 1600 × 2160 : la colonne 9:16
avec la marge des zooms), dans le temps de la prise (rétablir une coupe ne la relance jamais) :
  0. préparation par FFmpeg : rotation, HLG/PQ → SDR BT.709 (`zscale` + tonemap `hable`), 25 i/s, découpe de la bande ;
  1. ANTI-GRAIN AVANT tout éclaircissement : moyenne temporelle adaptative au mouvement sur toute l'image, renforcée
     dans la boîte du visage (n° 34) ;
  2. lumière virtuelle douce sur le visage et le cou seuls (prototype `lumiere-prototype.py`), fond jamais assombri ni
     flouté (aucun détourage), gain global FIXE pour toute la vidéo (aucun pompage), plafonné ;
  3. bonne mine (prototype `bonne-mine-prototype.py`) dans le seul masque de la peau : teint plus lumineux et plus
     chaud, cernes éclaircies, peau lissée en gardant 75 % du grain, effet réduit du côté déjà éclairé (la tache orangée
     du prototype) ; yeux à peine plus clairs et seule netteté de l'image (jamais sur la peau) ;
  4. dents : seulement bouche ouverte, fondu sur 3 images, jamais plus claires que le blanc des yeux ;
  5. couleurs mesurées UNE fois par vidéo sur la peau et le mur (jamais l'image entière : le pull bleu de F0 rendait
     tout orange), vers le « Look Will » de référence s'il existe (correspondance Lab), puis la LUT du format ;
  6. intermédiaire 10 bits quasi sans perte (x264 10 bits, crf 8, une image clé par seconde) déposé sur R2.
  Crans Moins / Juste / Plus pour lumière, couleurs, mine et dents. `parametres.retouche` (C-02b), s'il est là : cinq
  facteurs de 0 à 1 à la place des crans lumière, mine et dents (0 = l'étape n'est pas exécutée). Mesures rendues : luminance et BRUIT du visage
  avant / après (contrôle : jamais plus de bruit que l'original), teinte de la peau, ΔE00 avec la référence.

ÉTAPE « cadrage » — à partir de l'intermédiaire : chaque plan de la réalisation (cadre fixe dans la source, temps de
la prise) est découpé, recadré et mis à 1080 × 1920 (lanczos), puis les plans sont mis bout à bout dans le temps du
montage avec le son monté (`/son`). Sortie : la piste montée 10 bits, PRÉ-CADRÉE (`sourcePreCadree`, lot C), et les
contrôles machine (n° 24) : noirs, images figées, image isolée à une coupe, niveau sonore, synchro son-image.
"""
from __future__ import annotations

import json
import math
import os
import re
import shutil
import subprocess
import time
from types import SimpleNamespace
import urllib.request
from typing import Callable

from .media import (
    ETIQUETTES_BT709,
    IMAGES_PAR_SEC,
    ErreurTravail,
    cle,
    depot,
    deposer_fichier,
    entree,
    executer,
    filtre_preparation,
    filtre_conversion_sdr,
    fils_ffmpeg,
    lire_images,
    lire_json_gz,
    nettoyer_dossier,
    options_fils,
    parametre,
    sonder,
    tranches,
)

CRANS = {"moins": 0.6, "juste": 1.0, "plus": 1.4}
# Cadence de la passe : 25 i/s par défaut (comportement d'origine) ; `parametres.imagesParSec` la règle de 12 à 60.
CLES_RETOUCHE = ("lissage", "mine", "lumiere", "cernesYeux", "dents")
IMAGES_PAR_SEC_MIN = 12
IMAGES_PAR_SEC_MAX = 60
PREROLL_IMAGES = 10
CRF_INTERMEDIAIRE = 8
# Gardes du visage : un masque (peau, cernes, yeux, bouche, teinte du cou) au-delà de ce seuil fait partie du support.
SEUIL_SUPPORT = 1 / 1024
ECHANTILLONS_MESURE = 12
# Hauteur utile : plus petite échelle acceptée ; budget : images chronométrées et marge de l'estimation.
ECHELLE_MIN = 0.3
IMAGES_CHRONO = 10
MARGE_BUDGET = 1.1
# Indices MediaPipe (mêmes listes que visages.py).
from .visages import BOUCHE, IRIS, LEVRES_INT, OEIL_D, OEIL_G, OVALE, SOURCIL_D, SOURCIL_G  # noqa: E402

# Découpe en petits modules : tout ce qui est parti reste accessible par `aligneur.image`.
from .apercu import boite_visage_a  # noqa: E402
from . import controle_image  # noqa: E402
from .couleurs import LUMA, bruit, delta_e00, lab, luminance  # noqa: E402
from .dents import (  # noqa: E402
    CLARTE_MAX,
    JAUNE_MAX,
    fondu_dents,
    plafond_dents,
    poids_bouche,
    retoucher_dents,
    retoucher_dents_douces,
)
from .lumiere_stable import courbe_exposition, gain_a, mesures_sures  # noqa: E402
from .gardes_visage import (  # noqa: E402
    FONDU_IMAGES,
    HORS_PEAU_MAX,
    PART_INCERTAINE_MAX,
    aires_ovale,
    confiance_retouche,
    couleur_de_barbe,
    dans_la_surface,
    hors_peau,
    masque_mains,
    part_incertaine,
    surface_mediane,
)
from .masquage import masquer_visages  # noqa: E402
from .peau import (  # noqa: E402
    LISSAGE_PEAU_DEFAUT,
    adoucir_peau,
    cote_eclaire,
    facteur_lissage_peau,
    forme_cou,
    garde_barbe,
    masques_visage,
    poids_lissage_peau,
    poly,
    teinter_peau,
    tons_de_peau,
    zone_visage,
)
from .teint import (  # noqa: E402
    ASSOMBRI_FOND,
    CIBLE_VISAGE_Y,
    COU_SOUS_MENTON,
    GAIN_GLOBAL_MAX,
    GAIN_GLOBAL_MIN,
    MUR_AB_DEFAUT,
    TEINTE_PEAU_DEG,
    TEINTES,
    carte_gain,
    cible_deplacee,
    mesurer_image,
    part_brulee,
    reglages_video,
    regler_vers_cible,
)


# --------------------------------------------------------------------------------------------------------------------
# Points du visage interpolés à chaque image
# --------------------------------------------------------------------------------------------------------------------

# Personne suivie (marque `personneSuivie` des points) : un trou de détection plus court est un clignement du détecteur.
TROU_MIN_SEC = 0.4
FONDU_PRESENCE_SEC = 0.2


def _absences(t, ok) -> list[tuple[float, float]]:
    """Intervalles (dernier instant vu avant, premier instant revu) des trous de plus de `TROU_MIN_SEC` ; sans fin connue
    du côté d'un bord de la prise."""
    pas = float(t[1] - t[0]) if len(t) > 1 else 0.0
    trous, k, n = [], 0, len(t)
    while k < n:
        if ok[k]:
            k += 1
            continue
        fin = k
        while fin < n and not ok[fin]:
            fin += 1
        duree = (float(t[fin]) if fin < n else float(t[-1]) + pas) - float(t[k])
        # Toute la prise sans la personne : absente, quelle que soit sa durée.
        if duree > TROU_MIN_SEC + 1e-6 or (k == 0 and fin == n):
            trous.append((float(t[k - 1]) if k else float("-inf"), float(t[fin]) if fin < n else float("inf")))
        k = fin
    return trous


class Points:
    """Points du visage (json.gz de `/visages`), interpolés à l'instant demandé, en pixels de la bande."""

    def __init__(self, donnees: dict, largeur_source: int, hauteur_source: int, bande_x: int):
        import numpy as np

        self.indices = {idx: k for k, idx in enumerate(donnees["indices"])}
        self.t = np.asarray(donnees["t"], dtype=np.float64)
        n = len(self.t)
        self.p = np.asarray(donnees["points"], dtype=np.float32).reshape(n, -1, 2)
        self.ok = np.asarray(donnees.get("confiance", [1] * n), dtype=bool)
        self.echelle = np.array([largeur_source, hauteur_source], dtype=np.float32)
        self.decalage = np.array([bande_x, 0], dtype=np.float32)
        self.absences = _absences(self.t, self.ok) if donnees.get("personneSuivie") is True else []

    def presence(self, t: float) -> float:
        """1 : retoucher ; 0 : ne rien faire ; entre les deux : fondu, posé pendant que la personne est là."""
        p = 1.0
        for depart, retour in self.absences:
            if depart <= t <= retour:
                return 0.0
            ecart = depart - t if t < depart else t - retour
            p = min(p, ecart / FONDU_PRESENCE_SEC)
        return p if p < 1.0 - 1e-6 else 1.0

    def a(self, t: float):
        import numpy as np

        if len(self.t) == 0:
            return None
        k = int(np.searchsorted(self.t, t))
        if k <= 0:
            pts = self.p[0]
        elif k >= len(self.t):
            pts = self.p[-1]
        else:
            r = (t - self.t[k - 1]) / max(self.t[k] - self.t[k - 1], 1e-6)
            pts = self.p[k - 1] * (1 - r) + self.p[k] * r
        return (pts * self.echelle - self.decalage).astype(np.float32)

    def liste(self, pts, indices: list[int]):
        return pts[[self.indices[i] for i in indices]]


# --------------------------------------------------------------------------------------------------------------------
# Gardes du visage (`parametres.gardesVisage`)
# --------------------------------------------------------------------------------------------------------------------

class Gardes:
    """Ce que la vidéo entière dit avant la première tranche : courbe de confiance, mains, peau, aire de l'ovale."""

    def __init__(self, P: Points | None, piste: dict | None, reglages: dict, peau_lab, duree: float, cadence: int, origine_x: int):
        import numpy as np

        self.origine_x = origine_x
        self.mains = (piste or {}).get("mains") or []
        self.piste_absente = piste is None
        self.peau_lab = peau_apres_technique(peau_lab, reglages) if peau_lab is not None else None
        self.mediane = 0.0
        self.part = 0.0
        self.courbe = ([0.0], [1.0])
        if P is not None and len(P.t):
            aires = aires_ovale(P.p[:, [P.indices[i] for i in OVALE]] * P.echelle)
            self.mediane = surface_mediane(aires, P.ok)
            self.part = part_incertaine(P.ok, aires)
            self.courbe = confiance_retouche(P.t, P.ok, cadence)
        self.images_incertaines = int(round(self.part * duree * cadence))
        self.coupee = self.part > PART_INCERTAINE_MAX
        if self.coupee:
            self.courbe = ([0.0], [0.0])


def peau_apres_technique(peau_lab, reglages: dict):
    """La peau mesurée sur la prise, après le gain et la balance que reçoit toute l'image."""
    import cv2
    import numpy as np

    rgb = cv2.cvtColor(np.array([[peau_lab]], np.float32), cv2.COLOR_Lab2RGB)
    gains = np.array([float(x) ** (1 / 2.2) for x in reglages.get("balance", (1, 1, 1))], np.float32) * float(reglages.get("gain", 1.0))
    return [float(v) for v in lab(np.clip(rgb * gains, 0, 1))[0, 0]]


def detail_fin(rgb01):
    import cv2

    y = luminance(rgb01)
    return y - cv2.GaussianBlur(y, (0, 0), 2.0)


# --------------------------------------------------------------------------------------------------------------------
# Traitement d'une image
# --------------------------------------------------------------------------------------------------------------------

class Passe:
    """État de la passe (image précédente pour l'anti-grain, poids des dents pour le fondu sur 3 images)."""

    def __init__(self, P: Points | None, reglages: dict, crans: dict, forme, lissage_peau: float | None = None,
                 retouche: dict | None = None, gardes: Gardes | None = None, courbe: dict | None = None,
                 dents: dict | None = None, sans_retouche: bool = False):
        self.P = P
        self.r = reglages
        self.c = crans
        self.precedente = None
        self.y_precedente = None
        self.poids_dents = 0.0
        self.forme = forme
        # `parametres.lissagePeau` (0 à 1) ; None = absent, facteur d'origine 0,5.
        self.lissage = lissage_peau
        # `parametres.retouche` (cinq facteurs) ; None = absent : les crans, comme avant. Tout à 0 = niveau « Aucun ».
        self.retouche = retouche
        self.sans_retouche = retouche is not None and not any(retouche.values())
        # Budget dépassé (C-08a) : ni lumière locale ni retouche du visage ; anti-grain, gain global et balance restent.
        self.budget_depasse = sans_retouche
        # Courbe de lumière stable (C-04) ; None = réglage absent.
        self.courbe = courbe
        # Dents douces (C-06) : {jaune, clarte, instants, poids, peauL, plafond} ; None = calcul d'origine.
        self.dents = dents
        # Gardes du visage ; None = réglage absent, aucune ne joue.
        self.gardes = gardes
        self.t = 0.0
        self.confiance = 1.0
        self.presence = 1.0
        self.garde_masque: float | None = None
        self.masque_refuse = False
        self.mesurer_gardes = False
        self.mesures_gardes: list[dict] = []

    # 1. Anti-grain AVANT tout éclaircissement : moyenne temporelle adaptative au mouvement (poids α / (1 + (écart/σ)²)).
    def anti_grain(self, f, zone):
        import cv2
        import numpy as np

        y = cv2.cvtColor(f, cv2.COLOR_RGB2GRAY)
        if self.precedente is None:
            self.precedente, self.y_precedente = f, y
            return f
        ecart = cv2.absdiff(y, self.y_precedente)
        poids = cv2.divide(0.45, 1.0 + cv2.multiply(ecart, ecart, scale=1 / 0.025**2), dtype=cv2.CV_32F)
        if zone is not None:
            y0, y1, x0, x1 = zone
            # Visage : débruitage renforcé (boîte du visage seulement, n° 34).
            e = ecart[y0:y1, x0:x1]
            poids[y0:y1, x0:x1] = cv2.divide(0.6, 1.0 + cv2.multiply(e, e, scale=1 / 0.03**2), dtype=cv2.CV_32F)
        # sortie = f + poids × (précédente − f), sans tableau intermédiaire de plus.
        sortie = np.subtract(self.precedente, f)
        np.multiply(sortie, poids[..., None], out=sortie)
        np.add(sortie, f, out=sortie)
        self.precedente, self.y_precedente = sortie, cv2.cvtColor(sortie, cv2.COLOR_RGB2GRAY)
        return sortie

    # 2. Lumière virtuelle sur le visage et le cou (carte au 1/8, à bord doux, agrandie). Le gain est
    # appliqué en valeurs codées (gamma) ; la balance des blancs, calculée en lumière linéaire, y est ramenée (^1/2,2).
    def lumiere(self, f, pts):
        import cv2
        import numpy as np

        h, w = f.shape[:2]
        ovale = self.P.liste(pts, OVALE) if pts is not None and self.P is not None else None
        cran = self.c.get("lumiere", 1.0) if self.retouche is None else self.retouche["lumiere"]
        cran *= self.confiance
        if self.presence < 1:
            cran *= self.presence
        # La courbe corrige l'image entière, comme le réglage d'un appareil : la confiance du visage n'y touche pas.
        gain = carte_gain(h, w, self.r["gain"] * gain_a(self.courbe, self.t), ovale if cran else None, cran)
        gain = cv2.resize(gain.astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
        b = np.array([float(x) ** (1 / 2.2) for x in self.r["balance"]], np.float32)
        sortie = np.multiply(f, gain[..., None])
        np.multiply(sortie, b, out=sortie)
        # Épaule douce : les hautes lumières ne brûlent pas (seuls les pixels au-delà du seuil sont touchés).
        seuil = 0.92
        haut = sortie > seuil
        if haut.any():
            sortie[haut] = seuil + (1 - seuil) * np.tanh((sortie[haut] - seuil) / (1 - seuil))
        return sortie

    # 3-4-5. Bonne mine, dents, teinte de la peau, netteté des yeux : dans la zone du visage seulement.
    def visage(self, f, pts, bouche: float):
        import cv2
        import numpy as np

        if pts is None or self.P is None:
            return f
        if self.presence <= 0:
            # La personne suivie est partie : un autre visage n'est pas retouché ; les fondus repartiront de son retour.
            self.poids_dents = 0.0
            self.garde_masque = None
            return f
        t = self.retouche
        douces = self.dents
        if douces is not None and not (douces["jaune"] or douces["clarte"]):
            douces = None
        # `parametres.dents` remplace le facteur des dents du niveau et celui des crans.
        peau_retouchee = t is None or bool(t["lissage"] or t["mine"] or t["cernesYeux"])
        if not peau_retouchee and (douces is None if self.dents is not None else not t["dents"]):
            return f
        g = self.gardes
        if g is not None and self.confiance <= 0:
            # Visage incertain : l'image reçue, telle quelle ; les fondus repartent de l'instant du retour.
            self.poids_dents = fondu_dents(self.poids_dents, bouche)
            self.garde_masque = None
            return f
        # Zone serrée autour de l'ovale (les masques n'en débordent que par leur flou).
        y0, y1, x0, x1 = zone_visage(pts, self.P, f.shape, 0.12)
        if g is not None:
            # La teinte descend au cou : la zone de calcul descend d'autant.
            ovale = self.P.liste(pts, OVALE)
            bas = float(ovale[:, 1].max() + COU_SOUS_MENTON * (ovale[:, 1].max() - ovale[:, 1].min()))
            y1 = max(y1, min(f.shape[0], int(math.ceil(bas)) + 1))
        zone = f[y0:y1, x0:x1].astype(np.float32)
        if zone.size == 0:
            return f
        # Masques et lissage à mi-définition (ils sont flous de toute façon), agrandis ensuite : 4 fois moins de calcul.
        zh, zw = zone.shape[:2]
        demi = masques_visage((max(2, zh // 2), max(2, zw // 2)), self.P, pts * 0.5, (y0 * 0.5, x0 * 0.5))
        m = {k: (cv2.resize(v, (zw, zh), interpolation=cv2.INTER_LINEAR) if isinstance(v, np.ndarray) else v * 2) for k, v in demi.items()}
        # Un facteur par étape : ceux des crans (comme avant), ou ceux du niveau de retouche.
        if t is None:
            mine = cernes = clarte = self.c.get("mine", 1.0)
            nettete, dents, lissage = 1.0, self.c.get("dents", 1.0), None
        else:
            mine, lissage, dents = t["mine"], t["lissage"], t["dents"]
            cernes = clarte = nettete = t["cernesYeux"]
        peau = m["peau"]
        u = max(1, int(m["taille"] / 60))
        teinte, lissage_garde = None, None
        if g is not None:
            ovale = self.P.liste(pts, OVALE) - np.array([x0, y0], np.float32)
            lissage_garde = garde_barbe(peau, ovale)
            if not self.suivre_masque(zone, demi["peau"], ovale, lissage_garde):
                self.poids_dents = fondu_dents(self.poids_dents, bouche)
                return f
            if g.peau_lab is not None:
                sous = float((self.P.liste(pts, BOUCHE)[:, 1] - y0).max())
                geometrie = cv2.resize(forme_cou(demi["peau"].shape, ovale * 0.5, sous * 0.5), (zw, zh), interpolation=cv2.INTER_LINEAR)
                cou = geometrie * tons_de_peau(zone, g.peau_lab)
                teinte = np.maximum(peau, cou)
        if not peau_retouchee or lissage == 0:
            cote = cote_eclaire(zone, peau)
        else:
            douce, cote = adoucir_peau(zone, peau, u, garde=lissage_garde)
            # Avec un niveau, le poids est la peau × `lissage`, sans la mine.
            if lissage is None:
                k = poids_lissage_peau(peau, mine, facteur_lissage_peau(self.lissage))[..., None]
            else:
                k = poids_lissage_peau(peau, 1.0, lissage)[..., None]
            zone = zone * (1 - k) + douce * k
        if peau_retouchee:
            zone = teinter_peau(zone, m, cote, mine, self.r["decalagePeau"], cernes, teinte=teinte)
        # Yeux : à peine plus clairs, seule netteté de l'image.
        if nettete or clarte:
            ye = m["yeux"][..., None]
            net = zone + 0.6 * nettete * (zone - cv2.GaussianBlur(zone, (0, 0), 1.5))
            zone = (zone * (1 - ye) + net * ye) * (1 + 0.04 * clarte * ye)
        # Dents : bouche ouverte seulement, fondu sur 3 images ; jamais plus claires que le blanc des yeux.
        self.poids_dents = fondu_dents(self.poids_dents, bouche)
        if self.dents is None:
            if dents:
                retoucher_dents(zone, m, self.poids_dents, dents, u)
        elif douces is not None:
            m["largeur_image"] = f.shape[1]
            poids = float(np.interp(self.t, douces["instants"], douces["poids"])) if len(douces["instants"]) else 0.0
            retoucher_dents_douces(zone, m, poids, douces, douces["peauL"], douces["plafond"], u)
        # Écrit en place : `f` est déjà une image neuve (sortie de la lumière), aucune copie de l'image entière.
        avant = f[y0:y1, x0:x1].copy() if self.presence < 1 else None
        if g is None:
            f[y0:y1, x0:x1] = np.clip(zone, 0, 1)
        else:
            self.poser(f[y0:y1, x0:x1], zone, m, teinte, (y0, x0), pts)
        if avant is not None:
            f[y0:y1, x0:x1] = avant + (f[y0:y1, x0:x1] - avant) * self.presence
        return f

    def suivre_masque(self, zone, peau_demi, ovale, lissage_garde) -> bool:
        """Garde du masque : aire de l'ovale invraisemblable, ou masque posé sur autre chose que de la peau → cible 0.
        Le poids suit sa cible de 1/6 par image au plus ; faux = aucune retouche sur cette image."""
        import cv2

        g = self.gardes
        plausible = dans_la_surface(float(aires_ovale(ovale)), g.mediane)
        if plausible and g.peau_lab is not None:
            petit = cv2.resize(zone, (peau_demi.shape[1], peau_demi.shape[0]), interpolation=cv2.INTER_AREA)
            # La barbe (texturée, et d'une couleur de poils) n'est pas un masque faux : elle seule n'est pas comparée à la
            # peau. Un objet texturé et coloré l'est.
            lisse = cv2.resize(lissage_garde(zone - cv2.GaussianBlur(zone, (0, 0), 2.0)), (peau_demi.shape[1], peau_demi.shape[0]), interpolation=cv2.INTER_AREA)
            couleurs = lab(petit)
            barbe = (lisse <= 0.5) & couleur_de_barbe(couleurs, g.peau_lab)
            plausible = hors_peau(couleurs, peau_demi * ~barbe, g.peau_lab) <= HORS_PEAU_MAX
        cible = 1.0 if plausible else 0.0
        self.masque_refuse = not plausible
        if self.garde_masque is None:
            self.garde_masque = cible
        else:
            self.garde_masque += max(-1 / FONDU_IMAGES, min(1 / FONDU_IMAGES, cible - self.garde_masque))
        return self.garde_masque > 0

    def poser(self, ici, zone, m: dict, teinte, origine, pts) -> None:
        """`ici` (vue sur l'image) + W × (zone retouchée − ici). W = confiance × garde du masque × (1 − main) × support ;
        à 0, le pixel reste EXACTEMENT celui reçu. `zone` est modifiée."""
        import numpy as np

        g = self.gardes
        y0, x0 = origine
        support = (m["peau"] > SEUIL_SUPPORT) | (m["cerne"] > SEUIL_SUPPORT) | (m["yeux"] > SEUIL_SUPPORT) | (m["bouche"] > SEUIL_SUPPORT)
        if teinte is not None:
            support |= teinte > SEUIL_SUPPORT
        poids = support.astype(np.float32)
        poids *= self.confiance * (1.0 if self.garde_masque is None else self.garde_masque)
        ovale = self.P.liste(pts, OVALE)
        mains = masque_mains(g.mains, self.t, poids.shape, (y0, x0 + g.origine_x), self.P.echelle, float(ovale[:, 0].max() - ovale[:, 0].min()))
        if mains is not None:
            poids *= 1 - mains
        np.clip(zone, 0, 1, out=zone)
        zone -= ici
        zone *= poids[..., None]
        avant = ici.copy() if self.mesurer_gardes else None
        ici += zone
        if avant is not None:
            self.mesures_gardes.append(ecarts_mesures(avant, ici, m["peau"], teinte, float(ovale[:, 1].max()) - y0))

    def traiter(self, f, t: float, bouche: float):
        import numpy as np

        pts = self.P.a(t) if self.P is not None else None
        self.t = t
        self.presence = self.P.presence(t) if self.P is not None else 1.0
        if self.presence <= 0:
            self.poids_dents = 0.0
        if self.gardes is not None:
            self.confiance = float(np.interp(t, *self.gardes.courbe))
            self.masque_refuse = False
        zone = zone_visage(pts, self.P, f.shape, 0.2) if pts is not None and self.P is not None and self.presence > 0 else None
        if self.budget_depasse:
            return self.lumiere(self.anti_grain(f, zone), None)
        if not self.sans_retouche:
            f = self.anti_grain(f, zone)
        f = self.lumiere(f, pts)
        return self.visage(f, pts, bouche)


def ecarts_mesures(avant, apres, peau, teinte, menton: float) -> dict:
    """Détail fin gardé sur la peau et écart visage / cou (ΔE00 des couleurs moyennes), avant et après la retouche."""
    import numpy as np

    mesure: dict = {}
    visage = peau > 0.6
    if visage.sum() < 100:
        return mesure
    d_avant, d_apres = float(np.std(detail_fin(avant)[visage])), float(np.std(detail_fin(apres)[visage]))
    if d_avant > 0:
        mesure["detailConserve"] = d_apres / d_avant
    if teinte is None:
        return mesure
    cou = (teinte > 0.5) & (peau < 0.1)
    cou[: max(0, int(menton))] = False
    if cou.sum() < 100:
        return mesure
    for nom, image_lue in (("ecartCouAvant", avant), ("ecartCouApres", apres)):
        couleurs = lab(image_lue)
        mesure[nom] = delta_e00(tuple(couleurs[visage].mean(0).tolist()), tuple(couleurs[cou].mean(0).tolist()))
    return mesure


def resultat_gardes(g: Gardes, masques_refuses: int, mesures: list[dict]) -> dict:
    """`gardes` du résultat de la passe : des nombres et des oui / non."""
    import numpy as np

    def mediane(nom):
        v = [m[nom] for m in mesures if nom in m]
        return round(float(np.median(v)), 3) if v else None

    return {
        "imagesIncertaines": g.images_incertaines,
        "partIncertaine": round(g.part, 4),
        "masquesRefuses": masques_refuses,
        "retoucheCoupee": g.coupee,
        "raison": "visage-incertain" if g.coupee else None,
        "detailConserve": mediane("detailConserve"),
        "ecartCouAvant": mediane("ecartCouAvant"),
        "ecartCouApres": mediane("ecartCouApres"),
        "mainsSansPoints": sum(1 for m in g.mains if not m.get("points")),
        "pisteAbsente": g.piste_absente,
    }


# --------------------------------------------------------------------------------------------------------------------
# Étape « passe »
# --------------------------------------------------------------------------------------------------------------------

def bande_utile(sonde: dict, demandee: dict | None) -> dict:
    """La colonne 9:16 avec la marge des zooms (≈ 1600 × 2160 sur une source 4K horizontale), en pixels pairs."""
    w, h = sonde["largeur"], sonde["hauteur"]
    if isinstance(demandee, dict) and "x" in demandee and "largeur" in demandee:
        largeur = int(min(w, max(64, int(demandee["largeur"]))))
        x = int(min(max(0, int(demandee["x"])), w - largeur))
    else:
        largeur = int(min(w, round(h * 9 / 16 * 1.35)))
        x = (w - largeur) // 2
    largeur -= largeur % 2
    x -= x % 2
    return {"x": x, "largeur": largeur, "hauteur": h - h % 2}


def telecharger(adresse: str, chemin: str, maximum: int | None = None) -> str:
    if not adresse.startswith(("http://", "https://")):
        return adresse
    try:
        with urllib.request.urlopen(adresse, timeout=600) as r, open(chemin, "wb") as f:
            if maximum is None:
                shutil.copyfileobj(r, f, 1024 * 1024)
            else:
                # Un octet de plus que le plafond : de quoi dire « trop gros » sans écrire le reste.
                reste = maximum + 1
                while reste and (bloc := r.read(min(reste, 1024 * 1024))):
                    f.write(bloc)
                    reste -= len(bloc)
    except OSError as e:
        raise ErreurTravail("fichier-inaccessible", f"Lecture impossible ({os.path.basename(chemin)}).") from e
    return chemin


def filtre_lut(chemin_lut: str | None, intensite: float) -> str:
    """LUT du format à son intensité (mélange avec l'image non teintée), en 16 bits ; puis 10 bits pour l'encodeur.
    RVB → YUV en BT.709 plage tv EXPLICITE (09/10) : sans elle, FFmpeg (5.1 comme 8.1) prenait la matrice BT.601 et le
    fichier, étiqueté BT.709, sortait avec des couleurs décalées (rouge pur : Y = 324 au lieu de 250 sur 1023)."""
    vers_yuv = "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p10le"
    if not chemin_lut or intensite <= 0:
        return vers_yuv
    k = max(0.0, min(1.0, intensite))
    chemin = chemin_lut.replace("\\", "/").replace(":", "\\:").replace("'", "\\'")
    return f"format=gbrp16le,split[a][b];[b]lut3d=file='{chemin}':interp=tetrahedral[c];[c][a]blend=all_mode=normal:all_opacity={k:.3f},{vers_yuv}"


# 10/10 : prévision de x264 (images gardées d'avance) : 40 par défaut au préréglage « fast » ; 10 suffit à un
# intermédiaire quasi sans perte (crf 8) et retire ≈ 30 images 4K de 16 bits en mémoire.
PREVISION_X264 = 10


def commande_encodeur(chemin: str, largeur: int, hauteur: int, filtre: str, images_par_sec: int = IMAGES_PAR_SEC) -> list[str]:
    """Ligne de commande FFmpeg de l'encodeur de l'intermédiaire (pure : aucun processus lancé)."""
    fils = str(fils_ffmpeg())
    return [
        "ffmpeg", "-v", "error", "-nostdin", "-y", *options_fils(),
        "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", f"{largeur}x{hauteur}", "-r", str(images_par_sec), "-i", "pipe:0",
        "-filter_complex", f"[0:v]{filtre},{ETIQUETTES_BT709}[v]", "-map", "[v]",
        "-c:v", "libx264", "-preset", "fast", "-crf", str(CRF_INTERMEDIAIRE), "-profile:v", "high10", "-g", str(images_par_sec),
        "-threads", fils, "-rc-lookahead", str(PREVISION_X264),
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
        "-movflags", "+faststart", chemin,
    ]


def encodeur(chemin: str, largeur: int, hauteur: int, filtre: str, images_par_sec: int = IMAGES_PAR_SEC) -> subprocess.Popen:
    """x264 10 bits de l'intermédiaire, fils bornés à ceux du conteneur (sans borne : un fil par cœur de l'hôte, chacun
    avec ses images en vol — 2,9 Go mesurés sur une bande 4K pleine largeur)."""
    return subprocess.Popen(commande_encodeur(chemin, largeur, hauteur, filtre, images_par_sec), stdin=subprocess.PIPE, stderr=subprocess.PIPE)


def vers_16bits(sortie, passe: "Passe"):
    """Image [0, 1] → RGB 16 bits pour l'encodeur, sans copie de plus : bornée et mise à l'échelle EN PLACE quand
    l'image n'est pas gardée par l'anti-grain (image précédente), puis écrite telle quelle (tampon numpy)."""
    import numpy as np

    if sortie is passe.precedente:
        sortie = sortie.copy()
    np.clip(sortie, 0, 1, out=sortie)
    sortie *= 65535.0
    sortie += 0.5
    return sortie.astype(np.uint16)


def images_par_sec(demande: dict) -> int:
    """Cadence de la passe : `parametres.imagesParSec` (entier de 12 à 60), ABSENT → 25 i/s (comportement d'origine)."""
    valeur = parametre(demande, "imagesParSec")
    if valeur is None:
        return IMAGES_PAR_SEC
    if isinstance(valeur, bool) or not isinstance(valeur, int) or not (IMAGES_PAR_SEC_MIN <= valeur <= IMAGES_PAR_SEC_MAX):
        raise ErreurTravail("refuse", f"imagesParSec invalide : entier de {IMAGES_PAR_SEC_MIN} à {IMAGES_PAR_SEC_MAX} attendu.", False)
    return valeur


def lissage_peau(demande: dict) -> float | None:
    """Lissage de la peau : `parametres.lissagePeau` (nombre de 0 à 1), ABSENT → None (facteur d'origine 0,5)."""
    valeur = parametre(demande, "lissagePeau")
    if valeur is None:
        return None
    if isinstance(valeur, bool) or not isinstance(valeur, (int, float)) or not math.isfinite(valeur) or not (0.0 <= valeur <= 1.0):
        raise ErreurTravail("refuse", "lissagePeau invalide : nombre de 0 à 1 attendu.", False)
    return float(valeur)


def retouche_demandee(demande: dict) -> dict | None:
    """`parametres.retouche` : les cinq facteurs du niveau, nombres de 0 à 1, ni plus ni moins. ABSENT → None."""
    bloc = parametre(demande, "retouche")
    if bloc is None:
        return None
    if not isinstance(bloc, dict):
        raise ErreurTravail("refuse", "retouche invalide : les réglages du niveau sont attendus.", False)
    en_trop = sorted(str(k) for k in set(bloc) - set(CLES_RETOUCHE))
    if en_trop:
        raise ErreurTravail("refuse", f"retouche invalide : {en_trop[0][:40]} inconnu.", False)
    for nom in CLES_RETOUCHE:
        v = bloc.get(nom)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not (0.0 <= v <= 1.0):
            raise ErreurTravail("refuse", f"retouche invalide : {nom}, nombre de 0 à 1 attendu.", False)
    return {nom: float(bloc[nom]) for nom in CLES_RETOUCHE}


def _nombre_borne(valeur, mini: float, maxi: float) -> bool:
    return not isinstance(valeur, bool) and isinstance(valeur, (int, float)) and math.isfinite(valeur) and mini <= valeur <= maxi


def peau_cible_demandee(demande: dict) -> dict | None:
    """`parametres.peauCible` : {L, a, b} (C-03). ABSENT → None."""
    bloc = parametre(demande, "peauCible")
    if bloc is None:
        return None
    if not isinstance(bloc, dict):
        raise ErreurTravail("refuse", "peauCible invalide : L, a et b sont attendus.", False)
    for nom, mini, maxi in (("L", 20, 90), ("a", -10, 40), ("b", -10, 40)):
        if not _nombre_borne(bloc.get(nom), mini, maxi):
            raise ErreurTravail("refuse", f"peauCible invalide : {nom}, nombre de {mini} à {maxi} attendu.", False)
    return {nom: float(bloc[nom]) for nom in ("L", "a", "b")}


def dents_demandees(demande: dict) -> dict | None:
    """`parametres.dents` : {jaune, clarte}, ni plus ni moins (C-06). ABSENT → None."""
    bloc = parametre(demande, "dents")
    if bloc is None:
        return None
    if not isinstance(bloc, dict) or set(bloc) != {"jaune", "clarte"}:
        raise ErreurTravail("refuse", "dents invalide : jaune et clarte sont attendus.", False)
    for nom, maxi in (("jaune", JAUNE_MAX), ("clarte", CLARTE_MAX)):
        if not _nombre_borne(bloc[nom], 0, maxi):
            raise ErreurTravail("refuse", f"dents invalide : {nom}, nombre de 0 à {maxi} attendu.", False)
    return {"jaune": float(bloc["jaune"]), "clarte": float(bloc["clarte"])}


def courbe_lumiere(source: str, sonde: dict, bande: dict, P: Points | None, piste: dict | None, taille: tuple[int, int]) -> dict:
    """Courbe de lumière de toute la prise (C-04) : une image par seconde, UNE à la fois, avant toute correction."""
    import numpy as np

    rien = {"t": [], "gain": [], "appliquee": False, "variationAvant": None, "variationApres": None, "sauts": []}
    if P is None:
        return {**rien, "raison": "trop-peu"}
    w, h = taille
    # `fps` en tête : on ne convertit pas des images qui seraient ensuite jetées.
    filtre = ",".join(["fps=1:start_time=0", *filtre_conversion_sdr(sonde), f"crop={bande['largeur']}:{bande['hauteur']}:{bande['x']}:0"])
    if (w, h) != (bande["largeur"], bande["hauteur"]):
        filtre += f",scale={w}:{h}:flags=area"
    instants, clartes = [], []
    try:
        for k, brut in enumerate(lire_images(source, filtre, w, h, 0.0, sonde["duree"], profondeur16=True)):
            img = np.frombuffer(brut, np.uint16).reshape(h, w, 3).astype(np.float32) / 65535.0
            mesure = mesurer_image(img, P, P.a(float(k)))
            if mesure:
                instants.append(float(k))
                clartes.append(mesure["peauY"])
    except Exception:  # noqa: BLE001 - la lumière stable n'empêche jamais la vidéo de sortir
        return {**rien, "raison": "mesure-impossible"}
    piste = piste or {}
    boites = [boite_visage_a(piste, float(t)) or [0.0, 0.0, 0.0, 0.0] for t in P.t]
    mains = [m for m in piste.get("mains") or [] if "x" in m and "y" in m]
    return courbe_exposition(*mesures_sures(instants, clartes, P.t, P.ok, mains, boites))


class _PointsZone:
    """`Points` vus depuis un morceau d'image dont le coin est en (x0, y0)."""

    def __init__(self, P: Points, x0: int, y0: int):
        self.P, self.coin = P, (x0, y0)
        self.echelle, self.indices = P.echelle, P.indices

    def a(self, t: float):
        import numpy as np

        return self.P.a(t) - np.array(self.coin, np.float32)

    def liste(self, pts, indices):
        return self.P.liste(pts, indices)


def garder_zone(img, t: float, P: Points) -> dict:
    """La seule zone du visage (et du cou) d'une image de mesure : l'image entière n'est pas gardée."""
    y0, y1, x0, x1 = zone_visage(P.a(t), P, img.shape, 0.5)
    return {"t": t, "x0": x0, "y0": y0, "image": img[y0:y1, x0:x1].copy()}


def _boite_ovale(P, pts) -> tuple:
    ovale = P.liste(pts, OVALE)
    x0, y0 = ovale.min(0)
    x1, y1 = ovale.max(0)
    return float(x0), float(y0), float(x1 - x0), float(y1 - y0)


def zones_utiles(zones: list[dict], P: Points, mains: list, cadence: int, origine_x: int) -> list[dict]:
    """Les zones où le visage est sûr et où aucune main n'est devant : les seules qui disent le teint."""
    import numpy as np

    courbe = confiance_retouche(P.t, P.ok, cadence) if len(P.t) else ([0.0], [1.0])
    utiles = []
    for z in zones:
        if z["image"].size == 0 or float(np.interp(z["t"], *courbe)) <= 0:
            continue
        local = _PointsZone(P, z["x0"], z["y0"])
        bx, by, bw, bh = _boite_ovale(local, local.a(z["t"]))
        masque = masque_mains(mains, z["t"], z["image"].shape[:2], (z["y0"], z["x0"] + origine_x), P.echelle, bw)
        if masque is not None:
            devant = masque[max(0, int(by)) : max(0, int(by + bh)), max(0, int(bx)) : max(0, int(bx + bw))]
            if devant.size and float(devant.max()) > 0.5:
                continue
        utiles.append(z)
    return utiles


def _comme_a_l_export(images: list, filtre: str) -> list:
    """Les zones d'essai à travers UN FFmpeg : la LUT et le passage en 10 bits de l'encodeur, relus comme un lecteur."""
    import numpy as np

    h = max(x.shape[0] for x in images) + 1 & ~1
    w = max(x.shape[1] for x in images) + 1 & ~1
    entree_brute = b"".join(
        (np.clip(np.pad(x, ((0, h - x.shape[0]), (0, w - x.shape[1]), (0, 0)), mode="edge"), 0, 1) * 65535.0 + 0.5).astype(np.uint16).tobytes()
        for x in images
    )
    cmd = ["ffmpeg", "-v", "error", "-nostdin", *options_fils(), "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", f"{w}x{h}", "-i", "pipe:0",
           "-vf", f"{filtre},{DECODAGE_BT709},format=rgb48le", "-f", "rawvideo", "-pix_fmt", "rgb48le", "pipe:1"]
    r = subprocess.run(cmd, input=entree_brute, capture_output=True, check=False)
    sortie = np.frombuffer(r.stdout, np.uint16)
    if r.returncode != 0 or sortie.size != len(images) * h * w * 3:
        raise ErreurTravail("inconnu", "Rendu d'essai du teint impossible.")
    sortie = sortie.reshape(len(images), h, w, 3)
    return [sortie[i, : x.shape[0], : x.shape[1]].astype(np.float32) / 65535.0 for i, x in enumerate(images)]


def passe_d_essai(P: Points, z: dict, reglages: dict, options: dict, peau_lab):
    """(image de la zone après lumière et retouche, points vus de la zone) : une `Passe` neuve, sans anti-grain."""
    import copy

    import numpy as np

    local = _PointsZone(P, z["x0"], z["y0"])
    gardes = options.get("gardes")
    if gardes is not None:
        gardes = copy.copy(gardes)
        gardes.mains = []  # les zones à main sont déjà écartées, et le repère n'est plus celui de la bande
        gardes.peau_lab = peau_apres_technique(peau_lab, reglages) if peau_lab is not None else None
        options = {**options, "gardes": gardes}
    passe = Passe(local, reglages, options["crans"], z["image"].shape[:2], options["lissage"],
                  **{k: v for k, v in options.items() if k not in ("crans", "lissage")})
    passe.t = z["t"]
    if gardes is not None:
        passe.confiance = float(np.interp(z["t"], *gardes.courbe))
    pts = local.a(z["t"])
    if passe.budget_depasse:
        return passe.lumiere(z["image"].copy(), None), local
    img = passe.lumiere(z["image"].copy(), pts)
    return passe.visage(img, pts, z.get("bouche", 0.0)), local


def teint_vise(cible: dict, teinte, P: Points | None, zones: list[dict], depart: dict, options: dict, peau_lab, filtre: str,
               mains: list, cadence: int, origine_x: int) -> tuple[dict, dict]:
    """(réglages, compte rendu) qui amènent la peau sur la cible (C-03), mesurée après la LUT."""
    import numpy as np

    utiles = zones_utiles(zones, P, mains, cadence, origine_x) if P is not None else []

    def mesurer(reglages):
        if len(utiles) < 3:
            return None
        rendues = [passe_d_essai(P, z, reglages, options, peau_lab) for z in utiles]
        finies = _comme_a_l_export([img for img, _ in rendues], filtre)
        labs = [mesurer_zones_peau(img, _boite_ovale(local, local.a(z["t"]))) for img, (_, local), z in zip(finies, rendues, utiles)]
        labs = [x for x in labs if x is not None]
        return [float(v) for v in np.median(np.array(labs), axis=0)] if len(labs) >= 3 else None

    peaux = []
    for z in utiles:
        local = _PointsZone(P, z["x0"], z["y0"])
        pixels = _pixels_zones_peau(z["image"], _boite_ovale(local, local.a(z["t"])))
        if pixels is not None:
            peaux.append(pixels)
    gardes = options.get("gardes")
    retouche = options.get("retouche")
    depart = {**depart, "partBrulee": part_brulee(np.concatenate(peaux)) if peaux else 0.0,
              "retoucheCoupee": bool(options.get("sans_retouche")) or bool(gardes is not None and gardes.coupee) or (retouche is not None and not any(retouche.values()))}
    if gardes is not None and gardes.coupee and len(utiles) < 3:
        return depart, {"cible": "approchee", "raison": "retouche-coupee", "deltaE00": None, "tours": 0}
    return regler_vers_cible(mesurer, depart, cible_deplacee(cible, teinte), sauter_si_juste=True)


def dents_de_la_video(bloc: dict, zones: list[dict], P: Points, reglages: dict, options: dict, peau_lab,
                      bouche_t: list, bouche_v: list, cadence: int) -> dict:
    """Ce que les dents douces lisent, calculé UNE fois : courbe de la bouche, clarté de la peau, plafond."""
    import numpy as np

    instants, poids = poids_bouche(bouche_t, bouche_v, cadence)
    clartes, mesures = [], []
    for z in zones:
        if z["image"].size == 0:
            continue
        local = _PointsZone(P, z["x0"], z["y0"])
        pts = local.a(z["t"])
        passe = Passe(local, reglages, options["crans"], z["image"].shape[:2], options["lissage"],
                      **({"retouche": options["retouche"]} if "retouche" in options else {}))
        passe.t = z["t"]
        eclairee = passe.lumiere(z["image"].copy(), pts)
        m = masques_visage(eclairee.shape[:2], local, pts, (0, 0))
        peau = m["peau"] > 0.6
        if int(peau.sum()) > 10:
            clartes.append(float(np.median(lab(np.clip(eclairee[peau][None], 0, 1))[0, :, 0])))
            mesures.append((eclairee, m))
    return {**bloc, "instants": instants, "poids": poids, "peauL": float(np.median(clartes)) if clartes else 0.0,
            "plafond": plafond_dents(mesures)}


def lire_reglages_figes(chemin: str) -> tuple[dict, dict] | None:
    """Réglages et compte rendu déjà trouvés par un calcul interrompu ; None : à recalculer."""
    try:
        with open(chemin, encoding="utf-8") as f:
            figes = json.load(f)
        reglages, teint = figes["reglages"], figes["teint"]
        float(reglages["gain"]), reglages["balance"], reglages["decalagePeau"], teint["cible"]
        return reglages, teint
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _nombre(valeur) -> bool:
    return isinstance(valeur, (int, float)) and not isinstance(valeur, bool) and math.isfinite(valeur)


def echelle_demandee(demande: dict) -> float:
    """`parametres.echelle` (0,3 à 1). Absente ou hors bornes : 1, jamais d'agrandissement."""
    valeur = parametre(demande, "echelle")
    return float(valeur) if _nombre(valeur) and ECHELLE_MIN <= valeur <= 1 else 1.0


def _pair(valeur: float) -> int:
    return 2 * round(valeur / 2)


def _chronometrer(suite, temps: dict, cle_: str):
    """Rend les éléments de `suite` en ajoutant à `temps[cle_]` le temps passé à les obtenir."""
    iterateur = iter(suite)
    while True:
        depart = time.perf_counter()
        element = next(iterateur, None)
        temps[cle_] += time.perf_counter() - depart
        if element is None:
            return
        yield element


def _ecrire_json(chemin: str, valeur) -> None:
    with open(chemin + ".tmp", "w", encoding="utf-8") as f:
        json.dump(valeur, f)
    os.replace(chemin + ".tmp", chemin)


def decider_budget(dossier: str, budget: float, chronometrer: Callable[[], float | None], images: int) -> dict | None:
    """`retoucheSautee` quand la retouche estimée dépasse `budget` secondes, sinon None. La décision est écrite dans le
    dossier du travail : une passe reprise après un redémarrage la garde (jamais deux tranches différentes)."""
    chemin = os.path.join(dossier, "decision.json")
    if os.path.exists(chemin):
        with open(chemin, encoding="utf-8") as f:
            return json.load(f)["retoucheSautee"]
    par_image = chronometrer()
    saute = None
    if par_image is not None:
        estime = par_image * images * MARGE_BUDGET
        if estime > budget:
            saute = {"raison": "trop-long", "estimeSec": round(estime, 3), "budgetSec": budget}
    _ecrire_json(chemin, {"retoucheSautee": saute})
    return saute


def reglages_de_la_passe(demande: dict, dossier: str, mesures_lues: dict | None = None) -> SimpleNamespace:
    """Tout ce que la passe décide AVANT sa première tranche (bande, points, gains, gardes, courbe, teint, dents). Partagé
    avec la planche avant / après (C-07). `mesures_lues` : un dictionnaire gardé d'un appel à l'autre pour ne lire les
    images de mesure qu'une fois (mêmes prise, bande, échelle et cadence)."""
    import numpy as np

    cadence = images_par_sec(demande)
    lissage = lissage_peau(demande)
    retouche = retouche_demandee(demande)
    cible = peau_cible_demandee(demande)
    dents_voulues = dents_demandees(demande)
    source = demande["source"]
    sonde = sonder(source)
    bande = bande_utile(sonde, parametre(demande, "bande"))
    # Taille de travail : la bande (pixels de la prise), réduite à l'échelle demandée.
    echelle = echelle_demandee(demande)
    w, h = bande["largeur"], bande["hauteur"]
    w2, h2 = (_pair(w * echelle), _pair(h * echelle)) if echelle < 1 else (w, h)
    sx, sy = w2 / w, h2 / h
    temps = {"lecture": 0.0, "retouche": 0.0, "encodage": 0.0, "mesure": 0.0}
    crans = {k: CRANS.get(str(v), 1.0) for k, v in (parametre(demande, "image") or {}).items() if k in ("lumiere", "couleurs", "mine", "dents")}
    if retouche is not None:
        # Même exposition aux trois niveaux ; mine, dents et `lissagePeau` sont remplacés par les facteurs du niveau.
        crans = {**{k: v for k, v in crans.items() if k == "couleurs"}, "lumiere": 1.0}
        lissage = None
    reference = parametre(demande, "lookWill")
    reference = reference if isinstance(reference, dict) else None
    P = None
    adresse_points = parametre(demande, "points")
    if isinstance(adresse_points, str) and adresse_points:
        P = Points(lire_json_gz(adresse_points, dossier, "points"), sonde["largeur"] * sx, sonde["hauteur"] * sy, bande["x"] * sx)
    bouche_t, bouche_v = [], []
    adresse_piste = parametre(demande, "piste")
    piste = None
    if isinstance(adresse_piste, str) and adresse_piste:
        piste = lire_json_gz(adresse_piste, dossier, "piste")
        bouche_t = [e["t"] for e in piste.get("echantillons", [])]
        bouche_v = [e.get("bouche", 0) for e in piste.get("echantillons", [])]
    lut = parametre(demande, "lut")
    chemin_lut = None
    intensite_lut = 0.0
    if isinstance(lut, dict) and isinstance(lut.get("adresse"), str):
        chemin_lut = telecharger(lut["adresse"], os.path.join(dossier, "look.cube"))
        intensite_lut = float(lut.get("intensite", 60)) / 100.0
    prep = f"{filtre_preparation(sonde, images_par_sec=cadence)},crop={w}:{h}:{bande['x']}:0"
    if (w2, h2) != (w, h):
        prep += f",scale={w2}:{h2}:flags=area"
        w, h = w2, h2
    duree = sonde["duree"]

    # Mesures une fois par vidéo (12 images réparties) : gains FIXES, couleurs sur la peau et le mur.
    instants = [duree * (k + 0.5) / ECHANTILLONS_MESURE for k in range(ECHANTILLONS_MESURE)]
    avant: list[dict | None] = []
    zones: list[dict] = []  # la zone du visage de chaque image de mesure, pour le teint visé et les dents
    depart_mesure = time.perf_counter()
    lues = mesures_lues.get("lues") if mesures_lues is not None else None
    if lues is not None:
        avant, zones = list(lues[0]), list(lues[1])
    for t in instants if lues is None else []:
        brut = next(lire_images(source, prep, w, h, t, 1.0 / cadence, profondeur16=True), None)
        if brut is None:
            avant.append(None)
            continue
        img = np.frombuffer(brut, np.uint16).reshape(h, w, 3).astype(np.float32) / 65535.0
        # Un instant où la personne suivie n'est pas (toute) là est sauté : un autre visage ne règle pas les gains.
        presente = P is not None and P.presence(t) >= 1
        avant.append(mesurer_image(img, P, P.a(t)) if presente else None)
        if presente and (cible is not None or dents_voulues is not None or mesures_lues is not None):
            zones.append(garder_zone(img, t, P))
            zones[-1]["bouche"] = float(np.interp(t, bouche_t, bouche_v)) if bouche_t else 0.0
    if mesures_lues is not None:
        mesures_lues["lues"] = (list(avant), list(zones))
    teinte = parametre(demande, "teinte")
    reglages = reglages_video([m for m in avant if m], crans, reference, teinte if isinstance(teinte, str) else None)
    # Gardes du visage : décidées AVANT la première tranche (deux tranches voisines lisent la même courbe). Seul `true`
    # exact les allume ; absentes, la passe est celle d'avant, à l'octet.
    gardes = None
    peaux = [m["peauLab"] for m in avant if m]
    peau_lab = [float(x) for x in np.median(np.array(peaux), axis=0)] if peaux else None
    if parametre(demande, "gardesVisage") is True:
        gardes = Gardes(P, piste, reglages, peau_lab, duree, cadence, bande["x"] * sx)
        # Vidéo trop incertaine, avec un niveau de retouche : toute la passe se fait comme au niveau « Aucun ».
        if gardes.coupee and retouche is not None:
            retouche = {nom: 0.0 for nom in CLES_RETOUCHE}
    # Lumière stable (C-04) : la courbe vient de la prise entière, avant la première tranche.
    courbe = courbe_lumiere(source, sonde, bande, P, piste, (w, h)) if parametre(demande, "stabiliserLumiere") is True else None
    # Arguments de `Passe` présents seulement quand leur réglage est là.
    options = {k: v for k, v in (("retouche", retouche), ("gardes", gardes), ("courbe", courbe)) if v is not None}
    # Budget de la retouche : quelques images réelles du milieu de la prise, chronométrées avant la première tranche.
    saute = None
    budget = parametre(demande, "budgetRetoucheSec")
    if P is not None and _nombre(budget) and budget > 0:
        def chronometrer() -> float | None:
            chrono = Passe(P, reglages, crans, (h, w), lissage, **options)
            milieu = max(0.0, duree / 2 - IMAGES_CHRONO / 2 / cadence)
            total_sec, n_ = 0.0, 0
            for brut in lire_images(source, prep, w, h, milieu, IMAGES_CHRONO / cadence, profondeur16=True):
                img = np.frombuffer(brut, np.uint16).reshape(h, w, 3).astype(np.float32) * (1.0 / 65535.0)
                t = milieu + n_ / cadence
                depart = time.perf_counter()
                chrono.traiter(img, t, float(np.interp(t, bouche_t, bouche_v)) if bouche_t else 0.0)
                total_sec += time.perf_counter() - depart
                n_ += 1
                if n_ == IMAGES_CHRONO:
                    break
            return total_sec / n_ if n_ else None

        saute = decider_budget(dossier, float(budget), chronometrer, max(1, int(round(duree * cadence))))

    if saute is not None:
        options["sans_retouche"] = True
    essai = {**options, "crans": crans, "lissage": lissage}

    # Teint visé (C-03) : réglages figés avant la première tranche, gardés pour une reprise.
    teint = None
    if cible is not None:
        chemin_reglages = os.path.join(dossier, "reglages.json")
        figes = lire_reglages_figes(chemin_reglages)
        if figes is None:
            # La cible seule fait foi : ni la peau du Look Will, ni la balance de « plus chaud » / « plus froid ».
            mur = {k: v for k, v in reference.items() if k != "peauLab"} if reference else None
            essai_dents = {}
            if dents_voulues is not None and P is not None:
                essai_dents = {"dents": dents_de_la_video(dents_voulues, zones, P, reglages, essai, peau_lab, bouche_t, bouche_v, cadence)}
            trouves, teint = teint_vise(cible, teinte if isinstance(teinte, str) else None, P, zones,
                                        reglages_video([m for m in avant if m], crans, mur), {**essai, **essai_dents}, peau_lab,
                                        filtre_lut(chemin_lut, intensite_lut), (piste or {}).get("mains") or [], cadence, bande["x"] * sx)
            # Peau illisible : le calcul d'aujourd'hui, inchangé.
            figes = (reglages if teint["raison"] == "peau-illisible" else
                     {k: v for k, v in trouves.items() if k not in ("partBrulee", "retoucheCoupee")}, teint)
            os.makedirs(dossier, exist_ok=True)
            with open(chemin_reglages + ".tmp", "w", encoding="utf-8") as f:
                json.dump({"reglages": figes[0], "teint": figes[1]}, f)
            os.replace(chemin_reglages + ".tmp", chemin_reglages)
        reglages, teint = figes
        if teint["raison"] != "peau-illisible":
            reference = {k: v for k, v in reference.items() if k != "peauLab"} if reference else None
        if gardes is not None and peau_lab is not None:
            gardes.peau_lab = peau_apres_technique(peau_lab, reglages)
    if dents_voulues is not None and P is not None:
        options["dents"] = dents_de_la_video(dents_voulues, zones, P, reglages, essai, peau_lab, bouche_t, bouche_v, cadence)
    elif dents_voulues is not None:
        options["dents"] = {**dents_voulues, "instants": [], "poids": [], "peauL": 0.0, "plafond": None}
    zones.clear()
    temps["mesure"] = time.perf_counter() - depart_mesure
    return SimpleNamespace(
        cadence=cadence,
        lissage=lissage,
        retouche=retouche,
        source=source,
        sonde=sonde,
        bande=bande,
        w=w,
        h=h,
        sx=sx,
        sy=sy,
        temps=temps,
        crans=crans,
        reference=reference,
        P=P,
        piste=piste,
        bouche_t=bouche_t,
        bouche_v=bouche_v,
        chemin_lut=chemin_lut,
        intensite_lut=intensite_lut,
        prep=prep,
        duree=duree,
        instants=instants,
        avant=avant,
        teinte=teinte,
        reglages=reglages,
        gardes=gardes,
        courbe=courbe,
        options=options,
        saute=saute,
        teint=teint,
        peau_lab=peau_lab,
    )


def executer_passe(demande: dict, dossier: str, progression: Callable[[int], None]) -> dict:
    import numpy as np

    c = reglages_de_la_passe(demande, dossier)
    cadence = c.cadence
    lissage = c.lissage
    retouche = c.retouche
    source = c.source
    sonde = c.sonde
    bande = c.bande
    w = c.w
    h = c.h
    sx = c.sx
    sy = c.sy
    temps = c.temps
    crans = c.crans
    reference = c.reference
    P = c.P
    piste = c.piste
    bouche_t = c.bouche_t
    bouche_v = c.bouche_v
    chemin_lut = c.chemin_lut
    intensite_lut = c.intensite_lut
    prep = c.prep
    duree = c.duree
    instants = c.instants
    avant = c.avant
    teinte = c.teinte
    reglages = c.reglages
    gardes = c.gardes
    courbe = c.courbe
    options = c.options
    saute = c.saute
    teint = c.teint
    peau_lab = c.peau_lab

    masques_refuses = 0
    mesures_gardes: list[dict] = []
    progression(8)

    # La passe, par tranches de 30 s (chaque tranche gardée sur disque : reprise après un redémarrage).
    liste = tranches(duree)
    fichiers = []
    apres: list[dict] = []
    for i, (debut, longueur) in enumerate(liste):
        chemin = os.path.join(dossier, f"tranche-{i:03d}.mp4")
        fichiers.append(chemin)
        chemin_temps = os.path.join(dossier, f"temps-{i:03d}.json")
        if os.path.exists(chemin):
            # Reprise : les temps de la tranche déjà faite sont relus.
            if os.path.exists(chemin_temps):
                with open(chemin_temps, encoding="utf-8") as f:
                    for k, v in json.load(f).items():
                        temps[k] += v
            continue
        preroll = min(debut, PREROLL_IMAGES / cadence)
        passe = Passe(P, reglages, crans, (h, w), lissage, **options)
        ici = {"lecture": 0.0, "retouche": 0.0, "encodage": 0.0}
        enc = encodeur(chemin + ".tmp.mp4", w, h, filtre_lut(chemin_lut, intensite_lut), cadence)
        n = 0
        a_mesurer = {int(round((t - (debut - preroll)) * cadence)): t for t in instants if debut <= t < debut + longueur}
        total = max(1, int(round((longueur + preroll) * cadence)))
        try:
            for brut in _chronometrer(lire_images(source, prep, w, h, debut - preroll, longueur + preroll, profondeur16=True), ici, "lecture"):
                t = debut - preroll + n / cadence
                # 10/10 : conversions EN PLACE (une seule image flottante de plus, pas trois) ; tampon brut lâché tout de suite.
                img = np.frombuffer(brut, np.uint16).reshape(h, w, 3).astype(np.float32)
                del brut
                img *= 1.0 / 65535.0
                bouche = float(np.interp(t, bouche_t, bouche_v)) if bouche_t else 0.0
                if gardes is not None:
                    passe.mesurer_gardes = n in a_mesurer and (P is None or P.presence(a_mesurer[n]) >= 1)
                depart = time.perf_counter()
                sortie = passe.traiter(img, t, bouche)
                ici["retouche"] += time.perf_counter() - depart
                del img
                if gardes is not None and t >= debut - 1e-6 and passe.masque_refuse:
                    masques_refuses += 1
                if n in a_mesurer and P is not None and P.presence(t) >= 1:
                    m = mesurer_image(sortie, P, P.a(t))
                    if m:
                        apres.append(m)
                if t >= debut - 1e-6:
                    assert enc.stdin is not None
                    depart = time.perf_counter()
                    enc.stdin.write(vers_16bits(sortie, passe))
                    ici["encodage"] += time.perf_counter() - depart
                n += 1
                # Progression honnête PENDANT la tranche (avant : seulement à sa fin, 8 % → 92 % d'un coup sur 30 s).
                if n % cadence == 0:
                    progression(8 + int(84 * (i + min(1.0, n / total)) / len(liste)))
        finally:
            if enc.stdin:
                enc.stdin.close()
            enc.wait()
        if enc.returncode != 0:
            raise ErreurTravail("inconnu", "Encodage de l'image impossible.")
        for k, v in ici.items():
            temps[k] += v
        if parametre(demande, "mesurerCalcul"):
            _ecrire_json(chemin_temps, ici)
        os.replace(chemin + ".tmp.mp4", chemin)
        if gardes is not None:
            mesures_gardes += passe.mesures_gardes
        progression(8 + int(84 * (i + 1) / len(liste)))

    final = os.path.join(dossier, "image-10bits.mp4")
    liste_concat = os.path.join(dossier, "tranches.txt")
    with open(liste_concat, "w", encoding="utf-8") as f:
        for c in fichiers:
            f.write(f"file '{c}'\n")
    executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i", liste_concat, "-c", "copy", "-movflags", "+faststart", final])
    progression(95)
    deposer_fichier(depot(demande, "image"), final, "video/mp4")

    mesures = mesures_passe([m for m in avant if m], apres, reference)
    nettoyer_dossier(dossier)
    # La cadence RÉELLEMENT employée est rendue avec le résultat : l'étape « cadrage » lit l'intermédiaire à cette cadence
    # (sans cette clé, elle reste à 25 i/s, le comportement d'origine).
    # `source` : ce que la sonde a lu de la PRISE (`hdr` ne dit rien de la piste rendue).
    source_dite = {"conversion": sonde["conversion"], "dolbyVision": sonde.get("dolbyVision", 0), "rotation": sonde["rotation"]}
    resultat = {"fichierCle": cle(demande, "image"), "hdr": sonde["hdr"], "source": source_dite, "bande": bande, "imagesParSec": cadence, "reglages": reglages, "mesures": mesures}
    # Ce que la passe a réellement employé : valeurs simples seulement, jamais une adresse ni un texte reçu.
    resultat["parametresAppliques"] = {
        "imagesParSec": cadence,
        "bandeX": bande["x"],
        "bandeLargeur": bande["largeur"],
        "lut": chemin_lut is not None,
        **({"intensiteLut": round(intensite_lut, 3)} if chemin_lut is not None else {}),
        **({"lissagePeau": lissage} if lissage is not None else {}),
        **({"echelle": round(sy, 4)} if sy < 1 else {}),
        **({"teinte": teinte} if isinstance(teinte, str) and teinte in TEINTES else {}),
        **crans,
        **({f"retouche{k[0].upper()}{k[1:]}": v for k, v in retouche.items()} if retouche is not None else {}),
    }
    # La valeur retenue n'est rendue que si l'option a été fournie (comme pour les autres options).
    if lissage is not None:
        resultat["lissagePeau"] = lissage
    if gardes is not None:
        resultat["gardes"] = resultat_gardes(gardes, masques_refuses, mesures_gardes)
    if teint is not None:
        resultat["teint"] = teint
    if courbe is not None:
        resultat["lumiereStable"] = {k: courbe[k] for k in ("appliquee", "raison", "variationAvant", "variationApres", "sauts")}
    # Échelle réellement employée (hauteur) : le cadrage la reçoit ; absente = 1.
    if sy < 1:
        resultat["echelle"] = round(sy, 4)
    if saute is not None:
        resultat["retoucheSautee"] = saute
    if parametre(demande, "mesurerCalcul"):
        resultat["tempsSec"] = {k: round(v, 3) for k, v in temps.items()}
    return resultat


def mesures_passe(avant: list[dict], apres: list[dict], reference: dict | None) -> dict:
    """Contrôles d'image (n° 17, L7) : luminance, bruit du visage (jamais plus que l'original), teinte, ΔE00."""
    import numpy as np

    def med(liste, cle_):
        v = [m[cle_] for m in liste if cle_ in m and m[cle_] == m[cle_]]
        return round(float(np.median(v)), 2) if v else None

    sortie: dict = {
        "luminanceVisageAvant": med(avant, "peauY"),
        "luminanceVisageApres": med(apres, "peauY"),
        "bruitVisageAvant": med(avant, "bruitPeau"),
        "bruitVisageApres": med(apres, "bruitPeau"),
    }
    if apres:
        peau = np.median(np.array([m["peauLab"] for m in apres]), axis=0)
        sortie["teintePeauDeg"] = round(math.degrees(math.atan2(peau[2], peau[1])) % 360, 1)
        sortie["peauLab"] = [round(float(x), 2) for x in peau]
        # V6 P0 n° 4 : le mur mesuré après retouche fait partie de la référence du look (« Garder pour les prochaines »).
        murs = [m["murLab"] for m in apres if "murLab" in m]
        if murs:
            sortie["murLab"] = [round(float(x), 2) for x in np.median(np.array(murs), axis=0)]
        if reference and "peauLab" in reference:
            sortie["deltaE00Peau"] = round(delta_e00(tuple(reference["peauLab"]), tuple(peau)), 2)
    if sortie["bruitVisageAvant"] and sortie["bruitVisageApres"] is not None:
        sortie["bruitRatio"] = round(sortie["bruitVisageApres"] / max(sortie["bruitVisageAvant"], 1e-6), 3)
    return sortie


# --------------------------------------------------------------------------------------------------------------------
# Étape « cadrage » : piste montée pré-cadrée + contrôles machine
# --------------------------------------------------------------------------------------------------------------------

def executer_cadrage(demande: dict, dossier: str, progression: Callable[[int], None]) -> dict:
    plans = [p for p in (parametre(demande, "plans") or []) if isinstance(p, dict)]
    if not plans:
        raise ErreurTravail("refuse", "Aucun plan à monter.", False)
    bande = parametre(demande, "bande") or {"x": 0}
    sortie = parametre(demande, "sortie") or {"largeur": 1080, "hauteur": 1920}
    W, H = int(sortie["largeur"]), int(sortie["hauteur"])
    # Cadence de la piste lue : celle qu'a RÉELLEMENT employée la passe image (`parametres.imagesParSec`, rendue dans son
    # résultat), 25 i/s quand la clé manque (comportement d'origine, à l'identique).
    cadence = parametre(demande, "imagesParSec", IMAGES_PAR_SEC)
    if isinstance(cadence, bool) or not isinstance(cadence, int) or not (IMAGES_PAR_SEC_MIN <= cadence <= IMAGES_PAR_SEC_MAX):
        cadence = IMAGES_PAR_SEC
    # `preparer` : secours quand la passe image a échoué (une brique ratée n'empêche jamais la livraison) — on recadre
    # directement la PRISE (lue par son adresse, sans la copier), avec la préparation (rotation, HDR → SDR, cadence).
    preparer = bool(parametre(demande, "preparer", False))
    if preparer:
        source = demande["source"]
        sonde = sonder(source)
        prep = filtre_preparation(sonde, images_par_sec=cadence) + ","
        bande = {"x": 0}
    else:
        source = telecharger(demande["source"], os.path.join(dossier, "image-10bits.mp4"))
        sonde = sonder(source)
        prep = ""
    # Image réellement lue (prise préparée, ou bande de la passe) : un cadre qui la déborde est ramené dedans.
    image_lue = (sonde["largeur"], sonde["hauteur"])
    # Échelle de l'image de la passe : le cadre du plan (pixels de la prise) la suit. Jamais pour la prise lue telle quelle.
    echelle = 1.0 if preparer else echelle_demandee(demande)
    progression(5)
    # Lot G : Décor IA (lot E1) appliqué — sur ses intervalles (temps de la prise), le plan lit le passage retouché (à la
    # taille de la fenêtre du décor, 10 bits) au lieu de la passe image ; le son reste celui de la prise (son monté).
    decor = morceaux_decor(parametre(demande, "decor"), dossier) if not preparer else ([], None)
    morceaux = []
    cumul = 0
    for i, p in enumerate(plans):
        c = p["cadre"]
        debut = int(round(float(p["priseDebutSec"]) * cadence))
        # Bornes en images sur le temps du MONTAGE (aucune dérive cumulée avec le son monté).
        fin_montage = int(round(float(p["finSec"]) * cadence))
        images = max(1, fin_montage - cumul)
        cumul += images
        for j, (f0, f1, m) in enumerate(pieces_du_plan(debut, images, decor[0], cadence)):
            chemin = os.path.join(dossier, f"plan-{i:03d}-{j:02d}.mp4")
            morceaux.append(chemin)
            if os.path.exists(chemin):
                continue
            if m is None:
                src, depart = source, f0 / cadence
                cadre = (int(c["x"]) - int(bande.get("x", 0)), int(c["y"]), int(c["largeur"]), int(c["hauteur"]))
                if echelle < 1:
                    cadre = (round(cadre[0] * echelle), round(cadre[1] * echelle), _pair(cadre[2] * echelle), _pair(cadre[3] * echelle))
                largeur, hauteur, x, y = cadre_dans_image(*cadre, *image_lue)
                filtre_prep = prep
            else:
                f = decor[1]
                src, depart = m["chemin"], max(0.0, f0 / cadence - float(m["debutSec"]))
                largeur, hauteur, x, y = int(c["largeur"]), int(c["hauteur"]), max(0, int(c["x"]) - int(f["x"])), max(0, int(c["y"]) - int(f.get("y", 0)))
                # Les morceaux de décor sont ENCODÉS à 25 i/s (decor.py) : à une autre cadence, `-frames:v` compterait
                # des images de 25 i/s et le morceau serait trop long. On les ramène d'abord à la cadence de la passe.
                # À 25 i/s (défaut), aucun filtre n'est ajouté : la commande reste exactement celle d'avant.
                filtre_prep = f"fps={cadence}," if cadence != IMAGES_PAR_SEC else ""
            executer([
                "ffmpeg", "-v", "error", "-nostdin", "-y", "-ss", f"{depart:.3f}", *entree(src), "-frames:v", str(f1 - f0), "-an",
                "-vf", f"{filtre_prep}crop={largeur}:{hauteur}:{x}:{y},scale={W}:{H}:flags=lanczos,setsar=1,format=yuv420p10le,{ETIQUETTES_BT709}",
                "-c:v", "libx264", "-preset", "fast", "-crf", str(CRF_INTERMEDIAIRE), "-profile:v", "high10", "-g", str(cadence),
                "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", chemin + ".tmp.mp4",
            ])
            os.replace(chemin + ".tmp.mp4", chemin)
        progression(5 + int(70 * (i + 1) / len(plans)))
    liste = os.path.join(dossier, "plans.txt")
    with open(liste, "w", encoding="utf-8") as f:
        for m in morceaux:
            f.write(f"file '{m}'\n")
    video = os.path.join(dossier, "video.mp4")
    executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i", liste, "-c", "copy", video])
    final = os.path.join(dossier, "montage.mov")
    son = parametre(demande, "son")
    if isinstance(son, str) and son:
        son_local = telecharger(son, os.path.join(dossier, "son.flac"))
        executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", video, *entree(son_local), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "pcm_s24le", "-shortest", final])
    else:
        executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", video, "-c", "copy", final])
    progression(82)
    prise = parametre(demande, "prise")
    bilan = parametre(demande, "bilanImage") is True
    controles = controles_machine(final, plans, parametre(demande, "piste"), dossier, bool(son), prise if isinstance(prise, str) and prise else None, (W, H), cadence, bilan_image=bilan)
    progression(95)
    deposer_fichier(depot(demande, "montage"), final, "video/quicktime")
    duree = cumul / cadence
    sortie_vignette = {}
    if (demande.get("depots") or {}).get("vignette"):
        # Vignette : une image en pleine phrase (v4 n° 23 : image 0 = visage en pleine phrase), en JPEG.
        vignette = os.path.join(dossier, "vignette.jpg")
        executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-ss", f"{min(0.5, duree / 2):.2f}", "-i", final, "-frames:v", "1", "-q:v", "3", vignette])
        deposer_fichier(depot(demande, "vignette"), vignette, "image/jpeg")
        sortie_vignette = {"vignetteCle": cle(demande, "vignette")}
    nettoyer_dossier(dossier)
    return {"fichierCle": cle(demande, "montage"), **sortie_vignette, "dureeSec": round(duree, 3), "largeur": W, "hauteur": H, "controles": controles,
            "parametresAppliques": {"imagesParSec": cadence, "largeur": W, "hauteur": H, "preparer": preparer, "avecSon": bool(son), "decor": bool(decor[0]), **({"bilanImage": True} if bilan else {})}}


def cadre_dans_image(x: int, y: int, largeur: int, hauteur: int, image_largeur: int, image_hauteur: int) -> tuple[int, int, int, int]:
    """Cadre (taille, position) ramené dans l'image lue, rapport gardé, pixels pairs (Vérif V2, 10/10) : un plan calculé
    pour une autre source (visage non suivi : source supposée 3840 × 2160) ne fait plus échouer FFmpeg."""
    if image_largeur <= 0 or image_hauteur <= 0:
        return largeur, hauteur, max(0, x), max(0, y)
    echelle = min(1.0, image_largeur / max(largeur, 1), image_hauteur / max(hauteur, 1))
    if echelle < 1.0:
        cx, cy = x + largeur / 2, y + hauteur / 2
        largeur, hauteur = 2 * int(largeur * echelle / 2), 2 * int(hauteur * echelle / 2)
        x, y = int(cx - largeur / 2), int(cy - hauteur / 2)
    x = min(max(0, x), image_largeur - largeur)
    y = min(max(0, y), image_hauteur - hauteur)
    return largeur, hauteur, x - x % 2, y - y % 2


def morceaux_decor(plan, dossier: str) -> tuple[list[dict], dict | None]:
    """Morceaux retouchés du plan `decor` (appliqué seulement), téléchargés une fois ; et la fenêtre du décor (px)."""
    # Lot K : un plan « effets » (effets réalistes par IA, sans décor) se lit de la même façon ; morceaux `effet`.
    if not isinstance(plan, dict) or not (plan.get("decorApplique") or plan.get("effets")) or not isinstance(plan.get("fenetre"), dict):
        return [], None
    sortie = []
    for k, m in enumerate(plan.get("morceaux") or []):
        if not isinstance(m, dict) or m.get("source") not in ("decor", "effet") or not isinstance(m.get("adresse"), str):
            continue
        chemin = telecharger(m["adresse"], os.path.join(dossier, f"decor-{k:03d}.mp4"))
        sortie.append({"debutSec": float(m["debutSec"]), "finSec": float(m["finSec"]), "chemin": chemin})
    return sortie, plan["fenetre"]


def pieces_du_plan(debut: int, images: int, decor: list[dict], images_par_sec: int = IMAGES_PAR_SEC) -> list[tuple[int, int, dict | None]]:
    """Le plan [debut, debut + images[ (images de la prise) coupé aux bornes des morceaux du décor (cadence de la passe)."""
    bornes = {debut, debut + images}
    for m in decor:
        for b in (int(round(m["debutSec"] * images_par_sec)), int(round(m["finSec"] * images_par_sec))):
            if debut < b < debut + images:
                bornes.add(b)
    liste = sorted(bornes)
    pieces = []
    for f0, f1 in zip(liste, liste[1:]):
        milieu = (f0 + f1) / 2 / images_par_sec
        m = next((x for x in decor if x["debutSec"] <= milieu < x["finSec"]), None)
        pieces.append((f0, f1, m))
    return pieces


def detections(chemin: str, filtre: str, motif: str) -> list[dict]:
    r = subprocess.run(["ffmpeg", "-v", "info", "-nostdin", "-i", chemin, "-an", "-vf", filtre, "-f", "null", "-"], capture_output=True)
    texte = r.stderr.decode("utf-8", "replace")
    return [{k: float(v) for k, v in m.groupdict().items()} for m in re.finditer(motif, texte)]


# Version des contrôles machine rendus par le cadrage. 2 (10/10, `docs/facecam/JOURNAL-CONTROLES-QUALITE.md`) : synchro
# mesurée contre le son de la PRISE, visage (luminance, teinte) mesuré sur la piste montée elle-même. Une reprise dont les
# contrôles sont plus anciens refait le cadrage (ses mesures n'étaient pas fiables).
VERSION_CONTROLES = 2
# Synchro : enveloppe du son à 100 Hz, recherche à ± 1 s, corrélation minimale pour conclure.
ENVELOPPE_HZ = 100
SYNCHRO_RECHERCHE_SEC = 1.0
SYNCHRO_CORRELATION_MIN = 0.3
# Visage : instants mesurés sur la piste montée ; zones de peau dans la boîte de l'ovale (x0, y0, x1, y1 relatifs).
VISAGE_INSTANTS = 12
ZONES_PEAU = ((0.20, 0.52, 0.38, 0.68), (0.62, 0.52, 0.80, 0.68), (0.36, 0.12, 0.64, 0.26))
# Décodage comme un lecteur : matrice BT.709 et plage tv EXPLICITES (la conversion par défaut de swscale est BT.601 :
# la peau ColorChecker (194, 150, 130) se lit alors (188, 146, 131)), arrondis exacts, 16 bits.
DECODAGE_BT709 = "scale=in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int"


def controles_machine(chemin: str, plans: list[dict], adresse_piste, dossier: str, avec_son: bool, prise: str | None = None,
                      sortie_px: tuple[int, int] | None = None, images_par_sec: int = IMAGES_PAR_SEC, bilan_image: bool = False) -> dict:
    """Contrôles avant Claude (n° 24) : noirs, images figées, image isolée à une coupe, niveau sonore, synchro, visage.

    `images_par_sec` est la cadence RÉELLEMENT employée par la passe (`parametres.imagesParSec`) : les seuils exprimés
    en images (`imagesIsolees`, `synchro.images`) en dépendent. À 25 (défaut) le comportement d'origine est inchangé."""
    from .son import mesurer_ebur128

    noirs = detections(chemin, "blackdetect=d=0.08:pix_th=0.06", r"black_start:(?P<debut>[\d.]+) black_end:(?P<fin>[\d.]+)")
    figes = detections(chemin, "freezedetect=n=-60dB:d=2", r"freeze_start: (?P<debut>[\d.]+)")
    isolees = [i for i, p in enumerate(plans) if (float(p["finSec"]) - float(p["debutSec"])) * images_par_sec < 3]
    sortie: dict = {"version": VERSION_CONTROLES, "noirs": noirs, "figes": figes, "imagesIsolees": isolees}
    piste = None
    if isinstance(adresse_piste, str) and adresse_piste:
        try:
            piste = lire_json_gz(adresse_piste, dossier, "piste-controle")
        except Exception:  # noqa: BLE001 — un contrôle raté ne bloque jamais la livraison
            piste = None
    if avec_son:
        niveau = mesurer_ebur128(chemin)
        sortie["niveauLufs"] = niveau["lufs"]
        sortie["cretedBTP"] = niveau["crete"]
        try:
            synchro = decalage_synchro(chemin, plans, prise, images_par_sec) if prise else None
        except Exception:  # noqa: BLE001
            synchro = None
        sortie["decalageSynchroImages"] = synchro["images"] if synchro else None
        if synchro:
            sortie["synchro"] = synchro
    if piste and sortie_px:
        try:
            visage = mesurer_visage_montage(chemin, plans, piste, sortie_px, images_par_sec)
        except Exception:  # noqa: BLE001
            visage = None
        if visage:
            sortie["visage"] = visage
    # C-17 : netteté du visage contre la prise et visage présent, seulement quand le studio le demande.
    if bilan_image and piste and sortie_px:
        sortie["bilanImage"] = controle_image.mesurer(chemin, plans, piste, prise, sortie_px, images_par_sec)
    return sortie


def enveloppe_son(son, frequence: int):
    """Enveloppe du son à `ENVELOPPE_HZ` : log de l'énergie (dB) par fenêtre de 10 ms, plancher à −50 dB du maximum
    (les silences débruités et ceux de la prise se valent), centrée sur une moyenne glissante de 0,5 s (le niveau, la
    compression et le débruitage ne déplacent pas les attaques des syllabes, seules utiles ici)."""
    import numpy as np

    pas = frequence // ENVELOPPE_HZ
    n = len(son) // pas
    if n == 0:
        return np.zeros(0)
    e = 10 * np.log10((son[: n * pas].reshape(n, pas).astype(np.float64) ** 2).mean(1) + 1e-12)
    e = np.maximum(e, e.max() - 50)
    k = ENVELOPPE_HZ // 2
    return e - np.convolve(e, np.ones(k) / k, mode="same")


def decalage_flux(chemin: str) -> float:
    """Retard du départ de l'IMAGE sur l'origine du conteneur (s). Le son, lui, est lu sur cette origine
    (`FILTRE_SON_ALIGNE`) : son propre départ tardif est déjà dans la corrélation, pas ici."""
    import json

    r = executer(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,start_time", "-of", "json", chemin])
    debuts: dict[str, float] = {}
    for f in json.loads(r.stdout or b"{}").get("streams", []):
        try:
            debuts.setdefault(str(f.get("codec_type")), float(f.get("start_time")))
        except (TypeError, ValueError):
            continue
    if "video" not in debuts or not debuts:
        return 0.0
    return debuts["video"] - min(debuts.values())


def decalage_synchro(chemin: str, plans: list[dict], prise: str, images_par_sec: int = IMAGES_PAR_SEC) -> dict | None:
    """Décalage son-image de la piste montée, en images (> 0 : le son arrive APRÈS l'image ; |décalage| > 1 = anomalie).

    `images_par_sec` est la cadence de la passe : le décalage en secondes est converti avec elle (25 par défaut, la
    cadence d'origine).

    Le son de chaque plan doit être celui de la PRISE au même instant (`priseDebutSec`) : on corrèle l'enveloppe du son
    monté avec celle de la prise remise sur le temps du montage, plan par plan, puis on ajoute l'écart de départ des
    flux du fichier. Aucune hypothèse sur la voix : l'ancienne mesure (ouverture de la bouche contre énergie de la voix)
    portait le décalage NATUREL de la parole (la bouche s'ouvre 100 à 200 ms avant le son) et ne regardait pas le
    fichier image ; sa fenêtre de ± 5 images rendait 5 dès que le maximum tombait au bord. Rend None si le son est trop
    court ou trop peu corrélé pour conclure (jamais une fausse alerte)."""
    import numpy as np

    from .son import lire_son

    frequence = 8000
    monte = enveloppe_son(lire_son(chemin, frequence), frequence)
    source = enveloppe_son(lire_son(prise, frequence), frequence)
    n = len(monte)
    if n < 3 * ENVELOPPE_HZ or len(source) == 0:
        return None
    attendu = np.full(n, np.nan)
    for p in plans:
        d = int(round(float(p["debutSec"]) * ENVELOPPE_HZ))
        f = min(n, int(round(float(p["finSec"]) * ENVELOPPE_HZ)))
        s0 = int(round(float(p["priseDebutSec"]) * ENVELOPPE_HZ))
        if f <= d:
            continue
        idx = s0 + np.arange(f - d)
        ok = (idx >= 0) & (idx < len(source))
        attendu[d:f][ok] = source[idx[ok]]
    # On ne garde que la parole (enveloppe attendue au-dessus de sa médiane), loin des raccords (ton de pièce, fondus).
    rayon = int(SYNCHRO_RECHERCHE_SEC * ENVELOPPE_HZ)
    valide = ~np.isnan(attendu)
    if valide.sum() < 2 * ENVELOPPE_HZ:
        return None
    a = np.where(valide, attendu, 0.0)
    scores = {}
    for k in range(-rayon, rayon + 1):
        # k > 0 : le son monté est en RETARD de k centièmes sur la prise.
        x = monte[max(0, k) : n + min(0, k)]
        y = a[max(0, -k) : n - max(0, k)]
        v = valide[max(0, -k) : n - max(0, k)]
        if v.sum() < ENVELOPPE_HZ:
            continue
        x, y = x[v] - x[v].mean(), y[v] - y[v].mean()
        scores[k] = float(np.dot(x, y) / (np.linalg.norm(x) * np.linalg.norm(y) + 1e-12))
    if not scores:
        return None
    k = max(scores, key=scores.get)
    if scores[k] < SYNCHRO_CORRELATION_MIN or abs(k) >= rayon:
        return None
    # Sous-échantillon : parabole sur les trois scores autour du maximum.
    if k - 1 in scores and k + 1 in scores:
        g, c, dr = scores[k - 1], scores[k], scores[k + 1]
        den = g - 2 * c + dr
        k = k + (0.5 * (g - dr) / den if den < 0 else 0.0)
    son_sec = k / ENVELOPPE_HZ
    flux_sec = decalage_flux(chemin)
    total = son_sec - flux_sec
    return {"images": int(round(total * images_par_sec)), "ms": round(total * 1000), "sonMs": round(son_sec * 1000), "fluxMs": round(flux_sec * 1000), "correlation": round(scores[max(scores, key=scores.get)], 3)}


def _pixels_zones_peau(image, boite):
    """Pixels des trois `ZONES_PEAU` de la boîte de l'ovale `boite` (x, y, largeur, hauteur en pixels) ; None sous 50."""
    import numpy as np

    H, W = image.shape[:2]
    bx, by, bw, bh = boite
    pixels = []
    for (x0, y0, x1, y1) in ZONES_PEAU:
        xa, xb = int(max(0, bx + x0 * bw)), int(min(W, bx + x1 * bw))
        ya, yb = int(max(0, by + y0 * bh)), int(min(H, by + y1 * bh))
        if xb - xa >= 2 and yb - ya >= 2:
            pixels.append(image[ya:yb, xa:xb].reshape(-1, 3))
    if not pixels:
        return None
    zone = np.concatenate(pixels)
    return zone if len(zone) >= 50 else None


def _mediane_lab(zone) -> list[float]:
    import numpy as np

    lab_z = lab(zone.reshape(-1, 1, 3)).reshape(-1, 3)
    return [float(np.median(lab_z[:, k])) for k in range(3)]


def mesurer_zones_peau(image_rgb01, boite) -> list[float] | None:
    """Médiane Lab des deux joues et du front d'une image R'G'B' [0, 1] ; None quand les zones sont illisibles."""
    zone = _pixels_zones_peau(image_rgb01, boite)
    return None if zone is None else _mediane_lab(zone)


def mesurer_visage_montage(chemin: str, plans: list[dict], piste: dict, sortie_px: tuple[int, int], images_par_sec: int = IMAGES_PAR_SEC) -> dict | None:
    """Luminance et teinte de la peau mesurées sur la PISTE MONTÉE (après la passe, la LUT et l'encodage 10 bits),
    décodée comme un lecteur : YUV BT.709 plage tv → R'G'B' (matrice EXPLICITE, jamais la BT.601 par défaut).

    Zones : deux joues et le front, dans la boîte de l'ovale (piste du visage, remise dans le cadre du plan) — loin des
    yeux, des sourcils, des narines et des lèvres. Luminance = luma BT.709 (0,2126 R' + 0,7152 G' + 0,0722 B') en
    pleine plage 0-255 ; teinte = angle h_ab de CIELAB (D65) sur les médianes de a* et b*."""
    import numpy as np

    W, H = sortie_px
    pistes_l, pistes_h = float(piste.get("largeurSource") or 0), float(piste.get("hauteurSource") or 0)
    if not plans or pistes_l <= 0 or pistes_h <= 0:
        return None
    duree = max(float(p["finSec"]) for p in plans)
    lumas, l_s, a_s, b_s = [], [], [], []
    for k in range(VISAGE_INSTANTS):
        t = duree * (k + 0.5) / VISAGE_INSTANTS
        p = next((x for x in plans if float(x["debutSec"]) <= t < float(x["finSec"])), None)
        if p is None:
            continue
        boite = boite_visage_a(piste, float(p["priseDebutSec"]) + t - float(p["debutSec"]))
        if boite is None:
            continue
        c = p["cadre"]
        ex, ey = W / float(c["largeur"]), H / float(c["hauteur"])
        bx, by = (boite[0] * pistes_l - float(c["x"])) * ex, (boite[1] * pistes_h - float(c["y"])) * ey
        bw, bh = boite[2] * pistes_l * ex, boite[3] * pistes_h * ey
        # `fps` : sans lui, FFmpeg ne rend AUCUNE image d'un `-ss` qui ne tombe pas sur une image (cas mesuré en 6.1).
        brut = next(lire_images(chemin, f"fps={images_par_sec}:start_time=0,{DECODAGE_BT709}", W, H, t, 1.0 / images_par_sec, profondeur16=True), None)
        if brut is None:
            continue
        img = np.frombuffer(brut, np.uint16).reshape(H, W, 3)
        pixels = _pixels_zones_peau(img, (bx, by, bw, bh))
        if pixels is None:
            continue
        zone = pixels.astype(np.float32) / 65535.0
        lumas.append(float(np.median(zone @ np.array(LUMA, np.float32))) * 255.0)
        clarte, vert_rouge, bleu_jaune = _mediane_lab(zone)
        l_s.append(clarte)
        a_s.append(vert_rouge)
        b_s.append(bleu_jaune)
    if len(lumas) < 3:
        return None
    a, b = float(np.median(a_s)), float(np.median(b_s))
    return {
        "luminance": round(float(np.median(lumas)), 1),
        "teinteDeg": round(math.degrees(math.atan2(b, a)) % 360, 1),
        "peauLab": [round(float(np.median(l_s)), 2), round(a, 2), round(b, 2)],
        "images": len(lumas),
    }


# --------------------------------------------------------------------------------------------------------------------
# Étape « images » (lot G) : images de contrôle de la vidéo FINIE pour la relecture Claude ciblée (B.24)
# --------------------------------------------------------------------------------------------------------------------

def executer_images(demande: dict, dossier: str, progression: Callable[[int], None]) -> dict:
    """Une image JPEG par instant demandé (raccords, cartes, 3 premières secondes, dernière image), 540 px de large."""
    instants = [i for i in (parametre(demande, "instants") or []) if isinstance(i, dict) and isinstance(i.get("nom"), str)]
    if not instants:
        raise ErreurTravail("refuse", "Aucune image de contrôle demandée.", False)
    if len(instants) > 40:
        raise ErreurTravail("refuse", "Trop d'images de contrôle (40 au plus).", False)
    largeur = int(parametre(demande, "largeur", 540) or 540)
    largeur -= largeur % 2
    source = demande["source"]
    # X-01b : demandé par la chaîne face caméra seulement (les autres générateurs partagent cette route : leurs images
    # n'ont pas de visage, ou ne partent pas à Claude). Sans marque `masquee`, la porte du studio refuse l'image.
    masquer = parametre(demande, "masquerVisages") is True
    ecartees = 0
    images = []
    for k, i in enumerate(instants):
        nom = re.sub(r"[^A-Za-z0-9_-]", "-", i["nom"])[:60]
        chemin = os.path.join(dossier, f"{nom}.jpg")
        t = max(0.0, float(i.get("instantSec", 0)))
        executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-ss", f"{t:.3f}", *entree(source), "-frames:v", "1", "-vf", f"scale={largeur}:-2:flags=lanczos", "-q:v", "4", chemin])
        if not os.path.exists(chemin):
            continue
        if masquer and not masquer_visages(chemin):
            ecartees += 1
            continue
        deposer_fichier(depot(demande, i["nom"]), chemin, "image/jpeg")
        images.append({"nom": i["nom"], "cle": cle(demande, i["nom"]), "instantSec": round(t, 3), **({"masquee": True} if masquer else {})})
        progression(int(95 * (k + 1) / len(instants)))
    nettoyer_dossier(dossier)
    if ecartees:
        print(f"Images de contrôle écartées par le masquage : {ecartees}.", flush=True)
    return {"images": images}


def executer_synchro_livree(demande: dict, dossier: str, progression: Callable[[int], None]) -> dict:
    """B-17 : la synchro de la vidéo FINIE (la source) contre la prise. Aucun décodage d'image, rien de déposé."""
    prise, plans = parametre(demande, "prise"), parametre(demande, "plans")
    if not isinstance(prise, str) or not prise or not isinstance(plans, list):
        raise ErreurTravail("refuse", "La prise et les plans du montage sont nécessaires.", False)
    cadence = images_par_sec(demande)
    try:
        finie = telecharger(demande["source"], os.path.join(dossier, "finie.mp4"))
        progression(30)
        return {"synchro": decalage_synchro(finie, plans, prise, cadence)}
    finally:
        nettoyer_dossier(dossier)


def executer_image(demande: dict, dossier: str, progression: Callable[[int], None]) -> dict:
    etape = parametre(demande, "etape", "passe")
    if etape in ("extraire", "reposer", "mesurer"):
        # Lot G : Décor IA (lot E1) — extraire un passage, reposer le passage retouché, mesurer le raccord.
        from .decor import executer_extraire, executer_mesurer, executer_reposer

        return {"extraire": executer_extraire, "reposer": executer_reposer, "mesurer": executer_mesurer}[etape](demande, dossier, progression)
    if parametre(demande, "etape", "passe") == "images":
        return executer_images(demande, dossier, progression)
    if parametre(demande, "etape", "passe") == "cadrage":
        return executer_cadrage(demande, dossier, progression)
    if parametre(demande, "etape", "passe") == "planche":
        from .planche import executer_planche

        return executer_planche(demande, dossier, progression)
    if parametre(demande, "etape") == "synchro-livree":
        return executer_synchro_livree(demande, dossier, progression)
    if parametre(demande, "etape") == "controle-image":  # X-25a : une image libre, pas une prise
        from .image_libre import executer_controle_image

        return executer_controle_image(demande, dossier, progression)
    return executer_passe(demande, dossier, progression)
