"""Banc de calage des mots (B-03a) : fonctions pures et adaptateurs, numpy seul, aucun modèle ni son réel."""
import contextlib
import glob
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import types
import unittest
from unittest import mock

ICI = os.path.dirname(os.path.abspath(__file__))
BANC = os.path.join(ICI, "..", "etudes", "banc_calage.py")
VERITES = os.path.join(ICI, "..", "..", "tests", "fixtures", "banc-coupes")
# Comme le banc du détourage : l'outil d'étude n'est pas copié dans l'image du service, les essais s'y sautent.
BANC_PRESENT = os.path.isfile(BANC)
SANS_BANC = "banc d'étude absent (image de production)"

try:
    import numpy as np
except ImportError:  # saut propre
    np = None


def charger():
    spec = importlib.util.spec_from_file_location("banc_calage", BANC)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def mot(texte, debut, fin):
    return {"mot": texte, "debutSec": debut, "finSec": fin}


def resultat(nom, commercial=True, part=1.0, median=10.0, memoire=1.0, calcul=30.0, sans=False, mesure=True):
    return {
        "nom": nom, "commercial": commercial, "sans": sans, "memoireGo": memoire, "calculSecParMin": calcul,
        "mesure": {"mots": 100, "partDebutsSous40ms": part, "debutMedianMs": median} if mesure else None,
    }


@unittest.skipUnless(BANC_PRESENT, SANS_BANC)
class TestVerifierCalage(unittest.TestCase):
    def setUp(self):
        self.banc = charger()

    def test_calage_en_ordre_accepte(self):
        self.banc.verifier_calage([mot("a", 0.0, 0.2), mot("b", 0.2, 0.5)], 1.0, attendus=2)

    def test_temps_decroissants_refuses(self):
        for faux in ([mot("a", 0.5, 0.6), mot("b", 0.2, 0.7)], [mot("a", 0.1, 0.9), mot("b", 0.2, 0.7)], [mot("a", 0.5, 0.4)]):
            with self.assertRaises(ValueError):
                self.banc.verifier_calage(faux, 1.0)

    def test_negatif_hors_duree_ou_pas_un_nombre_refuses(self):
        for faux in ([mot("a", -0.1, 0.2)], [mot("a", 0.8, 1.2)], [mot("a", float("nan"), 0.2)], [mot("a", None, 0.2)]):
            with self.assertRaises(ValueError):
                self.banc.verifier_calage(faux, 1.0)

    def test_nombre_de_mots_different_refuse(self):
        with self.assertRaises(ValueError):
            self.banc.verifier_calage([mot("a", 0.0, 0.2)], 1.0, attendus=2)


@unittest.skipUnless(BANC_PRESENT and np is not None, "numpy ou banc absent")
class TestResumer(unittest.TestCase):
    def setUp(self):
        self.banc = charger()

    def test_ecarts_connus(self):
        # Débuts : 10, 20, 30, 100 ms (en valeur absolue) ; fins : 50 ms partout.
        r = self.banc.resumer([(0.010, 0.05), (-0.020, -0.05), (0.030, 0.05), (-0.100, 0.05)])
        self.assertEqual(r["mots"], 4)
        self.assertAlmostEqual(r["debutMedianMs"], 25.0)
        self.assertAlmostEqual(r["debutP95Ms"], 89.5)
        self.assertAlmostEqual(r["finMedianMs"], 50.0)
        self.assertAlmostEqual(r["finP95Ms"], 50.0)
        self.assertAlmostEqual(r["partDebutsSous40ms"], 0.75)

    def test_quarante_ms_juste_ne_compte_pas(self):
        self.assertEqual(self.banc.resumer([(0.040, 0.0)])["partDebutsSous40ms"], 0.0)

    def test_aucun_ecart(self):
        r = self.banc.resumer([])
        self.assertEqual(r["mots"], 0)
        self.assertIsNone(r["debutMedianMs"])

    def test_decalage_appris_sur_une_moitie(self):
        ecarts = [(0.05, -0.18), (0.06, -0.17), (0.07, -0.16)]
        d = self.banc.apprendre_decalage(ecarts)
        self.assertAlmostEqual(d[0], 0.06)
        self.assertAlmostEqual(d[1], -0.17)
        corriges = self.banc.retirer_decalage(ecarts, d)
        self.assertAlmostEqual(corriges[1][0], 0.0)
        self.assertAlmostEqual(corriges[1][1], 0.0)


