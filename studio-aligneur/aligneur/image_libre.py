"""
Contrôle d'une image libre (X-25a, étape 5), route `/image`, étape `controle-image`.

L'image est décodée, cherchée pour des visages puis réencodée en JPEG SANS aucune métadonnée, 2 160 px au plus.
Rend `{ ok, raison?, visages, largeur, hauteur, sha256 }`. Refusée (abîmée, animée, plus de 50 millions de points, trop
petite, un visage) : rien n'est déposé. La recherche de visage est celle du masquage (image entière et morceaux
agrandis) ; elle peut manquer un visage de dos ou caché. OpenCV et numpy ne sont importés que dans les fonctions.
"""
from __future__ import annotations

import hashlib
import os
import struct
from typing import Callable

from .masquage import _chercher
from .media import ErreurTravail, deposer_fichier, depot, nettoyer_dossier, parametre

LARGEUR_MIN = 1280
COTE_MAX = 2160
POINTS_MAX = 50_000_000
# Le studio refuse déjà au-delà de 15 Mo ; la lecture ici ne va pas plus loin.
OCTETS_MAX = 16 * 1024 * 1024


def dimensions(octets: bytes) -> tuple[int, int] | None:
    """(largeur, hauteur) lues dans l'en-tête d'un PNG, JPEG ou WebP, sans rien décoder ; `None` : autre chose. PUR."""
    try:
        if octets.startswith(b"\x89PNG\r\n\x1a\n") and octets[12:16] == b"IHDR":
            return struct.unpack(">II", octets[16:24])
        if octets[:4] == b"RIFF" and octets[8:12] == b"WEBP":
            bloc = octets[12:16]
            if bloc == b"VP8X":
                return int.from_bytes(octets[24:27], "little") + 1, int.from_bytes(octets[27:30], "little") + 1
            if bloc == b"VP8L":
                v = int.from_bytes(octets[21:25], "little")
                return (v & 0x3FFF) + 1, ((v >> 14) & 0x3FFF) + 1
            if bloc == b"VP8 ":
                l, h = struct.unpack("<HH", octets[26:30])
                return l & 0x3FFF, h & 0x3FFF
            return None
        if octets.startswith(b"\xff\xd8"):
            i = 2
            while i + 9 < len(octets) and octets[i] == 0xFF:
                marque = octets[i + 1]
                if marque == 0xFF:
                    i += 1
                    continue
                if 0xC0 <= marque <= 0xCF and marque not in (0xC4, 0xC8, 0xCC):
                    hauteur, largeur = struct.unpack(">HH", octets[i + 5 : i + 9])
                    return largeur, hauteur
                i += 2 + int.from_bytes(octets[i + 2 : i + 4], "big")
    except (struct.error, IndexError):
        return None
    return None


def animee(octets: bytes) -> bool:
    """PNG à bloc `acTL`, ou WebP marqué animé. PUR."""
    if octets[:4] == b"RIFF" and octets[12:16] == b"VP8X":
        return bool(octets[20] & 0x02)
    if not octets.startswith(b"\x89PNG"):
        return False
    i = 8
    while i + 8 <= len(octets):
        nom = octets[i + 4 : i + 8]
        if nom == b"acTL":
            return True
        if nom == b"IDAT":
            return False
        i += 12 + int.from_bytes(octets[i : i + 4], "big")
    return False


def _jpeg_coupe(octets: bytes) -> bool:
    """Un JPEG sans marque de fin après ses données : OpenCV le décoderait à moitié sans le dire."""
    return octets.startswith(b"\xff\xd8") and octets.rfind(b"\xff\xd9") < octets.rfind(b"\xff\xda")


def _refus(raison: str, largeur: int = 0, hauteur: int = 0, visages: int = 0) -> dict:
    return {"ok": False, "raison": raison, "visages": visages, "largeur": largeur, "hauteur": hauteur}


def _controler(demande: dict, dossier: str, progression: Callable[[int], None]) -> dict:
    from .image import telecharger

    chemin = telecharger(demande["source"], os.path.join(dossier, "brut"), maximum=OCTETS_MAX)
    with open(chemin, "rb") as f:
        octets = f.read(OCTETS_MAX + 1)
    taille = dimensions(octets)
    if len(octets) > OCTETS_MAX or not taille or animee(octets) or _jpeg_coupe(octets) or not 0 < taille[0] * taille[1] <= POINTS_MAX:
        return _refus("pas-une-image")
    progression(20)
    import cv2
    import numpy as np

    image = cv2.imdecode(np.frombuffer(octets, dtype=np.uint8), cv2.IMREAD_COLOR)  # redressée selon son orientation
    if image is None:
        return _refus("pas-une-image")
    hauteur, largeur = image.shape[:2]
    if largeur < int(parametre(demande, "largeurMin", LARGEUR_MIN)):
        return _refus("trop-petite", largeur, hauteur)
    if max(largeur, hauteur) > COTE_MAX:
        facteur = COTE_MAX / max(largeur, hauteur)
        largeur, hauteur = round(largeur * facteur), round(hauteur * facteur)
        image = cv2.resize(image, (largeur, hauteur), interpolation=cv2.INTER_AREA)
    try:
        visages = _chercher(image)
    except Exception as e:  # noqa: BLE001 — sans détecteur, rien n'est jugé : l'image reste à contrôler.
        print(f"Recherche de visage impossible ({type(e).__name__}).", flush=True)
        raise ErreurTravail("indisponible", "Le contrôle de l'image est impossible pour le moment.", True) from None
    if visages:
        return _refus("visage", largeur, hauteur, len(visages))
    progression(80)
    ecrit, tampon = cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, 92])
    if not ecrit:
        raise ErreurTravail("inconnu", "La copie de l'image a échoué.", True)
    copie = tampon.tobytes()
    sortie = os.path.join(dossier, "copie.jpg")
    with open(sortie, "wb") as f:
        f.write(copie)
    deposer_fichier(depot(demande, "image"), sortie, "image/jpeg")
    return {"ok": True, "visages": 0, "largeur": largeur, "hauteur": hauteur, "sha256": hashlib.sha256(copie).hexdigest()}


def executer_controle_image(demande: dict, dossier: str, progression: Callable[[int], None]) -> dict:
    try:
        return _controler(demande, dossier, progression)
    finally:
        nettoyer_dossier(dossier)
