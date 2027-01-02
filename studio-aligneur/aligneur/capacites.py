"""
Ce que ce conteneur sait faire (X-12), annoncé par `GET /sante` : le studio le demande avant d'allumer un réglage.
Noms : `<route>` ou `<route>.<parametre>`, minuscules et tirets. Rien d'annoncé qui n'existe pas.
`/sante` répond sans clé : ici ni chemin, ni adresse, ni nom de fichier, ni identifiant de travail.
"""
from __future__ import annotations

from typing import Any, Iterable

from .media import apple_log_allume

# À augmenter quand la liste des capacités change.
VERSION = "6"

TEXTE_MAX = 40
EXCLUS = ("source", "idTravail")
# Réglages de la route `image` que ce conteneur applique.
REGLAGES_IMAGE = {"image.bilan", "image.controle-image", "image.dents", "image.gardes-visage", "image.lumiere-stable", "image.peau-cible", "image.planche", "image.retouche", "image.synchro-livree"}


def capacites_aligneur(routes_branchees: Iterable[str]) -> list[str]:
    """Le calage (`aligner`, toujours là), les routes face caméra qui ont un exécutant et leurs réglages. Triée, sans
    doublon."""
    routes = {"aligner", *routes_branchees}
    reglages = {("image", r) for r in REGLAGES_IMAGE} | {("transcrire", "transcrire.dictee"), ("transcrire", "transcrire.son-leger")}
    # B-04 (choix du modèle de calage) ; B-13a et B-13b (profils de son) ; B-11a (son léger, ligne du dessus).
    reglages |= {("aligner", "aligner.modele"), ("son", "son.profil"), ("son", "son.profils")}
    # B-17 (raccords), B-14 (mesures), X-27 (deux visages).
    reglages |= {("son", "son.raccords"), ("son", "son.mesurer"), ("visages", "visages.deux-visages")}
    # C-10 : la conversion Apple Log n'est annoncée que variable posée (`STUDIO_ALIGNEUR_APPLE_LOG=1`).
    if apple_log_allume():
        reglages.add(("image", "image.apple-log"))
    return sorted(routes | {capacite for route, capacite in reglages if route in routes})


def _est_un_reglage(valeur: Any) -> bool:
    if isinstance(valeur, (bool, int, float)):
        return True
    return isinstance(valeur, str) and len(valeur) <= TEXTE_MAX and "/" not in valeur and ":" not in valeur


def parametres_recus(demande: dict) -> dict:
    """
    Les réglages REÇUS par un travail (pas forcément appliqués) : les champs de la demande et ceux de `parametres`.
    Nombres, oui/non et textes courts seulement ; listes et objets ignorés.
    """
    parametres = demande.get("parametres")
    tous = {**demande, **(parametres if isinstance(parametres, dict) else {})}
    return {nom: v for nom, v in tous.items() if nom not in EXCLUS and _est_un_reglage(v)}


def avec_parametres_recus(resultat: Any, demande: dict) -> Any:
    """Ajoute `parametresRecus` à un résultat, sauf s'il n'est pas un dictionnaire ou s'il n'y a aucun réglage."""
    recus = parametres_recus(demande)
    if not recus or not isinstance(resultat, dict):
        return resultat
    return {**resultat, "parametresRecus": recus}
