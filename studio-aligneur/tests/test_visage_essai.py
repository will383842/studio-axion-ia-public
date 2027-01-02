"""Essais de la fabrique de prises au visage dessiné (`visage_essai.py`).

La base ne demande que numpy. Les essais OpenCV et FFmpeg sont sautés proprement s'ils manquent.
"""
import importlib.util
import json
import math
import os
import shutil
import subprocess
import tempfile
import unittest

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_CV2 = AVEC_NUMPY and importlib.util.find_spec("cv2") is not None
AVEC_FFMPEG = bool(shutil.which("ffmpeg"))
AVEC_FFPROBE = bool(shutil.which("ffprobe"))

CARNATIONS = {"claire": [78, 10, 16], "moyenne": [66, 14, 22], "foncee": [40, 14, 20]}


def _fabriquer(**arguments):
    from tests.visage_essai import fabriquer_prise

    arguments.setdefault("duree_sec", 0.4)
    return fabriquer_prise(**arguments)


def _point(prise, indice, echantillon=0):
    """Point de la piste, en pixels (x, y) de l'image."""
    from aligneur.visages import INDICES_POINTS

    x, y = prise.piste["points"][echantillon][INDICES_POINTS.index(indice)]
    h, w = prise.images.shape[1:3]
    return x * w, y * h


def _pastille(image, x, y, rayon=4):
    """Couleur moyenne (0-1) d'un petit carré autour de (x, y)."""
    return image[int(y) - rayon: int(y) + rayon + 1, int(x) - rayon: int(x) + rayon + 1].reshape(-1, 3).mean(0) / 255.0


def _joues_et_front(prise, image=0):
    """Couleur moyenne (0-1) de la peau : deux joues et le front, placées d'après la piste."""
    img = prise.images[image]
    nez_y = (_point(prise, 468)[1] + _point(prise, 13)[1]) / 2
    zones = [(_point(prise, 468)[0], nez_y), (_point(prise, 473)[0], nez_y)]
    zones.append((_point(prise, 10)[0], (_point(prise, 10)[1] + _point(prise, 105)[1]) / 2))
    return sum(_pastille(img, x, y) for x, y in zones) / len(zones)


