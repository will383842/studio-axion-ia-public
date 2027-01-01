"""Banc d'écoute des nettoyeurs de voix (B-15) : fonctions pures et parcours avec de faux nettoyeurs, aucun modèle."""
import contextlib
import importlib.util
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ICI = os.path.dirname(os.path.abspath(__file__))
BANC = os.path.join(ICI, "..", "etudes", "banc_nettoyage.py")
BANC_PRESENT = os.path.isfile(BANC) or os.path.isdir(os.path.dirname(BANC))  # pas copié dans l'image du service
SANS_BANC = "banc d'étude absent (image de production)"
NUMPY = importlib.util.find_spec("numpy") is not None
FFMPEG = shutil.which("ffmpeg") is not None
AVEC_SON = BANC_PRESENT and NUMPY and FFMPEG


def charger():
    spec = importlib.util.spec_from_file_location("banc_nettoyage", BANC)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def voix(secondes=9.0, amplitude=0.1, graine=1):
    """Salves de bruit séparées par un léger fond : de quoi mesurer un niveau, un fond et un retard."""
    import numpy as np

    g = np.random.default_rng(graine)
    n = int(secondes * 48000)
    x = 0.004 * g.standard_normal(n)
    for d in range(0, n, 48000):
        x[d : d + 30000] += amplitude * g.standard_normal(len(x[d : d + 30000]))
    return x.astype(np.float32)


def reponses(cle, *voulues):
    """Les lettres qui choisissent ce qui est demandé ("nouveau", "temoin" ou "pareil"), extrait par extrait."""
    return ["P" if v == "pareil" else ("A" if p["a"] == v else "B") for p, v in zip(cle, voulues)]


@unittest.skipUnless(BANC_PRESENT, SANS_BANC)
class TestRegle(unittest.TestCase):
    def setUp(self):
        self.b = charger()
        self.extraits = [f"e{i}" for i in range(10)]

    def test_le_cote_du_nouveau_ne_se_devine_pas(self):
        en_a = sum(p["a"] == "nouveau" for g in range(20) for p in self.b.paires(self.extraits, g))
        self.assertTrue(80 <= en_a <= 120, en_a)
        self.assertEqual(self.b.paires(self.extraits, 7), self.b.paires(self.extraits, 7))
        self.assertNotEqual(self.b.paires(self.extraits, 7), self.b.paires(self.extraits, 8))
        for p in self.b.paires(self.extraits, 3):
            self.assertEqual({p["a"], p["b"]}, {"nouveau", "temoin"})

    def test_pareil_compte_pour_le_temoin(self):
        cle = self.b.paires(self.extraits, 1)
        v = self.b.verdict(reponses(cle, *["nouveau"] * 6, *["pareil"] * 4), cle)
        self.assertEqual((v["nouveau"], v["temoin"], v["pareil"], v["suite"]), (6, 0, 4, "garder"))

    def test_sept_sur_dix_remplace_si_le_calcul_tient(self):
        cle = [{**p, "tempsParMin": 60.0} for p in self.b.paires(self.extraits, 1)]
        lettres = reponses(cle, *["nouveau"] * 7, *["temoin"] * 3)
        self.assertEqual(self.b.verdict(lettres, cle)["suite"], "remplacer")
        lent = [{**p, "tempsParMin": 75.0} for p in cle]
        v = self.b.verdict(lettres, lent)
        self.assertEqual(v["suite"], "garder")
        self.assertIn("75", v["raison"])
        inconnu = self.b.verdict(lettres, [{**p, "tempsParMin": None} for p in cle])
        self.assertEqual(inconnu["suite"], "garder")

    def test_sous_dix_extraits_on_garde_et_la_raison_le_dit(self):
        cle = self.b.paires(self.extraits[:8], 1)
        v = self.b.verdict(reponses(cle, *["nouveau"] * 8), cle)
        self.assertEqual((v["suite"], v["raison"]), ("garder", "8 extraits, il en faut 10"))

    def test_une_reponse_en_trop_en_moins_ou_inventee_est_refusee(self):
        cle = self.b.paires(self.extraits, 1)
        for lettres in (["A"] * 9, ["A"] * 11, ["A"] * 9 + ["X"]):
            with self.assertRaises(ValueError):
                self.b.verdict(lettres, cle)

    def test_les_deux_ordres_de_filtres(self):
        from_son = __import__("aligneur.son", fromlist=["CHAINE_VOIX"]).CHAINE_VOIX
        self.assertEqual(self.b.ORDRES["actuel"], from_son)
        self.assertEqual(sorted(self.b.ORDRES["propose"].split(",")), sorted(from_son.split(",")))
        self.assertLess(self.b.ORDRES["propose"].index("deesser"), self.b.ORDRES["propose"].index("equalizer"))

    def test_la_voix_ne_part_nulle_part_et_la_revision_des_poids_est_figee(self):
        with open(BANC, encoding="utf-8") as f:
            source = f.read()
        self.assertEqual(re.findall(r"https?://", source), [])
        self.assertEqual((self.b.DEPOT_POIDS, self.b.REVISION_POIDS), ("Ceva-IP/DPDFNet", "dd6818d0"))
        self.assertEqual(self.b.revision_entiere(["ffff", "dd6818d0" + "a" * 32]), "dd6818d0" + "a" * 32)
        with self.assertRaisesRegex(RuntimeError, "dd6818d0"):
            self.b.revision_entiere(["0123456789"])

    def test_rien_de_lourd_au_chargement(self):
        sonde = (
            "import importlib.util, sys\n"
            f"s = importlib.util.spec_from_file_location('b', {BANC!r}); m = importlib.util.module_from_spec(s); s.loader.exec_module(m)\n"
            "print([n for n in ('numpy', 'torch', 'df', 'dpdfnet', 'faster_whisper', 'huggingface_hub') if n in sys.modules])\n"
        )
        r = subprocess.run([sys.executable, "-c", sonde], capture_output=True, text=True, timeout=60)
        self.assertEqual((r.returncode, r.stdout.strip()), (0, "[]"), r.stderr)


