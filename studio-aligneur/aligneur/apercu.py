"""Aperçu : la boîte du visage à un instant de la prise."""
from __future__ import annotations


def boite_visage_a(piste: dict, t: float):
    """Boîte de l'ovale (x, y, largeur, hauteur relatifs à la source) à l'instant `t` de la prise ; None sans visage."""
    ech = [e for e in piste.get("echantillons", []) if e.get("confiance", 1) and isinstance(e.get("boite"), list)]
    if not ech:
        return None
    e = min(ech, key=lambda x: abs(float(x["t"]) - t))
    return e["boite"] if abs(float(e["t"]) - t) <= 0.5 else None
