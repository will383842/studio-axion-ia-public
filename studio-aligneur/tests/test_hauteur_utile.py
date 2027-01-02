"""Hauteur utile : la passe image retouche à la taille que la vidéo montrera (`parametres.echelle`), mesure ses temps
(`parametres.mesurerCalcul`) et saute la retouche du visage au-delà d'un budget (`parametres.budgetRetoucheSec`).

Absents : commandes et résultat d'aujourd'hui.
"""
import gzip
import importlib.util
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

from aligneur import image
from aligneur.media import sonder
from tests import test_p03a_options as doubles

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_CV2 = AVEC_NUMPY and importlib.util.find_spec("cv2") is not None
FFMPEG = shutil.which("ffmpeg") is not None

SONDE_4K_VERTICALE = {**doubles.SONDE_PASSE, "largeur": 2160, "hauteur": 3840}


def _passe_simulee(parametres: dict, sonde: dict = SONDE_4K_VERTICALE):
    with mock.patch.object(doubles, "SONDE_PASSE", sonde):
        return doubles._executer_passe_simulee(parametres)


class EchelleDemandee(unittest.TestCase):
    """Sans FFmpeg : les commandes et le résultat."""

    @unittest.skipUnless(AVEC_NUMPY, "numpy absent")
    def test_absente_ou_1_commande_et_resultat_d_aujourd_hui(self):
        reference, enc_ref, lu_ref, _ = _passe_simulee({})
        for valeur in (1, 1.0):
            resultat, encodeurs, lectures, _ = _passe_simulee({"echelle": valeur})
            self.assertEqual([x["filtre"] for x in lectures], [x["filtre"] for x in lu_ref])
            self.assertEqual(encodeurs[0]["commande"][3:-1], enc_ref[0]["commande"][3:-1])
            self.assertEqual(resultat, reference)
        self.assertNotIn("echelle", reference)
        self.assertNotIn("scale=", lu_ref[0]["filtre"])

    @unittest.skipUnless(AVEC_NUMPY, "numpy absent")
    def test_reduite_apres_la_decoupe_bande_en_pixels_de_la_prise(self):
        reference, _, _, _ = _passe_simulee({})
        resultat, encodeurs, lectures, _ = _passe_simulee({"echelle": 0.65})
        bande = resultat["bande"]
        self.assertEqual(bande, reference["bande"])
        self.assertEqual(resultat["echelle"], 0.65)
        # Comme `bandeX` : en pixels de la prise, pas à la taille de travail.
        self.assertEqual(resultat["parametresAppliques"]["bandeLargeur"], bande["largeur"])
        l2 = 2 * round(bande["largeur"] * 0.65 / 2)
        self.assertTrue(lectures[0]["filtre"].endswith(f"crop={bande['largeur']}:3840:{bande['x']}:0,scale={l2}:2496:flags=area"), lectures[0]["filtre"])
        cmd = encodeurs[0]["commande"]
        self.assertEqual(cmd[cmd.index("-s") + 1], f"{l2}x2496")

    @unittest.skipUnless(AVEC_NUMPY, "numpy absent")
    def test_valeur_refusee_donne_1(self):
        reference, _, lu_ref, _ = _passe_simulee({})
        for valeur in (1.3, 0.2, 0, -1, True, "0.5", float("nan")):
            resultat, _, lectures, _ = _passe_simulee({"echelle": valeur})
            self.assertEqual(lectures[0]["filtre"], lu_ref[0]["filtre"], valeur)
            self.assertEqual(resultat, reference, valeur)

    def _cadrer(self, parametres: dict) -> list[str]:
        commandes: list[list[str]] = []
        plans = [{"debutSec": 0, "finSec": 1, "priseDebutSec": 0, "priseFinSec": 1, "cadre": {"x": 600, "y": 400, "largeur": 1080, "hauteur": 1920}}]
        with tempfile.TemporaryDirectory() as dossier, \
                mock.patch.object(image, "sonder", return_value={**doubles.SONDE_PASSE, "largeur": 1600, "hauteur": 2496}), \
                mock.patch.object(image, "executer", side_effect=doubles._faux_executer(commandes)), \
                mock.patch.object(image, "controles_machine", return_value={}), \
                mock.patch.object(image, "deposer_fichier", return_value=None), \
                mock.patch.object(image, "nettoyer_dossier", return_value=None):
            demande = {"source": os.path.join(dossier, "i.mp4"), "depots": {"montage": os.path.join(dossier, "s", "m.mov")},
                       "parametres": {"etape": "cadrage", "plans": plans, "bande": {"x": 200}, "cles": {"montage": "x/m.mov"}, **parametres}}
            image.executer_cadrage(demande, dossier, lambda _p: None)
        return [c[c.index("-vf") + 1] for c in commandes if "-vf" in c]

    def test_cadrage_le_cadre_du_plan_suit_l_echelle(self):
        self.assertIn("crop=1080:1920:400:400,", self._cadrer({})[0])
        self.assertEqual(self._cadrer({}), self._cadrer({"echelle": 1}))
        self.assertIn("crop=702:1248:260:260,", self._cadrer({"echelle": 0.65})[0])

    def test_cadrage_prise_preparee_sans_echelle(self):
        # La prise est lue telle quelle : le cadre reste en pixels de la prise.
        self.assertEqual(self._cadrer({"preparer": True}), self._cadrer({"preparer": True, "echelle": 0.65}))

    def test_cadrage_morceau_de_decor_sans_echelle(self):
        decor = ([{"debutSec": 0.0, "finSec": 1.0, "chemin": "d.mp4"}], {"x": 500, "y": 300})
        with mock.patch.object(image, "morceaux_decor", return_value=decor):
            self.assertIn("crop=1080:1920:100:100,", self._cadrer({"echelle": 0.65})[0])


