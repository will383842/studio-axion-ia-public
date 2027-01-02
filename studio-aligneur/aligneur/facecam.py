"""
Travaux du format face caméra (plan facecam v4, lot A « Fondations ») — SQUELETTE.

Routes ajoutées au MÊME serveur que le calage (même clé `STUDIO_RENDU_CLE`, en-tête `x-studio-rendu-cle`) :
  POST /transcrire  /visages  /image  /son  /segmenter   → 202 { idTravail, nouveau }  (idempotent)
  GET  /<route>/{idTravail}                               → état du travail (404 { statut: "inconnu" })
Tant qu'une route n'a pas d'exécutant (lots B à D), elle répond proprement 501 :
  { statut: "echec", erreur: { code: "non-implemente", reessayable: false, message } }

Règles (v4 n° 6) : chaque travail vit SUR DISQUE (un dossier par travail, état en JSON, repris après un redémarrage),
UN SEUL travail lourd à la fois (un seul fil de calcul), par tranches de 30 s côté exécutant. Les résultats lourds
partent sur R2 (adresses signées reçues dans la demande) : l'état ne garde que des clés et des mesures.

X-07a : avec `STUDIO_ALIGNEUR_EXECUTION_SEPAREE=1` (absente = éteint), chaque calcul tourne dans un sous-processus que
l'on peut vraiment arrêter (délai, annulation), et la mort du calcul par manque de mémoire est comptée (`reprises`).

X-27b : avec `STUDIO_ALIGNEUR_COEFFICIENT_PLACE` > 0 (absente = éteint), un travail n'est pas commencé si le disque ne
peut pas le finir : échec `disque_plein`, la prise et le travail déjà fait sont gardés.
"""
from __future__ import annotations

import errno
import itertools
import json
import math
import multiprocessing
import os
import queue
import re
import shutil
import signal
import threading
import time
import traceback
import urllib.request
from multiprocessing.connection import wait
from typing import Any, Callable

from .capacites import avec_parametres_recus
from .media import ErreurTravail, nettoyer_dossier, parametre

ROUTES_FACECAM = ("transcrire", "visages", "image", "son", "segmenter")
IDENT_VALIDE = re.compile(r"^[A-Za-z0-9_-]{1,200}$")
DOSSIER_PAR_DEFAUT = "/tmp/studio-aligneur-travaux"
DUREE_GARDE_SEC = 24 * 3600
# X-19a : un travail éphémère (dictée) jamais lu s'efface au bout de 10 minutes.
DUREE_GARDE_EPHEMERE_SEC = 10 * 60
RANG_ORDINAIRE = 1
# Durée maximale d'un travail lourd (60 min) : au-delà, échec réessayable et verrou rendu aux travaux suivants.
DELAI_TRAVAIL_SEC = 60 * 60
# X-07a, calcul séparé, passe image : la première tranche a 20 min ; la suivante 4 fois le temps de la dernière, 20 min au plus.
DELAI_TRANCHE_SEC = 20 * 60
VARIABLE_SEPAREE = "STUDIO_ALIGNEUR_EXECUTION_SEPAREE"
TRANCHE_FINIE = re.compile(r"^tranche-\d{3,}\.mp4\Z")
VARIABLE_COEFFICIENT = "STUDIO_ALIGNEUR_COEFFICIENT_PLACE"
GO = 1_000_000_000
MARGE_PLACE_OCTETS = 2 * GO
# Sous ce reste au moment d'un échec, la panne est mise au compte du disque (l'encodeur mort ne dit qu'un tube rompu).
PLACE_EPUISEE_OCTETS = GO // 5
DELAI_TAILLE_SEC = 10
MESSAGE_DISQUE_PLEIN = "Le serveur n'a plus assez de place pour ce montage."

# executer(demande, dossier_du_travail, progression) → résultat (dict : clés R2 et mesures, jamais de données lourdes).
Executant = Callable[[dict, str, Callable[[int], None]], dict]


def non_implemente(route: str) -> dict:
    return {"statut": "echec", "erreur": {"code": "non-implemente", "reessayable": False, "message": f"La route /{route} n'est pas encore disponible."}}


