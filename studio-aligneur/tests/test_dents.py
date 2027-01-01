"""C-06 : dents un peu moins jaunes, sans clignoter. Visage DESSINÉ (`visage_essai`) : des dents dessinées ne prouvent
pas un vrai sourire.
"""
import functools
import importlib.util
import unittest

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_CV2 = importlib.util.find_spec("cv2") is not None

LARGEUR, HAUTEUR = 540, 960
CADENCE = 25.0
CLAIRE = {"jaune": 0.40, "clarte": 7.0}
NATURELLE = {"jaune": 0.35, "clarte": 4.0}


@functools.lru_cache(maxsize=None)
def _scene(carnation: str = "moyenne", exposition: float = 0.0):
    """(zone du visage en RGB 0-1, masques, clarté de la peau) du visage dessiné, dents, langue et gencive visibles."""
    import numpy as np

    from aligneur.couleurs import lab
    from aligneur.image import Points
    from aligneur.peau import masques_visage, zone_visage
    from aligneur.visages import INDICES_POINTS
    from tests.visage_essai import fabriquer_prise

    p = fabriquer_prise(carnation=carnation, exposition=exposition, bouche="dents", largeur=LARGEUR, hauteur=HAUTEUR, duree_sec=0.08)
    donnees = {"indices": INDICES_POINTS, "t": p.piste["t"], "points": p.piste["points"], "confiance": p.piste["trouve"]}
    P = Points(donnees, LARGEUR, HAUTEUR, 0)
    pts = P.a(0.0)
    image = p.images[0].astype(np.float32) / 255.0
    y0, y1, x0, x1 = zone_visage(pts, P, image.shape, 0.12)
    zone = image[y0:y1, x0:x1].copy()
    m = masques_visage(zone.shape[:2], P, pts, (y0, x0))
    m["largeur_image"] = LARGEUR
    peau_l = float(np.median(lab(zone)[..., 0][m["peau"] > 0.9]))
    return zone, m, peau_l


def _proche(zone, couleur, tolerance: float = 10.0, facteur: float = 1.0):
    """Pixels de la zone peints de cette couleur du dessin (sRGB 0-255), au grain près."""
    import numpy as np

    cible = np.array(couleur, np.float32) * facteur
    return np.abs(zone * 255.0 - cible).max(axis=-1) < tolerance


def _retoucher(zone, m, peau_l, poids=1.0, reglage=CLAIRE, plafond=None):
    from aligneur.dents import retoucher_dents_douces

    sortie = zone.copy()
    retoucher_dents_douces(sortie, m, poids, reglage, peau_l, plafond, 2)
    return sortie


def _dents(zone, exposition: float = 0.0):
    from tests.visage_essai import DENTS

    return _proche(zone, DENTS, 10.0, 1 + exposition)


def _baisse_jaune(carnation="moyenne", exposition=0.0, reglage=CLAIRE) -> float:
    from aligneur.couleurs import lab

    zone, m, peau_l = _scene(carnation, exposition)
    sortie = _retoucher(zone, m, peau_l, reglage=reglage)
    dents = _dents(zone, exposition)
    avant, apres = lab(zone)[..., 2][dents], lab(sortie)[..., 2][dents]
    change = abs(apres - avant) > 0.1
    assert change.sum() > 50, "aucune dent corrigée"
    return float(1 - apres[change].mean() / avant[change].mean())


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class Bouche(unittest.TestCase):
    def test_fermee_ouverte_et_entre_les_deux(self):
        from aligneur.dents import poids_bouche

        for ouverture, attendu in ((0.0, 0.0), (0.18, 0.0), (0.25, 0.5), (0.32, 1.0), (0.9, 1.0)):
            instants, poids = poids_bouche([0.0, 1.0], [ouverture, ouverture], CADENCE)
            self.assertEqual(len(instants), len(poids))
            for v in poids:
                self.assertAlmostEqual(float(v), attendu, places=5, msg=f"ouverture {ouverture}")

    def test_plus_de_seuil_net_et_courbe_de_la_video_entiere(self):
        import numpy as np

        from aligneur.dents import poids_bouche

        t = np.arange(50) / CADENCE
        instants, poids = poids_bouche(t, np.where(t < 1.0, 0.0, 0.6), CADENCE)
        self.assertTrue(((poids > 0.05) & (poids < 0.95)).any(), "aucune image entre fermée et ouverte")
        self.assertEqual((float(poids[0]), float(poids[-1])), (0.0, 1.0))
        # Aucun état : deux lectures du même instant, quelle que soit la tranche, donnent la même valeur.
        self.assertEqual(float(np.interp(1.0, instants, poids)), float(np.interp(1.0, *poids_bouche(t, np.where(t < 1.0, 0.0, 0.6), CADENCE))))

    def test_sans_mesure(self):
        from aligneur.dents import poids_bouche

        instants, poids = poids_bouche([], [], CADENCE)
        self.assertEqual((len(instants), len(poids)), (0, 0))


