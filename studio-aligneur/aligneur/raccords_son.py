"""
Raccords du son (B-17) : à chaque coupe, la voix s'enchaîne-t-elle sans clic, sans saut de volume, sans trou ; la voix
montée est-elle à l'heure. PUR (numpy) : aucun fichier, aucun processus. Les instants sont en temps MONTÉ (s).
"""
from __future__ import annotations

FENETRE_SEC = 1.5
FONDU_LARGE_SEC = 0.025
ECART_DB_MAX = 6.0
TROU_MIN_SEC = 0.02
COLLE_MAX_SEC = 0.06
DECALAGE_MIN_SEC = 0.01

# Clic : un saut entre deux échantillons voisins, bref, bien plus grand que les sauts ordinaires autour.
CLIC_ZONE_SEC = 0.002
CLIC_FOIS = 8.0
CLIC_ECHANTILLONS_MAX = 3
CLIC_CENTILE = 99.9
SAUT_ORDINAIRE_MIN = 0.001
# Saut de volume.
PAS_NIVEAU_SEC = 0.05
VOIX_MIN_DB = -55.0
CORRECTION_MAX_DB = 3.0
RETOUR_SEC = 1.0
# Trou : sous −90 dBFS.
TROU_AMPLITUDE = 10 ** (-90 / 20)
TROU_RECHERCHE_SEC = 0.1
# Deux raccords plus proches que ceci se partagent la fenêtre.
VOISIN_SEC = 0.2
# Retard de la voix.
ENVELOPPE_HZ = 100
RECHERCHE_SEC = 0.5
CORRELATION_MIN = 0.3


def instants_raccords(gardes, longueur, frequence: int = 48000) -> list[float]:
    """Instants des raccords, sans 0 ni la fin ; `longueur` : échantillons de la prise. Passages vides ignorés."""
    longueurs = []
    for g in gardes:
        a = max(0, int(round(float(g["debutSec"]) * frequence)))
        b = min(longueur, int(round(float(g["finSec"]) * frequence)))
        if b > a:
            longueurs.append(b - a)
    instants, cumul = [], 0
    for n in longueurs[:-1]:
        cumul += n
        instants.append(cumul / frequence)
    return instants


def _bornes(instants, k: int, longueur: int, frequence: int) -> tuple[int, int, int]:
    """(début de fenêtre, raccord, fin de fenêtre) en échantillons ; un voisin à moins de 0,2 s borne au milieu."""
    t = instants[k]
    debut, fin = t - FENETRE_SEC, t + FENETRE_SEC
    if k > 0 and t - instants[k - 1] < VOISIN_SEC:
        debut = (t + instants[k - 1]) / 2
    if k + 1 < len(instants) and instants[k + 1] - t < VOISIN_SEC:
        fin = (t + instants[k + 1]) / 2
    i = int(round(t * frequence))
    return max(0, int(round(debut * frequence))), i, min(longueur, int(round(fin * frequence)))


def _niveau_voix(x, frequence: int, depuis_la_fin: bool = False) -> float | None:
    """90e centile (dBFS) des pas de 50 ms, comptés depuis le raccord ; None si moins d'un pas."""
    import numpy as np

    n = int(PAS_NIVEAU_SEC * frequence)
    k = len(x) // n
    if k == 0:
        return None
    x = x[len(x) - k * n :] if depuis_la_fin else x[: k * n]
    puissance = np.mean(x.reshape(k, n) ** 2, axis=1)
    return float(np.percentile(10 * np.log10(puissance + 1e-20), 90))


