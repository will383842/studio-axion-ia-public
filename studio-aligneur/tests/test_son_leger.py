"""B-11a : un son léger de la prise (AAC mono 16 kHz) déposé à côté de la transcription. Sans modèle."""
import os
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

from aligneur import media, transcrire

FREQ = 16000
PARLE = {"mots": [{"mot": "Bonjour", "debutSec": 2.0, "finSec": 2.2, "proba": 0.9}], "segments": [], "dureeSec": 4.0, "langue": "fr", "hesitationsAcoustiques": 0}


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg absent")
class SonLeger(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="son-leger-")
        self.addCleanup(shutil.rmtree, self.dossier, ignore_errors=True)
        # Prise de 4 s : un bip de 1 kHz commence à 2,000 s.
        self.prise = os.path.join(self.dossier, "prise.mp4")
        bip = r"aevalsrc=if(between(t\,2\,2.2)\,0.6*sin(2*PI*1000*t)\,0):s=48000:d=4"
        subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "lavfi", "-i", "color=c=black:s=320x240:d=4", "-f", "lavfi", "-i", bip, "-pix_fmt", "yuv420p", self.prise], check=True)
        self.travail = os.path.join(self.dossier, "travail")
        os.makedirs(self.travail)
        self.transcription = os.path.join(self.dossier, "depot", "transcription.json.gz")
        self.leger = os.path.join(self.dossier, "depot", "son-leger.m4a")

    def executer(self, son_leger=True):
        depots = {"transcription": self.transcription}
        cles = {"transcription": "facecam/v/1/transcription.json.gz"}
        if son_leger:
            depots["sonLeger"] = self.leger
            cles["sonLeger"] = "facecam/v/1/son-leger.m4a"
        demande = {"source": self.prise, "depots": depots, "parametres": {"cles": cles}}
        with mock.patch.object(transcrire, "transcrire_fichier", return_value=dict(PARLE)):
            return transcrire.executer_transcription(demande, self.travail, lambda p: None)

    def echantillons(self):
        import numpy as np

        brut = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", self.leger, "-f", "f32le", "-ac", "1", "-ar", str(FREQ), "pipe:1"], capture_output=True, check=True).stdout
        return np.frombuffer(brut, dtype="<f4")

    def test_depose_en_audio_mp4_mono_16k_de_la_duree_de_la_prise(self):
        vrai = media.deposer_fichier
        with mock.patch.object(transcrire, "deposer_fichier", side_effect=vrai) as depot:
            sortie = self.executer()
        self.assertEqual(sortie["sonLegerCle"], "facecam/v/1/son-leger.m4a")
        self.assertEqual(depot.call_args.args[0], self.leger)
        self.assertEqual(depot.call_args.args[2], "audio/mp4")
        flux = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,channels,sample_rate", "-of", "csv=p=0", self.leger], capture_output=True, check=True, text=True).stdout.strip()
        self.assertEqual(flux, "aac,16000,1")
        duree = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", self.leger], capture_output=True, check=True, text=True).stdout)
        self.assertAlmostEqual(duree, media.sonder(self.prise)["duree"], delta=0.1)
        # Index en tête : lisible avant la fin du téléchargement.
        with open(self.leger, "rb") as f:
            octets = f.read()
        self.assertLess(octets.index(b"moov"), octets.index(b"mdat"))
        # Le dossier de travail est vidé après.
        self.assertEqual(os.listdir(self.travail), [])

    def test_le_son_n_est_pas_decale_des_mots(self):
        import numpy as np

        self.executer()
        debut = int(np.argmax(np.abs(self.echantillons()) > 0.1)) / FREQ
        self.assertGreaterEqual(debut, 1.98)
        self.assertLessEqual(debut, 2.02)

    def test_sans_depot_demande_rien_ne_change(self):
        with mock.patch.object(transcrire, "deposer_fichier") as depot:
            sortie = self.executer(son_leger=False)
        depot.assert_not_called()
        self.assertNotIn("sonLegerCle", sortie)

    def _panne(self, **patch):
        with mock.patch.object(transcrire, **patch), self.assertLogs("aligneur.transcrire", "WARNING") as journal:
            sortie = self.executer()
        self.assertNotIn("sonLegerCle", sortie)
        self.assertEqual(sortie["transcriptionCle"], "facecam/v/1/transcription.json.gz")
        self.assertEqual(sortie["mots"], [{"mot": "Bonjour", "debutSec": 2.0, "finSec": 2.2}])
        self.assertTrue(os.path.exists(self.transcription))
        texte = "\n".join(journal.output)
        self.assertIn("ErreurTravail", texte)
        self.assertNotIn("son-leger", texte)
        self.assertNotIn(self.dossier, texte)

    def test_un_encodeur_en_panne_ne_rate_pas_la_transcription(self):
        self._panne(attribute="executer", side_effect=media.ErreurTravail("inconnu", f"FFmpeg a échoué {self.dossier}"))

    def test_un_depot_refuse_ne_rate_pas_la_transcription(self):
        self._panne(attribute="deposer_fichier", side_effect=media.ErreurTravail("indisponible", f"Dépôt refusé {self.leger}"))


if __name__ == "__main__":
    unittest.main()
