"""
Prévenir tôt (B-14) : les mesures du son d'une prise, sur les sons de synthèse du banc et sur des sons fabriqués ici
(le banc n'a pas de vent). Sans numpy ou sans FFmpeg les essais sont SAUTÉS (un essai sauté n'est pas une preuve).
"""
import importlib.util
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_OUTILS = AVEC_NUMPY and shutil.which("ffmpeg") and shutil.which("ffprobe")
BANC = os.path.join(os.path.dirname(__file__), "..", "..", "tests", "fixtures", "banc-coupes")
SR = 16000
SEUILS_STUDIO = os.path.join(os.path.dirname(__file__), "..", "..", "src", "briques", "qualite-prise", "seuils.ts")


def _cas(numero: int):
    import numpy as np

    chemin = os.path.join(BANC, f"cas-{numero:02d}.flac")
    r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", chemin, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32)


def _grave(longueur: int, graine: int = 1):
    """Bruit sous 80 Hz, d'écart type 1."""
    import numpy as np

    spectre = np.fft.rfft(np.random.default_rng(graine).standard_normal(longueur))
    spectre[np.fft.rfftfreq(longueur, 1 / SR) > 80] = 0
    bruit = np.fft.irfft(spectre, longueur)
    return (bruit / bruit.std()).astype(np.float32)


def _seuils() -> dict:
    """Les seuils « BRUTE_ » du studio, lus dans sa source : jamais recopiés ici."""
    with open(SEUILS_STUDIO, encoding="utf-8") as f:
        trouves = re.findall(r"^export const (BRUTE_\w+) = (-?[\d.]+);", f.read(), re.MULTILINE)
    return {nom: float(valeur) for nom, valeur in trouves}


def _alertes(m: dict) -> set:
    """Les mêmes seuils que le studio (`SEUILS_PRISE_BRUTE`), tous provisoires."""
    s = _seuils()
    alertes = set()
    if m["canalMuet"] == 2:
        return {"muet"}
    if (m["partSaturee"] or 0) > s["BRUTE_PART_SATUREE_MAX"]:
        alertes.add("sature")
    if m["vent"]:
        alertes.add("vent")
    if m["sonieLufs"] is not None and m["sonieLufs"] < s["BRUTE_SONIE_MIN"]:
        alertes.add("faible")
    if not m["vent"] and m["ecartVoixFondDb"] is not None and m["ecartVoixFondDb"] < s["BRUTE_ECART_VOIX_FOND_MIN_DB"]:
        alertes.add("bruit")
    if not m["vent"] and m["retombeeMs"] is not None and m["retombeeMs"] > s["BRUTE_RETOMBEE_MAX_MS"]:
        alertes.add("echo")
    return alertes


class SeuilsDuStudio(unittest.TestCase):
    def test_un_seuil_change_dans_le_studio_change_l_alerte(self):
        mesures = {"canalMuet": 0, "partSaturee": 0.002, "vent": False, "sonieLufs": -36, "ecartVoixFondDb": 31, "retombeeMs": 151}
        self.assertEqual(_alertes(mesures), {"sature", "faible", "bruit", "echo"})
        with open(SEUILS_STUDIO, encoding="utf-8") as f:
            source = f.read()
        changee = re.sub(r"^(export const BRUTE_\w+ = )-?[\d.]+;", lambda t: t[1] + {"PART": "0.01", "SONI": "-40", "ECAR": "30", "RETO": "200"}[t[1].split("BRUTE_")[1][:4]] + ";", source, flags=re.MULTILINE)
        with mock.patch("builtins.open", mock.mock_open(read_data=changee)):
            self.assertEqual(_alertes(mesures), set())


