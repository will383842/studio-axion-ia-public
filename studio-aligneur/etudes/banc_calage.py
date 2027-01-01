"""Banc de calage des mots (B-03a). ÉTUDE, hors production, gratuite.

Quel outil place le mieux chaque mot dans le temps, parmi ceux dont la licence permet un usage commercial ?
Importé par aucun module du service, aucune route, rien ne se lance à l'import. Les bibliothèques lourdes (numpy
compris) sont importées DANS les fonctions qui en ont besoin. Entrées : les prises de synthèse de
`tests/fixtures/banc-coupes/`. Sorties : des chiffres, écrits HORS du dépôt. Résultats et licences :
`docs/facecam/BANC-TEXTE-CALAGE.md`. Ne jamais lancer sur le conteneur de production.
"""
import argparse
import contextlib
import difflib
import glob
import json
import math
import os
import re
import statistics
import subprocess
import sys
import tempfile
import time
import unicodedata

ICI = os.path.dirname(os.path.realpath(__file__))
sys.path.insert(0, os.path.dirname(ICI))  # pour `aligneur`, importé dans les fonctions seulement

SEUIL_MEMOIRE_GO = 4.5
SEUIL_CALCUL_SEC_PAR_MIN = 120.0
SEUIL_PART_40MS = 0.95
PRISES_PAR_DEFAUT = os.path.join(ICI, "..", "..", "tests", "fixtures", "banc-coupes")
AIDE = "Banc de calage des mots (hors production, gratuit). Exemple : python etudes/banc_calage.py --sortie /tmp/banc"


# ---------------------------------------------------------------------------------------------------------------- pur

def verifier_calage(mots, duree, attendus=None):
    """Refuse (ValueError) des temps absents, négatifs, décroissants, au-delà de la durée, ou un mauvais compte."""
    if attendus is not None and len(mots) != attendus:
        raise ValueError(f"{len(mots)} mots au lieu de {attendus}")
    debut_avant = fin_avant = 0.0
    for m in mots:
        d, f = m.get("debutSec"), m.get("finSec")
        if not all(isinstance(t, (int, float)) and math.isfinite(t) for t in (d, f)):
            raise ValueError("temps absent")
        if d < 0 or f > duree + 0.001:
            raise ValueError("temps hors du son")
        if f < d or d < debut_avant or f < fin_avant:
            raise ValueError("temps décroissants")
        debut_avant, fin_avant = d, f
    return mots


def resumer(ecarts):
    """`ecarts` : [(début trouvé − vrai, fin trouvée − vraie)] en secondes. Médiane et 95e centile des valeurs absolues."""
    if not ecarts:
        return {"mots": 0, "debutMedianMs": None, "debutP95Ms": None, "finMedianMs": None, "finP95Ms": None, "partDebutsSous40ms": None}
    import numpy as np

    debuts = [round(abs(d) * 1000, 3) for d, _ in ecarts]
    fins = [round(abs(f) * 1000, 3) for _, f in ecarts]
    return {
        "mots": len(ecarts),
        "debutMedianMs": float(np.median(debuts)), "debutP95Ms": float(np.percentile(debuts, 95)),
        "finMedianMs": float(np.median(fins)), "finP95Ms": float(np.percentile(fins, 95)),
        "partDebutsSous40ms": sum(1 for d in debuts if d < 40) / len(debuts),
    }


def apprendre_decalage(ecarts):
    """Décalage constant (début, fin) : médiane des écarts signés."""
    return (statistics.median(d for d, _ in ecarts), statistics.median(f for _, f in ecarts)) if ecarts else (0.0, 0.0)


def retirer_decalage(ecarts, decalage):
    return [(d - decalage[0], f - decalage[1]) for d, f in ecarts]


def _defaut(r):
    """Ce qui empêche de choisir cet outil, ou None."""
    if r["commercial"] is not True:
        return "licence sans usage commercial" if r["commercial"] is False else "licence commerciale pas claire"
    if not r.get("mesure"):
        return "non mesuré"
    if r.get("memoireGo") is None or r["memoireGo"] > SEUIL_MEMOIRE_GO:
        return f"mémoire au-dessus de {SEUIL_MEMOIRE_GO} Go (ou non relevée)"
    if r.get("calculSecParMin") is None or r["calculSecParMin"] > SEUIL_CALCUL_SEC_PAR_MIN:
        return f"calcul au-dessus de {SEUIL_CALCUL_SEC_PAR_MIN:.0f} s par minute de son (ou non relevé)"
    if r["mesure"]["partDebutsSous40ms"] < SEUIL_PART_40MS:
        return f"moins de {SEUIL_PART_40MS:.0%} des débuts à moins de 40 ms"
    return None


