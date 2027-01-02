"""Banc de mise en texte (B-03b) : fonctions pures et adaptateurs, aucun modèle ni son réel."""
import contextlib
import importlib.util
import io
import json
import os
import pkgutil
import subprocess
import sys
import tempfile
import types
import unittest
from unittest import mock

ICI = os.path.dirname(os.path.abspath(__file__))
BANC = os.path.join(ICI, "..", "etudes", "banc_texte.py")
VERITES = os.path.join(ICI, "..", "..", "tests", "fixtures", "banc-coupes")
BANC_PRESENT = os.path.isfile(BANC)  # l'outil d'étude n'est pas copié dans l'image du service
SANS_BANC = "banc d'étude absent (image de production)"


def charger():
    spec = importlib.util.spec_from_file_location("banc_texte", BANC)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def mot(texte, debut=0.0, fin=0.1, **plus):
    return {"mot": texte, "debutSec": debut, "finSec": fin, **plus}


def suite(*textes):
    return [mot(t, float(i), i + 0.5) for i, t in enumerate(textes)]


def verite(*textes, euh=()):
    return [{"texte": t, "debutSec": float(i), "finSec": i + 0.5, "role": "euh" if i in euh else "voulu"}
            for i, t in enumerate(textes)]


def resultat(nom, taux=0.3, trouves=10, commercial=True, memoire=1.0, calcul=30.0, mesure=True):
    return {"nom": nom, "commercial": commercial, "memoireGo": memoire, "calculSecParMin": calcul,
            "mesure": {"taux": taux, "euh": {"trouves": trouves}} if mesure else None}


def ecrire_prises(dossier, textes, euh=()):
    with open(os.path.join(dossier, "prise-secrete.verite.json"), "w", encoding="utf-8") as f:
        json.dump({"mots": verite(*textes, euh=euh), "dureeSec": 30.0}, f)


def outil(transcrire, nom="factice"):
    return {"nom": nom, "licence": "essai", "commercial": True, "temoin": False, "revision": "r",
            "transcrire": transcrire, "fichiers": lambda: []}


@unittest.skipUnless(BANC_PRESENT, SANS_BANC)
class TestPur(unittest.TestCase):
    def setUp(self):
        self.banc = charger()

    def test_temps_decroissants_ou_hors_du_son_refuses(self):
        self.banc.verifier_texte([mot("a", 0.0, 0.2), mot("b", 0.2, 0.5)], 1.0)
        for faux in ([mot("a", 0.5, 0.6), mot("b", 0.2, 0.7)], [mot("a", 0.8, 1.2)], [mot("a", -0.1, 0.2)]):
            with self.assertRaises(ValueError):
                self.banc.verifier_texte(faux, 1.0)

    def test_un_adaptateur_aux_temps_decroissants_est_refuse(self):
        with tempfile.TemporaryDirectory() as d:
            ecrire_prises(d, ["un", "deux"])
            faux = outil(lambda son: {"mots": [mot("un", 2.0, 2.5), mot("deux", 1.0, 1.5)]})
            with self.assertRaises(ValueError):
                self.banc.mesurer(faux, d, passages=1)

    def test_taux_d_erreur(self):
        attendus = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]
        entendus = ["a", "x", "c", "e", "f", "g", "h", "i", "j", "k"]  # b remplacé, d oublié, k ajouté
        r = self.banc.erreurs_de_mots(attendus, entendus)
        self.assertEqual((r["attendus"], r["remplaces"], r["oublies"], r["ajoutes"]), (10, 1, 1, 1))
        self.assertAlmostEqual(r["taux"], 0.3)

    def test_paires_de_mots(self):
        self.assertEqual(self.banc.aligner_mots(["a", "b"], ["a", "x", "b"]), [(0, 0), (None, 1), (1, 2)])
        self.assertEqual(self.banc.aligner_mots(["a"], []), [(0, None)])

    def test_un_euh_efface_ne_compte_qu_une_fois(self):
        attendus = verite("bonjour", "euh", "tous", euh=(1,))
        entendus = [mot("bonjour", 0.0, 0.5), mot("tous", 2.0, 2.5)]
        self.assertEqual(self.banc.erreurs_de_mots(attendus, entendus)["taux"], 0.0)
        e = self.banc.euh_entendus(attendus, entendus)
        self.assertEqual((e["attendus"], e["trouves"], e["inventes"]), (1, 0, 0))

    def test_euh_trouve_invente_et_sa_source(self):
        attendus = verite("a", "euh", "b", "euh", euh=(1, 3))
        entendus = [mot("a", 0.0, 0.5), mot("Heu,", 1.25, 1.6), mot("b", 2.0, 2.5),
                    mot("euh", 3.1, 3.4, source="acoustique"), mot("hum", 9.0, 9.2)]
        e = self.banc.euh_entendus(attendus, entendus)
        self.assertEqual((e["attendus"], e["trouves"], e["inventes"]), (2, 2, 1))
        self.assertEqual(e["par"], {"modele": 1, "acoustique": 1})
        self.assertEqual(self.banc.erreurs_de_mots(attendus, entendus)["taux"], 0.0)

    def test_euh_a_plus_de_0_3_s_n_est_pas_trouve(self):
        e = self.banc.euh_entendus(verite("a", "euh", euh=(1,)), [mot("euh", 1.31, 1.6)])
        self.assertEqual((e["trouves"], e["inventes"]), (0, 1))

    def test_un_nombre_en_chiffres_ne_compte_pas_faux(self):
        r = self.banc.erreurs_de_mots(verite("trois", "Été,", "vingt-deux"), suite("3", "ete", "22"))
        self.assertEqual(r["taux"], 0.0)


