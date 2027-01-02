"""Les deux mesures de plus de `/visages` : part de peau brûlée et netteté, par échantillon de visage."""
import importlib.util
import sys
import types
import unittest
from unittest import mock

from aligneur import visages

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None


def _tranche(n: int, **mesures) -> dict:
    points = [[0.5, 0.5] for _ in visages.INDICES_POINTS]
    return {"index": 0, "t": [i * 0.08 for i in range(n)], "points": [points] * n, "trouve": [True] * n, "luminances": [100.0] * n, "mains": [], **mesures}


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class MesuresPeau(unittest.TestCase):
    def test_brulee_les_trois_canaux_au_dessus_de_250(self):
        import numpy as np

        zone = np.full((10, 10, 3), 120, np.uint8)
        zone[:2] = 255  # 20 % brûlés
        zone[2:4] = (255, 255, 200)  # deux canaux seulement : pas brûlé
        self.assertAlmostEqual(visages.mesures_peau(zone)[0], 20.0)

    def test_nettete_un_damier_est_plus_net_qu_un_aplat(self):
        import numpy as np

        aplat = np.full((20, 20, 3), 120, np.uint8)
        damier = aplat.copy()
        damier[::2, ::2] = 200
        self.assertEqual(visages.mesures_peau(aplat)[1], 0.0)
        self.assertGreater(visages.mesures_peau(damier)[1], 100.0)

    def test_zone_trop_petite_nettete_nulle(self):
        import numpy as np

        self.assertEqual(visages.mesures_peau(np.full((2, 2, 3), 10, np.uint8)), (0.0, 0.0))

    def test_la_piste_porte_les_mesures_des_seuls_instants_mesures(self):
        tr = _tranche(3, brulees=[12.34, None, 0.0], nettetes=[55.55, None, 3.0])
        piste, _ = visages.construire_piste([tr], 1920, 1080)
        e = piste["echantillons"]
        self.assertEqual((e[0]["brulePct"], e[0]["nettete"]), (12.3, 55.5))
        self.assertNotIn("brulePct", e[1])
        self.assertEqual(e[2]["brulePct"], 0.0)

    def test_tranche_ecrite_avant_sans_ces_cles(self):
        piste, _ = visages.construire_piste([_tranche(2), _tranche(2, brulees=[1.0, 2.0], nettetes=[3.0, 4.0])], 1920, 1080)
        e = piste["echantillons"]
        self.assertNotIn("brulePct", e[0])
        self.assertNotIn("nettete", e[1])
        self.assertEqual([x["brulePct"] for x in e[2:]], [1.0, 2.0])

    def test_la_tranche_analysee_range_les_mesures_alignees_sur_les_instants(self):
        import numpy as np

        lm = [types.SimpleNamespace(x=0.5, y=0.5) for _ in range(478)]
        for k, i in enumerate(visages.OVALE):
            lm[i] = types.SimpleNamespace(x=0.25 + 0.5 * (k % 2), y=0.25 + 0.5 * ((k // 2) % 2))
        vus = iter([[lm], []])
        detecteur = mock.Mock()
        detecteur.detect_for_video.side_effect = lambda *_: types.SimpleNamespace(face_landmarks=next(vus))
        faux = types.SimpleNamespace(Image=mock.Mock(), ImageFormat=types.SimpleNamespace(SRGB=1))
        blanche = np.full((40, 40, 3), 255, np.uint8).tobytes()
        with mock.patch.dict(sys.modules, {"mediapipe": faux}), \
                mock.patch.object(visages, "lire_images", return_value=iter([blanche] * 4)):
            tr = visages.analyser_tranche("x", "f", 40, 40, 0.0, 1.0, (detecteur, None), 0)
        self.assertEqual(tr["brulees"], [100.0, None])
        self.assertEqual(tr["nettetes"], [0.0, None])
        self.assertEqual(len(tr["t"]), 2)


if __name__ == "__main__":
    unittest.main()
