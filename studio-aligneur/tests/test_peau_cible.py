"""Teint visé (`visage.peauCible`) : le calcul pur de `teint.py` et la lecture des zones de peau.

Le calcul pur n'a besoin de rien. Les essais sur des prises dessinées demandent numpy, OpenCV et FFmpeg : ils sont
sautés proprement s'ils manquent. Le rendu d'essai fait ici (lumière, retouche, puis UN FFmpeg avec la LUT de l'export,
relu en BT.709) n'est pas encore branché dans `executer_passe`.
"""
import importlib.util
import math
import os
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

from aligneur.couleurs import delta_e00
from aligneur.teint import (
    DECALAGE_MAX,
    GAIN_CIBLE,
    cible_deplacee,
    part_brulee,
    reglages_video,
    regler_vers_cible,
)

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_CHAINE = AVEC_NUMPY and importlib.util.find_spec("cv2") is not None and bool(shutil.which("ffmpeg"))

CIBLE = {"L": 60.0, "a": 14.0, "b": 20.0, "mesure": "apres-lut-bt709", "version": 1}
DEPART = {"gain": 1.0, "balance": [1.02, 1.0, 0.98], "decalagePeau": [0.5, -0.5], "peauY": 120.0}


def _mesures(*valeurs):
    """`mesurer` fabriquée : rend les valeurs l'une après l'autre (la dernière ensuite) et garde les réglages reçus."""
    recus = []

    def mesurer(reglages):
        recus.append(reglages)
        return valeurs[min(len(recus), len(valeurs)) - 1]

    return mesurer, recus