def _centre_bouche(prise, image=0):
    from aligneur.visages import BOUCHE

    pts = [_point(prise, i) for i in BOUCHE]
    return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestVisageEssai(unittest.TestCase):
    def test_meme_graine_memes_images_a_l_octet(self):
        a, b, c = _fabriquer(graine=7), _fabriquer(graine=7), _fabriquer(graine=8)
        self.assertEqual(a.images.tobytes(), b.images.tobytes())
        self.assertEqual(a.piste, b.piste)
        self.assertNotEqual(a.images.tobytes(), c.images.tobytes())

    def test_conversion_lab_reperes_connus(self):
        import numpy as np
        from tests.visage_essai import lab_vers_rgb, rgb_vers_lab

        np.testing.assert_allclose(rgb_vers_lab(np.array([1.0, 1.0, 1.0])), [100, 0, 0], atol=0.05)
        np.testing.assert_allclose(rgb_vers_lab(np.array([1.0, 0.0, 0.0])), [53.24, 80.09, 67.20], atol=0.05)
        np.testing.assert_allclose(rgb_vers_lab(lab_vers_rgb([66, 14, 22])), [66, 14, 22], atol=0.01)

    def test_carnation_et_mur_retrouves_en_lumiere_neutre(self):
        from aligneur.image import delta_e00
        from tests.visage_essai import rgb_vers_lab

        for carnation, voulue in CARNATIONS.items():
            with self.subTest(carnation=carnation):
                p = _fabriquer(carnation=carnation)
                self.assertEqual(p.peau_lab, voulue)
                self.assertEqual(p.mur_lab, [80, 0, 0])
                self.assertLessEqual(delta_e00(list(rgb_vers_lab(_joues_et_front(p))), voulue), 2.0)
                self.assertLessEqual(delta_e00(list(rgb_vers_lab(_pastille(p.images[0], 8, 8))), [80, 0, 0]), 2.0)

    def test_forme_de_la_prise_et_de_la_piste(self):
        from aligneur.visages import INDICES_POINTS

        p = _fabriquer(duree_sec=2.0)
        self.assertEqual(p.images.shape, (50, 480, 270, 3))
        self.assertIsNone(p.chemin)
        self.assertEqual(len(p.temps_sec), 50)
        self.assertEqual(set(p.piste), {"index", "t", "points", "trouve", "luminances", "mains"})
        self.assertEqual(p.piste["index"], 0)
        self.assertEqual(p.piste["t"][:3], [0.0, 0.08, 0.16])
        self.assertEqual(len(p.piste["t"]), 25)
        self.assertEqual(len(p.piste["points"]), 25)
        self.assertEqual(len(p.piste["points"][0]), len(INDICES_POINTS))
        self.assertEqual(p.piste["trouve"], [True] * 25)
        self.assertEqual(len(p.piste["luminances"]), 25)
        self.assertEqual(p.piste["mains"], [])
        self.assertTrue(all(0 <= v <= 1 for pts in p.piste["points"] for xy in pts for v in xy))
        json.dumps(p.piste)  # types simples seulement, comme la piste de `visages.py`

    def test_luminances_de_la_piste_sur_la_boite_de_l_ovale(self):
        from aligneur.visages import OVALE

        p = _fabriquer()
        xs, ys = zip(*(_point(p, i) for i in OVALE))
        zone = p.images[0][int(min(ys)):int(max(ys)), int(min(xs)):int(max(xs))].astype(float)
        voulue = (0.299 * zone[..., 0] + 0.587 * zone[..., 1] + 0.114 * zone[..., 2]).mean()
        self.assertAlmostEqual(p.piste["luminances"][0], float(voulue), delta=0.5)

    def test_les_points_tombent_sur_le_dessin(self):
        p = _fabriquer()
        x, y = _centre_bouche(p)
        levres, peau = _pastille(p.images[0], x, y, 1), _joues_et_front(p)
        # Bouche fermée : le centre est sur les lèvres, plus rouges et plus sombres que la peau.
        self.assertGreater(levres[0] - levres[1], peau[0] - peau[1] + 0.03)
        self.assertLess(levres[1], peau[1] - 0.08)
        # L'iris est sombre, et le point bas de la lèvre intérieure (14) est sous le point haut (13).
        self.assertLess(_pastille(p.images[0], *_point(p, 468), 1).mean(), 0.3)
        self.assertGreater(_point(p, 14)[1], _point(p, 13)[1])
        self.assertGreater(_point(p, 152)[1], _point(p, 10)[1])

    def test_les_huit_cas_se_fabriquent(self):
        from tests.visage_essai import CAS, PriseEssai

        self.assertEqual(
            CAS,
            {
                "trop-blanc": {"exposition": 0.25},
                "trop-sombre": {"exposition": -0.30},
                "jaune": {"temperature": 1.0},
                "lumiere-qui-change": {"derive": 0.15},
                "main-devant-bouche": {"main": True},
                "visage-perdu": {"perdu": (0.5, 1.5)},
                "dents-langue-gencive": {"bouche": "dents"},
                "barbe": {"barbe": True},
            },
        )
        temoin = _fabriquer(duree_sec=2.0)
        for nom, arguments in CAS.items():
            with self.subTest(cas=nom):
                p = _fabriquer(duree_sec=2.0, **arguments)
                self.assertIsInstance(p, PriseEssai)
                self.assertEqual(p.images.shape, temoin.images.shape)
                self.assertNotEqual(p.images.tobytes(), temoin.images.tobytes())

    def test_exposition_temperature_et_derive(self):
        temoin = _fabriquer()
        mur = _pastille(temoin.images[0], 8, 8)
        peau = _joues_et_front(temoin)
        blanc, sombre = _fabriquer(exposition=0.25), _fabriquer(exposition=-0.30)
        self.assertAlmostEqual(float(_pastille(sombre.images[0], 8, 8)[1] / mur[1]), 0.70, delta=0.01)
        self.assertAlmostEqual(float(_joues_et_front(blanc)[1] / peau[1]), 1.25, delta=0.02)
        self.assertEqual(blanc.peau_lab, temoin.peau_lab)  # les valeurs voulues, avant défaut
        jaune = _pastille(_fabriquer(temperature=1.0).images[0], 8, 8)
        self.assertAlmostEqual(float(jaune[0] / mur[0]), 1.12, delta=0.01)
        self.assertAlmostEqual(float(jaune[2] / mur[2]), 0.88, delta=0.01)
        change = _fabriquer(derive=0.15, duree_sec=2.0)
        milieu, fin = (float(_pastille(change.images[k], 8, 8)[1] / mur[1]) for k in (24, 49))
        self.assertAlmostEqual(float(_pastille(change.images[0], 8, 8)[1] / mur[1]), 1.0, delta=0.01)
        self.assertAlmostEqual(milieu, 1.0 + 0.15 * 24 / 49, delta=0.01)
        self.assertAlmostEqual(fin, 1.15, delta=0.01)

    def test_visage_perdu_sans_points_pendant_une_seconde(self):
        p = _fabriquer(duree_sec=2.0, perdu=(0.5, 1.5))
        perdus = [k for k, vu in enumerate(p.piste["trouve"]) if not vu]
        self.assertAlmostEqual(len(perdus) * 0.08, 1.0, delta=0.08)
        self.assertTrue(all(0.5 <= p.piste["t"][k] < 1.5 for k in perdus))
        self.assertTrue(all(v == 0 for k in perdus for xy in p.piste["points"][k] for v in xy))
        self.assertEqual(len(p.piste["luminances"]), sum(p.piste["trouve"]))
        # Le dessin disparaît aussi : il ne reste que le mur là où était la bouche.
        x, y = _centre_bouche(p)
        self.assertLess(float(abs(_pastille(p.images[25], x, y) - _pastille(p.images[25], 8, 8)).max()), 0.02)

    def test_main_devant_la_bouche(self):
        temoin = _fabriquer(duree_sec=2.0)
        p = _fabriquer(duree_sec=2.0, main=True)
        self.assertEqual([m["t"] for m in p.piste["mains"]], [round(k / 25, 3) for k in range(0, 50, 6)])
        x, y = _centre_bouche(p)
        h, w = p.images.shape[1:3]
        for m in p.piste["mains"]:
            self.assertEqual(set(m), {"t", "x", "y", "ouverte", "points"})
            self.assertLess(math.dist((m["x"] * w, m["y"] * h), (x, y)), 0.1 * w)
        self.assertGreater(float(abs(_pastille(p.images[0], x, y, 1) - _pastille(temoin.images[0], x, y, 1)).max()), 0.05)

    def test_la_main_a_la_forme_lue_par_visages(self):
        from aligneur.visages import details_main, recaler_main
        from tests.visage_essai import lab_vers_rgb

        p = _fabriquer(main=True)
        h, w = p.images.shape[1:3]
        main = p.piste["mains"][0]
        pts = main["points"]
        self.assertEqual(len(pts), 21)
        self.assertTrue(all(len(q) == 3 and 0 <= q[0] <= 1 and 0 <= q[1] <= 1 for q in pts))
        reference = details_main([type("P", (), {"x": q[0], "y": q[1], "z": q[2]}) for q in pts], None)
        self.assertEqual(reference["points"], pts)
        # Même calcul que `analyser_tranche` : centre de la paume, puis bouts des doigts loin du poignet.
        self.assertAlmostEqual(main["x"], sum(pts[i][0] for i in (0, 5, 9, 13, 17)) / 5, delta=1e-4)
        self.assertAlmostEqual(main["y"], sum(pts[i][1] for i in (0, 5, 9, 13, 17)) / 5, delta=1e-4)
        loin = sum(math.dist(pts[k][:2], pts[0][:2]) for k in (8, 12, 16, 20)) / 4
        self.assertEqual(main["ouverte"], loin > 1.6 * math.dist(pts[9][:2], pts[0][:2]))
        recalee = recaler_main(main, {"x": w, "largeur": w}, 2 * w)
        self.assertEqual(len(recalee["points"]), 21)
        # Chaque point est sur la main dessinée (ses deux teintes), en particulier devant la bouche.
        teintes = [lab_vers_rgb(p.peau_lab) * 0.92 * ombre for ombre in (1.0, 0.95)]
        for k, q in enumerate(pts):
            with self.subTest(point=k):
                lu = _pastille(p.images[0], q[0] * w, q[1] * h, 0)
                self.assertLess(min(float(abs(lu - t).max()) for t in teintes), 0.03)

    def test_la_barbe_est_texturee(self):
        barbe, nu = _fabriquer(barbe=True), _fabriquer()
        x, y = _point(barbe, 152)

        def ecart_type(p, x, y):
            zone = p.images[0][int(y) - 5: int(y) + 6, int(x) - 5: int(x) + 6]
            return float((zone @ [0.299, 0.587, 0.114]).std())

        joue = (_point(barbe, 468)[0], (_point(barbe, 468)[1] + _point(barbe, 13)[1]) / 2)
        self.assertGreaterEqual(ecart_type(barbe, x, y - 12), 2 * ecart_type(barbe, *joue))
        self.assertGreaterEqual(ecart_type(barbe, x, y - 12), 2 * ecart_type(nu, x, y - 12))
        # Les poils ne dépendent pas de `graine` : seul le grain change.
        autre = _fabriquer(barbe=True, graine=2)
        ici = (int(y) - 12, int(x))
        ecarts = barbe.images[0][ici[0] - 5: ici[0] + 6, ici[1] - 5: ici[1] + 6].astype(int) - autre.images[0][ici[0] - 5: ici[0] + 6, ici[1] - 5: ici[1] + 6]
        self.assertLess(float(abs(ecarts).mean()), 5.0)

    def test_bouche_ouverte_dents_langue_gencive_et_barbe(self):
        import numpy as np
        from tests.visage_essai import DENTS, GENCIVE, LANGUE

        ouverte, dents = _fabriquer(bouche="ouverte"), _fabriquer(bouche="dents")
        ecart = lambda p: _point(p, 14)[1] - _point(p, 13)[1]  # noqa: E731
        self.assertGreater(ecart(ouverte), 4 * ecart(_fabriquer()))
        for nom, couleur in (("dents", DENTS), ("langue", LANGUE), ("gencive", GENCIVE)):
            with self.subTest(partie=nom):
                proches = lambda p: int((np.abs(p.images[0].astype(int) - couleur).max(-1) <= 10).sum())  # noqa: E731
                self.assertGreater(proches(dents), 30)
                self.assertLess(proches(ouverte), 5)
        barbe = _fabriquer(barbe=True)
        menton = lambda p: float(_pastille(p.images[0], _point(p, 152)[0], _point(p, 152)[1] - 12).mean())  # noqa: E731
        self.assertLess(menton(barbe), menton(_fabriquer()) - 0.1)

    def test_arguments_inconnus_refuses(self):
        for arguments in ({"carnation": "verte"}, {"bouche": "grande"}):
            with self.subTest(**arguments), self.assertRaises(ValueError):
                _fabriquer(**arguments)

    def test_video_de_taille_impaire_refusee(self):
        dossier = tempfile.mkdtemp(prefix="visage-essai-")
        self.addCleanup(shutil.rmtree, dossier, ignore_errors=True)
        for largeur, hauteur in ((271, 480), (270, 481)):
            with self.subTest(largeur=largeur, hauteur=hauteur), self.assertRaisesRegex(ValueError, "paires"):
                _fabriquer(largeur=largeur, hauteur=hauteur, dossier=dossier)
        self.assertEqual(os.listdir(dossier), [])

    def test_grande_prise_sans_dossier_refusee(self):
        with self.assertRaises(ValueError):
            _fabriquer(largeur=2160, hauteur=3840, duree_sec=2.0)

    def test_cadence_variable_temps_inegaux(self):
        p = _fabriquer(duree_sec=2.0, cadence_variable=True)
        ecarts = [b - a for a, b in zip(p.temps_sec[:-1], p.temps_sec[1:])]
        self.assertGreater(min(ecarts), 0)
        self.assertGreater(max(ecarts) - min(ecarts), 0.01)
        self.assertAlmostEqual(float(p.temps_sec[-1]), 49 / 25, delta=0.05)
        self.assertEqual(p.piste["t"], [round(float(t), 3) for t in p.temps_sec[::2]])


