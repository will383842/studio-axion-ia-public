"""
Contrôle des raccords du son (B-17) : clic, saut de volume, trou, mots collés, retard de la voix. Sons fabriqués ici ;
sans numpy ou sans FFmpeg les essais concernés sont SAUTÉS (un essai sauté n'est pas une preuve).
"""
import importlib.util
import os
import shutil
import tempfile
import unittest
from unittest import mock

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_OUTILS = AVEC_NUMPY and shutil.which("ffmpeg") and shutil.which("ffprobe")
SR = 48000


def _sinus(secondes: float, niveau_db: float = -20.0, hz: float = 1000.0):
    import numpy as np

    t = np.arange(int(round(secondes * SR))) / SR
    return (10 ** (niveau_db / 20) * np.sqrt(2) * np.sin(2 * np.pi * hz * t)).astype(np.float32)


def _parole(secondes: float, graine: int = 5, amplitude: float = 0.15):
    """Syllabes de durées irrégulières (bruit coloré) : une enveloppe qui se reconnaît d'une seule façon."""
    import numpy as np

    alea = np.random.default_rng(graine)
    n = int(secondes * SR)
    bruit = np.convolve(alea.standard_normal(n), np.ones(12) / 12, mode="same")
    bruit /= np.sqrt(np.mean(bruit**2))
    enveloppe = np.full(n, 0.01)
    d = 0
    while d < n:
        duree = int(alea.uniform(0.08, 0.3) * SR)
        enveloppe[d : d + duree] = np.hanning(len(enveloppe[d : d + duree])) * alea.uniform(0.5, 1.0)
        d += duree + int(alea.uniform(0.03, 0.2) * SR)
    return (amplitude * bruit * enveloppe).astype(np.float32)


def _niveau(x) -> float:
    import numpy as np

    return float(10 * np.log10(np.mean(np.asarray(x, dtype=np.float64) ** 2) + 1e-20))


def _defauts(signal, instant: float):
    from aligneur import raccords_son

    r = raccords_son.controler_raccords(signal, [instant], SR)
    return r[0]["defauts"] if r else []


def _hors_colle(signal, instant: float):
    """Un sinus continu va jusqu'à la coupe : « colle » est alors juste, et hors sujet pour le clic et le saut."""
    return [d for d in _defauts(signal, instant) if d != "colle"]