def choisir(resultats):
    """{ choix, secours, ecartes }. Choix : le plus précis parmi les outils permis et sous les seuils. Secours : l'outil
    sans modèle de plus (`sans`) tant que sa licence est claire, même non mesuré ; s'il est le choix, le suivant."""
    bons = sorted((r for r in resultats if _defaut(r) is None),
                  key=lambda r: (-r["mesure"]["partDebutsSous40ms"], r["mesure"]["debutMedianMs"]))
    choix = bons[0]["nom"] if bons else None
    sans = next((r["nom"] for r in resultats if r.get("sans") and r["commercial"] is True), None)
    secours = sans if sans != choix else next((r["nom"] for r in bons[1:]), None)
    ecartes = [{"nom": r["nom"], "raison": _defaut(r) or f"moins précis que {choix}"} for r in resultats if r["nom"] != choix]
    return {"choix": choix, "secours": secours, "ecartes": ecartes}


def _norme(mot):
    sans_accent = "".join(c for c in unicodedata.normalize("NFD", mot.lower()) if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]", "", sans_accent)


def apparier(mots, transcrits):
    """Pour chaque mot du texte connu, les temps du même mot transcrit (dans l'ordre), sinon None."""
    paires = difflib.SequenceMatcher(a=[_norme(m) for m in mots], b=[_norme(t["mot"]) for t in transcrits], autojunk=False)
    sortie = [None] * len(mots)
    for i, j, n in paires.get_matching_blocks():
        for k in range(n):
            sortie[i + k] = {"debutSec": transcrits[j + k]["debutSec"], "finSec": transcrits[j + k]["finSec"]}
    return sortie


def placer(logp, pas, mots, dictionnaire, blanc):
    """Alignement CTC d'un texte connu sur des probabilités (images × étiquettes) : temps bruts par mot, ou None."""
    from aligneur.calage import lettres
    from aligneur.ctc import spans, viterbi_ctc
    from aligneur.texte import forme_dite

    lisibles = {c: i for c, i in dictionnaire.items() if c.isalpha() or c == "'"}
    jetons = [lettres(forme_dite(m), lisibles) for m in mots]
    sep = dictionnaire["|"]
    suite, bornes = [sep], {}
    for i, j in enumerate(jetons):
        if j:
            bornes[i] = (len(suite) - 1, len(suite) + len(j) - 1)  # séparateur d'avant, dernière lettre
            suite += j + [sep]
    try:
        etendues = spans(viterbi_ctc(logp, suite, blanc=blanc), len(suite))
    except ValueError:
        return [None] * len(mots)
    sortie = [None] * len(mots)
    for i, (avant, derniere) in bornes.items():
        a, z = etendues[avant], etendues[derniere]
        if a and z:
            sortie[i] = {"debutSec": a[0] * pas, "finSec": (z[1] + 1) * pas}
    return sortie


# ---------------------------------------------------------------------------------------------------------- adaptateurs

def _ranger(mots, horodates, audio, accrocher):
    """Met en ordre les temps trouvés (et les recale sur les blancs si `accrocher`), complète les mots non placés."""
    from aligneur.calage import completer
    from aligneur.ctc import affiner, silences

    duree = len(audio) / 16000
    places = [i for i, h in enumerate(horodates) if h]
    fins = affiner([horodates[i]["debutSec"] for i in places], [horodates[i]["finSec"] for i in places],
                   silences(audio) if accrocher else [], duree, latence=0.0, fin_supplement=0.0, accrocher=accrocher)
    ranges = [None] * len(mots)
    for i, (d, f) in zip(places, fins):
        ranges[i] = {"debutSec": d, "finSec": min(f, duree)}
    return _forme(completer(mots, ranges, duree)[0])


def _forme(mots):
    """La forme de l'adaptateur ; `aligne: False` reste sur les mots non placés (temps pris entre les voisins)."""
    return [{k: m[k] for k in ("mot", "debutSec", "finSec", "aligne") if k in m} for m in mots]


