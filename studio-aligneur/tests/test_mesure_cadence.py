"""Cadence de la prise (C-15a) : comptes purs, puis contrôle réel sur des prises au visage dessiné."""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

from aligneur.media import sonder

from .visage_essai import fabriquer_prise

ICI = os.path.dirname(os.path.abspath(__file__))
OUTIL = os.path.join(ICI, "..", "etudes", "mesure_cadence.py")
# Outil de mesure hors production : absent de l'image du service, ses essais s'y sautent.
OUTIL_PRESENT = os.path.isfile(OUTIL)
SANS_OUTIL = "outil de mesure absent (image de production)"
SANS_FFMPEG = "ffmpeg ou ffprobe absent : essai réel non lancé"
FFMPEG = bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))

try:
    import numpy as np
except ImportError:  # saut propre
    np = None


def charger():
    spec = importlib.util.spec_from_file_location("mesure_cadence", OUTIL)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def reguliere(ips: float, duree: float = 20.0) -> list[float]:
    return [k / ips for k in range(int(round(duree * ips)))]


@unittest.skipUnless(OUTIL_PRESENT, SANS_OUTIL)
class TestCompterImages(unittest.TestCase):
    def compte(self, source: int, sortie: int) -> dict:
        return charger().compter_images(reguliere(source), sortie, 20.0)

    def attendre(self, compte: dict, entrees: int, sorties: int, sautees: int, doublees: int):
        for cle, voulu in (("entrees", entrees), ("sorties", sorties), ("sautees", sautees), ("doublees", doublees)):
            self.assertAlmostEqual(compte[cle], voulu, delta=1, msg=f"{cle} : {compte}")

    def test_30_en_25_une_image_sur_six_sautee(self):
        self.attendre(self.compte(30, 25), 600, 500, 100, 0)

    def test_30_en_30_rien_de_perdu(self):
        self.attendre(self.compte(30, 30), 600, 600, 0, 0)

    def test_25_en_25_rien_de_perdu(self):
        self.attendre(self.compte(25, 25), 500, 500, 0, 0)

    def test_60_en_30_une_image_sur_deux_sautee(self):
        self.attendre(self.compte(60, 30), 1200, 600, 600, 0)

    def test_25_en_30_une_image_sur_cinq_doublee(self):
        self.attendre(self.compte(25, 30), 500, 600, 0, 100)

    def test_trou_dans_la_prise_comble_par_repetition(self):
        temps = [t for t in reguliere(25, 2.0) if not 0.5 <= t < 0.9]
        compte = charger().compter_images(temps, 25, 2.0)
        self.assertEqual(compte, {"entrees": 40, "sorties": 50, "sautees": 0, "doublees": 10})

    def test_prise_plus_courte_que_la_duree_demandee(self):
        compte = charger().compter_images(reguliere(30, 2.0), 25, 20.0)
        self.assertEqual(compte["sorties"], 50)

    def test_aucune_image(self):
        self.assertEqual(charger().compter_images([], 25, 20.0), {"entrees": 0, "sorties": 0, "sautees": 0, "doublees": 0})


@unittest.skipUnless(OUTIL_PRESENT, SANS_OUTIL)
class TestResumer(unittest.TestCase):
    def test_reguliere(self):
        r = charger().resumer(reguliere(30, 2.0))
        self.assertAlmostEqual(r["cadenceMoyenne"], 30.0, places=2)
        self.assertAlmostEqual(r["ecartMedianMs"], 33.333, places=2)
        self.assertAlmostEqual(r["ecartMinMs"], r["ecartMaxMs"], places=2)
        self.assertFalse(r["variable"])

    def test_variable_et_temps_dans_le_desordre(self):
        r = charger().resumer([0.08, 0.0, 0.02, 0.14])
        self.assertEqual((r["ecartMinMs"], r["ecartMedianMs"], r["ecartMaxMs"]), (20.0, 60.0, 60.0))
        self.assertTrue(r["variable"])

    def test_moins_de_deux_images(self):
        self.assertEqual(charger().resumer([0.0]), {"ecartMinMs": 0.0, "ecartMaxMs": 0.0, "ecartMedianMs": 0.0, "cadenceMoyenne": 0.0, "variable": False})