@unittest.skipUnless(BANC_PRESENT, SANS_BANC)
class TestChoisir(unittest.TestCase):
    def setUp(self):
        self.banc = charger()
        self.temoin = resultat("whisper-small", taux=0.30, trouves=10)

    def choisir(self, *autres):
        s = self.banc.choisir([self.temoin, *autres])
        return s, {e["nom"]: e["raison"] for e in s["ecartes"]}

    def test_sans_licence_claire_ecarte_meme_sans_erreur(self):
        s, raisons = self.choisir(resultat("gagnant", taux=0.0, commercial=None))
        self.assertEqual(s["choix"], "whisper-small")
        self.assertIn("licence", raisons["gagnant"])

    def test_un_euh_de_moins_que_le_temoin_ecarte(self):
        s, raisons = self.choisir(resultat("sourd", taux=0.15, trouves=9))
        self.assertEqual(s["choix"], "whisper-small")
        self.assertIn("euh", raisons["sourd"])

    def test_un_petit_gain_ne_suffit_pas(self):
        s, raisons = self.choisir(resultat("peu", taux=0.24))
        self.assertEqual(s["choix"], "whisper-small")
        self.assertIn("tiers", raisons["peu"])

    def test_au_dessus_d_un_seuil_ecarte(self):
        s, raisons = self.choisir(resultat("lourd", taux=0.0, memoire=4.6), resultat("lent", taux=0.0, calcul=121.0),
                                  resultat("absent", mesure=False))
        self.assertEqual(s["choix"], "whisper-small")
        self.assertIn("mémoire", raisons["lourd"])
        self.assertIn("calcul", raisons["lent"])
        self.assertIn("non mesuré", raisons["absent"])

    def test_un_tiers_juste_suffit_puis_erreurs_et_vitesse_departagent(self):
        s, _ = self.choisir(resultat("juste", taux=0.20))
        self.assertEqual(s["choix"], "juste")
        s, _ = self.choisir(resultat("moins", taux=0.20), resultat("mieux", taux=0.10))
        self.assertEqual(s["choix"], "mieux")
        s, _ = self.choisir(resultat("lent", taux=0.10, calcul=90.0), resultat("vif", taux=0.10, calcul=40.0))
        self.assertEqual(s["choix"], "vif")
        self.assertEqual(s["secours"], "whisper-small")

    def test_temoin_non_mesure_personne_ne_gagne(self):
        self.temoin = resultat("whisper-small", mesure=False)
        s, raisons = self.choisir(resultat("seul", taux=0.0))
        self.assertEqual((s["choix"], s["secours"]), ("whisper-small", "whisper-small"))
        self.assertIn("témoin", raisons["seul"])


