"""C-07 : planche avant / après. Moments choisis (pur), puis vraie planche sur le visage dessiné."""
import importlib.util
import os
import re
import shutil
import subprocess
import tempfile
import unittest

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_CV2 = AVEC_NUMPY and importlib.util.find_spec("cv2") is not None
FFMPEG = shutil.which("ffmpeg") is not None


def _piste(bouches, mains=(), confiances=None, pas=0.5):
    return {"echantillons": [{"t": round(i * pas, 3), "bouche": b, "confiance": 1 if confiances is None else confiances[i]} for i, b in enumerate(bouches)],
            "mains": [{"t": t} for t in mains]}


class TestMoments(unittest.TestCase):
    def choisir(self, piste, duree=10.0, coupes=()):
        from aligneur.planche import choisir_moments

        return dict(choisir_moments(piste, duree, list(coupes), 25))

    def test_bouche_fermee_sourire_et_geste(self):
        bouches = [0.3] * 20
        bouches[4], bouches[10] = 0.0, 0.9
        m = self.choisir(_piste(bouches, mains=[8.0]))
        self.assertEqual(m, {"bouche-fermee": 2.0, "sourire": 5.0, "geste": 8.0})

    def test_sans_main_le_moment_le_plus_eloigne_des_deux_autres(self):
        bouches = [0.3] * 20
        bouches[2], bouches[6] = 0.0, 0.9
        self.assertEqual(self.choisir(_piste(bouches))["geste"], 9.5)

    def test_loin_d_une_coupe_et_deux_secondes_entre_deux(self):
        bouches = [0.3] * 20
        bouches[4], bouches[5], bouches[10] = 0.0, 0.9, 0.8
        m = self.choisir(_piste(bouches), coupes=[2.2])
        self.assertTrue(all(abs(t - 2.2) >= 0.5 for t in m.values()), m)
        instants = sorted(m.values())
        self.assertTrue(all(b - a >= 2.0 for a, b in zip(instants, instants[1:])), m)

    def test_visage_incertain_jamais_choisi(self):
        bouches = [0.3] * 20
        bouches[4] = 0.0
        confiances = [1] * 20
        confiances[4] = 0
        self.assertNotIn(2.0, self.choisir(_piste(bouches, confiances=confiances)).values())

    def test_un_seul_instant_exploitable_une_seule_image(self):
        self.assertEqual(len(self.choisir(_piste([0.1, 0.1], pas=0.4), duree=0.8)), 1)

    def test_pas_de_visage_aucun_moment(self):
        self.assertEqual(self.choisir(_piste([0.0] * 10, confiances=[0] * 10)), {})
        self.assertEqual(self.choisir(None), {})


class TestGrain(unittest.TestCase):
    def test_memes_filtres_que_la_composition(self):
        from aligneur.planche import force_grain, graphe_grain

        with open(os.path.join(os.path.dirname(__file__), "..", "..", "studio-rendu", "src", "composition", "ffmpeg.ts"), encoding="utf-8") as f:
            ts = f.read()
        graphe = graphe_grain(5, 1080, 1920)
        self.assertIn("noise=c0s=5:c0f=t+u,scale=1080:1920:flags=bicubic", graphe)
        self.assertIn("noise=c0s=${force}:c0f=t+u,scale=${taille.largeur}:${taille.hauteur}:flags=bicubic", ts)
        melange = re.search(r"blend=c0_mode=overlay:c1_expr=A:c2_expr=A:shortest=1", ts).group(0)
        self.assertIn(melange, graphe)
        self.assertEqual([force_grain(p) for p in (0, 2, 100)], [0, 5, 30])


NIVEAUX = [
    {"nom": "aucun", "retouche": {"lissage": 0, "mine": 0, "lumiere": 0, "cernesYeux": 0, "dents": 0}},
    {"nom": "naturel", "retouche": {"lissage": 1, "mine": 1, "lumiere": 1, "cernesYeux": 1, "dents": 1}},
]


