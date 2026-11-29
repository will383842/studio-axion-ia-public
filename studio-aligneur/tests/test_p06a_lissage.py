"""P-06a : lissage de la peau RÉGLABLE (`parametres.lissagePeau`), défaut STRICTEMENT inchangé.

L'option est un nombre de 0 à 1 : ABSENTE (ou None) → facteur d'origine 0,5 ; 0 → aucun lissage ; 0,5 → exactement
l'actuel ; 1 → double du facteur (poids `k` borné à 1,0). Hors de 0 à 1, non numérique ou booléen → `ErreurTravail`
« refuse ». La valeur retenue n'est rendue dans le résultat que si l'option a été fournie.
"""
import importlib.util
import os
import tempfile
import unittest
from unittest import mock

from aligneur import image, media

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_CV2 = importlib.util.find_spec("cv2") is not None


class LectureDeLOption(unittest.TestCase):
    """Lecture et validation de `parametres.lissagePeau` (fonction pure, comme `images_par_sec`)."""

    def test_absente_ou_none_equivaut_a_l_absent(self):
        self.assertIsNone(image.lissage_peau({}))
        self.assertIsNone(image.lissage_peau({"parametres": {}}))
        self.assertIsNone(image.lissage_peau({"parametres": {"etape": "passe"}}))
        # None explicite n'est PAS une valeur invalide : il équivaut à l'absence.
        self.assertIsNone(image.lissage_peau({"parametres": {"lissagePeau": None}}))

    def test_valeurs_de_0_a_1_acceptees(self):
        for valeur, attendu in ((0, 0.0), (0.0, 0.0), (0.5, 0.5), (0.25, 0.25), (1, 1.0), (1.0, 1.0)):
            with self.subTest(valeur=valeur):
                self.assertEqual(image.lissage_peau({"parametres": {"lissagePeau": valeur}}), attendu)

    def test_valeurs_invalides_refusees(self):
        for valeur in (True, False, "0.5", "1", -0.1, 1.5, float("nan"), float("inf"), -float("inf"), [], {}):
            with self.subTest(valeur=valeur):
                with self.assertRaises(media.ErreurTravail) as c:
                    image.lissage_peau({"parametres": {"lissagePeau": valeur}})
                self.assertEqual(c.exception.code, "refuse", valeur)
                self.assertFalse(c.exception.reessayable, valeur)
                self.assertIn("lissagePeau", str(c.exception))


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class FacteurEtPoids(unittest.TestCase):
    """Le facteur par défaut (0,5) et le poids `k` du mélange lissé, plafonné à 1,0."""

    def test_absent_redonne_le_facteur_actuel(self):
        self.assertEqual(image.facteur_lissage_peau(None), 0.5)
        self.assertEqual(image.facteur_lissage_peau(0.5), 0.5)
        self.assertEqual(image.facteur_lissage_peau(0.0), 0.0)
        self.assertEqual(image.facteur_lissage_peau(1.0), 1.0)

    def test_0_supprime_le_melange_et_1_le_double(self):
        import numpy as np

        peau = np.ones((2, 2), np.float32)
        np.testing.assert_allclose(image.poids_lissage_peau(peau, 1.0, image.facteur_lissage_peau(None)), 0.5)
        np.testing.assert_allclose(image.poids_lissage_peau(peau, 1.0, image.facteur_lissage_peau(0.0)), 0.0)
        np.testing.assert_allclose(image.poids_lissage_peau(peau, 1.0, image.facteur_lissage_peau(1.0)), 1.0)

    def test_poids_suit_le_masque_de_la_peau(self):
        import numpy as np

        peau = np.array([[0.0, 0.5], [1.0, 0.25]], np.float32)
        np.testing.assert_allclose(image.poids_lissage_peau(peau, 1.0, 0.5), peau * 0.5)

    def test_poids_borne_a_1_au_cran_mine_plus(self):
        import numpy as np

        peau = np.ones((2, 2), np.float32)
        # Cran « plus » (mine = 1,4 → min(mine, 1,2) = 1,2) : sans plafond, k vaudrait 1,2.
        np.testing.assert_allclose(image.poids_lissage_peau(peau, 1.4, 1.0), 1.0)
        np.testing.assert_allclose(image.poids_lissage_peau(peau, 1.4, 0.5), 0.6)