def _sonder(chemin):
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:frame=best_effort_timestamp_time", "-of", "json", chemin],
        capture_output=True,
        check=True,
    )
    d = json.loads(r.stdout)
    return d["streams"][0], [float(f["best_effort_timestamp_time"]) for f in d["frames"]]


@unittest.skipUnless(AVEC_NUMPY and AVEC_FFMPEG and AVEC_FFPROBE, "numpy / FFmpeg absents")
class TestEcritureVideo(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="visage-essai-")
        self.addCleanup(shutil.rmtree, self.dossier, ignore_errors=True)

    def test_prise_verticale_4k_de_deux_secondes(self):
        p = _fabriquer(largeur=2160, hauteur=3840, duree_sec=2.0, dossier=self.dossier)
        self.assertIsNone(p.images)
        self.assertEqual(os.path.dirname(p.chemin), self.dossier)
        flux, temps = _sonder(p.chemin)
        self.assertEqual((flux["width"], flux["height"]), (2160, 3840))
        self.assertEqual(len(temps), 50)
        self.assertEqual(len(p.piste["t"]), 25)
        self.assertEqual(len(p.piste["luminances"]), 25)

    def test_cadence_variable_relue_par_ffprobe(self):
        p = _fabriquer(duree_sec=1.0, cadence_variable=True, dossier=self.dossier)
        _, temps = _sonder(p.chemin)
        self.assertEqual(len(temps), len(p.temps_sec))
        for lu, voulu in zip(temps, p.temps_sec):
            self.assertAlmostEqual(lu - temps[0], float(voulu), delta=0.001)
        ecarts = [b - a for a, b in zip(temps[:-1], temps[1:])]
        self.assertGreater(max(ecarts) - min(ecarts), 0.01)

    def test_la_video_relue_garde_les_couleurs(self):
        import numpy as np

        p = _fabriquer(dossier=self.dossier)
        r = subprocess.run(
            ["ffmpeg", "-v", "error", "-nostdin", "-i", p.chemin, "-frames:v", "1", "-vf", "scale=in_color_matrix=bt709:in_range=tv,format=rgb24", "-f", "rawvideo", "-"],
            capture_output=True,
            check=True,
        )
        lue = np.frombuffer(r.stdout, np.uint8).reshape(480, 270, 3)
        self.assertLess(float(np.abs(lue.astype(int) - p.images[0]).mean()), 3.0)
        # La joue, canal par canal : une autre matrice de couleur à l'encodage s'y voit, pas sur la moyenne.
        joue = (_point(p, 468)[0], (_point(p, 468)[1] + _point(p, 13)[1]) / 2)
        for canal, ecart in zip("RVB", _pastille(lue, *joue) - _pastille(p.images[0], *joue)):
            with self.subTest(canal=canal):
                self.assertLessEqual(abs(float(ecart)) * 255, 2.5)


