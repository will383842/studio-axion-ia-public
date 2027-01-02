"""
Planche « avant / après » (C-07) : trois moments de la prise, aux niveaux de retouche, en JPEG 9:16 de 1 080 px.

`parametres` : TOUS ceux de la passe de la version, plus
- `niveaux` : [{nom, retouche, dents?}], de 1 à 3 ;
- `coupes` : instants des coupes dans la prise (secondes), facultatif ;
- `grain` : {pct, taillePx} de la recette de composition, facultatif ;
- `rendu` : {niveau, source} : l'image déjà faite par la passe de la version ; ce niveau en est extrait, pas recalculé.
Le budget de retouche n'est pas repris : il déciderait sur un autre chronométrage que celui de la vidéo.

Rendu : {images: [{moment, niveau, cle, instantSec, zones}], grain: {avec, sans} | None, raison?: "sans-visage"}.
"""
from __future__ import annotations

import os
import re
import subprocess
from typing import Callable

from . import image
from .gardes_visage import confiance_retouche
from .media import ErreurTravail, cle, depot, deposer_fichier, lire_images, lire_json_gz, nettoyer_dossier, options_fils, parametre
from .visages import BOUCHE, OEIL_D, OEIL_G, OVALE

LARGEUR, HAUTEUR = 1080, 1920
NIVEAUX_MAX = 3
LOIN_COUPE_SEC = 0.5
ENTRE_MOMENTS_SEC = 2.0
MAIN_PROCHE_SEC = 0.25


def choisir_moments(piste: dict | None, duree: float, coupes: list, cadence: int) -> list[tuple[str, float]]:
    """[(moment, instant)] : bouche la plus fermée, la plus ouverte, main visible (sinon l'instant le plus éloigné des
    deux autres). Visage sûr seulement, loin d'une coupe, 2 s entre deux : moins d'images plutôt que deux pareilles. PUR."""
    echantillons = (piste or {}).get("echantillons") or []
    if not echantillons:
        return []
    temps = [float(e["t"]) for e in echantillons]
    courbe = confiance_retouche(temps, [bool(e.get("confiance")) for e in echantillons], cadence)

    def sur(t: float) -> bool:
        xs, ys = courbe
        avant = [y for x, y in zip(xs, ys) if x <= t]
        apres = [y for x, y in zip(xs, ys) if x >= t]
        return min(avant[-1] if avant else ys[0], apres[0] if apres else ys[-1]) >= 0.99

    possibles = [(float(e["t"]), float(e.get("bouche", 0))) for e in echantillons
                 if e.get("confiance") and float(e["t"]) < duree and sur(float(e["t"]))
                 and all(abs(float(e["t"]) - float(c)) >= LOIN_COUPE_SEC for c in coupes)]
    choisis: list[tuple[str, float]] = []

    def libres():
        return [p for p in possibles if all(abs(p[0] - t) >= ENTRE_MOMENTS_SEC for _, t in choisis)]

    for nom, rang in (("bouche-fermee", lambda p: (p[1], p[0])), ("sourire", lambda p: (-p[1], p[0]))):
        if libres():
            choisis.append((nom, min(libres(), key=rang)[0]))
    reste = libres()
    if reste:
        mains = [float(m["t"]) for m in (piste or {}).get("mains") or []]
        avec_main = [p for p in reste if any(abs(p[0] - m) <= MAIN_PROCHE_SEC for m in mains)]
        eloigne = lambda p: min(abs(p[0] - t) for _, t in choisis)  # noqa: E731
        choisis.append(("geste", max(avec_main or reste, key=eloigne)[0]))
    return choisis


def force_grain(pct: float) -> int:
    """Même calcul que `forceGrain` de la composition (`studio-rendu/src/composition/ffmpeg.ts`)."""
    return int(min(30.0, max(0.0, pct * 2.55)) + 0.5)


def graphe_grain(force: int, largeur: int, hauteur: int) -> str:
    """Le grain de la composition : bruit à mi-résolution agrandi, en incrustation sur la luminance seulement."""
    return (f"[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[img_c];"
            f"[1:v]format=yuv420p,noise=c0s={force}:c0f=t+u,scale={largeur}:{hauteur}:flags=bicubic,format=yuv420p[grain];"
            "[img_c][grain]blend=c0_mode=overlay:c1_expr=A:c2_expr=A:shortest=1,scale=in_color_matrix=bt709:in_range=tv,format=rgb24[v]")


