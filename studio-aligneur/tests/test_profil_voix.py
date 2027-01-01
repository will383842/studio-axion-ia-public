"""
Profil de son `clair` (`/son`, `parametres.profil`) : bon canal, nettoyage dosé, morceaux au même niveau, −14 LUFS en
mode linéaire. Sons fabriqués ici ou pris dans le banc des coupes (`tests/fixtures/banc-coupes/`) ; sans FFmpeg, sans
numpy ou sans le banc, les essais concernés sont SAUTÉS (un essai sauté n'est pas une preuve).
"""
import importlib.util
import os
import shutil
import tempfile
import unittest
from unittest import mock

from aligneur import media, son

AVEC_OUTILS = importlib.util.find_spec("numpy") is not None and shutil.which("ffmpeg") and shutil.which("ffprobe")
BANC = os.path.join(os.path.dirname(__file__), "..", "..", "tests", "fixtures", "banc-coupes")
SR = son.FREQUENCE if hasattr(son, "FREQUENCE") else 48000


def _cas(nom: str) -> str:
    chemin = os.path.join(BANC, f"{nom}.flac")
    if not os.path.exists(chemin):
        raise unittest.SkipTest("banc des coupes absent de cette branche")
    return chemin


def _voix(secondes: float, amplitude: float = 0.2, graine: int = 7):
    """Bruit coloré découpé en « syllabes » : assez proche d'une voix pour la chaîne et les niveaux."""
    import numpy as np

    n = int(secondes * SR)
    bruit = np.convolve(np.random.default_rng(graine).standard_normal(n), np.ones(12) / 12, mode="same")
    bruit /= np.sqrt(np.mean(bruit**2))
    enveloppe = 0.6 + 0.4 * np.sin(2 * np.pi * 4 * np.arange(n) / SR)
    return (amplitude * bruit * enveloppe).astype(np.float32)


def _zeros(secondes: float):
    import numpy as np

    return np.zeros(int(secondes * SR), dtype=np.float32)


def _niveau_db(signal) -> float:
    import numpy as np

    return float(10 * np.log10(np.mean(np.asarray(signal, dtype=np.float64) ** 2) + 1e-20))


