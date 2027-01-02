"""C-05 : gardes du visage. La retouche s'efface au lieu de baver, sur des prises FABRIQUÉES (`visage_essai`).

Une barbe, une main ou un cou DESSINÉS ne prouvent pas le rendu sur une vraie prise : les seuils relevés ici sont des
valeurs de départ, à confirmer par mesure avant l'allumage.
"""
import functools
import importlib.util
import json
import os
import tempfile
import unittest
from unittest import mock

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_CV2 = AVEC_NUMPY and importlib.util.find_spec("cv2") is not None

LARGEUR, HAUTEUR, IPS = 540, 960, 25
CARNATIONS = ("claire", "moyenne", "foncee")
DOSSIER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "aligneur")


@functools.lru_cache(maxsize=None)
def _prise(carnation="moyenne", duree=0.6, main=False, barbe=False, perdu=None, bouche="fermee"):
    import numpy as np

    from aligneur.image import Points
    from aligneur.visages import INDICES_POINTS, combler
    from tests.visage_essai import fabriquer_prise

    p = fabriquer_prise(carnation=carnation, main=main, barbe=barbe, perdu=perdu, bouche=bouche, largeur=LARGEUR,
                        hauteur=HAUTEUR, duree_sec=duree)
    # Comme `/visages` : les points d'un visage perdu sont interpolés par `combler`.
    brut = np.array(p.piste["points"], np.float64)
    plat = combler(p.piste["t"], brut.reshape(len(brut), -1), p.piste["trouve"])
    p.piste["points"] = plat.reshape(brut.shape).tolist()
    donnees = {"indices": INDICES_POINTS, "t": p.piste["t"], "points": p.piste["points"], "confiance": p.piste["trouve"]}
    return p, Points(donnees, LARGEUR, HAUTEUR, 0)


def _image(p, k):
    import numpy as np

    return p.images[k].astype(np.float32) / 255.0


def _passes(p, P, crans=None, piste=None):
    """(passe gardée, passe sans gardes, gardes) avec les réglages que mesure la première image."""
    from aligneur.image import Gardes, Passe, mesurer_image, reglages_video

    mesure = mesurer_image(_image(p, 0), P, P.a(0.0))
    reglages = reglages_video([mesure], crans or {}, None)
    gardes = Gardes(P, {"mains": p.piste["mains"]} if piste is None else piste, reglages, mesure["peauLab"],
                    len(p.images) / IPS, IPS, 0)
    forme = (HAUTEUR, LARGEUR)
    return Passe(P, reglages, crans or {}, forme, gardes=gardes), Passe(P, reglages, crans or {}, forme), gardes


def _technique_de(passe, f, P, k):
    """L'image sans aucune retouche du visage : anti-grain, gain, balance et lumière."""
    from aligneur.image import zone_visage

    pts = P.a(k / IPS)
    return passe.lumiere(passe.anti_grain(f, zone_visage(pts, P, f.shape, 0.2)), pts)


def _technique(passe, p, P, k, confiance):
    passe.confiance = confiance
    return _technique_de(passe, _image(p, k), P, k)


def _derouler(carnation="moyenne", n=4, **kw):
    """(prise, points, sortie gardée, référence sans retouche) de la dernière des `n` premières images."""
    p, P = _prise(carnation, **kw)
    passe, technique, _ = _passes(p, P)
    for k in range(n):
        sortie = passe.traiter(_image(p, k), k / IPS, 0.0)
        reference = _technique(technique, p, P, k, passe.confiance)
    return p, P, sortie, reference


def _zone_sous(P, dx, dy):
    """Masque de l'image : |x| < dx demi-largeurs du visage et dy[0] < y < dy[1] demi-hauteurs, autour de son centre."""
    import numpy as np

    from aligneur.visages import OVALE

    o = P.liste(P.a(0.0), OVALE)
    cx, cy = o[:, 0].mean(), o[:, 1].mean()
    rx, ry = (o[:, 0].max() - o[:, 0].min()) / 2, (o[:, 1].max() - o[:, 1].min()) / 2
    yy, xx = np.mgrid[0:HAUTEUR, 0:LARGEUR]
    return (np.abs((xx - cx) / rx) < dx) & ((yy - cy) / ry > dy[0]) & ((yy - cy) / ry < dy[1])


