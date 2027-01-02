"""
Contrôle d'une image libre (X-25a, étape 5) : décodée, sans visage, réencodée sans aucune donnée cachée. Images dessinées
ici et détecteur de visages FACTICE : le vrai modèle n'est pas lancé. Sans OpenCV les essais qui décodent sont SAUTÉS.
"""
import hashlib
import importlib.util
import io
import os
import shutil
import struct
import tempfile
import unittest
import zlib
from unittest import mock

from aligneur import image_libre
from aligneur.image import executer_image, telecharger
from aligneur.media import ErreurTravail

AVEC_CV2 = importlib.util.find_spec("cv2") is not None and importlib.util.find_spec("numpy") is not None


def _bloc(nom: bytes, corps: bytes) -> bytes:
    return struct.pack(">I", len(corps)) + nom + corps + struct.pack(">I", zlib.crc32(nom + corps))


def _entete_png(largeur: int, hauteur: int, *blocs: bytes) -> bytes:
    ihdr = struct.pack(">IIBBBBB", largeur, hauteur, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + _bloc(b"IHDR", ihdr) + b"".join(blocs) + _bloc(b"IDAT", b"") + _bloc(b"IEND", b"")


def _jpeg(largeur=1600, hauteur=900) -> bytes:
    import cv2
    import numpy as np

    img = np.random.default_rng(1).integers(0, 255, (hauteur, largeur, 3), dtype=np.uint8)
    return cv2.imencode(".jpg", img)[1].tobytes()


class Plafond(unittest.TestCase):
    def test_la_lecture_s_arrete_un_octet_apres_le_plafond(self):
        with tempfile.TemporaryDirectory() as dossier, mock.patch("urllib.request.urlopen", return_value=io.BytesIO(b"x" * 5_000_000)):
            chemin = telecharger("https://exemple.invalid/i", os.path.join(dossier, "brut"), maximum=1000)
            self.assertEqual(os.path.getsize(chemin), 1001)

    def test_le_controle_d_image_borne_son_telechargement(self):
        with tempfile.TemporaryDirectory() as dossier, mock.patch("urllib.request.urlopen", return_value=io.BytesIO(b"x" * (image_libre.OCTETS_MAX + 5000))):
            r = image_libre._controler({"source": "https://exemple.invalid/i"}, dossier, lambda p: None)
            self.assertEqual(r["raison"], "pas-une-image")
            self.assertEqual(os.path.getsize(os.path.join(dossier, "brut")), image_libre.OCTETS_MAX + 1)


class Dimensions(unittest.TestCase):
    def test_lues_dans_l_entete_sans_decoder(self):
        self.assertEqual(image_libre.dimensions(_entete_png(9000, 6000)), (9000, 6000))
        jpeg = b"\xff\xd8\xff\xe0\x00\x04ab\xff\xc0\x00\x0b\x08\x03\x84\x06\x40\x01\x01\x11\x00\xff\xd9"
        self.assertEqual(image_libre.dimensions(jpeg), (1600, 900))
        webp = b"RIFF\x00\x00\x00\x00WEBPVP8X\x0a\x00\x00\x00\x00\x00\x00\x00\x3f\x06\x00\x83\x03\x00"
        self.assertEqual(image_libre.dimensions(webp), (1600, 900))
        self.assertIsNone(image_libre.dimensions(b"<html>"))

    def test_animee(self):
        self.assertTrue(image_libre.animee(_entete_png(10, 10, _bloc(b"acTL", b"\0" * 8))))
        self.assertTrue(image_libre.animee(b"RIFF\x00\x00\x00\x00WEBPVP8X\x0a\x00\x00\x00\x02\x00\x00\x00\x3f\x06\x00\x83\x03\x00"))
        self.assertFalse(image_libre.animee(_entete_png(10, 10)))


class Controle(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="image-libre-")
        self.addCleanup(shutil.rmtree, self.dossier, ignore_errors=True)
        self.source = os.path.join(tempfile.mkdtemp(prefix="source-"), "brut")
        self.addCleanup(shutil.rmtree, os.path.dirname(self.source), ignore_errors=True)
        self.depots = []

    def _lancer(self, octets: bytes, visages=()):
        with open(self.source, "wb") as f:
            f.write(octets)
        demande = {"source": self.source, "depots": {"image": "https://depot"}, "parametres": {"etape": "controle-image", "largeurMin": 1280}}

        def deposer(adresse, chemin, type_contenu):
            with open(chemin, "rb") as f:
                self.depots.append((adresse, f.read(), type_contenu))

        with mock.patch.object(image_libre, "deposer_fichier", deposer), mock.patch.object(image_libre, "_chercher", lambda img: list(visages)):
            r = executer_image(demande, self.dossier, lambda p: None)
        self.assertEqual(os.listdir(self.dossier), [])
        return r

    def _refus(self, r, raison):
        self.assertEqual((r["ok"], r["raison"]), (False, raison))
        self.assertEqual(self.depots, [])

    def test_page_html_nommee_jpg(self):
        self._refus(self._lancer(b"<html><body>non</body></html>"), "pas-une-image")

    def test_animee_ou_plus_de_50_millions_de_points(self):
        self._refus(self._lancer(_entete_png(1600, 900, _bloc(b"acTL", b"\0" * 8))), "pas-une-image")
        self._refus(self._lancer(_entete_png(9000, 6000)), "pas-une-image")

    @unittest.skipUnless(AVEC_CV2, "OpenCV absent")
    def test_image_abimee(self):
        octets = _jpeg()
        self._refus(self._lancer(octets[: len(octets) // 2]), "pas-une-image")

    @unittest.skipUnless(AVEC_CV2, "OpenCV absent")
    def test_trop_petite(self):
        r = self._lancer(_jpeg(1000, 700))
        self._refus(r, "trop-petite")
        self.assertEqual((r["largeur"], r["hauteur"]), (1000, 700))

    @unittest.skipUnless(AVEC_CV2, "OpenCV absent")
    def test_un_visage_ecarte_l_image_et_rien_n_est_depose(self):
        r = self._lancer(_jpeg(), visages=[[(10, 10), (20, 20)]])
        self._refus(r, "visage")
        self.assertEqual(r["visages"], 1)

    @unittest.skipUnless(AVEC_CV2, "OpenCV absent")
    def test_copie_sans_metadonnees_reduite_avec_son_empreinte(self):
        exif = b"Exif\0\0II*\0\x08\0\0\0\0\0\0\0\0\0LIEU-SECRET"
        brut = _jpeg(2400, 1350)
        brut = brut[:2] + b"\xff\xe1" + struct.pack(">H", len(exif) + 2) + exif + brut[2:]
        r = self._lancer(brut)
        (adresse, copie, type_contenu), = self.depots
        self.assertEqual((adresse, type_contenu), ("https://depot", "image/jpeg"))
        self.assertNotIn(b"LIEU-SECRET", copie)
        self.assertNotIn(b"Exif", copie)
        self.assertEqual(r, {"ok": True, "visages": 0, "largeur": 2160, "hauteur": 1215, "sha256": hashlib.sha256(copie).hexdigest()})
        self.assertEqual(image_libre.dimensions(copie), (2160, 1215))

    @unittest.skipUnless(AVEC_CV2, "OpenCV absent")
    def test_detecteur_en_panne_l_image_reste_a_controler(self):
        with open(self.source, "wb") as f:
            f.write(_jpeg())
        demande = {"source": self.source, "depots": {"image": "https://depot"}, "parametres": {"etape": "controle-image"}}

        def panne(img):
            raise RuntimeError("modèle absent")

        with mock.patch.object(image_libre, "_chercher", panne), self.assertRaises(ErreurTravail) as c:
            executer_image(demande, self.dossier, lambda p: None)
        self.assertTrue(c.exception.reessayable)
        self.assertEqual(os.listdir(self.dossier), [])


if __name__ == "__main__":
    unittest.main()
