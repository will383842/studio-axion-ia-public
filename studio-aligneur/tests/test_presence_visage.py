"""X-46 : quand la personne suivie sort du cadre, rien d'autre n'est retouché ni mesuré. Visages dessinés, aucune personne."""
import importlib.util
import os
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

from tests import test_deux_visages

AVEC_CV2 = all(importlib.util.find_spec(m) is not None for m in ("numpy", "cv2"))
FFMPEG = shutil.which("ffmpeg") is not None
LARGEUR, HAUTEUR, PAS = 180, 320, 0.1

if AVEC_CV2:
    import numpy as np

    from aligneur import image
    from aligneur.visages import INDICES_POINTS, construire_piste
    from tests.test_passe_image import _points_visage

REGLAGES = {"gain": 1.15, "balance": [1.0, 1.0, 1.0], "decalagePeau": [0.0, 0.0]}
CRANS = {"lumiere": 1.0, "mine": 1.0, "dents": 1.0}


def _donnees(duree, absences=(), suivie=True):
    """Points tous les dixièmes ; dans une absence, la confiance est 0 et les points restent sur l'AUTRE visage."""
    t = [round(k * PAS, 3) for k in range(int(round(duree / PAS)) + 1)]
    pts = _points_visage(np, 90, 130, 40, 55, False)
    norm = (pts / np.array([LARGEUR, HAUTEUR], np.float32)).reshape(-1).tolist()
    ok = [0 if any(a - 1e-6 <= x < b - 1e-6 for a, b in absences) else 1 for x in t]
    return {"indices": INDICES_POINTS, "t": t, "points": [norm] * len(t), "confiance": ok, **({"personneSuivie": True} if suivie else {})}


def _points(duree, absences=(), suivie=True):
    return image.Points(_donnees(duree, absences, suivie), LARGEUR, HAUTEUR, 0)


def _autre_visage():
    """Une image avec un visage uni, couleur peau : « l'autre personne »."""
    import cv2

    f = np.full((HAUTEUR, LARGEUR, 3), 0.35, np.float32)
    cv2.ellipse(f, (90, 130), (40, 55), 0, 0, 360, (0.62, 0.45, 0.36), -1)
    rng = np.random.default_rng(1)
    return np.clip(f + rng.normal(0, 0.02, f.shape).astype(np.float32), 0, 1)


def _passe(P):
    return image.Passe(P, REGLAGES, CRANS, (HAUTEUR, LARGEUR))


def _sorties(P, instants):
    passe, source = _passe(P), _autre_visage()
    return [passe.traiter(source.copy(), t, 0.0).copy() for t in instants]


@unittest.skipUnless(AVEC_CV2, "numpy ou OpenCV absent")
class TestPresence(unittest.TestCase):
    def test_sans_marque_toujours_presente(self):
        P = _points(4, [(1.0, 3.0)], suivie=False)
        self.assertEqual({P.presence(k * 0.05) for k in range(80)}, {1.0})

    def test_un_trou_court_est_un_clignement_du_detecteur(self):
        P = _points(3, [(1.0, 1.3)])
        self.assertEqual({P.presence(k * 0.02) for k in range(150)}, {1.0})

    def test_absence_zero_et_fondu_seulement_pendant_que_la_personne_est_la(self):
        P = _points(6, [(2.0, 4.0)])
        # Dernier point vu à 1,9 s, retour à 4,0 s.
        self.assertEqual(P.presence(1.7), 1.0)
        self.assertAlmostEqual(P.presence(1.8), 0.5, places=5)
        for k in range(190, 401):
            self.assertEqual(P.presence(k / 100), 0.0, k)
        self.assertAlmostEqual(P.presence(4.1), 0.5, places=5)
        self.assertEqual(P.presence(4.2), 1.0)
        pas = [abs(P.presence((k + 1) / 25) - P.presence(k / 25)) for k in range(150)]
        self.assertLessEqual(max(pas), (1 / 25) / image.FONDU_PRESENCE_SEC + 1e-6)

    def test_debut_et_fin_de_prise_sans_la_personne(self):
        P = _points(4, [(0.0, 1.0), (3.0, 5.0)])
        self.assertEqual((P.presence(0.0), P.presence(1.0), P.presence(3.5), P.presence(4.0)), (0.0, 0.0, 0.0, 0.0))
        self.assertEqual(P.presence(2.0), 1.0)

    def test_jamais_la(self):
        P = _points(2, [(0.0, 3.0)])
        self.assertEqual({P.presence(k / 10) for k in range(21)}, {0.0})


