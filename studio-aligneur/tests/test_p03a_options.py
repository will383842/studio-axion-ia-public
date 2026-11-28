"""P-03a : deux options FACULTATIVES sans changer le comportement par défaut.

(a) `/image` passe : `parametres.imagesParSec` (entier 12 à 60), ABSENT → 25 i/s exactement comme avant ;
(b) le même champ à 30 règle la préparation et l'encodeur sur 30 i/s ;
(c) `/son` : `parametres.normaliser=false` retire TOUT `loudnorm` (mesure et passe finale) ;
(d) le champ absent garde la chaîne voix + loudnorm des deux passes.

Aucun FFmpeg n'est lancé : on n'éprouve que les fonctions PURES de construction de commande.
"""
import os
import unittest
from unittest import mock

from aligneur import image, media, son

# Mesure factice au format rendu par `loudnorm …:print_format=json` (aucune passe FFmpeg).
MESURE = {"input_i": "-23.1", "input_tp": "-3.2", "input_lra": "7.1", "input_thresh": "-33.5", "target_offset": "0.1"}


class ImagesParSec(unittest.TestCase):
    """Option `imagesParSec` de l'étape « passe » de `/image`."""

    def _encodeur(self, images_par_sec=None):
        """Commande de l'encodeur, fils fixés à 2 pour ne pas dépendre de l'environnement."""
        with mock.patch.dict(os.environ, {"STUDIO_ALIGNEUR_FILS": "2"}):
            if images_par_sec is None:
                return image.commande_encodeur("x.mp4", 640, 360, "format=yuv420p10le")
            return image.commande_encodeur("x.mp4", 640, 360, "format=yuv420p10le", images_par_sec)

    def test_absente_garde_la_ligne_de_commande_d_origine(self):
        # (a) champ absent : cadence 25 et commande IDENTIQUE à la construction d'avant l'option.
        self.assertEqual(image.images_par_sec({}), media.IMAGES_PAR_SEC)
        self.assertEqual(image.images_par_sec({"parametres": {"etape": "passe"}}), 25)
        self.assertEqual(media.filtre_preparation({"hdr": False}), "fps=25:start_time=0")
        self.assertEqual(media.filtre_preparation({"hdr": False}, images_par_sec=image.images_par_sec({})), "fps=25:start_time=0")
        reference = [
            "ffmpeg", "-v", "error", "-nostdin", "-y", "-filter_threads", "2",
            "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", "640x360", "-r", "25", "-i", "pipe:0",
            "-filter_complex", f"[0:v]format=yuv420p10le,{media.ETIQUETTES_BT709}[v]", "-map", "[v]",
            "-c:v", "libx264", "-preset", "fast", "-crf", "8", "-profile:v", "high10", "-g", "25",
            "-threads", "2", "-rc-lookahead", "10",
            "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
            "-movflags", "+faststart", "x.mp4",
        ]
        self.assertEqual(self._encodeur(), reference)
        self.assertEqual(self._encodeur(25), reference)

    def test_30_regle_la_preparation_et_l_encodeur_sur_30(self):
        # (b) imagesParSec=30 : préparation ET encodeur à 30 i/s.
        self.assertEqual(image.images_par_sec({"parametres": {"imagesParSec": 30}}), 30)
        self.assertIn("fps=30:start_time=0", media.filtre_preparation({"hdr": False}, images_par_sec=30))
        cmd = self._encodeur(30)
        self.assertEqual(cmd[cmd.index("-r") + 1], "30")
        self.assertEqual(cmd[cmd.index("-g") + 1], "30")

    def test_bornes_12_et_60_acceptees(self):
        for valeur in (12, 60):
            self.assertEqual(image.images_par_sec({"parametres": {"imagesParSec": valeur}}), valeur)
            self.assertIn(f"fps={valeur}:start_time=0", media.filtre_preparation({"hdr": False}, images_par_sec=valeur))

    def test_valeur_invalide_refusee(self):
        for valeur in (11, 61, 0, -1, True, False, "30", 12.0):
            with self.assertRaises(media.ErreurTravail) as c:
                image.images_par_sec({"parametres": {"imagesParSec": valeur}})
            self.assertEqual(c.exception.code, "refuse", valeur)
            self.assertFalse(c.exception.reessayable, valeur)


class NormaliserLeSon(unittest.TestCase):
    """Option `normaliser` de `/son`."""

    def test_absente_garde_la_ligne_de_commande_d_origine(self):
        # (d) champ absent : chaîne voix + loudnorm des deux passes, commande identique à avant.
        self.assertIs(son.faut_normaliser({}), True)
        self.assertIs(son.faut_normaliser({"parametres": {}}), True)
        cmd = son.commande_chaine_pro("in.wav", "out.flac", mesure=MESURE)
        self.assertEqual(cmd, [
            "ffmpeg", "-v", "error", "-nostdin", "-y", "-i", "in.wav",
            "-af", f"{son.CHAINE_VOIX},loudnorm=I=-14.0:TP=-1.5:LRA=4.0:measured_I=-23.1:measured_TP=-3.2:measured_LRA=7.1:measured_thresh=-33.5:offset=0.1:linear=true,aresample=48000",
            "-c:a", "flac", "-sample_fmt", "s32", "-ar", "48000", "out.flac",
        ])
        self.assertEqual(son.commande_mesure_loudnorm("in.wav", son.CHAINE_VOIX), [
            "ffmpeg", "-v", "info", "-nostdin", "-i", "in.wav",
            "-af", f"{son.CHAINE_VOIX},loudnorm=I=-14.0:TP=-1.5:LRA=4.0:print_format=json",
            "-f", "null", "-",
        ])

    def test_faux_retire_tout_loudnorm(self):
        # (c) normaliser=false : ni mesure ni passe finale ne portent loudnorm.
        self.assertIs(son.faut_normaliser({"parametres": {"normaliser": False}}), False)
        cmd = son.commande_chaine_pro("in.wav", "out.flac", normaliser=False)
        self.assertFalse(any("loudnorm" in argument for argument in cmd))
        self.assertNotIn("loudnorm", son.filtre_chaine_pro(normaliser=False))
        # La chaîne voix et le rééchantillonnage restent, eux.
        filtres = cmd[cmd.index("-af") + 1]
        self.assertIn(son.CHAINE_VOIX, filtres)
        self.assertIn("aresample=48000", filtres)

    def test_vrai_garde_loudnorm(self):
        self.assertIs(son.faut_normaliser({"parametres": {"normaliser": True}}), True)
        self.assertIn("loudnorm", son.filtre_chaine_pro(normaliser=True, mesure=MESURE))

    def test_valeur_invalide_refusee(self):
        for valeur in ("non", 0, 1, [], {}):
            with self.assertRaises(media.ErreurTravail) as c:
                son.faut_normaliser({"parametres": {"normaliser": valeur}})
            self.assertEqual(c.exception.code, "refuse", valeur)
            self.assertFalse(c.exception.reessayable, valeur)


if __name__ == "__main__":
    unittest.main()