def _clic(x, a: int, i: int, b: int, frequence: int) -> bool:
    import numpy as np

    sauts = np.abs(np.diff(x[a:b]))
    if not len(sauts):
        return False
    zone = int(CLIC_ZONE_SEC * frequence)
    seuil = CLIC_FOIS * max(float(np.percentile(sauts, CLIC_CENTILE)), SAUT_ORDINAIRE_MIN)
    # Un peu plus large que la zone : un bruit qui dure ne doit pas passer pour bref parce qu'il en sort.
    d = max(0, i - a - zone - CLIC_ECHANTILLONS_MAX - 1)
    grands = d + np.flatnonzero(sauts[d : i - a + zone + CLIC_ECHANTILLONS_MAX + 1] > seuil)
    if not len(grands) or not np.any(np.abs(grands + a - i) <= zone):
        return False
    return int(grands[-1] - grands[0]) + 1 <= CLIC_ECHANTILLONS_MAX


def _ecart_db(x, a: int, i: int, b: int, frequence: int) -> float | None:
    """Niveau de voix d'après moins niveau d'avant (dB) ; None sans voix des deux côtés."""
    avant = _niveau_voix(x[a:i], frequence, depuis_la_fin=True)
    apres = _niveau_voix(x[i:b], frequence)
    if avant is None or apres is None or min(avant, apres) < VOIX_MIN_DB:
        return None
    return apres - avant


def plages_muettes(signal, instant: float, frequence: int) -> list[tuple[int, int]]:
    """Plages d'au moins 20 ms sous −90 dBFS qui touchent le raccord (bornes en échantillons)."""
    import numpy as np

    i = int(round(instant * frequence))
    marge = int(TROU_RECHERCHE_SEC * frequence)
    a, b = max(0, i - marge), min(len(signal), i + marge)
    muet = np.concatenate([[0], (np.abs(np.asarray(signal[a:b])) < TROU_AMPLITUDE).astype(np.int8), [0]])
    bords = np.flatnonzero(np.diff(muet))
    pres = int(FONDU_LARGE_SEC * frequence)
    return [(a + int(d), a + int(f)) for d, f in zip(bords[::2], bords[1::2]) if f - d >= TROU_MIN_SEC * frequence and a + d <= i + pres and a + f >= i - pres]


def _colle(x, a: int, i: int, b: int, frequence: int) -> bool:
    import numpy as np

    reference = _niveau_voix(x[a:b], frequence)
    if reference is None:
        return False
    seuil = max(reference - 20, VOIX_MIN_DB)
    n = int(0.005 * frequence)
    ka, kb = (i - a) // n, (b - i) // n
    if not ka or not kb:
        return False
    cadres = x[i - ka * n : i + kb * n].reshape(-1, n)
    voix = 10 * np.log10(np.mean(cadres**2, axis=1) + 1e-20) > seuil
    avant, apres = np.flatnonzero(voix[:ka]), np.flatnonzero(voix[ka:])
    if not len(avant) or not len(apres):
        return False
    blanc = (ka - 1 - avant[-1] + apres[0]) * n
    return blanc < COLLE_MAX_SEC * frequence


def controler_raccords(signal, instants, frequence) -> list[dict]:
    """[{ "instantSec": 12.34, "defauts": ["clic" | "saut" | "trou" | "colle"] }] ; les raccords sains sont absents."""
    import numpy as np

    x = np.asarray(signal, dtype=np.float64)
    sortie = []
    for k, t in enumerate(instants):
        a, i, b = _bornes(instants, k, len(x), frequence)
        defauts = []
        if _clic(x, a, i, b, frequence):
            defauts.append("clic")
        ecart = _ecart_db(x, a, i, b, frequence)
        if ecart is not None and abs(ecart) > ECART_DB_MAX:
            defauts.append("saut")
        if plages_muettes(x, t, frequence):
            defauts.append("trou")
        if _colle(x, a, i, b, frequence):
            defauts.append("colle")
        if defauts:
            sortie.append({"instantSec": round(float(t), 3), "defauts": defauts})
    return sortie