def _actuel():
    fichiers = []

    def caler(chemin_son, mots):
        import torch
        from aligneur import calage

        r = calage.caler(chemin_son, " ".join(mots), latence=0.0, accrocher=False)
        fichiers[:] = glob.glob(os.path.join(torch.hub.get_dir(), "checkpoints", "*voxpopuli*fr*"))
        return _forme(r["mots"])

    return {"nom": "actuel-voxpopuli", "commercial": False, "sans": False, "caler": caler, "fichiers": lambda: fichiers,
            "licence": "poids CC BY-NC 4.0 (torchaudio, lu le 01/01/2027)"}


def _wav2vec2(nom, depot_modele, revision, commercial, licence):
    charge, fichiers = [], []

    def caler(chemin_son, mots):
        import torch
        from aligneur.calage import lire_son

        if not charge:
            from huggingface_hub import snapshot_download
            from transformers import AutoFeatureExtractor, Wav2Vec2CTCTokenizer, Wav2Vec2ForCTC

            torch.set_num_threads(max(1, int(os.environ.get("STUDIO_ALIGNEUR_FILS", "2"))))
            def telecharger(poids):
                return snapshot_download(depot_modele, revision=revision, allow_patterns=["*.json", poids])

            dossier = telecharger("model.safetensors")
            if not os.path.isfile(os.path.join(dossier, "model.safetensors")):  # un seul jeu de poids sur le disque
                dossier = telecharger("pytorch_model.bin")
            jetons = Wav2Vec2CTCTokenizer.from_pretrained(dossier)
            dictionnaire = {c.lower(): i for c, i in jetons.get_vocab().items() if len(c) == 1}
            dictionnaire["|"] = jetons.convert_tokens_to_ids(jetons.word_delimiter_token)
            charge[:] = [AutoFeatureExtractor.from_pretrained(dossier), Wav2Vec2ForCTC.from_pretrained(dossier).eval(),
                         dictionnaire, jetons.pad_token_id]
            fichiers[:] = [dossier]
        extracteur, modele, dictionnaire, blanc = charge
        audio = lire_son(chemin_son)  # les prises font moins de 30 s : un seul morceau
        with torch.inference_mode():
            entree = extracteur(audio, sampling_rate=16000, return_tensors="pt")
            logp = torch.log_softmax(modele(**entree).logits, dim=-1)[0].numpy()
        pas = len(audio) / 16000 / logp.shape[0]
        return _ranger(mots, placer(logp, pas, mots, dictionnaire, blanc), audio, accrocher=False)

    return {"nom": nom, "commercial": commercial, "sans": False, "caler": caler, "fichiers": lambda: fichiers,
            "licence": licence, "revision": revision}


def _whisper_silences():
    fichiers = []

    def caler(chemin_son, mots):
        from aligneur import transcrire
        from aligneur.calage import lire_son

        with tempfile.TemporaryDirectory() as d:
            wav = os.path.join(d, "son-16k.wav")  # la recherche des « euh » de la route ne lit que du WAV
            subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", chemin_son, "-ac", "1", "-ar", "16000", wav], check=True)
            with contextlib.redirect_stdout(sys.stderr):
                transcrits = transcrire.transcrire_fichier(wav, [])["mots"]
        fichiers[:] = [transcrire.DOSSIER_MODELES]
        return _ranger(mots, apparier(mots, transcrits), lire_son(chemin_son), accrocher=True)

    return {"nom": "whisper-silences", "commercial": True, "sans": True, "caler": caler, "fichiers": lambda: fichiers,
            "licence": "MIT (Whisper, faster-whisper ; relevé du 01/01/2027)"}


def adaptateurs():
    """{ nom, licence, commercial: True | False | None, sans, caler(chemin_son, mots), fichiers() }, et `revision`
    pour les modèles téléchargés par le banc."""
    return [
        _actuel(),
        _wav2vec2("bofenghuang", "bofenghuang/asr-wav2vec2-ctc-french", "46bbc5088ec8a5921a501a2458fe27c789be0167", False,
                  "poids Apache 2.0, données dont une en CC BY-NC-ND 4.0 : écarté par prudence (01/01/2027)"),
        _wav2vec2("jonatasgrosman", "jonatasgrosman/wav2vec2-large-xlsr-53-french", "7c79e105a6525d38e1e69f640b974b4a679723cc", None,
                  "poids Apache 2.0, données du modèle de départ non relues (01/01/2027)"),
        _whisper_silences(),
    ]


# --------------------------------------------------------------------------------------------------------------- mesure

