"""B-04 : registre des modèles de calage et mode « sans » (temps de Whisper resserrés sur les silences). Sans modèle."""
import gc
import importlib.util
import json
import os
import threading
import time
import unittest
import urllib.request
import weakref
from contextlib import redirect_stdout
from io import StringIO
from unittest import mock

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
if AVEC_NUMPY:
    import numpy as np

    from aligneur import calage, modeles_calage as mc
    from aligneur.__main__ import prechargement_du_calage
    from aligneur.serveur import ErreurAlignement, FileAlignement, creer_serveur, verifier_demande

FREQ = 16000
TEXTE = "un deux"


def son(duree: float, voix: list[tuple[float, float]]):
    """Silence numérique avec des plages de « voix » (sinus)."""
    t = np.arange(int(duree * FREQ)) / FREQ
    x = np.zeros(len(t), dtype=np.float32)
    for a, b in voix:
        dans = (t >= a) & (t < b)
        x[dans] = 0.3 * np.sin(2 * np.pi * 220 * t[dans])
    return x


def mot(texte: str, debut: float, fin: float) -> dict:
    return {"mot": texte, "debutSec": debut, "finSec": fin}


class Faux:
    """Un faux modèle, suivi par référence faible."""


def interdit(*_a, **_k):
    raise AssertionError("le modèle interdit ne doit pas être chargé")


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestRegistre(unittest.TestCase):
    def setUp(self):
        mc.lacher()
        self.addCleanup(mc.lacher)

    def test_actuel_garde_ses_reglages_et_n_est_pas_commercial(self):
        m = mc.MODELES["actuel"]
        self.assertEqual((m["latence"], m["supplementFin"], m["blanc"], m["separateur"]), (0.05, 0.18, "-", "|"))
        self.assertEqual((calage.LATENCE_MODELE_SEC, calage.FIN_SUPPLEMENT_SEC), (0.05, 0.18))
        self.assertIs(m["commercial"], False)
        self.assertNotIn("sans", mc.MODELES)
        self.assertNotIn("libre", mc.MODELES)  # aucun modèle permis à ce jour

    def test_un_seul_modele_en_memoire(self):
        vivants = []

        def charger():
            # L'autre est déjà lâché AU MOMENT de charger.
            gc.collect()
            self.assertEqual([v() for v in vivants if v() is not None], [])
            f = Faux()
            vivants.append(weakref.ref(f))
            return (f, {})

        faux = {"actuel": {**mc.MODELES["actuel"], "charger": charger}, "libre": {**mc.MODELES["actuel"], "charger": charger}}
        with mock.patch.dict(mc.MODELES, faux):
            mc.obtenir("actuel")
            mc.obtenir("actuel")
            self.assertEqual(len(vivants), 1)
            mc.obtenir("libre")
            gc.collect()
            self.assertEqual(mc.modele_charge(), "libre")
            self.assertEqual(sum(v() is not None for v in vivants), 1)

    def test_chargement_rate_rien_en_memoire(self):
        with mock.patch.dict(mc.MODELES, {"actuel": {**mc.MODELES["actuel"], "charger": interdit}}):
            with self.assertRaises(AssertionError):
                mc.obtenir("actuel")
        self.assertIsNone(mc.modele_charge())

    def test_nom_inconnu(self):
        with self.assertRaises(ValueError):
            mc.obtenir("sans")

    def test_verification_de_la_demande(self):
        for d in ({}, {"modele": "actuel"}, {"modele": "libre"}, {"modele": "sans"}):
            self.assertIsNone(mc.verifier_modele(d))
        for valeur in ("autre", "", None, 1, ["sans"]):
            self.assertEqual(mc.verifier_modele({"modele": valeur}), "modèle de calage inconnu")

    def test_sante(self):
        self.assertEqual(mc.etat_calage(), {"calageCharge": None})


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestSurSilences(unittest.TestCase):
    def test_mot_pose_au_milieu_d_un_blanc_ramene_au_son(self):
        audio = son(3.0, [(0.2, 0.8), (1.5, 2.2)])
        r = mc.caler_sur_silences(audio, [mot("un", 0.2, 0.8), mot("deux", 1.1, 2.9)])
        self.assertAlmostEqual(r[1]["debutSec"], 1.5, delta=0.02)
        # Une fin posée dans un blanc est ramenée au début de ce blanc.
        self.assertAlmostEqual(r[1]["finSec"], 2.2, delta=0.02)

    def test_fin_qui_deborde_dans_un_blanc_ramenee_a_son_debut(self):
        audio = son(3.0, [(0.2, 0.8), (1.5, 2.2)])
        r = mc.caler_sur_silences(audio, [mot("un", 0.2, 1.1), mot("deux", 1.1, 2.2)])
        for m, (debut, fin) in zip(r, [(0.2, 0.8), (1.5, 2.2)]):
            self.assertAlmostEqual(m["debutSec"], debut, delta=0.02)
            self.assertAlmostEqual(m["finSec"], fin, delta=0.02)

    def test_memes_mots_meme_ordre(self):
        reference = [mot("l'", 0.1, 0.2), mot("OPCO", 0.2, 0.6), mot("2027", 0.7, 1.0), mot("€", 1.0, 1.1)]
        r = mc.caler_sur_silences(son(2.0, [(0.1, 1.1)]), reference)
        self.assertEqual([m["mot"] for m in r], ["l'", "OPCO", "2027", "€"])

    def test_temps_croissants_et_bornes_reference_desordonnee_et_blanc_final(self):
        audio = son(2.0, [(0.2, 1.0)])
        reference = [mot("a", 0.9, 1.4), mot("b", 0.3, 0.2), mot("c", 5.0, 6.0), mot("d", 7.0, 8.0), mot("e", -1.0, 9.0)]
        r = mc.caler_sur_silences(audio, reference)
        precedent = 0.0
        for m in r:
            self.assertGreaterEqual(m["debutSec"], precedent)
            self.assertGreaterEqual(m["finSec"], m["debutSec"])
            self.assertLessEqual(m["finSec"], 2.0)
            precedent = m["debutSec"]

    def test_decalages_non_mesures(self):
        self.assertEqual((mc.LATENCE_WHISPER_SEC, mc.FIN_WHISPER_SEC), (0.0, 0.0))


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestDemande(unittest.TestCase):
    REFERENCE = None

    def setUp(self):
        mc.lacher()
        self.addCleanup(mc.lacher)
        self.reference = [mot("un", 0.2, 0.8), mot("deux", 1.1, 2.2)]
        lire = mock.patch.object(calage, "lire_son", lambda chemin: son(3.0, [(0.2, 0.8), (1.5, 2.2)]))
        lire.start()
        self.addCleanup(lire.stop)

    def test_sans_ne_charge_aucun_modele(self):
        with mock.patch.object(calage, "charger_modele", interdit), mock.patch.object(mc, "obtenir", interdit):
            r = mc.caler_demande("son", TEXTE, self.reference, "sans")
        self.assertEqual((r["modele"], r["motsNonAlignes"]), ("whisper+silences", 0))
        self.assertNotIn("repli", r)
        self.assertIsNone(mc.etat_calage()["calageCharge"])

    def test_sans_reference_refus_non_reessayable(self):
        for reference in (None, [], [{"mot": "un"}], [mot("un", float("nan"), 1.0)]):
            for modele in ("sans", "libre"):
                with self.assertRaises(ErreurAlignement) as e:
                    mc.caler_demande("son", TEXTE, reference, modele)
                self.assertEqual((e.exception.code, e.exception.reessayable), ("refuse", False))

    def test_libre_sans_modele_permis_repli_sur_les_silences(self):
        journal = StringIO()
        with mock.patch.object(calage, "charger_modele", interdit), redirect_stdout(journal):
            r = mc.caler_demande("son", TEXTE, self.reference, "libre")
        self.assertEqual((r["modele"], r["repli"]), ("whisper+silences", True))
        self.assertIn("repli", journal.getvalue())
        self.assertNotIn(TEXTE, journal.getvalue())

    def test_panne_de_libre_jamais_l_ancien(self):
        def panne():
            raise RuntimeError("poids absents : un deux")

        faux = {"libre": {**mc.MODELES["actuel"], "charger": panne}, "actuel": {**mc.MODELES["actuel"], "charger": interdit}}
        journal = StringIO()
        with mock.patch.dict(mc.MODELES, faux), redirect_stdout(journal):
            r = mc.caler_demande("son", TEXTE, self.reference, "libre")
        self.assertEqual((r["modele"], r["repli"]), ("whisper+silences", True))
        self.assertNotIn(TEXTE, journal.getvalue())

    def test_absent_ou_actuel_calcul_d_aujourd_hui(self):
        appels = []
        with mock.patch.object(calage, "caler", lambda *a, **k: appels.append((a, k)) or {"modele": "ancien"}):
            mc.caler_demande("son", TEXTE, self.reference)
            mc.caler_demande("son", TEXTE, None, "actuel")
        self.assertEqual(appels, [(("son", TEXTE, self.reference), {}), (("son", TEXTE, None), {})])

    def test_valeur_inconnue(self):
        with self.assertRaises(ErreurAlignement):
            mc.caler_demande("son", TEXTE, self.reference, "autre")


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestPrechargement(unittest.TestCase):
    def test_seul_zero_le_coupe(self):
        self.assertFalse(prechargement_du_calage({"STUDIO_ALIGNEUR_PRECHARGER_CALAGE": "0"}))
        for env in ({}, *({"STUDIO_ALIGNEUR_PRECHARGER_CALAGE": v} for v in ("", "1", "non", " 0 "))):
            self.assertTrue(prechargement_du_calage(env))