def _lire_coefficient() -> float | None:
    """Nombre supérieur à 0 = contrôle de la place allumé ; absent, vide ou illisible = éteint."""
    try:
        valeur = float(os.environ.get(VARIABLE_COEFFICIENT, ""))
    except ValueError:
        return None
    return valeur if math.isfinite(valeur) and valeur > 0 else None


def taille_distante(adresse: str) -> int | None:
    """Taille d'une source par adresse signée : un `GET` d'un octet (une adresse signée pour `GET` refuse `HEAD`)."""
    requete = urllib.request.Request(adresse, headers={"range": "bytes=0-0", "user-agent": "studio-aligneur"})
    try:
        with urllib.request.urlopen(requete, timeout=DELAI_TAILLE_SEC) as r:
            total = re.fullmatch(r"bytes \d+-\d+/(\d+)", (r.headers.get("content-range") or "").strip())
    except (OSError, ValueError):
        return None
    return int(total.group(1)) if total else None


def _plus_de_place(e: BaseException | None) -> bool:
    """La panne, ou une de ses causes, vient-elle d'un disque plein ?"""
    vues: set[int] = set()
    while e is not None and id(e) not in vues:
        vues.add(id(e))
        if (isinstance(e, OSError) and e.errno == errno.ENOSPC) or "No space left on device" in f"{e} {getattr(e, 'message', '')}":
            return True
        e = e.__cause__ or e.__context__
    return False


def _pic_mo() -> int | None:
    """Pic de mémoire (Mo) : le plus grand de ce processus et de ses enfants finis (ffmpeg). Juste seulement à part."""
    try:
        import resource
    except ImportError:
        return None
    pic = max(resource.getrusage(qui).ru_maxrss for qui in (resource.RUSAGE_SELF, resource.RUSAGE_CHILDREN))
    return round(pic / 1024)  # Linux : ru_maxrss en Kio


def _mesurer(travail: "_Travail", resultat: Any, pic_mo: int | None) -> Any:
    """X-07b : `parametres.mesurerCalcul` ajoute `calcul` au résultat et une ligne de journal ; sinon rien ne change."""
    if parametre(travail.demande, "mesurerCalcul") is not True or not isinstance(resultat, dict):
        return resultat
    duree = round(time.monotonic() - travail.debut, 3)
    attente = round(max(0.0, travail.debut - travail.depuis), 3)
    print(f"calcul mesuré : {travail.route}/{travail.ident} durée {duree} s, attente {attente} s, pic {'non mesuré' if pic_mo is None else f'{pic_mo} Mo'}", flush=True)
    return {**resultat, "calcul": {"dureeSec": duree, "attenteSec": attente, "picMo": pic_mo}}


def _calcul_separe(tuyau: Any, fabrique: "Fabrique | None", route: str, demande: dict, dossier: str) -> None:
    """Corps du sous-processus (au niveau du module : `spawn` le retrouve par son nom)."""
    # Son propre groupe : l'arrêt tue aussi ses ffmpeg.
    if hasattr(os, "setsid"):
        os.setsid()
    # Si la mémoire manque, le système tue ce calcul et non le service.
    try:
        with open("/proc/self/oom_score_adj", "w", encoding="ascii") as f:
            f.write("1000")
    except OSError:
        pass
    try:
        if fabrique is None:
            from .__main__ import executants_facecam as fabrique
        resultat = fabrique()[route](demande, dossier, lambda p: tuyau.send(("progression", p)))
        tuyau.send(("resultat", resultat, _pic_mo() if parametre(demande, "mesurerCalcul") is True else None))
    except MemoryError:
        tuyau.send(("memoire_python",))
    except ErreurTravail as e:
        tuyau.send(("erreur_travail", e.code, e.message, e.reessayable, _plus_de_place(e)))
    except BaseException as e:  # noqa: BLE001 — rendue au service, qui la type
        traceback.print_exc()
        tuyau.send(("panne", type(e).__name__, _plus_de_place(e)))


