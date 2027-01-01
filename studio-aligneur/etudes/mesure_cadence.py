"""Cadence d'une prise et ce que coûte une sortie à 25 ou à 30 images par seconde (C-15a).

Outil de mesure, hors production : il ne change rien au service. Il lit les temps réels des images de la prise, la rend
à 25 puis à 30 avec la préparation et les options d'encodage du service, et relève les images sautées ou doublées, le
temps de calcul et le poids. Les rendus contiennent l'image de la prise : ils restent HORS du dépôt.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import statistics
import sys
import time

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE_DEPOT = os.path.realpath(os.path.join(ICI, "..", ".."))
CADENCES = (25, 30)
# Écart toléré autour de l'écart médian avant de dire la cadence variable (l'horloge d'un téléphone n'est pas parfaite).
TOLERANCE_ECART = 0.1


def _case(t: float, cadence: int) -> int:
    """Case de sortie d'une image : arrondi au plus proche, la demie vers le haut (filtre `fps` de FFmpeg)."""
    return math.floor(t * cadence + 0.5 + 1e-6)


def _ecarts(temps: list[float]) -> list[float]:
    return [b - a for a, b in zip(temps, temps[1:])]


def compter_images(temps_source: list[float], cadence: int, duree_sec: float) -> dict:
    """Images lues, rendues, absentes de la sortie (`sautees`) et répétées (`doublees`) sur `duree_sec`."""
    temps = sorted(t for t in temps_source if t < duree_sec - 1e-6)
    if not temps:
        return {"entrees": 0, "sorties": 0, "sautees": 0, "doublees": 0}
    ecarts = _ecarts(temps)
    # La dernière image dure un écart médian.
    fin = min(duree_sec, temps[-1] + (statistics.median(ecarts) if ecarts else 1 / cadence))
    sorties = _case(fin, cadence)
    cases = [_case(t, cadence) for t in temps]
    i, montrees = 0, set()
    for n in range(sorties):
        while i + 1 < len(cases) and cases[i + 1] <= n:
            i += 1
        montrees.add(i)
    return {"entrees": len(temps), "sorties": sorties, "sautees": len(temps) - len(montrees), "doublees": sorties - len(montrees)}


def resumer(temps_source: list[float]) -> dict:
    """Écarts entre images (ms), cadence moyenne et cadence variable ou non."""
    temps = sorted(temps_source)
    ecarts = _ecarts(temps)
    if not ecarts or temps[-1] <= temps[0]:
        return {"ecartMinMs": 0.0, "ecartMaxMs": 0.0, "ecartMedianMs": 0.0, "cadenceMoyenne": 0.0, "variable": False}
    median = statistics.median(ecarts)
    return {
        "ecartMinMs": round(min(ecarts) * 1000, 3),
        "ecartMaxMs": round(max(ecarts) * 1000, 3),
        "ecartMedianMs": round(median * 1000, 3),
        "cadenceMoyenne": round(len(ecarts) / (temps[-1] - temps[0]), 3),
        "variable": any(abs(e - median) > TOLERANCE_ECART * median for e in ecarts),
    }


def lire_journal_fps(journal: str) -> dict | None:
    """Comptes écrits par le filtre `fps` au niveau `verbose` (dernière ligne) ; None si la ligne est absente."""
    lignes = re.findall(r"(\d+) frames in, (\d+) frames out; (\d+) frames dropped, (\d+) frames duplicated", journal)
    if not lignes:
        return None
    return dict(zip(("entrees", "sorties", "sautees", "doublees"), map(int, lignes[-1])))


def dans_le_depot(chemin: str) -> bool:
    reel = os.path.realpath(chemin)
    return os.path.commonpath([reel, RACINE_DEPOT]) == RACINE_DEPOT


def lire_temps(prise: str, duree_sec: float) -> list[float]:
    """Temps réels des images (paquets), comptés depuis le début du fichier ; les images écartées au montage sont omises."""
    from aligneur.media import executer

    r = executer(["ffprobe", "-v", "error", "-select_streams", "v:0", "-read_intervals", f"%+{duree_sec + 1:.3f}",
                  "-show_entries", "packet=pts_time,flags:format=start_time", "-print_format", "json", prise])
    info = json.loads(r.stdout or b"{}")
    origine = float(info.get("format", {}).get("start_time") or 0)
    temps = [float(p["pts_time"]) - origine for p in info.get("packets", []) if "pts_time" in p and "D" not in p.get("flags", "")]
    return sorted(t for t in temps if t > -1e-6)