def _avec_blanc(x, instant: float, demi_sec: float):
    """Blanc (−40 dB, pas un silence numérique) de part et d'autre de l'instant."""
    import numpy as np

    x = x.copy()
    i, n = int(instant * SR), int(demi_sec * SR)
    x[i - n : i + n] *= np.float32(0.01)
    return x


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class Instants(unittest.TestCase):
    def test_temps_monte_sans_le_debut_ni_la_fin(self):
        from aligneur import raccords_son

        gardes = [{"debutSec": 1, "finSec": 3}, {"debutSec": 4, "finSec": 4}, {"debutSec": 5, "finSec": 6.5}, {"debutSec": 8, "finSec": 20}]
        self.assertEqual(raccords_son.instants_raccords(gardes, 10 * SR), [2.0, 3.5])

    def test_un_seul_passage_aucun_raccord(self):
        from aligneur import raccords_son

        self.assertEqual(raccords_son.instants_raccords([{"debutSec": 0, "finSec": 2}], 10 * SR), [])


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class Controle(unittest.TestCase):
    def test_echantillon_isole_au_raccord(self):
        x = _sinus(4, hz=150)
        x[2 * SR + 10] += 0.8
        self.assertEqual(_hors_colle(x, 2.0), ["clic"])

    def test_raccord_sain_absent(self):
        from aligneur import raccords_son

        self.assertEqual(raccords_son.controler_raccords(_avec_blanc(_sinus(4, hz=150), 2.0, 0.05), [2.0], SR), [])

    def test_une_consonne_n_est_pas_un_clic(self):
        import numpy as np

        x = np.zeros(4 * SR, dtype=np.float32)
        d, montee = int(2.005 * SR), int(0.003 * SR)
        n = int(0.05 * SR)
        enveloppe = np.minimum(1, np.arange(n) / montee)
        x[d : d + n] = (0.5 * enveloppe * np.random.default_rng(3).standard_normal(n) * 0.5).astype(np.float32)
        self.assertNotIn("clic", _defauts(x, 2.0))

    def test_saut_signale_puis_adouci(self):
        import numpy as np
        from aligneur import raccords_son

        x = np.concatenate([_sinus(2, -20), _sinus(2, -28)])
        self.assertEqual(_hors_colle(x, 2.0), ["saut"])
        y = raccords_son.adoucir_sauts(x, [2.0], SR)
        self.assertEqual(len(y), len(x))
        pres = int(0.01 * SR)
        self.assertLessEqual(abs(_niveau(y[2 * SR - pres : 2 * SR]) - _niveau(y[2 * SR : 2 * SR + pres])), 2.1)
        # Rendu à zéro en 1 s.
        np.testing.assert_array_equal(y[: SR], x[: SR])
        np.testing.assert_array_equal(y[3 * SR :], x[3 * SR :])
        self.assertNotIn("saut", _defauts(y, 2.0))

    def test_un_ecart_de_4_db_voulu_ne_change_rien(self):
        import numpy as np
        from aligneur import raccords_son

        x = np.concatenate([_sinus(2, -20), _sinus(2, -24)])
        self.assertEqual(_hors_colle(x, 2.0), [])
        np.testing.assert_array_equal(raccords_son.adoucir_sauts(x, [2.0], SR), x)

    def test_trou(self):
        x = _sinus(4)
        x[2 * SR - 480 : 2 * SR + 720] = 0
        self.assertIn("trou", _defauts(x, 2.0))

    def test_mots_colles(self):
        self.assertEqual(_defauts(_sinus(4), 2.0), ["colle"])
        self.assertEqual(_defauts(_avec_blanc(_sinus(4), 2.0, 0.02), 2.0), ["colle"])
        self.assertEqual(_defauts(_avec_blanc(_sinus(4), 2.0, 0.1), 2.0), [])


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class Decalage(unittest.TestCase):
    def test_voix_en_retard_mesuree_puis_recalee(self):
        import numpy as np
        from aligneur import raccords_son

        attendu = _parole(6)
        retard = int(0.08 * SR)
        monte = np.concatenate([np.zeros(retard, dtype=np.float32), attendu[:-retard]])
        d = raccords_son.decalage_sec(monte, attendu, SR)
        self.assertAlmostEqual(d, 0.08, delta=0.002)
        y = raccords_son.recaler(monte, d, SR)
        self.assertEqual(len(y), len(monte))
        self.assertLess(abs(raccords_son.decalage_sec(y, attendu, SR)), 0.01)

    def test_recaler_dans_les_deux_sens_meme_longueur(self):
        from aligneur import raccords_son

        x = _sinus(1)
        for d in (0.08, -0.08, 0.0):
            self.assertEqual(len(raccords_son.recaler(x, d, SR)), len(x))

    def test_le_ton_de_piece_ajoute_a_la_fin_est_fondu(self):
        import numpy as np
        from aligneur import raccords_son

        ton = np.full(SR, 0.5, dtype=np.float32)
        x = _sinus(1)
        x[-int(0.05 * SR) :] = 0  # comme après le fondu final
        ajout = raccords_son.recaler(x, 0.08, SR, ton)[-int(0.08 * SR) :]
        # Il part de zéro et y revient, sans marche.
        self.assertEqual((float(ajout[0]), float(ajout[-1])), (0.0, 0.0))
        self.assertLess(float(np.abs(np.diff(ajout)).max()), 0.001)
        self.assertGreater(float(ajout.max()), 0.4)

    def test_dans_le_doute_rien(self):
        import numpy as np
        from aligneur import raccords_son

        self.assertIsNone(raccords_son.decalage_sec(_parole(6, graine=1), _parole(6, graine=99), SR))
        self.assertIsNone(raccords_son.decalage_sec(np.zeros(SR, dtype=np.float32), _parole(1), SR))


GARDES = [{"debutSec": 0.0, "finSec": 2.0}, {"debutSec": 3.0, "finSec": 5.0}]
CLES = {"raccords", "raccordsCorriges", "decalageCorrigeMs"}


