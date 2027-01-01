"""X-27 : deux personnes à l'image, on en suit UNE. Points fabriqués : aucun modèle, aucune vraie image."""
import json
import math
import random
import unittest

try:
    import numpy as np
except ImportError:  # pragma: no cover
    np = None

from aligneur import visages

P = len(visages.INDICES_POINTS)
RANG = {idx: k for k, idx in enumerate(visages.INDICES_POINTS)}


def visage(cx, cy, largeur):
    """Les points d'un visage fabriqué : l'ovale sur une ellipse, le reste au centre."""
    points = [[cx, cy] for _ in range(P)]
    for n, idx in enumerate(visages.OVALE):
        a = 2 * math.pi * n / len(visages.OVALE)
        points[RANG[idx]] = [round(cx + largeur / 2 * math.cos(a), 4), round(cy + largeur * 0.4 * math.sin(a), 4)]
    return {"points": points, "luminance": round(100 + cx * 100, 1)}


GRAND = (0.30, 0.40, 0.24)
PETIT = (0.75, 0.40, 0.18)


def tranche(images, index=0, debut=0.0):
    return {"index": index, "t": [round(debut + i * 0.08, 3) for i in range(len(images))], "visages": images, "mains": []}


def centres(tranches):
    """Centre horizontal suivi à chaque image (None : personne)."""
    sortie = []
    for tr in tranches:
        for pts, ok in zip(tr["points"], tr["trouve"]):
            sortie.append(float(np.mean([pts[RANG[i]][0] for i in visages.OVALE])) if ok else None)
    return sortie


def croisement(trou, vitesse, phase, bruit=0.0, tirage=None):
    """B traverse A, qui reste en place et disparaît `trou` images au plus près. Vrai si B est suivie au moins une image."""
    ax, bx, y = 0.30, 0.66, 0.40

    def tremble(c):
        return c + (tirage.gauss(0, bruit) if bruit else 0)

    seule = [[visage(ax, y, 0.24)] for _ in range(20)]
    ensemble = [[visage(ax, y, 0.24), visage(bx, y, 0.22)] for _ in range(20)]
    xs, x = [], bx - phase * vitesse
    while x > 0:
        x -= vitesse
        xs.append(x)
    cachees = sorted(range(len(xs)), key=lambda i: abs(xs[i] - ax))[:trou]
    images = seule + ensemble
    autres = [v[1]["points"] for v in ensemble]
    for i, x in enumerate(xs):
        b = visage(tremble(x), tremble(y), 0.22)
        autres.append(b["points"])
        images.append(([] if i in cachees else [visage(tremble(ax), tremble(y), 0.24)]) + [b])
    choisies, _ = visages.choisir_personne([tranche(images)])
    suivies = {id(p) for p in choisies[0]["points"]}
    return any(id(p) in suivies for p in autres)