def taille_mo(chemins):
    """Taille sur disque des poids (liens suivis, chaque fichier compté une fois)."""
    vus = set()
    for c in chemins:
        for racine, _, noms in os.walk(c) if os.path.isdir(c) else [(os.path.dirname(c), [], [os.path.basename(c)])]:
            vus.update(os.path.realpath(os.path.join(racine, n)) for n in noms)
    presents = [f for f in vus if os.path.isfile(f)]
    return round(sum(os.path.getsize(f) for f in presents) / 1e6, 1) if presents else None


def memoire_max_go():
    """Mémoire la plus haute du processus (Linux : ru_maxrss en Kio) ; None ailleurs."""
    try:
        import resource
    except ImportError:
        return None
    return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024 / 1e9, 2)


def mesurer(outil, dossier=PRISES_PAR_DEFAUT, passages=3):
    """Toutes les prises, `passages` fois. Le décalage est appris sur une prise sur deux et vérifié sur les autres.
    `mesure` compte tous les mots ; `mesurePlaces`, les seuls mots que l'outil a placés."""
    verites = sorted(glob.glob(os.path.join(dossier, "*.verite.json")))
    if not verites:
        raise ValueError("aucune prise")
    prises = []
    for chemin in verites:
        with open(chemin, encoding="utf-8") as f:
            v = json.load(f)
        prises.append((chemin[: -len(".verite.json")] + ".flac", v["mots"], v["dureeSec"]))

    t0 = time.perf_counter()
    outil["caler"](prises[0][0], [m["texte"] for m in prises[0][1]])  # chargement du modèle, hors du calcul compté
    chargement = time.perf_counter() - t0

    ecarts, places, calcul, stable = [None] * len(prises), [None] * len(prises), 0.0, True
    for passage in range(passages):
        for i, (son, vrais, duree) in enumerate(prises):
            mots = [m["texte"] for m in vrais]
            t0 = time.perf_counter()
            cales = outil["caler"](son, mots)
            calcul += time.perf_counter() - t0
            verifier_calage(cales, duree, attendus=len(mots))
            e = [(c["debutSec"] - v["debutSec"], c["finSec"] - v["finSec"]) for c, v in zip(cales, vrais)]
            p = [c.get("aligne") is not False for c in cales]
            stable = stable and (passage == 0 or (e, p) == (ecarts[i], places[i]))
            ecarts[i], places[i] = e, p

    appris = [e for prise in ecarts[0::2] for e in prise]
    verif = [e for prise in ecarts[1::2] for e in prise]
    decalage = apprendre_decalage(appris)
    minutes = passages * sum(p[2] for p in prises) / 60
    seuls = [[e for e, place in zip(ecarts[i], places[i]) if place] for i in range(len(prises))]
    par_prise = [{
        "prise": os.path.basename(son)[: -len(".flac")], "apprentissage": i % 2 == 0,
        "mots": len(places[i]), "motsNonPlaces": places[i].count(False),
        "mesure": resumer(retirer_decalage(ecarts[i], decalage)),
        "mesurePlaces": resumer(retirer_decalage(seuls[i], decalage)),
    } for i, (son, _, _) in enumerate(prises)]
    return {
        "nom": outil["nom"], "licence": outil["licence"], "commercial": outil["commercial"], "sans": outil["sans"],
        "prises": len(prises), "passages": passages, "identiqueAChaquePassage": stable,
        "sansDecalage": resumer(verif), "mesure": resumer(retirer_decalage(verif, decalage)),
        "mesurePlaces": resumer(retirer_decalage([e for prise in seuls[1::2] for e in prise], decalage)),
        "motsNonPlaces": sum(p["motsNonPlaces"] for p in par_prise), "parPrise": par_prise,
        "decalageDebutMs": round(decalage[0] * 1000, 3), "decalageFinMs": round(decalage[1] * 1000, 3),
        "calculSecParMin": round(calcul / minutes, 1), "chargementSec": round(chargement, 1),
        "memoireGo": memoire_max_go(), "tailleMo": taille_mo(outil["fichiers"]()),
    }