@unittest.skipUnless(AVEC_CV2, "numpy ou OpenCV absent")
class TestPasse(unittest.TestCase):
    INSTANTS = [2.5 + k / 25 for k in range(3)]

    def assertPareil(self, a, b, tolerance=1 / 255):
        for x, y in zip(a, b):
            self.assertLessEqual(float(np.abs(x - y).max()), tolerance)

    def test_pendant_l_absence_l_autre_visage_n_est_pas_touche(self):
        self.assertPareil(_sorties(_points(6, [(2.0, 4.5)]), self.INSTANTS), _sorties(None, self.INSTANTS))
        # Témoin : sans la marque, le même trou est retouché comme avant.
        avant = _sorties(_points(6, [(2.0, 4.5)], suivie=False), self.INSTANTS)
        self.assertGreater(float(np.abs(avant[0] - _sorties(None, self.INSTANTS)[0]).max()), 2 / 255)

    def test_sans_marque_images_identiques_a_l_octet(self):
        sans_trou, troue = _points(6, suivie=False), _points(6, [(2.0, 4.5)], suivie=False)
        for a, b in zip(_sorties(sans_trou, self.INSTANTS), _sorties(troue, self.INSTANTS)):
            self.assertEqual(a.tobytes(), b.tobytes())
        for a, b in zip(_sorties(sans_trou, self.INSTANTS), _sorties(_points(6), self.INSTANTS)):
            self.assertEqual(a.tobytes(), b.tobytes())

    def test_en_fondu_entre_les_deux_et_les_dents_repartent_de_zero(self):
        P = _points(6, [(2.0, 4.5)])
        plein = _sorties(_points(6), [1.8])[0]
        rien = _sorties(None, [1.8])[0]
        milieu = _sorties(P, [1.8])[0]
        ecart = lambda a, b: float(np.abs(a - b).mean())
        self.assertLess(ecart(milieu, rien), ecart(plein, rien))
        self.assertLess(ecart(milieu, plein), ecart(plein, rien))
        passe = _passe(P)
        passe.poids_dents = 0.7
        passe.traiter(_autre_visage(), 3.0, 1.0)
        self.assertEqual(passe.poids_dents, 0.0)

    def test_jamais_la_aucune_erreur_ni_retouche_locale(self):
        self.assertPareil(_sorties(_points(6, [(0.0, 7.0)]), self.INSTANTS), _sorties(None, self.INSTANTS))


@unittest.skipUnless(AVEC_CV2 and FFMPEG, "numpy, OpenCV ou FFmpeg absent")
class TestMesures(unittest.TestCase):
    """Les 12 images de mesure : celles sans la personne sont sautées, sans être remplacées."""

    def _mesurees(self, absences):
        dossier = tempfile.mkdtemp(prefix="presence-")
        self.addCleanup(shutil.rmtree, dossier, True)
        source = os.path.join(dossier, "prise.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=180x320:r=25:d=2.4", "-c:v", "libx264", "-pix_fmt", "yuv420p", source], check=True)
        os.makedirs(os.path.join(dossier, "t"))
        vus = []

        def mesurer(img, P, pts):
            vus.append(1)
            return None

        demande = {"source": source, "depots": {"image": os.path.join(dossier, "depot", "s.mp4")},
                   "parametres": {"etape": "passe", "cles": {"image": "image.mp4"}, "points": "points"}}
        with mock.patch.object(image, "mesurer_image", side_effect=mesurer), mock.patch.object(image, "lire_json_gz", return_value=_donnees(2.4, absences)):
            resultat = image.executer_passe(demande, os.path.join(dossier, "t"), lambda _p: None)
        return len(vus), resultat

    def test_les_instants_sans_la_personne_sont_sautes(self):
        tous, _ = self._mesurees(())
        moitie, _ = self._mesurees([(1.2, 3.0)])
        aucun, resultat = self._mesurees([(0.0, 3.0)])
        self.assertGreater(tous, moitie)
        self.assertGreater(moitie, 0)
        self.assertEqual(aucun, 0)
        self.assertTrue(resultat)


@unittest.skipUnless(AVEC_CV2, "numpy ou OpenCV absent")
class TestMarque(unittest.TestCase):
    def test_posee_dans_les_points_seulement_si_la_personne_est_suivie(self):
        pts = (_points_visage(np, 90, 130, 40, 55, False) / np.array([LARGEUR, HAUTEUR], np.float32)).tolist()
        tranche = {"t": [0.0, 0.1], "trouve": [True, True], "points": [pts, pts], "luminances": [], "mains": []}
        piste, points = construire_piste([tranche], LARGEUR, HAUTEUR)
        self.assertNotIn("personneSuivie", points)
        piste_suivie, points_suivis = construire_piste([tranche], LARGEUR, HAUTEUR, suivie=True)
        self.assertIs(points_suivis["personneSuivie"], True)
        self.assertEqual(piste_suivie, piste)
        self.assertEqual({k: v for k, v in points_suivis.items() if k != "personneSuivie"}, points)


@unittest.skipUnless(AVEC_CV2, "numpy ou OpenCV absent")
class TestMarqueParLaRoute(unittest.TestCase):
    """La route `/visages` : la marque suit la demande de deux visages."""

    def _points(self, parametres):
        route = test_deux_visages.Route("lancer")
        self.addCleanup(route.doCleanups)
        _r, deposes, _ = route.lancer(parametres, lambda k: [test_deux_visages.GRAND])
        return deposes["points"]

    def test_deux_visages_demandes_la_marque_est_posee(self):
        self.assertIs(self._points({"deuxVisages": True}).get("personneSuivie"), True)

    def test_sans_la_demande_aucune_marque(self):
        for parametres in ({}, {"deuxVisages": False}, {"deuxVisages": "oui"}):
            self.assertNotIn("personneSuivie", self._points(parametres), parametres)


if __name__ == "__main__":
    unittest.main()