def _tuer_groupe(processus: Any) -> None:
    """Tue le calcul et tout son groupe (ses ffmpeg), puis attend leur fin."""
    groupe = processus.pid
    if hasattr(os, "killpg"):
        try:
            os.killpg(groupe, signal.SIGKILL)
        except OSError:
            pass  # plus personne, ou groupe pas encore ouvert
    if processus.is_alive():
        processus.kill()
    processus.join()
    if not hasattr(os, "killpg"):
        return
    fin = time.monotonic() + 2
    while time.monotonic() < fin:
        # Les orphelins nous reviennent quand le service est le premier processus du conteneur : on les recueille.
        try:
            while os.waitpid(-groupe, os.WNOHANG)[0]:
                pass
        except OSError:
            pass
        try:
            os.killpg(groupe, 0)
        except OSError:
            return
        time.sleep(0.02)


def _tranches_finies(dossier: str) -> set[str]:
    try:
        return {n for n in os.listdir(dossier) if TRANCHE_FINIE.match(n)}
    except OSError:
        return set()


Fabrique = Callable[[], "dict[str, Executant]"]


def _ephemere(demande: dict) -> bool:
    return parametre(demande, "ephemere") is True


def _rang(demande: dict) -> int:
    rang = parametre(demande, "rang")
    return rang if isinstance(rang, int) and not isinstance(rang, bool) else RANG_ORDINAIRE


class _Travail:
    """Un travail en file ou en cours, que `DELETE` peut retrouver."""

    def __init__(self, route: str, demande: dict):
        self.route = route
        self.demande = demande
        self.priorite: tuple[int, int] = (RANG_ORDINAIRE, 0)  # (rang, ordre d'arrivée)
        self.ident: str = demande["idTravail"]
        self.demarre = False  # le verrou lourd est pris, le calcul part
        self.depuis = time.monotonic()  # mise en file (X-07b : attente mesurée)
        self.debut = self.depuis  # départ du calcul
        self.annule = threading.Event()
        self.fini = threading.Event()


def verifier_demande_facecam(d: Any) -> str | None:
    if not isinstance(d, dict):
        return "demande illisible"
    if not isinstance(d.get("idTravail"), str) or not IDENT_VALIDE.match(d["idTravail"]):
        return "idTravail manquant ou mal formé"
    source = d.get("source")
    if not isinstance(source, str) or not source.startswith(("http://", "https://")):
        return "adresse de la source manquante"
    return None


