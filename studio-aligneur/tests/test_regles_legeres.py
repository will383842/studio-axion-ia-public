"""X-39 : règles légères que le reste de la suite ne vérifie pas directement (numpy seul, aucun processus lancé).

Déjà couverts ailleurs, donc absents ici : les pauses remplies, le filtre de préparation, les commandes de son et la
reprise après redémarrage.
"""
import importlib.util
import math
import unittest

from aligneur import media

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
SR = 16000


class TestTranches(unittest.TestCase):
    def test_tranches_de_30_s_qui_couvrent_toute_la_duree(self):
        self.assertEqual(media.tranches(75.0), [(0.0, 30.0), (30.0, 30.0), (60.0, 15.0)])
        self.assertEqual(media.tranches(30.0), [(0.0, 30.0)])

    def test_pas_de_tranche_infime_et_jamais_de_liste_vide(self):
        self.assertEqual(media.tranches(30.0005), [(0.0, 30.0)])
        self.assertEqual(media.tranches(0.0), [(0.0, 0.04)])


class TestNatureCouleurs(unittest.TestCase):
    def test_le_transfert_passe_avant_les_primaires(self):
        self.assertEqual(media.nature_couleurs({"transfert": "arib-std-b67", "primaires": "bt2020"}), "hlg")
        self.assertEqual(media.nature_couleurs({"transfert": "smpte2084", "primaires": "bt2020"}), "pq")

    def test_ancienne_sonde_hdr_sans_transfert_lue_en_hlg(self):
        self.assertEqual(media.nature_couleurs({"hdr": True}), "hlg")

    def test_gamme_large_seule_et_sdr(self):
        self.assertEqual(media.nature_couleurs({"transfert": "bt2020-10", "primaires": "bt2020"}), "bt2020")
        self.assertEqual(media.nature_couleurs({"transfert": "bt709", "primaires": "bt709"}), "")
        self.assertEqual(media.nature_couleurs({}), "")


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestAnalyser(unittest.TestCase):
    def test_voyelle_tenue_voisee_et_stable_bruit_non_voise(self):
        import numpy as np

        from aligneur.hesitations import VOISEMENT_MIN, analyser

        t = np.arange(SR) / SR
        tenue = analyser(0.3 * np.sin(2 * math.pi * 160 * t), SR)
        self.assertGreater(float(np.median(tenue["voise"])), VOISEMENT_MIN)
        self.assertAlmostEqual(float(np.median(tenue["f0"])), 160, delta=3)
        bruit = analyser(np.random.default_rng(1).normal(0, 0.1, SR), SR)
        self.assertLess(float(np.median(bruit["voise"])), VOISEMENT_MIN)
        self.assertLess(float(np.median(tenue["flux"])), float(np.median(bruit["flux"])) / 2)

    def test_son_plus_court_qu_une_trame(self):
        import numpy as np

        from aligneur.hesitations import analyser

        a = analyser(np.zeros(100, np.float32), SR)
        self.assertEqual({k: len(v) for k, v in a.items()}, {"db": 0, "voise": 0, "f0": 0, "flux": 0})


if __name__ == "__main__":
    unittest.main()