def _cadre_9_16(pts, P, largeur: int, hauteur: int) -> tuple[int, int, int, int]:
    """Plus grande fenêtre 9:16 de l'image, centrée sur le visage."""
    l_ = min(largeur, int(round(hauteur * 9 / 16)))
    h_ = min(hauteur, int(round(l_ * 16 / 9)))
    ovale = P.liste(pts, OVALE)
    cx, cy = float(ovale[:, 0].mean()), float(ovale[:, 1].mean())
    x = int(min(max(cx - l_ / 2, 0), largeur - l_))
    y = int(min(max(cy - h_ / 2, 0), hauteur - h_))
    return x, y, l_, h_


def _zone(pts, P, indices, cadre) -> dict:
    p = P.liste(pts, indices)
    x, y, l_, h_ = cadre
    marge = 0.15 * float(p[:, 0].max() - p[:, 0].min())
    borne = lambda v: min(1.0, max(0.0, float(v)))  # noqa: E731
    x0, x1 = borne((p[:, 0].min() - marge - x) / l_), borne((p[:, 0].max() + marge - x) / l_)
    y0, y1 = borne((p[:, 1].min() - marge - y) / h_), borne((p[:, 1].max() + marge - y) / h_)
    return {"x": round(x0, 4), "y": round(y0, 4), "largeur": round(x1 - x0, 4), "hauteur": round(y1 - y0, 4)}


def _jpeg(img, cadre, chemin: str, grain: tuple[int, float] | None = None) -> None:
    """Image [0, 1] (rendu fini) → JPEG recadré. `grain` : (force, taille) ; force 0 = même chaîne sans bruit."""
    import numpy as np

    x, y, l_, h_ = cadre
    brut = (np.clip(img[y:y + h_, x:x + l_], 0, 1) * 65535.0 + 0.5).astype(np.uint16).tobytes()
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-y", *options_fils(), "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", f"{l_}x{h_}", "-i", "pipe:0"]
    echelle = f"scale={LARGEUR}:{HAUTEUR}:flags=lanczos"
    if grain is None:
        cmd += ["-vf", echelle]
    else:
        force, taille = grain
        k = max(1.0, taille)
        gris = f"color=c=0x808080:s={int(LARGEUR / k / 2 + 0.5) * 2}x{int(HAUTEUR / k / 2 + 0.5) * 2}:r=25:d=1"
        graphe = graphe_grain(force, LARGEUR, HAUTEUR).replace("[0:v]", f"[0:v]{echelle},")
        cmd += ["-f", "lavfi", "-i", gris, "-filter_complex", graphe, "-map", "[v]"]
    cmd += ["-frames:v", "1", "-q:v", "2", chemin]
    if subprocess.run(cmd, input=brut, capture_output=True, check=False).returncode != 0:
        raise ErreurTravail("inconnu", "Image de comparaison impossible.")


def _niveaux(demande: dict) -> list[dict]:
    niveaux = parametre(demande, "niveaux")
    if not (isinstance(niveaux, list) and 1 <= len(niveaux) <= NIVEAUX_MAX
            and all(isinstance(n, dict) and isinstance(n.get("nom"), str) and re.fullmatch(r"[a-z0-9-]{1,20}", n["nom"]) for n in niveaux)
            and len({n["nom"] for n in niveaux}) == len(niveaux)):
        raise ErreurTravail("refuse", "niveaux invalides : de 1 à 3, chacun avec son nom.", False)
    return niveaux


def _demande_du_niveau(demande: dict, niveau: dict) -> dict:
    p = {k: v for k, v in demande["parametres"].items() if k not in ("budgetRetoucheSec", "mesurerCalcul", "retouche", "dents")}
    p.update({k: niveau[k] for k in ("retouche", "dents") if niveau.get(k) is not None})
    return {**demande, "parametres": p}


def _image_rendue(c, instant: int, dossier: str) -> "object":
    """L'image `instant` (numéro) de la prise, telle que la vidéo la montrera : élan d'abord, puis le filtre de LUT."""
    import numpy as np

    elan = min(image.PREROLL_IMAGES, instant)
    debut = (instant - elan) / c.cadence
    passe = image.Passe(c.P, c.reglages, c.crans, (c.h, c.w), c.lissage, **c.options)
    sortie, n = None, 0
    for brut in lire_images(c.source, c.prep, c.w, c.h, debut, (elan + 1) / c.cadence, profondeur16=True):
        img = np.frombuffer(brut, np.uint16).reshape(c.h, c.w, 3).astype(np.float32) * (1.0 / 65535.0)
        t = debut + n / c.cadence
        bouche = float(np.interp(t, c.bouche_t, c.bouche_v)) if c.bouche_t else 0.0
        sortie = passe.traiter(img, t, bouche)
        n += 1
        if n > elan:
            break
    if sortie is None:
        raise ErreurTravail("inconnu", "Image de la prise illisible.")
    return image._comme_a_l_export([sortie], image.filtre_lut(c.chemin_lut, c.intensite_lut))[0]


