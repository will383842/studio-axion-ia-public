"""
C-17 : deux mesures sur la vidéo montée, comparée à sa prise. Netteté de la zone des yeux (la même, au même instant,
ramenée à la même taille) et présence du visage. Aucun seuil ici : le studio les juge. Rien ne lève vers le cadrage.
"""
from __future__ import annotations

INSTANTS = 12
# Zone des yeux dans la boîte du visage (x0, y0, x1, y1), et hauteur minimale pour la juger.
ZONE_YEUX = (0.15, 0.25, 0.85, 0.50)
HAUTEUR_MIN = 60
IMAGES_MIN = 3


def energie(zone) -> float:
    """Détail moyen (bande passante) rapporté au contraste : insensible à la clarté et au contraste ; 0 sans contraste."""
    import cv2
    import numpy as np

    zone = np.asarray(zone, np.float32)
    douce = cv2.GaussianBlur(zone, (0, 0), 0.8)
    contraste = float(douce.std())
    if contraste < 0.01:
        return 0.0
    return float((douce - cv2.GaussianBlur(zone, (0, 0), 3.0)).std()) / contraste


def perte(prise, finie) -> float:
    """1 - energie(finie) / energie(prise), jamais sous 0 ; 0 quand la prise n'a rien à perdre."""
    avant = energie(prise)
    return max(0.0, 1.0 - energie(finie) / avant) if avant > 0 else 0.0


def _echantillons(plan: dict, piste: dict) -> list[dict]:
    debut = float(plan["priseDebutSec"])
    fin = debut + float(plan["finSec"]) - float(plan["debutSec"])
    return [e for e in piste.get("echantillons", []) if debut - 1e-6 <= float(e["t"]) < fin - 1e-6]


def _vu(echantillon: dict) -> bool:
    return float(echantillon.get("confiance", 1) or 0) > 0


def presence(plans: list[dict], piste: dict) -> list[dict]:
    """{ debutSec, pct } par plan : part des échantillons dont la confiance dépasse 0 (plan sans échantillon : omis)."""
    sortie = []
    for p in plans:
        ech = _echantillons(p, piste)
        if ech:
            sortie.append({"debutSec": float(p["debutSec"]), "pct": round(100 * sum(map(_vu, ech)) / len(ech), 1)})
    return sortie


