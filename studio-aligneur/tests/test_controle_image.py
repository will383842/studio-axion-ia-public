"""C-17 : netteté du visage (vidéo finie contre la prise) et visage présent. Images dessinées, jamais une personne."""
import importlib.util
import os
import shutil
import subprocess
import tempfile
import unittest

CV = importlib.util.find_spec("cv2") is not None and importlib.util.find_spec("numpy") is not None
FFMPEG = shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None

PLAN = {"debutSec": 0.0, "finSec": 6.0, "priseDebutSec": 0.0, "priseFinSec": 6.0, "cadre": {"x": 0, "y": 0, "largeur": 540, "hauteur": 960}}


def piste(trous=()):
    ech = [{"t": k / 5, "confiance": 0 if any(a <= k / 5 < b for a, b in trous) else 1, "boite": [0.15, 0.2, 0.7, 0.5]} for k in range(30)]
    return {"largeurSource": 540, "hauteurSource": 960, "echantillons": ech}


def motif(h=120, w=360):
    """Détails fins de synthèse, comme des cils : le flou les fait disparaître."""
    import cv2
    import numpy as np

    img = np.full((h, w), 0.6, np.float32)
    for x in range(20, w - 20, 40):
        cv2.ellipse(img, (x, h // 2), (14, 7), 0, 0, 360, 0.15, 2, cv2.LINE_AA)
        cv2.circle(img, (x, h // 2), 4, 0.05, -1, cv2.LINE_AA)
        for k in range(-12, 13, 4):
            cv2.line(img, (x + k, h // 2 - 8), (x + k + 2, h // 2 - 15), 0.2, 1, cv2.LINE_AA)
    return img


@unittest.skipUnless(CV, "OpenCV absent")
class TestNettete(unittest.TestCase):
    def perte(self, sigma, prise=None, finie=None):
        import cv2

        from aligneur.controle_image import perte

        prise = motif() if prise is None else prise
        finie = (motif() if not sigma else cv2.GaussianBlur(motif(), (0, 0), sigma)) if finie is None else finie
        return perte(prise, finie)

    def test_rien_ne_change(self):
        self.assertEqual(self.perte(0), 0.0)

    def test_contraste_et_clarte_ne_sont_pas_du_flou(self):
        self.assertLess(self.perte(0, finie=motif() * 1.15 + 0.03), 0.02)

    def test_le_flou_se_lit_et_croit(self):
        a, b, c = self.perte(0.5), self.perte(1.0), self.perte(2.0)
        self.assertLess(a, 0.10)
        self.assertTrue(0.10 < b <= 0.22, b)
        self.assertGreater(c, 0.20)

    def test_prise_floue_n_accuse_pas_le_montage(self):
        import cv2

        floue = cv2.GaussianBlur(motif(), (0, 0), 2)
        self.assertEqual(self.perte(0, prise=floue, finie=floue.copy()), 0.0)

    def test_grain_enleve_n_est_pas_un_flou(self):
        import numpy as np

        bruit = np.random.default_rng(1).normal(0, 0.01, motif().shape).astype(np.float32)
        self.assertLess(self.perte(0, prise=motif() + bruit, finie=motif()), 0.10)

    def test_zone_sans_contraste(self):
        import numpy as np

        from aligneur.controle_image import energie

        self.assertEqual(energie(np.full((80, 200), 0.5, np.float32)), 0.0)


class TestPresence(unittest.TestCase):
    def test_part_des_echantillons_par_plan(self):
        from aligneur.controle_image import presence

        self.assertEqual(presence([PLAN], piste()), [{"debutSec": 0.0, "pct": 100.0}])
        self.assertEqual(presence([PLAN], piste([(3.0, 4.2)])), [{"debutSec": 0.0, "pct": 80.0}])

    def test_absences_au_temps_du_montage(self):
        from aligneur.controle_image import absences

        # Deux coupes avant : la prise à 43 s tombe à 1 s du montage.
        plan = {**PLAN, "priseDebutSec": 42.0, "priseFinSec": 48.0}
        p = {"echantillons": [{"t": 42 + k / 5, "confiance": 0 if 5 <= k < 10 else 1} for k in range(30)]}
        self.assertEqual(absences([plan], p), [{"debutSec": 1.0, "finSec": 2.0}])


@unittest.skipUnless(CV and FFMPEG, "OpenCV ou FFmpeg absent")
class TestMesurer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import cv2
        import numpy as np

        cls.dossier = tempfile.mkdtemp(prefix="controle-image-")
        image = np.full((960, 540), 0.6, np.float32)
        image[300:420, 90:450] = motif()
        cls.chemins = {}
        for nom, sigma in (("prise", 0), ("floue", 2.0)):
            png = os.path.join(cls.dossier, f"{nom}.png")
            cv2.imwrite(png, ((cv2.GaussianBlur(image, (0, 0), sigma) if sigma else image) * 255).astype(np.uint8))
            cls.chemins[nom] = os.path.join(cls.dossier, f"{nom}.mp4")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-i", png, "-t", "6", "-r", "25", "-pix_fmt", "yuv420p", "-crf", "12", cls.chemins[nom]], check=True)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dossier, ignore_errors=True)

    def mesurer(self, finie, prise, p=None):
        from aligneur.controle_image import mesurer

        return mesurer(finie, [PLAN], p or piste(), prise, (540, 960), 25)

    def test_net_puis_flou(self):
        net = self.mesurer(self.chemins["prise"], self.chemins["prise"])
        self.assertLess(net["nettete"]["pertePct"], 10)
        self.assertEqual(net["nettete"]["images"], 12)
        self.assertEqual(net["presence"]["pct"], 100.0)
        self.assertGreater(self.mesurer(self.chemins["floue"], self.chemins["prise"])["nettete"]["pertePct"], 20)

    def test_prise_illisible_ne_donne_rien_et_ne_leve_pas(self):
        r = self.mesurer(self.chemins["prise"], os.path.join(self.dossier, "absente.mp4"))
        self.assertIsNone(r["nettete"])
        self.assertIsNotNone(r["presence"])


if __name__ == "__main__":
    unittest.main()
