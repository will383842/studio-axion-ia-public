"""Routes face caméra (lot A) : 501 propre sans exécutant, même clé, travaux sur disque repris — sans modèle ni torch."""
import errno
import json
import os
import signal
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from contextlib import redirect_stdout
from io import StringIO
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock

from aligneur import facecam as facecam_module
from aligneur.facecam import ROUTES_FACECAM, TravauxFacecam, taille_distante, verifier_demande_facecam
from aligneur.media import ErreurTravail
from aligneur.serveur import FileAlignement, creer_serveur

DEMANDE = {"idTravail": "t-1-transcrire", "source": "https://r2.exemple/prise.mov?sig=x"}


def appeler(base, chemin, corps=None, cle="secret"):
    entetes = {"content-type": "application/json"}
    if cle:
        entetes["x-studio-rendu-cle"] = cle
    req = urllib.request.Request(base + chemin, data=json.dumps(corps).encode() if corps is not None else None, headers=entetes, method="POST" if corps is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


class TestRoutesHttp(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="facecam-essai-")
        self.travaux = TravauxFacecam(self.dossier, {"transcrire": lambda d, dossier, p: {"transcriptionCle": f"studio/dev/facecam/{d['idTravail']}.json.gz"}})
        self.serveur = creer_serveur(FileAlignement(lambda *a: {}, lambda a, d: ""), ("127.0.0.1", 0), cle="secret", facecam=self.travaux)
        import threading

        threading.Thread(target=self.serveur.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.serveur.server_address[1]}"

    def tearDown(self):
        self.serveur.shutdown()

    def test_non_implementee_501_propre(self):
        for route in [r for r in ROUTES_FACECAM if r != "transcrire"]:
            statut, corps = appeler(self.base, f"/{route}", DEMANDE)
            self.assertEqual(statut, 501)
            self.assertEqual(corps["erreur"]["code"], "non-implemente")
            self.assertFalse(corps["erreur"]["reessayable"])
            self.assertEqual(appeler(self.base, f"/{route}/x")[0], 501)

    def test_meme_cle(self):
        self.assertEqual(appeler(self.base, "/visages", DEMANDE, cle="faux")[0], 401)

    def test_travail_sur_disque_idempotent(self):
        self.assertEqual(appeler(self.base, "/transcrire", DEMANDE), (202, {"idTravail": DEMANDE["idTravail"], "nouveau": True}))
        self.assertEqual(appeler(self.base, "/transcrire", DEMANDE)[1]["nouveau"], False)
        fin = time.time() + 5
        while time.time() < fin:
            statut, etat = appeler(self.base, f"/transcrire/{DEMANDE['idTravail']}")
            if etat.get("statut") == "termine":
                break
            time.sleep(0.02)
        self.assertEqual(etat["resultat"]["transcriptionCle"], "studio/dev/facecam/t-1-transcrire.json.gz")
        self.assertNotIn("demande", etat)
        self.assertTrue(os.path.exists(os.path.join(self.dossier, "transcrire", DEMANDE["idTravail"], "etat.json")))
        self.assertEqual(appeler(self.base, "/transcrire/inconnu")[0], 404)
        self.assertEqual(appeler(self.base, "/transcrire", {"idTravail": "../x", "source": "https://a"})[0], 400)


class TestReprise(unittest.TestCase):
    def test_travail_en_cours_repris_apres_redemarrage(self):
        dossier = tempfile.mkdtemp(prefix="facecam-reprise-")
        os.makedirs(os.path.join(dossier, "son", "t-2"))
        with open(os.path.join(dossier, "son", "t-2", "etat.json"), "w") as f:
            json.dump({"statut": "en_cours", "progression": 40, "demande": {"idTravail": "t-2", "source": "https://a"}, "depuis": time.time()}, f)
        t = TravauxFacecam(dossier, {"son": lambda d, dossier, p: {"sonCle": "s"}})
        fin = time.time() + 5
        while time.time() < fin and (t.etat("son", "t-2") or {}).get("statut") != "termine":
            time.sleep(0.02)
        self.assertEqual(t.etat("son", "t-2")["resultat"], {"sonCle": "s"})

    def test_verification(self):
        self.assertIsNone(verifier_demande_facecam(DEMANDE))
        self.assertIsNotNone(verifier_demande_facecam({"idTravail": "a b", "source": "https://a"}))
        self.assertIsNotNone(verifier_demande_facecam({"idTravail": "a", "source": "file:///etc/passwd"}))


class TestReprisePanne(unittest.TestCase):
    """GV2-11 : un identifiant en échec est resoumis ; un travail figé libère la file."""

    def test_echec_resoumis_nouveau_et_seconde_execution(self):
        appels = []

        def executant(d, dossier, p):
            appels.append(1)
            if len(appels) == 1:
                raise RuntimeError("panne")
            return {"sonCle": "s"}

        t = TravauxFacecam(tempfile.mkdtemp(prefix="facecam-resoumis-"), {"son": executant})
        demande = {"idTravail": "t-3", "source": "https://a"}
        self.assertEqual(t.soumettre("son", demande), (202, {"idTravail": "t-3", "nouveau": True}))
        fin = time.time() + 5
        while time.time() < fin and (t.etat("son", "t-3") or {}).get("statut") != "echec":
            time.sleep(0.02)
        self.assertEqual(t.soumettre("son", demande), (202, {"idTravail": "t-3", "nouveau": True}))
        fin = time.time() + 5
        while time.time() < fin and (t.etat("son", "t-3") or {}).get("statut") != "termine":
            time.sleep(0.02)
        self.assertEqual(t.etat("son", "t-3")["resultat"], {"sonCle": "s"})
        self.assertEqual(len(appels), 2)
        # Terminé : plus de nouvel essai.
        self.assertFalse(t.soumettre("son", demande)[1]["nouveau"])

    def test_travail_fige_echec_reessayable_file_liberee(self):
        lacher = threading.Event()

        def executant(d, dossier, p):
            if d["idTravail"] == "fige":
                lacher.wait(10)
            return {"sonCle": "s"}

        t = TravauxFacecam(tempfile.mkdtemp(prefix="facecam-fige-"), {"son": executant}, delai_travail=0.3)
        try:
            t.soumettre("son", {"idTravail": "fige", "source": "https://a"})
            t.soumettre("son", {"idTravail": "suivant", "source": "https://a"})
            fin = time.time() + 5
            while time.time() < fin and (t.etat("son", "suivant") or {}).get("statut") != "termine":
                time.sleep(0.02)
            e = t.etat("son", "fige")
            self.assertEqual(e["statut"], "echec")
            self.assertTrue(e["erreur"]["reessayable"])
            self.assertEqual(e["erreur"]["message"], "Le calcul n'a pas abouti dans le temps imparti.")
            self.assertEqual(t.etat("son", "suivant")["statut"], "termine")
        finally:
            lacher.set()


# --- X-07a : calculs en sous-processus que l'on peut arrêter ---------------------------------------------------------
# Les exécutants d'essai sont des fonctions du module : `spawn` ne sait pas transmettre une lambda.

def _noter(chemin, texte):
    with open(chemin, "a", encoding="utf-8") as f:
        f.write(f"{texte}\n")


def _lignes(chemin):
    try:
        with open(chemin, encoding="utf-8") as f:
            return f.read().split()
    except OSError:
        return []


def _mourir():
    os.kill(os.getpid(), signal.SIGKILL)


def executant_essai(demande, dossier, progression):
    """Joue, au n-ième départ, le n-ième pas de `parametres.plan` (le dernier ensuite)."""
    p = demande["parametres"]
    _noter(p["departs"], os.getpid())
    rang = len(_lignes(p["departs"])) - 1
    pas = p["plan"][min(rang, len(p["plan"]) - 1)]
    if pas == "dort":
        progression(40)
        enfant = subprocess.Popen(["sleep", "60"])
        _noter(p["departs"] + ".petits", enfant.pid)
        time.sleep(60)
    if pas == "panne":
        raise RuntimeError("panne")
    if pas == "sort":
        os._exit(3)
    if pas == "mort":
        _mourir()
    if pas in ("tranche-puis-mort", "tranches", "tranche-puis-dort"):
        for i in range(p.get("combien", 3)):
            chemin = os.path.join(dossier, f"tranche-{i:03d}.mp4")
            if os.path.exists(chemin):
                continue
            with open(chemin + ".tmp.mp4", "wb") as f:
                f.write(b"x")
            os.replace(chemin + ".tmp.mp4", chemin)
            _noter(p["departs"] + ".tranches", i)
            if pas == "tranche-puis-mort":
                _mourir()
            if pas == "tranche-puis-dort":
                time.sleep(60)
    return {"sonCle": "s"}


def fabrique_essai():
    return {"son": executant_essai, "image": executant_essai}


def _vivant(pid):
    try:
        with open(f"/proc/{pid}/stat", encoding="utf-8") as f:
            return f.read().rsplit(")", 1)[1].split()[0] != "Z"
    except OSError:
        return False


def _attendre(condition, delai=30):
    fin = time.time() + delai
    while time.time() < fin:
        if condition():
            return True
        time.sleep(0.02)
    return False


@unittest.skipUnless(hasattr(os, "setsid") and os.path.isdir("/proc"), "groupes de processus : Linux seulement")
class TestExecutionSeparee(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="facecam-separe-")
        self.notes = tempfile.mkdtemp(prefix="facecam-notes-")
        reglage = mock.patch.dict(os.environ, {"STUDIO_ALIGNEUR_EXECUTION_SEPAREE": "1"})
        reglage.start()
        self.addCleanup(reglage.stop)
        self.travaux = []
        self.addCleanup(self._tout_arreter)

    def _tout_arreter(self):
        for t, route, ident in self.travaux:
            t.annuler(route, ident)

    def _service(self, **options):
        return TravauxFacecam(self.dossier, fabrique_essai(), fabrique=fabrique_essai, **options)

    def _demande(self, ident, plan, **autres):
        return {"idTravail": ident, "source": "https://a", "parametres": {"plan": plan, "departs": os.path.join(self.notes, ident), **autres}}

    def _soumettre(self, t, ident, plan, route="son", **autres):
        self.travaux.append((t, route, ident))
        return t.soumettre(route, self._demande(ident, plan, **autres))

    def _fini(self, t, ident, route="son"):
        self.assertTrue(_attendre(lambda: (t.etat(route, ident) or {}).get("statut") in ("termine", "echec")), t.etat(route, ident))
        return t.etat(route, ident)

    def _sur_disque(self, ident, route="son"):
        with open(os.path.join(self.dossier, route, ident, "etat.json"), encoding="utf-8") as f:
            return json.load(f)

    def _departs(self, ident, suffixe=""):
        return _lignes(os.path.join(self.notes, ident) + suffixe)

    def test_calcul_normal_dans_un_autre_processus(self):
        t = self._service()
        self._soumettre(t, "a", ["ok"])
        self.assertEqual(self._fini(t, "a")["statut"], "termine")
        self.assertNotEqual(int(self._departs("a")[0]), os.getpid())

    def test_delai_depasse_tue_le_groupe_et_un_seul_processus_vit_apres_relance(self):
        t = self._service(delai_travail=3)
        self._soumettre(t, "d", ["dort"])
        self.assertEqual(self._fini(t, "d")["erreur"]["code"], "indisponible")
        premier, petit = int(self._departs("d")[0]), int(self._departs("d", ".petits")[0])
        self._soumettre(t, "d", ["dort"])
        self.assertTrue(_attendre(lambda: len(self._departs("d")) == 2))
        self.assertTrue(_attendre(lambda: not _vivant(premier) and not _vivant(petit), 5))
        self.assertEqual([p for p in self._departs("d") if _vivant(int(p))], self._departs("d")[1:])
        self.assertNotIn("reprises", self._sur_disque("d"))

    def test_annuler_libere_la_place(self):
        t = self._service()
        self._soumettre(t, "long", ["dort"])
        self._soumettre(t, "suivant", ["ok"])
        self.assertTrue(_attendre(lambda: self._departs("long", ".petits")))
        debut = time.time()
        self.assertTrue(t.annuler("son", "long"))
        self.assertIsNone(t.etat("son", "long"))
        self.assertFalse(os.path.exists(os.path.join(self.dossier, "son", "long")))
        self.assertEqual(self._fini(t, "suivant")["statut"], "termine")
        self.assertLess(time.time() - debut, 10)
        self.assertTrue(_attendre(lambda: not _vivant(int(self._departs("long", ".petits")[0])), 5))
        self.assertFalse(t.annuler("son", "long"))
        self.assertFalse(t.annuler("son", "suivant"))

    def test_annuler_un_travail_en_file(self):
        t = self._service()
        self._soumettre(t, "long", ["dort"])
        self._soumettre(t, "file", ["ok"])
        self.assertTrue(t.annuler("son", "file"))
        self.assertIsNone(t.etat("son", "file"))
        self.assertTrue(t.annuler("son", "long"))
        self._soumettre(t, "apres", ["ok"])
        self._fini(t, "apres")
        self.assertEqual(self._departs("file"), [])

    def test_resoumis_pendant_l_annulation(self):
        """Le même identifiant revient alors que l'ancien calcul n'est pas encore mort : il l'attend, puis repart."""
        t = self._service()
        self._soumettre(t, "x", ["dort", "ok"])
        self.assertTrue(_attendre(lambda: self._departs("x", ".petits")))
        tue, lacher = threading.Event(), threading.Event()
        vrai = facecam_module._tuer_groupe

        def tuer_lentement(processus):
            tue.set()
            lacher.wait(10)
            vrai(processus)

        reponses: dict = {}
        with mock.patch.object(facecam_module, "_tuer_groupe", tuer_lentement):
            arret = threading.Thread(target=lambda: reponses.update(annule=t.annuler("son", "x")))
            arret.start()
            self.assertTrue(tue.wait(10))
            self.assertIn(("son", "x"), t._travaux)
            retour = threading.Thread(target=lambda: reponses.update(soumis=t.soumettre("son", self._demande("x", ["dort", "ok"]))))
            retour.start()
            retour.join(0.3)
            self.assertTrue(retour.is_alive(), reponses)
            # Le verrou du service n'est pas tenu pendant l'attente.
            self.assertTrue(t._verrou.acquire(timeout=1))
            t._verrou.release()
            lacher.set()
            arret.join(10)
            retour.join(10)
        self.assertEqual(reponses, {"annule": True, "soumis": (202, {"idTravail": "x", "nouveau": True})})
        self.assertEqual(self._fini(t, "x")["statut"], "termine")
        self.assertEqual(len(self._departs("x")), 2)

    def test_mort_une_fois_puis_normal(self):
        t = self._service()
        self._soumettre(t, "m", ["mort", "ok"])
        self.assertEqual(self._fini(t, "m")["statut"], "termine")
        self.assertEqual(len(self._departs("m")), 2)
        self.assertNotIn("reprises", t.etat("son", "m"))
        self.assertEqual(self._sur_disque("m")["reprises"], 1)

    def test_mort_deux_fois_de_suite_echec_memoire(self):
        t = self._service()
        self._soumettre(t, "mm", ["mort"])
        self.assertEqual(self._fini(t, "mm"), {"statut": "echec", "erreur": {"code": "memoire", "reessayable": False, "message": "Prise trop lourde."}})
        self.assertEqual(len(self._departs("mm")), 2)

    def test_une_tranche_neuve_remet_le_compte_a_zero(self):
        t = self._service()
        self._soumettre(t, "tr", ["tranche-puis-mort", "tranche-puis-mort", "tranche-puis-mort", "tranches"], route="image", combien=4)
        self.assertEqual(self._fini(t, "tr", "image")["statut"], "termine")
        # Aucune tranche finie n'est recalculée.
        self.assertEqual(self._departs("tr", ".tranches"), ["0", "1", "2", "3"])

    def test_autre_mort_echec_inconnu_reessayable(self):
        t = self._service()
        for ident, pas in (("s", "sort"), ("p", "panne")):
            self._soumettre(t, ident, [pas])
            erreur = self._fini(t, ident)["erreur"]
            self.assertEqual((erreur["code"], erreur["reessayable"]), ("inconnu", True))
            self.assertEqual(len(self._departs(ident)), 1)

    def test_tranche_suivante_trop_lente(self):
        t = self._service(delai_tranche=4)
        self._soumettre(t, "lent", ["tranche-puis-dort"], route="image")
        self.assertEqual(self._fini(t, "lent", "image")["erreur"]["code"], "indisponible")

    def test_redemarrages_jamais_comptes(self):
        """Essai de garde : trois redémarrages en plein calcul, puis un calcul normal."""
        demande = self._demande("r", ["ok"])
        etat = os.path.join(self.dossier, "son", "r")
        os.makedirs(etat)
        bloque = threading.Lock()
        bloque.acquire()
        for _ in range(3):
            with open(os.path.join(etat, "etat.json"), "w") as f:
                json.dump({"statut": "en_cours", "progression": 40, "demande": demande, "depuis": time.time()}, f)
            self._service(verrou_lourd=bloque)
            self.assertNotEqual(self._sur_disque("r")["statut"], "echec")
            self.assertNotIn("reprises", self._sur_disque("r"))
        t = self._service()
        self.assertEqual(self._fini(t, "r")["statut"], "termine")
        self.assertNotIn("reprises", self._sur_disque("r"))

    def test_deux_ecritures_du_meme_etat_se_croisent(self):
        """L'ancien service écrit encore pendant que le nouveau démarre : aucune des deux écritures n'échoue."""
        ancien, nouveau = self._service(), self._service()
        vrai = os.replace
        croise = []

        def remplacer(source, cible):
            if not croise:
                croise.append(True)
                fil = threading.Thread(target=ancien._ecrire, args=("son", "croise", {"statut": "en_cours"}))
                fil.start()
                fil.join(10)
            vrai(source, cible)

        with mock.patch.object(facecam_module.os, "replace", remplacer):
            nouveau._ecrire("son", "croise", {"statut": "en_file"})
        self.assertTrue(croise)
        self.assertEqual(self._sur_disque("croise")["statut"], "en_file")
        self.assertEqual(os.listdir(os.path.join(self.dossier, "son", "croise")), ["etat.json"])

    def test_mort_puis_redemarrage_garde_le_compte(self):
        etat = os.path.join(self.dossier, "son", "mr")
        os.makedirs(etat)
        with open(os.path.join(etat, "etat.json"), "w") as f:
            json.dump({"statut": "en_cours", "reprises": 1, "demande": self._demande("mr", ["ok"]), "depuis": time.time()}, f)
        t = self._service()
        self.assertEqual(self._fini(t, "mr")["statut"], "termine")
        self.assertEqual(self._sur_disque("mr")["reprises"], 1)


class TestReglageEteint(unittest.TestCase):
    def test_annuler_en_file_retire_en_cours_continue(self):
        lacher = threading.Event()
        t = TravauxFacecam(tempfile.mkdtemp(prefix="facecam-eteint-"), {"son": lambda d, dossier, p: lacher.wait(10) and {"sonCle": "s"}})
        try:
            t.soumettre("son", {"idTravail": "cours", "source": "https://a"})
            t.soumettre("son", {"idTravail": "file", "source": "https://a"})
            self.assertTrue(_attendre(lambda: t.calculs()[0] == 1))
            self.assertFalse(t.annuler("son", "cours"))
            self.assertTrue(t.annuler("son", "file"))
            self.assertIsNone(t.etat("son", "file"))
        finally:
            lacher.set()
        self.assertTrue(_attendre(lambda: t.etat("son", "cours")["statut"] == "termine"))


# --- X-27b : assez de place avant de commencer ----------------------------------------------------------------------

PLEIN = {"statut": "echec", "erreur": {"code": "disque_plein", "reessayable": False, "message": "Le serveur n'a plus assez de place pour ce montage."}}
GO = 1_000_000_000


def executant_disque_plein(demande, dossier, progression):
    raise OSError(errno.ENOSPC, "No space left on device")


def executant_ffmpeg_plein(demande, dossier, progression):
    raise ErreurTravail("inconnu", "FFmpeg a échoué (ffmpeg) : out.mp4: No space left on device")


def fabrique_pleine():
    return {"son": executant_disque_plein, "image": executant_ffmpeg_plein}


def _fin(t, route, ident):
    _attendre(lambda: (t.etat(route, ident) or {}).get("statut") in ("termine", "echec"), 30)
    return t.etat(route, ident)


class TestPlace(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="facecam-place-")
        self._regler("2")
        self.calculs = []
        self.tailles = []

    def _regler(self, valeur, **autres):
        reglage = mock.patch.dict(os.environ, {"STUDIO_ALIGNEUR_COEFFICIENT_PLACE": valeur, **autres})
        reglage.start()
        self.addCleanup(reglage.stop)

    def _service(self, libre=100 * GO, taille=5 * GO, executant=None, **options):
        def calculer(demande, dossier, progression):
            self.calculs.append(demande["idTravail"])
            return {"sonCle": "s"}

        def taille_source(adresse):
            self.tailles.append(adresse)
            return taille

        executants = {r: executant or calculer for r in ("transcrire", "visages", "son", "image")}
        return TravauxFacecam(self.dossier, executants, place_libre=lambda d: libre, taille_source=taille_source, **options)

    def _jouer(self, t, ident, route="son", etape=None):
        demande = {"idTravail": ident, "source": "https://a", **({"parametres": {"etape": etape}} if etape else {})}
        t.soumettre(route, demande)
        return _fin(t, route, ident)

    def test_trop_peu_de_place_rien_d_ecrit_que_l_etat_et_le_suivant_est_examine(self):
        t = self._service(libre=GO)
        self.assertEqual(self._jouer(t, "a"), PLEIN)
        self.assertEqual(self._jouer(t, "b"), PLEIN)
        self.assertEqual(os.listdir(os.path.join(self.dossier, "son", "a")), ["etat.json"])
        self.assertEqual(self.calculs, [])

    def test_ne_prend_pas_le_verrou_lourd(self):
        verrou = threading.Lock()
        verrou.acquire()
        self.assertEqual(self._jouer(self._service(libre=GO, verrou_lourd=verrou), "v"), PLEIN)

    def test_besoin_selon_le_travail(self):
        # Prise entière : taille × coefficient + 2 Go = 12 Go ; cadrage : taille + 2 Go = 7 Go ; autres images : 2 Go.
        cas = [("transcrire", None, 12), ("visages", None, 12), ("son", None, 12), ("image", "passe", 12), ("image", None, 12), ("image", "cadrage", 7), ("image", "images", 2)]
        for rang, (route, etape, besoin) in enumerate(cas):
            with self.subTest(route=route, etape=etape):
                self.assertEqual(self._jouer(self._service(libre=besoin * GO - 1), f"peu{rang}", route, etape), PLEIN)
                self.assertEqual(self._jouer(self._service(libre=besoin * GO), f"assez{rang}", route, etape)["statut"], "termine")

    def test_taille_inconnue_le_calcul_part(self):
        self.assertEqual(self._jouer(self._service(libre=GO, taille=None), "i")["statut"], "termine")

    def test_eteint_aucune_requete_de_taille(self):
        for valeur in ("", "abc", "0", "-1", "nan", "inf"):
            with self.subTest(valeur=valeur):
                self._regler(valeur)
                t = self._service(libre=0)
                self.assertEqual(self._jouer(t, f"e-{len(valeur)}-{valeur.strip('-')}")["statut"], "termine")
                self.assertIsNone(t.place()["coefficientPlace"])
        self.assertEqual(self.tailles, [])

    def test_place(self):
        self.assertEqual(self._service(libre=12_340_000_000).place(), {"placeLibreGo": 12.3, "coefficientPlace": 2.0})

        def illisible(d):
            raise OSError("illisible")

        self.assertIsNone(TravauxFacecam(self.dossier, place_libre=illisible).place()["placeLibreGo"])

    def test_panne_pendant_le_calcul(self):
        for ident, executant in (("os", executant_disque_plein), ("ff", executant_ffmpeg_plein)):
            with self.subTest(ident):
                self.assertEqual(self._jouer(self._service(executant=executant), ident), PLEIN)

    def test_panne_enveloppee(self):
        def executant(demande, dossier, progression):
            try:
                raise OSError(errno.ENOSPC, "plein")
            except OSError as e:
                raise ErreurTravail("fichier-inaccessible", "Lecture impossible (source).") from e

        self.assertEqual(self._jouer(self._service(executant=executant), "env"), PLEIN)

    def test_encodage_coupe_par_un_disque_plein(self):
        # L'encodeur meurt, l'écriture vers lui lève BrokenPipeError : rien ne dit « plus de place », la mesure le dit.
        cas = ((0, "disque_plein"), (199_999_999, "disque_plein"), (200_000_000, "inconnu"), (None, "inconnu"))
        for rang, (reste, code) in enumerate(cas):
            with self.subTest(reste=reste):
                libre = [100 * GO]

                def executant(demande, dossier, progression):
                    libre[0] = reste
                    raise BrokenPipeError(errno.EPIPE, "Broken pipe")

                def place(chemin):
                    if libre[0] is None:
                        raise OSError("illisible")
                    return libre[0]

                t = TravauxFacecam(self.dossier, {"image": executant}, place_libre=place, taille_source=lambda a: GO)
                self.assertEqual(self._jouer(t, f"tube{rang}", "image")["erreur"]["code"], code)

    def test_eteint_disque_presque_plein_la_panne_garde_son_code(self):
        self._regler("")

        def executant(demande, dossier, progression):
            raise BrokenPipeError(errno.EPIPE, "Broken pipe")

        self.assertEqual(self._jouer(self._service(libre=0, executant=executant), "y")["erreur"]["code"], "inconnu")

    def test_eteint_la_panne_garde_son_code(self):
        self._regler("")
        self.assertEqual(self._jouer(self._service(executant=executant_disque_plein), "x")["erreur"]["code"], "inconnu")

    def test_ecriture_de_l_etat_impossible_le_fil_continue(self):
        for echecs in (1, 2):
            with self.subTest(echecs=echecs):
                t = self._service(libre=GO)
                vrai = t._ecrire
                reste = [echecs]

                def ecrire(route, ident, etat):
                    if etat["statut"] == "echec" and ident == f"w{echecs}" and reste[0]:
                        reste[0] -= 1
                        raise OSError(errno.ENOSPC, "plein")
                    vrai(route, ident, etat)

                t._ecrire = ecrire
                t.soumettre("son", {"idTravail": f"w{echecs}", "source": "https://a"})
                self.assertEqual(self._jouer(t, f"apres{echecs}"), PLEIN)
                self.assertEqual(reste, [0])
                attendu = PLEIN["statut"] if echecs == 1 else "en_file"
                self.assertEqual(t.etat("son", f"w{echecs}")["statut"], attendu)

    def test_ecriture_impossible_au_depart(self):
        t = self._service()
        vrai = t._ecrire

        def ecrire(route, ident, etat):
            if etat["statut"] == "en_cours" and ident == "d":
                raise OSError(errno.ENOSPC, "plein")
            vrai(route, ident, etat)

        t._ecrire = ecrire
        self.assertEqual(self._jouer(t, "d"), PLEIN)
        self.assertEqual(self._jouer(t, "d2")["statut"], "termine")

    def test_demarrage_efface_les_dossiers_sans_etat(self):
        def creer(*chemin, etat=None):
            d = os.path.join(self.dossier, *chemin)
            os.makedirs(d)
            with open(os.path.join(d, "reste.mp4"), "w") as f:
                f.write("x")
            if etat is not None:
                with open(os.path.join(d, "etat.json"), "w") as f:
                    f.write(etat)
            return d

        orphelin = creer("son", "orphelin")
        casse = creer("image", "casse", etat="{")
        lisible = creer("son", "lisible", etat=json.dumps({"statut": "termine", "depuis": time.time()}))
        ailleurs = creer("autre", "x")
        mal_nomme = creer("son", "mal.nomme")
        dehors = creer("dehors")
        lien = os.path.join(self.dossier, "son", "lien")
        os.symlink(dehors, lien)
        self._regler("")
        self._service()
        self.assertTrue(os.path.isdir(orphelin) and os.path.isdir(casse))
        self._regler("2")
        self._service()
        self.assertFalse(os.path.exists(orphelin))
        self.assertFalse(os.path.exists(casse))
        for garde in (lisible, ailleurs, mal_nomme, dehors):
            self.assertTrue(os.path.exists(os.path.join(garde, "reste.mp4")), garde)
        self.assertTrue(os.path.islink(lien))

    @unittest.skipUnless(hasattr(os, "setsid") and os.path.isdir("/proc"), "groupes de processus : Linux seulement")
    def test_calcul_separe(self):
        self._regler("2", STUDIO_ALIGNEUR_EXECUTION_SEPAREE="1")
        t = TravauxFacecam(self.dossier, fabrique_pleine(), fabrique=fabrique_pleine, place_libre=lambda d: 100 * GO, taille_source=lambda a: GO)
        for ident, route in (("sos", "son"), ("sff", "image")):
            self.assertEqual(self._jouer(t, ident, route), PLEIN)

# --- X-07b : adresse périmée (dossier gardé) et mesure du calcul ------------------------------------------------------

def executant_adresse_perimee(demande, dossier, progression):
    with open(os.path.join(dossier, "tranche-000.mp4"), "wb") as f:
        f.write(b"x")
    raise ErreurTravail("adresse_perimee", "Adresse de dépôt périmée.", True)


def fabrique_perimee():
    return {"son": executant_adresse_perimee}


def executant_mesure(demande, dossier, progression):
    return {"sonCle": "s"}


def fabrique_mesure():
    return {"son": executant_mesure}


class TestAdressePerimeeDossier(unittest.TestCase):
    def _jouer(self):
        dossier = tempfile.mkdtemp(prefix="facecam-perimee-")
        t = TravauxFacecam(dossier, fabrique_perimee(), fabrique=fabrique_perimee)
        t.soumettre("son", {"idTravail": "p", "source": "https://a"})
        self.assertEqual(_fin(t, "son", "p")["erreur"]["code"], "adresse_perimee")
        # L'effacement suit l'écriture de l'état : attendre le travail suivant, la file n'a qu'un fil.
        t.soumettre("son", {"idTravail": "q", "source": "https://a"})
        _fin(t, "son", "q")
        return sorted(os.listdir(os.path.join(dossier, "son", "p")))

    def test_les_tranches_finies_restent(self):
        self.assertEqual(self._jouer(), ["etat.json", "tranche-000.mp4"])

    @unittest.skipUnless(hasattr(os, "setsid") and os.path.isdir("/proc"), "groupes de processus : Linux seulement")
    def test_les_tranches_finies_restent_calcul_separe(self):
        with mock.patch.dict(os.environ, {"STUDIO_ALIGNEUR_EXECUTION_SEPAREE": "1"}):
            self.assertEqual(self._jouer(), ["etat.json", "tranche-000.mp4"])


class TestMesureDuCalcul(unittest.TestCase):
    def _jouer(self, parametres):
        t = TravauxFacecam(tempfile.mkdtemp(prefix="facecam-mesure-"), fabrique_mesure(), fabrique=fabrique_mesure)
        demande = {"idTravail": "m-1", "source": "https://exemple.invalid/secret"}
        t.soumettre("son", {**demande, "parametres": parametres} if parametres else demande)
        return _fin(t, "son", "m-1")["resultat"]

    def test_sans_la_demande_resultat_d_aujourd_hui(self):
        self.assertEqual(self._jouer(None), {"sonCle": "s"})
        self.assertEqual(self._jouer({"mesurerCalcul": False}), {"sonCle": "s", "parametresRecus": {"mesurerCalcul": False}})

    def test_en_fil_durees_sans_pic(self):
        journal = StringIO()
        with redirect_stdout(journal):
            r = self._jouer({"mesurerCalcul": True})
        self.assertEqual(sorted(r["calcul"]), ["attenteSec", "dureeSec", "picMo"])
        self.assertGreaterEqual(r["calcul"]["dureeSec"], 0)
        self.assertGreaterEqual(r["calcul"]["attenteSec"], 0)
        self.assertIsNone(r["calcul"]["picMo"])
        ligne = [l for l in journal.getvalue().splitlines() if l.startswith("calcul mesuré")]
        self.assertEqual(len(ligne), 1)
        self.assertIn("son/m-1", ligne[0])
        self.assertNotIn("invalid", journal.getvalue())

    @unittest.skipUnless(hasattr(os, "setsid") and os.path.isdir("/proc"), "groupes de processus : Linux seulement")
    def test_a_part_pic_memoire(self):
        with mock.patch.dict(os.environ, {"STUDIO_ALIGNEUR_EXECUTION_SEPAREE": "1"}):
            r = self._jouer({"mesurerCalcul": True})
        self.assertGreater(r["calcul"]["picMo"], 0)


class TestTailleDistante(unittest.TestCase):
    def _servir(self, entetes, statut=206):
        recus = []

        class Gestionnaire(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                recus.append(self.headers.get("range"))
                self.send_response(statut)
                for nom, valeur in entetes.items():
                    self.send_header(nom, valeur)
                self.end_headers()

        serveur = ThreadingHTTPServer(("127.0.0.1", 0), Gestionnaire)
        threading.Thread(target=serveur.serve_forever, daemon=True).start()
        self.addCleanup(serveur.shutdown)
        return taille_distante(f"http://127.0.0.1:{serveur.server_address[1]}/p?sig=x"), recus

    def test_content_range(self):
        self.assertEqual(self._servir({"Content-Range": "bytes 0-0/12345"}), (12345, ["bytes=0-0"]))

    def test_inconnue(self):
        self.assertIsNone(self._servir({}, 200)[0])
        self.assertIsNone(self._servir({"Content-Range": "bytes 0-0/*"})[0])
        self.assertIsNone(self._servir({}, 403)[0])
        self.assertIsNone(taille_distante("http://127.0.0.1:1/x"))


if __name__ == "__main__":
    unittest.main()