@unittest.skipUnless(AVEC_NUMPY and AVEC_CV2, "numpy ou OpenCV absent")
class Dents(unittest.TestCase):
    def test_ouverture_qui_tremble_un_point_de_clarte_au_plus_entre_deux_images(self):
        import numpy as np

        from aligneur.couleurs import lab
        from aligneur.dents import poids_bouche

        zone, m, peau_l = _scene()
        dents = _dents(zone)
        t = np.arange(50) / CADENCE
        rng = np.random.default_rng(3)
        for ouvertures in (0.25 + rng.uniform(-0.03, 0.03, 50), 0.25 + 0.03 * (-1.0) ** np.arange(50)):
            instants, poids = poids_bouche(t, ouvertures, CADENCE)
            clartes = [float(lab(_retoucher(zone, m, peau_l, float(np.interp(x, instants, poids))))[..., 0][dents].mean()) for x in t]
            self.assertLessEqual(float(np.abs(np.diff(clartes)).max()), 1.0)

    def test_langue_et_gencive_intactes(self):
        import numpy as np

        from aligneur.couleurs import lab
        from tests.visage_essai import GENCIVE, LANGUE

        zone, m, peau_l = _scene()
        sortie = _retoucher(zone, m, peau_l)
        for nom, couleur in (("langue", LANGUE), ("gencive", GENCIVE)):
            ici = _proche(zone, couleur) & (m["bouche"] > 0.5)
            self.assertGreater(int(ici.sum()), 20, nom)
            ecart = np.linalg.norm(lab(sortie)[ici] - lab(zone)[ici], axis=-1)
            self.assertLess(float(ecart.max()), 1.0, nom)

    def test_dents_deja_blanches_pas_d_effet_papier(self):
        import cv2
        import numpy as np

        from aligneur.couleurs import delta_e00, lab

        zone, m, peau_l = _scene()
        zone = zone.copy()
        blanc = cv2.cvtColor(np.array([[[90.0, 0.0, 3.0]]], np.float32), cv2.COLOR_Lab2RGB)[0, 0]
        dents = _dents(zone)
        zone[dents] = blanc
        for reglage in (NATURELLE, CLAIRE):
            sortie = _retoucher(zone, m, peau_l, reglage=reglage, plafond=88.0)
            avant, apres = lab(zone)[dents], lab(sortie)[dents]
            self.assertLess(max(delta_e00(x, y) for x, y in zip(avant.tolist(), apres.tolist())), 1.0)
            self.assertLessEqual(float(apres[:, 0].max()), float(avant[:, 0].max()) + 0.01)

    def test_le_jaune_est_retire_par_degres_de_b_3_a_8(self):
        import cv2
        import numpy as np

        from aligneur.couleurs import lab

        zone, m, peau_l = _scene()
        dents = _dents(zone)
        parts = []
        for b in (3.0, 5.5, 8.0, 17.0):
            teinte = zone.copy()
            teinte[dents] = cv2.cvtColor(np.array([[[82.0, 0.0, b]]], np.float32), cv2.COLOR_Lab2RGB)[0, 0]
            avant = lab(teinte)[..., 2][dents]
            apres = lab(_retoucher(teinte, m, peau_l))[..., 2][dents]
            # La médiane : les dents rognées au bord des lèvres restent telles quelles.
            parts.append(float(1 - np.median(apres) / np.median(avant)))
        for part, attendu in zip(parts, (0.0, 0.20, 0.40, 0.40)):
            self.assertAlmostEqual(part, attendu, delta=0.02, msg=parts)

    def test_la_clarte_s_arrete_au_plafond(self):
        from aligneur.couleurs import lab

        zone, m, peau_l = _scene()
        dents = _dents(zone)
        avant = lab(zone)[..., 0][dents]
        plafond = float(avant.max()) + 1.0
        apres = lab(_retoucher(zone, m, peau_l, plafond=plafond))[..., 0][dents]
        self.assertLessEqual(float(apres.max()), plafond + 0.1)
        self.assertGreaterEqual(float((apres - avant).min()), -0.1)

    def test_quarante_pour_cent_de_jaune_au_plus_meme_si_on_demande_plus(self):
        for reglage in (NATURELLE, CLAIRE, {"jaune": 1.0, "clarte": 50.0}):
            self.assertLessEqual(_baisse_jaune(reglage=reglage), 0.40 + 0.005)

    def test_meme_effet_sur_toutes_les_carnations(self):
        baisses = [_baisse_jaune(c) for c in ("claire", "moyenne", "foncee")]
        self.assertLessEqual(max(baisses) - min(baisses), 0.03, baisses)
        self.assertGreater(min(baisses), 0.25, baisses)

    def test_image_sombre_les_dents_sont_encore_corrigees(self):
        self.assertGreater(_baisse_jaune(exposition=-0.30), 0.20)

    def test_bouche_fermee_ou_reglage_nul_rien_ne_bouge(self):
        import numpy as np

        zone, m, peau_l = _scene()
        for sortie in (_retoucher(zone, m, peau_l, poids=0.0), _retoucher(zone, m, peau_l, reglage={"jaune": 0.0, "clarte": 0.0})):
            self.assertTrue(np.array_equal(sortie, zone))

    def test_hors_de_la_bouche_rien_ne_bouge(self):
        import numpy as np

        zone, m, peau_l = _scene()
        sortie = _retoucher(zone, m, peau_l)
        dehors = m["bouche"] < 0.5
        self.assertTrue(np.array_equal(sortie[dehors], zone[dehors]))

    def test_plafond_lu_sur_le_blanc_de_l_oeil(self):
        import numpy as np

        from aligneur.couleurs import lab
        from aligneur.dents import plafond_dents

        zone, m, _ = _scene()
        attendu = float(np.percentile(lab(zone)[..., 0][m["yeux"] > 0.6], 90)) - 2
        self.assertAlmostEqual(plafond_dents([(zone, m), (zone, m)]), attendu, places=4)
        aveugle = {**m, "yeux": np.zeros_like(m["yeux"])}
        self.assertIsNone(plafond_dents([(zone, aveugle)]))
        self.assertIsNone(plafond_dents([]))


if __name__ == "__main__":
    unittest.main()
