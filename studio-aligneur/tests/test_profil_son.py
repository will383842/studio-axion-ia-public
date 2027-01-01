"""B-07 : la mesure du son (énergie, silences réels, probabilité de parole). Son fabriqué, aucun modèle."""
import importlib.util
import math
import unittest

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
SR = 16000


def _son(np, morceaux, fond=0.0):
    """Suite de (durée en s, amplitude) : un son pur de 220 Hz, plus un souffle de fond constant."""
    rng = np.random.default_rng(7)
    parties = [amp * np.sin(2 * math.pi * 220 * np.arange(int(d * SR)) / SR) for d, amp in morceaux]
    son = np.concatenate(parties)
    return (son + fond * rng.standard_normal(len(son))).astype(np.float32)


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestProfilSon(unittest.TestCase):
    def setUp(self):
        import numpy as np

        from aligneur import profil_son

        self.np, self.profil = np, profil_son

    def test_forme_energie_au_decibel_et_silences(self):
        m = self.profil.mesurer(_son(self.np, [(1.0, 0.3), (0.5, 0.0), (1.0, 0.3)]), SR)
        self.assertEqual(sorted(m), ["energieDb", "parole", "pasSec", "silences"])
        self.assertEqual(m["pasSec"], 0.01)
        self.assertEqual(len(m["energieDb"]), 250)
        self.assertTrue(all(isinstance(e, int) for e in m["energieDb"]))
        self.assertIsNone(m["parole"])
        self.assertEqual(len(m["silences"]), 1)
        self.assertAlmostEqual(m["silences"][0]["debutSec"], 1.0, delta=0.02)
        self.assertAlmostEqual(m["silences"][0]["finSec"], 1.5, delta=0.02)

    def test_bruit_de_rue_le_blanc_reste_un_silence(self):
        # Fond à 20 dB sous la voix : un seuil fixe à 35 dB sous la parole ne verrait aucun blanc.
        m = self.profil.mesurer(_son(self.np, [(1.0, 0.3), (0.5, 0.0), (1.0, 0.3)], fond=0.02), SR)
        self.assertEqual(len(m["silences"]), 1)
        self.assertAlmostEqual(m["silences"][0]["debutSec"], 1.0, delta=0.02)

    def test_voix_continue_sans_blanc(self):
        self.assertEqual(self.profil.mesurer(_son(self.np, [(2.0, 0.3)]), SR)["silences"], [])

    def test_une_consonne_faible_n_est_pas_un_silence(self):
        # 100 ms à 26 dB sous la voix, entre la voix et le blanc : la fin d'un « s ».
        m = self.profil.mesurer(_son(self.np, [(1.0, 0.3), (0.1, 0.015), (0.5, 0.0), (1.0, 0.3)]), SR)
        self.assertGreaterEqual(m["silences"][0]["debutSec"], 1.08)

    def test_probabilites_de_parole_gardees_au_centieme(self):
        m = self.profil.mesurer(_son(self.np, [(0.5, 0.3)]), SR, probabilites=self.np.array([0.123, 0.987], dtype=self.np.float32))
        self.assertEqual(m["parole"], {"pasSec": 0.032, "probabilite": [0.12, 0.99]})

    def test_son_vide_ou_trop_court(self):
        self.assertIsNone(self.profil.mesurer(self.np.zeros(0, dtype=self.np.float32), SR))
        self.assertIsNone(self.profil.mesurer(self.np.zeros(100, dtype=self.np.float32), SR))


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestTranscriptionAvecMesure(unittest.TestCase):
    """La mesure part dans le fichier compressé, jamais dans la réponse ; le détecteur absent ne casse rien."""

    def _executer(self, probabilites):
        import numpy as np

        from aligneur import transcrire

        class Segment:
            start, end, text = 0.0, 1.0, "bonjour"
            words = []

        class Info:
            duration, language = 1.0, "fr"

        class Modele:
            def transcribe(self, chemin, **options):
                return iter([Segment()]), Info()

        depose = {}
        remplace = {
            "charger_whisper": lambda: Modele(),
            "lire_son_16k": lambda chemin: _son(np, [(1.0, 0.3)]),
            "probabilites_parole": probabilites,
            "sonder": lambda *a, **k: {"son": True, "duree": 1.0, "largeur": 1080, "hauteur": 1920},
            "extraire_son": lambda source, chemin: chemin,
            "depot": lambda demande, nom: nom,
            "cle": lambda demande, nom: "cle-" + nom,
            "parametre": lambda demande, nom: None,
            "deposer_json_gz": lambda cible, objet, dossier, nom: depose.update(objet),
            "nettoyer_dossier": lambda dossier: None,
        }
        anciens = {nom: getattr(transcrire, nom) for nom in remplace}
        for nom, f in remplace.items():
            setattr(transcrire, nom, f)
        try:
            reponse = transcrire.executer_transcription({"source": "x"}, "dossier", lambda p: None)
        finally:
            for nom, f in anciens.items():
                setattr(transcrire, nom, f)
        return reponse, depose

    def test_mesure_dans_le_fichier_seulement(self):
        reponse, depose = self._executer(lambda son: [0.9] * 32)
        self.assertNotIn("mesureSon", reponse)
        self.assertEqual(depose["mesureSon"]["pasSec"], 0.01)
        self.assertEqual(len(depose["mesureSon"]["parole"]["probabilite"]), 32)

    def test_detecteur_indisponible(self):
        reponse, depose = self._executer(lambda son: None)
        self.assertIsNone(depose["mesureSon"]["parole"])
        self.assertEqual(reponse["transcriptionCle"], "cle-transcription")


if __name__ == "__main__":
    unittest.main()
