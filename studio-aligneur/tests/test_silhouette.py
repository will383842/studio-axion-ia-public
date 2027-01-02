"""X-24a : calculs purs de la silhouette. Masques et images dessinés : aucune vraie prise, aucun modèle."""
import unittest

try:
    import cv2
    import numpy as np
except ImportError:  # saut propre
    cv2 = np = None

from aligneur import silhouette

H, L = 640, 360


def fond():
    gris = np.random.default_rng(1).integers(40, 200, (H, L)).astype("uint8")
    return cv2.cvtColor(cv2.GaussianBlur(gris, (0, 0), 1.5), cv2.COLOR_GRAY2BGR)


def texture():
    gris = np.random.default_rng(2).integers(60, 255, (H, L)).astype("uint8")
    return cv2.cvtColor(cv2.GaussianBlur(gris, (0, 0), 1.5), cv2.COLOR_GRAY2BGR)


def forme(dx=0):
    """Tête et torse nets."""
    m = np.zeros((H, L), "uint8")
    cv2.ellipse(m, (180 + dx, 220), (60, 80), 0, 0, 360, 1, -1)
    cv2.rectangle(m, (90 + dx, 290), (270 + dx, H - 1), 1, -1)
    return m.astype("float32")


def image_de(masque, dx=0):
    """La personne (texturée, qui se déplace avec elle) posée sur le fond."""
    peau = np.roll(texture(), dx, axis=1)
    return np.where(masque[..., None] >= 0.5, peau, fond())


def sequence(n=8, pas=3, changer=None):
    for i in range(n):
        m = forme(i * pas)
        image = image_de(m, i * pas)
        yield image, (changer(i, m) if changer else m)


def disque(x, y=320, r=35):
    m = np.zeros((H, L), "uint8")
    cv2.circle(m, (x, y), r, 1, -1)
    return m.astype("float32")