@unittest.skipUnless(BANC_PRESENT, SANS_BANC)
class TestAdaptateurs(unittest.TestCase):
    def setUp(self):
        self.banc = charger()
        self.tous = {a["nom"]: a for a in self.banc.adaptateurs()}

    def test_noms_licences_et_temoin(self):
        self.assertEqual(list(self.tous), ["whisper-small", "whisper-medium", "whisper-large-v3-turbo",
                                           "cohere-transcribe-nano"])
        self.assertEqual([a["commercial"] for a in self.tous.values()], [True, True, True, None])
        self.assertEqual([n for n, a in self.tous.items() if a["temoin"]], ["whisper-small"])

    def test_revisions_entieres_ou_absentes(self):
        self.assertEqual(self.tous["whisper-small"]["revision"], "536b0662742c02347bc0e980a01041f333bce120")
        for a in self.tous.values():
            if a["revision"] is not None:
                self.assertRegex(a["revision"], r"\A[0-9a-f]{40}\Z")

    def test_revision_a_fixer_refuse_de_charger(self):
        for nom, a in self.tous.items():
            if a["revision"] is None:
                with self.assertRaisesRegex(RuntimeError, "révision à fixer"):
                    a["transcrire"]("son.flac")

    def test_whisper_pose_la_revision_avant_d_importer_la_route(self):
        vus = []

        def snapshot_download(depot, revision):
            vus.append((depot, revision))
            return "dossier-du-modele"

        transcrire = types.ModuleType("aligneur.transcrire")
        transcrire.transcrire_fichier = lambda wav, glossaire: vus.append(
            (os.environ.get("STUDIO_WHISPER_MODELE"), glossaire)) or {"mots": [mot("a")]}
        import aligneur

        faux = {"huggingface_hub": types.SimpleNamespace(snapshot_download=snapshot_download),
                "aligneur.transcrire": transcrire}
        with mock.patch.dict(sys.modules, faux), mock.patch.object(aligneur, "transcrire", transcrire, create=True), \
                mock.patch.dict(os.environ, {}), mock.patch.object(self.banc.subprocess, "run") as run:
            r = self.tous["whisper-small"]["transcrire"]("son.flac")
        self.assertEqual(r, {"mots": [mot("a")]})
        self.assertEqual(vus, [("Systran/faster-whisper-small", "536b0662742c02347bc0e980a01041f333bce120"),
                               ("dossier-du-modele", [])])
        self.assertEqual(run.call_args.args[0][:1], ["ffmpeg"])

    def _cohere_sous_faux(self, calage):
        """`transcrire` de Cohere avec de fausses bibliothèques : rien n'est téléchargé. Rend (résultat, appels)."""
        vus = []

        class Entrees(dict):
            def to(self, appareil, dtype=None):
                return self

        class Processeur:
            @classmethod
            def from_pretrained(cls, chemin):
                vus.append(("processeur", chemin))
                return cls()

            def apply_transcription_request(self, son, **options):
                vus.append(("demande", son, options))
                return Entrees(attention_mask="masque", audio_chunk_index=[(0, None)])

            def decode(self, sequences, **options):
                return ["bonjour à tous"]

            def align_word_timestamps(self, textes, logits, masque, **options):
                vus.append(("calage", textes, logits, masque, options))
                return [calage]

        class Modele:
            device, dtype = "cpu", "float32"

            @classmethod
            def from_pretrained(cls, chemin):
                vus.append(("modele", chemin))
                return cls()

            def generate(self, **options):
                vus.append(("generation", options.get("return_alignment_logits")))
                return types.SimpleNamespace(sequences="sequences", alignment_logits="logits")

        def snapshot_download(depot, revision):
            vus.append(("telecharge", depot, revision))
            return "dossier-cohere"

        euh = {"mot": "euh", "debutSec": 0.5, "finSec": 0.7, "source": "acoustique"}
        route = types.ModuleType("aligneur.transcrire")
        route.lire_son_16k = lambda wav: "son"
        hesitations = types.ModuleType("aligneur.hesitations")
        hesitations.avec_pauses_remplies = lambda son, sr, mots: ([*mots, euh], 1)
        import aligneur

        faux = {"huggingface_hub": types.SimpleNamespace(snapshot_download=snapshot_download),
                "transformers": types.SimpleNamespace(CohereAsrV2ForConditionalGeneration=Modele,
                                                      CohereAsrV2Processor=Processeur),
                "aligneur.transcrire": route, "aligneur.hesitations": hesitations}
        outil = self.banc._cohere("c" * 40)
        with mock.patch.dict(sys.modules, faux), mock.patch.object(aligneur, "transcrire", route, create=True), \
                mock.patch.object(aligneur, "hesitations", hesitations, create=True), \
                mock.patch.object(self.banc.subprocess, "run"):
            r = outil["transcrire"]("son.flac")
            outil["transcrire"]("son.flac")
        return r, vus

    def test_cohere_garde_les_euh_et_passe_par_les_memes_pauses(self):
        r, vus = self._cohere_sous_faux({"chunks": [{"text": "bonjour", "timestamp": (0.1, 0.4)}],
                                         "unaligned_words": [], "alignment_error": None})
        self.assertEqual([(m["mot"], m["debutSec"], m["finSec"]) for m in r["mots"]],
                         [("bonjour", 0.1, 0.4), ("euh", 0.5, 0.7)])
        self.assertEqual(vus[0], ("telecharge", "CohereLabs/cohere-transcribe-2.0-nano", "c" * 40))
        self.assertIn(("demande", "son", {"language": "fr", "transcript_mode": "verbatim"}), vus)
        self.assertIn(("generation", True), vus)
        self.assertIn(("calage", ["bonjour à tous"], "logits", "masque",
                       {"language": "fr", "audio_chunk_index": [(0, None)]}), vus)
        self.assertEqual([v[0] for v in vus].count("modele"), 1)  # chargé une seule fois

    def test_cohere_un_mot_sans_heure_arrete_la_mesure(self):
        with self.assertRaisesRegex(RuntimeError, "sans heure"):
            self._cohere_sous_faux({"chunks": [], "unaligned_words": [{"text": "bonjour", "index": 0}],
                                    "alignment_error": "x"})