def _pas(piste: dict) -> float:
    t = sorted(float(e["t"]) for e in piste.get("echantillons", []))
    ecarts = sorted(b - a for a, b in zip(t, t[1:]) if b > a)
    return ecarts[len(ecarts) // 2] if ecarts else 0.2


def absences(plans: list[dict], piste: dict) -> list[dict]:
    """Passages sans visage, au temps du MONTAGE."""
    pas = _pas(piste)
    sortie: list[dict] = []
    for p in plans:
        for e in _echantillons(p, piste):
            if _vu(e):
                continue
            debut = float(p["debutSec"]) + float(e["t"]) - float(p["priseDebutSec"])
            fin = min(float(p["finSec"]), debut + pas)
            if sortie and debut - sortie[-1]["finSec"] <= pas / 2:
                sortie[-1]["finSec"] = round(fin, 3)
            else:
                sortie.append({"debutSec": round(debut, 3), "finSec": round(fin, 3)})
    return sortie


def _mesure_presence(plans: list[dict], piste: dict) -> dict | None:
    ech = [e for p in plans for e in _echantillons(p, piste)]
    if not ech:
        return None
    trous = absences(plans, piste)
    pire = max(trous, key=lambda a: a["finSec"] - a["debutSec"])["debutSec"] if trous else 0.0
    return {"pct": round(100 * sum(map(_vu, ech)) / len(ech), 1), "pireSec": pire, "absences": trous, "dureeSec": round(max(float(p["finSec"]) for p in plans), 3)}


def _zone(chemin: str, filtre: str, sortie_px: tuple[int, int], t: float, cadence: int, bornes):
    import numpy as np

    from .couleurs import LUMA
    from .media import lire_images

    W, H = sortie_px
    images = lire_images(chemin, filtre, W, H, t, 1.0 / cadence, profondeur16=True)
    try:
        brut = next(images, None)
    finally:
        images.close()
    if brut is None:
        return None
    x0, y0, x1, y1 = bornes
    zone = np.frombuffer(brut, np.uint16).reshape(H, W, 3)[y0:y1, x0:x1].astype(np.float32) / 65535.0
    return zone @ np.array(LUMA, np.float32)


def _mesure_nettete(chemin: str, plans: list[dict], piste: dict, prise: str, sortie_px: tuple[int, int], cadence: int) -> dict | None:
    from .apercu import boite_visage_a
    from .image import DECODAGE_BT709, cadre_dans_image
    from .media import filtre_preparation, sonder

    W, H = sortie_px
    largeur_piste, hauteur_piste = float(piste.get("largeurSource") or 0), float(piste.get("hauteurSource") or 0)
    if largeur_piste <= 0 or hauteur_piste <= 0:
        return None
    sonde = sonder(prise)
    preparation = filtre_preparation(sonde, images_par_sec=cadence)
    duree = max(float(p["finSec"]) for p in plans)
    instants = []
    for k in range(INSTANTS):
        t = duree * (k + 0.5) / INSTANTS
        p = next((x for x in plans if float(x["debutSec"]) <= t < float(x["finSec"])), None)
        if p is None:
            continue
        t_prise = float(p["priseDebutSec"]) + t - float(p["debutSec"])
        boite = boite_visage_a(piste, t_prise)
        if boite is None:
            continue
        c = p["cadre"]
        ex, ey = W / float(c["largeur"]), H / float(c["hauteur"])
        bx, by = (boite[0] * largeur_piste - float(c["x"])) * ex, (boite[1] * hauteur_piste - float(c["y"])) * ey
        bw, bh = boite[2] * largeur_piste * ex, boite[3] * hauteur_piste * ey
        bornes = (max(0, int(bx + ZONE_YEUX[0] * bw)), max(0, int(by + ZONE_YEUX[1] * bh)), min(W, int(bx + ZONE_YEUX[2] * bw)), min(H, int(by + ZONE_YEUX[3] * bh)))
        if bornes[3] - bornes[1] < HAUTEUR_MIN or bornes[2] - bornes[0] < HAUTEUR_MIN:
            continue
        lw, lh, x, y = cadre_dans_image(int(c["x"]), int(c["y"]), int(c["largeur"]), int(c["hauteur"]), sonde["largeur"], sonde["hauteur"])
        finie = _zone(chemin, f"fps={cadence}:start_time=0,{DECODAGE_BT709}", sortie_px, t, cadence, bornes)
        avant = _zone(prise, f"{preparation},crop={lw}:{lh}:{x}:{y},scale={W}:{H}:flags=lanczos,{DECODAGE_BT709}", sortie_px, t_prise, cadence, bornes)
        # Yeux fermés, main devant : rien à comparer.
        if finie is None or avant is None or energie(avant) <= 0:
            continue
        instants.append({"sec": round(t, 3), "pertePct": round(100 * perte(avant, finie), 1)})
    if len(instants) < IMAGES_MIN:
        return None
    tri = sorted(i["pertePct"] for i in instants)
    milieu = len(tri) // 2
    mediane = tri[milieu] if len(tri) % 2 else (tri[milieu - 1] + tri[milieu]) / 2
    return {"pertePct": round(mediane, 1), "pireSec": max(instants, key=lambda i: i["pertePct"])["sec"], "images": len(instants), "instants": instants}


def mesurer(chemin: str, plans: list[dict], piste: dict, prise: str | None, sortie_px: tuple[int, int], images_par_sec: int) -> dict:
    """{ nettete, presence } ; None pour ce qui ne se mesure pas."""
    sortie: dict = {"nettete": None, "presence": None}
    if not plans:
        return sortie
    try:
        sortie["presence"] = _mesure_presence(plans, piste)
    except Exception:  # noqa: BLE001 — un contrôle raté ne bloque jamais la livraison
        pass
    if prise:
        try:
            sortie["nettete"] = _mesure_nettete(chemin, plans, piste, prise, sortie_px, images_par_sec)
        except Exception:  # noqa: BLE001
            pass
    return sortie