@unittest.skipUnless(AVEC_SON, "banc, numpy ou ffmpeg absent")
class TestSon(unittest.TestCase):
    def setUp(self):
        self.b = charger()

    def test_le_plus_fort_ne_gagne_pas(self):
        a = self.b.niveler(voix())
        self.assertFalse(self.b.egaux(a, a * 10 ** (0.5 / 20)))
        self.assertTrue(self.b.egaux(self.b.niveler(voix()), self.b.niveler(voix() * 10 ** (7 / 20))))

    def test_niveler_ne_pose_qu_un_gain(self):
        import numpy as np

        x = voix()
        y = self.b.niveler(x)
        forts = np.abs(x) > 1e-3
        self.assertLess(float(np.ptp(y[forts] / x[forts])), 1e-3)

    def test_un_outil_qui_raccourcit_ou_retarde_est_refuse(self):
        import numpy as np

        x = voix()
        self.assertIsNone(self.b.defaut_de_calage(x.copy(), x))
        self.assertIn("longueur", self.b.defaut_de_calage(x[:-1], x))
        tard = np.concatenate([np.zeros(480, dtype=np.float32), x[:-480]])
        self.assertIn("retard", self.b.defaut_de_calage(tard, x))
        a_peine = np.concatenate([np.zeros(96, dtype=np.float32), x[:-96]])
        self.assertIsNone(self.b.defaut_de_calage(a_peine, x))

    def test_dose_nulle_extrait_ecarte(self):
        prises = [{"dose": 0.0, "signal": voix()}, {"dose": 0.85, "signal": voix(20.0)}]
        places = self.b.extraits_de(prises, "nettoyeurs")
        self.assertEqual({p for p, _, _ in places}, {1})
        self.assertEqual({p for p, _, _ in self.b.extraits_de(prises, "ordre")}, {0, 1})
        self.assertTrue(all((b - a) <= 8 * 48000 for _, a, b in places))
        self.assertEqual(len(self.b.extraits_de([{"dose": 0.4, "signal": voix(200.0)}], "nettoyeurs")), 10)

    def test_la_page_ne_vend_pas_la_meche(self):
        x = voix(2.0)
        html = self.b.page([(x, x)] * 10)
        sans_sons = re.sub(r"data:audio/wav;base64,[A-Za-z0-9+/=]+", "", html).lower()
        for interdit in ("deepfilter", "dpdf", "cle", "nouveau", "temoin", "<audio", "http"):
            self.assertNotIn(interdit, sans_sons)
        self.assertEqual(html.count("data:audio/wav;base64,"), 20)
        self.assertIn("Pareil", html)


