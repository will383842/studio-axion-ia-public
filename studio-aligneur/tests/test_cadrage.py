"""Vérif V2 (10/10) : étape « cadrage » de `/image` sur une prise PORTRAIT d'iPhone, avec un vrai FFmpeg.

Panne trouvée : quand `/visages` échoue (visage introuvable, panne), la chaîne calculait les plans pour une source
supposée 3840 × 2160 (paysage) ; le cadre (1216 × 2160) dépassait la prise portrait (1080 × 1920 ou 2160 × 3840) et
FFmpeg n'écrivait rien : le montage entier échouait, alors qu'un visage non suivi doit seulement donner un cadre centré.
"""
import gzip
import json
import os
import shutil
import subprocess
import tempfile
import unittest

from unittest import mock

from aligneur import image
from aligneur.image import executer_cadrage
from aligneur.media import sonder

FFMPEG = shutil.which("ffmpeg") is not None
# Plans rendus par la brique réalisation pour une source supposée 3840 × 2160 (visage non suivi, cadre centré).
PLANS_PAYSAGE = [
    {"debutSec": 0, "finSec": 1.4, "priseDebutSec": 0, "priseFinSec": 1.4, "cadre": {"x": 1312, "y": 0, "largeur": 1216, "hauteur": 2160}},
    {"debutSec": 1.4, "finSec": 2.8, "priseDebutSec": 1.6, "priseFinSec": 3, "cadre": {"x": 1392, "y": 96, "largeur": 1056, "hauteur": 1878}},
]


@unittest.skipUnless(FFMPEG, "FFmpeg absent")
class CadrageHorsSource(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp(prefix="cadrage-")
        self.prise = os.path.join(self.d, "prise.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=270x480:r=25:d=3", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", self.prise], check=True)

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def cadrer(self, source: str, parametres: dict) -> dict:
        travail = os.path.join(self.d, "travail")
        os.makedirs(travail, exist_ok=True)
        sortie = os.path.join(self.d, "sortie", "montage.mov")
        demande = {"idTravail": "t", "source": source, "depots": {"montage": sortie}, "parametres": {"etape": "cadrage", "plans": PLANS_PAYSAGE, "sortie": {"largeur": 270, "hauteur": 480}, **parametres}}
        r = executer_cadrage(demande, travail, lambda p: None)
        s = sonder(sortie)
        self.assertEqual((s["largeur"], s["hauteur"]), (270, 480))
        self.assertAlmostEqual(r["dureeSec"], 2.8, places=2)
        return r

    def test_prise_preparee_portrait(self):
        self.cadrer(self.prise, {"preparer": True, "bande": {"x": 0}})

    def test_passe_image_portrait(self):
        self.cadrer(self.prise, {"bande": {"x": 0}})

    # Cadence : message commun avec l'essai TypeScript (`tests/facecam-cadence.test.ts`), recopié en clair des deux côtés.
    MESSAGE_CONTRAT = '{"etape":"cadrage","imagesParSec":30}'

    def test_cadence_demandee_montage_controle_et_parametres_appliques(self):
        vu = []
        vrai = image.lire_images

        def espion(chemin, filtre, *args, **kwargs):
            vu.append(filtre)
            return vrai(chemin, filtre, *args, **kwargs)

        piste = os.path.join(self.d, "piste.json.gz")
        with gzip.open(piste, "wt", encoding="utf-8") as f:
            json.dump({"largeurSource": 270, "hauteurSource": 480, "echantillons": [{"t": t / 5, "boite": [0.3, 0.2, 0.4, 0.4]} for t in range(20)]}, f)
        with mock.patch.object(image, "lire_images", side_effect=espion):
            r = self.cadrer(self.prise, {"preparer": True, "bande": {"x": 0}, "piste": piste, **json.loads(self.MESSAGE_CONTRAT)})
        self.assertTrue(vu)
        self.assertTrue(all(f.startswith("fps=30:") for f in vu), vu)
        self.assertEqual(r["parametresAppliques"], {"imagesParSec": 30, "largeur": 270, "hauteur": 480, "preparer": True, "avecSon": False, "decor": False})
        self.assertEqual(sonder(os.path.join(self.d, "sortie", "montage.mov"))["cadenceNominale"], 30)

    def test_cadence_a_la_racine_seulement_reste_a_25(self):
        travail = os.path.join(self.d, "travail")
        os.makedirs(travail, exist_ok=True)
        sortie = os.path.join(self.d, "sortie", "montage.mov")
        demande = {"idTravail": "t", "source": self.prise, "imagesParSec": 30, "depots": {"montage": sortie}, "parametres": {"etape": "cadrage", "plans": PLANS_PAYSAGE, "sortie": {"largeur": 270, "hauteur": 480}}}
        r = executer_cadrage(demande, travail, lambda p: None)
        self.assertEqual(r["parametresAppliques"]["imagesParSec"], 25)
        self.assertEqual(sonder(sortie)["cadenceNominale"], 25)


@unittest.skipUnless(FFMPEG, "FFmpeg absent")
class SondeCadence(unittest.TestCase):
    def sonde(self, cadence: str) -> dict:
        with tempfile.TemporaryDirectory() as d:
            prise = os.path.join(d, "prise.mp4")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc2=s=128x72:r={cadence}:d=1", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", prise], check=True)
            return sonder(prise)

    def test_cadences_constantes(self):
        for cadence, nominale in (("24000/1001", 24), ("25", 25), ("30000/1001", 30), ("50", 50), ("60", 60)):
            s = self.sonde(cadence)
            self.assertEqual((s["cadenceNominale"], s["cadenceVariable"]), (nominale, False), cadence)
            self.assertAlmostEqual(s["cadenceMoyenne"], nominale, delta=0.1)

    def test_cadence_variable_et_illisible(self):
        from aligneur.media import cadences

        self.assertEqual(cadences({"avg_frame_rate": "27/1", "r_frame_rate": "120/1"}), {"cadenceMoyenne": 27.0, "cadenceNominale": 27, "cadenceVariable": True})
        self.assertEqual(cadences({"avg_frame_rate": "2997/100", "r_frame_rate": "30/1"})["cadenceNominale"], 30)
        self.assertEqual(cadences({"avg_frame_rate": "0/0"}), {"cadenceMoyenne": 0.0, "cadenceNominale": 0, "cadenceVariable": False})


if __name__ == "__main__":
    unittest.main()