@unittest.skipUnless(BANC_PRESENT, SANS_BANC)
class TestChoisir(unittest.TestCase):
    def setUp(self):
        self.banc = charger()

    def raisons(self, sortie):
        return {e["nom"]: e["raison"] for e in sortie["ecartes"]}

    def test_le_plus_precis_sans_licence_claire_est_ecarte(self):
        for licence in (False, None):
            s = self.banc.choisir([resultat("fin", commercial=licence, median=1.0), resultat("libre", median=20.0),
                                   resultat("secours", median=30.0, sans=True)])
            self.assertEqual(s["choix"], "libre")
            self.assertEqual(s["secours"], "secours")
            self.assertIn("licence", self.raisons(s)["fin"])

    def test_au_dessus_d_un_seuil_ecarte(self):
        s = self.banc.choisir([resultat("lourd", median=1.0, memoire=4.6), resultat("lent", median=1.0, calcul=121.0),
                               resultat("flou", median=1.0, part=0.94), resultat("bon", median=20.0)])
        self.assertEqual(s["choix"], "bon")
        r = self.raisons(s)
        self.assertIn("mémoire", r["lourd"])
        self.assertIn("calcul", r["lent"])
        self.assertIn("40 ms", r["flou"])

    def test_les_seuils_justes_passent(self):
        s = self.banc.choisir([resultat("limite", memoire=4.5, calcul=120.0, part=0.95)])
        self.assertEqual(s["choix"], "limite")

    def test_rien_de_mesure_aucun_choix_secours_sans_modele(self):
        s = self.banc.choisir([resultat("actuel", commercial=False, mesure=False),
                               resultat("candidat", commercial=None, mesure=False),
                               resultat("whisper", mesure=False, sans=True)])
        self.assertIsNone(s["choix"])
        self.assertEqual(s["secours"], "whisper")
        self.assertIn("non mesuré", self.raisons(s)["whisper"])

    def test_le_secours_n_est_jamais_un_outil_sans_licence_claire(self):
        s = self.banc.choisir([resultat("a"), resultat("s", commercial=None, sans=True)])
        self.assertEqual(s["choix"], "a")
        self.assertIsNone(s["secours"])

    def test_si_le_sans_modele_est_choisi_le_second_sert_de_secours(self):
        s = self.banc.choisir([resultat("s", median=5.0, sans=True), resultat("b", median=20.0)])
        self.assertEqual((s["choix"], s["secours"]), ("s", "b"))

    def test_entre_deux_outils_permis_la_part_puis_la_mediane_departagent(self):
        # Le moins bon est en tête de liste : sans tri, il serait choisi.
        s = self.banc.choisir([resultat("moins", part=0.96, median=5.0), resultat("plus", part=0.99, median=30.0)])
        self.assertEqual(s["choix"], "plus")
        s = self.banc.choisir([resultat("loin", median=30.0), resultat("pres", median=10.0)])
        self.assertEqual(s["choix"], "pres")


@unittest.skipUnless(BANC_PRESENT and np is not None, "numpy ou banc absent")
class TestPosageDesMots(unittest.TestCase):
    def setUp(self):
        self.banc = charger()

    def test_temps_transcrits_apparies_au_texte_connu(self):
        transcrits = [mot("Bonjour,", 0.1, 0.4), mot("euh", 0.5, 0.6), mot("à", 0.7, 0.8), mot("tout", 0.9, 1.0)]
        h = self.banc.apparier(["bonjour", "à", "tous"], transcrits)
        self.assertEqual(h[0], {"debutSec": 0.1, "finSec": 0.4})
        self.assertEqual(h[1], {"debutSec": 0.7, "finSec": 0.8})
        self.assertIsNone(h[2])

    def test_mots_consecutifs_tous_apparies(self):
        transcrits = [mot("euh", 0.0, 0.1), mot("un", 0.2, 0.3), mot("deux", 0.4, 0.5), mot("trois", 0.6, 0.7)]
        h = self.banc.apparier(["un", "deux", "trois"], transcrits)
        self.assertEqual(h, [{"debutSec": 0.2, "finSec": 0.3}, {"debutSec": 0.4, "finSec": 0.5},
                             {"debutSec": 0.6, "finSec": 0.7}])

    def test_mots_places_sur_des_probabilites_connues(self):
        # Vocabulaire : 0 blanc, 1 séparateur, 2 « a », 3 « b ». Images de 20 ms.
        suite = [0, 1, 2, 2, 0, 1, 3, 3, 1, 0]
        logp = np.full((len(suite), 4), -20.0)
        logp[np.arange(len(suite)), suite] = 0.0
        h = self.banc.placer(logp, 0.02, ["a", "b"], {"-": 0, "|": 1, "a": 2, "b": 3}, blanc=0)
        self.assertAlmostEqual(h[0]["debutSec"], 0.02)
        self.assertAlmostEqual(h[0]["finSec"], 0.08)
        self.assertAlmostEqual(h[1]["debutSec"], 0.10)
        self.assertAlmostEqual(h[1]["finSec"], 0.16)

    def test_mot_sans_lettre_lisible_non_place(self):
        logp = np.zeros((10, 3))
        self.assertEqual(self.banc.placer(logp, 0.02, ["a", "…"], {"-": 0, "|": 1, "a": 2}, blanc=0)[1], None)