@unittest.skipIf(cv2 is None, "numpy / cv2 absents")
class TestMasqueBrut(unittest.TestCase):
    def test_personne_est_un_moins_le_fond(self):
        classes = [np.full((4, 5, 1), v, "float32") for v in (0.9, 0.02, 0.02, 0.02, 0.02, 0.02)]
        m = silhouette.personne_depuis_classes(classes)
        self.assertEqual(m.shape, (4, 5))
        np.testing.assert_allclose(m, 0.1, atol=1e-6)

    def test_image_reduite_a_720_puis_masque_agrandi(self):
        vues = []

        def classes(image):
            vues.append(image.shape)
            f = np.ones(image.shape[:2], "float32")
            f[:, : image.shape[1] // 2] = 0
            return [f, 1 - f]

        m = silhouette.masque_brut(np.zeros((1920, 1080, 3), "uint8"), classes)
        self.assertEqual(vues, [(1280, 720, 3)])
        self.assertEqual(m.shape, (1920, 1080))
        self.assertGreater(m[:, :500].mean(), 0.99)
        self.assertLess(m[:, 580:].mean(), 0.01)


@unittest.skipIf(cv2 is None, "numpy / cv2 absents")
class TestNotation(unittest.TestCase):
    def note(self, **kw):
        return silhouette.noter(sequence(**kw))

    def test_bon_masque_qui_bouge_de_3_px(self):
        r = self.note()
        self.assertTrue(r["bon"], r)
        self.assertEqual(r["raisons"], [])
        self.assertEqual(set(r["mesures"]), {"bordIncertainPct", "fuitePct", "instabiliteContourPct",
                                             "imagesSansPersonnePct", "plusieursPersonnes"})

    def test_trou_dans_l_epaule(self):
        def trou(i, m):
            if i % 2:
                cv2.circle(m, (110 + 3 * i, 330), 14, 0, -1)
            return m

        r = self.note(changer=trou)
        self.assertFalse(r["bon"])
        self.assertEqual(r["raisons"], ["contour-instable"])

    def test_halo_large(self):
        def halo(i, m):
            large = cv2.dilate(m, np.ones((31, 31), "uint8"))
            return np.where(m >= 0.5, 1.0, large * 0.45).astype("float32")

        r = self.note(changer=halo)
        self.assertEqual(r["raisons"], ["bord-incertain"])
        self.assertGreater(r["mesures"]["bordIncertainPct"], 2)

    def test_piece_detachee(self):
        r = self.note(changer=lambda i, m: np.maximum(m, disque(50, 80, 30)))
        self.assertEqual(r["raisons"], ["fuite"])

    def test_deux_personnes(self):
        r = self.note(changer=lambda i, m: np.maximum(m, disque(50, 120, 65)))
        self.assertTrue(r["mesures"]["plusieursPersonnes"])
        self.assertIn("plusieurs-personnes", r["raisons"])
        self.assertFalse(r["bon"])

    def test_personne_absente(self):
        r = self.note(changer=lambda i, m: np.zeros_like(m))
        self.assertIn("sans-personne", r["raisons"])
        self.assertEqual(r["mesures"]["imagesSansPersonnePct"], 100.0)

    def test_aucune_image_n_est_jamais_bonne(self):
        r = silhouette.noter([])
        self.assertFalse(r["bon"])
        self.assertEqual(r["raisons"], ["aucune-image"])


@unittest.skipIf(cv2 is None, "numpy / cv2 absents")
class TestMouvement(unittest.TestCase):
    def test_masque_ancien_deplace_avec_l_image(self):
        avant, apres = disque(100), disque(108)
        r = silhouette.suivre_mouvement(image_de(avant, 0), image_de(apres, 8), avant)
        self.assertIsNotNone(r)
        deplace, _ = r
        inter = np.logical_and(deplace >= 0.5, apres >= 0.5).sum()
        union = np.logical_or(deplace >= 0.5, apres >= 0.5).sum()
        self.assertGreater(inter / union, 0.9)

    def test_une_main_qui_traverse_ne_laisse_pas_de_trainee(self):
        positions = [50, 70, 90, 180, 300]
        image_avant = lisse = None
        for i, x in enumerate(positions):
            m = disque(x)
            image = image_de(m, x - positions[0])
            if lisse is not None:
                lisse = silhouette.lisser(m, silhouette.suivre_mouvement(image_avant, image, lisse))
                ancienne = (disque(positions[i - 1]) >= 0.5) & (m < 0.5)
                self.assertLess(float(lisse[ancienne].mean()), 0.05, x)
            else:
                lisse = m
            image_avant = image

    def test_grand_mouvement_sans_melange(self):
        a, b = image_de(forme(0)), np.roll(image_de(forme(0)), 90, axis=1)
        self.assertIsNone(silhouette.suivre_mouvement(a, b, forme(0)))

    def test_part_de_l_ancien_masque_40_pour_cent_au_plus(self):
        ancien, neuf = np.ones((4, 4), "float32"), np.zeros((4, 4), "float32")
        sur = np.ones((4, 4), bool)
        np.testing.assert_allclose(silhouette.lisser(neuf, (ancien, sur), part=0.9), 0.4, atol=1e-6)
        np.testing.assert_allclose(silhouette.lisser(neuf, (ancien, ~sur)), 0.0)
        np.testing.assert_allclose(silhouette.lisser(neuf, None), 0.0)


@unittest.skipIf(cv2 is None or not hasattr(cv2, "ximgproc"), "opencv-contrib absent")
class TestBord(unittest.TestCase):
    def test_bord_recale_sur_l_image_sans_toucher_au_reste(self):
        vrai = forme(0)
        image = np.where(vrai[..., None] >= 0.5, 220, 40).astype("uint8") * np.ones((1, 1, 3), "uint8")
        grossier = cv2.GaussianBlur(vrai, (0, 0), 4)  # bord mou, comme un petit modèle agrandi
        fin = silhouette.affiner_bord(image, grossier)
        self.assertEqual(fin.shape, grossier.shape)
        self.assertLess(np.abs(fin - vrai).mean(), np.abs(grossier - vrai).mean() * 0.9)
        mou = lambda m: ((m > 0.3) & (m < 0.7)).mean()
        self.assertLess(mou(fin), mou(grossier) * 0.25)
        loin = cv2.dilate(grossier, np.ones((41, 41), "uint8")) - cv2.erode(grossier, np.ones((41, 41), "uint8"))
        np.testing.assert_array_equal(fin[loin < 0.5], grossier[loin < 0.5])

    def test_masque_vide_inchange(self):
        vide = np.zeros((H, L), "float32")
        np.testing.assert_array_equal(silhouette.affiner_bord(fond(), vide), vide)


if __name__ == "__main__":
    unittest.main()
