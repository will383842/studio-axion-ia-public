"""
Mesure du son d'une prise (B-07), pour poser les coupes au creux : énergie au pas de 10 ms (au dB), vrais silences et,
si le détecteur de voix est là, probabilité de parole. Numpy seul : les probabilités sont calculées par l'appelant.

C'est une MESURE, à ne pas confondre avec le réglage `son.profilSon`, qui est un choix de traitement.
"""
from __future__ import annotations

PAS_SEC = 0.01
# Pas du détecteur de voix : 512 échantillons à 16 kHz.
PAS_PAROLE_SEC = 0.032
# Seuil d'un silence : 35 dB sous la parole ; avec un fond bruyant, juste au-dessus du fond, sans jamais remonter à
# moins de 15 dB de la parole.
SOUS_PAROLE_DB = 35.0
AU_DESSUS_FOND_DB = 6.0
SOUS_PAROLE_MIN_DB = 15.0


def _ecart_silence(np, energie) -> float:
    parole, fond = np.percentile(energie, 90), np.percentile(energie, 10)
    seuil = max(parole - SOUS_PAROLE_DB, min(fond + AU_DESSUS_FOND_DB, parole - SOUS_PAROLE_MIN_DB))
    return float(parole - seuil)


def mesurer(son, sr: int = 16000, probabilites=None) -> dict | None:
    """`{ pasSec, energieDb, silences, parole }` d'un son mono 16 kHz en float32 ; None s'il est trop court."""
    import numpy as np

    from .ctc import FREQ, energie, silences

    son = np.asarray(son, dtype=np.float32)
    pas = int(PAS_SEC * sr)
    nombre = len(son) // pas
    if sr != FREQ or not nombre:
        return None
    moyenne = (son[: nombre * pas].astype(np.float64).reshape(nombre, pas) ** 2).mean(axis=1)
    niveaux = 10 * np.log10(moyenne + 1e-12)
    blancs = silences(son, ecart_db=_ecart_silence(np, energie(son)))
    return {
        "pasSec": PAS_SEC,
        "energieDb": [int(x) for x in np.rint(niveaux)],
        "silences": [{"debutSec": round(float(a), 3), "finSec": round(float(b), 3)} for a, b in blancs],
        "parole": None if probabilites is None else {"pasSec": PAS_PAROLE_SEC, "probabilite": [round(float(p), 2) for p in probabilites]},
    }
