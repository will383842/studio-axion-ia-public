"""
Les trois choix de son (`parametres.profil`) : « clair », « naturel » (presque pas de traitement) et « aucun » (le son
tel quel, seulement mis au bon niveau). Sans FFmpeg, numpy ou le banc des coupes, les essais concernés sont SAUTÉS.
"""
import os
import unittest
from unittest import mock

from aligneur import media, son
from tests import test_profil_voix as clair  # module : ses essais ne sont pas relancés ici
from tests.test_profil_voix import AVEC_OUTILS, Base, SR, _cas, _voix

try:
    from aligneur import profils_son
except ImportError:  # avant le code : chaque essai échoue, un par un
    profils_son = None


def _tons(secondes: float = 6.0, amplitude: float = 0.05):
    import numpy as np

    t = np.arange(int(secondes * SR)) / SR
    return sum(amplitude * np.sin(2 * np.pi * f * t) for f in (60, 1000, 6000)).astype(np.float32)


def _amplitudes(signal) -> dict:
    """Amplitude de chaque ton, mesurée au milieu du son (les bords sont laissés de côté)."""
    import numpy as np

    x = np.asarray(signal, dtype=np.float64)[SR : SR * 5]
    t = np.arange(len(x)) / SR
    return {f: abs(np.dot(x, np.exp(-2j * np.pi * f * t))) * 2 / len(x) for f in (60, 1000, 6000)}


def _db_rapport(a: float, b: float) -> float:
    import numpy as np

    return float(20 * np.log10(a / b))


def _plage_large():
    """Deux niveaux nets, 18 dB d’écart, sans pic : loin du seuil de mesure (environ 13 dB sous le fort), où les deux mesureurs divergent."""
    import numpy as np

    t = np.arange(6 * SR) / SR
    ton = np.sin(2 * np.pi * 440 * t).astype(np.float32)
    return np.concatenate([0.1 * ton, 0.0125 * ton, 0.1 * ton, 0.0125 * ton])


class Table(unittest.TestCase):
    def test_les_trois_profils(self):
        self.assertEqual(profils_son.PROFILS_ENVOYES, ("clair", "naturel", "aucun"))
        self.assertEqual(profils_son.filtres_voix("clair"), [son.CHAINE_VOIX])
        self.assertEqual(profils_son.filtres_voix("aucun"), [])
        naturel = ",".join(profils_son.filtres_voix("naturel"))
        self.assertIn("highpass=f=80", naturel)
        self.assertIn("ratio=1.5", naturel)
        self.assertNotIn("equalizer", naturel)
        self.assertNotIn("deesser", naturel)
        for profil in profils_son.PROFILS_ENVOYES:
            self.assertTrue(all(profils_son.filtres_voix(profil)), profil)

    def test_dose_par_profil(self):
        for mesuree in (0.0, 0.40, 0.85):
            self.assertEqual(profils_son.dose_du_profil("clair", mesuree), mesuree)
            self.assertEqual(profils_son.dose_du_profil("naturel", mesuree), min(mesuree, 0.40))
            self.assertEqual(profils_son.dose_du_profil("aucun", mesuree), 0.0)

    def test_chaine_vide_sans_element_vide(self):
        mesure = {"input_i": "-23.1", "input_tp": "-3.2", "input_lra": "7.1", "input_thresh": "-33.5", "target_offset": "0.1"}
        for commande in (son.commande_mesure_loudnorm("in.wav", ""), son.commande_chaine_pro("in.wav", "out.flac", mesure=mesure, filtres=[])):
            filtre = commande[commande.index("-af") + 1]
            self.assertTrue(filtre.startswith("loudnorm="), filtre)
        self.assertEqual(son.filtre_chaine_pro(False, filtres=[]), "aresample=48000")


