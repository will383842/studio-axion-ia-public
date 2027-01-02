"""
Route `/son` (plan facecam v4, lot B ; n° 20) : le son de la vidéo face caméra, « réglage de pro ».

  1. son de la prise en 48 kHz mono, lu par tranches de 30 s ;
  2. débruitage DeepFilterNet 3 (MIT / Apache 2.0) MÉLANGÉ À 85 % avec l'original (la voix garde son grain) ;
     DeepFilterNet absent ou en panne : `afftdn` de FFmpeg, jamais d'échec pour ça ;
  3. facultatif, `parametres.gardes` (passages gardés par la brique coupes, temps de la prise) : le son est MONTÉ,
     avec un fondu de 15 ms à CHAQUE coupe et un TON DE PIÈCE continu sous les raccords (pris dans le passage le plus
     calme de la prise : les 3 s de pièce vide filmées au début, sinon la seconde la plus calme) ; 50 ms de fondu final ;
  4. chaîne voix : passe-haut 80 Hz, présence +2,5 dB vers 4 kHz, dé-esseur, compression douce (plage ≤ 4 LU),
     puis −14 LUFS et −1,5 dBTP en deux passes (`loudnorm` mesuré puis linéaire).
Résultat : { fichierCle, niveauLufs, cretedBTP, plageLU, dureeSec, debruitage: "deepfilternet" | "afftdn" }.

`parametres.controleRaccords` (B-17, avec des `gardes` ; absent = rien de plus) : clic, saut de volume et trou sont
cherchés à chaque raccord et réparés en UNE passe, un retard de la voix est rattrapé sans changer la longueur
(`raccords_son.py`). Le résultat porte en plus `raccords` (défauts restants), `raccordsCorriges`, `decalageCorrigeMs`.

`parametres.profil` (absent = tout ce qui précède, inchangé) : "clair", "naturel" ou "aucun" (`profils_son.py`).
« clair » : bon canal d'une prise à deux canaux, nettoyage
dosé selon l'écart voix / fond, morceaux gardés ramenés au même niveau, puis mise au niveau qui reste LINÉAIRE
(`chaine_claire`). Le résultat porte en plus `profil`, `doseNettoyage`, `ecartVoixFondDb`, `canal`, `niveauAvantLufs`,
`modeNiveau`, `limiteDb` et `gainsMorceaux` (debruitage "aucun" quand la dose est nulle).
« naturel » : nettoyage à 40 % au plus, coupe-bas et compression douce. « aucun » : ni nettoyage, ni filtre, ni
égalisation des morceaux ; un gain, et le limiteur seulement si un pic dépasserait.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from typing import Callable

from . import raccords_son
from .media import FILTRE_SON_ALIGNE, ErreurTravail, cle, depot, deposer_fichier, entree, executer, nettoyer_dossier, parametre, sonder
from .profils_son import PROFILS_ENVOYES, dose_du_profil, filtres_voix

FREQUENCE = 48000
MELANGE_DFN = 0.85
FONDU_COUPE_SEC = 0.015
FONDU_FIN_SEC = 0.05
CIBLE_LUFS = -14.0
CRETE_DBTP = -1.5
PLAGE_LU = 4.0

# Profils envoyés par le studio (`profils_son.py` dit ce qui les distingue).
NIVEAU_AVANT = -20.0  # niveau posé avant la chaîne voix, pour que la compression travaille toujours pareil
PLAFOND_DB = -2.0  # plafond du limiteur, sous la crête livrée
RECHERCHES_MAX = 8
ECART_LU = 0.3
RECHERCHE_DB = 18.0
PLAGE_MAX_LU = 50.0  # plus grande plage que `loudnorm` accepte
DOSES_NETTOYAGE = (0.0, 0.40, 0.85)
ECART_PROPRE_DB = 40.0
ECART_BRUITE_DB = 25.0
ECART_SANS_FOND_DB = 96.0  # les silences sont numériques : aucun fond à mesurer
PART_SILENCES_NUMERIQUES = 0.15
SILENCES_NUMERIQUES_MIN = 3
ECART_SANS_BRUIT_DB = 15.0  # sous cet écart hors zéros, les blancs à zéro cachent une voix bruitée (porte de bruit)
ECART_MORCEAU_DB = 4.0
VOIX_MIN_SEC = 1.0
CANAL_FAIBLE_DB = 12.0
PAS_NIVEAU_SEC = 0.05
CHAINE_VOIX = "highpass=f=80:poles=2,equalizer=f=4000:t=q:w=1.2:g=2.5,deesser=i=0.35:m=0.5:f=0.5,acompressor=threshold=-22dB:ratio=2.5:attack=8:release=160:makeup=2"


def lire_son(source: str, frequence: int = FREQUENCE):
    """Son mono en float32 (numpy) décodé par FFmpeg, sur l'origine du conteneur (celle de l'image : `FILTRE_SON_ALIGNE`)."""
    import numpy as np

    r = executer(["ffmpeg", "-v", "error", "-nostdin", *entree(source), "-vn", "-af", FILTRE_SON_ALIGNE, "-ac", "1", "-ar", str(frequence), "-f", "f32le", "pipe:1"])
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


# --------------------------------------------------------------------------------------------------------------------
# Mesures par pas de 50 ms (profil « clair »)
# --------------------------------------------------------------------------------------------------------------------

def _pas(signal):
    """Le signal découpé en pas entiers de 50 ms (la queue incomplète est laissée de côté)."""
    import numpy as np

    n = int(PAS_NIVEAU_SEC * FREQUENCE)
    x = np.asarray(signal, dtype=np.float64)
    return x[: len(x) // n * n].reshape(-1, n)


def _db(puissance):
    import numpy as np

    return 10 * np.log10(np.asarray(puissance) + 1e-20)


def _sonores(pas):
    """Les pas qui ne sont pas du silence numérique (des zéros, ou sous −120 dB)."""
    import numpy as np

    return np.max(np.abs(pas), axis=1) > 1e-6 if len(pas) else np.zeros(0, dtype=bool)


def canal_utile(gauche, droite) -> str:
    """« gauche » ou « droite » si l'autre est 12 dB plus bas sur les instants de voix ; « les-deux » sinon. PUR."""
    import numpy as np

    g, d = (np.mean(_pas(c) ** 2, axis=1) for c in (gauche, droite))
    fort = _db(np.maximum(g, d))
    if not len(fort) or fort.max() < -90:
        return "les-deux"
    voix = fort >= np.percentile(fort[fort >= -90], 90) - 20
    ecart = float(_db(np.mean(g[voix])) - _db(np.mean(d[voix])))
    if ecart >= CANAL_FAIBLE_DB:
        return "gauche"
    return "droite" if ecart <= -CANAL_FAIBLE_DB else "les-deux"


