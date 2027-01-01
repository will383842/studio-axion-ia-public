"""Les dents : seulement bouche ouverte, fondu sur 3 images (passe image)."""
from __future__ import annotations

from .couleurs import lab


def fondu_dents(poids: float, bouche: float) -> float:
    """Poids des dents à l'image suivante : un tiers de pas par image vers 1 (bouche ouverte) ou 0."""
    cible = 1.0 if bouche > 0.25 else 0.0
    return poids + max(-1 / 3, min(1 / 3, cible - poids))


def retoucher_dents(zone, m: dict, poids: float, cran: float, u: int) -> None:
    """Dents moins jaunes et un peu plus claires, EN PLACE dans la zone ; jamais plus claires que le blanc des yeux."""
    import cv2
    import numpy as np

    zh, zw = zone.shape[:2]
    lignes, colonnes = np.nonzero(m["bouche"] > 0.5)
    if poids > 0.01 and lignes.size > 20:
        # Seulement le rectangle de la bouche ; plafond = blanc des yeux (90e centile de leur clarté), moins 2.
        yeux = m["yeux"] > 0.6
        yeux_l = lab(np.clip(zone[yeux][None], 0, 1))[0, :, 0] if yeux.any() else np.zeros(0)
        plafond = float(np.percentile(yeux_l, 90)) - 2 if yeux_l.size > 10 else 85.0
        b0, b1 = max(0, lignes.min() - 2 * u), min(zh, lignes.max() + 2 * u + 1)
        c0, c1 = max(0, colonnes.min() - 2 * u), min(zw, colonnes.max() + 2 * u + 1)
        L = lab(np.clip(zone[b0:b1, c0:c1], 0, 1))
        chroma = np.hypot(L[..., 1], L[..., 2])
        dents = (m["bouche"][b0:b1, c0:c1] * (L[..., 0] > 45) * (chroma < 30)).astype(np.float32)
        force = cv2.GaussianBlur(dents, (0, 0), 0.8 * u) * poids * cran
        L[..., 2] *= 1 - 0.55 * force
        L[..., 1] *= 1 - 0.3 * force
        L[..., 0] = np.minimum(L[..., 0] + 7 * force, np.maximum(L[..., 0], plafond))
        zone[b0:b1, c0:c1] = cv2.cvtColor(L, cv2.COLOR_Lab2RGB)
