"""
Prévenir tôt (B-14) : vent, bruit, écho, saturation, micro muet. Des MESURES sur la prise brute ; le studio décide des
avis. `mesurer_alertes` est PUR (numpy, aucun modèle) ; `executer_mesure` lit la prise et ne dépose rien.

Seuils PROVISOIRES : réglés sur des sons de synthèse, aucune vraie prise n'a été entendue.
"""
from __future__ import annotations

import os
from typing import Callable

PAS_SEC = 0.05
PAS_FIN_SEC = 0.01
TRANCHE_LECTURE_SEC = 30.0
# La parole est cherchée entre ces fréquences : le vent et le grondement, plus graves, n'y entrent pas.
BANDE_PAROLE_HZ = (200.0, 4000.0)
GRAVE_MAX_HZ = 120.0
# Un pas est de la parole s'il dépasse à la fois « la voix moins 25 dB » et « le fond plus 8 dB ».
PAROLE_SOUS_VOIX_DB = 25.0
PAROLE_SUR_FOND_DB = 8.0
# Saturation : au moins 3 échantillons de suite à moins de 1,5 % de la crête DU FICHIER (un téléphone écrête parfois bas).
PART_CRETE = 0.985
SUITE_SATUREE = 3
CRETE_MIN = 0.05
# En dessous : silence numérique, écarté du bruit de fond.
SILENCE_NUMERIQUE_DB = -100.0
# Vent : le grave domine les pas sans parole, ET son niveau change.
VENT_GRAVE_SUR_RESTE_DB = 3.0
VENT_VARIATION_DB = 6.0
VENT_SOUS_VOIX_MAX_DB = 30.0
VENT_PAS_MIN = 10
# Bruit de fond : lu dans les pas CALMES, à 150 ms au moins d'un pas fort (« la voix moins 20 dB »).
FORT_SOUS_VOIX_DB = 20.0
MARGE_CALME_PAS = 3
# Moins d'un pas calme audible sur deux : les blancs sont vides, il n'y a pas de fond à mesurer.
CALMES_AUDIBLES_MIN = 0.5
# Écho : un mot fort suivi de 0,3 s sans rien de fort ; on mesure jusqu'où le son reste à moins de 20 dB du mot.
BLANC_APRES_MOT_SEC = 0.3
FENETRE_QUEUE_SEC = 0.5
MOT_FORT_SOUS_CRETE_DB = 15.0
FINS_MIN = 5
CHUTE_DB = 20.0
# Micro muet.
CANAL_MUET_DB = -70.0
TOUT_MUET_DB = -60.0


def _db(np, puissance):
    return 10 * np.log10(np.asarray(puissance, dtype=np.float64) + 1e-20)


def _blocs(signal, frequence: int):
    """Tranches de 30 s, toujours (n, canaux) : un fichier projeté en mémoire n'est jamais chargé en entier."""
    taille = int(TRANCHE_LECTURE_SEC * frequence)
    for debut in range(0, len(signal), taille):
        bloc = signal[debut : debut + taille]
        yield bloc if bloc.ndim == 2 else bloc[:, None]


def _suites(np, masque) -> int:
    """Nombre d'échantillons pris dans une suite d'au moins `SUITE_SATUREE`."""
    bords = np.flatnonzero(np.diff(np.concatenate(([0], masque.astype(np.int8), [0]))))
    longueurs = bords[1::2] - bords[0::2]
    return int(longueurs[longueurs >= SUITE_SATUREE].sum())


def _niveaux_canaux(np, signal, frequence: int, pas: int):
    """Puissance par pas de 50 ms et par canal, et la crête du fichier."""
    puissances, crete = [], 0.0
    for bloc in _blocs(signal, frequence):
        x = np.nan_to_num(np.asarray(bloc, dtype=np.float64))
        if len(x):
            crete = max(crete, float(np.abs(x).max()))
        n = len(x) // pas
        if n:
            puissances.append((x[: n * pas].reshape(n, pas, x.shape[1]) ** 2).mean(axis=1))
    return (np.concatenate(puissances) if puissances else np.zeros((0, 1))), crete


