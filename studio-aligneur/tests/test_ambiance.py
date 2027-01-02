"""C-09 : une peau déjà juste n'est pas retouchée ; les ambiances donnent le même teint quand une cible existe."""
import importlib.util
import shutil
import unittest

from aligneur.teint import DELTA_E_ATTEINT, _luma, delta_e00, regler_vers_cible

AVEC_FILTRE = all(importlib.util.find_spec(m) for m in ("numpy", "cv2")) and bool(shutil.which("ffmpeg"))

CIBLE = (60.0, 14.0, 20.0)
DEPART = {"gain": 1.12, "balance": [1.02, 1.0, 0.98], "decalagePeau": [1.5, -1.5], "peauY": 120.0}
# Deux étalonnages de synthèse : ce que chacun ajoute à la peau (L, a, b), comme le ferait une LUT.
INTERIEUR = (2.0, 2.5, 3.0)
EXTERIEUR = (-2.0, -2.0, -2.5)


def _clarte(luma):
    """Inverse de `_luma` : clarté du gris de valeur codée `luma`."""
    y = luma / 12.92 if luma <= 0.04045 else ((luma + 0.055) / 1.055) ** 2.4
    return 116 * y ** (1 / 3) - 16 if y > 0.008856 else 903.3 * y


def _rendu(prise, lut):
    """`mesurer` de synthèse : le gain agit sur la clarté, le décalage sur la teinte, puis l'étalonnage."""
    recus = []

    def mesurer(reglages):
        recus.append(reglages)
        clarte = _clarte(_luma(prise[0]) * reglages["gain"])
        return [clarte + lut[0], prise[1] + reglages["decalagePeau"][0] + lut[1], prise[2] + reglages["decalagePeau"][1] + lut[2]]

    return mesurer, recus


def _ecart(ecart_voulu):
    return lambda _reglages: [CIBLE[0] + ecart_voulu, CIBLE[1], CIBLE[2]]


class TestPeauDejaJuste(unittest.TestCase):
    def test_ecart_de_2_reglages_neutres(self):
        mesurer, recus = _rendu((62.0, 14.0, 20.0), (0.0, 0.0, 0.0))
        reglages, compte = regler_vers_cible(mesurer, DEPART, CIBLE, sauter_si_juste=True)
        self.assertEqual((reglages["gain"], reglages["decalagePeau"], reglages["balance"]), (1.0, [0.0, 0.0], DEPART["balance"]))
        self.assertEqual(len(recus), 1)
        self.assertIs(compte["corrige"], False)
        self.assertEqual((compte["cible"], compte["raison"], compte["tours"]), ("atteinte", None, 0))
        self.assertLessEqual(compte["deltaE00"], DELTA_E_ATTEINT)

    def test_ecart_de_6_la_correction_se_fait(self):
        mesurer, recus = _rendu((52.0, 14.0, 20.0), (0.0, 0.0, 0.0))
        self.assertGreater(delta_e00((52.0, 14.0, 20.0), CIBLE), 6)
        reglages, compte = regler_vers_cible(mesurer, DEPART, CIBLE, sauter_si_juste=True)
        self.assertNotIn("corrige", compte)
        self.assertLess(compte["deltaE00"], DELTA_E_ATTEINT)
        self.assertEqual(recus[1], DEPART)  # après l'essai neutre, le calcul d'avant, depuis son départ

    def test_sans_la_demande_rien_ne_change(self):
        mesurer, recus = _rendu((60.0, 14.0, 20.0), (0.0, 0.0, 0.0))
        _, compte = regler_vers_cible(mesurer, DEPART, CIBLE)
        self.assertEqual(recus[0], DEPART)
        self.assertNotIn("corrige", compte)

    def test_peau_brulee_dans_les_limites_reste_dite_trop_claire(self):
        reglages, compte = regler_vers_cible(_ecart(1.0), {**DEPART, "partBrulee": 0.2}, CIBLE, sauter_si_juste=True)
        self.assertEqual((compte["cible"], compte["raison"], compte["corrige"]), ("approchee", "trop-clair", False))
        self.assertNotIn("partBrulee", reglages)

    def test_peau_illisible_au_depart_aucune_decision(self):
        _, compte = regler_vers_cible(lambda _r: None, DEPART, CIBLE, sauter_si_juste=True)
        self.assertEqual(compte["raison"], "peau-illisible")


class TestAmbiances(unittest.TestCase):
    def test_deux_ambiances_meme_teint_avec_une_cible(self):
        prise = (55.0, 13.0, 18.0)
        sans_boucle = [_rendu(prise, lut)[0](DEPART) for lut in (INTERIEUR, EXTERIEUR)]
        self.assertGreater(delta_e00(*sans_boucle), DELTA_E_ATTEINT)  # sans la boucle, le teint saute
        sorties = []
        for lut in (INTERIEUR, EXTERIEUR):
            mesurer = _rendu(prise, lut)[0]
            reglages, _ = regler_vers_cible(mesurer, DEPART, CIBLE, sauter_si_juste=True)
            sorties.append(mesurer(reglages))
        self.assertLess(delta_e00(*sorties), DELTA_E_ATTEINT)


@unittest.skipUnless(AVEC_FILTRE, "numpy, opencv ou ffmpeg absent")
class TestIntensiteNulle(unittest.TestCase):
    def test_intensite_0_aucune_lut(self):
        from aligneur.image import filtre_lut

        self.assertEqual(filtre_lut("essai.cube", 0), filtre_lut(None, 0.4))
        self.assertNotIn("lut3d", filtre_lut("essai.cube", 0))


if __name__ == "__main__":
    unittest.main()