def tableau(resultats):
    """Le tableau Markdown du document, puis le détail par prise."""
    def n(x, f="{:.0f}"):
        return "non mesuré" if x is None else f.format(x)

    lignes = ["| Outil | Débuts méd. / p95 (ms) | Fins méd. / p95 (ms) | Débuts < 40 ms | Décalage début / fin (ms) "
              "| Calcul (s / min) | Mémoire (Go) | Disque (Mo) | Mots non placés | Débuts méd. / p95, mots placés (ms) "
              "| Débuts < 40 ms, mots placés |", "|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in resultats:
        m, mp = r.get("mesure") or {}, r.get("mesurePlaces") or {}
        part, part_places = m.get("partDebutsSous40ms"), mp.get("partDebutsSous40ms")
        lignes.append(
            f"| `{r['nom']}` | {n(m.get('debutMedianMs'))} / {n(m.get('debutP95Ms'))} | {n(m.get('finMedianMs'))} / "
            f"{n(m.get('finP95Ms'))} | {n(None if part is None else part * 100, '{:.0f} %')} | "
            f"{n(r.get('decalageDebutMs'))} / {n(r.get('decalageFinMs'))} | {n(r.get('calculSecParMin'))} | "
            f"{n(r.get('memoireGo'), '{:.2f}')} | {n(r.get('tailleMo'))} | {n(r.get('motsNonPlaces'))} | "
            f"{n(mp.get('debutMedianMs'))} / {n(mp.get('debutP95Ms'))} | "
            f"{n(None if part_places is None else part_places * 100, '{:.0f} %')} |")
    lignes += ["", "| Outil | Prise | Mots non placés | Débuts méd. (ms) | Débuts méd., mots placés (ms) |",
               "|---|---|---|---|---|"]
    for r in resultats:
        lignes += [f"| `{r['nom']}` | {p['prise']} | {p['motsNonPlaces']} / {p['mots']} | "
                   f"{n(p['mesure']['debutMedianMs'])} | {n(p['mesurePlaces']['debutMedianMs'])} |"
                   for p in r.get("parPrise", [])]
    return "\n".join(lignes)


def racine_du_depot():
    """Dossier contenant .git en remontant depuis ce fichier ; à défaut, deux niveaux au-dessus de etudes/."""
    d = ICI
    while True:
        if os.path.exists(os.path.join(d, ".git")):
            return d
        parent = os.path.dirname(d)
        if parent == d:
            return os.path.realpath(os.path.join(ICI, "..", ".."))
        d = parent


def sortie_dans_le_depot(sortie):
    racine, s = racine_du_depot(), os.path.realpath(sortie)
    return s == racine or s.startswith(racine + os.sep)


def principal(argv=None):
    p = argparse.ArgumentParser(prog="banc_calage", add_help=False, description=AIDE)
    p.add_argument("--prises", default=PRISES_PAR_DEFAUT)
    p.add_argument("--sortie", help="dossier HORS du dépôt pour les résultats")
    p.add_argument("--outil", choices=[a["nom"] for a in adaptateurs()], help="un seul outil, dans ce processus")
    p.add_argument("--passages", type=int, default=3)
    p.add_argument("--aide", "-h", "--help", action="store_true")
    a = p.parse_args(argv)
    if a.aide or not a.sortie:
        print(AIDE)
        return 0
    if sortie_dans_le_depot(a.sortie):
        print("Refus : --sortie doit être HORS du dépôt, ex. --sortie /tmp/banc", file=sys.stderr)
        return 2
    os.makedirs(a.sortie, exist_ok=True)

    def ecrire(nom, contenu):
        with open(os.path.join(a.sortie, nom), "w", encoding="utf-8") as f:
            f.write(contenu)

    if a.outil:
        outil = next(x for x in adaptateurs() if x["nom"] == a.outil)
        ecrire(f"{a.outil}.json", json.dumps(mesurer(outil, a.prises, a.passages), indent=2, ensure_ascii=False))
        return 0

    resultats = []
    for outil in adaptateurs():  # un processus par outil : la mémoire la plus haute est la sienne seule
        fichier = os.path.join(a.sortie, f"{outil['nom']}.json")
        with contextlib.suppress(FileNotFoundError):
            os.remove(fichier)
        subprocess.run([sys.executable, os.path.realpath(__file__), "--outil", outil["nom"], "--prises", a.prises,
                        "--sortie", a.sortie, "--passages", str(a.passages)], check=False)
        if os.path.exists(fichier):
            with open(fichier, encoding="utf-8") as f:
                resultats.append(json.load(f))
        else:  # modèle introuvable, bibliothèque absente… : la ligne reste « non mesuré »
            resultats.append({k: outil[k] for k in ("nom", "licence", "commercial", "sans")})
    decision = choisir(resultats)
    ecrire("banc_calage.json", json.dumps({"resultats": resultats, **decision}, indent=2, ensure_ascii=False))
    print(tableau(resultats))
    print(json.dumps(decision, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(principal())