def _detail(image_rgb, zone) -> float:
    from aligneur.image import detail_fin

    return float(detail_fin(image_rgb)[zone].std())


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class CalculsPurs(unittest.TestCase):
    def test_confiance_nulle_sans_visage_et_pas_de_un_sixieme_au_plus(self):
        import numpy as np

        from aligneur.gardes_visage import FONDU_IMAGES, confiance_retouche

        p, P = _prise(duree=2.0, perdu=(0.5, 1.5))
        for cadence in (IPS, 30):
            with self.subTest(cadence=cadence):
                temps, valeurs = confiance_retouche(P.t, P.ok, cadence)
                lu = np.interp(np.arange(0, 2 * cadence) / cadence, temps, valeurs)
                perdues = [k for k in range(2 * cadence) if 0.5 <= k / cadence < 1.5]
                self.assertEqual(float(lu[perdues].max()), 0.0)
                self.assertEqual(float(lu[0]), 1.0)
                self.assertAlmostEqual(float(lu[-1]), 1.0)
                self.assertLessEqual(float(np.abs(np.diff(lu)).max()), 1 / FONDU_IMAGES + 1e-9)

    def test_confiance_aux_bords_de_la_video(self):
        import numpy as np

        from aligneur.gardes_visage import confiance_retouche

        t = [0.0, 0.08, 0.16]
        self.assertEqual(float(np.interp(0.0, *confiance_retouche(t, [False, True, True], IPS))), 0.0)
        self.assertEqual(float(np.interp(0.5, *confiance_retouche(t, [True, True, False], IPS))), 0.0)
        self.assertEqual(confiance_retouche(t, [True] * 3, IPS), ([0.0], [1.0]))

    def test_surface_et_part_incertaine(self):
        from aligneur.gardes_visage import part_incertaine, surface_plausible

        surfaces = [100, 100, 100, 59, 61, 114, 116, 100, 100, 100]
        trouve = [True] * 9 + [False]
        self.assertEqual(surface_plausible(surfaces, trouve), [True, True, True, False, True, True, False, True, True, False])
        self.assertAlmostEqual(part_incertaine(trouve, surfaces), 0.3)
        self.assertEqual(part_incertaine([], []), 0.0)

    def test_aucune_fonction_ne_deplace_un_pixel(self):
        for nom in ("image", "peau", "gardes_visage"):
            with open(os.path.join(DOSSIER, f"{nom}.py"), encoding="utf-8") as f:
                source = f.read()
            for mot in ("remap", "warpAffine", "warpPerspective", "seamlessClone", "inpaint"):
                self.assertNotIn(mot, source, nom)


@unittest.skipUnless(AVEC_CV2, "numpy ou OpenCV absent")
class Mains(unittest.TestCase):
    def _masque(self, mains, t):
        from aligneur.gardes_visage import masque_mains

        return masque_mains(mains, t, (100, 100), (0, 0), (100.0, 100.0), 100.0)

    def _main(self, t, x):
        return {"t": t, "points": [[x + 0.05 * (k % 3), 0.4 + 0.05 * (k % 7), 0.0] for k in range(21)]}

    def test_rien_sans_main_ni_points(self):
        self.assertIsNone(self._masque([], 0.0))
        self.assertIsNone(self._masque([{"t": 0.0, "x": 0.5, "y": 0.5}], 0.0))
        self.assertIsNone(self._masque([self._main(0.0, 0.5)], 2.0))

    def test_reunion_et_jamais_d_interpolation(self):
        m = self._masque([self._main(0.0, 0.1), self._main(0.48, 0.8)], 0.24)
        self.assertGreater(float(m[50, 15]), 0.99)
        self.assertGreater(float(m[50, 85]), 0.99)
        self.assertLess(float(m[50, 50]), 0.01)

    def test_deux_lectures_trop_espacees_ne_sont_pas_reliees(self):
        mains = [self._main(0.0, 0.1), self._main(0.96, 0.8)]
        self.assertIsNone(self._masque(mains, 0.48))
        self.assertIsNotNone(self._masque(mains, 0.2))


