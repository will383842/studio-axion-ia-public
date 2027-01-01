"""
Lumière stable (C-04) : une courbe d'exposition très lente, calculée UNE fois sur la prise entière à partir d'une clarté
du visage par seconde, puis lue à l'instant de la prise (aucun état : deux tranches se raccordent). Module pur.

Clartés sûres → médiane glissante (9 s) → moyenne (5 s, extrêmes à demi-poids) → gain = médiane de la vidéo / clarté lissée → borné à ±10 % →
pente bornée à 2 % par seconde, à l'aller puis au retour. Un saut de plus de 25 % n'est jamais masqué : rien n'est fait.
"""
from __future__ import annotations

PAS_SEC = 1.0
FENETRE_SEC = 9.0
LISSAGE_SEC = 5.0
SEUIL_VARIATION = 0.06
CORRECTION_MAX = 0.10
PENTE_MAX_PAR_SEC = 0.02
SAUT = 0.25
MESURES_MIN = 9

VISAGE_PROCHE_SEC = 0.3
MAIN_PROCHE_SEC = 0.5


def mesures_sures(t, clartes, t_piste, trouve, mains, boites) -> tuple:
    """(t, clartés) sans les secondes douteuses : visage perdu à moins de 0,3 s, ou paume d'une main dans la boîte du
    visage à moins de 0,5 s. `mains` : [{t, x, y}] ; `boites` : [x, y, l, h] par instant de `t_piste`, mêmes repères."""
    import numpy as np

    tp = np.asarray(t_piste, dtype=np.float64)
    vus = tp[np.asarray(trouve, dtype=bool)]
    devant = []
    for m in mains:
        if len(tp) == 0:
            break
        x, y, largeur, hauteur = boites[int(np.argmin(np.abs(tp - m["t"])))]
        if x <= m["x"] <= x + largeur and y <= m["y"] <= y + hauteur:
            devant.append(m["t"])
    devant = np.asarray(devant, dtype=np.float64)

    def sure(instant, clarte):
        if clarte is None or not np.isfinite(clarte) or clarte <= 0:
            return False
        if not np.any(np.abs(vus - instant) <= VISAGE_PROCHE_SEC):
            return False
        return not np.any(np.abs(devant - instant) <= MAIN_PROCHE_SEC)

    gardees = [(float(i), float(c)) for i, c in zip(t, clartes) if sure(i, c)]
    return [i for i, _ in gardees], [c for _, c in gardees]


def sauts(t, clartes) -> list[float]:
    """Instants d'un changement brusque : médiane des 3 mesures avant contre les 3 après. Un seul instant par saut."""
    import numpy as np

    v = np.asarray(clartes, dtype=np.float64)
    trouves: list[float] = []
    groupe: list[tuple[float, int]] = []

    def clore():
        if groupe:
            trouves.append(round(float(t[max(groupe)[1]]), 2))
            groupe.clear()

    for i in range(3, len(v) - 2):
        avant, apres = float(np.median(v[i - 3 : i])), float(np.median(v[i : i + 3]))
        if abs(apres - avant) > SAUT * max(avant, 1e-6):
            # Dans le groupe, l'instant retenu est celui où les moyennes s'écartent le plus.
            groupe.append((abs(float(v[i : i + 3].mean() - v[i - 3 : i].mean())), i))
        else:
            clore()
    clore()
    return trouves


def _glissant(t, v, fenetre: float, reduire):
    import numpy as np

    return np.array([reduire(v[np.abs(t - i) <= fenetre / 2]) for i in t], dtype=np.float64)


def _moyenne_glissante(t, v):
    """Moyenne sur 5 s, poids 0,5 aux deux mesures extrêmes : une oscillation d'une seconde sur deux s'annule."""
    import numpy as np

    def une(i):
        ecart = np.abs(t - i)
        dedans = ecart <= LISSAGE_SEC / 2
        return np.average(v[dedans], weights=np.where(ecart[dedans] > LISSAGE_SEC / 2 - PAS_SEC, 0.5, 1.0))

    return np.array([une(i) for i in t], dtype=np.float64)


def _variation(v) -> float:
    import numpy as np

    return float((np.percentile(v, 95) - np.percentile(v, 5)) / max(float(np.median(v)), 1e-6))


def courbe_exposition(t, clartes) -> dict:
    """{t, gain, appliquee, raison, variationAvant, variationApres, sauts}. Non appliquée : gain 1 partout."""
    import numpy as np

    instants = np.asarray(t, dtype=np.float64)
    v = np.asarray(clartes, dtype=np.float64)

    def rien(raison, variation=None, trouves=()):
        return {"t": instants.tolist(), "gain": [1.0] * len(instants), "appliquee": False, "raison": raison, "variationAvant": variation, "variationApres": variation, "sauts": list(trouves)}

    if len(v) < MESURES_MIN:
        return rien("trop-peu")
    lissee = _moyenne_glissante(instants, _glissant(instants, v, FENETRE_SEC, np.median))
    avant = round(_variation(lissee), 4)
    trouves = sauts(instants, v)
    if trouves:
        return rien("saut", avant, trouves)
    if avant < SEUIL_VARIATION:
        return rien("stable", avant)

    gain = np.clip(float(np.median(v)) / np.maximum(lissee, 1e-6), 1 - CORRECTION_MAX, 1 + CORRECTION_MAX)
    for rang in (range(1, len(gain)), range(len(gain) - 2, -1, -1)):
        for i in rang:
            voisin = i - rang.step
            marge = PENTE_MAX_PAR_SEC * abs(instants[i] - instants[voisin])
            gain[i] = min(max(gain[i], gain[voisin] - marge), gain[voisin] + marge)
    return {
        "t": instants.tolist(),
        "gain": gain.tolist(),
        "appliquee": True,
        "raison": None,
        "variationAvant": avant,
        "variationApres": round(_variation(lissee * gain), 4),
        "sauts": [],
    }


def gain_a(courbe, t) -> float:
    """Gain à l'instant `t` de la PRISE ; 1.0 si la courbe n'est pas appliquée."""
    import numpy as np

    if not courbe or not courbe.get("appliquee"):
        return 1.0
    return float(np.interp(t, courbe["t"], courbe["gain"]))