def rendre(prise: str, sonde: dict, cadence: int, duree_sec: float, chemin: str) -> tuple[float, dict | None]:
    """Rend `duree_sec` de la prise à `cadence` ; rend (secondes de calcul, comptes du filtre `fps`)."""
    from aligneur.image import commande_encodeur, filtre_lut
    from aligneur.media import ETIQUETTES_BT709, entree, executer, filtre_preparation, fils_ffmpeg, options_fils

    # Les options d'encodage du service, sans son entrée par tuyau.
    service = commande_encodeur(chemin, sonde["largeur"], sonde["hauteur"], "null", cadence)
    # `trim` d'abord : avec une première image décalée, `-t` en entrée laisse le rendu dépasser la durée demandée.
    graphe = f"[0:v]trim=end={duree_sec:.3f},{filtre_preparation(sonde, images_par_sec=cadence)},format=rgb48le,{filtre_lut(None, 0)},{ETIQUETTES_BT709}[v]"
    commande = ["ffmpeg", "-v", "verbose", "-nostats", "-nostdin", "-y", *options_fils(), "-threads", str(fils_ffmpeg()),
                "-t", f"{duree_sec:.3f}", *entree(prise), "-an", "-filter_complex", graphe, "-map", "[v]",
                *service[service.index("-c:v"):]]
    debut = time.monotonic()
    r = executer(commande)
    return time.monotonic() - debut, lire_journal_fps(r.stderr.decode("utf-8", "replace"))


def mesurer(prise: str, duree_sec: float, dossier: str) -> dict:
    sys.path.insert(0, os.path.join(ICI, ".."))
    from aligneur.media import sonder

    sonde = sonder(prise)
    temps = lire_temps(prise, duree_sec)
    os.makedirs(dossier, exist_ok=True)
    essais = []
    for cadence in CADENCES:
        chemin = os.path.join(dossier, f"rendu-{cadence}.mp4")
        secondes, ffmpeg = rendre(prise, sonde, cadence, duree_sec, chemin)
        comptes = compter_images(temps, cadence, duree_sec)
        if ffmpeg is None:
            print(f"{cadence} : ligne du filtre fps absente du journal, compte calculé gardé.", file=sys.stderr)
        elif ffmpeg != comptes:
            print(f"{cadence} : écart, calculé {comptes}, FFmpeg {ffmpeg} (gardé).", file=sys.stderr)
        essais.append({"cadence": cadence, **(ffmpeg or comptes), "secondesCalcul": round(secondes, 3), "octets": os.path.getsize(chemin)})
    return {"version": 1, "sonde": sonde, "prise": resumer([t for t in temps if t < duree_sec - 1e-6]), "essais": essais}


def tableau(mesure: dict) -> str:
    from aligneur.media import fils_ffmpeg

    sonde, prise = mesure["sonde"], mesure["prise"]
    lignes = [
        f"Prise : {sonde['largeur']}x{sonde['hauteur']}, {prise['cadenceMoyenne']} i/s en moyenne, "
        f"nominale {sonde['cadenceNominale']}, variable : {'oui' if sonde['cadenceVariable'] else 'non'} ; "
        f"écarts {prise['ecartMinMs']} / {prise['ecartMedianMs']} / {prise['ecartMaxMs']} ms (min / médian / max).",
        f"Machine : {os.cpu_count()} cœurs, {fils_ffmpeg()} fils FFmpeg.",
        "| sortie | entrées | sorties | sautées | doublées | calcul (s) | poids (Mo) |",
        "|---|---|---|---|---|---|---|",
    ]
    lignes += [
        f"| {e['cadence']} | {e['entrees']} | {e['sorties']} | {e['sautees']} | {e['doublees']} | {e['secondesCalcul']:.1f} | {e['octets'] / 1e6:.2f} |"
        for e in mesure["essais"]
    ]
    return "\n".join(lignes)


def main(arguments: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description="Cadence d'une prise : ce que coûte une sortie à 25 ou à 30 (hors production).")
    p.add_argument("--prise", required=True)
    p.add_argument("--duree", type=float, default=20.0)
    p.add_argument("--dossier", required=True, help="reçoit les deux rendus, hors du dépôt")
    p.add_argument("--json", help="fichier de résultat, hors du dépôt ; sinon écrit à l'écran")
    a = p.parse_args(arguments)
    if dans_le_depot(a.dossier) or (a.json and dans_le_depot(a.json)):
        p.error("les résultats doivent être écrits HORS du dépôt.")
    mesure = mesurer(a.prise, a.duree, a.dossier)
    print(tableau(mesure))
    texte = json.dumps(mesure, ensure_ascii=False, indent=2)
    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            f.write(texte + "\n")
    else:
        print(texte)


if __name__ == "__main__":
    main()