@unittest.skipUnless(AVEC_CV2 and AVEC_FFMPEG, "numpy / OpenCV / FFmpeg absents")
class TestTropBlanc(unittest.TestCase):
    def _chaine(self):
        """Passe image sur la prise « trop blanc » (peau foncée) vers la cible : écart ΔE00 avec la même prise sans défaut."""
        import numpy as np
        from aligneur.image import (
            DECODAGE_BT709, Passe, Points, delta_e00, filtre_lut, mesurer_image, mesurer_zones_peau, reglages_video,
        )
        from aligneur.teint import cible_deplacee, regler_vers_cible
        from aligneur.visages import INDICES_POINTS, OVALE

        def lire(exposition):
            p = _fabriquer(carnation="foncee", exposition=exposition)
            img = p.images[0].astype(np.float32) / 255.0
            donnees = {"indices": INDICES_POINTS, "t": p.piste["t"], "points": p.piste["points"], "confiance": p.piste["trouve"]}
            P = Points(donnees, img.shape[1], img.shape[0], 0)
            pts = P.a(float(p.temps_sec[0]))
            ovale = P.liste(pts, OVALE)
            (x0, y0), (x1, y1) = ovale.min(0), ovale.max(0)
            return img, P, pts, (float(x0), float(y0), float(x1 - x0), float(y1 - y0))

        def finie(img, P, pts, boite, reglages):
            """Lab des zones de peau là où l'image finit : passe, puis la conversion de l'export, relue en BT.709."""
            passe = Passe(P, reglages, {}, img.shape)
            sortie = passe.visage(passe.lumiere(img.copy(), pts), pts, 0.0)
            h, w = img.shape[:2]
            brut = (np.clip(sortie, 0, 1) * 65535.0 + 0.5).astype(np.uint16).tobytes()
            r = subprocess.run(
                ["ffmpeg", "-v", "error", "-nostdin", "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", f"{w}x{h}", "-i", "pipe:0",
                 "-filter_complex", f"[0:v]{filtre_lut(None, 0)},{DECODAGE_BT709},format=rgb48le[v]", "-map", "[v]",
                 "-f", "rawvideo", "-pix_fmt", "rgb48le", "pipe:1"],
                input=brut, capture_output=True, check=True,
            )
            return mesurer_zones_peau(np.frombuffer(r.stdout, np.uint16).reshape(h, w, 3).astype(np.float32) / 65535.0, boite)

        temoin = finie(*lire(0.0), {"gain": 1.0, "balance": [1.0, 1.0, 1.0], "decalagePeau": [0.0, 0.0]})
        img, P, pts, boite = lire(0.25)
        depart = reglages_video([mesurer_image(img, P, pts)], {}, None)
        cible = cible_deplacee(dict(zip(("L", "a", "b"), temoin)), None)
        sorties = {}

        def mesurer(reglages):
            sorties[repr(reglages)] = finie(img, P, pts, boite, reglages)
            return sorties[repr(reglages)]

        reglages, _ = regler_vers_cible(mesurer, depart, cible)
        return delta_e00(tuple(sorties[repr(reglages)]), tuple(temoin))

    def test_la_chaine_de_correction_s_execute(self):
        self.assertTrue(math.isfinite(self._chaine()))

    def test_trop_blanc_est_corrige(self):
        self.assertLessEqual(self._chaine(), 3.0)


if __name__ == "__main__":
    unittest.main()
