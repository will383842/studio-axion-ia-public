"""X-19a : la dictée passe devant ce qui attend, et son texte ne reste nulle part. Son de synthèse, sans modèle."""
import json
import os
import tempfile
import threading
import time
import unittest
from unittest import mock

from aligneur import transcrire
from aligneur.capacites import capacites_aligneur
from aligneur.facecam import TravauxFacecam
from aligneur.media import ErreurTravail


def demande(ident, **parametres):
    return {"idTravail": ident, "source": "https://stockage.exemple/son?sig=x", "parametres": parametres}


def dictee(ident):
    return demande(ident, ephemere=True, rang=0, dureeMaxSec=60)


def attendre(condition, delai=5.0):
    fin = time.time() + delai
    while time.time() < fin:
        if condition():
            return True
        time.sleep(0.01)
    return False


def dossier():
    return tempfile.mkdtemp(prefix="dictee-")


def present(racine, ident):
    return os.path.exists(os.path.join(racine, "transcrire", ident))


def contenu(racine):
    """Tout ce qui est écrit sous le dossier des travaux."""
    textes = []
    for base, _, noms in os.walk(racine):
        for nom in noms:
            with open(os.path.join(base, nom), "rb") as f:
                textes.append(f.read().decode("utf-8", "ignore"))
    return "".join(textes)


class TestPriorite(unittest.TestCase):
    def test_la_dictee_passe_devant_ce_qui_attend_sans_couper_ce_qui_tourne(self):
        ordre, ouvrir, parti = [], threading.Event(), threading.Event()

        def executant(d, dos, p):
            if d["idTravail"] == "long":
                parti.set()
                ouvrir.wait(5)
            ordre.append(d["idTravail"])
            return {}

        t = TravauxFacecam(dossier(), {"transcrire": executant})
        t.soumettre("transcrire", demande("long"))
        self.assertTrue(parti.wait(5))
        for ident in ("a", "b", "c"):
            t.soumettre("transcrire", demande(ident))
        t.soumettre("transcrire", dictee("voix"))
        ouvrir.set()
        self.assertTrue(attendre(lambda: len(ordre) == 5))
        self.assertEqual(ordre, ["long", "voix", "a", "b", "c"])
        self.assertEqual(t.etat("transcrire", "long")["statut"], "termine")

    def test_elle_passe_aussi_devant_un_travail_qui_attend_le_verrou(self):
        ordre, verrou = [], threading.Lock()
        verrou.acquire()  # un calage tourne
        t = TravauxFacecam(dossier(), {"transcrire": lambda d, dos, p: ordre.append(d["idTravail"]) or {}}, verrou_lourd=verrou)
        t.soumettre("transcrire", demande("a"))
        time.sleep(0.1)
        t.soumettre("transcrire", dictee("voix"))
        verrou.release()
        self.assertTrue(attendre(lambda: len(ordre) == 2))
        self.assertEqual(ordre, ["voix", "a"])


