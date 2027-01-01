"""X-01b : masquage des visages avant que l'image de contrôle ne sorte de l'aligneur. Tout simulé, numpy seul."""
import importlib.util
import os
import sys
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
        ), mock.patch.object(masquage, "_personnes", lambda i: []), mock.patch.object(masquage, "_chercher", mock.Mock(side_effect=detections)):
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
class TestFront(unittest.TestCase):
    def test_aplat_prolonge_vers_le_haut_seulement(self):
        import numpy as np

        from aligneur.masquage import COULEUR, poser_aplats

        # Boîte 60-140 × 80-180 : centre (100, 130), demi-hauteur élargie 60, donc 81 sur le front.
        sortie = poser_aplats(np.zeros((260, 200, 3), np.uint8), [_carre(60, 80, 140, 180)])
        self.assertEqual(tuple(sortie[51, 100]), COULEUR)
        self.assertEqual(tuple(sortie[189, 100]), COULEUR)
        self.assertEqual(tuple(sortie[193, 100]), (0, 0, 0))
        self.assertEqual(tuple(sortie[46, 100]), (0, 0, 0))


GRAND, PETIT = 255, 200


def _faux_detecteur(images):
    """Comme le vrai : un visage (carré d'une teinte) n'est vu que s'il occupe au moins 20 % de la largeur regardée."""
    import numpy as np

    sortie = []
    for image in images:
        vus = []
        for teinte in (GRAND, PETIT):
            ys, xs = np.nonzero(image[:, :, 0] == teinte)
            if len(xs) and xs.max() - xs.min() + 1 >= 0.2 * image.shape[1]:
                x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
                vus.append([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])  # les coins : l'aplat couvre tout le carré
        sortie.append(vus)
    return sortie


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestPetitVisage(unittest.TestCase):
    def _image(self):
        import numpy as np

        image = np.zeros((240, 240, 3), np.uint8)
        image[20:140, 20:120] = GRAND
        image[180:198, 190:208] = PETIT  # 7,5 % de la largeur : il faut l'agrandissement ×3 ou ×4
        return image

    def _lancer(self, poser=None):
        import numpy as np

        from aligneur import masquage

        fichier = {"image": self._image()}
        agrandir = lambda i, k: np.repeat(np.repeat(i, k, axis=0), k, axis=1)
        remplacements = [("_personnes", lambda i: []), ("_lire", lambda c: fichier["image"]), ("_ecrire", lambda c, i: fichier.update(image=i) or True), ("_agrandir", agrandir), ("_detecter", _faux_detecteur)]
        if poser:
            remplacements.append(("poser_aplats", poser))
        with mock.patch.multiple(masquage, **dict(remplacements)):
            return masquage.masquer_visages("image.jpg"), fichier["image"]

    def test_grand_et_petit_visage_tous_deux_masques(self):
        from aligneur.masquage import COULEUR

        rendu, sortie = self._lancer()
        self.assertTrue(rendu)
        self.assertEqual(tuple(sortie[80, 70]), COULEUR)
        self.assertEqual(tuple(sortie[189, 199]), COULEUR)
        self.assertFalse((sortie == PETIT).all(axis=2).any())

    def test_petit_visage_restant_apres_masquage_faux(self):
        def sans_le_petit(image, visages):
            sortie = image.copy()
            sortie[sortie == GRAND] = 0
            return sortie

        self.assertFalse(self._lancer(sans_le_petit)[0])

    def test_morceaux_chevauchants_qui_couvrent_toute_l_image(self):
        from aligneur.masquage import morceaux

        parts = morceaux(540, 960)
        self.assertEqual(parts[0], (0, 0, 540, 960, 1))
        for k in (2, 3, 4):
            xs = sorted({p[0] for p in parts if p[4] == k})
            largeur = next(p[2] - p[0] for p in parts if p[4] == k)
            self.assertEqual((xs[0], xs[-1] + largeur), (0, 540))
            self.assertTrue(all(b - a <= largeur / 2 + 1 for a, b in zip(xs, xs[1:])))


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestBordEtPersonne(unittest.TestCase):
    """Un visage coupé par le bord échappe au détecteur : bord répliqué, et détection de personne."""

    VISAGE = _carre(40, 40, 100, 120)

    def _lancer(self, personnes, detecteur=None):
        import numpy as np

        from aligneur import masquage

        fichier = {"image": np.zeros((240, 240, 3), np.uint8)}
        vu_une_fois = {"avant": True}

        def entier(images):
            # Un visage au milieu, vu sur l'image entière avant le masquage seulement.
            vus = [[self.VISAGE] if vu_une_fois["avant"] and k == 0 else [] for k, _ in enumerate(images)]
            vu_une_fois["avant"] = False
            return vus

        remplacements = {"_lire": lambda c: fichier["image"], "_ecrire": lambda c, i: fichier.update(image=i) or True, "_agrandir": lambda i, k: i, "_detecter": detecteur or entier}
        if personnes != "reel":
            remplacements["_personnes"] = lambda i: personnes
        with mock.patch.multiple(masquage, **remplacements):
            return masquage.masquer_visages("image.jpg"), fichier["image"]

    def test_sans_modele_de_personne_dans_l_image_tout_est_refuse(self):
        self.assertFalse(self._lancer("reel")[0])

    def test_personne_sans_visage_masque_refusee(self):
        self.assertFalse(self._lancer([(30, 30, 110, 230), (150, 30, 239, 230)])[0])

    def test_un_visage_ne_vaut_pas_pour_deux_personnes(self):
        self.assertFalse(self._lancer([(30, 30, 110, 230), (35, 30, 120, 230)])[0])

    def test_chaque_personne_a_son_visage_masque(self):
        self.assertTrue(self._lancer([(30, 30, 110, 230)])[0])

    def test_visage_coupe_vu_grace_au_bord_replique(self):
        from aligneur.masquage import COULEUR

        masque = {"fait": False}

        def seulement_avec_bord(images):
            # Vu uniquement sur la vue élargie de 120 px de chaque côté ; le visage déborde à gauche de l'image.
            sortie = [[_carre(90, 200, 150, 280)] if not masque["fait"] and i.shape[:2] == (480, 480) else [] for i in images]
            if any(sortie):
                masque["fait"] = True
            return sortie

        rendu, image = self._lancer([], seulement_avec_bord)
        self.assertTrue(rendu)
        self.assertEqual(tuple(image[120, 0]), COULEUR)


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestDetecteur(unittest.TestCase):
    """Faux MediaPipe : les réglages du vrai détecteur, et aucun visage perdu en route."""

    def test_mode_image_dix_visages_et_tous_rendus(self):
        import numpy as np

        from aligneur.masquage import _detecter

        vision, taches, mpt, mp = mock.MagicMock(), mock.MagicMock(), mock.MagicMock(), mock.MagicMock()
        mp.tasks, taches.python, mpt.vision = taches, mpt, vision
        point = lambda x, y: mock.Mock(x=x, y=y)
        visages = [[point(0.1, 0.1)], [point(0.5, 0.5)], [point(0.9, 0.8)]]
        vision.FaceLandmarker.create_from_options.return_value.detect.return_value.face_landmarks = visages
        modules = {"mediapipe": mp, "mediapipe.tasks": taches, "mediapipe.tasks.python": mpt, "mediapipe.tasks.python.vision": vision}
        with mock.patch.dict(sys.modules, modules):
            rendu = _detecter([np.zeros((100, 200, 3), np.uint8)])
        options = vision.FaceLandmarkerOptions.call_args.kwargs
        self.assertIs(options["running_mode"], vision.RunningMode.IMAGE)
        self.assertEqual(options["num_faces"], 10)
        self.assertEqual(rendu, [[[(20.0, 10.0)], [(100.0, 50.0)], [(180.0, 80.0)]]])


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