# --------------------------------------------------------------------------------------------------------------------
# Câblage DANS `Passe.visage` : masques et boîte doublés, aucune image réelle ni FFmpeg.
# --------------------------------------------------------------------------------------------------------------------

def _image_motif(hauteur: int = 40, largeur: int = 40):
    """Colonnes alternées (0,3 / 0,7), grises : le lissage y réduit visiblement la variation."""
    import numpy as np

    colonnes = np.where(np.arange(largeur) % 2 == 0, 0.3, 0.7).astype(np.float32)
    return np.repeat(np.repeat(colonnes[None, :, None], hauteur, axis=0), 3, axis=2)


def _masques_doubles(forme, _P, _pts, _origine):
    """Masques factices : toute la zone est de la peau, aucun cerne / œil / bouche."""
    import numpy as np

    h, w = forme
    return {
        "peau": np.ones((h, w), np.float32),
        "cerne": np.zeros((h, w), np.float32),
        "yeux": np.zeros((h, w), np.float32),
        "bouche": np.zeros((h, w), np.float32),
        "taille": 120.0,
    }


def _variation(image_rgb) -> float:
    """Variation horizontale moyenne : plus le lissage est fort, plus elle baisse."""
    import numpy as np

    return float(np.abs(np.diff(image_rgb.mean(axis=2), axis=1)).mean())


@unittest.skipUnless(AVEC_NUMPY and AVEC_CV2, "numpy ou OpenCV absent")
class VisageSuitLeLissage(unittest.TestCase):
    """`Passe.visage` emploie bien la valeur reçue (et le défaut 0,5 quand elle est absente)."""

    def _sortie(self, lissage, crans=None, image_source=None):
        import numpy as np

        source = _image_motif() if image_source is None else image_source
        pts = np.zeros((1, 2), np.float32)
        passe = image.Passe(object(), {"decalagePeau": [0.0, 0.0]}, crans or {"mine": 1.0}, source.shape[:2], lissage)
        with mock.patch.object(image, "zone_visage", return_value=(0, source.shape[0], 0, source.shape[1])), \
                mock.patch.object(image, "masques_visage", side_effect=_masques_doubles):
            return passe.visage(source.copy(), pts, 0.0)

    def test_0_5_est_identique_a_l_absent(self):
        import numpy as np

        np.testing.assert_array_equal(self._sortie(None), self._sortie(0.5))

    def test_0_supprime_le_lissage_et_1_l_accentue(self):
        variation_absente = _variation(self._sortie(None))
        variation_0 = _variation(self._sortie(0.0))
        variation_1 = _variation(self._sortie(1.0))
        # 0 → aucun mélange : la variation d'origine est conservée ; 1 → plus lissé que le défaut.
        self.assertGreater(variation_0, variation_absente)
        self.assertLess(variation_1, variation_absente)

    def test_le_facteur_transmis_suit_l_option(self):
        import numpy as np

        facteurs = []
        original = image.poids_lissage_peau

        def poids_suivi(peau, mine, facteur):
            facteurs.append(facteur)
            return original(peau, mine, facteur)

        for valeur, attendu in ((None, 0.5), (0.0, 0.0), (0.5, 0.5), (1.0, 1.0)):
            with self.subTest(valeur=valeur):
                facteurs.clear()
                source = _image_motif()
                pts = np.zeros((1, 2), np.float32)
                passe = image.Passe(object(), {"decalagePeau": [0.0, 0.0]}, {"mine": 1.0}, source.shape[:2], valeur)
                with mock.patch.object(image, "zone_visage", return_value=(0, source.shape[0], 0, source.shape[1])), \
                        mock.patch.object(image, "masques_visage", side_effect=_masques_doubles), \
                        mock.patch.object(image, "poids_lissage_peau", side_effect=poids_suivi):
                    passe.visage(source.copy(), pts, 0.0)
                self.assertEqual(facteurs, [attendu])


# --------------------------------------------------------------------------------------------------------------------
# Câblage DANS `executer_passe` : résultat et valeur passée à `Passe`.
# --------------------------------------------------------------------------------------------------------------------

SONDE_PASSE = {
    "largeur": 1920, "hauteur": 1080, "duree": 1.0, "hdr": False, "rotation": 0,
    "transfert": "", "primaires": "", "matrice": "", "plage": "", "conversion": "", "son": True,
}