class TravauxFacecam:
    """Travaux sur disque, un fil de calcul : en_file → en_cours → termine | echec. Idempotent par (route, id)."""

    def __init__(self, dossier: str = DOSSIER_PAR_DEFAUT, executants: dict[str, Executant] | None = None, horloge: Callable[[], float] = time.time, verrou_lourd: threading.Lock | None = None, delai_travail: float = DELAI_TRAVAIL_SEC, delai_tranche: float = DELAI_TRANCHE_SEC, fabrique: Fabrique | None = None, place_libre: Callable[[str], int] | None = None, taille_source: Callable[[str], int | None] | None = None):
        self._coefficient = _lire_coefficient()
        self._place_libre = place_libre or (lambda chemin: shutil.disk_usage(chemin).free)
        self._taille_source = taille_source or taille_distante
        self._separee = os.environ.get(VARIABLE_SEPAREE) == "1"
        self._delai_tranche = delai_tranche
        self._fabrique = fabrique
        self._travaux: "dict[tuple[str, str], _Travail]" = {}
        self._fils: "dict[threading.Thread, threading.Event]" = {}  # fil de calcul → abandonné
        self._processus: set = set()
        self._dossier = dossier
        self._delai_travail = delai_travail
        self._executants = dict(executants or {})
        self._horloge = horloge
        self._verrou = threading.Lock()
        # Vérif V5 : verrou PARTAGÉ avec le calage (`FileAlignement`) : un seul calcul lourd à la fois dans le conteneur.
        self._lourd = verrou_lourd or threading.Lock()
        # X-19a : file à priorité, rang 0 d'abord, puis l'ordre d'arrivée.
        self._attente: "queue.PriorityQueue[tuple[tuple[int, int], _Travail]]" = queue.PriorityQueue()
        self._arrivees = itertools.count()
        os.makedirs(dossier, exist_ok=True)
        if self._coefficient:
            self._effacer_sans_etat()
        self._reprendre_apres_redemarrage()
        self._fil = threading.Thread(target=self._boucle, daemon=True, name="facecam")
        self._fil.start()

    def implementee(self, route: str) -> bool:
        return route in self._executants

    def _chemin(self, route: str, ident: str) -> str:
        return os.path.join(self._dossier, route, ident)

    def _lire(self, route: str, ident: str) -> dict | None:
        try:
            with open(os.path.join(self._chemin(route, ident), "etat.json"), encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return None

    def _ecrire(self, route: str, ident: str, etat: dict) -> None:
        dossier = self._chemin(route, ident)
        os.makedirs(dossier, exist_ok=True)
        # X-07a : `reprises` survit à TOUTE réécriture ; absent = 0.
        reprises = etat["reprises"] if "reprises" in etat else (self._lire(route, ident) or {}).get("reprises", 0)
        etat = {k: v for k, v in etat.items() if k != "reprises"}
        if reprises:
            etat["reprises"] = reprises
        # Un nom par fil : au redémarrage, l'ancien service peut encore écrire l'état du même travail.
        provisoire = os.path.join(dossier, f"etat.json.{os.getpid()}-{threading.get_ident()}.tmp")
        with open(provisoire, "w", encoding="utf-8") as f:
            json.dump({**etat, "depuis": self._horloge()}, f, ensure_ascii=False)
        os.replace(provisoire, os.path.join(dossier, "etat.json"))

    def _travaux_sur_disque(self):
        for route in ROUTES_FACECAM:
            racine = os.path.join(self._dossier, route)
            if not os.path.isdir(racine):
                continue
            for ident in sorted(os.listdir(racine)):
                yield route, ident, self._lire(route, ident)

    def _effacer_sans_etat(self) -> None:
        """X-27b, au démarrage (aucun travail ne tourne) : les dossiers de travail sans état lisible sont effacés."""
        for route in ROUTES_FACECAM:
            racine = os.path.join(self._dossier, route)
            if os.path.islink(racine) or not os.path.isdir(racine):
                continue
            for ident in os.listdir(racine):
                chemin = os.path.join(racine, ident)
                if IDENT_VALIDE.fullmatch(ident) and os.path.isdir(chemin) and not os.path.islink(chemin) and self._lire(route, ident) is None:
                    shutil.rmtree(chemin, ignore_errors=True)

    def place(self) -> dict:
        """Pour `/sante` (sans clé) : la place libre et le coefficient, jamais un chemin ni un nom de fichier."""
        try:
            libre = round(self._place_libre(self._dossier) / GO, 1)
        except OSError:
            libre = None
        return {"placeLibreGo": libre, "coefficientPlace": self._coefficient}

    def _besoin(self, route: str, demande: dict) -> int | None:
        """Octets à avoir de libre avant de commencer ; `None` : pas de contrôle (route non concernée, taille inconnue)."""
        etape = parametre(demande, "etape", "passe") if route == "image" else None
        if route in ("transcrire", "visages", "son") or etape == "passe":
            facteur = self._coefficient  # la prise entière est lue
        elif etape == "cadrage":
            facteur = 1  # le fichier source est recopié en entier sur le disque
        else:
            return MARGE_PLACE_OCTETS if route == "image" else None
        taille = self._taille_source(demande["source"])
        return None if taille is None else int(taille * facteur) + MARGE_PLACE_OCTETS

    def _manque_de_place(self, travail: _Travail) -> bool:
        try:
            besoin = self._besoin(travail.route, travail.demande)
            if besoin is None:
                return False
            libre = self._place_libre(self._dossier)
        except Exception as e:  # noqa: BLE001 — un contrôle impossible ne retient jamais le calcul
            print(f"place : contrôle impossible ({type(e).__name__}) : {travail.route}", flush=True)
            return False
        print(f"place : {travail.route}, libre {libre / GO:.1f} Go, besoin {besoin / GO:.1f} Go", flush=True)
        return libre < besoin

    def _echec_de(self, plein: bool, defaut: dict) -> dict:
        """X-27b : contrôle allumé, une panne « plus de place » pendant le calcul devient `disque_plein`."""
        return _echec_disque_plein() if self._coefficient and (plein or self._place_epuisee()) else defaut

    def _place_epuisee(self) -> bool:
        """Mesurée à l'échec, avant tout effacement. Mesure impossible : non."""
        try:
            return self._place_libre(self._dossier) < PLACE_EPUISEE_OCTETS
        except OSError:
            return False

    def _ecrire_final(self, travail: _Travail, etat: dict) -> None:
        """Écrit l'état final. Contrôle allumé, disque plein : le dossier est vidé puis l'écriture refaite ; jamais d'erreur."""
        try:
            self._ecrire(travail.route, travail.ident, etat)
        except OSError as e:
            if not (self._coefficient and _plus_de_place(e)):
                raise
            try:
                nettoyer_dossier(self._chemin(travail.route, travail.ident))
                self._ecrire(travail.route, travail.ident, etat)
            except OSError as second:
                print(f"état non écrit, disque plein ({type(second).__name__}) : {travail.route}", flush=True)

    def purger_anciens(self) -> list[str]:
        """Oublie les travaux FINIS (termine, echec) de plus de 24 h. Jamais un travail en file ou en cours.
        Vérif V5 : appelé avant chaque travail (avant : seulement au démarrage du conteneur)."""
        effaces = []
        limite = self._horloge() - DUREE_GARDE_SEC
        for route, ident, etat in list(self._travaux_sur_disque()):
            fin = limite if etat is None or not etat.get("ephemere") else self._horloge() - DUREE_GARDE_EPHEMERE_SEC
            if etat is not None and etat.get("statut") in ("termine", "echec") and etat.get("depuis", 0) < fin:
                shutil.rmtree(self._chemin(route, ident), ignore_errors=True)
                effaces.append(f"{route}/{ident}")
        return effaces

    def _reprendre_apres_redemarrage(self) -> None:
        """Un travail resté « en_cours » ou « en_file » au redémarrage repasse en file ; les vieux finis s'oublient."""
        self.purger_anciens()
        for route, ident, etat in list(self._travaux_sur_disque()):
            # X-19a : un travail éphémère n'est jamais repris, et rien de lui ne survit au redémarrage.
            if etat is not None and (etat.get("ephemere") or (isinstance(etat.get("demande"), dict) and _ephemere(etat["demande"]))):
                shutil.rmtree(self._chemin(route, ident), ignore_errors=True)
                continue
            if etat is not None and etat.get("statut") in ("en_file", "en_cours") and isinstance(etat.get("demande"), dict):
                try:
                    self._ecrire(route, ident, {"statut": "en_file", "demande": etat["demande"]})
                except OSError as e:
                    if not (self._coefficient and _plus_de_place(e)):
                        raise
                self._mettre_en_file(route, etat["demande"])

    def _mettre_en_file(self, route: str, demande: dict) -> None:
        travail = _Travail(route, demande)
        self._travaux[(route, travail.ident)] = travail
        travail.priorite = (_rang(demande), next(self._arrivees))
        self._remettre_en_file(travail)

    def _remettre_en_file(self, travail: _Travail) -> None:
        self._attente.put((travail.priorite, travail))

    def _doit_ceder(self, travail: _Travail) -> bool:
        """Un travail plus prioritaire attend-il ? (un seul fil consomme la file : sa tête ne peut que s'améliorer)."""
        with self._attente.mutex:
            return bool(self._attente.queue) and self._attente.queue[0][0][0] < travail.priorite[0]

    def soumettre(self, route: str, demande: dict) -> tuple[int, dict]:
        if route not in self._executants:
            return 501, non_implemente(route)
        ident = demande["idTravail"]
        while True:
            with self._verrou:
                courant = self._travaux.get((route, ident))
                if courant is None or not courant.annule.is_set() or courant.fini.is_set():
                    ancien = self._lire(route, ident)
                    # Un identifiant en échec peut être resoumis (l'ancien état est écrasé) ; en cours ou terminé : inchangé.
                    if ancien is not None and ancien.get("statut") != "echec":
                        return 202, {"idTravail": ident, "nouveau": False}
                    self._ecrire(route, ident, {"statut": "en_file", "demande": demande, "reprises": 0})
                    self._mettre_en_file(route, demande)
                    return 202, {"idTravail": ident, "nouveau": True}
            # X-07a : ce calcul s'arrête encore ; hors verrou, sinon il ne pourrait pas finir.
            courant.fini.wait()

    def etat(self, route: str, ident: str) -> dict | None:
        if not IDENT_VALIDE.match(ident):
            return None
        with self._verrou:
            e = self._lire(route, ident)
            # X-19a : l'état final d'un travail éphémère (il porte des mots) n'est lu qu'une fois.
            if e is not None and e.get("ephemere") and e.get("statut") in ("termine", "echec"):
                shutil.rmtree(self._chemin(route, ident), ignore_errors=True)
        return None if e is None else {k: v for k, v in e.items() if k not in ("depuis", "demande", "reprises", "ephemere")}

    def annuler(self, route: str, ident: str) -> bool:
        """Retire un travail en file, ou tue son calcul séparé. Faux : absent, fini, ou calcul en fil (impossible à arrêter)."""
        with self._verrou:
            travail = self._travaux.get((route, ident))
            if travail is None or (travail.demarre and not self._separee):
                return False
            travail.annule.set()
            # Un calcul parti reste dans `_travaux` jusqu'à sa mort : `soumettre` l'attend.
            if not travail.demarre:
                del self._travaux[(route, ident)]
                shutil.rmtree(self._chemin(route, ident), ignore_errors=True)
                return True
        travail.fini.wait(4)  # la boucle tue, attend, efface puis rend le verrou
        return True

    def calculs(self) -> tuple[int, int]:
        """(calculs vivants, dont abandonnés après le délai)."""
        with self._verrou:
            self._fils = {f: a for f, a in self._fils.items() if f.is_alive()}
            return len(self._fils) + len(self._processus), sum(1 for a in self._fils.values() if a.is_set())

    def _conclure(self, travail: _Travail, etat: dict) -> None:
        """Écrit l'état final, sauf si le travail a été annulé entre-temps (son dossier est alors effacé)."""
        cle = (travail.route, travail.ident)
        with self._verrou:
            if travail.annule.is_set():
                if self._travaux.get(cle) is travail:
                    del self._travaux[cle]
                    shutil.rmtree(self._chemin(*cle), ignore_errors=True)
                return
            if _ephemere(travail.demande):
                etat = {**etat, "ephemere": True}
                # Sans autre travail, rien n'appellerait le ménage : un rappel l'efface s'il n'est jamais lu.
                rappel = threading.Timer(DUREE_GARDE_EPHEMERE_SEC + 1, self.purger_anciens)
                rappel.daemon = True
                rappel.start()
            self._ecrire_final(travail, etat)
            if self._travaux.get(cle) is travail:
                del self._travaux[cle]

    def _progresser(self, travail: _Travail, p: int) -> None:
        with self._verrou:
            if not travail.annule.is_set():
                self._ecrire(travail.route, travail.ident, {"statut": "en_cours", "progression": max(0, min(99, int(p))), "demande": travail.demande})

    def _effacer_si_echec(self, travail: _Travail) -> None:
        # Vérif V5 : un travail ROUTÉ en échec ne sert plus (le studio resoumet sous un autre identifiant) : ses
        # fichiers lourds (tranches, vidéos) sont effacés tout de suite ; seul l'état reste (24 h).
        # X-07b : sauf `adresse_perimee`, que le studio resoumet sous le MÊME identifiant : les tranches finies resservent.
        dossier = self._chemin(travail.route, travail.ident)
        etat = self._lire(travail.route, travail.ident) or {}
        if etat.get("statut") == "echec" and (etat.get("erreur") or {}).get("code") != "adresse_perimee" and os.path.isdir(dossier):
            nettoyer_dossier(dossier)

    def _boucle(self) -> None:
        while True:
            travail = self._attente.get()[1]
            if travail.annule.is_set():
                continue
            try:
                self.purger_anciens()
            except OSError:
                pass
            # X-27b : avant le verrou lourd et avant le départ du calcul ; `reprises` n'est pas touché.
            if self._coefficient and self._manque_de_place(travail):
                self._conclure(travail, _echec_disque_plein())
                self._effacer_si_echec(travail)
                continue
            try:
                self._progresser(travail, 1)
            except OSError as e:
                if not (self._coefficient and _plus_de_place(e)):
                    raise
                self._conclure(travail, _echec_disque_plein())
                self._effacer_si_echec(travail)
                continue
            self._lourd.acquire()
            # X-19a : une dictée arrivée pendant l'attente du verrou passe devant ; rien de ce qui tourne n'est coupé.
            if self._doit_ceder(travail):
                with self._verrou:
                    if not travail.annule.is_set():
                        self._ecrire(travail.route, travail.ident, {"statut": "en_file", "demande": travail.demande})
                        self._remettre_en_file(travail)
                self._lourd.release()
                continue
            with self._verrou:
                if not travail.annule.is_set():
                    travail.demarre = True
                    travail.debut = time.monotonic()
            if not travail.demarre:
                self._lourd.release()
            elif self._separee:
                self._executer_a_part(travail)
            else:
                self._executer_en_fil(travail)

    def _executer_en_fil(self, travail: _Travail) -> None:
        route, demande, ident = travail.route, travail.demande, travail.ident
        dossier = self._chemin(route, ident)
        abandonne = threading.Event()
        boite: dict = {}
        rendu = threading.Event()
        garde = threading.Lock()

        def progression(p: int) -> None:
            if not abandonne.is_set():
                self._progresser(travail, p)

        def liberer() -> None:
            with garde:
                if not rendu.is_set():
                    rendu.set()
                    self._lourd.release()

        def calculer() -> None:
            try:
                boite["resultat"] = self._executants[route](demande, dossier, progression)
            except BaseException as e:  # noqa: BLE001 — rendue à la boucle, qui la type
                boite["panne"] = e
            finally:
                liberer()

        fil = threading.Thread(target=calculer, daemon=True, name=f"travail-{route}-{ident[:40]}")
        with self._verrou:
            self._fils[fil] = abandonne
        fil.start()
        fil.join(self._delai_travail)
        try:
            if fil.is_alive():
                abandonne.set()
                liberer()
                print(f"travail abandonné après {int(self._delai_travail)} s : {route}/{ident}", flush=True)
                self._conclure(travail, _echec("indisponible", "Le calcul n'a pas abouti dans le temps imparti."))
            elif "panne" in boite:
                raise boite["panne"]
            else:
                self._conclure(travail, {"statut": "termine", "resultat": avec_parametres_recus(_mesurer(travail, boite.get("resultat"), None), demande)})
        except MemoryError:
            self._conclure(travail, _echec("indisponible", "Mémoire insuffisante."))
        except ErreurTravail as e:
            # Lot B : panne typée d'un exécutant, rendue telle quelle (code, réessayable, message lisible).
            self._conclure(travail, self._echec_de(_plus_de_place(e), _echec(e.code, e.message, e.reessayable)))
        except Exception as e:  # noqa: BLE001 — toute panne devient un échec typé, jamais un plantage
            traceback.print_exc()
            self._conclure(travail, self._echec_de(_plus_de_place(e), _echec("inconnu", f"Travail impossible ({type(e).__name__}).")))
        self._effacer_si_echec(travail)

    def _executer_a_part(self, travail: _Travail) -> None:
        remettre = False
        try:
            try:
                issue = self._calculer_a_part(travail)
                if issue[0] == "resultat":
                    self._conclure(travail, {"statut": "termine", "resultat": avec_parametres_recus(_mesurer(travail, issue[1], issue[2]), travail.demande)})
                elif issue[0] == "memoire_systeme":
                    remettre = self._compter_la_mort(travail)
                elif issue[0] == "memoire_python":
                    self._conclure(travail, _echec("indisponible", "Mémoire insuffisante."))
                elif issue[0] == "erreur_travail":
                    self._conclure(travail, self._echec_de(issue[4], _echec(*issue[1:4])))
                elif issue[0] == "delai":
                    print(f"travail arrêté (délai dépassé) : {travail.route}/{travail.ident}", flush=True)
                    self._conclure(travail, _echec("indisponible", "Le calcul n'a pas abouti dans le temps imparti."))
                else:  # panne, mort sans résultat, annulation (`_conclure` efface alors le dossier)
                    plein = issue[0] == "panne" and issue[2]
                    self._conclure(travail, self._echec_de(plein, _echec("inconnu", f"Travail impossible ({issue[1]}).")))
            except Exception as e:  # noqa: BLE001 — la boucle ne s'arrête jamais
                traceback.print_exc()
                self._conclure(travail, self._echec_de(_plus_de_place(e), _echec("inconnu", f"Travail impossible ({type(e).__name__}).")))
            self._effacer_si_echec(travail)
        finally:
            self._lourd.release()
            if not remettre:
                travail.fini.set()
        if remettre:
            self._remettre_en_file(travail)

    def _compter_la_mort(self, travail: _Travail) -> bool:
        """Calcul tué par le système, service vivant : une relance automatique, puis échec `memoire`. Vrai : à remettre en file."""
        with self._verrou:
            reprises = (self._lire(travail.route, travail.ident) or {}).get("reprises", 0) + 1
            if reprises < 2 and not travail.annule.is_set():
                self._ecrire(travail.route, travail.ident, {"statut": "en_file", "demande": travail.demande, "reprises": reprises})
                travail.demarre = False
                return True
        self._conclure(travail, {**_echec("memoire", "Prise trop lourde.", False), "reprises": reprises})
        return False

    def _remettre_a_zero(self, travail: _Travail) -> None:
        with self._verrou:
            etat = self._lire(travail.route, travail.ident)
            if etat and etat.get("reprises") and not travail.annule.is_set():
                self._ecrire(travail.route, travail.ident, {**etat, "reprises": 0})

    def _calculer_a_part(self, travail: _Travail) -> tuple:
        """Lance le sous-processus et le surveille. Au retour, lui et son groupe sont morts."""
        route, demande = travail.route, travail.demande
        dossier = self._chemin(route, travail.ident)
        image = route == "image"
        passe = image and parametre(demande, "etape", "passe") == "passe"
        # La liste des tranches est réécrite quand la passe les assemble : une ancienne ne doit pas compter.
        assemblage = os.path.join(dossier, "tranches.txt")
        if passe and os.path.exists(assemblage):
            os.remove(assemblage)
        finies = _tranches_finies(dossier) if image else set()
        contexte = multiprocessing.get_context("spawn")
        recu, envoi = contexte.Pipe(duplex=False)
        processus = contexte.Process(target=_calcul_separe, args=(envoi, self._fabrique, route, demande, dossier), daemon=True)
        processus.start()
        envoi.close()
        with self._verrou:
            self._processus.add(processus)
        issue: tuple | None = None
        ouvert = True
        derniere = time.monotonic()
        echeance = derniere + (min(self._delai_tranche, self._delai_travail) if passe else self._delai_travail)
        assemble = False
        limite_sortie: float | None = None  # résultat reçu : le calcul doit s'éteindre vite
        try:
            while True:
                vivant = processus.is_alive()
                if ouvert:
                    wait([recu, processus.sentinel], 0.1 if vivant else 0)
                    while ouvert and recu.poll(0):
                        try:
                            message = recu.recv()
                        except (EOFError, OSError):
                            ouvert = False
                            break
                        if message[0] == "progression":
                            self._progresser(travail, message[1])
                        else:
                            issue = message
                            limite_sortie = time.monotonic() + 30
                elif vivant:
                    processus.join(0.1)
                if image:
                    neuves = _tranches_finies(dossier) - finies
                    if neuves:
                        finies |= neuves
                        self._remettre_a_zero(travail)
                        maintenant = time.monotonic()
                        if passe and not assemble:
                            echeance = maintenant + min(4 * (maintenant - derniere), self._delai_tranche)
                        derniere = maintenant
                if passe and not assemble and os.path.exists(assemblage):
                    # Toutes les tranches sont là : assemblage et dépôt reprennent le délai ordinaire.
                    assemble = True
                    echeance = time.monotonic() + self._delai_travail
                if not vivant:
                    break
                if travail.annule.is_set():
                    return ("annule", "annulation")
                if limite_sortie is not None:
                    if time.monotonic() > limite_sortie:
                        break
                elif time.monotonic() > echeance:
                    return ("delai",)
        finally:
            _tuer_groupe(processus)
            recu.close()
            with self._verrou:
                self._processus.discard(processus)
        if issue is not None:
            return issue
        if processus.exitcode == -getattr(signal, "SIGKILL", 9):
            return ("memoire_systeme",)
        return ("mort", "arrêt du calcul")


def _echec(code: str, message: str, reessayable: bool = True) -> dict:
    return {"statut": "echec", "erreur": {"code": code, "reessayable": reessayable, "message": message}}


def _echec_disque_plein() -> dict:
    # Non réessayable : la chaîne ne resoumet pas tout de suite ; « Relancer » repart quand la place est revenue.
    return _echec("disque_plein", MESSAGE_DISQUE_PLEIN, False)