def _retombee_ms(np, fin_db) -> float | None:
    """Temps pour perdre 20 dB après un mot, médiane des fins suivies d'un blanc ; None : pas assez de fins."""
    blanc, fenetre = int(round(BLANC_APRES_MOT_SEC / PAS_FIN_SEC)), int(round(FENETRE_QUEUE_SEC / PAS_FIN_SEC))
    forts = np.flatnonzero(fin_db > np.percentile(fin_db, 95) - MOT_FORT_SOUS_CRETE_DB)
    durees = []
    for fort, suivant in zip(forts, np.append(forts[1:], len(fin_db))):
        if suivant - fort <= blanc:
            continue
        reference = np.percentile(fin_db[max(0, fort - 20) : fort + 1], 90)
        queue = fin_db[fort : min(suivant, fort + fenetre + 1)]
        # Un fond trop haut : la chute ne se mesure pas.
        if np.percentile(queue, 10) >= reference - CHUTE_DB - 6:
            continue
        durees.append(int(np.flatnonzero(queue >= reference - CHUTE_DB)[-1]) * PAS_FIN_SEC * 1000)
    return round(float(np.median(durees))) if len(durees) >= FINS_MIN else None


def mesurer_alertes(signal, frequence: int, sonie_lufs: float | None = None) -> dict:
    """
    `signal` : (n, 2) ou (n,), à sa fréquence d'origine. `canalMuet` : 0, 1 (un canal sur deux) ou 2 (on n'entend rien).
    `partSaturee` : part du temps de parole. Une mesure impossible vaut None.
    """
    import numpy as np

    pas, pas_fin = int(PAS_SEC * frequence), int(PAS_FIN_SEC * frequence)
    vide = {"partSaturee": None, "bruitDeFondDb": None, "ecartVoixFondDb": None, "vent": None, "retombeeMs": None,
            "sonieLufs": sonie_lufs, "canalMuet": 0, "parolePct": None}
    puissances, crete = _niveaux_canaux(np, signal, frequence, pas)
    if len(puissances) < 2:
        return vide
    niveaux = _db(np, puissances)
    forts = np.percentile(niveaux, 99, axis=0)
    if forts.max() < TOUT_MUET_DB:
        return {**vide, "canalMuet": 2}
    canal = int(np.argmax(puissances.mean(axis=0)))
    muet = 1 if len(forts) > 1 and forts.min() < CANAL_MUET_DB else 0

    fenetre = np.hanning(pas)
    frequences = np.fft.rfftfreq(pas, 1 / frequence)
    bande = (frequences >= BANDE_PAROLE_HZ[0]) & (frequences <= BANDE_PAROLE_HZ[1])
    grave = frequences < GRAVE_MAX_HZ
    bandes, graves, restes, satures, fins = [], [], [], [], []
    for bloc in _blocs(signal, frequence):
        x = np.nan_to_num(np.asarray(bloc[:, min(canal, bloc.shape[1] - 1)], dtype=np.float64))
        n = len(x) // pas
        if not n:
            continue
        x = x[: n * pas]
        spectre = np.abs(np.fft.rfft(x.reshape(n, pas) * fenetre, axis=1)) ** 2 / (pas * (fenetre**2).sum())
        spectre[:, 1:] *= 2
        bandes.append(spectre[:, bande].sum(axis=1))
        graves.append(spectre[:, grave].sum(axis=1))
        restes.append(spectre[:, ~grave].sum(axis=1))
        hauts = np.abs(x) >= PART_CRETE * crete
        satures.extend(_suites(np, hauts[i * pas : (i + 1) * pas]) for i in range(n))
        fins.append((x[: (len(x) // pas_fin) * pas_fin].reshape(-1, pas_fin) ** 2).mean(axis=1))

    bande_db = _db(np, np.concatenate(bandes))
    total_db = niveaux[: len(bande_db), canal]
    voix_bande, fond_bande = np.percentile(bande_db, 95), np.percentile(bande_db, 10)
    parole = bande_db > max(voix_bande - PAROLE_SOUS_VOIX_DB, fond_bande + PAROLE_SUR_FOND_DB)

    voix = np.percentile(total_db, 90)
    # Dans un bruit fort, « la voix moins 20 dB » engloberait tout : le seuil reste au-dessus du fond.
    seuil = max(voix - FORT_SOUS_VOIX_DB, np.percentile(total_db, 10) + PAROLE_SUR_FOND_DB)
    forts_pas = (total_db > seuil).astype(float)
    proches = np.convolve(forts_pas, np.ones(2 * MARGE_CALME_PAS + 1), mode="full")[MARGE_CALME_PAS : MARGE_CALME_PAS + len(total_db)] > 0
    loin = total_db[~proches]
    audibles = loin[loin > SILENCE_NUMERIQUE_DB]
    fond = float(np.median(audibles)) if len(audibles) and len(audibles) >= CALMES_AUDIBLES_MIN * len(loin) else None
    ecart = None if fond is None else float(voix - fond)

    vent = False
    calmes = ~parole
    if calmes.sum() >= VENT_PAS_MIN:
        g, r = np.concatenate(graves)[calmes], np.concatenate(restes)[calmes]
        # Lissé sur 3 pas : un grondement régulier varie déjà beaucoup d'un pas de 50 ms à l'autre.
        g_db = _db(np, np.convolve(g, np.ones(3) / 3, mode="valid"))
        vent = bool(
            _db(np, g.mean()) - _db(np, r.mean()) > VENT_GRAVE_SUR_RESTE_DB
            and np.percentile(g_db, 90) - np.percentile(g_db, 10) > VENT_VARIATION_DB
            and np.percentile(g_db, 90) > np.percentile(total_db, 90) - VENT_SOUS_VOIX_MAX_DB
        )

    nombre_parole = int(parole.sum())
    part = None
    if nombre_parole and crete >= CRETE_MIN:
        part = round(min(1.0, sum(satures) / (nombre_parole * pas)), 5)
    return {
        "partSaturee": part,
        "bruitDeFondDb": None if fond is None else round(fond, 1),
        "ecartVoixFondDb": None if ecart is None else round(ecart, 1),
        "vent": vent,
        "retombeeMs": _retombee_ms(np, _db(np, np.concatenate(fins))),
        "sonieLufs": sonie_lufs,
        "canalMuet": muet,
        "parolePct": round(100 * nombre_parole / len(parole), 1),
    }


def executer_mesure(demande: dict, dossier: str, progression: Callable[[int], None]) -> dict:
    """`parametres.etape: "mesurer"` : le son de la prise, deux canaux au plus, à sa fréquence ; aucun dépôt."""
    import json

    import numpy as np

    from .media import FILTRE_SON_ALIGNE, ErreurTravail, entree, executer, nettoyer_dossier
    from .son import mesurer_ebur128

    sortie = executer(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate,channels", "-of", "json", demande["source"]])
    flux = json.loads(sortie.stdout or b"{}").get("streams") or []
    if not flux:
        raise ErreurTravail("refuse", "La prise n'a pas de son.", False)
    frequence = int(flux[0].get("sample_rate") or 48000)
    canaux = 2 if int(flux[0].get("channels") or 1) > 1 else 1
    brut = os.path.join(dossier, "mesure.f32")
    executer(["ffmpeg", "-v", "error", "-nostdin", "-y", *entree(demande["source"]), "-map", "0:a:0", "-vn",
              "-af", FILTRE_SON_ALIGNE, "-ac", str(canaux), "-ar", str(frequence), "-f", "f32le", "-c:a", "pcm_f32le", brut])
    progression(50)
    if not os.path.getsize(brut):
        raise ErreurTravail("refuse", "La prise n'a pas de son.", False)
    wav = os.path.join(dossier, "mesure.wav")
    executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "f32le", "-ar", str(frequence), "-ac", str(canaux), "-i", brut, "-c:a", "pcm_f32le", wav])
    sonie = mesurer_ebur128(wav)["lufs"]
    progression(70)
    signal = np.memmap(brut, dtype=np.float32, mode="r").reshape(-1, canaux)
    alertes = mesurer_alertes(signal, frequence, sonie)
    del signal
    nettoyer_dossier(dossier)
    return {"alertes": alertes}
