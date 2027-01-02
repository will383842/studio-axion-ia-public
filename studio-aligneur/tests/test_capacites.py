"""X-12 : `/sante` dit la version et les capacités ; le résultat d'un travail garde les réglages reçus. Sans modèle."""
import json
import os
import tempfile
import threading
import time
import unittest
import urllib.request
from unittest import mock

from aligneur.capacites import VERSION, capacites_aligneur, parametres_recus
from aligneur.facecam import TravauxFacecam
from aligneur.media import VARIABLE_APPLE_LOG
from aligneur.serveur import FileAlignement, creer_serveur

DEMANDE = {"idTravail": "t-1", "source": "https://a"}


def executant(demande, dossier, progression):
    return {"sonCle": "s"}


def travaux(executants):
    return TravauxFacecam(tempfile.mkdtemp(prefix="capacites-"), executants)


def resultat_de(demande, resultat=None):
    t = travaux({"son": lambda d, dossier, p: {"sonCle": "s"} if resultat is None else resultat})
    t.soumettre("son", demande)
    fin = time.time() + 5
    while time.time() < fin and (t.etat("son", demande["idTravail"]) or {}).get("statut") != "termine":
        time.sleep(0.02)
    return t.etat("son", demande["idTravail"])["resultat"]


class TestCapacites(unittest.TestCase):
    def test_les_reglages_de_l_image_sont_annonces_et_la_version_augmentee(self):
        noms = capacites_aligneur(["image"])
        for nom in ("image.dents", "image.gardes-visage", "image.lumiere-stable", "image.peau-cible", "image.planche"):
            self.assertIn(nom, noms)
        self.assertEqual(VERSION, "6")
        for nom in ("aligner.modele", "son.profil", "son.profils"):
            self.assertIn(nom, capacites_aligneur(["son", "image"]))
        # Sans la route `son`, ses réglages ne sont pas annoncés.
        self.assertNotIn("son.profil", capacites_aligneur(["image"]))
        self.assertIn("transcrire.son-leger", capacites_aligneur(["transcrire"]))

    def test_les_reglages_du_troisieme_tour_suivent_leur_route(self):
        attendus = {"image": ("image.synchro-livree", "image.controle-image"), "son": ("son.raccords", "son.mesurer"), "visages": ("visages.deux-visages",)}
        for route, noms in attendus.items():
            for nom in noms:
                self.assertIn(nom, capacites_aligneur([route]))
                self.assertNotIn(nom, capacites_aligneur(["transcrire"]))

    def test_apple_log_annonce_seulement_variable_posee(self):
        for valeur, attendu in ((None, False), ("", False), ("0", False), ("true", False), ("1", True)):
            with mock.patch.dict(os.environ, {} if valeur is None else {VARIABLE_APPLE_LOG: valeur}, clear=False):
                if valeur is None:
                    os.environ.pop(VARIABLE_APPLE_LOG, None)
                self.assertEqual("image.apple-log" in capacites_aligneur(["image"]), attendu, valeur)
                self.assertNotIn("image.apple-log", capacites_aligneur(["son"]))

    def test_la_variable_est_transmise_au_conteneur_vide(self):
        with open(os.path.join(os.path.dirname(__file__), "..", "..", "deploiement", "docker-compose.yml"), encoding="utf-8") as f:
            service = f.read().split("\n  studio-aligneur:\n")[1].split("\n    volumes:")[0]
        self.assertIn(f"{VARIABLE_APPLE_LOG}: ${{{VARIABLE_APPLE_LOG}:-}}", service)

    def test_liste_triee_sans_doublon(self):
        self.assertEqual(capacites_aligneur(["son", "image", "image.bilan", "son"]), ["aligner", "aligner.modele", "image", "image.bilan", "image.controle-image", "image.dents", "image.gardes-visage", "image.lumiere-stable", "image.peau-cible", "image.planche", "image.retouche", "image.synchro-livree", "son", "son.mesurer", "son.profil", "son.profils", "son.raccords"])
        self.assertEqual(capacites_aligneur([]), ["aligner", "aligner.modele"])

    def _sante(self, facecam):
        serveur = creer_serveur(FileAlignement(lambda *a: {}), ("127.0.0.1", 0), cle="secrete", modele="essai", facecam=facecam)
        threading.Thread(target=serveur.serve_forever, daemon=True).start()
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{serveur.server_address[1]}/sante", timeout=5) as r:
                return r.status, json.loads(r.read())
        finally:
            serveur.shutdown()
            serveur.server_close()

    def test_sante_annonce_les_seules_routes_branchees(self):
        statut, corps = self._sante(travaux({"son": executant, "image": executant}))
        self.assertEqual(statut, 200)
        self.assertEqual((corps["ok"], corps["modele"], corps["version"]), (True, "essai", VERSION))
        self.assertIn("file", corps)
        self.assertEqual(corps["capacites"], ["aligner", "aligner.modele", "image", "image.bilan", "image.controle-image", "image.dents", "image.gardes-visage", "image.lumiere-stable", "image.peau-cible", "image.planche", "image.retouche", "image.synchro-livree", "son", "son.mesurer", "son.profil", "son.profils", "son.raccords"])

    def test_sante_sans_travaux_face_camera(self):
        self.assertEqual(self._sante(None)[1]["capacites"], ["aligner", "aligner.modele"])


class TestParametresRecus(unittest.TestCase):
    def test_garde_nombres_oui_non_et_textes_courts(self):
        demande = {**DEMANDE, "imagesParSec": 30, "normaliser": False, "parametres": {"lissagePeau": 0.5, "mode": "x" * 40}}
        self.assertEqual(parametres_recus(demande), {"imagesParSec": 30, "normaliser": False, "lissagePeau": 0.5, "mode": "x" * 40})

    def test_textes_longs_ou_avec_barre_ou_deux_points_ignores(self):
        self.assertEqual(parametres_recus({"parametres": {"long": "x" * 41, "chemin": "a/b", "adresse": "a:b"}}), {})

    def test_source_et_idtravail_exclus_par_leur_nom(self):
        self.assertEqual(parametres_recus({"source": "s", "idTravail": "t", "parametres": {"source": "s", "idTravail": "t"}}), {})

    def test_listes_objets_et_vides_ignores(self):
        demande = {"depots": {"son": "x"}, "parametres": {"gardes": [1], "cles": {"son": "x"}, "rien": None}}
        self.assertEqual(parametres_recus(demande), {})

    def test_parametres_qui_n_est_pas_un_dictionnaire(self):
        self.assertEqual(parametres_recus({"parametres": [1]}), {})

    def test_ajoutes_au_resultat_du_travail(self):
        r = resultat_de({**DEMANDE, "parametres": {"normaliser": True}})
        self.assertEqual(r, {"sonCle": "s", "parametresRecus": {"normaliser": True}})

    def test_aucun_reglage_apres_tri_aucune_cle(self):
        self.assertEqual(resultat_de({**DEMANDE, "parametres": {"gardes": [1]}}), {"sonCle": "s"})

    def test_resultat_qui_n_est_pas_un_dictionnaire_inchange(self):
        self.assertEqual(resultat_de({**DEMANDE, "normaliser": True}, resultat=["s"]), ["s"])


if __name__ == "__main__":
    unittest.main()
