"""X-01b : masquage des visages avant que l'image de contrôle ne sorte de l'aligneur. Tout simulé, numpy seul."""
import importlib.util
import os
import tempfile
import unittest
from unittest import mock

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None


def _carre(x0, y0, x1, y1):
    """Points d'un visage : les quatre milieux des côtés de sa boîte (points d'une ellipse inscrite)."""
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    return [(cx, y0), (x1, cy), (cx, y1), (x0, cy)]


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestEllipse(unittest.TestCase):
    def test_elargie_de_20_pour_cent(self):
        from aligneur.masquage import ellipse_visage

        cx, cy, rx, ry = ellipse_visage(_carre(100, 100, 200, 260))
        self.assertEqual((cx, cy), (150, 180))
        self.assertAlmostEqual(rx, 60)
        self.assertAlmostEqual(ry, 96)

    def test_aucun_point_hors_de_l_ellipse(self):
        from aligneur.masquage import ellipse_visage

        coins = [(0, 0), (100, 0), (100, 100), (0, 100)]
        cx, cy, rx, ry = ellipse_visage(coins)
        for x, y in coins:
            self.assertLess(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2, 1.0)

    def test_coupee_aux_bords_et_d_une_seule_couleur(self):
        import numpy as np

        from aligneur.masquage import COULEUR, poser_aplats

        image = np.random.default_rng(1).integers(0, 255, (100, 80, 3), np.uint8)
        avant = image.copy()
        sortie = poser_aplats(image, [_carre(-20, -20, 30, 30)])
        self.assertEqual(sortie.shape, (100, 80, 3))
        couverts = (sortie != avant).any(axis=2)
        self.assertTrue(couverts[0, 0])
        self.assertFalse(couverts[99, 79])
        self.assertEqual({tuple(p) for p in sortie[couverts]}, {COULEUR})
        self.assertEqual(tuple(sortie[5, 5]), COULEUR)

    def test_deux_visages_deux_aplats(self):
        import numpy as np

        from aligneur.masquage import COULEUR, poser_aplats

        sortie = poser_aplats(np.zeros((100, 200, 3), np.uint8), [_carre(10, 10, 50, 60), _carre(130, 20, 170, 70)])
        self.assertEqual(tuple(sortie[35, 30]), COULEUR)
        self.assertEqual(tuple(sortie[45, 150]), COULEUR)
        self.assertEqual(tuple(sortie[35, 90]), (0, 0, 0))


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestMasquerVisages(unittest.TestCase):
    def _lancer(self, detections, ecriture=True):
        """`detections` : ce que rend (ou lève) le détecteur à chaque appel."""
        import numpy as np

        from aligneur import masquage

        ecrites = []
        with mock.patch.object(masquage, "_lire", lambda c: np.zeros((100, 100, 3), np.uint8)), mock.patch.object(
            masquage, "_ecrire", lambda c, i: (ecrites.append(i.copy()), ecriture)[1]
        ), mock.patch.object(masquage, "_detecter", mock.Mock(side_effect=detections)):
            return masquage.masquer_visages("image.jpg"), ecrites

    def test_visage_trouve_masque_et_reecrit(self):
        rendu, ecrites = self._lancer([[_carre(20, 20, 60, 70)], []])
        self.assertTrue(rendu)
        self.assertEqual(len(ecrites), 1)
        self.assertTrue(ecrites[0].any())

    def test_aucun_visage_faux_et_rien_d_ecrit(self):
        self.assertEqual(self._lancer([[]]), (False, []))

    def test_detecteur_en_erreur_faux(self):
        self.assertFalse(self._lancer(RuntimeError("panne"))[0])

    def test_visage_encore_vu_apres_masquage_faux(self):
        self.assertFalse(self._lancer([[_carre(20, 20, 60, 70)], [_carre(1, 1, 9, 9)]])[0])

    def test_ecriture_ratee_faux(self):
        self.assertFalse(self._lancer([[_carre(20, 20, 60, 70)], []], ecriture=False)[0])


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestImagesDeControle(unittest.TestCase):
    INSTANTS = [{"nom": "a", "instantSec": 1}, {"nom": "b", "instantSec": 2}]

    def _lancer(self, parametres, masques):
        from aligneur import image

        with tempfile.TemporaryDirectory() as racine:
            travail, depots = os.path.join(racine, "travail"), os.path.join(racine, "depots")
            os.makedirs(travail)
            ordre = []

            def faux_ffmpeg(commande):
                with open(commande[-1], "wb") as f:
                    f.write(b"brut")

            def faux_masquage(chemin):
                nom = os.path.basename(chemin)[:-4]
                ordre.append(("masque", nom, os.path.exists(os.path.join(depots, nom))))
                return masques[nom]

            demande = {"source": "prise.mov", "depots": {n: os.path.join(depots, n) for n in ("a", "b")}, "parametres": {"instants": self.INSTANTS, **parametres}}
            with mock.patch.object(image, "executer", faux_ffmpeg), mock.patch.object(image, "entree", lambda s: ["-i", s]), mock.patch.object(image, "masquer_visages", faux_masquage):
                r = image.executer_images(demande, travail, lambda p: None)
            deposes = sorted(os.listdir(depots)) if os.path.isdir(depots) else []
            return r["images"], deposes, ordre

    def test_masquee_avant_depot_et_image_sans_visage_ecartee(self):
        images, deposes, ordre = self._lancer({"masquerVisages": True}, {"a": True, "b": False})
        self.assertEqual([(i["nom"], i["masquee"]) for i in images], [("a", True)])
        self.assertEqual(deposes, ["a"])
        self.assertEqual(ordre, [("masque", "a", False), ("masque", "b", False)])

    def test_sans_demande_de_masquage_sortie_d_avant_sans_marque(self):
        images, deposes, ordre = self._lancer({}, {})
        self.assertEqual([sorted(i) for i in images], [["cle", "instantSec", "nom"]] * 2)
        self.assertEqual(deposes, ["a", "b"])
        self.assertEqual(ordre, [])


if __name__ == "__main__":
    unittest.main()