@unittest.skipUnless(AVEC_OUTILS, "numpy ou FFmpeg absent")
class RouteSon(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="raccords-")
        self.addCleanup(shutil.rmtree, self.dossier, ignore_errors=True)

    def _executer(self, signal, parametres: dict, debruiteur=None):
        """(résultat, son rendu)."""
        from aligneur import son

        source = son.ecrire_wav(os.path.join(self.dossier, "prise.wav"), signal)
        depot = os.path.join(self.dossier, "depot.flac")
        demande = {"source": source, "depots": {"son": depot}, "parametres": {"cles": {"son": "facecam/v/ver/son.flac"}, "normaliser": False, **parametres}}
        double = mock.Mock(side_effect=debruiteur or RuntimeError("absent"))
        if debruiteur is None:
            demande["parametres"].setdefault("voix", {"nettoyer": False})
        with mock.patch.object(son, "sonder", return_value={"son": True}), mock.patch.object(son, "nettoyer_dossier"), mock.patch.object(son, "debruiter_deepfilternet", double):
            resultat = son.executer_son(demande, self.dossier, lambda _p: None)
        return resultat, son.lire_son(depot)

    def _prise_avec_clic(self):
        x = _sinus(6, -23, hz=150)
        # À 1 ms du raccord : le fondu de 15 ms le laisse dépasser, celui de 25 ms le ramène sous le seuil.
        x[2 * SR - 48] += 0.25
        return x

    def test_un_clic_traverse_sans_le_reglage_et_disparait_avec(self):
        sans, son_sans = self._executer(self._prise_avec_clic(), {"gardes": GARDES})
        self.assertFalse(CLES & set(sans))
        self.assertIn("clic", _defauts(son_sans, 2.0))
        avec, son_avec = self._executer(self._prise_avec_clic(), {"gardes": GARDES, "controleRaccords": True})
        self.assertNotIn("clic", _defauts(son_avec, 2.0))
        self.assertEqual(avec["raccordsCorriges"], 1)
        self.assertNotIn("clic", [d for r in avec["raccords"] for d in r["defauts"]])
        self.assertEqual(len(son_avec), len(son_sans))
        self.assertEqual(avec["dureeSec"], sans["dureeSec"])
        self.assertNotIn("decalageCorrigeMs", avec)

    def test_un_debruiteur_en_retard_est_recale(self):
        import numpy as np
        from aligneur import raccords_son, son

        retard = int(0.08 * SR)

        def en_retard(signal, *_a):
            return np.concatenate([np.zeros(retard, dtype=np.float32), signal[:-retard]])

        prise = _parole(6)
        resultat, rendu = self._executer(prise, {"gardes": GARDES, "controleRaccords": True}, en_retard)
        self.assertEqual(resultat["decalageCorrigeMs"], 80)
        attendu = son.monter(son.lire_son(os.path.join(self.dossier, "prise.wav")), GARDES)
        self.assertEqual(len(rendu), len(attendu))
        self.assertLess(abs(raccords_son.decalage_sec(rendu, attendu, SR)), 0.01)

    def test_un_seul_passage_son_identique(self):
        import numpy as np

        gardes = [{"debutSec": 0.0, "finSec": 4.0}]
        _sans, a = self._executer(_parole(6), {"gardes": gardes})
        avec, b = self._executer(_parole(6), {"gardes": gardes, "controleRaccords": True})
        np.testing.assert_array_equal(a, b)
        self.assertEqual((avec["raccords"], avec["raccordsCorriges"]), ([], 0))

    def test_eteint_meme_son(self):
        import numpy as np

        a_, a = self._executer(self._prise_avec_clic(), {"gardes": GARDES})
        b_, b = self._executer(self._prise_avec_clic(), {"gardes": GARDES, "controleRaccords": False})
        np.testing.assert_array_equal(a, b)
        self.assertEqual(a_, b_)

    def test_une_erreur_du_controle_livre_le_son_d_aujourd_hui(self):
        import numpy as np
        from aligneur import raccords_son

        _sans, a = self._executer(self._prise_avec_clic(), {"gardes": GARDES})
        with mock.patch.object(raccords_son, "controler_raccords", side_effect=ValueError("secret")), mock.patch("sys.stderr") as journal:
            avec, b = self._executer(self._prise_avec_clic(), {"gardes": GARDES, "controleRaccords": True})
        np.testing.assert_array_equal(a, b)
        self.assertFalse(CLES & set(avec))
        ecrit = "".join(str(c.args[0]) for c in journal.write.call_args_list)
        self.assertIn("ValueError", ecrit)
        self.assertNotIn("secret", ecrit)

    def test_une_longueur_changee_garde_la_version_non_corrigee(self):
        import numpy as np
        from aligneur import raccords_son

        _sans, a = self._executer(self._prise_avec_clic(), {"gardes": GARDES})
        with mock.patch.object(raccords_son, "adoucir_sauts", side_effect=lambda s, *_a: s[:-10]), mock.patch("sys.stderr") as journal:
            avec, b = self._executer(self._prise_avec_clic(), {"gardes": GARDES, "controleRaccords": True})
        np.testing.assert_array_equal(a, b)
        self.assertEqual(avec["raccordsCorriges"], 0)
        self.assertIn("longueur", "".join(str(c.args[0]) for c in journal.write.call_args_list))


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class Monter(unittest.TestCase):
    def test_un_trou_recoit_le_ton_de_piece(self):
        import numpy as np
        from aligneur import raccords_son, son

        x = _sinus(6, -23, hz=150)
        x[2 * SR - int(0.05 * SR) : 2 * SR] = 0
        ton = (0.001 * np.random.default_rng(2).standard_normal(SR)).astype(np.float32)
        monte = son.monter(x, GARDES, ton)
        self.assertTrue(raccords_son.plages_muettes(monte, 2.0, SR))
        corrige, _instants, avant, _d = son.corriger_raccords(x, x, GARDES, ton, son.FONDU_FIN_SEC, [], monte)
        self.assertIn("trou", avant[0]["defauts"])
        self.assertEqual(raccords_son.plages_muettes(corrige, 2.0, SR), [])
        self.assertEqual(len(corrige), len(monte))

    def test_fondu_large_meme_longueur_et_sans_fondus_au_bit_pres(self):
        import numpy as np
        from aligneur import son

        x = np.ones(6 * SR, dtype=np.float32)
        a = son.monter(x, GARDES)
        b = son.monter(x, GARDES, fondus={0: 0.025})
        np.testing.assert_array_equal(a, son.monter(x, GARDES, fondus=None))
        self.assertEqual(len(a), len(b))
        i = 2 * SR - int(0.020 * SR)
        self.assertEqual(float(a[i]), 1.0)
        self.assertLess(float(b[i]), 1.0)

    def test_passage_trop_court_garde_15_ms(self):
        import numpy as np
        from aligneur import son

        x = np.ones(SR, dtype=np.float32)
        gardes = [{"debutSec": 0.0, "finSec": 0.04}, {"debutSec": 0.5, "finSec": 0.54}]
        np.testing.assert_array_equal(son.monter(x, gardes, fondus={0: 0.025}), son.monter(x, gardes))