@unittest.skipUnless(BANC_PRESENT, SANS_BANC)
class TestBanc(unittest.TestCase):
    def setUp(self):
        self.banc = charger()

    def test_mesure_additionne_les_prises(self):
        with tempfile.TemporaryDirectory() as d:
            ecrire_prises(d, ["bonjour", "euh", "tous"], euh=(1,))
            r = self.banc.mesurer(outil(lambda son: {"mots": [mot("bonjour", 0.04, 0.5), mot("toux", 2.0, 2.5)]}), d)
        self.assertEqual((r["prises"], r["passages"]), (1, 3))
        self.assertEqual((r["mesure"]["attendus"], r["mesure"]["remplaces"], r["mesure"]["taux"]), (2, 1, 0.5))
        self.assertEqual(r["mesure"]["euh"]["attendus"], 1)
        self.assertAlmostEqual(r["decalageDebutMedianMs"], 40.0)
        self.assertEqual(r["parPrise"][0]["prise"], "prise-secrete")

    def test_option_privee_aucun_mot_ni_nom_ne_sort(self):
        with tempfile.TemporaryDirectory() as prises, tempfile.TemporaryDirectory() as sortie:
            ecrire_prises(prises, ["zyzomys", "quetzal"])
            faux = outil(lambda son: {"mots": [mot("zyzomys", 0.0, 0.5), mot("ornithorynque", 1.0, 1.5)]})
            ecran = io.StringIO()
            with mock.patch.object(self.banc, "adaptateurs", lambda: [faux]), contextlib.redirect_stdout(ecran):
                self.assertEqual(self.banc.principal(["--prises-privees", prises, "--sortie", sortie,
                                                      "--outil", "factice", "--passages", "1"]), 0)
            with open(os.path.join(sortie, "factice.json"), encoding="utf-8") as f:
                ecrit = f.read()
        for interdit in ("zyzomys", "quetzal", "ornithorynque", "prise-secrete"):
            self.assertNotIn(interdit, ecrit + ecran.getvalue())
        self.assertEqual(json.loads(ecrit)["parPrise"][0]["prise"], 1)

    def test_prises_privees_dans_le_depot_refusees(self):
        with tempfile.TemporaryDirectory() as sortie:
            r = subprocess.run([sys.executable, BANC, "--prises-privees", VERITES, "--sortie", sortie],
                               capture_output=True, text=True)
            self.assertEqual(r.returncode, 2)
            self.assertEqual(os.listdir(sortie), [])

    def test_sortie_dans_le_depot_refusee(self):
        cible = os.path.join(ICI, "controle_refuse_test")
        r = subprocess.run([sys.executable, BANC, "--sortie", cible], capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)
        self.assertIn("HORS du dépôt", r.stderr)
        self.assertFalse(os.path.exists(cible))

    def test_aide_et_chargement_ne_lancent_rien(self):
        code = ("import importlib.util,sys;s=importlib.util.spec_from_file_location('b',sys.argv[1]);"
                "m=importlib.util.module_from_spec(s);s.loader.exec_module(m);m.adaptateurs();m.principal(['--aide']);"
                "print([n for n in ('numpy','torch','transformers','faster_whisper','huggingface_hub') if n in sys.modules])")
        r = subprocess.run([sys.executable, "-c", code, BANC], capture_output=True, text=True, check=True)
        self.assertEqual(r.stdout.strip().splitlines()[-1], "[]")

    def test_aucun_module_du_service_n_importe_le_banc(self):
        paquet = os.path.join(ICI, "..", "aligneur")
        for m in pkgutil.iter_modules([paquet]):
            with open(os.path.join(paquet, f"{m.name}.py"), encoding="utf-8") as f:
                self.assertNotIn("banc_texte", f.read(), m.name)


if __name__ == "__main__":
    unittest.main()