class TestCiblePure(unittest.TestCase):
    def test_cible_deplacee(self):
        self.assertEqual(cible_deplacee(CIBLE, None), (60.0, 14.0, 20.0))
        self.assertEqual(cible_deplacee(CIBLE, "neutre"), (60.0, 14.0, 20.0))
        self.assertEqual(cible_deplacee(CIBLE, "plus-chaud"), (60.0, 15.0, 24.0))
        self.assertEqual(cible_deplacee(CIBLE, "plus-froid"), (60.0, 13.0, 16.0))

    def test_cible_deja_atteinte(self):
        mesurer, recus = _mesures([60.0, 14.0, 20.0])
        reglages, compte = regler_vers_cible(mesurer, DEPART, (60.0, 14.0, 20.0))
        self.assertEqual(reglages, DEPART)
        self.assertEqual(compte, {"cible": "atteinte", "raison": None, "deltaE00": 0.0, "tours": 0})
        self.assertEqual(recus[0], DEPART)

    def test_une_mesure_qui_ne_s_approche_jamais_s_arrete_a_cinq_rendus(self):
        mesurer, recus = _mesures([30.0, 0.0, 0.0])
        reglages, compte = regler_vers_cible(mesurer, DEPART, (60.0, 14.0, 20.0))
        self.assertEqual(len(recus), 5)
        self.assertEqual(compte["cible"], "approchee")
        self.assertEqual(compte["raison"], "trop-sombre")
        self.assertTrue(GAIN_CIBLE[0] <= reglages["gain"] <= GAIN_CIBLE[1])
        for r in recus:
            self.assertTrue(GAIN_CIBLE[0] <= r["gain"] <= GAIN_CIBLE[1])
            self.assertTrue(all(abs(v) <= DECALAGE_MAX for v in r["decalagePeau"]))
            self.assertEqual(r["balance"], DEPART["balance"])

    def test_le_meilleur_essai_est_garde_pas_le_dernier(self):
        mesurer, recus = _mesures([50.0, 14.0, 20.0], [55.0, 14.0, 20.0], [40.0, 14.0, 20.0])
        reglages, compte = regler_vers_cible(mesurer, DEPART, (60.0, 14.0, 20.0))
        self.assertEqual(reglages, recus[1])
        self.assertNotEqual(reglages, recus[-1])
        self.assertEqual(compte["tours"], 4)
        self.assertEqual(compte["cible"], "approchee")
        self.assertAlmostEqual(compte["deltaE00"], delta_e00((55.0, 14.0, 20.0), (60.0, 14.0, 20.0)), places=2)

    def test_arret_des_que_la_cible_est_atteinte(self):
        mesurer, recus = _mesures([50.0, 14.0, 20.0], [52.0, 14.0, 20.0], [54.0, 14.0, 20.0], [59.0, 14.0, 20.0], [60.0, 14.0, 20.0])
        reglages, compte = regler_vers_cible(mesurer, DEPART, (60.0, 14.0, 20.0))
        self.assertEqual(len(recus), 4)
        self.assertEqual(reglages, recus[3])
        self.assertEqual((compte["cible"], compte["tours"]), ("atteinte", 3))

    def test_une_prise_deja_bonne_ne_coute_rien_de_plus(self):
        mesurer, recus = _mesures([59.0, 14.0, 20.0])
        _, compte = regler_vers_cible(mesurer, DEPART, (60.0, 14.0, 20.0))
        self.assertEqual(len(recus), 3)
        self.assertEqual(compte["cible"], "atteinte")

    def test_la_clarte_trop_loin_ne_suffit_pas_a_s_arreter(self):
        # Écart sous 3 mais clarté à plus de 4 % de la cible : on continue.
        cible = (30.0, 14.0, 20.0)
        self.assertLess(delta_e00((31.5, 14.0, 20.0), cible), 3.0)
        mesurer, recus = _mesures([31.5, 14.0, 20.0])
        regler_vers_cible(mesurer, DEPART, cible)
        self.assertEqual(len(recus), 5)

    def test_un_essai_deja_bon_arrete_la_boucle_meme_si_le_dernier_ne_l_est_pas(self):
        # Le premier rendu est sous la cible, les suivants non : le meilleur compte, pas le dernier.
        mesurer, recus = _mesures([59.0, 14.0, 20.0], [55.0, 14.0, 20.0], [54.0, 14.0, 20.0])
        reglages, compte = regler_vers_cible(mesurer, DEPART, (60.0, 14.0, 20.0))
        self.assertEqual(len(recus), 3)
        self.assertEqual(reglages, recus[0])
        self.assertEqual(compte["cible"], "atteinte")

    def test_le_meilleur_essai_est_d_abord_celui_dont_la_clarte_est_a_la_cible(self):
        # L'essai au plus petit écart a sa clarté à plus de 4 % : celui qui tient les deux passe devant.
        cible = (30.0, 14.0, 20.0)
        trop_clair, bon = [31.3, 14.0, 20.0], [30.0, 16.0, 23.0]
        self.assertLess(delta_e00(tuple(trop_clair), cible), delta_e00(tuple(bon), cible))
        self.assertLess(delta_e00(tuple(bon), cible), 3.0)
        mesurer, recus = _mesures(trop_clair, trop_clair, bon)
        reglages, compte = regler_vers_cible(mesurer, DEPART, cible)
        self.assertEqual(reglages, recus[2])
        self.assertEqual(compte["cible"], "atteinte")
        self.assertAlmostEqual(compte["deltaE00"], delta_e00(tuple(bon), cible), places=2)

    def test_la_clarte_hors_cible_n_est_jamais_dite_atteinte(self):
        # Écart de couleur sous 3 mais clarté à plus de 4 % : « approchée », avec une raison de clarté.
        cible = (30.0, 14.0, 20.0)
        for clarte, raison in ((31.5, "trop-clair"), (28.5, "trop-sombre")):
            with self.subTest(clarte=clarte):
                self.assertLess(delta_e00((clarte, 14.0, 20.0), cible), 3.0)
                mesurer, _ = _mesures([clarte, 14.0, 20.0])
                _, compte = regler_vers_cible(mesurer, DEPART, cible)
                self.assertEqual((compte["cible"], compte["raison"]), ("approchee", raison))

    def test_la_teinte_qui_bute_est_dite_couleur(self):
        # La clarté est à la cible, seule la teinte reste loin : ni « trop-clair » ni « trop-sombre ».
        for clarte in (59.5, 60.5):
            with self.subTest(clarte=clarte):
                mesurer, _ = _mesures([clarte, 30.0, 40.0])
                _, compte = regler_vers_cible(mesurer, DEPART, (60.0, 14.0, 20.0))
                self.assertEqual((compte["cible"], compte["raison"]), ("approchee", "couleur"))

    def test_trop_clair_a_la_borne_basse(self):
        mesurer, _ = _mesures([95.0, 14.0, 20.0])
        reglages, compte = regler_vers_cible(mesurer, DEPART, (45.0, 14.0, 20.0))
        self.assertEqual((compte["cible"], compte["raison"]), ("approchee", "trop-clair"))
        self.assertGreaterEqual(reglages["gain"], GAIN_CIBLE[0])

    def test_peau_brulee_jamais_ternie(self):
        mesurer, recus = _mesures([95.0, 14.0, 20.0])
        _, compte = regler_vers_cible(mesurer, {**DEPART, "partBrulee": 0.2}, (60.0, 14.0, 20.0))
        self.assertEqual((compte["cible"], compte["raison"]), ("approchee", "trop-clair"))
        self.assertTrue(all(r["gain"] >= 0.9 for r in recus))
        self.assertTrue(all("partBrulee" not in r for r in recus))

    def test_peau_brulee_le_plancher_vaut_aussi_pour_le_premier_essai(self):
        mesurer, recus = _mesures([60.0, 14.0, 20.0])
        reglages, _ = regler_vers_cible(mesurer, {**DEPART, "gain": 0.85, "partBrulee": 0.2}, (60.0, 14.0, 20.0))
        self.assertEqual(recus[0]["gain"], 0.9)
        self.assertEqual(reglages["gain"], 0.9)

    def test_retouche_coupee_seule_l_exposition_suit(self):
        mesurer, recus = _mesures([50.0, 5.0, 5.0])
        reglages, compte = regler_vers_cible(mesurer, {**DEPART, "decalagePeau": [0.0, 0.0], "retoucheCoupee": True}, (60.0, 14.0, 20.0))
        self.assertEqual((compte["cible"], compte["raison"]), ("approchee", "retouche-coupee"))
        self.assertGreater(recus[1]["gain"], 1.0)
        self.assertLessEqual(reglages["gain"], GAIN_CIBLE[1])
        self.assertTrue(all(r["decalagePeau"] == [0.0, 0.0] and "retoucheCoupee" not in r for r in recus))

    def test_peau_illisible_reglages_de_depart(self):
        mesurer, recus = _mesures(None)
        reglages, compte = regler_vers_cible(mesurer, DEPART, (60.0, 14.0, 20.0))
        self.assertEqual(reglages, DEPART)
        self.assertEqual(compte, {"cible": "approchee", "raison": "peau-illisible", "deltaE00": None, "tours": 0})
        self.assertEqual(len(recus), 1)

    def test_le_depart_n_est_pas_modifie(self):
        depart = {**DEPART, "decalagePeau": [0.5, -0.5], "partBrulee": 0.0}
        mesurer, _ = _mesures([50.0, 5.0, 5.0])
        regler_vers_cible(mesurer, depart, (60.0, 14.0, 20.0))
        self.assertEqual(depart, {**DEPART, "partBrulee": 0.0})


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestAncienCheminFige(unittest.TestCase):
    """Sans cible, `reglages_video` rend exactement les réglages d'avant : valeurs relevées sur le code de départ."""

    MESURES = [{"peauY": 90.0, "peauLab": [52.0, 12.0, 18.0], "murLab": [80.0, 1.0, 4.0], "murRgb": [0.8, 0.78, 0.74], "bruitPeau": 1.0}]

    def test_sans_reference(self):
        self.assertEqual(
            reglages_video(self.MESURES, {}, None),
            {"gain": 1.2878, "balance": [0.9763, 0.9913, 1.039], "decalagePeau": [0.245, -0.167], "peauY": 90.0},
        )

    def test_avec_reference_et_teinte(self):
        self.assertEqual(
            reglages_video(self.MESURES, {}, {"peauLab": [60.0, 20.0, 10.0], "murLab": [80.0, 0.0, 0.0]}, "plus-chaud"),
            {"gain": 1.2878, "balance": [1.0033, 0.9913, 0.9991], "decalagePeau": [4.8, -4.8], "peauY": 90.0},
        )


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestZonesPeau(unittest.TestCase):
    @unittest.skipUnless(importlib.util.find_spec("cv2") is not None, "OpenCV absent")
    def test_mediane_des_trois_zones(self):
        import numpy as np
        from aligneur.image import mesurer_zones_peau
        from tests.visage_essai import lab_vers_rgb

        image = np.zeros((200, 100, 3), np.float32)
        image[20:180, 10:90] = lab_vers_rgb([66, 14, 22])
        lu = mesurer_zones_peau(image, (10, 20, 80, 160))
        self.assertLess(delta_e00(tuple(lu), (66, 14, 22)), 0.5)

    def test_zones_trop_petites_ou_hors_de_l_image(self):
        import numpy as np
        from aligneur.image import mesurer_zones_peau

        image = np.zeros((200, 100, 3), np.float32)
        self.assertIsNone(mesurer_zones_peau(image, (10, 20, 8, 8)))
        self.assertIsNone(mesurer_zones_peau(image, (500, 500, 80, 160)))


