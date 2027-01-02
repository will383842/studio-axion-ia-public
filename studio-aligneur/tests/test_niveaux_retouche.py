"""C-02b : trois niveaux de retouche du visage (`parametres.retouche`, cinq nombres de 0 à 1).

Bloc absent : le code d'avant. Facteur 0 : l'étape n'est pas exécutée. Prises et visages FABRIQUÉS seulement.
"""
import importlib.util
import os
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

from aligneur import image, media
from aligneur.capacites import VERSION, capacites_aligneur

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_CV2 = AVEC_NUMPY and importlib.util.find_spec("cv2") is not None
FFMPEG = shutil.which("ffmpeg") is not None

CLES = ("lissage", "mine", "lumiere", "cernesYeux", "dents")
AUCUN = dict.fromkeys(CLES, 0)
NATUREL = {"lissage": 0.25, "mine": 0.6, "lumiere": 0.5, "cernesYeux": 0.5, "dents": 0.7}
SOIGNE = {"lissage": 0.5, "mine": 1, "lumiere": 1, "cernesYeux": 1, "dents": 1}
JUSTE = {"lumiere": 1.0, "couleurs": 1.0, "mine": 1.0, "dents": 1.0}
REGLAGES = {"gain": 1.05, "balance": [1.02, 1.0, 0.98], "decalagePeau": [1.5, 2.0]}
LARGEUR, HAUTEUR = 270, 480


class Bloc(unittest.TestCase):
    def test_absent_ou_none(self):
        self.assertIsNone(image.retouche_demandee({}))
        self.assertIsNone(image.retouche_demandee({"parametres": {"retouche": None}}))

    def test_cinq_nombres_de_0_a_1(self):
        for bloc in (AUCUN, NATUREL, SOIGNE):
            lu = image.retouche_demandee({"parametres": {"retouche": bloc}})
            self.assertEqual(lu, {k: float(v) for k, v in bloc.items()})

    def _refuse(self, bloc, champ):
        with self.assertRaises(media.ErreurTravail) as c:
            image.retouche_demandee({"parametres": {"retouche": bloc}})
        self.assertEqual((c.exception.code, c.exception.reessayable), ("refuse", False))
        self.assertIn(champ, str(c.exception))

    def test_valeur_hors_de_0_a_1_ou_pas_un_nombre(self):
        for valeur in (1.4, -0.1, True, False, "1", None, float("nan"), float("inf"), [], {}):
            for champ in CLES:
                with self.subTest(champ=champ, valeur=valeur):
                    self._refuse({**SOIGNE, champ: valeur}, champ)

    def test_cle_absente_ou_en_trop(self):
        for champ in CLES:
            self._refuse({k: v for k, v in SOIGNE.items() if k != champ}, champ)
        self._refuse({**SOIGNE, "nez": 1}, "nez")

    def test_bloc_qui_n_est_pas_un_dictionnaire(self):
        for bloc in (1, "soigne", [], True):
            self._refuse(bloc, "retouche")

    def test_capacite_annoncee(self):
        self.assertIn("image.retouche", capacites_aligneur(["image"]))
        self.assertNotIn("image.retouche", capacites_aligneur(["son"]))
        self.assertEqual(VERSION, "4")


def _prise():
    """(Points, points à l'instant 0, image) d'un visage fabriqué, bouche ouverte sur des dents."""
    import numpy as np

    from aligneur.visages import INDICES_POINTS
    from tests.visage_essai import fabriquer_prise

    p = fabriquer_prise(bouche="dents", exposition=-0.15, largeur=LARGEUR, hauteur=HAUTEUR, duree_sec=0.12)
    donnees = {"indices": INDICES_POINTS, "t": p.piste["t"], "points": p.piste["points"], "confiance": p.piste["trouve"]}
    P = image.Points(donnees, LARGEUR, HAUTEUR, 0)
    return P, P.a(0.0), p.images.astype(np.float32) / 255.0


def _passe(P, retouche=None, crans=None):
    extra = {} if retouche is None else {"retouche": retouche}
    return image.Passe(P, REGLAGES, crans or JUSTE, (HAUTEUR, LARGEUR), **extra)


def _traiter(retouche=None, crans=None):
    """Les images de la prise, passées l'une après l'autre."""
    P, _, images = _prise()
    passe = _passe(P, retouche, crans)
    return [passe.traiter(f.copy(), k / 25, 1.0).copy() for k, f in enumerate(images)]


