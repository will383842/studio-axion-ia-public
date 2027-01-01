#!/usr/bin/env python3
"""Banc des coupes (fiche B-01) : fabrique les 12 prises de synthèse et leur vérité.

    python3 outils/banc-coupes/fabriquer.py

Chaque mot est dit seul par eSpeak NG, ses bords muets sont retirés, puis il est posé à un instant connu.
Graine fixe. Besoins : espeak-ng, ffmpeg, numpy. Voir LISEZMOI.md.
"""
import io
import json
import subprocess
import wave
from pathlib import Path

import numpy as np

HZ = 16000
GRAINE = 20270101
VOIX = "eSpeak NG, voix « fr-fr » (synthèse par formants)"
LICENCE = "Programme et données : GPL-3.0-ou-ultérieure ; sons produits : voir outils/banc-coupes/LISEZMOI.md"
SORTIE = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "banc-coupes"

# Déclaration d'un cas : une suite de morceaux.
#   "des mots"            mots voulus ; l'espace sépare les mots
#   ("p", s)              blanc de s secondes
#   ("euh", genre)        « long », « moyen » ou « court » ; ("colle",) colle le mot suivant au précédent
#   ("rates", "mots")     version ratée d'une reprise ; ("garde", "mots") version gardée (ferme la reprise)
#   ("souffle", s)        respiration de s secondes
#   ("doux", "mot")       mot voulu dont la fin s'éteint
COURT = ("p", 0.35)
LONG = ("p", 1.0)

CAS = {
    # « euh » long et court, blancs longs.
    "cas-01": ["bonjour à tous et bienvenue", LONG, ("euh", "long"), COURT, "aujourd'hui nous parlons de votre temps", ("p", 0.9),
               "chaque semaine des heures partent", COURT, ("euh", "court"), COURT, "dans des tâches répétées", ("p", 1.2),
               "nous allons voir comment les reprendre", LONG, ("euh", "moyen"), COURT, "avec une méthode simple", ("p", 0.8),
               "commençons par le début"],
    # « euh » collé au mot.
    "cas-02": ["la première étape est très simple", LONG, "vous notez", ("colle",), ("euh", "court"), ("colle",), "tout ce qui revient", ("p", 0.9),
               "puis vous classez", ("euh", "long"), ("colle",), "les demandes par sujet", ("p", 1.1), ("euh", "moyen"), ("colle",),
               "les plus fréquentes passent en tête", ("p", 0.8), "ensuite vous préparez une réponse claire", LONG,
               "et vous la gardez sous la main pour la prochaine fois"],
    # Phrase recommencée deux fois (une version ratée).
    "cas-03": ["merci de regarder cette vidéo jusqu'au bout", LONG, ("rates", "notre équipe répond à vos"), ("p", 0.9),
               ("garde", "notre équipe répond à vos questions chaque matin"), ("p", 1.0), "elle prépare aussi les dossiers urgents", ("p", 0.8),
               ("rates", "le suivi de vos demandes est"), ("p", 0.7), ("garde", "le suivi de vos demandes est visible en ligne"), LONG,
               "vous savez toujours où en est votre projet", ("p", 0.9), "sans avoir à relancer personne"],
    # Phrase recommencée trois fois (deux versions ratées).
    "cas-04": ["voici un exemple très concret", LONG, ("rates", "un client écrit le soir pour"), ("p", 0.9),
               ("rates", "un client écrit le soir pour demander"), ("p", 0.8), ("garde", "un client écrit le soir pour demander un devis"), ("p", 1.1),
               "la réponse part dès le lendemain matin", ("p", 0.9), ("euh", "moyen"), COURT, "avec les bonnes pièces jointes", LONG,
               "et le dossier reste ouvert jusqu'à la signature", ("p", 0.8), "rien ne se perd en route"],
    # Reprise partielle : seule la fin de la phrase est redite.
    "cas-05": ["parlons maintenant de vos factures", LONG, "chaque fin de mois", ("rates", "vous devez vérifier"), ("p", 0.5),
               ("garde", "vous devez vérifier les montants un par un"), ("p", 1.0), "ce travail prend souvent", ("rates", "une longue"), ("p", 0.45),
               ("garde", "une longue soirée"), ("p", 1.2), "un outil bien réglé le prépare pour vous", ("p", 0.9), ("euh", "court"), COURT,
               "il vous reste seulement à valider", LONG, "avant d'envoyer le tout au comptable"],
    # Répétitions voulues.
    "cas-06": ["posez la question à voix haute", LONG, "vous vous demandez par où commencer", ("p", 1.0),
               "nous nous occupons de la mise en place", ("p", 0.9), "vous vous gardez la dernière décision", ("p", 1.1),
               "et nous nous chargeons des détails", ("p", 0.8), ("euh", "long"), COURT, "chacun son rôle dans cette affaire", LONG,
               "c'est très très clair pour tout le monde", ("p", 0.9), "on avance pas à pas"],
    # « vous attendez » et « ben » voulus.
    "cas-07": ["pendant ce temps vos clients patientent", LONG, "vous attendez une réponse eux aussi", ("p", 1.0),
               "chez notre voisin Ben le téléphone sonne sans arrêt", ("p", 0.9), "Ben note tout sur des bouts de papier", ("p", 1.1),
               ("euh", "moyen"), COURT, "puis le soir venu il cherche", ("p", 0.8), "vous attendez toujours son appel", LONG,
               "un carnet partagé réglerait ce souci", ("p", 0.9), "et tout le monde respirerait"],
    # Respiration, fins de mot douces en « s » et en « f ».
    "cas-08": ["voyons les derniers", ("doux", "services"), ("p", 0.25), ("souffle", 0.45), ("p", 0.25), "le premier reste très", ("doux", "actif"), LONG,
               "nous en avons compté", ("doux", "six"), ("p", 0.2), ("souffle", 0.5), ("p", 0.2), "le dernier est encore", ("doux", "neuf"), ("p", 1.0),
               "chacun répond à un besoin", ("doux", "précis"), ("p", 0.2), ("souffle", 0.4), ("p", 0.3), "choisissez selon votre", ("doux", "tarif"),
               ("p", 0.9), "la liste est sur la page", ("p", 1.1), "prenez le temps de la lire en", ("doux", "détail"), ("p", 0.8), "à bientôt"],
    # Prise faible.
    "cas-09": ["cette fois je parle loin du micro", LONG, "la voix arrive beaucoup plus bas", ("p", 0.9), ("euh", "long"), COURT,
               "pourtant chaque mot doit rester entier", ("p", 1.1), "les fins de phrase surtout", ("p", 0.8),
               ("rates", "un mot faible est"), ("p", 0.7), ("garde", "un mot faible est vite rogné"), LONG,
               "vérifiez toujours le résultat", ("p", 0.9), "avant de le publier"],
    # Rue.
    "cas-10": ["me voici dans la rue ce matin", LONG, "les voitures passent juste à côté", ("p", 0.9), ("euh", "moyen"), COURT,
               "malgré le bruit la coupe doit tomber juste", ("p", 1.1), ("rates", "écoutez bien la"), ("p", 0.8),
               ("garde", "écoutez bien la suite de mon propos"), ("p", 1.0), "un passant salue au loin", ("p", 0.8), ("euh", "court"), COURT,
               "et nous reprenons le fil", LONG, "merci pour votre patience"],
    # Saturation.
    "cas-11": ["attention le micro est réglé trop fort", LONG, "le son sature sur chaque syllabe", ("p", 0.9), ("euh", "long"), COURT,
               "les crêtes sont écrasées", ("p", 1.1), "les blancs restent pourtant audibles", ("p", 0.8), "vous vous en rendez compte", LONG,
               ("euh", "court"), COURT, "baissez le gain avant de recommencer", ("p", 0.9), "votre public vous remerciera"],
    # Écho.
    "cas-12": ["cette pièce vide renvoie le son", LONG, "chaque mot traîne un peu derrière lui", ("p", 1.0), ("euh", "moyen"), COURT,
               "les silences se remplissent d'un reste de voix", ("p", 1.2), ("rates", "ajoutez un tapis ou"), ("p", 0.9),
               ("garde", "ajoutez un tapis ou quelques coussins"), ("p", 1.0), "le résultat change tout de suite", ("p", 0.9),
               "à la prochaine fois"],
}