@unittest.skipUnless(AVEC_CHAINE, "numpy / OpenCV / FFmpeg absents")
class TestPrisesDessinees(unittest.TestCase):
    """Prise dessinée → réglages d'aujourd'hui en départ → boucle vers la cible, mesurée là où l'image finit."""

    def _prise(self, carnation="moyenne", **defaut):
        import numpy as np
        from aligneur.image import Points
        from aligneur.visages import INDICES_POINTS, OVALE
        from tests.visage_essai import fabriquer_prise

        p = fabriquer_prise(carnation=carnation, duree_sec=0.4, **defaut)
        img = p.images[0].astype(np.float32) / 255.0
        donnees = {"indices": INDICES_POINTS, "t": p.piste["t"], "points": p.piste["points"], "confiance": p.piste["trouve"]}
        P = Points(donnees, img.shape[1], img.shape[0], 0)
        pts = P.a(float(p.temps_sec[0]))
        ovale = P.liste(pts, OVALE)
        x0, y0 = ovale.min(0)
        x1, y1 = ovale.max(0)
        return img, P, pts, (float(x0), float(y0), float(x1 - x0), float(y1 - y0))

    def _cible(self, carnation="moyenne", lut=None):
        """Une vidéo FINIE à partir de la prise sans défaut (gain 1), lue dans les trois zones : le teint choisi."""
        from aligneur.image import Passe, mesurer_zones_peau

        img, P, pts, boite = self._prise(carnation)
        passe = Passe(P, {"gain": 1.0, "balance": [1.0, 1.0, 1.0], "decalagePeau": [0.0, 0.0]}, {}, img.shape)
        L, a, b = mesurer_zones_peau(self._rendu(passe.visage(passe.lumiere(img.copy(), pts), pts, 0.0), lut), boite)
        return {"L": L, "a": a, "b": b}

    def _rendu(self, img, lut):
        import numpy as np
        from aligneur.image import DECODAGE_BT709, filtre_lut

        h, w = img.shape[:2]
        brut = (np.clip(img, 0, 1) * 65535.0 + 0.5).astype(np.uint16).tobytes()
        r = subprocess.run(
            ["ffmpeg", "-v", "error", "-nostdin", "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", f"{w}x{h}", "-i", "pipe:0",
             "-filter_complex", f"[0:v]{filtre_lut(lut, 1.0)},{DECODAGE_BT709},format=rgb48le[v]", "-map", "[v]",
             "-f", "rawvideo", "-pix_fmt", "rgb48le", "pipe:1"],
            input=brut, capture_output=True, check=True,
        )
        return np.frombuffer(r.stdout, np.uint16).reshape(h, w, 3).astype(np.float32) / 65535.0

    def _regler(self, prise, cible, teinte=None, lut=None):
        """Rend (Lab final, pixels finaux, compte rendu, réglages)."""
        import numpy as np
        from aligneur.image import ZONES_PEAU, Passe, mesurer_image, mesurer_zones_peau

        img, P, pts, boite = prise
        depart = reglages_video([mesurer_image(img, P, pts)], {}, None)
        bx, by, bw, bh = boite
        zones = np.concatenate([img[int(by + y0 * bh):int(by + y1 * bh), int(bx + x0 * bw):int(bx + x1 * bw)].reshape(-1, 3) for x0, y0, x1, y1 in ZONES_PEAU])
        depart["partBrulee"] = part_brulee(zones)
        sorties = {}

        def mesurer(reglages):
            passe = Passe(P, reglages, {}, img.shape)
            sortie = self._rendu(passe.visage(passe.lumiere(img.copy(), pts), pts, 0.0), lut)
            lu = mesurer_zones_peau(sortie, boite)
            sorties[repr(reglages)] = (lu, sortie)
            return lu

        reglages, compte = regler_vers_cible(mesurer, depart, cible_deplacee(cible, teinte))
        lu, sortie = sorties[repr(reglages)]
        return lu, sortie, compte, reglages

    def _assert_proche(self, lu, cible):
        self.assertLessEqual(delta_e00(tuple(lu), (cible["L"], cible["a"], cible["b"])), 3.0)
        self.assertLessEqual(abs(lu[0] - cible["L"]) / cible["L"], 0.04)

    def test_deux_expositions_un_seul_teint(self):
        from aligneur.image import Passe, mesurer_image, mesurer_zones_peau

        anciens = []
        for exposition in (-0.30, 0.25):
            img, P, pts, boite = self._prise(exposition=exposition)
            passe = Passe(P, reglages_video([mesurer_image(img, P, pts)], {}, None), {}, img.shape)
            anciens.append(mesurer_zones_peau(self._rendu(passe.visage(passe.lumiere(img.copy(), pts), pts, 0.0), None), boite))
        # Sans cible (le calcul d'aujourd'hui), les deux prises ne se ressemblent pas.
        self.assertGreater(delta_e00(tuple(anciens[0]), tuple(anciens[1])), 3.0)
        cible = self._cible()
        neufs = [self._regler(self._prise(exposition=e), cible)[0] for e in (-0.20, 0.25)]
        self.assertLessEqual(delta_e00(tuple(neufs[0]), tuple(neufs[1])), 3.0)

    def test_cinq_defauts_une_meme_cible(self):
        cible = self._cible()
        for defaut in ({"exposition": -0.20}, {}, {"exposition": 0.25}, {"temperature": 1.0}, {"temperature": -1.0}):
            with self.subTest(**defaut):
                lu, _, compte, _ = self._regler(self._prise(**defaut), cible)
                self._assert_proche(lu, cible)
                self.assertEqual(compte["cible"], "atteinte")

    def test_la_lut_est_dans_la_mesure(self):
        dossier = tempfile.mkdtemp(prefix="peau-cible-")
        self.addCleanup(shutil.rmtree, dossier, ignore_errors=True)
        lut = os.path.join(dossier, "forte.cube")
        with open(lut, "w", encoding="utf-8") as f:
            f.write("LUT_3D_SIZE 2\n")
            for b in (0, 1):
                for v in (0, 1):
                    for r in (0, 1):
                        f.write(f"{r * 0.86:.3f} {v * 0.82:.3f} {b * 0.80:.3f}\n")
        cible = self._cible(lut=lut)
        prise = self._prise()
        lu, _, compte, _ = self._regler(prise, cible, lut=lut)
        self._assert_proche(lu, cible)
        self.assertEqual(compte["cible"], "atteinte")
        # Réglages trouvés en oubliant la LUT, puis exportés avec elle : la cible est manquée.
        from aligneur.image import Passe, mesurer_zones_peau

        img, P, pts, boite = prise
        passe = Passe(P, self._regler(prise, cible)[3], {}, img.shape)
        oubliee = mesurer_zones_peau(self._rendu(passe.visage(passe.lumiere(img.copy(), pts), pts, 0.0), lut), boite)
        self.assertGreater(delta_e00(tuple(oubliee), (cible["L"], cible["a"], cible["b"])), 3.0)

    def test_lumiere_chaude_et_froide_sur_toutes_les_carnations(self):
        from tests.visage_essai import PEAUX

        # La peau très claire n'est pas dans les prises d'essai : ajoutée ici seulement.
        with mock.patch.dict(PEAUX, {"tres-claire": [87, 8, 14]}):
            for carnation in ("claire", "moyenne", "foncee", "tres-claire"):
                cible = self._cible(carnation)
                for defaut in ({}, {"temperature": 1.0}, {"temperature": -1.0}):
                    with self.subTest(carnation=carnation, **defaut):
                        lu, _, compte, _ = self._regler(self._prise(carnation, **defaut), cible)
                        self._assert_proche(lu, cible)
                        self.assertEqual(compte["cible"], "atteinte")

    def test_tres_claire_sous_exposee_de_vingt_pour_cent(self):
        from tests.visage_essai import PEAUX

        with mock.patch.dict(PEAUX, {"tres-claire": [87, 8, 14]}):
            cible = self._cible("tres-claire")
            lu, _, compte, _ = self._regler(self._prise("tres-claire", exposition=-0.20), cible)
            self._assert_proche(lu, cible)
            self.assertEqual(compte["cible"], "atteinte")

    def test_chaque_carnation_garde_sa_cible(self):
        sorties = {}
        for carnation in ("claire", "moyenne", "foncee"):
            with self.subTest(carnation=carnation):
                cible = self._cible(carnation)
                sorties[carnation] = self._regler(self._prise(carnation), cible)[0]
                self._assert_proche(sorties[carnation], cible)
        for a, b in (("claire", "moyenne"), ("moyenne", "foncee"), ("claire", "foncee")):
            with self.subTest(paire=(a, b)):
                self.assertGreater(delta_e00(tuple(sorties[a]), tuple(sorties[b])), 6.0)

    def test_blanc_brule_jamais_rendu_gris(self):
        prise = self._prise("claire", exposition=0.25)
        brules = prise[0].max(-1) >= 0.98
        # Seulement la peau : le mur blanc n'est pas concerné.
        bx, by, bw, bh = (int(v) for v in prise[3])
        dans_boite = brules[by + int(0.52 * bh):by + int(0.68 * bh), bx + int(0.2 * bw):bx + int(0.38 * bw)]
        self.assertTrue(dans_boite.any())
        _, sortie, compte, _ = self._regler(prise, self._cible("claire"))
        self.assertEqual((compte["cible"], compte["raison"]), ("approchee", "trop-clair"))
        zone = sortie[by + int(0.52 * bh):by + int(0.68 * bh), bx + int(0.2 * bw):bx + int(0.38 * bw)]
        self.assertGreaterEqual(float(zone.max(-1)[dans_boite].min()), 0.9)

    def test_plus_chaud_deplace_le_resultat(self):
        cible = self._cible()
        prise = self._prise()
        neutre = self._regler(prise, cible)[0]
        chaud = self._regler(prise, cible, "plus-chaud")[0]
        self.assertGreaterEqual(chaud[2] - neutre[2], 2.0)

    def test_moins_trente_pour_cent_est_dit(self):
        cible = self._cible()
        lu, _, compte, reglages = self._regler(self._prise(exposition=-0.30), cible)
        self.assertLessEqual(reglages["gain"], GAIN_CIBLE[1])
        tenue = compte["deltaE00"] <= 3.0 and abs(lu[0] - cible["L"]) <= 0.04 * cible["L"]
        self.assertEqual(compte["cible"], "atteinte" if tenue else "approchee")
        self.assertTrue(math.isfinite(compte["deltaE00"]))


if __name__ == "__main__":
    unittest.main()