def _ecrire_points(chemin: str, piste: dict) -> None:
    from aligneur.visages import INDICES_POINTS

    with gzip.open(chemin, "wt", encoding="utf-8") as f:
        json.dump({"version": 1, "indices": INDICES_POINTS, "t": piste["t"],
                   "points": [[v for p in pts for v in p] for pts in piste["points"]], "confiance": [int(x) for x in piste["trouve"]]}, f)


def _image_rgb(chemin: str, largeur: int, hauteur: int, t: float = 0.0):
    import numpy as np

    r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-ss", f"{t:.3f}", "-i", chemin, "-frames:v", "1",
                        "-vf", "scale=in_color_matrix=bt709:in_range=tv", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.uint8).reshape(hauteur, largeur, 3)


@unittest.skipUnless(AVEC_CV2 and FFMPEG, "numpy / OpenCV / FFmpeg absents")
class PasseReelle(unittest.TestCase):
    """Vrai FFmpeg, vraie retouche, sur le visage dessiné."""

    @classmethod
    def setUpClass(cls):
        from tests.visage_essai import fabriquer_prise

        cls.d = tempfile.mkdtemp(prefix="hauteur-")
        prise = fabriquer_prise(largeur=2160, hauteur=3840, duree_sec=0.4, dossier=cls.d)
        cls.prise = prise.chemin
        cls.points = os.path.join(cls.d, "points.json.gz")
        _ecrire_points(cls.points, prise.piste)
        petite = fabriquer_prise(largeur=270, hauteur=480, duree_sec=1.0, dossier=cls.d)
        cls.petite = petite.chemin
        cls.points_petite = os.path.join(cls.d, "points-petite.json.gz")
        _ecrire_points(cls.points_petite, petite.piste)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def passer(self, source: str, parametres: dict, travail: str | None = None):
        travail = travail or tempfile.mkdtemp(dir=self.d)
        sortie = os.path.join(tempfile.mkdtemp(dir=self.d), "image.mp4")
        demande = {"source": source, "depots": {"image": sortie},
                   "parametres": {"etape": "passe", "cles": {"image": "x/image.mp4"}, "image": {}, **parametres}}
        return image.executer_passe(demande, travail, lambda _p: None), sortie

    def test_verticale_4k_a_065_sort_a_2496_px(self):
        resultat, sortie = self.passer(self.prise, {"echelle": 0.65, "points": self.points})
        s = sonder(sortie)
        self.assertEqual((s["largeur"], s["hauteur"]), (2 * round(resultat["bande"]["largeur"] * 0.65 / 2), 2496))
        self.assertEqual(resultat["bande"]["hauteur"], 3840)

    def test_le_masque_de_peau_reste_sur_le_visage(self):
        import numpy as np

        vus = []
        vraie = image.Passe

        def espion(P, reglages, crans, forme, *a, **k):
            vus.append((P, forme))
            return vraie(P, reglages, crans, forme, *a, **k)

        with mock.patch.object(image, "Passe", side_effect=espion):
            self.passer(self.petite, {"points": self.points_petite})
            self.passer(self.petite, {"points": self.points_petite, "echelle": 0.5})
        centres = []
        for P, forme in vus:
            y, x = np.nonzero(image.masques_visage(forme, P, P.a(0.0), (0, 0))["peau"] > 0.5)
            centres.append((x.mean() / forme[1], y.mean() / forme[0]))
        # Centre du masque, en parts de l'image : à 1 % près de celui de la pleine taille.
        self.assertAlmostEqual(centres[0][0], centres[1][0], delta=0.01)
        self.assertAlmostEqual(centres[0][1], centres[1][1], delta=0.01)

    def test_budget_depasse_la_video_sort_sans_retouche_du_visage(self):
        with mock.patch.object(image, "adoucir_peau", wraps=image.adoucir_peau) as peau:
            resultat, sortie = self.passer(self.petite, {"points": self.points_petite, "budgetRetoucheSec": 0.001})
        self.assertTrue(os.path.exists(sortie))
        saute = resultat["retoucheSautee"]
        self.assertEqual((saute["raison"], saute["budgetSec"]), ("trop-long", 0.001))
        self.assertGreater(saute["estimeSec"], 0.001)
        # Seules les 10 images chronométrées passent par la retouche ; les 25 de la vidéo, non.
        self.assertEqual(peau.call_count, 10)

    def test_sans_budget_jamais_sautee_ni_chronometree(self):
        with mock.patch.object(image, "adoucir_peau", wraps=image.adoucir_peau) as peau:
            resultat, _ = self.passer(self.petite, {"points": self.points_petite})
        self.assertNotIn("retoucheSautee", resultat)
        self.assertEqual(peau.call_count, 25)

    def test_budget_large_retouche_gardee(self):
        resultat, _ = self.passer(self.petite, {"points": self.points_petite, "budgetRetoucheSec": 10_000})
        self.assertNotIn("retoucheSautee", resultat)

    def test_decision_gardee_apres_un_redemarrage(self):
        travail = tempfile.mkdtemp(dir=self.d)
        vrai = image.encodeur
        appels = []

        def coupe(chemin, *a, **k):
            appels.append(chemin)
            if len(appels) == 2:
                raise RuntimeError("redémarrage")
            return vrai(chemin, *a, **k)

        tranches = [(0.0, 0.48), (0.48, 0.52)]
        with mock.patch.object(image, "tranches", return_value=tranches):
            with mock.patch.object(image, "encodeur", side_effect=coupe), self.assertRaises(RuntimeError):
                self.passer(self.petite, {"points": self.points_petite, "budgetRetoucheSec": 0.001}, travail)
            with mock.patch.object(image, "adoucir_peau", wraps=image.adoucir_peau) as peau:
                resultat, _ = self.passer(self.petite, {"points": self.points_petite, "budgetRetoucheSec": 10_000}, travail)
        self.assertEqual(resultat["retoucheSautee"]["budgetSec"], 0.001)
        self.assertEqual(peau.call_count, 0)

    def test_temps_mesures_seulement_si_demandes(self):
        sans, _ = self.passer(self.petite, {"points": self.points_petite})
        self.assertNotIn("tempsSec", sans)
        avec, _ = self.passer(self.petite, {"points": self.points_petite, "mesurerCalcul": True})
        self.assertEqual(sorted(avec["tempsSec"]), ["encodage", "lecture", "mesure", "retouche"])
        self.assertTrue(all(v > 0 for v in avec["tempsSec"].values()), avec["tempsSec"])

    def test_mire_le_meme_repere_au_meme_endroit_de_la_video_montee(self):
        import numpy as np

        mire = os.path.join(self.d, "mire.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=gray:s=540x960:r=25:d=1",
                        "-vf", "drawbox=x=300:y=500:w=20:h=20:color=white:t=fill", "-c:v", "libx264", "-pix_fmt", "yuv420p", mire], check=True)
        plans = [{"debutSec": 0, "finSec": 1, "priseDebutSec": 0, "priseFinSec": 1, "cadre": {"x": 134, "y": 240, "largeur": 270, "hauteur": 480}}]
        centres = []
        for echelle in (None, 0.65):
            parametres = {} if echelle is None else {"echelle": echelle}
            resultat, intermediaire = self.passer(mire, parametres)
            sortie = os.path.join(tempfile.mkdtemp(dir=self.d), "m.mov")
            image.executer_cadrage({"source": intermediaire, "depots": {"montage": sortie},
                                    "parametres": {"etape": "cadrage", "plans": plans, "bande": resultat["bande"], "sortie": {"largeur": 270, "hauteur": 480},
                                                   "cles": {"montage": "x/m.mov"}, **parametres}}, tempfile.mkdtemp(dir=self.d), lambda _p: None)
            vue = _image_rgb(sortie, 270, 480).astype(np.int32).sum(2)
            y, x = np.nonzero(vue > vue.max() - 60)
            centres.append((x.mean(), y.mean()))
        self.assertAlmostEqual(centres[0][0], centres[1][0], delta=2)
        self.assertAlmostEqual(centres[0][1], centres[1][1], delta=2)