@unittest.skipUnless(AVEC_OUTILS, "numpy ou FFmpeg absent")
class Base(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="profil-voix-")
        self.addCleanup(shutil.rmtree, self.dossier, ignore_errors=True)

    def p(self, nom: str) -> str:
        return os.path.join(self.dossier, nom)

    def wav(self, nom: str, signal) -> str:
        return son.ecrire_wav(self.p(nom), signal)

    def stereo(self, nom: str, gauche, droite) -> str:
        import numpy as np

        entrelace = np.stack([gauche, droite], axis=1).astype(np.float32)
        media.executer(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0", "-c:a", "pcm_f32le", self.p(nom)], entree=entrelace.tobytes())
        return self.p(nom)

    def claire(self, entree: str, nom: str = "sortie.flac", cible: float = -14.0) -> dict:
        return son.chaine_claire(entree, self.p(nom), cible)


class MiseAuNiveau(Base):
    def test_lineaire_et_au_bon_niveau_sur_le_banc(self):
        for nom in ("cas-01", "cas-05", "cas-09"):
            with self.subTest(nom):
                m = self.claire(_cas(nom), f"{nom}.flac")
                self.assertEqual(m["mode"], "linear")
                self.assertAlmostEqual(m["lufs"], -14.0, delta=0.5)
                self.assertLessEqual(m["crete"], -1.5)
                self.assertLessEqual(m["tours"], son.RECHERCHES_MAX)
                self.assertGreaterEqual(m["limiteDb"], 0.0)

    def test_plage_large_sans_pic_reste_lineaire(self):
        import numpy as np

        morceaux = [_voix(6, 0.1, 1), _voix(6, 0.01, 2), _voix(6, 0.1, 3), _voix(6, 0.01, 4)]
        m = self.claire(self.wav("large.wav", np.concatenate(morceaux)))
        self.assertGreater(m["lra"], son.PLAGE_LU)
        self.assertEqual(m["mode"], "linear")

    def test_deux_volumes_d_entree_sortent_pareils(self):
        import numpy as np

        x = son.lire_son(_cas("cas-01"))
        origine = son.mesurer_ebur128(_cas("cas-01"))["lufs"]
        sorties = []
        for i, vise in enumerate((-33.0, -18.0)):
            y = (x * 10 ** ((vise - origine) / 20)).astype(np.float32)
            sorties.append(self.claire(self.wav(f"{i}.wav", y), f"{i}.flac"))
        self.assertAlmostEqual(sorties[0]["lufs"], sorties[1]["lufs"], delta=0.5)
        self.assertAlmostEqual(sorties[0]["lra"], sorties[1]["lra"], delta=0.3)
        self.assertAlmostEqual(sorties[0]["niveauAvantLufs"], -33.0, delta=0.5)
        self.assertTrue(np.isfinite(sorties[0]["limiteDb"]))

    def test_la_compression_travaille_pareil_quel_que_soit_le_volume(self):
        import numpy as np

        x = np.concatenate([_voix(6, 0.1, 1), _voix(6, 0.02, 2), _voix(6, 0.1, 3), _voix(6, 0.02, 4)])
        sorties = [self.claire(self.wav(f"{i}.wav", x * k), f"{i}.flac") for i, k in enumerate((0.2, 1.2))]
        self.assertAlmostEqual(sorties[0]["lra"], sorties[1]["lra"], delta=0.3)
        self.assertAlmostEqual(sorties[0]["lufs"], sorties[1]["lufs"], delta=0.5)

    def test_un_son_tres_regulier_reste_lineaire(self):
        import numpy as np

        t = np.arange(6 * SR) / SR
        m = self.claire(self.wav("s.wav", (0.1 * np.sin(2 * np.pi * 440 * t)).astype(np.float32)))
        self.assertEqual(m["mode"], "linear")

    def test_plus_fort_change_la_cible_seulement(self):
        entree = self.wav("v.wav", _voix(8, 0.05))
        m = self.claire(entree, "fort.flac", son.CIBLES_VOLUME["plus-fort"])
        self.assertAlmostEqual(m["lufs"], -13.0, delta=0.5)

    def test_le_son_ne_se_decale_ni_ne_change_de_longueur(self):
        import numpy as np

        x = np.concatenate([_zeros(0.5), _voix(2, 0.2), _zeros(0.5), _voix(2, 0.2), _zeros(0.5)])
        self.claire(self.wav("v.wav", x), "v.flac")
        y = son.lire_son(self.p("v.flac"))
        self.assertEqual(len(y), len(x))
        c = [float(np.dot(x[200:-200], np.roll(y, -k)[200:-200])) for k in range(-100, 101)]
        self.assertLessEqual(abs(int(np.argmax(c)) - 100), 1)

    def test_mode_lu_dans_le_compte_rendu(self):
        self.assertEqual(son.mode_niveau('{\n"input_i" : "-20",\n"normalization_type" : "linear"\n}'), "linear")
        self.assertEqual(son.mode_niveau('{\n"normalization_type" : "Dynamic"\n}'), "dynamic")
        self.assertEqual(son.mode_niveau("rien"), "dynamic")


class DeuxCanaux(Base):
    def test_canal_utile(self):
        voix, muet = _voix(3), _zeros(3)
        self.assertEqual(son.canal_utile(voix, muet), "gauche")
        self.assertEqual(son.canal_utile(muet, voix), "droite")
        self.assertEqual(son.canal_utile(voix, voix * 0.5), "les-deux")
        self.assertEqual(son.canal_utile(voix, voix * 0.2), "gauche")  # 14 dB
        self.assertEqual(son.canal_utile(muet, muet), "les-deux")

    def test_un_canal_muet_ne_baisse_plus_la_voix(self):
        voix = _voix(3)
        chemin = self.stereo("s.wav", voix, _zeros(3))
        # Le constat : le mélange d’aujourd’hui perd du niveau (3 dB en virgule flottante) et garde le souffle du canal muet.
        self.assertLess(_niveau_db(son.lire_son(chemin)), _niveau_db(voix) - 2.5)
        signal, canal = son.lire_son_utile(chemin)
        self.assertEqual(canal, "gauche")
        self.assertEqual(len(signal), len(voix))
        self.assertAlmostEqual(_niveau_db(signal), _niveau_db(voix), delta=0.1)

    def test_deux_canaux_egaux_ou_un_seul_rien_ne_change(self):
        import numpy as np

        voix = _voix(2)
        for chemin in (self.stereo("s.wav", voix, voix * 0.7), self.wav("m.wav", voix)):
            signal, canal = son.lire_son_utile(chemin)
            self.assertEqual(canal, "les-deux")
            np.testing.assert_array_equal(signal, son.lire_son(chemin))


class Nettoyage(Base):
    def test_dose_selon_l_ecart_voix_fond(self):
        import numpy as np

        rng = np.random.default_rng(3)

        def avec_fond(ecart_db: float):
            x = np.concatenate([_voix(2), _zeros(1), _voix(2), _zeros(1)])
            bruit = rng.standard_normal(len(x)).astype(np.float32) * float(0.2 * 10 ** (-ecart_db / 20))
            return x + bruit

        for ecart, attendue in ((50, 0.0), (32, 0.40), (15, 0.85)):
            dose, mesure = son.dose_nettoyage(avec_fond(ecart))
            self.assertEqual(dose, attendue, (ecart, mesure))

    def test_silence_numerique_pas_pris_pour_un_fond(self):
        import numpy as np

        rng = np.random.default_rng(3)
        x = np.concatenate([_voix(2), _zeros(1), _voix(2)])
        x = x + rng.standard_normal(len(x)).astype(np.float32) * 0.03
        troue = np.concatenate([x[: 2 * SR], _zeros(2), x[2 * SR :]])
        self.assertEqual(son.dose_nettoyage(troue)[0], son.dose_nettoyage(x)[0])
        self.assertGreater(son.dose_nettoyage(x)[0], 0.0)

    def test_voix_tres_bruitee_avec_des_blancs_a_zero_reste_nettoyee(self):
        # Une porte de bruit met les blancs à zéro (3 blancs, 16 %) alors que la voix, elle, baigne dans le bruit.
        import numpy as np

        rng = np.random.default_rng(3)
        voix = _voix(6)
        voix = voix + rng.standard_normal(len(voix)).astype(np.float32) * 0.06
        z = _zeros(0.4)
        x = np.concatenate([voix[: 2 * SR], z, voix[2 * SR : 4 * SR], z, voix[4 * SR :], z])
        self.assertTrue(son._silences_numeriques(son._sonores(son._pas(x))))
        dose, ecart = son.dose_nettoyage(x)
        self.assertEqual(dose, 0.85, ecart)
        self.assertLess(ecart, son.ECART_SANS_BRUIT_DB)

    def test_blancs_a_zero_le_raccourci_demande_15_db(self):
        import numpy as np

        # Deux niveaux constants : l'écart hors zéros est exactement celui qu'on fabrique.
        z = _zeros(0.5)
        plat = np.random.default_rng(3).standard_normal(2 * SR).astype(np.float32) * 0.2
        for faible_db, dose, ecart_attendu in ((-14, 0.85, None), (-16, 0.0, son.ECART_SANS_FOND_DB)):
            fort, faible = plat, plat * float(10 ** (faible_db / 20))
            x = np.concatenate([fort, z, faible, z, fort, z, faible])
            obtenu, ecart = son.dose_nettoyage(x)
            self.assertEqual(obtenu, dose, (faible_db, ecart))
            if ecart_attendu:
                self.assertEqual(ecart, ecart_attendu)

    def test_son_propre_du_banc_dose_zero(self):
        self.assertEqual(son.dose_nettoyage(son.lire_son(_cas("cas-01")))[0], 0.0)

    def test_que_du_silence(self):
        self.assertEqual(son.dose_nettoyage(_zeros(2)), (0.0, 0.0))


class Morceaux(Base):
    def _signal(self, niveaux_db):
        import numpy as np

        morceaux = [_voix(2, 0.2 * 10 ** (d / 20), i) for i, d in enumerate(niveaux_db)]
        gardes = [{"debutSec": 2.0 * i, "finSec": 2.0 * (i + 1)} for i in range(len(niveaux_db))]
        return np.concatenate(morceaux), gardes

    def test_passage_faible_remonte_de_4_db_au_plus(self):
        signal, gardes = self._signal([0, -15, 0])
        gains = son.gains_morceaux(signal, gardes)
        self.assertEqual(len(gains), 3)
        self.assertAlmostEqual(gains[1], 4.0, delta=0.01)
        self.assertAlmostEqual(gains[0], 0.0, delta=0.3)

    def test_un_oui_court_ne_bouge_pas(self):
        import numpy as np

        signal = np.concatenate([_voix(2), _voix(0.4, 0.04), _voix(2)])
        gardes = [{"debutSec": 0, "finSec": 2}, {"debutSec": 2, "finSec": 2.4}, {"debutSec": 2.4, "finSec": 4.4}]
        self.assertEqual(son.gains_morceaux(signal, gardes)[1], 0.0)

    def test_monter_applique_un_gain_constant_par_morceau(self):
        import numpy as np

        x = np.full(2 * SR, 0.1, dtype=np.float32)
        gardes = [{"debutSec": 0, "finSec": 1}, {"debutSec": 1, "finSec": 2}]
        sortie = son.monter(x, gardes, None, 0.0, [0.0, 6.0])
        self.assertAlmostEqual(float(sortie[SR // 2]), 0.1, places=5)
        self.assertAlmostEqual(float(sortie[SR + SR // 2]), 0.1 * 10 ** (6 / 20), places=5)


class Executant(Base):
    def _executer(self, source: str, parametres: dict, **doubles):
        demande = {"source": source, "depots": {"son": self.p("depot.flac")}, "parametres": {"cles": {"son": "facecam/v/ver/son.flac"}, **parametres}}
        with mock.patch.object(son, "sonder", return_value={"son": True}), \
                mock.patch.object(son, "deposer_fichier") as deposer, \
                mock.patch.object(son, "nettoyer_dossier"), \
                mock.patch.object(son, "charger_deepfilternet", doubles.get("charger", mock.Mock(side_effect=RuntimeError("absent")))):
            resultat = son.executer_son(demande, self.dossier, lambda _p: None)
        self.assertEqual(deposer.call_count, 1)
        return resultat

    CLES = {"profil", "doseNettoyage", "ecartVoixFondDb", "canal", "niveauAvantLufs", "modeNiveau", "limiteDb", "gainsMorceaux"}

    def test_sans_profil_aucune_cle_de_plus(self):
        resultat = self._executer(self.wav("v.wav", _voix(3)), {})
        self.assertFalse(self.CLES & set(resultat))

    def test_profil_inconnu_refuse(self):
        for valeur in ("naturel", "aucun", "actuel", 3, ""):
            with self.assertRaises(media.ErreurTravail) as c:
                self._executer(self.wav("v.wav", _voix(1)), {"profil": valeur})
            self.assertEqual((c.exception.code, c.exception.message, c.exception.reessayable), ("refuse", "Profil de son inconnu.", False))

    def test_clair_rend_ses_mesures_et_egalise_les_morceaux(self):
        import numpy as np

        signal = np.concatenate([_voix(2), _voix(2, 0.04), _voix(2)])
        gardes = [{"debutSec": 0, "finSec": 2}, {"debutSec": 2, "finSec": 4}, {"debutSec": 4, "finSec": 6}]
        r = self._executer(self.wav("v.wav", signal), {"profil": "clair", "gardes": gardes})
        self.assertLessEqual(self.CLES, set(r))
        self.assertEqual((r["profil"], r["canal"], r["modeNiveau"]), ("clair", "les-deux", "linear"))
        self.assertAlmostEqual(r["niveauLufs"], -14.0, delta=0.5)
        self.assertEqual(r["gainsMorceaux"]["max"], 4.0)
        self.assertAlmostEqual(r["gainsMorceaux"]["min"], 0.0, delta=0.3)

    def test_son_propre_ne_charge_pas_le_modele(self):
        charger = mock.Mock(side_effect=RuntimeError("ne doit pas être appelé"))
        r = self._executer(_cas("cas-01"), {"profil": "clair"}, charger=charger)
        charger.assert_not_called()
        self.assertEqual((r["doseNettoyage"], r["debruitage"]), (0.0, "aucun"))

    def test_son_tel_quel_l_emporte(self):
        import numpy as np

        bruit = np.random.default_rng(5).standard_normal(3 * SR).astype(np.float32) * 0.03
        charger = mock.Mock(side_effect=RuntimeError("ne doit pas être appelé"))
        r = self._executer(self.wav("v.wav", _voix(3) + bruit), {"profil": "clair", "voix": {"nettoyer": False}}, charger=charger)
        charger.assert_not_called()
        self.assertEqual((r["doseNettoyage"], r["debruitage"]), (0.0, "aucun"))

    def test_secours_afftdn_melange_a_la_meme_dose(self):
        import numpy as np

        x = _voix(2) + np.random.default_rng(5).standard_normal(2 * SR).astype(np.float32) * 0.03
        entree = self.wav("v.wav", x)
        plein = son.lire_son(son.debruiter_afftdn(entree, self.p("a.wav")))
        melange = son.melanger(plein, son.lire_son(entree), 0.4)
        np.testing.assert_allclose(melange, 0.4 * plein + 0.6 * x, atol=1e-6)


if __name__ == "__main__":
    unittest.main()