def canaux_premier_flux(source: str) -> int:
    r = executer(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", source])
    try:
        return int(r.stdout.split()[0].strip(b","))
    except (IndexError, ValueError):
        return 1


def lire_son_utile(source: str):
    """(son mono, canal retenu). Deux canaux dont un faible : le bon seul ; sinon le mélange de `lire_son`."""
    import numpy as np

    if canaux_premier_flux(source) == 2:
        r = executer(["ffmpeg", "-v", "error", "-nostdin", *entree(source), "-map", "0:a:0", "-af", FILTRE_SON_ALIGNE, "-ac", "2", "-ar", str(FREQUENCE), "-f", "f32le", "pipe:1"])
        x = np.frombuffer(r.stdout, dtype=np.float32).reshape(-1, 2)
        canal = canal_utile(x[:, 0], x[:, 1])
        if canal != "les-deux":
            return x[:, 0 if canal == "gauche" else 1].copy(), canal
    return lire_son(source), "les-deux"


def _silences_numeriques(sonores) -> bool:
    """Vrai si les blancs de la prise sont des zéros (synthèse, porte de bruit) : plusieurs plages, et une part réelle."""
    muets = [not s for s in sonores]
    plages = sum(1 for i, m in enumerate(muets) if m and (i == 0 or not muets[i - 1]))
    return plages >= SILENCES_NUMERIQUES_MIN and sum(muets) >= PART_SILENCES_NUMERIQUES * len(muets)


def dose_nettoyage(signal) -> tuple[float, float]:
    """(dose du nettoyage, écart voix / fond en dB). Voix : 90e centile des pas ; fond : 10e, hors silence numérique. PUR."""
    import numpy as np

    pas = _pas(signal)
    sonores = _sonores(pas)
    if not sonores.any():
        return DOSES_NETTOYAGE[0], 0.0
    niveaux = _db(np.mean(pas[sonores] ** 2, axis=1))
    ecart = float(np.percentile(niveaux, 90) - np.percentile(niveaux, 10))
    if _silences_numeriques(sonores) and ecart >= ECART_SANS_BRUIT_DB:
        return DOSES_NETTOYAGE[0], ECART_SANS_FOND_DB
    if ecart > ECART_PROPRE_DB:
        dose = DOSES_NETTOYAGE[0]
    else:
        dose = DOSES_NETTOYAGE[1] if ecart >= ECART_BRUITE_DB else DOSES_NETTOYAGE[2]
    return dose, round(ecart, 1)


def gains_morceaux(signal, gardes: list[dict]) -> list[float]:
    """Gain (dB) de chaque passage gardé vers la médiane des niveaux de voix, borné à ±4. PUR."""
    import numpy as np

    pas = _pas(signal)
    tous = _db(np.mean(pas**2, axis=1))
    sonores = _sonores(pas)
    plancher = float(np.percentile(tous[sonores], 90)) - 30 if sonores.any() else 0.0
    niveaux: list[float | None] = []
    for g in gardes:
        a = max(0, int(round(float(g["debutSec"]) / PAS_NIVEAU_SEC)))
        b = int(round(float(g["finSec"]) / PAS_NIVEAU_SEC))
        x = tous[a:b][sonores[a:b]]
        voix = x[x >= max(plancher, float(np.percentile(x, 90)) - 20)] if len(x) else x
        assez = len(voix) * PAS_NIVEAU_SEC >= VOIX_MIN_SEC - 1e-9
        niveaux.append(float(_db(np.mean(10 ** (voix / 10)))) if assez else None)
    connus = [n for n in niveaux if n is not None]
    mediane = float(np.median(connus)) if connus else 0.0
    return [0.0 if n is None else float(max(-ECART_MORCEAU_DB, min(ECART_MORCEAU_DB, mediane - n))) for n in niveaux]


def ecrire_wav(chemin: str, signal, frequence: int = FREQUENCE) -> str:
    import numpy as np

    executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "f32le", "-ar", str(frequence), "-ac", "1", "-i", "pipe:0", "-c:a", "pcm_f32le", chemin], entree=np.asarray(signal, dtype=np.float32).tobytes())
    return chemin