@unittest.skipUnless(AVEC_CV2, "numpy ou OpenCV absent")
class Reglages(unittest.TestCase):
    """Les deux seuils relevés sur les prises fabriquées, pour les trois carnations."""

    def _zone_visage(self, carnation, barbe):
        import cv2

        from aligneur.image import lab, masques_visage, zone_visage

        p, P = _prise(carnation, barbe=barbe)
        passe = _passes(p, P)[1]
        for k in range(5):
            f = passe.anti_grain(_image(p, k), zone_visage(P.a(k / IPS), P, (HAUTEUR, LARGEUR), 0.2))
        pts = P.a(4 / IPS)
        y0, y1, x0, x1 = zone_visage(pts, P, f.shape, 0.12)
        z = f[y0:y1, x0:x1]
        m = masques_visage(z.shape[:2], P, pts, (y0, x0))
        menton = _zone_sous(P, 0.45, (0.65, 0.9))[y0:y1, x0:x1]
        return z - cv2.GaussianBlur(z, (0, 0), 2.0), lab(z), m["peau"], menton

    def test_reglage_du_seuil_de_barbe(self):
        import numpy as np

        from aligneur.gardes_visage import TEXTURE_BARBE, TEXTURE_PEAU, texture

        for carnation in CARNATIONS:
            with self.subTest(carnation=carnation):
                for barbe in (False, True):
                    detail, _, peau, menton = self._zone_visage(carnation, barbe)
                    mediane = float(np.median(texture(detail, peau)[menton]))
                    # Relevé : peau nue ≈ 0,004 ; barbe de 0,06 (foncée) à 0,12 (claire).
                    if barbe:
                        self.assertGreater(mediane, TEXTURE_BARBE)
                    else:
                        self.assertLess(mediane, TEXTURE_PEAU)

    def test_reglage_de_l_ecart_a_la_peau(self):
        import numpy as np

        from aligneur.gardes_visage import ECART_PEAU, HORS_PEAU_MAX, ecart_peau, hors_peau

        for carnation in CARNATIONS:
            with self.subTest(carnation=carnation):
                _, couleurs, peau, _ = self._zone_visage(carnation, False)
                reference = np.median(couleurs[peau > 0.6], axis=0)
                # Relevé : 99 % de la peau nue sous 4 ; un mur neutre ou un col blanc à 19 au moins.
                self.assertLess(float(np.percentile(ecart_peau(couleurs, reference)[peau > 0.5], 99)), ECART_PEAU / 2)
                self.assertGreater(float(np.hypot(reference[1], reference[2])), ECART_PEAU)
                self.assertLess(hors_peau(couleurs, peau, reference), HORS_PEAU_MAX)
                blanc = couleurs.copy()
                blanc[peau.shape[0] // 2 :, :, 1:] = 0
                self.assertGreater(hors_peau(blanc, peau, reference), HORS_PEAU_MAX)


@unittest.skipUnless(AVEC_CV2, "numpy ou OpenCV absent")
class Retouche(unittest.TestCase):
    def test_visage_perdu_aucun_pixel_retouche(self):
        """Sans les gardes, la retouche continue sur le mur (points interpolés) ; avec, la sortie est la technique."""
        import numpy as np

        p, P = _prise(duree=2.0, perdu=(0.5, 1.5))
        passe, technique, _ = _passes(p, P)
        sans = _passes(p, P)[1]
        for k in range(int(0.4 * IPS), 38):
            sortie = passe.traiter(_image(p, k), k / IPS, 0.0)
            ancienne = sans.traiter(_image(p, k), k / IPS, 0.0)
            reference = _technique(technique, p, P, k, passe.confiance)
            if k / IPS >= 0.5:
                np.testing.assert_array_equal(sortie, reference)
                self.assertTrue((ancienne != reference).any())

    def test_la_main_n_est_ni_lissee_ni_teintee(self):
        import cv2
        import numpy as np

        from tests.visage_essai import _Geometrie, _dessiner_main

        _, P, sortie, reference = _derouler(main=True)
        main = np.zeros((HAUTEUR, LARGEUR, 3), np.float32)
        _dessiner_main(main, _Geometrie(LARGEUR, HAUTEUR), np.ones(3, np.float32))
        # Aux bords près : le bas de la paume dessinée dépasse de quelques pixels l'enveloppe des points élargie.
        dedans = cv2.erode((main[..., 0] > 0).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
        self.assertGreater(int(dedans.sum()), 2000)
        np.testing.assert_allclose(sortie[dedans], reference[dedans], atol=1 / 255)
        self.assertGreater(float(np.abs(sortie - reference).max()), 5 / 255)

    def test_la_barbe_garde_son_detail(self):
        for carnation in CARNATIONS:
            with self.subTest(carnation=carnation):
                _, P, sortie, reference = _derouler(carnation, barbe=True)
                barbe = _zone_sous(P, 0.45, (0.65, 0.9))
                self.assertGreaterEqual(_detail(sortie, barbe), 0.95 * _detail(reference, barbe))
                self.assertGreater(float(abs(sortie - reference).max()), 5 / 255, "la retouche doit rester active")

    def test_un_objet_raye_devant_le_bas_du_visage_n_est_pas_retouche(self):
        """Texturé mais coloré : ce n'est pas une barbe, le masque est faux et la retouche s'efface."""
        import numpy as np

        for nom, bleu in (("vif", (0.10, 0.25, 0.85)), ("sombre", (0.05, 0.10, 0.40))):
            with self.subTest(bleu=nom):
                p, P = _prise()
                passe, technique, _ = _passes(p, P)
                objet = _zone_sous(P, 0.7, (0.35, 0.95))
                f = _image(p, 0)
                rayures = objet & ((np.arange(HAUTEUR) // 3 % 2 == 0)[:, None])
                f[objet] = 0.85
                f[rayures] = bleu
                sortie = passe.traiter(f.copy(), 0.0, 0.0)
                reference = technique.lumiere(f.copy(), P.a(0.0))
                self.assertTrue(passe.masque_refuse)
                np.testing.assert_array_equal(sortie, reference)

    def test_la_peau_garde_son_grain(self):
        for carnation in CARNATIONS:
            with self.subTest(carnation=carnation):
                _, P, sortie, reference = _derouler(carnation)
                joue = _zone_sous(P, 0.6, (0.05, 0.3))
                self.assertGreaterEqual(_detail(sortie, joue), 0.80 * _detail(reference, joue))

    def test_rien_ne_change_hors_du_visage_et_du_cou(self):
        import cv2
        import numpy as np

        from aligneur.teint import masque_visage_cou
        from aligneur.visages import OVALE

        _, P, sortie, reference = _derouler()
        ovale = P.liste(P.a(0.0), OVALE)
        forme = (masque_visage_cou((HAUTEUR, LARGEUR), ovale) > 0).astype(np.uint8)
        # Le support des masques (> 1/1024) déborde de l'ovale par leur flou : moins de 0,2 largeur de visage.
        marge = int(0.2 * (ovale[:, 0].max() - ovale[:, 0].min()))
        dehors = cv2.dilate(forme, np.ones((2 * marge + 1, 2 * marge + 1), np.uint8)) == 0
        self.assertGreater(float(dehors.mean()), 0.5)
        np.testing.assert_array_equal(sortie[dehors], reference[dehors])

    def test_pas_de_ligne_au_menton(self):
        from aligneur.image import delta_e00, lab

        for carnation in CARNATIONS:
            with self.subTest(carnation=carnation):
                p, P = _prise(carnation)
                passe = _passes(p, P)[0]
                # La prise fabriquée n'a pas de cou : un aplat de sa peau est posé sous le menton.
                # La jonction : du menton à 0,15 visage dessous.
                cou = _zone_sous(P, 0.4, (1.0, 1.3))
                joue = _zone_sous(P, 0.6, (0.05, 0.3))
                for k in range(3):
                    f = _image(p, k)
                    f[cou] = f[joue].mean(0)
                    passe.mesurer_gardes = k == 2
                    sortie = passe.traiter(f, k / IPS, 0.0)
                mesure = passe.mesures_gardes[0]
                self.assertLessEqual(mesure["ecartCouApres"], mesure["ecartCouAvant"] + 1.0)
                # Contrôle indépendant, contre la même image sans retouche du visage.
                technique = _passes(p, P)[1]
                menton = _zone_sous(P, 0.4, (0.78, 0.97))
                for k in range(3):
                    g = _image(p, k)
                    g[cou] = g[joue].mean(0)
                    sans = _technique_de(technique, g, P, k)
                avant_e, apres_e = (delta_e00(tuple(lab(x)[menton].mean(0)), tuple(lab(x)[cou].mean(0))) for x in (sans, sortie))
                self.assertLessEqual(apres_e, avant_e + 1.0, (avant_e, apres_e, mesure))

    def test_le_cou_est_teinte_mais_pas_le_col(self):
        import numpy as np

        p, P = _prise()
        passe, technique, _ = _passes(p, P, crans={"mine": 1.0})
        cou = _zone_sous(P, 0.4, (1.04, 1.25))
        col = _zone_sous(P, 0.8, (1.32, 1.6))
        peau = _image(p, 0)[_zone_sous(P, 0.6, (0.05, 0.3))].mean(0)

        def habillee(f):
            f[_zone_sous(P, 0.5, (1.0, 1.32))] = peau
            f[col] = 0.92
            return f

        sortie = passe.traiter(habillee(_image(p, 0)), 0.0, 0.0)
        pts = P.a(0.0)
        reference = technique.lumiere(habillee(_image(p, 0)), pts)
        self.assertGreater(float(np.abs(sortie[cou] - reference[cou]).mean()), 1 / 255)
        np.testing.assert_array_equal(sortie[col], reference[col])

    def test_deux_tranches_se_raccordent(self):
        import numpy as np

        p, P = _prise(duree=1.6, perdu=(0.3, 0.5), main=True, bouche="dents")
        continue_, suivante = _passes(p, P)[0], _passes(p, P)[0]
        debut = 25
        for k in range(debut + 1):
            a = continue_.traiter(_image(p, k), k / IPS, 1.0).copy()
        # La tranche suivante repart avec les dix images de mise en route.
        for k in range(debut - 10, debut + 1):
            b = suivante.traiter(_image(p, k), k / IPS, 1.0).copy()
        np.testing.assert_allclose(a, b, atol=1 / 255)

    def test_masque_invraisemblable_le_poids_descend_d_un_sixieme_par_image(self):
        p, P = _prise()
        passe, _, gardes = _passes(p, P)
        passe.traiter(_image(p, 0), 0.0, 0.0)
        self.assertEqual(passe.garde_masque, 1.0)
        gardes.mediane *= 3  # l'ovale devient bien trop petit pour la vidéo
        for k in range(1, 7):
            passe.traiter(_image(p, k), k / IPS, 0.0)
            self.assertAlmostEqual(passe.garde_masque, 1 - k / 6)
            self.assertTrue(passe.masque_refuse)


def _executer(parametres: dict, p=None):
    """`executer_passe` sans FFmpeg, sur une prise fabriquée : (résultat, images écrites, arguments de `Passe`)."""
    import numpy as np

    from aligneur import image
    from aligneur.visages import INDICES_POINTS
    from tests.test_p06a_lissage import SONDE_PASSE

    p = p or _prise(duree=0.4)[0]
    sonde = {**SONDE_PASSE, "largeur": LARGEUR, "hauteur": HAUTEUR, "duree": len(p.images) / IPS}
    points = {"indices": INDICES_POINTS, "t": p.piste["t"], "points": p.piste["points"], "confiance": p.piste["trouve"]}
    ecrites: list[bytes] = []
    arguments: list[tuple] = []
    vraie_passe = image.Passe

    def lire(_source, _filtre, _w, _h, debut, longueur, **_kw):
        premier = max(0, int(round(debut * IPS)))
        for k in range(premier, min(len(p.images), premier + max(1, int(round(longueur * IPS))))):
            yield (p.images[k].astype(np.uint16) * 257).tobytes()

    def encodeur(chemin, *_a, **_kw):
        with open(chemin, "wb"):
            pass
        faux = mock.Mock(returncode=0)
        faux.stdin.write.side_effect = lambda a: ecrites.append(a.tobytes())
        return faux

    def passe(*a, **kw):
        arguments.append((len(a), sorted(kw)))
        return vraie_passe(*a, **kw)

    def executer(cmd, **_kw):
        os.makedirs(os.path.dirname(cmd[-1]), exist_ok=True)
        with open(cmd[-1], "wb"):
            pass
        return mock.Mock(stdout=b"", returncode=0)

    with tempfile.TemporaryDirectory(prefix="gardes-") as dossier:
        demande = {"source": os.path.join(dossier, "prise.mov"), "depots": {"image": os.path.join(dossier, "s", "i.mp4")},
                   "parametres": {"etape": "passe", "points": "points", "cles": {"image": "x/image.mp4"}, **parametres}}
        with mock.patch.object(image, "sonder", return_value=sonde), \
                mock.patch.object(image, "lire_images", side_effect=lire), \
                mock.patch.object(image, "lire_json_gz", return_value=points), \
                mock.patch.object(image, "Passe", side_effect=passe), \
                mock.patch.object(image, "encodeur", side_effect=encodeur), \
                mock.patch.object(image, "executer", side_effect=executer), \
                mock.patch.object(image, "deposer_fichier", return_value=None), \
                mock.patch.object(image, "nettoyer_dossier", return_value=None):
            resultat = image.executer_passe(demande, dossier, lambda _p: None)
    return resultat, ecrites, arguments


@unittest.skipUnless(AVEC_CV2, "numpy ou OpenCV absent")
class PasseEntiere(unittest.TestCase):
    CLES = {"imagesIncertaines", "partIncertaine", "masquesRefuses", "retoucheCoupee", "raison", "detailConserve",
            "ecartCouAvant", "ecartCouApres", "mainsSansPoints", "pisteAbsente"}

    def test_reglage_absent_ou_autre_que_true_rien_ne_change(self):
        reference, images, arguments = _executer({})
        self.assertNotIn("gardes", reference)
        self.assertEqual(arguments, [(5, [])])
        for valeur in (False, None, 1, "true"):
            with self.subTest(valeur=valeur):
                resultat, autres, arguments = _executer({"gardesVisage": valeur})
                self.assertEqual(autres, images)
                self.assertEqual(resultat, reference)
                self.assertEqual(arguments, [(5, [])])

    def test_allume_rend_des_nombres_et_des_oui_non(self):
        resultat, images, arguments = _executer({"gardesVisage": True})
        self.assertEqual(arguments, [(5, ["gardes"])])
        gardes = resultat["gardes"]
        self.assertEqual(set(gardes), self.CLES)
        self.assertFalse(gardes["retoucheCoupee"])
        self.assertIsNone(gardes["raison"])
        self.assertEqual((gardes["imagesIncertaines"], gardes["masquesRefuses"]), (0, 0))
        self.assertGreater(gardes["detailConserve"], 0.5)
        self.assertNotEqual(images, _executer({})[1])

    def test_plus_de_10_pour_cent_incertain_coupe_la_retouche(self):
        p = _prise(duree=2.0, perdu=(0.5, 0.75))[0]
        resultat, images, _ = _executer({"gardesVisage": True}, p)
        gardes = resultat["gardes"]
        self.assertGreater(gardes["partIncertaine"], 0.10)
        self.assertTrue(gardes["retoucheCoupee"])
        self.assertEqual(gardes["raison"], "visage-incertain")
        self.assertEqual(len(images), 50)

    def test_coupee_aucune_fonction_de_retouche(self):
        from aligneur import image

        p = _prise(duree=2.0, perdu=(0.5, 0.75))[0]

        def interdit(*_a, **_kw):
            raise AssertionError("retouche appelée alors qu'elle est coupée")

        with mock.patch.object(image, "adoucir_peau", side_effect=interdit), \
                mock.patch.object(image, "teinter_peau", side_effect=interdit), \
                mock.patch.object(image, "retoucher_dents", side_effect=interdit):
            resultat, images, _ = _executer({"gardesVisage": True}, p)
        self.assertTrue(resultat["gardes"]["retoucheCoupee"])
        self.assertEqual(len(images), 50)

    def test_coupee_avec_un_niveau_de_retouche_la_passe_se_fait_au_niveau_aucun(self):
        """Avec `retouche` (C-02b), « coupée » vaut les cinq facteurs à 0, lumière locale comprise."""
        p = _prise(duree=2.0, perdu=(0.5, 0.75))[0]
        niveau = {"lumiere": 1.0, "mine": 1.0, "lissage": 0.5, "cernesYeux": 1.0, "dents": 1.0}
        aucun = {nom: 0.0 for nom in niveau}
        resultat, images, _ = _executer({"gardesVisage": True, "retouche": niveau}, p)
        _, attendues, _ = _executer({"retouche": aucun}, p)
        self.assertTrue(images == attendues, "images différentes du niveau « Aucun »")
        appliques = resultat["parametresAppliques"]
        self.assertEqual([appliques[k] for k in ("retoucheLumiere", "retoucheMine", "retoucheLissage", "retoucheCernesYeux", "retoucheDents")], [0.0] * 5)


def _longue(secondes: int):
    """Une prise courte dont la piste dure `secondes` : les images se répètent, le visage est suivi tout du long."""
    import types

    p = _prise(duree=1.0)[0]
    n = len(p.piste["t"])
    tours = [(d, k) for d in range(secondes) for k in range(n)]
    piste = {**p.piste, "t": [d + p.piste["t"][k] for d, k in tours], "points": [p.piste["points"][k] for _, k in tours],
             "trouve": [p.piste["trouve"][k] for _, k in tours], "mains": []}
    return types.SimpleNamespace(images=p.images, piste=piste, duree=float(secondes))


def _passe_t6(parametres, p=None, duree=None, clartes=None, reglages_gardes=None, sans_points=False, panne_mesure=False):
    """`executer_passe` sans encodeur : (résultat, images écrites). `clartes(k)` : facteur de la k-ième mesure de lumière
    (une par seconde). `reglages_gardes` : contenu d'un `reglages.json` déjà là."""
    import numpy as np

    from aligneur import image
    from aligneur.visages import INDICES_POINTS
    from tests.test_p06a_lissage import SONDE_PASSE

    p = p or _prise(duree=0.4, bouche="dents")[0]
    duree = duree or getattr(p, "duree", len(p.images) / IPS)
    sonde = {**SONDE_PASSE, "largeur": LARGEUR, "hauteur": HAUTEUR, "duree": duree}
    points = {"indices": INDICES_POINTS, "t": p.piste["t"], "points": p.piste["points"], "confiance": p.piste["trouve"]}
    piste = {"mains": p.piste["mains"], "echantillons": [{"t": t, "bouche": 0.5} for t in p.piste["t"]]}
    ecrites: list[bytes] = []

    def lire(_source, filtre, _w, _h, debut, longueur, **_kw):
        if filtre.startswith("fps=1:"):
            if panne_mesure:
                raise OSError("panne d'essai")
            for k in range(int(duree)):
                yield np.clip(p.images[0] * 257.0 * (clartes(k) if clartes else 1.0), 0, 65535).astype(np.uint16).tobytes()
            return
        premier = int(round(debut * IPS))
        for k in range(premier, premier + max(1, int(round(longueur * IPS)))):
            yield (p.images[k % len(p.images)].astype(np.uint16) * 257).tobytes()

    def encodeur(chemin, *_a, **_kw):
        with open(chemin, "wb"):
            pass
        faux = mock.Mock(returncode=0)
        faux.stdin.write.side_effect = lambda a: ecrites.append(a.tobytes())
        return faux

    def executer(cmd, **_kw):
        os.makedirs(os.path.dirname(cmd[-1]), exist_ok=True)
        with open(cmd[-1], "wb"):
            pass
        return mock.Mock(stdout=b"", returncode=0)

    with tempfile.TemporaryDirectory(prefix="t6-") as dossier:
        if reglages_gardes is not None:
            with open(os.path.join(dossier, "reglages.json"), "w", encoding="utf-8") as f:
                f.write(reglages_gardes)
        demande = {"source": os.path.join(dossier, "prise.mov"), "depots": {"image": os.path.join(dossier, "s", "i.mp4")},
                   "parametres": {"etape": "passe", "piste": "piste", "cles": {"image": "x/image.mp4"},
                                  **({} if sans_points else {"points": "points"}), **parametres}}
        with mock.patch.object(image, "sonder", return_value=sonde), \
                mock.patch.object(image, "lire_images", side_effect=lire), \
                mock.patch.object(image, "lire_json_gz", side_effect=lambda a, *_: points if a == "points" else piste), \
                mock.patch.object(image, "encodeur", side_effect=encodeur), \
                mock.patch.object(image, "executer", side_effect=executer), \
                mock.patch.object(image, "deposer_fichier", return_value=None), \
                mock.patch.object(image, "nettoyer_dossier", return_value=None):
            resultat = image.executer_passe(demande, dossier, lambda _p: None)
    return resultat, ecrites


CIBLE = {"L": 66.0, "a": 14.0, "b": 20.0}
DENTS = {"jaune": 0.4, "clarte": 7.0}
NIVEAU_AUCUN = {"lumiere": 0.0, "mine": 0.0, "lissage": 0.0, "cernesYeux": 0.0, "dents": 0.0}


@unittest.skipUnless(AVEC_CV2, "numpy ou OpenCV absent")
class BranchementT6a(unittest.TestCase):
    """C-03, C-04 et C-06 dans `executer_passe`."""

    def _refuse(self, parametres, mot):
        from aligneur.media import ErreurTravail

        with self.subTest(parametres=parametres):
            with self.assertRaises(ErreurTravail) as c:
                _passe_t6(parametres)
            self.assertIn(mot, str(c.exception))

    def test_parametres_absents_ou_eteints_image_identique(self):
        reference, images = _passe_t6({})
        for parametres in ({"peauCible": None}, {"dents": None}, {"stabiliserLumiere": False}, {"stabiliserLumiere": "true"}):
            with self.subTest(parametres=parametres):
                resultat, autres = _passe_t6(parametres)
                self.assertTrue(autres == images)
                self.assertEqual(resultat, reference)
        self.assertFalse({"teint", "lumiereStable"} & set(reference))

    def test_refus_hors_bornes(self):
        for bloc in ({**CIBLE, "L": 95}, {**CIBLE, "L": 19}, {"a": 14, "b": 20}, "claire"):
            self._refuse({"peauCible": bloc}, "peauCible")
        self._refuse({"peauCible": {**CIBLE, "a": -11}}, "a")
        self._refuse({"peauCible": {**CIBLE, "b": float("nan")}}, "b")
        for bloc in ({**DENTS, "jaune": 0.41}, {**DENTS, "clarte": 7.5}, {"jaune": 0.2}, {**DENTS, "u": 1}, 3):
            self._refuse({"dents": bloc}, "dents")

    def test_teint_vise_rend_un_compte_et_change_l_image(self):
        _, sans = _passe_t6({})
        resultat, avec = _passe_t6({"peauCible": CIBLE, "lookWill": {"peauLab": [60, 10, 10]}})
        self.assertEqual(set(resultat["teint"]), {"cible", "raison", "deltaE00", "tours"})
        self.assertIn(resultat["teint"]["cible"], ("atteinte", "approchee"))
        self.assertIsNotNone(resultat["teint"]["deltaE00"])
        self.assertFalse(avec == sans)
        self.assertNotIn("deltaE00Peau", resultat["mesures"])

    def test_teint_vise_plus_chaud_deplace_la_cible_sans_toucher_la_balance(self):
        neutre, _ = _passe_t6({"peauCible": CIBLE})
        chaud, _ = _passe_t6({"peauCible": CIBLE, "teinte": "plus-chaud"})
        self.assertEqual(chaud["reglages"]["balance"], neutre["reglages"]["balance"])

    def test_teint_peau_illisible_calcul_d_aujourd_hui(self):
        reference, images = _passe_t6({"teinte": "plus-chaud"}, sans_points=True)
        resultat, autres = _passe_t6({"teinte": "plus-chaud", "peauCible": CIBLE}, sans_points=True)
        self.assertEqual(resultat["teint"]["raison"], "peau-illisible")
        self.assertTrue(autres == images)
        self.assertEqual(resultat["reglages"], reference["reglages"])

    def test_teint_reprise_les_reglages_sont_relus(self):
        from aligneur import image

        figes = {"reglages": {"gain": 1.2, "balance": [1, 1, 1], "decalagePeau": [1.0, 1.0], "peauY": 100.0},
                 "teint": {"cible": "atteinte", "raison": None, "deltaE00": 1.0, "tours": 2}}
        with mock.patch.object(image, "regler_vers_cible", side_effect=AssertionError("recalcul")):
            resultat, _ = _passe_t6({"peauCible": CIBLE}, reglages_gardes=json.dumps(figes))
        self.assertEqual((resultat["reglages"], resultat["teint"]), (figes["reglages"], figes["teint"]))
        resultat, _ = _passe_t6({"peauCible": CIBLE}, reglages_gardes="{illisible")
        self.assertIsNotNone(resultat["teint"]["deltaE00"])

    def test_teint_retouche_coupee(self):
        p = _prise(duree=2.0, perdu=(0.5, 0.75))[0]
        resultat, _ = _passe_t6({"peauCible": CIBLE, "gardesVisage": True}, p)
        self.assertEqual(resultat["teint"]["raison"], "retouche-coupee")

    def test_dents_douces_remplacent_le_calcul_d_origine(self):
        from aligneur import image

        with mock.patch.object(image, "retoucher_dents", side_effect=AssertionError("ancien calcul")):
            _, avec = _passe_t6({"dents": DENTS})
            _, eteintes = _passe_t6({"dents": {"jaune": 0, "clarte": 0}})
        self.assertFalse(avec == eteintes)
        with mock.patch.object(image, "retoucher_dents", return_value=None):
            _, sans_etape = _passe_t6({})
        self.assertTrue(eteintes == sans_etape)

    def test_dents_au_niveau_aucun_seule_la_bouche_change(self):
        import numpy as np

        p = _prise(duree=0.4, bouche="dents")[0]
        _, sans = _passe_t6({"retouche": NIVEAU_AUCUN}, p)
        _, avec = _passe_t6({"retouche": NIVEAU_AUCUN, "dents": DENTS}, p)
        a, b = (np.frombuffer(x[0], np.uint16).reshape(HAUTEUR, LARGEUR, 3) for x in (sans, avec))
        lignes, colonnes = np.nonzero((a != b).any(2))
        self.assertGreater(lignes.size, 0)
        self.assertLess(np.ptp(lignes), HAUTEUR * 0.1)
        self.assertLess(np.ptp(colonnes), LARGEUR * 0.25)

    def test_dents_main_devant_la_bouche_intactes(self):
        p = _prise(duree=0.4, bouche="dents", main=True)[0]
        _, sans = _passe_t6({"gardesVisage": True, "dents": {"jaune": 0, "clarte": 0}}, p)
        _, avec = _passe_t6({"gardesVisage": True, "dents": DENTS}, p)
        self.assertTrue(avec == sans)

    def test_lumiere_qui_derive_est_corrigee(self):
        derive = lambda k: 0.85 + 0.02 * k  # noqa: E731
        long = _longue(14)
        _, sans = _passe_t6({}, long)
        resultat, avec = _passe_t6({"stabiliserLumiere": True}, long, clartes=derive)
        constat = resultat["lumiereStable"]
        self.assertEqual(set(constat), {"appliquee", "raison", "variationAvant", "variationApres", "sauts"})
        self.assertTrue(constat["appliquee"])
        self.assertLess(constat["variationApres"], constat["variationAvant"])
        self.assertFalse(avec == sans)
        resultat, fixe = _passe_t6({"stabiliserLumiere": True}, long)
        self.assertEqual((resultat["lumiereStable"]["appliquee"], resultat["lumiereStable"]["raison"]), (False, "stable"))
        self.assertTrue(fixe == sans)

    def test_lumiere_mesure_impossible_la_passe_continue(self):
        _, sans = _passe_t6({})
        resultat, avec = _passe_t6({"stabiliserLumiere": True}, panne_mesure=True)
        self.assertEqual(resultat["lumiereStable"]["raison"], "mesure-impossible")
        self.assertTrue(avec == sans)


if __name__ == "__main__":
    unittest.main()
