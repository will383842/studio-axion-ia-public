"""C-04 : la courbe de lumière, sur des clartés fabriquées (aucune image, aucune vidéo)."""
import importlib.util
import unittest

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None


def serie(duree, f):
    t = [float(i) for i in range(duree)]
    return t, [float(f(x)) for x in t]


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestCourbe(unittest.TestCase):
    def setUp(self):
        from aligneur import lumiere_stable

        self.m = lumiere_stable

    def derive(self):
        return serie(61, lambda x: 100 * (1 + 0.15 * x / 60))

    def pente_et_bornes(self, courbe, duree):
        for cadence in (25, 30):
            gains = [self.m.gain_a(courbe, i / cadence) for i in range(duree * cadence + 1)]
            self.assertGreaterEqual(min(gains), 0.90 - 1e-9)
            self.assertLessEqual(max(gains), 1.10 + 1e-9)
            for a, b in zip(gains, gains[1:]):
                self.assertLessEqual(abs(b - a), 0.02 / cadence + 1e-6)

    def test_constantes(self):
        m = self.m
        self.assertEqual((m.PAS_SEC, m.FENETRE_SEC, m.LISSAGE_SEC), (1.0, 9.0, 5.0))
        self.assertEqual((m.SEUIL_VARIATION, m.CORRECTION_MAX, m.PENTE_MAX_PAR_SEC, m.SAUT, m.MESURES_MIN), (0.06, 0.10, 0.02, 0.25, 9))

    def test_la_derive_de_15_pour_cent_passe_sous_5(self):
        c = self.m.courbe_exposition(*self.derive())
        self.assertTrue(c["appliquee"])
        self.assertIsNone(c["raison"])
        self.assertGreater(c["variationAvant"], 0.10)
        self.assertLess(c["variationApres"], 0.05)
        self.pente_et_bornes(c, 60)

    def test_lumiere_fixe_avec_bruit_rien_ne_bouge(self):
        t, v = serie(60, lambda x: 100 + 2 * ((int(x) * 7) % 5 - 2) / 2)
        c = self.m.courbe_exposition(t, v)
        self.assertEqual((c["appliquee"], c["raison"]), (False, "stable"))
        self.assertTrue(all(self.m.gain_a(c, x / 25) == 1.0 for x in range(1500)))

    def test_une_mesure_isolee_fausse_ne_bouge_rien(self):
        t, v = serie(60, lambda x: 40 if x == 30 else 100)
        c = self.m.courbe_exposition(t, v)
        self.assertEqual((c["appliquee"], c["raison"], c["sauts"]), (False, "stable", []))

    def test_hochement_de_tete_pas_de_pompage(self):
        t, v = serie(60, lambda x: 105 if int(x) % 2 else 95)
        c = self.m.courbe_exposition(t, v)
        gains = [self.m.gain_a(c, x / 10) for x in range(590)]
        self.assertLessEqual(max(gains) - min(gains), 0.005)

    def test_hochement_et_derive_pas_de_marche(self):
        # ±5 % une seconde sur deux PLUS une dérive de 15 % : hors des bords, le hochement ne doit rien ajouter.
        t, droite = serie(61, lambda x: 100 + 0.25 * x)
        _, hochee = serie(61, lambda x: 100 + 0.25 * x + (5 if int(x) % 2 else -5))
        a, b = self.m.courbe_exposition(t, droite), self.m.courbe_exposition(t, hochee)
        self.assertTrue(a["appliquee"] and b["appliquee"])
        rapports = [b["gain"][i] / a["gain"][i] for i in range(7, 54)]
        # Seul reste l'écart de la médiane de la vidéo, le même partout : aucune marche d'une seconde à l'autre.
        self.assertLess(max(rapports) - min(rapports), 1e-9)

    def test_lampe_eteinte_saut_non_masque(self):
        t, v = serie(60, lambda x: 100 if x < 20 else 70)
        c = self.m.courbe_exposition(t, v)
        self.assertEqual((c["appliquee"], c["raison"]), (False, "saut"))
        self.assertEqual(len(c["sauts"]), 1)
        self.assertAlmostEqual(c["sauts"][0], 20, delta=1)
        self.assertTrue(all(g == 1.0 for g in c["gain"]))
        self.assertEqual(self.m.gain_a(c, 40.0), 1.0)
        self.assertEqual(self.m.sauts(t, v), c["sauts"])

    def test_trop_peu_de_mesures(self):
        c = self.m.courbe_exposition(*serie(8, lambda x: 100 + 5 * x))
        self.assertEqual((c["appliquee"], c["raison"]), (False, "trop-peu"))
        self.assertEqual(self.m.courbe_exposition([], [])["raison"], "trop-peu")

    def test_correction_bornee_a_10_pour_cent_et_pente_bornee(self):
        c = self.m.courbe_exposition(*serie(181, lambda x: 100 * (1 + 0.6 * x / 180)))
        self.assertTrue(c["appliquee"])
        self.assertAlmostEqual(min(c["gain"]), 0.90, places=3)
        self.assertAlmostEqual(max(c["gain"]), 1.10, places=3)
        self.pente_et_bornes(c, 180)

    def test_raccord_meme_instant_meme_gain_et_passe_relancee(self):
        a = self.m.courbe_exposition(*self.derive())
        b = self.m.courbe_exposition(*self.derive())
        self.assertEqual(a, b)
        # Fin de la tranche 0 (30 s) vue par une tranche, mise en route de la suivante : aucun état entre les deux.
        en_fin = [self.m.gain_a(a, i / 25) for i in range(740, 760)]
        apres = [self.m.gain_a(b, i / 25) for i in range(740, 760)]
        self.assertTrue(all(abs(x - y) < 1 / 255 for x, y in zip(en_fin, apres)))


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestMesuresSures(unittest.TestCase):
    BOITE = [0.4, 0.2, 0.2, 0.3]

    def lancer(self, trouve=lambda x: True, mains=()):
        from aligneur.lumiere_stable import mesures_sures

        t, v = serie(20, lambda x: 100 + x)
        tp = [i / 10 for i in range(200)]
        return mesures_sures(t, v, tp, [trouve(x) for x in tp], list(mains), [self.BOITE] * len(tp))

    def test_rien_a_retirer(self):
        t, v = self.lancer()
        self.assertEqual(len(t), 20)
        self.assertEqual(v[3], 103)

    def test_visage_perdu(self):
        t, v = self.lancer(trouve=lambda x: not 4.5 <= x <= 7.5)
        self.assertEqual([x for x in range(20) if x not in t], [5, 6, 7])
        self.assertEqual(len(t), len(v))

    def test_main_devant_le_visage(self):
        t, _ = self.lancer(mains=[{"t": 10.24, "x": 0.5, "y": 0.35}, {"t": 15.0, "x": 0.9, "y": 0.9}])
        self.assertEqual([x for x in range(20) if x not in t], [10])

    def test_clarte_illisible_retiree(self):
        from aligneur.lumiere_stable import mesures_sures

        t, v = mesures_sures([0.0, 1.0, 2.0], [100, None, float("nan")], [0.0, 1.0, 2.0], [1, 1, 1], [], [self.BOITE] * 3)
        self.assertEqual((t, v), ([0.0], [100.0]))


if __name__ == "__main__":
    unittest.main()