# --------------------------------------------------------------------------------------------------------------------
# Débruitage
# --------------------------------------------------------------------------------------------------------------------

_dfn = None


def _compat_torchaudio() -> None:
    """DeepFilterNet 0.5 importe `torchaudio.backend.common`, retiré des torchaudio récents : module de remplacement."""
    import sys
    import types

    try:
        import torchaudio.backend.common  # noqa: F401
    except Exception:  # noqa: BLE001
        import torchaudio

        commun = types.ModuleType("torchaudio.backend.common")
        commun.AudioMetaData = getattr(torchaudio, "AudioMetaData", object)  # type: ignore[attr-defined]
        dorsal = sys.modules.get("torchaudio.backend") or types.ModuleType("torchaudio.backend")
        dorsal.common = commun  # type: ignore[attr-defined]
        sys.modules["torchaudio.backend"] = dorsal
        sys.modules["torchaudio.backend.common"] = commun


def charger_deepfilternet():
    global _dfn
    if _dfn is None:
        _compat_torchaudio()
        from df.enhance import init_df

        modele, etat, _ = init_df(log_level="ERROR")
        _dfn = (modele, etat)
    return _dfn


def melanger(propre, signal, dose: float):
    """`dose` du son nettoyé, le reste de l'original (même longueur, celle de l'original)."""
    import numpy as np

    n = min(len(propre), len(signal))
    sortie = np.array(signal, dtype=np.float32)
    sortie[:n] = dose * propre[:n] + (1 - dose) * signal[:n]
    return sortie


def debruiter_deepfilternet(signal, progression: Callable[[int, int], None] | None = None, dose: float = MELANGE_DFN):
    """DeepFilterNet par tranches de 30 s (recouvrement de 0,5 s en fondu enchaîné), mélangé à 85 % (ou à `dose`)."""
    import numpy as np
    import torch
    from df.enhance import enhance

    modele, etat = charger_deepfilternet()
    tranche = 30 * FREQUENCE
    recouvre = FREQUENCE // 2
    sortie = np.zeros_like(signal)
    poids = np.zeros_like(signal)
    debuts = list(range(0, max(len(signal), 1), tranche))
    for i, d in enumerate(debuts):
        a = max(0, d - recouvre)
        b = min(len(signal), d + tranche + recouvre)
        morceau = torch.from_numpy(signal[a:b].copy()).unsqueeze(0)
        propre = enhance(modele, etat, morceau, pad=True).squeeze(0).numpy()[: b - a]
        fenetre = np.ones(b - a, dtype=np.float32)
        if a > 0:
            fenetre[: 2 * recouvre] = np.linspace(0, 1, 2 * recouvre, dtype=np.float32)
        if b < len(signal):
            fenetre[-2 * recouvre :] = np.minimum(fenetre[-2 * recouvre :], np.linspace(1, 0, 2 * recouvre, dtype=np.float32))
        sortie[a:b] += propre * fenetre
        poids[a:b] += fenetre
        if progression:
            progression(i + 1, len(debuts))
    propre = sortie / np.maximum(poids, 1e-6)
    return (dose * propre + (1 - dose) * signal).astype(np.float32)


FILTRE_AFFTDN = "afftdn=nr=12:nf=-40:tn=1"
_retard_afftdn: float | None = None