class TestOubli(unittest.TestCase):
    def _fini(self, t, racine, ident):
        t.soumettre("transcrire", dictee(ident))
        chemin = os.path.join(racine, "transcrire", ident, "etat.json")

        def termine():
            try:
                with open(chemin, encoding="utf-8") as f:
                    return json.load(f)["statut"] in ("termine", "echec")
            except (OSError, ValueError):
                return False

        self.assertTrue(attendre(termine))

    def test_lu_une_fois_puis_inconnu(self):
        racine = dossier()
        t = TravauxFacecam(racine, {"transcrire": lambda d, dos, p: {"mots": [{"mot": "remarque-dite"}]}})
        self._fini(t, racine, "v1")
        etat = t.etat("transcrire", "v1")
        self.assertEqual(etat["resultat"]["mots"][0]["mot"], "remarque-dite")
        self.assertNotIn("ephemere", etat)
        self.assertIsNone(t.etat("transcrire", "v1"))
        self.assertFalse(present(racine, "v1"))
        self.assertNotIn("remarque-dite", contenu(racine))

    def test_un_echec_aussi_est_oublie(self):
        def casse(d, dos, p):
            raise ErreurTravail("refuse", "Trop long.", False)

        racine = dossier()
        t = TravauxFacecam(racine, {"transcrire": casse})
        self._fini(t, racine, "v2")
        self.assertEqual(t.etat("transcrire", "v2")["statut"], "echec")
        self.assertIsNone(t.etat("transcrire", "v2"))

    def test_jamais_lu_efface_apres_dix_minutes(self):
        racine, heure = dossier(), [1000.0]
        t = TravauxFacecam(racine, {"transcrire": lambda d, dos, p: {"mots": []}}, horloge=lambda: heure[0])
        self._fini(t, racine, "v3")
        t.soumettre("transcrire", demande("ordinaire"))
        self.assertTrue(attendre(lambda: (t.etat("transcrire", "ordinaire") or {}).get("statut") == "termine"))
        heure[0] += 599
        t.purger_anciens()
        self.assertTrue(present(racine, "v3"))
        heure[0] += 2
        t.purger_anciens()
        self.assertFalse(present(racine, "v3"))
        self.assertTrue(present(racine, "ordinaire"))

    def test_jamais_repris_apres_redemarrage(self):
        racine = dossier()
        for ident, etat in (("v4", {"statut": "en_cours", "demande": dictee("v4")}), ("v5", {"statut": "termine", "ephemere": True, "resultat": {"mots": []}})):
            os.makedirs(os.path.join(racine, "transcrire", ident))
            with open(os.path.join(racine, "transcrire", ident, "etat.json"), "w", encoding="utf-8") as f:
                json.dump({**etat, "depuis": time.time()}, f)
        appels = []
        TravauxFacecam(racine, {"transcrire": lambda d, dos, p: appels.append(1) or {}})
        time.sleep(0.2)
        self.assertEqual(appels, [])
        self.assertFalse(present(racine, "v4"))
        self.assertFalse(present(racine, "v5"))


class TestTranscriptionEphemere(unittest.TestCase):
    def _lancer(self, duree_sondee, octets_son, **parametres):
        racine, deposes, appels = dossier(), [], []

        def extraire(source, chemin):
            with open(chemin, "wb") as f:
                f.truncate(octets_son)
            return chemin

        def ecrire(chemin, glossaire, progression, duree):
            appels.append(1)
            return {"mots": [{"mot": "oui", "debutSec": 0.0, "finSec": 0.5, "proba": 1.0}], "segments": [], "dureeSec": duree, "langue": "fr", "hesitationsAcoustiques": 0}

        with mock.patch.object(transcrire, "sonder", lambda *a, **k: {"son": True, "duree": duree_sondee, "largeur": 0, "hauteur": 0}), mock.patch.object(transcrire, "extraire_son", extraire), mock.patch.object(transcrire, "transcrire_fichier", ecrire), mock.patch.object(transcrire, "deposer_json_gz", lambda *a: deposes.append(a)):
            d = {"idTravail": "v", "source": "https://a", "parametres": parametres, "depots": {"transcription": "https://d", "cles": {}}}
            try:
                return transcrire.executer_transcription(d, racine, lambda p: None), deposes, appels, None
            except ErreurTravail as e:
                return None, deposes, appels, e

    def test_aucun_fichier_de_transcription(self):
        sortie, deposes, _, _ = self._lancer(8.0, 64000 * 8, ephemere=True, dureeMaxSec=60)
        self.assertEqual(deposes, [])
        self.assertNotIn("transcriptionCle", sortie)
        self.assertEqual(sortie["mots"], [{"mot": "oui", "debutSec": 0.0, "finSec": 0.5}])

    def test_plus_de_62_secondes_refuse_avant_tout_calcul(self):
        # Durée annoncée par le fichier, ou absente (enregistrement du navigateur) : mesurée sur le son extrait.
        for duree, octets in ((63.0, 64000 * 63), (0.0, 64000 * 63)):
            _, deposes, appels, erreur = self._lancer(duree, octets, ephemere=True, dureeMaxSec=60)
            self.assertEqual((erreur.code, erreur.reessayable, appels, deposes), ("refuse", False, [], []))
        self.assertIsNone(self._lancer(61.5, 64000 * 61, ephemere=True, dureeMaxSec=60)[3])


class TestCapacite(unittest.TestCase):
    def test_annoncee_seulement_avec_la_transcription(self):
        self.assertIn("transcrire.dictee", capacites_aligneur(["transcrire"]))
        self.assertNotIn("transcrire.dictee", capacites_aligneur(["son"]))


if __name__ == "__main__":
    unittest.main()