@unittest.skipUnless(AVEC_OUTILS, "numpy ou FFmpeg absent")
class MesuresDuBanc(unittest.TestCase):
    def _mesurer(self, numero):
        from aligneur.alertes_son import mesurer_alertes
        from aligneur.son import mesurer_ebur128

        sonie = mesurer_ebur128(os.path.join(BANC, f"cas-{numero:02d}.flac"))["lufs"]
        return mesurer_alertes(_cas(numero), SR, sonie)

    def test_chaque_prise_abimee_a_son_alerte_et_elle_seule(self):
        for numero, attendue in ((9, "faible"), (10, "bruit"), (11, "sature"), (12, "echo")):
            with self.subTest(cas=numero):
                self.assertEqual(_alertes(self._mesurer(numero)), {attendue})

    def test_les_huit_autres_ne_sont_pas_critiquees(self):
        for numero in range(1, 9):
            with self.subTest(cas=numero):
                self.assertEqual(_alertes(self._mesurer(numero)), set())


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class SonsFabriques(unittest.TestCase):
    def _mesurer(self, signal, sr=SR):
        from aligneur.alertes_son import mesurer_alertes

        return mesurer_alertes(signal, sr)

    def _voix(self):
        """Syllabes de bruit dans la bande de la voix, séparées par de vrais blancs."""
        import numpy as np

        bruit = np.convolve(np.random.default_rng(5).standard_normal(SR * 10), np.ones(6) / 6, mode="same")
        enveloppe = np.zeros(SR * 10)
        for debut in range(0, SR * 10, int(SR * 0.9)):
            n = len(enveloppe[debut : debut + int(SR * 0.4)])
            enveloppe[debut : debut + n] = np.hanning(n)
        return (0.25 * bruit * enveloppe).astype(np.float32)

    @unittest.skipUnless(AVEC_OUTILS, "FFmpeg absent")
    def test_vent_qui_souffle_par_rafales(self):
        import numpy as np

        voix = _cas(1)
        t = np.arange(len(voix)) / SR
        for hz in (1, 2):
            with self.subTest(hz=hz):
                rafales = 0.1 + 0.9 * (0.5 + 0.5 * np.sin(2 * np.pi * hz * t)) ** 2
                m = self._mesurer(voix + (0.15 * _grave(len(voix)) * rafales).astype(np.float32))
                self.assertEqual(_alertes(m), {"vent"})

    def test_grondement_regulier_n_est_pas_du_vent(self):
        voix = self._voix()
        self.assertFalse(self._mesurer(voix + 0.01 * _grave(len(voix)))["vent"])

    def test_consonnes_soufflees_tenues_ne_sont_pas_du_vent(self):
        import numpy as np

        bruit = np.random.default_rng(3).standard_normal(SR * 6 + 1)
        souffle = np.diff(bruit).astype(np.float32)  # « s » et « f » : surtout de l'aigu
        enveloppe = np.tile(np.concatenate([np.ones(SR), np.zeros(SR // 2)]), 4)[: len(souffle)]
        self.assertFalse(self._mesurer((0.1 * souffle * enveloppe).astype(np.float32))["vent"])

    def test_bruit_fort_reste_vu(self):
        import numpy as np

        voix = self._voix()
        fond = 0.012 * np.random.default_rng(9).standard_normal(len(voix))
        m = self._mesurer(voix + fond.astype(np.float32))
        self.assertIsNotNone(m["ecartVoixFondDb"])
        self.assertLess(m["ecartVoixFondDb"], 25)

    def test_les_deux_canaux_muets(self):
        import numpy as np

        m = self._mesurer(np.zeros((SR * 3, 2), np.float32))
        self.assertEqual(m["canalMuet"], 2)
        self.assertIsNone(m["partSaturee"])

    def test_un_seul_canal_muet_la_mesure_porte_sur_l_autre(self):
        import numpy as np

        voix = self._voix()
        for gauche in (True, False):
            canaux = [voix, np.zeros_like(voix)]
            m = self._mesurer(np.stack(canaux if gauche else canaux[::-1], axis=1))
            self.assertEqual(m["canalMuet"], 1)
            self.assertGreater(m["parolePct"], 20)

    def test_au_dela_d_une_tranche_de_lecture(self):
        import numpy as np

        longue = np.tile(self._voix(), 7)  # 70 s : trois tranches
        courte, longue = self._mesurer(self._voix()), self._mesurer(longue)
        self.assertAlmostEqual(longue["parolePct"], courte["parolePct"], delta=1)
        self.assertEqual(longue["canalMuet"], 0)

    def test_trop_court(self):
        import numpy as np

        self.assertIsNone(self._mesurer(np.zeros(10, np.float32))["partSaturee"])


@unittest.skipUnless(AVEC_OUTILS, "numpy ou FFmpeg absent")
class RouteSon(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="alertes-son-")
        self.addCleanup(shutil.rmtree, self.dossier, ignore_errors=True)

    def test_etape_mesurer_rend_les_alertes_sans_rien_deposer(self):
        from aligneur import son

        video = os.path.join(self.dossier, "prise.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "lavfi", "-i", "color=c=black:s=320x240:d=2", "-f", "lavfi", "-i", "sine=f=440:d=2", "-ac", "2", "-shortest", "-pix_fmt", "yuv420p", video], check=True)
        travail = os.path.join(self.dossier, "travail")
        os.makedirs(travail)
        avancees = []
        r = son.executer_son({"source": video, "parametres": {"etape": "mesurer"}}, travail, avancees.append)
        self.assertEqual(list(r), ["alertes"])
        self.assertEqual(r["alertes"]["canalMuet"], 0)
        self.assertIsNotNone(r["alertes"]["sonieLufs"])
        self.assertEqual(os.listdir(travail), [])

    def test_une_prise_sans_son_est_refusee(self):
        from aligneur import media, son

        muette = os.path.join(self.dossier, "muette.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "lavfi", "-i", "color=c=black:s=320x240:d=1", "-pix_fmt", "yuv420p", muette], check=True)
        with self.assertRaises(media.ErreurTravail):
            son.executer_son({"source": muette, "parametres": {"etape": "mesurer"}}, self.dossier, lambda _: None)


if __name__ == "__main__":
    unittest.main()
