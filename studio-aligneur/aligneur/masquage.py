"""
Masquage des visages d'une image de contrôle (X-01b) : un aplat OPAQUE (ni flou, ni pixels agrandis) en ellipse élargie
de 20 % sur chaque visage, avant tout dépôt. Dans le doute (aucun visage trouvé, erreur, visage encore vu après
masquage), la réponse est `False` : l'appelant ne dépose ni ne rend l'image.

La détection se fait sur l'image ELLE-MÊME (la vidéo finie est recadrée : la piste de la prise n'y correspond plus).
numpy, OpenCV et MediaPipe ne sont importés que dans les fonctions qui s'en servent.
"""
from __future__ import annotations

from .visages import MODELE_VISAGE, chemin_modele

ELARGISSEMENT = 1.2
VISAGES_MAX = 10
COULEUR = (128, 128, 128)


def ellipse_visage(points) -> tuple[float, float, float, float]:
    """(cx, cy, rx, ry) en pixels : l'ellipse de la boîte des points, agrandie au besoin jusqu'à les contenir TOUS,
    puis élargie de 20 %. PUR (numpy seul)."""
    import numpy as np

    p = np.asarray(points, dtype=np.float64)
    bas, haut = p.min(axis=0), p.max(axis=0)
    centre = (bas + haut) / 2
    demi = np.maximum((haut - bas) / 2, 1.0)
    debord = max(1.0, float(np.sqrt((((p - centre) / demi) ** 2).sum(axis=1)).max()))
    rx, ry = demi * debord * ELARGISSEMENT
    return float(centre[0]), float(centre[1]), float(rx), float(ry)


def poser_aplats(image, visages):
    """Copie de l'image (H, L, 3) avec un aplat par visage, coupé aux bords. PUR (numpy seul)."""
    import numpy as np

    sortie = image.copy()
    y, x = np.ogrid[0 : image.shape[0], 0 : image.shape[1]]
    for points in visages:
        cx, cy, rx, ry = ellipse_visage(points)
        sortie[((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0] = COULEUR
    return sortie


def _lire(chemin: str):
    import cv2

    return cv2.imread(chemin, cv2.IMREAD_COLOR)


def _ecrire(chemin: str, image) -> bool:
    import cv2

    return bool(cv2.imwrite(chemin, image, [cv2.IMWRITE_JPEG_QUALITY, 90]))


def _detecter(image) -> list:
    """Points (pixels) de TOUS les visages d'une image BGR, mode image fixe."""
    import mediapipe as mp
    import numpy as np
    from mediapipe.tasks import python as mpt
    from mediapipe.tasks.python import vision

    hauteur, largeur = image.shape[:2]
    options = vision.FaceLandmarkerOptions(
        base_options=mpt.BaseOptions(model_asset_path=chemin_modele(MODELE_VISAGE)), running_mode=vision.RunningMode.IMAGE, num_faces=VISAGES_MAX
    )
    detecteur = vision.FaceLandmarker.create_from_options(options)
    try:
        r = detecteur.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(image[:, :, ::-1])))
        return [[(p.x * largeur, p.y * hauteur) for p in visage] for visage in r.face_landmarks]
    finally:
        detecteur.close()


def masquer_visages(chemin: str) -> bool:
    """Masque tous les visages du fichier et le réécrit. `False` : l'image ne doit pas sortir."""
    try:
        image = _lire(chemin)
        visages = _detecter(image)
        if not visages or not _ecrire(chemin, poser_aplats(image, visages)):
            return False
        # Ce qui partirait est relu : un visage encore vu = image écartée.
        return not _detecter(_lire(chemin))
    except Exception as e:  # noqa: BLE001 — refus par défaut ; le journal ne dit que le type, jamais le fichier.
        print(f"Masquage impossible ({type(e).__name__}).", flush=True)
        return False
