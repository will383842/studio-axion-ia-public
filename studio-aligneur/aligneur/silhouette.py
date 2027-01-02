"""
Découpe de la personne, image par image (X-24a) : calculs purs, sur `numpy` et `cv2` seulement.

INTERDIT : le masque ne sert JAMAIS à changer, flouter ou remplacer le décor.
Un masque est une forme de la personne : privé, jamais dans le dépôt ni chez un tiers.

Aucune route ici : `segmenter` n'a pas encore d'exécutant (l'essai sur de vraies prises passe avant).
Imports lourds dans les fonctions (X-39).
"""
from __future__ import annotations

from typing import Any, Callable, Iterable

# Modèle relevé : silhouette MediaPipe multiclasse, float32, Apache 2.0. La somme fait foi, pas l'adresse.
MODELE_NOM = "selfie_multiclass_256x256.tflite"
MODELE_OCTETS = 16_371_837
MODELE_SHA256 = "c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0"

# Seuils de la note « bon », écrits ici et nulle part ailleurs (parts en %).
SEUIL_BORD_INCERTAIN_PCT = 2.0
SEUIL_FUITE_PCT = 1.0
SEUIL_INSTABILITE_PCT = 8.0
SEUIL_SANS_PERSONNE_PCT = 2.0

BANDE_INCERTAINE = (0.3, 0.7)
SAUT_CONTOUR_PX = 6
PART_CONTOUR_SAUTE = 0.01  # part du contour au-delà du saut pour que l'image compte comme instable
PART_PERSONNE_MIN = 0.03
PART_PIECE_PERSONNE = 0.05

LARGEUR_MODELE = 720
LARGEUR_FLOT = 360
MOUVEMENT_MAX = 0.08  # déplacement (95e centile) en part de la largeur : au-delà, pas de recalage
ECART_IMAGE_MAX = 20.0  # niveaux de gris : au-delà, le pixel recalé n'est pas fiable
MELANGE_MAX = 0.4


def personne_depuis_classes(classes: list) -> Any:
    """Modèle multiclasse : la première classe est le fond, la personne est tout le reste (1 − fond)."""
    import numpy as np
    fond = np.asarray(classes[0], dtype="float32")
    return np.clip(1.0 - fond.reshape(fond.shape[:2]), 0.0, 1.0)


def masque_brut(image: Any, classes: Callable[[Any], list]) -> Any:
    """Masque calculé sur l'image réduite à 720 px de large, puis agrandi à la taille de l'image."""
    import cv2
    h, l = image.shape[:2]
    reduite = image
    if l > LARGEUR_MODELE:
        reduite = cv2.resize(image, (LARGEUR_MODELE, round(h * LARGEUR_MODELE / l)), interpolation=cv2.INTER_AREA)
    masque = personne_depuis_classes(classes(reduite))
    if masque.shape != (h, l):
        masque = cv2.resize(masque, (l, h), interpolation=cv2.INTER_LINEAR)
    return masque