@unittest.skipUnless(AVEC_SON, "banc, numpy ou ffmpeg absent")
class TestParcours(unittest.TestCase):
    def setUp(self):
        self.b = charger()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.prises = os.path.join(self.tmp.name, "prises-de-quelqu-un")
        self.sortie = os.path.join(self.tmp.name, "sortie")
        os.makedirs(self.prises)
        from aligneur.son import ecrire_wav

        ecrire_wav(os.path.join(self.prises, "nom-secret.wav"), voix(90.0))

    def lancer(self, *argv, nettoyer=None):
        sortie, erreur = io.StringIO(), io.StringIO()
        faux = nettoyer or (lambda outil, signal, dose: signal * (0.5 if outil == "dpdfnet" else 0.7))
        with mock.patch.object(self.b, "nettoyer", faux), mock.patch.object(self.b, "installe", lambda _nom: True), \
                mock.patch.object(self.b, "preparer", lambda _outil: None), \
                mock.patch.object(self.b, "_lancer", lambda args: self.b.principal(args)), \
                mock.patch.object(self.b, "transcripteur", lambda: None), \
                contextlib.redirect_stdout(sortie), contextlib.redirect_stderr(erreur):
            code = self.b.principal(list(argv))
        return code, sortie.getvalue() + erreur.getvalue()

    def lire(self, nom):
        with open(os.path.join(self.sortie, nom), encoding="utf-8") as f:
            return f.read()

    def test_page_cle_a_part_et_aucun_nom_de_prise(self):
        code, dit = self.lancer("--prises-privees", self.prises, "--sortie", self.sortie)
        self.assertEqual(code, 0, dit)
        cle = json.loads(self.lire("cle.json"))
        self.assertEqual((cle["sujet"], len(cle["paires"])), ("nettoyeurs", 10))
        self.assertIsNotNone(cle["paires"][0]["tempsParMin"])
        rapport = self.lire("banc_nettoyage.json")
        for texte in (rapport, self.lire("cle.json"), self.lire("page.html"), dit):
            self.assertNotIn("nom-secret", texte)
            self.assertNotIn("prises-de-quelqu-un", texte)
        mesures = json.loads(rapport)["outils"]["dpdfnet"][0]
        self.assertEqual(set(mesures), {"prise", "dose", "fond_db", "erreurs_mots", "temps_par_min", "memoire_mo", "longueur_egale"})
        self.assertIsNone(mesures["erreurs_mots"])

        lettres = "".join(reponses(cle["paires"], *["nouveau"] * 10))
        code, dit = self.lancer("--depouiller", lettres, "--cle", os.path.join(self.sortie, "cle.json"))
        self.assertEqual((code, json.loads(dit)["suite"]), (0, "remplacer"), dit)

    def test_sujet_ordre_une_seule_question(self):
        code, dit = self.lancer("--prises-privees", self.prises, "--sortie", self.sortie, "--sujet", "ordre")
        self.assertEqual(code, 0, dit)
        cle = json.loads(self.lire("cle.json"))
        self.assertEqual(cle["sujet"], "ordre")
        self.assertNotIn("tempsParMin", cle["paires"][0])

    def test_un_outil_qui_raccourcit_est_refuse_avec_la_raison(self):
        code, dit = self.lancer("--prises-privees", self.prises, "--sortie", self.sortie,
                                nettoyer=lambda outil, signal, dose: signal[:-1] if outil == "dpdfnet" else signal)
        self.assertEqual(code, 1, dit)
        self.assertIn("longueur", dit)
        self.assertFalse(os.path.exists(os.path.join(self.sortie, "page.html")))

    def test_une_sortie_ou_des_prises_dans_le_depot_sont_refusees(self):
        for argv in (["--sortie", os.path.join(ICI, "sortie")], ["--sortie", self.sortie, "--prises-privees", ICI]):
            code, dit = self.lancer(*argv)
            self.assertEqual(code, 2, dit)
            self.assertIn("HORS du dépôt", dit)

    def test_outil_absent(self):
        erreur = io.StringIO()
        with mock.patch.object(self.b, "installe", lambda nom: nom != "dpdfnet"), contextlib.redirect_stderr(erreur):
            code = self.b.principal(["--sortie", self.sortie])
        self.assertEqual(code, 2)
        self.assertIn("DPDFNet n'est pas installé", erreur.getvalue())


if __name__ == "__main__":
    unittest.main()
