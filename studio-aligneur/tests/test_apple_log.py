"""Apple Log (BT.2020, courbe de transfert sans numéro) : reconnu et converti seulement variable posée. Sans FFmpeg."""
import json
import os
import tempfile
import unittest
from unittest import mock

from aligneur import media

VARIABLE = "STUDIO_ALIGNEUR_APPLE_LOG"


def sonde_de(flux: dict) -> dict:
    sortie = mock.Mock(stdout=json.dumps({"streams": [{"codec_type": "video", "width": 1920, "height": 1080, **flux}], "format": {"duration": "3.0"}}).encode())
    with mock.patch.object(media, "executer", return_value=sortie):
        return media.sonder("prise.mov")


def variable(valeur):
    env = {k: v for k, v in os.environ.items() if k != VARIABLE}
    if valeur is not None:
        env[VARIABLE] = valeur
    return mock.patch.dict(os.environ, env, clear=True)


LOG = {"color_primaries": "bt2020", "color_space": "bt2020nc"}  # `color_transfer` absent de la réponse de ffprobe
AUTRES = [
    {"color_transfer": "arib-std-b67", "color_primaries": "bt2020"},
    {"color_transfer": "smpte2084", "color_primaries": "bt2020"},
    {"color_transfer": "bt2020-10", "color_primaries": "bt2020"},
    {"color_transfer": "bt2020-12", "color_primaries": "bt2020"},
    {"color_transfer": "bt709", "color_primaries": "bt709"},
    {},
]


class Reconnaissance(unittest.TestCase):
    def test_variable_posee(self):
        with variable("1"):
            self.assertEqual(sonde_de(LOG)["conversion"], "apple-log")
            self.assertEqual(sonde_de({**LOG, "color_transfer": "unknown"})["conversion"], "apple-log")

    def test_sans_accord_la_conversion_d_aujourd_hui(self):
        for valeur in (None, "", "0", "true"):
            with variable(valeur):
                s = sonde_de(LOG)
                self.assertEqual(s["conversion"], "bt2020", valeur)
                self.assertEqual(media.pic_relatif(s, "bt2020"), 1.0)

    def test_variable_lue_a_chaque_appel(self):
        with variable(None):
            self.assertEqual(media.nature_couleurs({"primaires": "bt2020"}), "bt2020")
            os.environ[VARIABLE] = "1"
            self.assertEqual(media.nature_couleurs({"primaires": "bt2020"}), "apple-log")

    def test_les_autres_prises_ne_bougent_pas(self):
        def filtres():
            with tempfile.TemporaryDirectory() as d, mock.patch.object(media, "DOSSIER_LUTS", d), mock.patch.object(media, "TAILLE_LUT", 3), mock.patch.object(media.table_conversion, "__defaults__", (3, None)):
                return [media.filtre_preparation(sonde_de(f)).replace(d, "") for f in AUTRES]

        with variable(None):
            avant = filtres()
        with variable("1"):
            self.assertEqual(filtres(), avant)
        self.assertEqual(avant[4], "fps=25:start_time=0")


class Courbe(unittest.TestCase):
    """Repères : noir 0,15048 ; gris 18 % = 0,48827 ; blanc 90 % = 0,68169 ; signal 1,0 = 12 fois le blanc."""

    def test_decodage_aux_quatre_reperes(self):
        for signal, lineaire in ((0.15048, 0.0), (0.48827, 0.18), (0.68169, 0.9)):
            self.assertAlmostEqual(media._apple_log(signal), lineaire, delta=0.002, msg=str(signal))
        self.assertAlmostEqual(media._apple_log(1.0), 12.0, delta=0.02)
        self.assertAlmostEqual(media.pic_relatif({}, "apple-log"), 12.0, delta=0.02)

    def test_continu_au_raccord_et_borne_en_bas(self):
        raccord = 47.28711236 * (0.01 + 0.05641088) ** 2
        self.assertAlmostEqual(media._apple_log(raccord - 1e-7), media._apple_log(raccord + 1e-7), delta=1e-4)
        self.assertEqual(media._apple_log(-0.1), -0.05641088)
        self.assertEqual(media.point_sdr(0.0, 0.0, 0.0, "apple-log", 12.0), (0.0, 0.0, 0.0))

    def test_gris_et_noir_en_sortie_bt709_de_camera(self):
        pic = media.pic_relatif({}, "apple-log")
        for v in media.point_sdr(0.48827, 0.48827, 0.48827, "apple-log", pic):
            self.assertAlmostEqual(v, 0.409, delta=0.002)
        for v in media.point_sdr(0.15048, 0.15048, 0.15048, "apple-log", pic):
            self.assertAlmostEqual(v, 0.0, delta=0.002)

    def test_reflets_comprimes_sans_ecretage(self):
        pic = media.pic_relatif({}, "apple-log")
        sorties = [media.point_sdr(i / 50, i / 50, i / 50, "apple-log", pic)[0] for i in range(51)]
        self.assertEqual(sorties, sorted(sorties))
        self.assertLess(sorties[34], sorties[45])
        self.assertLessEqual(sorties[-1], 1.0)
        self.assertGreater(sorties[-1], 0.995)


class Tables(unittest.TestCase):
    def test_une_table_a_part_les_autres_inchangees(self):
        with tempfile.TemporaryDirectory() as d:
            chemin = media.table_conversion("apple-log", 12.0, taille=3, dossier=d)
            self.assertEqual(os.path.basename(chemin), "apple-log-pic12.000-t3-v1.cube")
            self.assertEqual(os.path.basename(media.table_conversion("bt2020", 1.0, taille=3, dossier=d)), "bt2020-pic1.000-t3-v1.cube")


if __name__ == "__main__":
    unittest.main()