def suivre_mouvement(image_avant: Any, image: Any, masque_avant: Any) -> tuple | None:
    """
    L'ancien masque déplacé là où l'image est maintenant (flot optique sur image réduite).
    Rend `(masque_déplacé, pixels_fiables)`, ou None si le flot est illisible ou le mouvement trop grand.
    """
    import cv2
    import numpy as np
    h, l = masque_avant.shape[:2]
    lr = min(l, LARGEUR_FLOT)
    taille = (lr, max(1, round(h * lr / l)))

    def gris(im):
        g = im if im.ndim == 2 else cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
        return cv2.resize(g, taille, interpolation=cv2.INTER_AREA)

    avant, apres = gris(image_avant), gris(image)
    if min(taille) < 16:
        return None
    # Du moment vers l'ancien : chaque point du moment sait où il se trouvait.
    flot = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM).calc(apres, avant, None)
    if not np.isfinite(flot).all() or np.percentile(np.linalg.norm(flot, axis=2), 95) > MOUVEMENT_MAX * lr:
        return None
    gx, gy = np.meshgrid(np.arange(taille[0], dtype="float32"), np.arange(taille[1], dtype="float32"))
    recalee = cv2.remap(avant, gx + flot[..., 0], gy + flot[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    ecart = cv2.blur(cv2.absdiff(recalee, apres).astype("float32"), (5, 5))
    fiable = cv2.resize((ecart <= ECART_IMAGE_MAX).astype("uint8"), (l, h), interpolation=cv2.INTER_NEAREST) > 0

    flot = cv2.resize(flot, (l, h), interpolation=cv2.INTER_LINEAR)
    gx, gy = np.meshgrid(np.arange(l, dtype="float32"), np.arange(h, dtype="float32"))
    deplace = cv2.remap(np.asarray(masque_avant, dtype="float32"), gx + flot[..., 0] * (l / taille[0]),
                        gy + flot[..., 1] * (h / taille[1]), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return deplace, fiable


def lisser(masque: Any, recalage: tuple | None, part: float = MELANGE_MAX) -> Any:
    """Mélange avec l'ancien masque DÉPLACÉ, 40 % au plus. Sans recalage sûr : le masque du moment."""
    import numpy as np
    m = np.asarray(masque, dtype="float32")
    if recalage is None:
        return m
    deplace, fiable = recalage
    p = min(max(part, 0.0), MELANGE_MAX)
    return np.where(fiable, (1.0 - p) * m + p * deplace, m).astype("float32")


def affiner_bord(image: Any, masque: Any) -> Any:
    """Recale le contour sur l'image en pleine taille (filtre guidé), dans une bande seulement : ni visage ni intérieur."""
    import cv2
    import numpy as np
    m = np.asarray(masque, dtype="float32")
    rayon = max(4, round(m.shape[1] / 90))
    noyau = np.ones((2 * rayon + 1, 2 * rayon + 1), "uint8")
    binaire = (m >= 0.5).astype("uint8")
    bande = (cv2.dilate(binaire, noyau) - cv2.erode(binaire, noyau)) > 0
    if not bande.any():
        return m
    filtre = cv2.ximgproc.guidedFilter(image, m, rayon, 50.0)
    return np.where(bande, np.clip(filtre, 0.0, 1.0), m).astype("float32")


def _contour(masque: Any) -> Any:
    import cv2
    import numpy as np
    return cv2.morphologyEx((masque >= 0.5).astype("uint8"), cv2.MORPH_GRADIENT, np.ones((3, 3), "uint8")) > 0


def _saute(masque: Any, attendu: Any) -> bool:
    """Le contour s'écarte-t-il de plus de 6 px de celui attendu, dans un sens ou dans l'autre ?"""
    import cv2
    a, b = _contour(masque), _contour(attendu)
    if not a.any() or not b.any():
        return bool(a.any() or b.any())

    def part_loin(points, cible):
        distance = cv2.distanceTransform((~cible).astype("uint8"), cv2.DIST_L2, 3)
        return float((distance[points] > SAUT_CONTOUR_PX).mean())

    return max(part_loin(a, b), part_loin(b, a)) > PART_CONTOUR_SAUTE


class Notation:
    """Note la qualité des masques BRUTS (avant lissage et affinage), image par image, sans garder le passage."""

    def __init__(self) -> None:
        self.images = 0
        self._bord = self._fuite = 0.0
        self._paires = self._instables = self._vides = 0
        self._plusieurs = False
        self._precedent: tuple | None = None

    def ajouter(self, image: Any, masque: Any) -> None:
        import cv2
        import numpy as np
        m = np.asarray(masque, dtype="float32")
        self.images += 1
        self._bord += float(((m > BANDE_INCERTAINE[0]) & (m < BANDE_INCERTAINE[1])).mean())
        binaire = (m >= 0.5).astype("uint8")
        if binaire.mean() < PART_PERSONNE_MIN:
            self._vides += 1
        nb, etiquettes, stats, _ = cv2.connectedComponentsWithStats(binaire)
        if nb > 2:
            aires = stats[1:, cv2.CC_STAT_AREA]
            self._plusieurs |= int((aires > PART_PIECE_PERSONNE * m.size).sum()) >= 2
            # Fuite (même calcul que le banc) : allumé dans la moitié haute, hors de la plus grande pièce.
            reste = (binaire > 0) & (etiquettes != 1 + int(np.argmax(aires)))
            self._fuite += float(reste[: m.shape[0] // 2].sum()) / max(1, int(binaire.sum()))
        if self._precedent is not None:
            image_avant, masque_avant = self._precedent
            recalage = suivre_mouvement(image_avant, image, masque_avant)
            # Mouvement illisible : on compare à l'ancien masque en place, la note ne peut qu'en pâtir.
            self._paires += 1
            self._instables += _saute(m, masque_avant if recalage is None else recalage[0])
        self._precedent = (image, m)

    def resultat(self) -> dict:
        n = max(1, self.images)
        mesures = {
            "bordIncertainPct": round(100 * self._bord / n, 3),
            "fuitePct": round(100 * self._fuite / n, 3),
            "instabiliteContourPct": round(100 * self._instables / max(1, self._paires), 3),
            "imagesSansPersonnePct": round(100 * self._vides / n, 3),
            "plusieursPersonnes": self._plusieurs,
        }
        raisons = [nom for nom, faux in (
            ("aucune-image", self.images == 0),
            ("bord-incertain", mesures["bordIncertainPct"] > SEUIL_BORD_INCERTAIN_PCT),
            ("fuite", mesures["fuitePct"] > SEUIL_FUITE_PCT),
            ("contour-instable", mesures["instabiliteContourPct"] > SEUIL_INSTABILITE_PCT),
            ("sans-personne", mesures["imagesSansPersonnePct"] > SEUIL_SANS_PERSONNE_PCT),
            ("plusieurs-personnes", self._plusieurs),
        ) if faux]
        return {"mesures": mesures, "bon": not raisons, "raisons": raisons}


def noter(paires: Iterable[tuple]) -> dict:
    """`paires` : (image BGR, masque brut 0..1), dans l'ordre du passage."""
    notation = Notation()
    for image, masque in paires:
        notation.ajouter(image, masque)
    return notation.resultat()