@unittest.skipUnless(BANC_PRESENT, SANS_BANC)
class TestBanc(unittest.TestCase):
    def setUp(self):
        self.banc = charger()

    def test_adaptateurs_et_licences(self):
        a = {x["nom"]: x for x in self.banc.adaptateurs()}
        self.assertEqual([x["commercial"] for x in a.values()], [False, False, None, True])
        self.assertEqual([n for n, x in a.items() if x["sans"]], ["whisper-silences"])
        for x in a.values():
            self.assertTrue(x["licence"])
            self.assertTrue(callable(x["caler"]))

    def test_toute_revision_est_complete(self):
        revisions = {x["nom"]: x["revision"] for x in self.banc.adaptateurs() if "revision" in x}
        self.assertEqual(sorted(revisions), ["bofenghuang", "jonatasgrosman"])
        for revision in revisions.values():
            self.assertRegex(revision, re.compile(r"\A[0-9a-f]{40}\Z"))

    def test_aucune_bibliotheque_lourde_au_chargement(self):
        code = ("import importlib.util,sys;s=importlib.util.spec_from_file_location('b',sys.argv[1]);"
                "m=importlib.util.module_from_spec(s);s.loader.exec_module(m);m.adaptateurs();"
                "print([n for n in ('numpy','torch','torchaudio','transformers','faster_whisper') if n in sys.modules])")
        r = subprocess.run([sys.executable, "-c", code, BANC], capture_output=True, text=True, check=True)
        self.assertEqual(r.stdout.strip(), "[]")

    def test_sortie_dans_le_depot_refusee(self):
        cible = os.path.join(self.banc.racine_du_depot(), "studio-aligneur", "controle_refuse_test")
        r = subprocess.run([sys.executable, BANC, "--sortie", cible], capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("HORS du dépôt", r.stderr)
        self.assertFalse(os.path.exists(cible))

    @unittest.skipUnless(np is not None and glob.glob(os.path.join(VERITES, "*.verite.json")), "numpy ou prises absents")
    def test_mesure_des_douze_prises_avec_un_outil_factice(self):
        def factice(chemin_son, mots):
            with open(chemin_son.replace(".flac", ".verite.json"), encoding="utf-8") as f:
                verite = json.load(f)["mots"]
            # Toujours 50 ms trop tard : le décalage appris sur une moitié doit l'effacer sur l'autre.
            return [mot(m["texte"], m["debutSec"] + 0.05, m["finSec"] + 0.05) for m in verite]

        outil = {"nom": "factice", "licence": "essai", "commercial": True, "sans": False, "caler": factice, "fichiers": lambda: []}
        r = self.banc.mesurer(outil, VERITES, passages=3)
        self.assertEqual(r["prises"], 12)
        self.assertEqual(r["passages"], 3)
        self.assertAlmostEqual(r["sansDecalage"]["debutMedianMs"], 50.0, places=3)
        self.assertEqual(r["sansDecalage"]["partDebutsSous40ms"], 0.0)
        self.assertAlmostEqual(r["mesure"]["debutMedianMs"], 0.0, places=3)
        self.assertEqual(r["mesure"]["partDebutsSous40ms"], 1.0)
        self.assertAlmostEqual(r["decalageDebutMs"], 50.0, places=3)
        json.dumps(r)
        with tempfile.TemporaryDirectory() as d:
            self.assertFalse(self.banc.sortie_dans_le_depot(d))


def ecrire_prises(dossier, nombre, duree=30.0):
    """Prises écrites à la volée : deux mots chacune, sans aucun son."""
    for k in range(nombre):
        mots = [{"texte": "un", "debutSec": 1.0, "finSec": 1.5}, {"texte": "deux", "debutSec": 2.0, "finSec": 2.5}]
        with open(os.path.join(dossier, f"prise-{k:02d}.verite.json"), "w", encoding="utf-8") as f:
            json.dump({"mots": mots, "dureeSec": duree}, f)


def outil_factice(caler):
    return {"nom": "factice", "licence": "essai", "commercial": True, "sans": False, "caler": caler, "fichiers": lambda: []}


def rang(chemin_son):
    return int(os.path.basename(chemin_son)[len("prise-"):-len(".flac")])


def decales(mots, secondes):
    return [mot(t, 1.0 + k + secondes, 1.5 + k + secondes) for k, t in enumerate(mots)]


@unittest.skipUnless(BANC_PRESENT and np is not None, "numpy ou banc absent")
class TestMesure(unittest.TestCase):
    def setUp(self):
        self.banc = charger()
        self.dossier = tempfile.TemporaryDirectory()
        self.addCleanup(self.dossier.cleanup)

    def test_decalage_appris_sur_les_paires_verifie_sur_les_impaires(self):
        ecrire_prises(self.dossier.name, 4)
        outil = outil_factice(lambda son, mots: decales(mots, 0.07 if rang(son) % 2 else 0.05))
        r = self.banc.mesurer(outil, self.dossier.name, passages=1)
        self.assertAlmostEqual(r["decalageDebutMs"], 50.0, places=3)
        self.assertAlmostEqual(r["decalageFinMs"], 50.0, places=3)
        self.assertAlmostEqual(r["sansDecalage"]["debutMedianMs"], 70.0, places=3)
        self.assertAlmostEqual(r["mesure"]["debutMedianMs"], 20.0, places=3)

    def test_temps_de_calcul_et_memoire(self):
        ecrire_prises(self.dossier.name, 2)
        # Chargement : 7 s. Puis quatre appels (2 prises, 2 passages) de 3 s : 12 s pour 2 minutes de son.
        horloge = iter([100.0, 107.0, 200.0, 203.0, 300.0, 303.0, 400.0, 403.0, 500.0, 503.0])
        ressources = types.SimpleNamespace(RUSAGE_SELF=0, getrusage=lambda qui: types.SimpleNamespace(ru_maxrss=2_000_000))
        outil = outil_factice(lambda son, mots: decales(mots, 0.0))
        with mock.patch.dict(sys.modules, {"resource": ressources}), \
                mock.patch.object(self.banc.time, "perf_counter", lambda: next(horloge)):
            r = self.banc.mesurer(outil, self.dossier.name, passages=2)
        self.assertEqual(r["chargementSec"], 7.0)
        self.assertEqual(r["calculSecParMin"], 6.0)
        self.assertEqual(r["memoireGo"], 2.05)

    def test_mots_non_places_comptes_et_mis_a_part(self):
        ecrire_prises(self.dossier.name, 2)

        def caler(son, mots):
            # Le second mot n'est pas placé : son temps, inventé, est 300 ms trop tard.
            return [mot(mots[0], 1.01, 1.5), {**mot(mots[1], 2.3, 2.8), "aligne": False}]

        r = self.banc.mesurer(outil_factice(caler), self.dossier.name, passages=1)
        self.assertEqual(r["motsNonPlaces"], 2)
        self.assertEqual(r["mesure"]["mots"], 2)
        self.assertEqual(r["mesurePlaces"]["mots"], 1)
        self.assertEqual([p["prise"] for p in r["parPrise"]], ["prise-00", "prise-01"])
        for p in r["parPrise"]:
            self.assertEqual((p["mots"], p["motsNonPlaces"]), (2, 1))
            self.assertEqual(p["mesure"]["mots"], 2)
            self.assertEqual(p["mesurePlaces"]["mots"], 1)
        t = self.banc.tableau([r])
        self.assertIn("Mots non placés", t)
        self.assertIn("| `factice` | prise-01 | 1 / 2 |", t)


@unittest.skipUnless(BANC_PRESENT and np is not None, "numpy ou banc absent")
class TestAdaptateurs(unittest.TestCase):
    """Les trois adaptateurs, avec de faux modules à la place des bibliothèques lourdes et des modèles."""

    def setUp(self):
        self.banc = charger()
        import aligneur
        from aligneur import calage, ctc

        self.aligneur, self.calage, self.ctc = aligneur, calage, ctc
        self.audio = np.zeros(32000, dtype=np.float32)  # 2 s

    def outil(self, nom):
        return next(x for x in self.banc.adaptateurs() if x["nom"] == nom)

    def test_modele_en_service_appele_sans_decalage(self):
        appels = []

        def faux_caler(chemin_son, texte, **options):
            appels.append((chemin_son, texte, options))
            return {"mots": [{**mot("a", 0.1, 0.2), "score": 1}, {**mot("b", 0.3, 0.4), "aligne": False}]}

        torch = types.SimpleNamespace(hub=types.SimpleNamespace(get_dir=lambda: "absent"))
        with mock.patch.dict(sys.modules, {"torch": torch}), mock.patch.object(self.calage, "caler", faux_caler):
            mots = self.outil("actuel-voxpopuli")["caler"]("son.flac", ["a", "b"])
        self.assertEqual(appels, [("son.flac", "a b", {"latence": 0.0, "accrocher": False})])
        self.assertEqual(mots, [mot("a", 0.1, 0.2), {**mot("b", 0.3, 0.4), "aligne": False}])

    def test_wav2vec2_charge_la_revision_et_place_sans_recalage(self):
        dossier = tempfile.TemporaryDirectory()
        self.addCleanup(dossier.cleanup)
        open(os.path.join(dossier.name, "model.safetensors"), "wb").close()
        demandes = []

        def snapshot_download(depot, revision, allow_patterns):
            demandes.append((depot, revision, allow_patterns))
            return dossier.name

        suite = [0, 1, 2, 2, 0, 1, 0, 0, 0, 0]  # « a » sur les images 2 et 3, dix images de 0,2 s
        logp = np.full((len(suite), 3), -20.0)
        logp[np.arange(len(suite)), suite] = 0.0

        class Jetons:
            word_delimiter_token = "|"
            pad_token_id = 0

            def get_vocab(self):
                return {"<pad>": 0, "|": 1, "A": 2}

            def convert_tokens_to_ids(self, jeton):
                return 1

        class Modele:
            def eval(self):
                return lambda **entree: types.SimpleNamespace(logits=logp)

        def charge(valeur):
            return types.SimpleNamespace(from_pretrained=lambda chemin: valeur)

        faux = {
            "torch": types.SimpleNamespace(
                set_num_threads=lambda n: None, inference_mode=contextlib.nullcontext,
                log_softmax=lambda logits, dim: [types.SimpleNamespace(numpy=lambda: logits)]),
            "huggingface_hub": types.SimpleNamespace(snapshot_download=snapshot_download),
            "transformers": types.SimpleNamespace(
                AutoFeatureExtractor=charge(lambda audio, **options: {}), Wav2Vec2CTCTokenizer=charge(Jetons()),
                Wav2Vec2ForCTC=charge(Modele())),
        }
        outil = self.outil("jonatasgrosman")
        with mock.patch.dict(sys.modules, faux), mock.patch.object(self.calage, "lire_son", lambda c: self.audio), \
                mock.patch.object(self.ctc, "affiner", wraps=self.ctc.affiner) as affiner:
            mots = outil["caler"]("son.flac", ["a", "…"])
        self.assertEqual(demandes, [("jonatasgrosman/wav2vec2-large-xlsr-53-french", outil["revision"],
                                     ["*.json", "model.safetensors"])])
        self.assertFalse(affiner.call_args.kwargs["accrocher"])
        self.assertEqual((mots[0]["debutSec"], mots[0]["finSec"]), (0.2, 0.8))
        self.assertNotIn("aligne", mots[0])
        self.assertIs(mots[1]["aligne"], False)
        self.assertEqual(outil["fichiers"](), [dossier.name])

    def test_whisper_apparie_puis_recale_sur_les_blancs(self):
        transcrire = types.ModuleType("aligneur.transcrire")
        transcrire.DOSSIER_MODELES = "modeles"
        transcrire.transcrire_fichier = lambda chemin, glossaire: {"mots": [mot("a", 0.5, 0.9)]}
        conversions = []
        outil = self.outil("whisper-silences")
        with mock.patch.dict(sys.modules, {"aligneur.transcrire": transcrire}), \
                mock.patch.object(self.aligneur, "transcrire", transcrire, create=True), \
                mock.patch.object(self.calage, "lire_son", lambda c: self.audio), \
                mock.patch.object(self.banc.subprocess, "run", lambda commande, **o: conversions.append(commande)), \
                mock.patch.object(self.ctc, "affiner", wraps=self.ctc.affiner) as affiner:
            mots = outil["caler"]("son.flac", ["a", "b"])
        self.assertIn("son.flac", conversions[0])
        self.assertTrue(affiner.call_args.kwargs["accrocher"])
        self.assertEqual([m["mot"] for m in mots], ["a", "b"])
        self.assertNotIn("aligne", mots[0])
        self.assertIs(mots[1]["aligne"], False)
        self.assertEqual(outil["fichiers"](), ["modeles"])


if __name__ == "__main__":
    unittest.main()