@unittest.skipUnless(np is not None, "numpy absent")
class ChoisirPersonne(unittest.TestCase):
    def test_le_cadre_ne_saute_pas_quand_l_ordre_s_inverse(self):
        images = []
        for i in range(40):
            deux = [visage(*GRAND), visage(*PETIT)]
            images.append(deux if i % 2 else deux[::-1])
        choisies, autre = visages.choisir_personne([tranche(images)])
        suivis = centres(choisies)
        for c in suivis:
            self.assertAlmostEqual(c, GRAND[0], delta=0.01)
        self.assertTrue(all(abs(a - b) <= GRAND[2] / 2 for a, b in zip(suivis, suivis[1:])))
        self.assertEqual(autre, 100.0)
        self.assertEqual(choisies[0]["luminances"], [round(100 + GRAND[0] * 100, 1)] * 40)

    def test_la_plus_presente_et_la_plus_grande_d_une_tranche_a_l_autre(self):
        # Seule dans la première tranche, la petite ne gagne pas : la personne se choisit sur toute la vidéo.
        un = tranche([[visage(*PETIT)] for _ in range(5)])
        deux = tranche([[visage(*PETIT), visage(*GRAND)] for _ in range(40)], 1, 30.0)
        choisies, _ = visages.choisir_personne([un, deux])
        self.assertEqual(choisies[0]["trouve"], [False] * 5)
        self.assertEqual(choisies[1]["trouve"], [True] * 40)
        self.assertAlmostEqual(centres(choisies)[-1], GRAND[0], delta=0.01)

    def test_la_grande_sort_une_seconde_l_autre_n_est_jamais_prise(self):
        ensemble = [[visage(*GRAND), visage(*PETIT)] for _ in range(20)]
        seule = [[visage(*PETIT)] for _ in range(13)]
        choisies, _ = visages.choisir_personne([tranche(ensemble + seule + ensemble)])
        self.assertEqual(choisies[0]["trouve"], [True] * 20 + [False] * 13 + [True] * 20)
        piste, _points = visages.construire_piste(choisies, 1920, 1080)
        self.assertEqual([e["confiance"] for e in piste["echantillons"][20:33]], [0] * 13)
        self.assertTrue(all(abs(e["yeuxX"] - GRAND[0]) < 0.02 for e in piste["echantillons"]))

    def test_elle_revient_ailleurs_elle_est_reprise(self):
        ensemble = [[visage(*GRAND), visage(*PETIT)] for _ in range(20)]
        revenue = [[visage(0.05, 0.40, 0.23), visage(*PETIT)] for _ in range(10)]
        choisies, _ = visages.choisir_personne([tranche(ensemble + [[visage(*PETIT)]] * 5 + revenue)])
        self.assertEqual(choisies[0]["trouve"][-10:], [True] * 10)
        self.assertAlmostEqual(centres(choisies)[-1], 0.05, delta=0.01)

    def test_la_seconde_bouge_pendant_l_absence_elle_n_est_pas_prise(self):
        ensemble = [[visage(*GRAND), visage(*PETIT[:2], 0.22)] for _ in range(20)]
        partie = [[visage(0.92, 0.40, 0.22)] for _ in range(10)]
        choisies, _ = visages.choisir_personne([tranche(ensemble + partie)])
        self.assertEqual(choisies[0]["trouve"][-10:], [False] * 10)

    def test_sans_rivale_une_autre_personne_apparue_plus_loin_n_est_pas_prise(self):
        # A sort, puis B apparaît ailleurs avec un petit visage de fond : personne d'autre n'était là pour départager.
        un = [[visage(*GRAND)] for _ in range(20)]
        deux = [[visage(*PETIT[:2], 0.24), visage(0.08, 0.20, 0.08)] for _ in range(10)]
        choisies, _ = visages.choisir_personne([tranche(un + deux)])
        self.assertEqual(choisies[0]["trouve"], [True] * 20 + [False] * 10)

    def test_un_passant_vu_une_image_ne_fait_pas_suivre_une_autre_personne(self):
        # Le passant, bien plus petit, ne départage rien : B, apparu loin après la sortie de A, reste sans visage.
        un = [[visage(*GRAND)] for _ in range(20)]
        un[5] = [visage(*GRAND), visage(0.08, 0.20, 0.08)]
        deux = [[visage(*PETIT[:2], 0.24)] for _ in range(10)]
        choisies, _ = visages.choisir_personne([tranche(un + deux)])
        self.assertEqual(choisies[0]["trouve"], [True] * 20 + [False] * 10)

    def test_la_seconde_glisse_a_la_place_de_la_premiere_elle_n_est_pas_prise(self):
        seule = [[visage(0.30, 0.40, 0.26)] for _ in range(20)]
        ensemble = [[visage(0.30, 0.40, 0.26), visage(0.62, 0.40, 0.22)] for _ in range(20)]
        glisse = [[visage(x / 100, 0.40, 0.22)] for x in (58, 54, 50, 46, 42, 38, 34, 30, 30, 30)]
        choisies, _ = visages.choisir_personne([tranche(seule + ensemble + glisse)])
        self.assertEqual(choisies[0]["trouve"], [True] * 40 + [False] * 10)

    def test_un_passant_de_taille_voisine_vu_une_image_n_est_pas_une_rivale(self):
        # A passe une image avec un inconnu de sa taille, du côté opposé à B ; A sort, B apparaît.
        un = [[visage(*GRAND)] for _ in range(20)]
        un[5] = [visage(*GRAND), visage(0.02, 0.40, 0.22)]
        deux = [[visage(0.60, 0.40, 0.24)] for _ in range(10)]
        choisies, _ = visages.choisir_personne([tranche(un + deux)])
        self.assertEqual(choisies[0]["trouve"], [True] * 20 + [False] * 10)

    def test_la_seconde_glisse_et_manque_une_ou_deux_images(self):
        for trou in (1, 2):
            for debut_trou in range(1, 8):
                seule = [[visage(0.30, 0.40, 0.26)] for _ in range(20)]
                ensemble = [[visage(0.30, 0.40, 0.26), visage(0.62, 0.40, 0.22)] for _ in range(20)]
                glisse = [[visage(x / 100, 0.40, 0.22)] for x in (58, 54, 50, 46, 42, 38, 34, 30, 30, 30)]
                glisse[debut_trou : debut_trou + trou] = [[]] * trou
                choisies, _ = visages.choisir_personne([tranche(seule + ensemble + glisse)])
                with self.subTest(trou=trou, debut=debut_trou):
                    self.assertEqual(choisies[0]["trouve"], [True] * 40 + [False] * 10)

    def test_seule_un_trou_elle_reste_suivie(self):
        # Le cas inverse : un trou d'une ou deux images ne fait pas perdre la personne, même après un passant.
        for trou in (1, 2, 5):
            images = [[visage(*GRAND)] for _ in range(40)]
            images[5] = [visage(*GRAND), visage(*PETIT[:2], 0.24)]
            images[20 : 20 + trou] = [[]] * trou
            choisies, _ = visages.choisir_personne([tranche(images)])
            with self.subTest(trou=trou):
                self.assertEqual(choisies[0]["trouve"], [True] * 20 + [False] * trou + [True] * (20 - trou))

    def test_une_inconnue_apparue_a_cote_apres_un_trou_n_est_jamais_suivie(self):
        # A manque une ou deux images et B, jamais vue, apparaît à côté, à la portée élargie.
        for trou in (1, 2):
            for x in (0.46, 0.52):
                un = [[visage(*GRAND)] for _ in range(20)]
                un[5] = [visage(*GRAND), visage(0.90, 0.20, 0.08)]
                partie = [[]] * trou
                deux = [[visage(x, 0.40, 0.23)] for _ in range(10)]
                choisies, _ = visages.choisir_personne([tranche(un + partie + deux)])
                with self.subTest(trou=trou, x=x):
                    self.assertEqual(choisies[0]["trouve"], [True] * 20 + [False] * (trou + 10))
                # Et A revenue à sa place reste suivie.
                choisies, _ = visages.choisir_personne([tranche(un + partie + un)])
                with self.subTest(trou=trou, retour=True):
                    self.assertEqual(choisies[0]["trouve"], [True] * 20 + [False] * trou + [True] * 20)

    def test_deux_personnes_un_trou_de_la_premiere_elle_reste_suivie(self):
        for trou in (1, 2):
            images = [[visage(*GRAND), visage(*PETIT)] for _ in range(40)]
            images[20 : 20 + trou] = [[visage(*PETIT)]] * trou
            choisies, _ = visages.choisir_personne([tranche(images)])
            with self.subTest(trou=trou):
                self.assertEqual(choisies[0]["trouve"], [True] * 20 + [False] * trou + [True] * (20 - trou))

    def test_deux_cents_parcours_tires_au_hasard_la_seconde_n_est_jamais_suivie(self):
        tirage = random.Random(67)
        for parcours in range(200):
            ax, ay = tirage.uniform(0.15, 0.35), 0.40
            bx = ax + tirage.uniform(0.28, 0.50)
            la = tirage.uniform(0.22, 0.26)
            lb = la * tirage.uniform(0.85, 1.0)
            ensemble = tirage.randint(20, 40)
            images = [[visage(ax, ay, la), visage(bx, ay, lb)] for _ in range(ensemble)]
            autres = [v[1]["points"] for v in images]
            # La première est la personne principale : elle a d'abord été seule.
            images = [[visage(ax, ay, la)] for _ in range(ensemble)] + images
            autres = [None] * ensemble + autres
            x, vitesse = bx, tirage.uniform(0.01, 0.04)
            for _ in range(tirage.randint(8, ensemble - 4)):
                x = max(ax + tirage.uniform(-0.03, 0.03), x - vitesse)
                b = visage(x, ay, lb)
                autres.append(b["points"])
                images.append([b])
            # Des trous d'une ou deux images, sur l'une, l'autre ou les deux.
            for _ in range(tirage.randint(1, 6)):
                k, trou, qui = tirage.randrange(ensemble + 5, len(images)), tirage.randint(1, 2), tirage.randrange(3)
                for r in range(k, min(k + trou, len(images))):
                    images[r] = [v for v in images[r] if qui != 2 and (v["points"] is autres[r]) != (qui == 1)]
            choisies, _ = visages.choisir_personne([tranche(images)])
            suivie = [k for k, pts in enumerate(choisies[0]["points"]) if pts is autres[k]]
            with self.subTest(parcours=parcours):
                self.assertEqual(suivie, [])

    def test_au_croisement_la_premiere_cachee_la_seconde_n_est_pas_suivie(self):
        # A ne bouge pas ; B la traverse et la cache une à quatre images.
        for trou in (1, 2, 3, 4):
            for vitesse in (0.02, 0.03, 0.04, 0.05, 0.06):
                for phase in (0.25, 0.75):
                    with self.subTest(trou=trou, vitesse=vitesse, phase=phase):
                        self.assertFalse(croisement(trou, vitesse, phase))

    def test_au_croisement_avec_des_points_qui_tremblent(self):
        # Limite connue : le tremblement des points laisse encore des erreurs. Graine fixe : elles ne remontent pas.
        tirage = random.Random(54)
        suivies = sum(croisement(tirage.randint(1, 4), tirage.uniform(0.02, 0.06), tirage.random(), 0.002, tirage) for _ in range(250))
        self.assertLessEqual(suivies, 15)

    def test_au_croisement_la_taille_depart(self):
        # Les deux se croisent au même endroit : tailles trop différentes (plus de 30 %) pour être confondues.
        images = []
        for i in range(21):
            x = 0.2 + i * 0.03
            images.append([visage(1.0 - x, 0.40, 0.12), visage(x, 0.40, 0.24)])
        choisies, _ = visages.choisir_personne([tranche(images)])
        for i, c in enumerate(centres(choisies)):
            self.assertAlmostEqual(c, 0.2 + i * 0.03, delta=0.01)

    def test_part_des_images_ou_une_seconde_personne_est_vue(self):
        images = [[visage(*GRAND), visage(*PETIT)] if i < 2 else [visage(*GRAND)] for i in range(100)]
        _, autre = visages.choisir_personne([tranche(images)])
        self.assertEqual(autre, 2.0)

    def test_une_seule_personne_piste_et_points_identiques_a_l_octet(self):
        images, avant = [], {"index": 0, "t": [], "points": [], "trouve": [], "luminances": [], "mains": []}
        for i in range(30):
            vu = i % 7 != 3
            v = visage(0.4 + 0.004 * i, 0.4, 0.24)
            images.append([v] if vu else [])
            avant["t"].append(round(i * 0.08, 3))
            avant["points"].append(v["points"] if vu else [[0.0, 0.0]] * P)
            avant["trouve"].append(vu)
            if vu:
                avant["luminances"].append(v["luminance"])
        choisies, autre = visages.choisir_personne([tranche(images)])
        self.assertEqual(autre, 0.0)
        self.assertEqual(json.dumps(visages.construire_piste(choisies, 1920, 1080)), json.dumps(visages.construire_piste([avant], 1920, 1080)))

    def test_personne_a_l_image(self):
        choisies, autre = visages.choisir_personne([tranche([[], []])])
        self.assertEqual((choisies[0]["trouve"], autre), ([False, False], 0.0))


if __name__ == "__main__":
    unittest.main()