ESPIONS: list = []


class _PasseEspion:
    """Double de `Passe` : note la valeur de lissage reçue et ne traite aucune image."""

    def __init__(self, _P, _reglages, _crans, _forme, lissage_peau=None):
        self.precedente = None
        ESPIONS.append(lissage_peau)

    def traiter(self, img, _t, _bouche):
        return img


def _executer_passe_simulee(parametres: dict):
    """`executer_passe` sans FFmpeg : rend (résultat, valeurs de lissage reçues par `Passe`)."""
    ESPIONS.clear()
    commandes = []

    def faux_executer(cmd, entree=None, timeout=None):
        commandes.append(list(cmd))
        sortie = cmd[-1]
        if isinstance(sortie, str) and not sortie.startswith(("pipe:", "-")):
            os.makedirs(os.path.dirname(os.path.abspath(sortie)), exist_ok=True)
            with open(sortie, "wb"):
                pass
        return mock.Mock(stdout=b"", returncode=0)

    def faux_encodeur(chemin, largeur, hauteur, filtre, images_par_sec=media.IMAGES_PAR_SEC):
        with open(chemin, "wb"):
            pass
        faux = mock.Mock()
        faux.returncode = 0
        faux.wait.return_value = 0
        return faux

    def lire_images_vide(*_args, **_kwargs):
        return iter(())

    with tempfile.TemporaryDirectory(prefix="p06a-passe-") as dossier:
        demande = {
            "source": os.path.join(dossier, "prise.mov"),
            "depots": {"image": os.path.join(dossier, "sortie", "image-10bits.mp4")},
            "parametres": {"etape": "passe", "cles": {"image": "facecam/v/ver/image-10bits.mp4"}, **parametres},
        }
        with mock.patch.object(image, "sonder", return_value=SONDE_PASSE), \
                mock.patch.object(image, "lire_images", side_effect=lire_images_vide), \
                mock.patch.object(image, "Passe", side_effect=_PasseEspion), \
                mock.patch.object(image, "encodeur", side_effect=faux_encodeur), \
                mock.patch.object(image, "executer", side_effect=faux_executer), \
                mock.patch.object(image, "deposer_fichier", return_value=None), \
                mock.patch.object(image, "nettoyer_dossier", return_value=None):
            resultat = image.executer_passe(demande, dossier, lambda _p: None)
    return resultat, list(ESPIONS)


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class PasseExecuteeLissagePeau(unittest.TestCase):
    """La valeur retenue est rendue dans le résultat — seulement si fournie — et transmise à `Passe`."""

    def test_absente_ne_rend_aucune_cle_et_garde_le_defaut(self):
        resultat, valeurs = _executer_passe_simulee({})
        self.assertNotIn("lissagePeau", resultat)
        self.assertEqual(valeurs, [None])

    def test_none_equivaut_a_l_absent(self):
        resultat, valeurs = _executer_passe_simulee({"lissagePeau": None})
        self.assertNotIn("lissagePeau", resultat)
        self.assertEqual(valeurs, [None])

    def test_0_est_rendu_et_transmis(self):
        resultat, valeurs = _executer_passe_simulee({"lissagePeau": 0})
        self.assertIn("lissagePeau", resultat)
        self.assertEqual(resultat["lissagePeau"], 0.0)
        self.assertEqual(valeurs, [0.0])

    def test_0_5_est_rendu_et_transmis(self):
        resultat, valeurs = _executer_passe_simulee({"lissagePeau": 0.5})
        self.assertEqual(resultat["lissagePeau"], 0.5)
        self.assertEqual(valeurs, [0.5])

    def test_1_est_rendu_et_transmis(self):
        resultat, valeurs = _executer_passe_simulee({"lissagePeau": 1})
        self.assertEqual(resultat["lissagePeau"], 1.0)
        self.assertEqual(valeurs, [1.0])

    def test_valeur_invalide_refusee_avant_tout_travail(self):
        for valeur in (True, "0.5", -0.1, 1.5, float("nan")):
            with self.subTest(valeur=valeur):
                with self.assertRaises(media.ErreurTravail) as c:
                    image.executer_passe({"parametres": {"lissagePeau": valeur}}, tempfile.gettempdir(), lambda _p: None)
                self.assertEqual(c.exception.code, "refuse", valeur)


if __name__ == "__main__":
    unittest.main()