EUH = {"long": ("[[@@@@]]", 90), "moyen": ("euh", 120), "court": ("euh", 260)}


def dire(texte: str, debit: int) -> np.ndarray:
    """Un mot, à 16 kHz, sans ses bords muets."""
    brut = subprocess.run(["espeak-ng", "-v", "fr-fr", "-s", str(debit), "--stdout", texte], check=True, capture_output=True).stdout
    # eSpeak écrit un en-tête sans longueur connue : on lit tout ce qui suit.
    with wave.open(io.BytesIO(brut)) as w:
        hz = w.getframerate()
        x = np.frombuffer(w.readframes(len(brut)), dtype="<i2").astype(np.float64)
    n = int(round(len(x) * HZ / hz))
    # Rééchantillonnage par spectre (filtre idéal), sans dépendance de plus.
    y = np.fft.irfft(np.fft.rfft(x)[: n // 2 + 1], n) * (n / len(x))
    audibles = np.flatnonzero(np.abs(y) > 250)
    return y[audibles[0] : audibles[-1] + 1] * 0.8


def adoucir(x: np.ndarray) -> np.ndarray:
    """Éteint le dernier tiers du mot, jusqu'à 12 % de son niveau."""
    n = len(x) // 3
    y = x.copy()
    y[-n:] *= np.linspace(1.0, 0.12, n)
    return y


def souffle(duree: float, alea: np.random.Generator) -> np.ndarray:
    n = int(duree * HZ)
    bruit = np.convolve(alea.standard_normal(n), np.ones(6) / 6, mode="same")
    return bruit * np.sin(np.linspace(0, np.pi, n)) ** 2 * 900


def assembler(morceaux: list, alea: np.random.Generator):
    sons, mots, reprises, rates = [], [], [], []
    position = 0
    blanc = 0.3  # blanc avant le prochain mot
    colle = False

    def poser(x):
        nonlocal position
        sons.append((position, x))
        position += len(x)

    def mot(texte, role, x):
        nonlocal position, blanc, colle
        if not colle:
            position += int(round(blanc * HZ))
        debut = position
        poser(x)
        mots.append({"texte": texte, "debutSec": round(debut / HZ, 3), "finSec": round(position / HZ, 3), "role": role})
        blanc, colle = float(alea.uniform(0.05, 0.11)), False

    def suite(texte, role):
        premier = len(mots)
        for m in texte.split():
            mot(m, role, dire(m, 160))
        return [premier, len(mots) - 1]

    for morceau in morceaux:
        if isinstance(morceau, str):
            suite(morceau, "voulu")
        elif morceau[0] == "p":
            blanc = morceau[1]
        elif morceau[0] == "colle":
            colle = True
        elif morceau[0] == "euh":
            mot("euh", "euh", dire(*EUH[morceau[1]]))
        elif morceau[0] == "doux":
            mot(morceau[1], "voulu", adoucir(dire(morceau[1], 150)))
        elif morceau[0] == "rates":
            rates.append(suite(morceau[1], "reprise-ratee"))
        elif morceau[0] == "garde":
            reprises.append({"rates": rates, "gardee": suite(morceau[1], "voulu")})
            rates = []
        elif morceau[0] == "souffle":
            position += int(round(blanc * HZ))
            poser(souffle(morceau[1], alea))
            blanc = 0.0
        else:
            raise ValueError(morceau)
    assert not rates, "reprise sans version gardée"
    total = position + int(0.6 * HZ)
    total -= total % 16  # durée exacte à la milliseconde
    piste = np.zeros(total)
    for debut, x in sons:
        piste[debut : debut + len(x)] += x
    return piste, mots, reprises


def ambiance(nom: str, x: np.ndarray, alea: np.random.Generator) -> np.ndarray:
    if nom == "cas-09":  # prise faible : environ 20 dB plus bas
        return x * 0.1 + alea.standard_normal(len(x)) * 6
    if nom == "cas-10":  # rue : grondement sourd et deux passages de voiture
        grave = np.convolve(alea.standard_normal(len(x)), np.ones(24) / 24, mode="same")
        t = np.arange(len(x)) / HZ
        passages = 1 + 2.5 * np.exp(-(((t - 6) / 1.5) ** 2)) + 2.0 * np.exp(-(((t - 16) / 2.0) ** 2))
        return x + grave * passages * 500
    if nom == "cas-11":  # saturation
        return np.clip(x * 5, -26000, 26000)
    if nom == "cas-12":  # écho
        y = x.copy()
        for retard, force in ((0.11, 0.4), (0.23, 0.2), (0.37, 0.1)):
            n = int(retard * HZ)
            y[n:] += x[:-n] * force
        return y
    return x


def blancs(mots: list, duree: float) -> list:
    bornes = [0.0] + [t for m in mots for t in (m["debutSec"], m["finSec"])] + [duree]
    return [{"debutSec": a, "finSec": b} for a, b in zip(bornes[::2], bornes[1::2]) if b - a >= 0.15]


def attendues(mots: list, silences: list, reprises: list) -> list:
    coupes = [{"debutSec": m["debutSec"], "finSec": m["finSec"], "raison": "euh"} for m in mots if m["role"] == "euh"]
    coupes += [{"debutSec": mots[a]["debutSec"], "finSec": mots[b]["finSec"], "raison": "reprise"} for r in reprises for a, b in r["rates"]]
    coupes += [{**s, "raison": "blanc"} for s in silences if s["finSec"] - s["debutSec"] > 0.6 + 1e-9]
    return sorted(coupes, key=lambda c: (c["debutSec"], c["finSec"]))


def main() -> None:
    SORTIE.mkdir(parents=True, exist_ok=True)
    total = 0
    for rang, (nom, morceaux) in enumerate(CAS.items()):
        graine = GRAINE + rang
        alea = np.random.default_rng(graine)
        piste, mots, reprises = assembler(morceaux, alea)
        pcm = np.clip(np.round(ambiance(nom, piste, alea)), -32768, 32767).astype("<i2")
        flac = SORTIE / f"{nom}.flac"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(HZ), "-ac", "1", "-i", "-", "-c:a", "flac", "-sample_fmt", "s16",
             "-compression_level", "12", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", str(flac)],
            input=pcm.tobytes(), check=True,
        )
        duree = round(len(pcm) / HZ, 3)
        silences = blancs(mots, duree)
        verite = {"version": 1, "nom": nom, "dureeSec": duree, "voix": VOIX, "licenceVoix": LICENCE, "graine": graine,
                  "mots": mots, "silences": silences, "reprises": reprises, "coupesAttendues": attendues(mots, silences, reprises)}
        (SORTIE / f"{nom}.verite.json").write_text(json.dumps(verite, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        total += flac.stat().st_size
        print(f"{nom} : {duree:6.2f} s, {len(mots)} mots, {flac.stat().st_size / 1000:.0f} ko")
    print(f"total des sons : {total} octets")


if __name__ == "__main__":
    main()
