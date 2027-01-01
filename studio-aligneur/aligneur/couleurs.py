"""Couleur : Lab, ΔE00, bruit et luminance (passe image)."""
from __future__ import annotations

import math

# Luminance BT.709, la matrice de toute la chaîne (préparation, encodage, contrôles).
LUMA = (0.2126, 0.7152, 0.0722)


def lab(rgb01):
    """RGB [0, 1] (float32, ordre R, G, B) → Lab (L 0-100)."""
    import cv2

    return cv2.cvtColor(rgb01.astype("float32"), cv2.COLOR_RGB2Lab)


def delta_e00(lab1, lab2) -> float:
    """CIEDE2000 entre deux couleurs Lab."""
    L1, a1, b1 = lab1
    L2, a2, b2 = lab2
    C1, C2 = math.hypot(a1, b1), math.hypot(a2, b2)
    Cm = (C1 + C2) / 2
    G = 0.5 * (1 - math.sqrt(Cm**7 / (Cm**7 + 25**7)))
    a1p, a2p = a1 * (1 + G), a2 * (1 + G)
    C1p, C2p = math.hypot(a1p, b1), math.hypot(a2p, b2)
    h1p = math.degrees(math.atan2(b1, a1p)) % 360
    h2p = math.degrees(math.atan2(b2, a2p)) % 360
    dLp, dCp = L2 - L1, C2p - C1p
    dh = h2p - h1p
    if C1p * C2p == 0:
        dh = 0
    elif dh > 180:
        dh -= 360
    elif dh < -180:
        dh += 360
    dHp = 2 * math.sqrt(C1p * C2p) * math.sin(math.radians(dh / 2))
    Lm, Cmp = (L1 + L2) / 2, (C1p + C2p) / 2
    if C1p * C2p == 0:
        hm = h1p + h2p
    elif abs(h1p - h2p) <= 180:
        hm = (h1p + h2p) / 2
    else:
        hm = (h1p + h2p + 360) / 2 if h1p + h2p < 360 else (h1p + h2p - 360) / 2
    T = 1 - 0.17 * math.cos(math.radians(hm - 30)) + 0.24 * math.cos(math.radians(2 * hm)) + 0.32 * math.cos(math.radians(3 * hm + 6)) - 0.20 * math.cos(math.radians(4 * hm - 63))
    dT = 30 * math.exp(-(((hm - 275) / 25) ** 2))
    Rc = 2 * math.sqrt(Cmp**7 / (Cmp**7 + 25**7))
    Sl = 1 + 0.015 * (Lm - 50) ** 2 / math.sqrt(20 + (Lm - 50) ** 2)
    Sc, Sh = 1 + 0.045 * Cmp, 1 + 0.015 * Cmp * T
    Rt = -math.sin(math.radians(2 * dT)) * Rc
    return math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))


def bruit(y, masque) -> float:
    """Bruit d'une zone : écart médian absolu du détail fin de la luminance (0-255), là où le masque vaut > 0,5."""
    import cv2
    import numpy as np

    detail = y - cv2.GaussianBlur(y, (0, 0), 1.2)
    v = detail[masque > 0.5]
    if v.size < 50:
        return float("nan")
    return float(1.4826 * np.median(np.abs(v - np.median(v))) * 255)


def luminance(rgb01):
    return rgb01[..., 0] * LUMA[0] + rgb01[..., 1] * LUMA[1] + rgb01[..., 2] * LUMA[2]