@unittest.skipUnless(AVEC_OUTILS, "numpy ou FFmpeg absent")
class Rendus(Base):
    def rendre(self, profil: str, entree: str, nom: str = "sortie.flac", cible: float = -14.0) -> dict:
        return son.chaine_claire(entree, self.p(nom), cible, profils_son.filtres_voix(profil))

    def test_aucun_ne_change_que_le_niveau(self):
        tons = _tons()
        self.rendre("aucun", self.wav("t.wav", tons), "a.flac")
        avant, apres = _amplitudes(tons), _amplitudes(son.lire_son(self.p("a.flac")))
        for f in (60, 6000):
            self.assertAlmostEqual(_db_rapport(apres[f], apres[1000]), _db_rapport(avant[f], avant[1000]), delta=0.5, msg=f)

    def test_naturel_ne_monte_pas_les_aigus_et_baisse_le_grave(self):
        tons = _tons()
        self.rendre("naturel", self.wav("t.wav", tons), "n.flac")
        avant, apres = _amplitudes(tons), _amplitudes(son.lire_son(self.p("n.flac")))
        self.assertLessEqual(_db_rapport(apres[6000], apres[1000]), _db_rapport(avant[6000], avant[1000]) + 0.5)
        self.assertLess(_db_rapport(apres[60], apres[1000]), _db_rapport(avant[60], avant[1000]) - 3)

    def test_plage_large_reste_lineaire(self):
        entree = self.wav("large.wav", _plage_large())
        for profil in ("naturel", "aucun"):
            m = self.rendre(profil, entree, f"{profil}.flac")
            self.assertGreater(m["lra"], son.PLAGE_LU, profil)
            self.assertEqual(m["mode"], "linear", profil)
            self.assertAlmostEqual(m["lufs"], -14.0, delta=0.5, msg=profil)

    def test_sans_pic_aucun_limiteur(self):
        import numpy as np

        t = np.arange(6 * SR) / SR
        m = self.rendre("aucun", self.wav("s.wav", (0.1 * np.sin(2 * np.pi * 440 * t)).astype(np.float32)))
        self.assertEqual((m["limiteDb"], m["tours"], m["mode"]), (0.0, 0, "linear"))
        self.assertAlmostEqual(m["lufs"], -14.0, delta=0.5)

    def test_trois_profils_au_bon_niveau_sur_le_banc(self):
        for i in range(1, 13):
            entree = _cas(f"cas-{i:02d}")
            for profil in profils_son.PROFILS_ENVOYES:
                with self.subTest(cas=i, profil=profil):
                    m = self.rendre(profil, entree)
                    self.assertAlmostEqual(m["lufs"], -14.0, delta=0.5)
                    self.assertLessEqual(m["crete"], -1.0)

    def test_duree_inchangee_dans_les_quatre_profils(self):
        x = _voix(3)
        entree = self.wav("v.wav", x)
        son.chaine_pro(entree, self.p("actuel.flac"))
        self.assertEqual(len(son.lire_son(self.p("actuel.flac"))), len(x))
        for profil in profils_son.PROFILS_ENVOYES:
            self.rendre(profil, entree, f"{profil}.flac")
            self.assertEqual(len(son.lire_son(self.p(f"{profil}.flac"))), len(x), profil)


class ExecutantProfils(Base):
    _executer = clair.Executant._executer
    CLES = clair.Executant.CLES

    def _bruit(self):
        import numpy as np

        return _voix(3) + np.random.default_rng(5).standard_normal(3 * SR).astype(np.float32) * 0.03

    def test_aucun_ne_lance_pas_le_nettoyeur_et_n_egalise_pas(self):
        import numpy as np

        signal = np.concatenate([self._bruit(), self._bruit() * 0.3, self._bruit()])
        gardes = [{"debutSec": 3 * i, "finSec": 3 * (i + 1)} for i in range(3)]
        charger = mock.Mock(side_effect=RuntimeError("ne doit pas être appelé"))
        with mock.patch.object(son, "debruiter_afftdn", side_effect=AssertionError("pas de secours non plus")):
            r = self._executer(self.wav("v.wav", signal), {"profil": "aucun", "gardes": gardes}, charger=charger)
        charger.assert_not_called()
        self.assertLessEqual(self.CLES, set(r))
        self.assertEqual((r["profil"], r["doseNettoyage"], r["debruitage"]), ("aucun", 0.0, "aucun"))
        self.assertEqual(r["gainsMorceaux"], {"min": 0.0, "max": 0.0})

    def test_naturel_dose_a_40_pour_cent_au_plus_avec_le_secours(self):
        with mock.patch.object(son, "melanger", wraps=son.melanger) as melange:
            r = self._executer(self.wav("v.wav", self._bruit()), {"profil": "naturel"})
        self.assertEqual((r["doseNettoyage"], r["debruitage"]), (0.40, "afftdn"))
        self.assertEqual(melange.call_args.args[2], 0.40)

    def test_son_tel_quel_du_chat_dans_chaque_profil(self):
        for profil in ("clair", "naturel", "aucun"):
            charger = mock.Mock(side_effect=RuntimeError("ne doit pas être appelé"))
            r = self._executer(self.wav("v.wav", self._bruit()), {"profil": profil, "voix": {"nettoyer": False}}, charger=charger)
            charger.assert_not_called()
            self.assertEqual((r["doseNettoyage"], r["debruitage"]), (0.0, "aucun"), profil)

    def test_moins_fort_dans_chaque_profil(self):
        entree = self.wav("v.wav", _voix(6))
        for profil in ("naturel", "aucun"):
            r = self._executer(entree, {"profil": profil, "voix": {"volume": "moins-fort"}})
            self.assertAlmostEqual(r["niveauLufs"], -15.0, delta=0.5, msg=profil)

    def test_profil_invente_refuse(self):
        for valeur in ("actuel", "doux", 3):
            with self.assertRaises(media.ErreurTravail) as c:
                self._executer(self.wav("v.wav", _voix(1)), {"profil": valeur})
            self.assertEqual((c.exception.code, c.exception.reessayable), ("refuse", False))


if __name__ == "__main__":
    unittest.main()
