"""C-02a, second pas : le fond n'est plus assombri, la lumière reste sur le visage et le cou, luminance en BT.709.

Visage FABRIQUÉ (`visage_essai`) en 1080 × 1920 : le gain de `Passe.lumiere` se lit sur une image unie (gain global 1,
balance neutre, aucune haute lumière).
"""
import functools
import importlib.util
import unittest

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_CV2 = importlib.util.find_spec("cv2") is not None

LARGEUR, HAUTEUR = 1080, 1920
UNI = 0.4
LUMA_709 = (0.2126, 0.7152, 0.0722)


@functools.lru_cache(maxsize=None)
def _visage():
    """(points, instant 0) d'un visage fabriqué en 1080 × 1920."""
    from aligneur.image import Points
    from aligneur.visages import INDICES_POINTS
    from tests.visage_essai import fabriquer_prise

    p = fabriquer_prise(largeur=LARGEUR, hauteur=HAUTEUR, duree_sec=0.08)
    donnees = {"indices": INDICES_POINTS, "t": p.piste["t"], "points": p.piste["points"], "confiance": p.piste["trouve"]}
    P = Points(donnees, LARGEUR, HAUTEUR, 0)
    return P, P.a(0.0)


@functools.lru_cache(maxsize=None)
def _gain(cran: float = 1.0, gain_global: float = 1.0):
    """Gain réellement appliqué par `Passe.lumiere`, à la définition de l'image."""
    import numpy as np

    from aligneur.image import Passe

    P, pts = _visage()
    passe = Passe(P, {"gain": gain_global, "balance": [1.0, 1.0, 1.0]}, {"lumiere": cran}, (HAUTEUR, LARGEUR))
    sortie = passe.lumiere(np.full((HAUTEUR, LARGEUR, 3), UNI, np.float32), pts)
    return sortie[..., 1] / np.float32(UNI)


def _forme(marge: int = 0):
    """Ovale réuni au rectangle du cou, à la définition de l'image, élargi de `marge` pixels."""
    import cv2
    import numpy as np

    from aligneur.visages import OVALE

    P, pts = _visage()
    o = P.liste(pts, OVALE)
    cx, cy = o[:, 0].mean(), o[:, 1].mean()
    fw, fh = o[:, 0].max() - o[:, 0].min(), o[:, 1].max() - o[:, 1].min()
    m = np.zeros((HAUTEUR, LARGEUR), np.uint8)
    cv2.fillPoly(m, [np.round(o).astype(np.int32)], 1)
    cv2.rectangle(m, (int(cx - 0.3 * fw), int(cy)), (int(cx + 0.3 * fw), int(o[:, 1].max() + 0.35 * fh)), 1, -1)
    if marge:
        m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * marge + 1, 2 * marge + 1)))
    return m.astype(bool), (cx, cy, fw, fh, o)


class Luminance(unittest.TestCase):
    @unittest.skipUnless(AVEC_NUMPY, "numpy absent")
    def test_luminance_en_bt709(self):
        import numpy as np

        from aligneur.image import luminance

        np.testing.assert_allclose(luminance(np.eye(3, dtype=np.float32)), LUMA_709, rtol=1e-6)

    def test_une_seule_definition(self):
        import os

        dossier = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "aligneur")
        ou = []
        for nom in ("image", "couleurs", "peau", "dents", "teint", "apercu"):
            with open(os.path.join(dossier, f"{nom}.py"), encoding="utf-8") as f:
                ou += [nom for ligne in f if "0.7152" in ligne and "=" in ligne]
        self.assertEqual(ou, ["couleurs"])

    @unittest.skipUnless(AVEC_NUMPY, "numpy absent")
    def test_la_cible_suit_la_nouvelle_mesure(self):
        """118 (en BT.601) × Y709 / Y601 de la peau de référence fabriquée, une décimale."""
        import numpy as np

        from aligneur.image import CIBLE_VISAGE_Y
        from tests.visage_essai import fabriquer_prise, lab_vers_rgb

        peau = lab_vers_rgb(fabriquer_prise(carnation="moyenne", duree_sec=0.08).peau_lab)
        rapport = float(np.dot(peau, LUMA_709) / np.dot(peau, (0.299, 0.587, 0.114)))
        self.assertEqual(CIBLE_VISAGE_Y, round(118.0 * rapport, 1))


@unittest.skipUnless(AVEC_NUMPY and AVEC_CV2, "numpy ou OpenCV absent")
class LumiereSurLeVisageSeul(unittest.TestCase):
    def test_le_visage_fabrique_est_assez_grand(self):
        self.assertGreaterEqual(_forme()[1][3], 600)

    def test_hors_du_visage_et_du_cou_le_gain_local_vaut_1(self):
        import numpy as np

        dehors = ~_forme(marge=16)[0]
        for gain_global in (1.0, 1.2):
            with self.subTest(gain_global=gain_global):
                self.assertLessEqual(float(np.abs(_gain(1.0, gain_global)[dehors] / gain_global - 1).max()), 1e-6)

    def test_le_fond_n_est_jamais_assombri(self):
        self.assertGreaterEqual(float(_gain().min()), 1 - 1e-3)

    def test_sans_visage_le_gain_global_seul(self):
        import numpy as np

        from aligneur.image import Passe

        passe = Passe(None, {"gain": 1.1, "balance": [1.0, 1.0, 1.0]}, {}, (480, 270))
        sortie = passe.lumiere(np.full((480, 270, 3), UNI, np.float32), None)
        np.testing.assert_allclose(sortie, UNI * 1.1, rtol=1e-6)

    def test_le_visage_et_le_cou_sont_eclaires(self):
        gain = _gain()
        cx, cy, _, fh, o = _forme()[1]
        self.assertGreater(float(gain[int(cy), int(cx)]), 1.10)
        self.assertGreater(float(gain[int(o[:, 1].max() + 0.1 * fh), int(cx)]), 1.02)

    def test_fondu_sans_marche(self):
        import numpy as np

        gain = _gain()
        marche = max(float(np.abs(np.diff(gain, axis=0)).max()), float(np.abs(np.diff(gain, axis=1)).max()))
        self.assertLessEqual(marche, 0.005)


if __name__ == "__main__":
    unittest.main()