@unittest.skipUnless(importlib.util.find_spec("cv2"), "OpenCV absent")
class AvecLesAutresReglages(unittest.TestCase):
    """Échelle réduite : gardes, teint visé, lumière stable et dents lisent des positions à la même échelle."""

    def test_a_demi_echelle_tout_passe_et_la_retouche_reste_sur_le_visage(self):
        import types

        import cv2
        import numpy as np

        from tests import test_gardes_visage as g

        p = g._prise(duree=0.4, bouche="dents")[0]
        petite = types.SimpleNamespace(images=np.stack([cv2.resize(x, (270, 480), interpolation=cv2.INTER_AREA) for x in p.images]),
                                       piste=p.piste)
        tout = {"echelle": 0.5, "gardesVisage": True, "peauCible": g.CIBLE, "dents": g.DENTS, "stabiliserLumiere": True}
        resultat, images = g._passe_t6(tout, petite)
        self.assertEqual(resultat["echelle"], 0.5)
        self.assertEqual(len(images[0]), 270 * 480 * 3 * 2)
        self.assertEqual(resultat["gardes"]["masquesRefuses"], 0)
        self.assertIsNotNone(resultat["teint"]["deltaE00"])
        self.assertEqual(resultat["lumiereStable"]["raison"], "trop-peu")
        _, sans_dents = g._passe_t6({**tout, "dents": {"jaune": 0, "clarte": 0}}, petite)
        self.assertFalse(images == sans_dents)

    def test_budget_depasse_le_teint_vise_dit_retouche_coupee(self):
        from tests import test_gardes_visage as g

        resultat, _ = g._passe_t6({"budgetRetoucheSec": 1e-6, "peauCible": g.CIBLE})
        self.assertEqual(resultat["retoucheSautee"]["raison"], "trop-long")
        self.assertEqual(resultat["teint"]["raison"], "retouche-coupee")


if __name__ == "__main__":
    unittest.main()