class EtapeSynchroLivree(unittest.TestCase):
    """`/image`, étape `synchro-livree` : la vidéo FINIE comparée à la prise, sans rien décoder de l'image."""

    def _lancer(self, parametres, mesure=None):
        from aligneur import image

        dossier = tempfile.mkdtemp(prefix="synchro-")
        self.addCleanup(shutil.rmtree, dossier, ignore_errors=True)
        demande = {"source": "finie.mp4", "parametres": {"etape": "synchro-livree", **parametres}}
        with mock.patch.object(image, "decalage_synchro", return_value=mesure) as m, mock.patch.object(image, "executer_passe", side_effect=AssertionError):
            r = image.executer_image(demande, dossier, lambda p: None)
        return r, m

    def test_rend_la_forme_de_decalage_synchro(self):
        plans = [{"debutSec": 0, "finSec": 4, "priseDebutSec": 1}]
        mesure = {"images": 2, "ms": 80}
        r, m = self._lancer({"prise": "prise.mov", "plans": plans, "imagesParSec": 30}, mesure)
        self.assertEqual(r, {"synchro": mesure})
        m.assert_called_once_with("finie.mp4", plans, "prise.mov", 30)

    def test_non_mesuree(self):
        self.assertEqual(self._lancer({"prise": "p", "plans": []})[0], {"synchro": None})

    def test_sans_prise_ou_sans_plans_refusee(self):
        from aligneur.media import ErreurTravail

        for parametres in ({"plans": []}, {"prise": "p"}):
            with self.assertRaises(ErreurTravail):
                self._lancer(parametres)


