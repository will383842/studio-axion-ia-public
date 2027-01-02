"""X-22a — temps et mémoire des étapes de l'aligneur, en taille normale puis réduite de moitié.

À lancer DANS une copie du conteneur de l'aligneur, jamais sur celui en service (commandes :
`docs/facecam/MESURE-APERCU.md`). Aucun téléchargement, aucun appel payant, aucune vraie prise : le visage est dessiné
(`studio-aligneur/tests/visage_essai.py`), le son vient du banc d'essai (`composer.mts sons`).

    python outils/mesure-apercu/mesurer.py --dossier /travail --prise 60s --son /travail/son-60s.mp4

Un processus neuf par étape : sinon le pic de mémoire de la première cacherait celui des autres. Les fichiers sont
lus et écrits par leur chemin (les exécutants l'acceptent) : le transport ne compte dans aucune des deux tailles.
Chaque mesure est ajoutée à `<dossier>/mesures.jsonl`, au format de `decider.mjs`.
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

RACINE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RACINE / "studio-aligneur" if (RACINE / "studio-aligneur").is_dir() else RACINE))

DUREES = {"10s": 10, "60s": 60, "180s": 180}  # « 10s » : passage de vérification, ignoré par la décision
LARGEUR, HAUTEUR, CADENCE = 2160, 3840, 25
SORTIES = {"normale": {"largeur": 1080, "hauteur": 1920}, "reduite": {"largeur": 540, "hauteur": 960}}
VISAGE_MIN_PCT = 90.0
# Pareilles aux deux tailles : mesurées une fois, en « normale ».
COMMUNES = ("texte", "visages", "son", "calage")
BLANC_RETIRE_SEC = 0.5  # la coupe de l'étape « son » : le montage est plus court d'autant
ORDRE = ("texte", "visages", "son", "calage", "reduction", "passe", "cadrage")
TEXTE_CALAGE = "Bonjour à tous, voici une phrase d'essai. Elle se répète pour occuper toute la prise. "


def etapes_a_mesurer(choisies: list[str]) -> list[tuple[str, str]]:
    sortie = []
    for etape in ORDRE:
        if etape not in choisies:
            continue
        if etape in COMMUNES:
            sortie.append((etape, "normale"))
        elif etape == "reduction":
            sortie.append((etape, "reduite"))
        else:
            sortie += [(etape, "normale"), (etape, "reduite")]
    return sortie


def pic_mo() -> float:
    """Pic de mémoire du processus plus celui de son plus gros enfant (Linux : ru_maxrss en Ko)."""
    import resource

    ko = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss + resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
    return round(ko / 1024, 1)


def chemins(dossier: str, prise: str) -> dict:
    base = os.path.join(dossier, prise)
    c = {
        "prise": os.path.join(base, "prise.mp4"),
        "prise-reduite": os.path.join(base, "reduite", "prise.mp4"),
        "transcription": os.path.join(base, "transcription.json.gz"),
        "piste": os.path.join(base, "piste.json.gz"),
        "piste-reduite": os.path.join(base, "reduite", "piste.json.gz"),
        "points": os.path.join(base, "points.json.gz"),
        "visages": os.path.join(base, "visages.json"),
        "son": os.path.join(base, "son.flac"),
    }
    for taille in SORTIES:
        c[f"passe-{taille}"] = os.path.join(base, taille, "image-10bits.mp4")
        c[f"passe-{taille}-resultat"] = os.path.join(base, taille, "passe.json")
        c[f"montage-{taille}"] = os.path.join(base, taille, "montage.mov")
    return c


def fabriquer(dossier: str, prise: str, son: str) -> None:
    """La prise : visage dessiné en 2160 × 3840, avec le son du banc."""
    from tests.visage_essai import fabriquer_prise

    c = chemins(dossier, prise)
    os.makedirs(os.path.dirname(c["prise"]), exist_ok=True)
    muette = fabriquer_prise(largeur=LARGEUR, hauteur=HAUTEUR, duree_sec=DUREES[prise], ips=CADENCE, dossier=os.path.dirname(c["prise"])).chemin
    subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", muette, "-i", son, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-shortest", c["prise"]], check=True)
    os.remove(muette)


def plans(duree: float, largeur: int, hauteur: int) -> list[dict]:
    """Un plan toutes les 3 s, cadre entier puis zoom de 1,1 en alternance."""
    sortie, t, k = [], 0.0, 0
    while t < duree - 1e-6:
        fin = min(duree, t + 3.0)
        zoom = 1.1 if k % 2 else 1.0
        w, h = int(largeur / zoom) // 2 * 2, int(hauteur / zoom) // 2 * 2
        sortie.append({"debutSec": t, "finSec": fin, "priseDebutSec": t, "priseFinSec": fin, "cadre": {"x": (largeur - w) // 2, "y": (hauteur - h) // 2, "largeur": w, "hauteur": h}})
        t, k = fin, k + 1
    return sortie


def executer_etape(etape: str, taille: str, dossier: str, prise: str, travail: str) -> None:
    """Une étape, par les exécutants du produit, sans rien y changer."""
    c = chemins(dossier, prise)
    duree = DUREES[prise]
    progression = lambda _p: None  # noqa: E731
    os.makedirs(os.path.join(dossier, prise, taille), exist_ok=True)
    os.makedirs(os.path.join(dossier, prise, "reduite"), exist_ok=True)
    if etape == "texte":
        from aligneur.transcrire import executer_transcription

        executer_transcription({"source": c["prise"], "parametres": {}, "depots": {"transcription": c["transcription"]}}, travail, progression)
    elif etape == "visages":
        from aligneur.visages import executer_visages

        r = executer_visages({"source": c["prise"], "parametres": {}, "depots": {"piste": c["piste"], "points": c["points"]}}, travail, progression)
        with open(c["visages"], "w", encoding="utf-8") as f:
            json.dump(r, f)
    elif etape == "son":
        from aligneur.son import executer_son

        # Deux passages gardés : un blanc d'une demi-seconde retiré au milieu, comme après une coupe.
        gardes = [{"debutSec": 0, "finSec": duree / 2}, {"debutSec": duree / 2 + BLANC_RETIRE_SEC, "finSec": duree}]
        executer_son({"source": c["prise"], "parametres": {"gardes": gardes}, "depots": {"son": c["son"]}}, travail, progression)
    elif etape == "calage":
        from aligneur.calage import caler

        caler(c["son"], TEXTE_CALAGE * max(1, duree // 6))
    elif etape == "reduction":
        subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", c["prise"], "-vf", "scale=iw/2:ih/2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-c:a", "copy", c["prise-reduite"]], check=True)
    elif etape == "passe":
        from aligneur.image import executer_image

        source = c["prise"] if taille == "normale" else c["prise-reduite"]
        r = executer_image({"source": source, "parametres": {"etape": "passe", "points": c["points"], "piste": c["piste"]}, "depots": {"image": c[f"passe-{taille}"]}}, travail, progression)
        with open(c[f"passe-{taille}-resultat"], "w", encoding="utf-8") as f:
            json.dump(r, f)
    elif etape == "cadrage":
        from aligneur.image import executer_image

        with open(c[f"passe-{taille}-resultat"], encoding="utf-8") as f:
            passe = json.load(f)
        bande = passe["bande"]
        piste = c["piste"]
        if taille == "reduite":
            # La piste dit la taille de la source en pixels : moitié, comme la prise réduite.
            with gzip.open(c["piste"], "rt", encoding="utf-8") as f:
                donnees = json.load(f)
            donnees["largeurSource"], donnees["hauteurSource"] = donnees["largeurSource"] // 2, donnees["hauteurSource"] // 2
            piste = c["piste-reduite"]
            with gzip.open(piste, "wt", encoding="utf-8") as f:
                json.dump(donnees, f)
        parametres = {"etape": "cadrage", "plans": plans(duree - BLANC_RETIRE_SEC, bande["largeur"], bande["hauteur"]), "bande": bande, "sortie": SORTIES[taille], "son": c["son"], "piste": piste, "imagesParSec": passe["imagesParSec"]}
        for p in parametres["plans"]:
            p["cadre"]["x"] += bande["x"]
        executer_image({"source": c[f"passe-{taille}"], "parametres": parametres, "depots": {"montage": c[f"montage-{taille}"]}}, travail, progression)
    else:
        raise ValueError(f"étape inconnue : {etape}")


def mesurer_une(args, etape: str, taille: str, essai: int) -> dict:
    """Lance l'étape dans un processus neuf et rend sa mesure (ou son erreur)."""
    commande = [sys.executable, os.path.abspath(__file__), "--dossier", args.dossier, "--prise", args.prise, "--une", etape, "--taille", taille]
    r = subprocess.run(commande, capture_output=True, text=True)
    mesure = {"etape": etape, "taille": taille, "prise": args.prise, "essai": essai, "dureeSec": 0, "picMo": 0}
    lue = next((ligne[7:] for ligne in reversed(r.stdout.splitlines()) if ligne.startswith("MESURE ")), None)
    if r.returncode != 0 or lue is None:
        derniere = (r.stderr.strip().splitlines() or ["aucun message"])[-1]
        return {**mesure, "erreur": derniere[:300]}
    return {**mesure, **json.loads(lue)}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--dossier", required=True)
    p.add_argument("--prise", required=True, choices=sorted(DUREES))
    p.add_argument("--son", help="fichier dont on prend la piste sonore (composer.mts sons)")
    p.add_argument("--essais", type=int, default=3)
    p.add_argument("--etapes", default=",".join(ORDRE), help="sous-ensemble, pour un passage de vérification")
    p.add_argument("--essai", type=int, help="un seul essai, sous ce numéro")
    p.add_argument("--tailles", default="normale,reduite")
    p.add_argument("--une", help=argparse.SUPPRESS)
    p.add_argument("--taille", default="normale", help=argparse.SUPPRESS)
    args = p.parse_args(argv)

    if args.une:
        travail = tempfile.mkdtemp(prefix="mesure-")  # neuf : les exécutants reprennent ce qu'ils trouvent déjà
        try:
            debut = time.monotonic()
            executer_etape(args.une, args.taille, args.dossier, args.prise, travail)
            print("MESURE " + json.dumps({"dureeSec": round(time.monotonic() - debut, 3), "picMo": pic_mo()}), flush=True)
        finally:
            shutil.rmtree(travail, ignore_errors=True)
        return 0

    choisies = [e for e in args.etapes.split(",") if e]
    inconnues = [e for e in choisies if e not in ORDRE]
    if inconnues:
        p.error(f"étape inconnue : {', '.join(inconnues)}")
    c = chemins(args.dossier, args.prise)
    if not os.path.exists(c["prise"]):
        if not args.son:
            p.error("--son est nécessaire pour fabriquer la prise")
        print("Fabrication de la prise…", flush=True)
        fabriquer(args.dossier, args.prise, args.son)
    journal = os.path.join(args.dossier, "mesures.jsonl")
    for essai in [args.essai] if args.essai else range(1, args.essais + 1):
        for etape, taille in [(e, t) for e, t in etapes_a_mesurer(choisies) if t in args.tailles.split(",")]:
            m = mesurer_une(args, etape, taille, essai)
            with open(journal, "a", encoding="utf-8") as f:
                f.write(json.dumps(m, ensure_ascii=False) + "\n")
            print(json.dumps(m, ensure_ascii=False), flush=True)
            if etape == "visages":
                # Sans visage trouvé, la passe image ne fait presque rien : la mesure serait fausse.
                trouve = 0.0
                if "erreur" not in m:
                    with open(c["visages"], encoding="utf-8") as f:
                        trouve = float(json.load(f).get("visageTrouvePct", 0))
                if trouve < VISAGE_MIN_PCT:
                    print(f"ARRÊT : visage trouvé sur {trouve:.1f} % des instants, {VISAGE_MIN_PCT:.0f} % au moins sont nécessaires.", file=sys.stderr)
                    return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