def retard_afftdn() -> float:
    """Retard (s) qu'ajoute `afftdn` (10/10 : 25 ms mesurés en FFmpeg 6.1, longueur inchangée, donc la voix arrivait
    0,6 image après l'image). Mesuré une fois par conteneur sur un bip, pour suivre la version de FFmpeg en service."""
    global _retard_afftdn
    if _retard_afftdn is None:
        import numpy as np

        f = 16000
        x = (0.003 * np.random.default_rng(1).standard_normal(2 * f)).astype(np.float32)
        x[f : f + f // 12] += 0.5 * np.sin(2 * np.pi * 1000 * np.arange(f // 12) / f).astype(np.float32)
        r = executer(["ffmpeg", "-v", "error", "-nostdin", "-f", "f32le", "-ar", str(f), "-ac", "1", "-i", "pipe:0", "-af", FILTRE_AFFTDN, "-f", "f32le", "pipe:1"], entree=x.tobytes())
        y = np.frombuffer(r.stdout, np.float32)
        a, b = f - f // 10, f + f // 5
        c = np.correlate(y[a:b], x[a:b], "full")
        _retard_afftdn = max(0.0, min(0.2, float(np.argmax(c) - (b - a - 1)) / f))
    return _retard_afftdn


def debruiter_afftdn(chemin_entree: str, chemin_sortie: str) -> str:
    """Secours sans modèle : débruitage spectral de FFmpeg, réglé doux (même esprit : la voix reste naturelle), son
    RETARD compensé (le fichier est allongé d'autant avant, puis le début retiré : même longueur, même instant)."""
    d = retard_afftdn()
    filtre = f"apad=pad_dur={d:.6f},{FILTRE_AFFTDN},atrim=start={d:.6f},asetpts=PTS-STARTPTS" if d > 0 else FILTRE_AFFTDN
    executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", chemin_entree, "-af", filtre, "-c:a", "pcm_f32le", chemin_sortie])
    return chemin_sortie


# --------------------------------------------------------------------------------------------------------------------
# Montage du son : fondus à chaque coupe, ton de pièce continu
# --------------------------------------------------------------------------------------------------------------------

def ton_de_piece(signal, plaque: tuple[float, float] | None = None, duree: float = 1.0):
    """Le passage le plus calme (ou la plaque vide filmée au début) : sert de ton de pièce sous les raccords."""
    import numpy as np

    n = int(duree * FREQUENCE)
    if len(signal) < n * 2:
        return np.zeros(n, dtype=np.float32)
    if plaque and plaque[1] - plaque[0] >= 0.5:
        a, b = int(plaque[0] * FREQUENCE), int(plaque[1] * FREQUENCE)
        if b <= len(signal):
            return signal[a:b].astype(np.float32)
    pas = FREQUENCE // 10
    marge = FREQUENCE // 5
    meilleur, energie = marge, float("inf")
    for d in range(marge, len(signal) - n - marge, pas):
        e = float(np.mean(signal[d : d + n] ** 2))
        if e < energie:
            meilleur, energie = d, e
    return signal[meilleur : meilleur + n].astype(np.float32)


def boucle(ton, longueur: int):
    """Ton de pièce répété sur `longueur` échantillons, raccords en fondu enchaîné (aucun clic)."""
    import numpy as np

    if longueur <= 0 or len(ton) == 0:
        return np.zeros(max(longueur, 0), dtype=np.float32)
    f = min(len(ton) // 4, FREQUENCE // 20)
    sortie = np.zeros(longueur + len(ton), dtype=np.float32)
    pos = 0
    rampe = np.linspace(0, 1, f, dtype=np.float32) if f > 0 else None
    while pos < longueur:
        morceau = ton.copy()
        if rampe is not None and pos > 0:
            morceau[:f] *= rampe
            sortie[pos : pos + f] *= rampe[::-1]
        sortie[pos : pos + len(morceau)] += morceau
        pos += len(ton) - f
    return sortie[:longueur]


def monter(signal, gardes: list[dict], ton=None, fondu_fin_sec: float = FONDU_FIN_SEC, gains: list[float] | None = None,
           fondus: dict[int, float] | None = None):
    """Assemble les passages gardés : fondu de 15 ms de part et d'autre de chaque coupe, ton de pièce dans le creux.
    `gains` (dB, un par passage) : gain constant sur le morceau, le ton de pièce n'en reçoit pas.
    `fondus` (B-17, rang du raccord → durée en s) : fondu plus long à ce raccord ; la longueur ne change pas."""
    import numpy as np

    f = int(FONDU_COUPE_SEC * FREQUENCE)
    morceaux, enveloppes = [], []
    for k, g in enumerate(gardes):
        a = max(0, int(round(float(g["debutSec"]) * FREQUENCE)))
        b = min(len(signal), int(round(float(g["finSec"]) * FREQUENCE)))
        if b <= a:
            continue
        m = signal[a:b].astype(np.float32).copy()
        if gains and gains[k]:
            m *= 10 ** (gains[k] / 20)
        env = np.ones(b - a, dtype=np.float32)
        # Rang du raccord d'avant et d'après ; passage plus court que deux fois le fondu demandé : 15 ms.
        avant, apres = (int((fondus or {}).get(r, 0) * FREQUENCE) for r in (len(morceaux) - 1, len(morceaux)))
        avant, apres = (n if n > 0 and len(m) > 2 * n else f for n in (avant, apres))
        if k > 0 and len(m) > 2 * avant:
            env[:avant] = np.linspace(0, 1, avant, dtype=np.float32)
        if k < len(gardes) - 1 and len(m) > 2 * apres:
            env[-apres:] = np.minimum(env[-apres:], np.linspace(1, 0, apres, dtype=np.float32))
        morceaux.append(m * env)
        enveloppes.append(env)
    if not morceaux:
        return np.zeros(0, dtype=np.float32)
    voix = np.concatenate(morceaux)
    env = np.concatenate(enveloppes)
    if ton is not None and len(ton):
        voix = voix + boucle(ton, len(voix)) * (1.0 - env)
    # Fin : 50 ms de fondu par défaut (v4 n° 23) ; GV2-33 : réglable (0,12 s pour la face caméra).
    ff = min(len(voix), int(fondu_fin_sec * FREQUENCE))
    if ff > 0:
        voix[-ff:] *= np.linspace(1, 0, ff, dtype=np.float32)
    return voix


# --------------------------------------------------------------------------------------------------------------------
# Contrôle des raccords (B-17, `parametres.controleRaccords`)
# --------------------------------------------------------------------------------------------------------------------

DEFAUTS_REPARABLES = {"clic", "saut", "trou"}


def _journal(motif: str) -> None:
    print(f"[son] contrôle des raccords : {motif}", file=sys.stderr, flush=True)


def corriger_raccords(brut, propre, passages: list[dict], ton, fondu_fin_sec: float, gains: list[float], monte):
    """Une seule passe sur le son monté `monte`. Rend (son, instants, défauts avant, décalage corrigé en s).
    Ne touche jamais aux `gardes` : les mots, les sous-titres et l'image suivent ces bornes."""
    instants = raccords_son.instants_raccords(passages, len(propre), FREQUENCE)
    avant = raccords_son.controler_raccords(monte, instants, FREQUENCE)
    son = monte
    reparables = [r for r in avant if DEFAUTS_REPARABLES & set(r["defauts"])]
    if reparables:
        rangs = {round(t, 3): k for k, t in enumerate(instants)}
        larges = {rangs[r["instantSec"]]: raccords_son.FONDU_LARGE_SEC for r in reparables if "clic" in r["defauts"]}
        son = monter(propre, passages, ton, fondu_fin_sec, gains, larges)
        dessous = boucle(ton, len(son))
        for r in reparables:
            if "trou" in r["defauts"]:
                for a, b in raccords_son.plages_muettes(son, r["instantSec"], FREQUENCE):
                    son[a:b] += dessous[a:b]
        son = raccords_son.adoucir_sauts(son, instants, FREQUENCE)
    decalage = raccords_son.decalage_sec(son, monter(brut, passages, None, fondu_fin_sec), FREQUENCE)
    if decalage is None or abs(decalage) <= raccords_son.DECALAGE_MIN_SEC:
        decalage = 0.0
    else:
        son = raccords_son.recaler(son, decalage, FREQUENCE, boucle(ton, int(round(abs(decalage) * FREQUENCE))))
    if len(son) != len(monte):  # l'image et le son se sépareraient
        _journal("longueur")
        return monte, instants, avant, 0.0
    return son, instants, avant, decalage


def raccords_restants(chemin: str, instants: list[float], avant: list[dict], decalage: float) -> dict:
    """Les défauts qui RESTENT sur le fichier final, aux instants du montage (le son recalé est lu à sa place)."""
    lus = [max(0.0, t - decalage) for t in instants]
    restants = raccords_son.controler_raccords(lire_son(chemin), lus, FREQUENCE)
    montage = {round(x, 3): round(t, 3) for x, t in zip(lus, instants)}
    restants = [{**r, "instantSec": montage[r["instantSec"]]} for r in restants]
    apres = {r["instantSec"]: set(r["defauts"]) for r in restants}
    corriges = sum(1 for r in avant if DEFAUTS_REPARABLES & set(r["defauts"]) and not DEFAUTS_REPARABLES & set(r["defauts"]) & apres.get(r["instantSec"], set()))
    return {"raccords": restants, "raccordsCorriges": corriges, **({"decalageCorrigeMs": round(decalage * 1000)} if decalage else {})}


# --------------------------------------------------------------------------------------------------------------------
# Chaîne voix et niveau
# --------------------------------------------------------------------------------------------------------------------

def commande_mesure_loudnorm(chemin: str, chaine: str, cible: float = CIBLE_LUFS) -> list[str]:
    """Ligne de commande de la passe de MESURE loudnorm (pure : aucun processus lancé)."""
    filtres = [chaine] if chaine else []  # un élément vide fait échouer FFmpeg
    filtres.append(f"loudnorm=I={cible}:TP={CRETE_DBTP}:LRA={PLAGE_LU}:print_format=json")
    return ["ffmpeg", "-v", "info", "-nostdin", "-i", chemin, "-af", ",".join(filtres), "-f", "null", "-"]


def mesurer_loudnorm(chemin: str, chaine: str, cible: float = CIBLE_LUFS) -> dict:
    r = subprocess.run(commande_mesure_loudnorm(chemin, chaine, cible), capture_output=True)
    texte = r.stderr.decode("utf-8", "replace")
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", texte, re.S)
    if r.returncode != 0 or not m:
        raise ErreurTravail("inconnu", "Mesure du niveau sonore impossible.")
    return json.loads(m.group(0))


def mesurer_ebur128(chemin: str) -> dict:
    """Niveau intégré (LUFS), plage (LU) et crête vraie (dBTP) du fichier final."""
    r = subprocess.run(["ffmpeg", "-v", "info", "-nostdin", "-i", chemin, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True)
    texte = r.stderr.decode("utf-8", "replace")
    resume = texte[texte.rfind("Summary:") :] if "Summary:" in texte else texte

    def nombre(motif: str) -> float | None:
        m = re.search(motif, resume)
        return float(m.group(1)) if m else None

    return {"lufs": nombre(r"I:\s+(-?[\d.]+) LUFS"), "lra": nombre(r"LRA:\s+(-?[\d.]+) LU"), "crete": nombre(r"Peak:\s+(-?[\d.]+) dBFS")}


# Lot G : « plus fort » / « moins fort » demandés au monteur (± 1 LU, toujours dans la tolérance du contrôle).
CIBLES_VOLUME = {"plus-fort": CIBLE_LUFS + 1.0, "moins-fort": CIBLE_LUFS - 1.0}


def faut_normaliser(demande: dict) -> bool:
    """`parametres.normaliser` : booléen facultatif, ABSENT → vrai (chaîne voix + loudnorm 2 passes, comportement d'origine)."""
    valeur = parametre(demande, "normaliser")
    if valeur is None:
        return True
    if not isinstance(valeur, bool):
        raise ErreurTravail("refuse", "normaliser invalide : booléen attendu.", False)
    return valeur


def filtre_normalisation(mesure: dict, cible: float = CIBLE_LUFS) -> str:
    return (
        f"loudnorm=I={cible}:TP={CRETE_DBTP}:LRA={PLAGE_LU}:measured_I={mesure['input_i']}:measured_TP={mesure['input_tp']}"
        f":measured_LRA={mesure['input_lra']}:measured_thresh={mesure['input_thresh']}:offset={mesure['target_offset']}:linear=true"
    )


def filtre_chaine_pro(normaliser: bool = True, mesure: dict | None = None, cible: float = CIBLE_LUFS, filtres: list[str] | None = None) -> str:
    """Filtres de la passe finale : chaîne voix puis loudnorm (sauf `normaliser=False`), rééchantillonnage 48 kHz."""
    filtres = [CHAINE_VOIX] if filtres is None else list(filtres)
    if normaliser:
        if mesure is None:
            raise ErreurTravail("inconnu", "Mesure loudnorm manquante pour la normalisation.")
        filtres.append(filtre_normalisation(mesure, cible))
    filtres.append(f"aresample={FREQUENCE}")
    return ",".join(filtres)


def commande_chaine_pro(chemin_entree: str, chemin_sortie: str, cible: float = CIBLE_LUFS, normaliser: bool = True, mesure: dict | None = None, filtres: list[str] | None = None) -> list[str]:
    """Ligne de commande de la passe finale de la chaîne voix (pure : aucun processus lancé)."""
    return ["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", chemin_entree, "-af", filtre_chaine_pro(normaliser, mesure, cible, filtres), "-c:a", "flac", "-sample_fmt", "s32", "-ar", str(FREQUENCE), chemin_sortie]


def chaine_pro(chemin_entree: str, chemin_sortie: str, cible: float = CIBLE_LUFS, normaliser: bool = True, filtres: list[str] | None = None) -> dict:
    mesure = mesurer_loudnorm(chemin_entree, CHAINE_VOIX if filtres is None else ",".join(filtres), cible) if normaliser else None
    executer(commande_chaine_pro(chemin_entree, chemin_sortie, cible, normaliser, mesure, filtres))
    return mesurer_ebur128(chemin_sortie)


def mode_niveau(stderr: str) -> str:
    """Le mode réellement suivi par la SECONDE passe de `loudnorm` ; illisible : « dynamic » (rien n'est promis)."""
    m = re.search(r'"normalization_type"\s*:\s*"(\w+)"', stderr)
    return "linear" if m and m.group(1).lower() == "linear" else "dynamic"


def _limiteur(gain_db: float) -> str:
    """Gain puis limiteur suréchantillonné. `level=0` : sans lui il remonte tout seul ; `latency=1` : aucun retard."""
    return f"volume={gain_db:.4f}dB,aresample=192000,alimiter=limit={10 ** (PLAFOND_DB / 20):.6f}:attack=5:release=50:level=0:latency=1,aresample={FREQUENCE}"


def _filtrer_en_wav(entree_wav: str, filtre: str, sortie: str) -> str:
    executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", entree_wav, "-af", filtre, "-c:a", "pcm_f32le", "-ar", str(FREQUENCE), sortie])
    return sortie


def chaine_claire(entree_wav: str, sortie: str, cible: float = CIBLE_LUFS, filtres: list[str] | None = None) -> dict:
    """
    Niveau fixe, chaîne voix, puis juste assez de gain sous le limiteur pour atteindre la cible : la dernière passe de
    `loudnorm` n'a plus qu'un petit écart à rattraper et reste linéaire (elle compresse dès que crête + gain dépasse la
    crête permise, ou dès que la plage mesurée dépasse `LRA`). Rend les mesures du fichier final, plus `mode`,
    `tours`, `limiteDb` (de combien les pics ont été baissés) et `niveauAvantLufs`.
    `filtres` : ceux de la voix (ceux de « clair » par défaut). Liste VIDE : le son n'est pas retouché, et sans pic qui
    dépasserait, aucun limiteur n'est posé (`tours` 0).
    """
    avant = mesurer_ebur128(entree_wav)["lufs"]
    if avant is None or avant <= -69:  # rien à mettre au niveau
        return {**chaine_pro(entree_wav, sortie, cible, filtres=filtres), "mode": "dynamic", "tours": 0, "limiteDb": 0.0, "niveauAvantLufs": avant}
    voix = [CHAINE_VOIX] if filtres is None else list(filtres)
    chaine = _filtrer_en_wav(entree_wav, ",".join([f"volume={NIVEAU_AVANT - avant:.4f}dB", *voix]), f"{sortie}.chaine.wav")
    mesures_chaine = mesurer_ebur128(chaine)

    # Son non retouché : un simple gain suffit-il sans qu'un pic dépasse ?
    mesure = mesurer_loudnorm(chaine, "", cible) if not voix else None
    if mesure and float(mesure["input_tp"]) + cible - float(mesure["input_i"]) <= CRETE_DBTP:
        limite, tours, limite_db = chaine, 0, 0.0
    else:
        bas = cible - mesures_chaine["lufs"]
        haut = bas + RECHERCHE_DB
        gain, tours = bas, 0
        while True:
            # La mesure de `loudnorm` lui-même : c'est elle qui décide du mode, et elle s'écarte de `ebur128`.
            mesure = mesurer_loudnorm(chaine, _limiteur(gain), cible)
            tours += 1
            ecart = float(mesure["input_i"]) - cible
            lineaire = float(mesure["input_tp"]) - ecart <= CRETE_DBTP  # crête après le rattrapage
            if (abs(ecart) <= ECART_LU and lineaire) or tours >= RECHERCHES_MAX:
                break
            if ecart < 0:
                bas = gain
            else:
                haut = gain
            gain = (bas + haut) / 2
        limite = _filtrer_en_wav(chaine, _limiteur(gain), f"{sortie}.limite.wav")
        crete = mesures_chaine["crete"]
        limite_db = round(max(0.0, crete + gain - PLAFOND_DB), 1) if crete is not None else 0.0

    plage = min(PLAGE_MAX_LU, max(PLAGE_LU, float(mesure["input_lra"])))
    if float(mesure["input_lra"]) == 0:  # `loudnorm` prend une plage mesurée nulle pour une mesure absente : dynamique
        mesure = {**mesure, "input_lra": "0.01"}
    filtre = filtre_normalisation(mesure, cible).replace(f":LRA={PLAGE_LU}:", f":LRA={plage}:")
    r = executer(["ffmpeg", "-v", "info", "-nostdin", "-y", "-i", limite, "-af", f"{filtre}:print_format=json,aresample={FREQUENCE}", "-c:a", "flac", "-sample_fmt", "s32", "-ar", str(FREQUENCE), sortie])
    for temporaire in {chaine, limite}:
        os.remove(temporaire)
    return {
        **mesurer_ebur128(sortie),
        "mode": mode_niveau(r.stderr.decode("utf-8", "replace")),
        "tours": tours,
        "limiteDb": limite_db,
        "niveauAvantLufs": avant,
    }


def profil_demande(demande: dict) -> str | None:
    """`parametres.profil` : absent → le son d'aujourd'hui ; un nom inconnu est refusé."""
    valeur = parametre(demande, "profil")
    if valeur is not None and valeur not in PROFILS_ENVOYES:
        raise ErreurTravail("refuse", "Profil de son inconnu.", False)
    return valeur


def executer_son(demande: dict, dossier: str, progression: Callable[[int], None]) -> dict:
    if parametre(demande, "etape") == "mesurer":  # B-14 : des mesures seulement, aucun son produit
        from .alertes_son import executer_mesure
        return executer_mesure(demande, dossier, progression)
    normaliser = faut_normaliser(demande)
    profil = profil_demande(demande)
    sonde = sonder(demande["source"])
    if not sonde["son"]:
        raise ErreurTravail("refuse", "La prise n'a pas de son.", False)
    if profil:
        signal, canal = lire_son_utile(demande["source"])
    else:
        signal = lire_son(demande["source"])
    progression(10)
    brut = ecrire_wav(os.path.join(dossier, "brut.wav"), signal)
    voix = parametre(demande, "voix") or {}
    voix = voix if isinstance(voix, dict) else {}
    methode = "deepfilternet"
    dose, ecart_fond = dose_nettoyage(signal) if profil else (MELANGE_DFN, None)
    if profil:
        dose = dose_du_profil(profil, dose)
    if voix.get("nettoyer") is False:
        dose = 0.0
    if voix.get("nettoyer") is False or dose == 0:
        # Lot G : Will a demandé le son tel quel (aucun débruitage) ; la chaîne voix et le niveau restent.
        methode = "aucun"
        propre = signal
    else:
        try:
            propre = debruiter_deepfilternet(signal, lambda i, n: progression(10 + int(50 * i / n)), dose)
        except Exception:  # noqa: BLE001 — une brique ratée n'empêche jamais la livraison : secours afftdn
            methode = "afftdn"
            propre = lire_son(debruiter_afftdn(brut, os.path.join(dossier, "afftdn.wav")))
            if profil:
                propre = melanger(propre, signal, dose)
    progression(62)
    gardes = parametre(demande, "gardes")
    gains: list[float] = []
    raccords: tuple | None = None
    if isinstance(gardes, list) and gardes:
        plaque = parametre(demande, "plaqueSec")
        ton = ton_de_piece(propre, tuple(plaque) if isinstance(plaque, list) and len(plaque) == 2 else None)
        fondu = parametre(demande, "fonduFinSec")
        fondu = float(fondu) if isinstance(fondu, (int, float)) and not isinstance(fondu, bool) and 0 <= fondu <= 1 else FONDU_FIN_SEC
        passages = [g for g in gardes if isinstance(g, dict)]
        gains = gains_morceaux(propre, passages) if profil and profil != "aucun" else []
        monte_sans_controle = monter(propre, passages, ton, fondu, gains)
        if parametre(demande, "controleRaccords") is True:
            try:
                monte_sans_controle, *raccords = corriger_raccords(signal, propre, passages, ton, fondu, gains, monte_sans_controle)
            except Exception as e:  # noqa: BLE001 — le contrôle n'empêche jamais la vidéo
                _journal(type(e).__name__)
        propre = monte_sans_controle
    if len(propre) < FREQUENCE // 10:
        raise ErreurTravail("refuse", "Son trop court après les coupes.", False)
    monte = ecrire_wav(os.path.join(dossier, "monte.wav"), propre)
    progression(75)
    final = os.path.join(dossier, "son.flac")
    cible = CIBLES_VOLUME.get(str(voix.get("volume")), CIBLE_LUFS)
    ajouts: dict = {}
    filtres = filtres_voix(profil) if profil else None
    if profil and normaliser:
        mesures = chaine_claire(monte, final, cible, filtres)
        ajouts = {"niveauAvantLufs": mesures["niveauAvantLufs"], "modeNiveau": mesures["mode"], "limiteDb": mesures["limiteDb"]}
    else:
        if profil:  # sans mise au niveau : seul le niveau d'entrée est mesuré
            ajouts = {"niveauAvantLufs": mesurer_ebur128(monte)["lufs"]}
        mesures = chaine_pro(monte, final, cible, normaliser, filtres)
    if profil:
        ajouts = {
            "profil": profil,
            "doseNettoyage": dose,
            "ecartVoixFondDb": ecart_fond,
            "canal": canal,
            **ajouts,
            "gainsMorceaux": {"min": round(min(gains, default=0.0), 1), "max": round(max(gains, default=0.0), 1)},
        }
    if raccords:
        try:
            ajouts = {**ajouts, **raccords_restants(final, *raccords)}
        except Exception as e:  # noqa: BLE001
            _journal(type(e).__name__)
    progression(92)
    deposer_fichier(depot(demande, "son"), final, "audio/flac")
    duree = len(propre) / FREQUENCE
    nettoyer_dossier(dossier)
    return {
        "fichierCle": cle(demande, "son"),
        **({"niveauLufs": mesures["lufs"]} if mesures["lufs"] is not None else {}),
        **({"cretedBTP": mesures["crete"]} if mesures["crete"] is not None else {}),
        **({"plageLU": mesures["lra"]} if mesures["lra"] is not None else {}),
        "dureeSec": round(duree, 3),
        "debruitage": methode,
        **ajouts,
    }