def _image_extraite(source: str, c, instant: int):
    """La même image lue dans l'intermédiaire de la passe (LUT et retouche déjà posées)."""
    import numpy as np

    debut = max(0.0, (instant - 0.25) / c.cadence)
    brut = next(lire_images(source, f"{image.DECODAGE_BT709},format=rgb48le", c.w, c.h, debut, 1.0 / c.cadence, profondeur16=True), None)
    if brut is None:
        raise ErreurTravail("inconnu", "Image de la vidéo illisible.")
    return np.frombuffer(brut, np.uint16).reshape(c.h, c.w, 3).astype(np.float32) / 65535.0


def executer_planche(demande: dict, dossier: str, progression: Callable[[int], None]) -> dict:
    niveaux = _niveaux(demande)
    os.makedirs(dossier, exist_ok=True)
    adresse = parametre(demande, "piste")
    piste = lire_json_gz(adresse, dossier, "piste") if isinstance(adresse, str) and adresse else None
    rendu = parametre(demande, "rendu")
    rendu = rendu if isinstance(rendu, dict) and isinstance(rendu.get("source"), str) else {}
    coupes = [x for x in parametre(demande, "coupes") or [] if isinstance(x, (int, float))]
    grain = parametre(demande, "grain")
    grain = grain if isinstance(grain, dict) else {}
    force = force_grain(float(grain.get("pct", 0) or 0))

    mesures: dict = {}  # les images de mesure sont lues une seule fois, pour tous les niveaux
    images: list[dict] = []
    grains = None
    moments: list[tuple[str, float]] | None = None
    for k, niveau in enumerate(niveaux):
        sous = os.path.join(dossier, f"niveau-{niveau['nom']}")
        os.makedirs(sous, exist_ok=True)
        c = image.reglages_de_la_passe(_demande_du_niveau(demande, niveau), sous, mesures)
        if moments is None:
            moments = choisir_moments(piste, c.duree, coupes, c.cadence) if c.P is not None and len(c.P.t) else []
        for moment, t in moments:
            instant = int(round(t * c.cadence))
            extraite = rendu.get("niveau") == niveau["nom"]
            img = _image_extraite(rendu["source"], c, instant) if extraite else _image_rendue(c, instant, sous)
            pts = c.P.a(instant / c.cadence)
            cadre = _cadre_9_16(pts, c.P, c.w, c.h)
            nom = f"{moment}-{niveau['nom']}"
            chemin = os.path.join(sous, f"{nom}.jpg")
            _jpeg(img, cadre, chemin)
            deposer_fichier(depot(demande, nom), chemin, "image/jpeg")
            images.append({"moment": moment, "niveau": niveau["nom"], "cle": cle(demande, nom), "instantSec": round(instant / c.cadence, 3),
                           "zones": {"yeux": _zone(pts, c.P, OEIL_G + OEIL_D, cadre), "bouche": _zone(pts, c.P, BOUCHE, cadre)}})
            # Grain : sur « bouche fermée » au niveau de la vidéo (à défaut, le dernier demandé).
            niveau_video = rendu.get("niveau") or niveaux[-1]["nom"]
            if force and moment == "bouche-fermee" and niveau["nom"] == niveau_video:
                for suffixe, f in (("avec", force), ("sans", 0)):
                    chemin = os.path.join(sous, f"grain-{suffixe}.jpg")
                    _jpeg(img, cadre, chemin, (f, float(grain.get("taillePx", 1.5) or 1.5)))
                    deposer_fichier(depot(demande, f"grain-{suffixe}"), chemin, "image/jpeg")
                grains = {"avec": cle(demande, "grain-avec"), "sans": cle(demande, "grain-sans")}
        progression(int(95 * (k + 1) / len(niveaux)))
    nettoyer_dossier(dossier)
    return {"images": images, "grain": grains, **({"raison": "sans-visage"} if not images else {})}