DEMANDE_HTTP = {"idAlignement": "a-1", "audio": "https://a", "texte": TEXTE}
DEPOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestServeur(unittest.TestCase):
    def test_modele_inconnu_refuse(self):
        self.assertEqual(verifier_demande({**DEMANDE_HTTP, "modele": "autre"}), "modèle de calage inconnu")
        self.assertEqual(verifier_demande({**DEMANDE_HTTP, "modele": None}), "modèle de calage inconnu")
        for m in mc.CHOIX:
            self.assertIsNone(verifier_demande({**DEMANDE_HTTP, "modele": m}))
        self.assertIsNone(verifier_demande(DEMANDE_HTTP))

    def _calculer(self, demande):
        """Arguments reçus par le calcul de la file."""
        recus = []
        file = FileAlignement(lambda *a: recus.append(a) or {}, lambda a, d: "son")
        file.soumettre(demande)
        fin = time.time() + 5
        while time.time() < fin and file.etat(demande["idAlignement"])["statut"] != "termine":
            time.sleep(0.02)
        return recus[0]

    def test_modele_passe_au_calcul_seulement_s_il_est_dans_la_demande(self):
        self.assertEqual(self._calculer(DEMANDE_HTTP), ("son", TEXTE, None))
        self.assertEqual(self._calculer({**DEMANDE_HTTP, "modele": "sans"}), ("son", TEXTE, None, "sans"))

    def _sante(self):
        serveur = creer_serveur(FileAlignement(lambda *a: {}), ("127.0.0.1", 0), cle="secrete")
        threading.Thread(target=serveur.serve_forever, daemon=True).start()
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{serveur.server_address[1]}/sante", timeout=5) as r:
                return json.loads(r.read())
        finally:
            serveur.shutdown()
            serveur.server_close()

    def test_sante_dit_le_calage_charge(self):
        faux = {"actuel": {**mc.MODELES["actuel"], "charger": lambda: ("m", {})}}
        with mock.patch.dict(mc.MODELES, faux):
            mc.lacher()
            self.assertIsNone(self._sante()["calageCharge"])
            mc.obtenir("actuel")
            self.assertEqual(self._sante()["calageCharge"], "actuel")
            mc.lacher()


class TestLivraison(unittest.TestCase):
    def _lire(self, *chemin):
        complet = os.path.join(DEPOT, *chemin)
        if not os.path.exists(complet):
            self.skipTest("dépôt incomplet (image du conteneur)")
        with open(complet, encoding="utf-8") as f:
            return f.read()

    def test_variable_du_prechargement_vide_par_defaut(self):
        texte = self._lire("deploiement", "docker-compose.yml")
        service = texte.split("\n  studio-aligneur:\n", 1)[1]
        self.assertIn("\n      STUDIO_ALIGNEUR_PRECHARGER_CALAGE: ${STUDIO_ALIGNEUR_PRECHARGER_CALAGE:-}\n", service)

    def test_avis_des_modeles_livres(self):
        texte = self._lire("NOTICE.md")
        for nom in ("Whisper `small`", "Silero VAD", "MediaPipe", "DeepFilterNet 3", "VOXPOPULI_ASR_BASE_10K_FR", "CC BY-NC 4.0", "retrait prévu"):
            self.assertIn(nom, texte)
        self.assertIn("Permanent Marker est sous licence Apache 2.0", texte)


if __name__ == "__main__":
    unittest.main()