@unittest.skipUnless(AVEC_CV2 and FFMPEG, "numpy / OpenCV / FFmpeg absents")
class PlancheReelle(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from tests.test_hauteur_utile import _ecrire_points
        from tests.visage_essai import fabriquer_prise

        cls.d = tempfile.mkdtemp(prefix="planche-")
        prise = fabriquer_prise(largeur=270, hauteur=480, duree_sec=6.0, derive=0.15, main=True, dossier=cls.d)
        cls.prise = prise.chemin
        cls.points = os.path.join(cls.d, "points.json.gz")
        _ecrire_points(cls.points, prise.piste)
        cls.piste = os.path.join(cls.d, "piste.json.gz")
        import gzip
        import json

        with gzip.open(cls.piste, "wt", encoding="utf-8") as f:
            json.dump({"echantillons": [{"t": t, "bouche": 0.0, "confiance": 1} for t in prise.piste["t"]], "mains": prise.piste["mains"]}, f)
        cube = os.path.join(cls.d, "look.cube")
        with open(cube, "w", encoding="utf-8") as f:
            f.write("LUT_3D_SIZE 2\n")
            for b in (0, 1):
                for v in (0, 1):
                    for r in (0, 1):
                        f.write(f"{r * 0.85:.3f} {v * 0.9:.3f} {b * 0.8:.3f}\n")
        cls.cube = cube

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def demander(self, parametres, source=None):
        from aligneur import image

        depots = {}
        base = tempfile.mkdtemp(dir=self.d)
        for nom in ("image", "grain-avec", "grain-sans", *(f"{m}-{n}" for m in ("bouche-fermee", "sourire", "geste") for n in ("aucun", "naturel"))):
            depots[nom] = os.path.join(base, nom + (".mp4" if nom == "image" else ".jpg"))
        commun = {"image": {}, "points": self.points, "piste": self.piste, "cles": {}}
        demande = {"source": source or self.prise, "depots": depots, "parametres": {**commun, **parametres}}
        return image.executer_image(demande, tempfile.mkdtemp(dir=self.d), lambda _p: None), depots

    def lire(self, chemin, filtre, t=0.0):
        import numpy as np

        r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", *(["-ss", f"{t:.3f}"] if t else []), "-i", chemin, "-frames:v", "1",
                            "-vf", filtre + ",format=rgb24", "-f", "rawvideo", "-"], capture_output=True, check=True)
        return np.frombuffer(r.stdout, np.uint8).reshape(1920, 1080, 3).astype(np.float32)

    def test_une_image_par_moment_et_par_niveau_avec_ses_zones(self):
        r, depots = self.demander({"etape": "planche", "niveaux": NIVEAUX})
        couples = {(i["moment"], i["niveau"]) for i in r["images"]}
        self.assertEqual(couples, {(m, n) for m in ("bouche-fermee", "sourire", "geste") for n in ("aucun", "naturel")})
        for i in r["images"]:
            self.assertTrue(os.path.getsize(depots[f"{i['moment']}-{i['niveau']}"]) > 0)
            for zone in (i["zones"]["yeux"], i["zones"]["bouche"]):
                self.assertTrue(0 <= zone["x"] <= 1 and 0 < zone["largeur"] <= 1 - zone["x"] + 1e-6, zone)
        self.assertIsNone(r["grain"])

    def test_la_planche_montre_la_video_lut_elan_et_echelle_compris(self):
        parametres = {"lut": {"adresse": self.cube, "intensite": 100}, "echelle": 0.5}
        _, sortie = self.demander({"etape": "passe", **parametres, "retouche": NIVEAUX[1]["retouche"]})
        r, depots = self.demander({"etape": "planche", "niveaux": [NIVEAUX[1]], **parametres})
        for i in r["images"]:
            planche = self.lire(depots[f"{i['moment']}-naturel"], "null")
            video = self.lire(sortie["image"], "scale=1080:1920:in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int", i["instantSec"])
            ecart = float(abs(planche.mean((0, 1)) - video.mean((0, 1))).max())
            self.assertLessEqual(ecart, 2.0, (i["moment"], ecart))

    def test_niveau_de_la_video_extrait_de_l_image_deja_faite(self):
        _, sortie = self.demander({"etape": "passe", "retouche": NIVEAUX[0]["retouche"]})
        r, depots = self.demander({"etape": "planche", "niveaux": NIVEAUX, "rendu": {"niveau": "naturel", "source": sortie["image"]}})
        i = next(x for x in r["images"] if x["niveau"] == "naturel")
        planche = self.lire(depots[f"{i['moment']}-naturel"], "null")
        video = self.lire(sortie["image"], "scale=1080:1920:in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int", i["instantSec"])
        self.assertLessEqual(float(abs(planche.mean((0, 1)) - video.mean((0, 1))).max()), 2.0)

    def test_chaque_image_a_son_elan(self):
        """Sans élan, le lissage dans le temps partirait de zéro et l'image ne serait pas celle de la vidéo."""
        from unittest import mock

        from aligneur import image

        traitees: dict = {}  # la passe elle-même en clé : un numéro d objet serait réemployé
        vrai = image.Passe.traiter

        def espion(passe, f, t, bouche):
            traitees[passe] = traitees.get(passe, 0) + 1
            return vrai(passe, f, t, bouche)

        with mock.patch.object(image.Passe, "traiter", espion):
            r, _ = self.demander({"etape": "planche", "niveaux": [NIVEAUX[1]]})
        attendues = sorted(min(image.PREROLL_IMAGES, int(round(i["instantSec"] * 25))) + 1 for i in r["images"])
        self.assertEqual(sorted(traitees.values())[-len(attendues):], attendues)

    def test_grain_avec_et_sans(self):
        r, depots = self.demander({"etape": "planche", "niveaux": [NIVEAUX[1]], "grain": {"pct": 4, "taillePx": 1.5}})
        self.assertEqual(r["grain"], {"avec": "grain-avec", "sans": "grain-sans"})
        avec, sans = (self.lire(depots[n], "null") for n in ("grain-avec", "grain-sans"))
        self.assertGreater(float(abs(avec - sans).mean()), 0.3)
        self.assertLess(float(abs(avec.mean((0, 1)) - sans.mean((0, 1))).max()), 3.0)

    def test_sans_visage_zero_image_zero_erreur(self):
        r, _ = self.demander({"etape": "planche", "niveaux": NIVEAUX, "piste": None})
        self.assertEqual((r["images"], r["raison"], r["grain"]), ([], "sans-visage", None))

    def test_niveaux_refuses(self):
        from aligneur.media import ErreurTravail

        for niveaux in (None, [], [{"nom": "a/b", "retouche": {}}], NIVEAUX * 2):
            with self.assertRaises(ErreurTravail):
                self.demander({"etape": "planche", "niveaux": niveaux})


if __name__ == "__main__":
    unittest.main()