def adoucir_sauts(signal, instants, frequence):
    """Moitié de l'écart de chaque côté (3 dB au plus), rendue à zéro en 1 s, sans dépasser le raccord voisin."""
    import numpy as np

    sortie = np.array(signal, dtype=np.float32)
    x = np.asarray(signal, dtype=np.float64)
    for k, t in enumerate(instants):
        a, i, b = _bornes(instants, k, len(x), frequence)
        ecart = _ecart_db(x, a, i, b, frequence)
        if ecart is None or abs(ecart) <= ECART_DB_MAX:
            continue
        gain = max(-CORRECTION_MAX_DB, min(CORRECTION_MAX_DB, ecart / 2))
        plein = int(RETOUR_SEC * frequence)
        gauche = min(plein, i - (int(round(instants[k - 1] * frequence)) if k > 0 else 0))
        droite = min(plein, (int(round(instants[k + 1] * frequence)) if k + 1 < len(instants) else len(x)) - i)
        if gauche > 0:
            sortie[i - gauche : i] *= (10 ** (gain * np.linspace(0, 1, gauche) / 20)).astype(np.float32)
        if droite > 0:
            sortie[i : i + droite] *= (10 ** (-gain * np.linspace(1, 0, droite) / 20)).astype(np.float32)
    return sortie


def _enveloppe(son, frequence: int):
    """Énergie (dB) par fenêtre de 10 ms, plancher à −50 dB du maximum, centrée sur une moyenne glissante de 0,5 s."""
    import numpy as np

    pas = frequence // ENVELOPPE_HZ
    n = len(son) // pas
    e = 10 * np.log10((np.asarray(son[: n * pas], dtype=np.float64).reshape(n, pas) ** 2).mean(1) + 1e-12)
    e = np.maximum(e, e.max() - 50)
    k = ENVELOPPE_HZ // 2
    return e - np.convolve(e, np.ones(k) / k, mode="same")


def decalage_sec(monte, attendu, frequence) -> float | None:
    """Retard (s) de `monte` sur `attendu` (> 0 : la voix arrive après) ; None dans le doute."""
    import numpy as np

    n = min(len(monte), len(attendu))
    if n < 2 * frequence:
        return None
    x, a = _enveloppe(monte[:n], frequence), _enveloppe(attendu[:n], frequence)
    rayon = int(RECHERCHE_SEC * ENVELOPPE_HZ)
    m = len(x)
    scores = {}
    for k in range(-rayon, rayon + 1):
        u = x[max(0, k) : m + min(0, k)]
        v = a[max(0, -k) : m - max(0, k)]
        u, v = u - u.mean(), v - v.mean()
        scores[k] = float(np.dot(u, v) / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-12))
    k = max(scores, key=scores.get)
    if scores[k] < CORRELATION_MIN or abs(k) >= rayon:
        return None
    # Parabole sur les trois scores autour du maximum.
    g, c, d = scores[k - 1], scores[k], scores[k + 1]
    den = g - 2 * c + d
    return (k + (0.5 * (g - d) / den if den < 0 else 0.0)) / ENVELOPPE_HZ


def recaler(signal, decalage, frequence, complement=None):
    """Avance le son de `decalage` secondes (négatif : le recule), même longueur à l'échantillon près. Le vide laissé
    est rempli par `complement` (ton de pièce, répété au besoin), sinon par du silence. Ajouté à la fin, donc après le
    fondu final, le complément est lui-même fondu."""
    import numpy as np

    x = np.asarray(signal, dtype=np.float32)
    n = max(-len(x), min(len(x), int(round(decalage * frequence))))
    if n == 0:
        return x.copy()
    vide = np.zeros(abs(n), dtype=np.float32) if complement is None or not len(complement) else np.resize(np.asarray(complement, dtype=np.float32), abs(n))
    if n > 0:
        f = min(int(FONDU_LARGE_SEC * frequence), len(vide) // 2)
        if f > 0:
            vide = vide.copy()
            rampe = np.linspace(0, 1, f, dtype=np.float32)
            vide[:f] *= rampe
            vide[-f:] *= rampe[::-1]
    return np.concatenate([x[n:], vide] if n > 0 else [vide, x[:n]])
