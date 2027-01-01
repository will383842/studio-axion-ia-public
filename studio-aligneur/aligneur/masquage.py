"""
Masquage des visages d'une image de contrôle (X-01b) : un aplat OPAQUE (ni flou, ni pixels agrandis) en ellipse élargie
de 20 % sur chaque visage, avant tout dépôt. Dans le doute (aucun visage trouvé, erreur, visage encore vu après
masquage), la réponse est `False` : l'appelant ne dépose ni ne rend l'image.

Un petit visage à côté d'un grand échappe au détecteur sur l'image entière : la recherche se fait aussi par morceaux
chevauchants agrandis ×2, ×3 et ×4, avant ET après le masquage.

La détection se fait sur l'image ELLE-MÊME (la vidéo finie est recadrée : la piste de la prise n'y correspond plus).
numpy, OpenCV et MediaPipe ne sont importés que dans les fonctions qui s'en servent.
"""
from __future__ import annotations

from .visages import MODELE_VISAGE, chemin_modele

ELARGISSEMENT = 1.2
# En plus, vers le haut seulement : le détecteur s'arrête au front, dont le haut dépasserait de l'aplat.
HAUSSE_FRONT = 1.35
ECHELLES = (2, 3, 4)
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
    """Copie de l'image (H, L, 3) avec un aplat par visage, coupé aux bords : l'ellipse, dont la moitié haute est
    prolongée sur le front. PUR (numpy seul)."""
    import numpy as np

    sortie = image.copy()
    y, x = np.ogrid[0 : image.shape[0], 0 : image.shape[1]]
    for points in visages:
        cx, cy, rx, ry = ellipse_visage(points)
        rayon_y = np.where(y < cy, ry * HAUSSE_FRONT, ry)
        sortie[((x - cx) / rx) ** 2 + ((y - cy) / rayon_y) ** 2 <= 1.0] = COULEUR
    return sortie


def _lire(chemin: str):
    import cv2

    return cv2.imread(chemin, cv2.IMREAD_COLOR)


def _ecrire(chemin: str, image) -> bool:
    import cv2

    return bool(cv2.imwrite(chemin, image, [cv2.IMWRITE_JPEG_QUALITY, 90]))


def morceaux(largeur: int, hauteur: int) -> list[tuple[int, int, int, int, int]]:
    """(x0, y0, x1, y1, facteur) : l'image entière, puis pour chaque échelle k des morceaux d'1/k de côté, qui se
    chevauchent de moitié (un visage tenant dans un demi-morceau est entier dans l'un d'eux). PUR."""
    sortie = [(0, 0, largeur, hauteur, 1)]
    for k in ECHELLES:
        l, h = -(-largeur // k), -(-hauteur // k)
        pas = 2 * k - 2
        for j in range(pas + 1):
            for i in range(pas + 1):
                x0, y0 = round(i * (largeur - l) / pas), round(j * (hauteur - h) / pas)
                sortie.append((x0, y0, x0 + l, y0 + h, k))
    return sortie


def _agrandir(image, facteur: int):
    import cv2

    return cv2.resize(image, None, fx=facteur, fy=facteur, interpolation=cv2.INTER_CUBIC)


def _detecter(images: list) -> list:
    """Pour chaque image BGR, les points (pixels de cette image) de TOUS ses visages. Mode image fixe."""
    import mediapipe as mp
    import numpy as np
    from mediapipe.tasks import python as mpt
    from mediapipe.tasks.python import vision

    options = vision.FaceLandmarkerOptions(
        base_options=mpt.BaseOptions(model_asset_path=chemin_modele(MODELE_VISAGE)), running_mode=vision.RunningMode.IMAGE, num_faces=VISAGES_MAX
    )
    detecteur = vision.FaceLandmarker.create_from_options(options)
    try:
        sortie = []
        for image in images:
            hauteur, largeur = image.shape[:2]
            r = detecteur.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(image[:, :, ::-1])))
            sortie.append([[(p.x * largeur, p.y * hauteur) for p in visage] for visage in r.face_landmarks])
        return sortie
    finally:
        detecteur.close()


def _chercher(image) -> list:
    """Les visages de l'image entière ET de ses morceaux agrandis, tous en pixels de l'image. Un même visage peut
    revenir plusieurs fois : les aplats se recouvrent."""
    parts = morceaux(image.shape[1], image.shape[0])
    vues = [image[y0:y1, x0:x1] if k == 1 else _agrandir(image[y0:y1, x0:x1], k) for x0, y0, x1, y1, k in parts]
    return [
        [(x0 + x / k, y0 + y / k) for x, y in visage]
        for (x0, y0, _, _, k), visages in zip(parts, _detecter(vues))
        for visage in visages
    ]


def masquer_visages(chemin: str) -> bool:
    """Masque tous les visages du fichier et le réécrit. `False` : l'image ne doit pas sortir."""
    try:
        image = _lire(chemin)
        visages = _chercher(image)
        if not visages or not _ecrire(chemin, poser_aplats(image, visages)):
            return False
        # Ce qui partirait est relu : un visage encore vu = image écartée.
        return not _chercher(_lire(chemin))
    except Exception as e:  # noqa: BLE001 — refus par défaut ; le journal ne dit que le type, jamais le fichier.
        print(f"Masquage impossible ({type(e).__name__}).", flush=True)
        return False