@unittest.skipUnless(OUTIL_PRESENT, SANS_OUTIL)
class TestRendusHorsDepot(unittest.TestCase):
    def test_dossier_dans_le_depot_refuse(self):
        cible = os.path.join(ICI, "rendus_refuses")
        r = subprocess.run([sys.executable, OUTIL, "--prise", "prise_absente.mp4", "--dossier", cible], capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("HORS du dépôt", r.stderr)
        self.assertFalse(os.path.exists(cible))


@unittest.skipUnless(OUTIL_PRESENT, SANS_OUTIL)
class TestJournalFps(unittest.TestCase):
    def test_ligne_du_filtre_fps(self):
        journal = "x\n[Parsed_fps_0 @ 0x55] 600 frames in, 500 frames out; 100 frames dropped, 0 frames duplicated.\n"
        self.assertEqual(charger().lire_journal_fps(journal), {"entrees": 600, "sorties": 500, "sautees": 100, "doublees": 0})

    def test_ligne_absente(self):
        self.assertIsNone(charger().lire_journal_fps("rien"))


@unittest.skipIf(np is None, "numpy absent")
@unittest.skipUnless(FFMPEG, SANS_FFMPEG)
class TestSondeSurPrisesFabriquees(unittest.TestCase):
    def sonde(self, **prise) -> dict:
        with tempfile.TemporaryDirectory() as d:
            return sonder(fabriquer_prise(dossier=d, duree_sec=2.0, **prise).chemin)

    def test_25(self):
        s = self.sonde(ips=25)
        self.assertEqual((s["cadenceMoyenne"], s["cadenceNominale"], s["cadenceVariable"]), (25.0, 25, False))

    def test_30(self):
        s = self.sonde(ips=30)
        self.assertEqual((s["cadenceMoyenne"], s["cadenceNominale"], s["cadenceVariable"]), (30.0, 30, False))

    def test_variable(self):
        s = self.sonde(ips=30, cadence_variable=True)
        self.assertTrue(s["cadenceVariable"])
        self.assertEqual(s["cadenceNominale"], 30)


@unittest.skipUnless(OUTIL_PRESENT, SANS_OUTIL)
@unittest.skipUnless(FFMPEG, SANS_FFMPEG)
class TestImageDecalee(unittest.TestCase):
    def test_le_rendu_ne_depasse_pas_la_duree_demandee(self):
        outil = charger()
        with tempfile.TemporaryDirectory() as d:
            image, prise = os.path.join(d, "image.mp4"), os.path.join(d, "decalee.mp4")
            ffmpeg_muet = ["ffmpeg", "-v", "error", "-nostdin", "-y"]
            subprocess.run([*ffmpeg_muet, "-f", "lavfi", "-i", "testsrc=size=160x120:rate=30:duration=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", image], check=True)
            # Le son commence à 0, la première image à 0,4 s ; la prise dure plus que les 5 s demandées.
            subprocess.run([*ffmpeg_muet, "-itsoffset", "0.4", "-i", image, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono:d=6.4",
                            "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", prise], check=True)
            sonde = sonder(prise)
            temps = outil.lire_temps(prise, 5.0)
            self.assertAlmostEqual(temps[0], 0.4, delta=0.01)
            for cadence in (25, 30):
                with self.subTest(cadence=cadence):
                    _, ffmpeg = outil.rendre(prise, sonde, cadence, 5.0, os.path.join(d, f"rendu-{cadence}.mp4"))
                    self.assertEqual(ffmpeg["sorties"], 5 * cadence)
                    self.assertEqual(ffmpeg, outil.compter_images(temps, cadence, 5.0))


@unittest.skipIf(np is None, "numpy absent")
@unittest.skipUnless(OUTIL_PRESENT, SANS_OUTIL)
@unittest.skipUnless(FFMPEG, SANS_FFMPEG)
class TestOutilSurPriseFabriquee(unittest.TestCase):
    def test_commande_complete(self):
        with tempfile.TemporaryDirectory() as d:
            prise = fabriquer_prise(dossier=d, duree_sec=2.0, ips=30).chemin
            sortie = os.path.join(d, "mesure.json")
            r = subprocess.run([sys.executable, OUTIL, "--prise", prise, "--duree", "2", "--dossier", os.path.join(d, "rendus"), "--json", sortie],
                               capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            with open(sortie, encoding="utf-8") as f:
                mesure = json.load(f)
        self.assertEqual(mesure["version"], 1)
        self.assertEqual(mesure["sonde"]["cadenceNominale"], 30)
        self.assertFalse(mesure["prise"]["variable"])
        self.assertEqual([e["cadence"] for e in mesure["essais"]], [25, 30])
        a25, a30 = mesure["essais"]
        self.assertEqual((a25["entrees"], a25["sorties"], a25["sautees"], a25["doublees"]), (60, 50, 10, 0))
        self.assertEqual((a30["sorties"], a30["sautees"], a30["doublees"]), (60, 0, 0))
        for essai in mesure["essais"]:
            self.assertGreater(essai["octets"], 0)
            self.assertGreater(essai["secondesCalcul"], 0)
        self.assertNotIn(d, json.dumps(mesure), "aucun chemin dans le résultat")


if __name__ == "__main__":
    unittest.main()
