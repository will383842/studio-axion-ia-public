"""
Les trois choix de son de `/son` (`parametres.profil`). Bibliothèque standard seule : la table, sans FFmpeg.

  - « clair » : chaîne voix d'aujourd'hui, nettoyage dosé selon la prise ;
  - « naturel » : coupe-bas à 80 Hz et compression douce, ni renfort d'aigus ni dé-esseur, nettoyage léger ;
  - « aucun » : le son tel quel, seulement mis au bon niveau.
Le son d'aujourd'hui (« actuel ») n'envoie aucun profil.
"""
from __future__ import annotations

PROFILS_ENVOYES = ("clair", "naturel", "aucun")
DOSE_NATUREL_MAX = 0.40
FILTRES_NATUREL = ("highpass=f=80:poles=2", "acompressor=threshold=-22dB:ratio=1.5:attack=15:release=200:makeup=1")


def filtres_voix(profil: str) -> list[str]:
    """Filtres FFmpeg de la voix, jamais un élément vide ; « aucun » : liste vide."""
    if profil == "clair":
        from .son import CHAINE_VOIX  # ici : `son` importe ce module

        return [CHAINE_VOIX]
    if profil == "naturel":
        return list(FILTRES_NATUREL)
    if profil == "aucun":
        return []
    raise ValueError(profil)


def dose_du_profil(profil: str, dose_mesuree: float) -> float:
    """Dose de nettoyage retenue à partir de celle mesurée sur la prise."""
    if profil == "aucun":
        return 0.0
    return min(dose_mesuree, DOSE_NATUREL_MAX) if profil == "naturel" else dose_mesuree
