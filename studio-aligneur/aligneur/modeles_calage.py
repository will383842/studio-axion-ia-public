"""
REGISTRE DES MODÈLES DE CALAGE (un seul en mémoire) et mode `sans`.

  - `actuel` : le modèle en service. Ses poids n'autorisent PAS l'usage commercial (`commercial: False`).
  - `libre`  : place réservée à un modèle permis. Aucun ne l'est à ce jour (docs/facecam/BANC-TEXTE-CALAGE.md) : une
    demande `libre` se replie sur `sans`, jamais sur `actuel`.
  - `sans`   : absent du registre, il ne charge rien. Temps de la référence (Whisper) resserrés sur les silences du son.

numpy seul en tête de fichier ; `calage` et `serveur` sont importés dans les fonctions (`calage` importe ce module).
"""
from __future__ import annotations

import gc
import math
import threading
import time

from .ctc import FREQ, affiner, silences

CHOIX = ("actuel", "libre", "sans")
MODELE_SANS = "whisper+silences"
# Décalages de Whisper (s), à retirer des débuts et à ajouter aux fins. NON MESURÉS : 0 et 0.
LATENCE_WHISPER_SEC = 0.0
FIN_WHISPER_SEC = 0.0


def _charger_actuel() -> tuple:
    from .calage import charger_voxpopuli

    return charger_voxpopuli()


# latence / supplementFin : propres à chaque modèle (voir `calage.py`) ; blanc / separateur : ses étiquettes.
MODELES: dict[str, dict] = {
    "actuel": {
        "etiquette": "wav2vec2:VOXPOPULI_ASR_BASE_10K_FR",
        "commercial": False,
        "charger": _charger_actuel,
        "latence": 0.05,
        "supplementFin": 0.18,
        "blanc": "-",
        "separateur": "|",
    },
}

_charge: tuple[str, tuple] | None = None
_verrou = threading.RLock()


def modele_charge() -> str | None:
    return _charge[0] if _charge else None


def etat_calage() -> dict:
    """Champ à ajouter à `GET /sante`."""
    return {"calageCharge": modele_charge()}


def lacher() -> None:
    global _charge
    with _verrou:
        _charge = None
        gc.collect()


def obtenir(nom: str) -> tuple:
    """(modèle, dictionnaire) du nom demandé ; l'autre est lâché AVANT de charger."""
    global _charge
    if nom not in MODELES:
        raise ValueError("modèle de calage inconnu")
    with _verrou:
        if _charge is None or _charge[0] != nom:
            lacher()
            _charge = (nom, MODELES[nom]["charger"]())
        return _charge[1]


def _temps(valeur: object) -> float:
    if isinstance(valeur, bool) or not isinstance(valeur, (int, float)) or not math.isfinite(valeur):
        raise ValueError("référence illisible")
    return float(valeur)


def caler_sur_silences(audio, reference: list[dict], latence: float = LATENCE_WHISPER_SEC,
                       supplement: float = FIN_WHISPER_SEC) -> list[dict]:
    """
    Les mots de la RÉFÉRENCE (même découpe, même ordre), posés sur le son. Temps croissants, bornés à la durée.
    Une fin posée dans un blanc est ramenée au début de ce blanc AVANT `ctc.affiner`, qui ne le fait pas à supplément 0
    et qui a besoin de fins justes pour ramener le début du mot suivant à la reprise de la voix.
    """
    if not all(isinstance(m.get("mot"), str) for m in reference):
        raise ValueError("référence illisible")
    duree = len(audio) / FREQ
    blancs = silences(audio)
    fins = [min(_temps(m.get("finSec")), duree) for m in reference]
    fins = [next((a for a, b in blancs if a < f <= b), f) for f in fins]
    temps = affiner([_temps(m.get("debutSec")) for m in reference], fins, blancs, duree, latence, supplement)
    sortie = []
    for m, (d, f) in zip(reference, temps):
        d = min(d, duree)
        sortie.append({"mot": m["mot"], "debutSec": round(d, 3), "finSec": round(min(max(d, f), duree), 3)})
    return sortie


def verifier_modele(demande: dict) -> str | None:
    """Pour `serveur.verifier_demande` : champ absent = permis ; valeur inconnue = message (400)."""
    if "modele" in demande and demande["modele"] not in CHOIX:
        return "modèle de calage inconnu"
    return None


def _sans(chemin_son: str, reference: list[dict] | None, repli: bool) -> dict:
    from . import calage
    from .serveur import ErreurAlignement

    t0 = time.perf_counter()
    if not reference:
        raise ErreurAlignement("refuse", "Calage sans modèle impossible : aucune référence.", False)
    audio = calage.lire_son(chemin_son)
    try:
        mots = caler_sur_silences(audio, reference)
    except ValueError as e:
        raise ErreurAlignement("refuse", "Calage sans modèle impossible : référence illisible.", False) from e
    return {
        "mots": mots,
        "motsNonAlignes": 0,
        "modele": MODELE_SANS,
        "dureeCalculSec": round(time.perf_counter() - t0, 3),
        **({"repli": True} if repli else {}),
    }


def caler_demande(chemin_son: str, texte: str, reference: list[dict] | None = None, modele: str | None = None) -> dict:
    """Calcul de la file : trois arguments = demande d'aujourd'hui ; le quatrième choisit le modèle."""
    from . import calage

    if modele is None or modele == "actuel":
        return calage.caler(chemin_son, texte, reference)
    if modele not in CHOIX:
        from .serveur import ErreurAlignement

        raise ErreurAlignement("refuse", "Modèle de calage inconnu.", False)
    if modele == "libre":
        raison = "aucun modèle permis"
        if "libre" in MODELES:
            try:
                return calage.caler(chemin_son, texte, reference, nom="libre")
            except Exception as e:  # noqa: BLE001 — toute panne du modèle libre se replie, jamais sur l'ancien
                raison = type(e).__name__
        # Le type de la panne seulement : jamais le texte dit ni l'adresse du son.
        print(f"calage libre indisponible ({raison}) : repli sur les silences.", flush=True)
    return _sans(chemin_son, reference, repli=modele == "libre")