@unittest.skipUnless(AVEC_CV2 and FFMPEG, "numpy, OpenCV ou FFmpeg absent")
class Niveaux(unittest.TestCase):
    def assertPareil(self, a, b):
        import numpy as np

        self.assertEqual(len(a), len(b))
        for x, y in zip(a, b):
            np.testing.assert_array_equal(x, y)

    def test_soigne_est_identique_a_l_ancien_look_juste(self):
        self.assertPareil(_traiter(SOIGNE), _traiter())

    def test_les_crans_mine_et_dents_et_le_lissage_demande_sont_ignores(self):
        autres = {**JUSTE, "mine": 1.4, "dents": 0.6, "lumiere": 0.6}
        P, pts, images = _prise()
        passe = image.Passe(P, REGLAGES, autres, (HAUTEUR, LARGEUR), 1.0, retouche=SOIGNE)
        self.assertPareil([passe.traiter(images[0].copy(), 0.0, 1.0)], _traiter()[:1])

    def test_aucun_n_est_que_la_correction_technique(self):
        """Exposition et balance seules : ni anti-grain, ni lumière du visage, ni teinte, ni dents."""
        P, _, images = _prise()
        technique = _passe(P)
        self.assertPareil(_traiter(AUCUN), [technique.lumiere(f.copy(), None) for f in images])

    def test_zone_du_visage_a_zero_rend_l_image_recue_sans_calcul(self):
        P, pts, images = _prise()
        passe = _passe(P, {**AUCUN, "lumiere": 1.0})
        recue = images[0].copy()
        with mock.patch.object(image, "masques_visage", side_effect=AssertionError("calcul inutile")):
            self.assertIs(passe.visage(recue, pts, 1.0), recue)
        self.assertPareil([recue], [images[0]])

    def test_zero_n_execute_pas_l_etape(self):
        P, pts, images = _prise()
        for champ, fonction in (("lissage", "adoucir_peau"), ("dents", "retoucher_dents")):
            with self.subTest(champ=champ), mock.patch.object(image, fonction, side_effect=AssertionError(champ)):
                _passe(P, {**SOIGNE, champ: 0.0}).visage(images[0].copy(), pts, 1.0)

    def test_chaque_facteur_agit_seul(self):
        import numpy as np

        P, pts, images = _prise()
        for champ in ("lissage", "mine", "cernesYeux", "dents"):
            with self.subTest(champ=champ):
                passe = image.Passe(P, {**REGLAGES, "decalagePeau": [0.0, 0.0]}, JUSTE, (HAUTEUR, LARGEUR), retouche={**AUCUN, champ: 1.0})
                passe.poids_dents = 1.0
                ecart = np.abs(passe.visage(images[0].copy(), pts, 1.0) - np.clip(images[0], 0, 1))
                self.assertGreater(float(ecart.max()), 0.01)

    def test_le_fond_ne_bouge_pas_d_un_niveau_a_l_autre(self):
        """Hors du visage et du cou, anti-grain neutralisé : moins de 0,5 sur 255 d'écart moyen."""
        import cv2
        import numpy as np

        from aligneur.teint import masque_visage_cou
        from aligneur.visages import OVALE

        with mock.patch.object(image.Passe, "anti_grain", lambda self, f, zone: f):
            sorties = [_traiter(b)[0] for b in (AUCUN, NATUREL, SOIGNE)]
        P, pts, _ = _prise()
        visage = (masque_visage_cou((HAUTEUR, LARGEUR), P.liste(pts, OVALE)) > 0).astype(np.uint8)
        fond = cv2.dilate(visage, np.ones((31, 31), np.uint8)) == 0
        for a, b in ((0, 1), (1, 2), (0, 2)):
            self.assertLess(float(np.abs(sorties[a] - sorties[b])[fond].mean()) * 255, 0.5)


@unittest.skipUnless(AVEC_CV2 and FFMPEG, "numpy, OpenCV ou FFmpeg absent")
class PasseExecutee(unittest.TestCase):
    """`executer_passe` de bout en bout : gains de la vidéo et `parametresAppliques`."""

    @classmethod
    def setUpClass(cls):
        cls.dossier = tempfile.mkdtemp(prefix="niveaux-")
        cls.source = os.path.join(cls.dossier, "prise.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=160x288:r=25:d=0.4", "-c:v", "libx264", "-pix_fmt", "yuv420p", cls.source], check=True)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dossier, ignore_errors=True)

    def _executer(self, parametres):
        travail = tempfile.mkdtemp(prefix="travail-", dir=self.dossier)
        demande = {"source": self.source, "depots": {"image": os.path.join(travail, "depot", "s.mp4")},
                   "parametres": {"etape": "passe", "cles": {"image": "image.mp4"}, **parametres}}
        os.makedirs(os.path.join(travail, "t"))
        vus = []
        origine = image.reglages_video

        def suivi(mesures, crans, *reste):
            vus.append(dict(crans))
            return origine(mesures, crans, *reste)

        with mock.patch.object(image, "reglages_video", side_effect=suivi):
            return image.executer_passe(demande, os.path.join(travail, "t"), lambda _p: None), vus[0]

    def test_sans_bloc_rien_ne_change(self):
        resultat, crans = self._executer({"image": {"lumiere": "plus", "mine": "moins"}, "lissagePeau": 1})
        self.assertEqual(crans, {"lumiere": 1.4, "mine": 0.6})
        self.assertEqual(resultat["lissagePeau"], 1.0)
        self.assertFalse([k for k in resultat["parametresAppliques"] if k.startswith("retouche")])

    def test_avec_bloc_meme_exposition_et_cinq_nombres_rendus(self):
        resultat, crans = self._executer({"retouche": NATUREL, "lissagePeau": 1,
                                          "image": {"lumiere": "plus", "couleurs": "moins", "mine": "moins", "dents": "plus"}})
        self.assertEqual(crans, {"lumiere": 1.0, "couleurs": 0.6})
        self.assertNotIn("lissagePeau", resultat)
        applique = resultat["parametresAppliques"]
        self.assertEqual({k: applique[k] for k in applique if k.startswith("retouche")},
                         {"retoucheLissage": 0.25, "retoucheMine": 0.6, "retoucheLumiere": 0.5, "retoucheCernesYeux": 0.5, "retoucheDents": 0.7})
        self.assertEqual((applique["lumiere"], applique["couleurs"]), (1.0, 0.6))
        for cle in ("mine", "dents", "lissagePeau"):
            self.assertNotIn(cle, applique)

    def test_bloc_invalide_refuse_avant_tout_travail(self):
        with self.assertRaises(media.ErreurTravail):
            image.executer_passe({"parametres": {"retouche": {**SOIGNE, "dents": 1.4}}}, self.dossier, lambda _p: None)


if __name__ == "__main__":
    unittest.main()
