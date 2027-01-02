"""Banc de mise en texte (B-03b). ÉTUDE, hors production, gratuite.

Un autre outil comprend-il mieux ce qui est dit que Whisper `small`, sans perdre les « euh » ni étouffer le serveur ?
Importé par aucun module du service, aucune route, rien ne se lance à l'import ; les bibliothèques lourdes sont importées
dans les fonctions. Entrées : les prises de synthèse de `tests/fixtures/banc-coupes/`, ou des prises gardées HORS du
dépôt. Sorties : des chiffres, écrits HORS du dépôt. Résultats et licences : `docs/facecam/BANC-TEXTE-CALAGE.md`.
Ne jamais lancer sur le conteneur de production.
"""
import argparse
import contextlib
import glob
import json
import os
import re
import statistics
import subprocess
import sys
import tempfile
import time

ICI = os.path.dirname(os.path.realpath(__file__))
sys.path.insert(0, ICI)                    # pour `banc_calage`
sys.path.insert(0, os.path.dirname(ICI))   # pour `aligneur`, importé dans les fonctions seulement

from banc_calage import (PRISES_PAR_DEFAUT, SEUIL_CALCUL_SEC_PAR_MIN, SEUIL_MEMOIRE_GO, _norme,  # noqa: E402
                         memoire_max_go, sortie_dans_le_depot, taille_mo, verifier_calage)

GAIN_MIN = 1 / 3  # « au moins un tiers d'erreurs en moins » que le témoin
TEMOIN = "whisper-small"
EUH_TOLERANCE_SEC = 0.3
EUH = re.compile(r"e+u+h*|h+e+u+|h+u+m+|e+u+m+")  # famille de `aligneur.hesitations` : « euh », « heu », « hum »
AIDE = "Banc de mise en texte (hors production, gratuit). Exemple : python etudes/banc_texte.py --sortie /tmp/banc"


# ---------------------------------------------------------------------------------------------------------------- pur

def verifier_texte(mots, duree):
    """Même refus que `verifier_calage` : temps absents, décroissants ou hors du son (ValueError)."""
    return verifier_calage(mots, duree)


def _texte(m):
    return m if isinstance(m, str) else m.get("mot", m.get("texte", ""))


def _forme_comparee(m):
    """Sans accent, ponctuation ni majuscule ; les nombres en lettres."""
    from aligneur.texte import forme_dite

    return _norme(forme_dite(_texte(m)))


def _est_euh(m):
    return (not isinstance(m, str) and m.get("role") == "euh") or bool(EUH.fullmatch(_norme(_texte(m))))


def aligner_mots(attendus, entendus):
    """Paires (rang attendu | None, rang entendu | None) à la plus petite distance d'édition."""
    a, b = [_forme_comparee(m) for m in attendus], [_forme_comparee(m) for m in entendus]
    d = [[i + j if not i or not j else 0 for j in range(len(b) + 1)] for i in range(len(a) + 1)]
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            d[i][j] = min(d[i - 1][j - 1] + (a[i - 1] != b[j - 1]), d[i - 1][j] + 1, d[i][j - 1] + 1)
    paires, i, j = [], len(a), len(b)
    while i or j:
        if i and j and d[i][j] == d[i - 1][j - 1] + (a[i - 1] != b[j - 1]):
            i, j = i - 1, j - 1
            paires.append((i, j))
        elif i and d[i][j] == d[i - 1][j] + 1:
            i -= 1
            paires.append((i, None))
        else:
            j -= 1
            paires.append((None, j))
    return paires[::-1]


def _sans_euh(mots):
    return [m for m in mots if not _est_euh(m) and _forme_comparee(m)]


def _taux(e):
    return (e["remplaces"] + e["oublies"] + e["ajoutes"]) / e["attendus"] if e["attendus"] else 0.0


def erreurs_de_mots(attendus, entendus):
    """{ attendus, remplaces, oublies, ajoutes, taux }. Les « euh » sont comptés à part (`euh_entendus`)."""
    a, b = _sans_euh(attendus), _sans_euh(entendus)
    paires = aligner_mots(a, b)
    e = {
        "attendus": len(a),
        "remplaces": sum(1 for i, j in paires if i is not None and j is not None
                         and _forme_comparee(a[i]) != _forme_comparee(b[j])),
        "oublies": sum(1 for _, j in paires if j is None),
        "ajoutes": sum(1 for i, _ in paires if i is None),
    }
    return {**e, "taux": _taux(e)}


def euh_entendus(attendus, entendus):
    """{ attendus, trouves, inventes, par: { modele, acoustique } } : un « euh » est trouvé si un « euh » entendu
    commence à 0,3 s près de celui de la vérité."""
    vrais = [m for m in attendus if _est_euh(m)]
    libres = [m for m in entendus if _est_euh(m)]
    par = {"modele": 0, "acoustique": 0}
    for v in vrais:
        proches = [(abs(m["debutSec"] - v["debutSec"]), k) for k, m in enumerate(libres)]
        proches = [p for p in proches if p[0] <= EUH_TOLERANCE_SEC + 1e-9]
        if proches:
            m = libres.pop(min(proches)[1])
            par["acoustique" if m.get("source") == "acoustique" else "modele"] += 1
    return {"attendus": len(vrais), "trouves": sum(par.values()), "inventes": len(libres), "par": par}


def _defaut(r, temoin):
    """Ce qui empêche de préférer cet outil au témoin, ou None."""
    if r["commercial"] is not True:
        return "licence sans usage commercial" if r["commercial"] is False else "licence commerciale pas claire"
    if not r.get("mesure"):
        return "non mesuré"
    if r.get("memoireGo") is None or r["memoireGo"] > SEUIL_MEMOIRE_GO:
        return f"mémoire au-dessus de {SEUIL_MEMOIRE_GO} Go (ou non relevée)"
    if r.get("calculSecParMin") is None or r["calculSecParMin"] > SEUIL_CALCUL_SEC_PAR_MIN:
        return f"calcul au-dessus de {SEUIL_CALCUL_SEC_PAR_MIN:.0f} s par minute de son (ou non relevé)"
    if not temoin or not temoin.get("mesure"):
        return "témoin non mesuré : rien à comparer"
    taux, reference = r["mesure"]["taux"], temoin["mesure"]["taux"]
    if not (taux < reference and taux <= reference * (1 - GAIN_MIN) + 1e-9):
        return "pas un tiers d'erreurs en moins que le témoin"
    if r["mesure"]["euh"]["trouves"] < temoin["mesure"]["euh"]["trouves"]:
        return "moins de « euh » trouvés que le témoin"
    return None


def choisir(resultats):
    """{ choix, secours, ecartes }. Sans gagnant, le témoin reste : c'est une bonne réponse. Secours : toujours lui."""
    temoin = next((r for r in resultats if r["nom"] == TEMOIN), None)
    bons = sorted((r for r in resultats if r["nom"] != TEMOIN and _defaut(r, temoin) is None),
                  key=lambda r: (r["mesure"]["taux"], r["calculSecParMin"]))
    choix = bons[0]["nom"] if bons else TEMOIN
    ecartes = []
    for r in resultats:
        if r["nom"] != choix:
            raison = None if r["nom"] == TEMOIN else _defaut(r, temoin)
            ecartes.append({"nom": r["nom"], "raison": raison or f"moins bon que {choix}"})
    return {"choix": choix, "secours": TEMOIN, "ecartes": ecartes}


# ---------------------------------------------------------------------------------------------------------- adaptateurs

def _adaptateur(nom, depot_modele, revision, commercial, licence, transcrire, fichiers):
    def garde(chemin_son):
        if revision is None:
            raise RuntimeError(f"{nom} : révision à fixer")
        return transcrire(chemin_son)

    return {"nom": nom, "depot": depot_modele, "revision": revision, "commercial": commercial, "licence": licence,
            "temoin": nom == TEMOIN, "transcrire": garde, "fichiers": lambda: fichiers}


@contextlib.contextmanager
def _wav_16k(chemin_son):
    """Le son en WAV 16 kHz mono, effacé après : la recherche des « euh » de la route ne lit que du WAV."""
    with tempfile.TemporaryDirectory() as d:
        wav = os.path.join(d, "son-16k.wav")
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", chemin_son, "-ac", "1", "-ar", "16000", wav],
                       check=True)
        yield wav


def _whisper(nom, depot_modele, revision):
    """La transcription de la route telle qu'elle est (même invite, mêmes options, même recherche des « euh »)."""
    fichiers = []

    def transcrire(chemin_son):
        if not fichiers:
            from huggingface_hub import snapshot_download

            fichiers.append(snapshot_download(depot_modele, revision=revision))
        os.environ["STUDIO_WHISPER_MODELE"] = fichiers[0]  # AVANT d'importer la route, qui le lit au chargement
        from aligneur import transcrire as route

        with _wav_16k(chemin_son) as wav:
            with contextlib.redirect_stdout(sys.stderr):
                return {"mots": route.transcrire_fichier(wav, [])["mots"]}

    return _adaptateur(nom, depot_modele, revision, True, "MIT (relevé du 01/01/2027)", transcrire, fichiers)


def _cohere(revision=None):
    """Appel écrit d'après le code de `transformers` 5.27.1 (`models/cohere_asr_v2`, paquet PyPI), jamais essayé sur le
    modèle : sa fiche et sa révision restent à lire. Sans révision, l'outil refuse de charger."""
    depot_modele = "CohereLabs/cohere-transcribe-2.0-nano"
    fichiers, charge = [], []

    def transcrire(chemin_son):
        from transformers import CohereAsrV2ForConditionalGeneration, CohereAsrV2Processor

        from aligneur import hesitations
        from aligneur import transcrire as route

        if not charge:
            from huggingface_hub import snapshot_download

            fichiers.append(snapshot_download(depot_modele, revision=revision))
            charge.extend((CohereAsrV2Processor.from_pretrained(fichiers[0]),
                           CohereAsrV2ForConditionalGeneration.from_pretrained(fichiers[0])))
        processeur, modele = charge
        with _wav_16k(chemin_son) as wav, contextlib.redirect_stdout(sys.stderr):
            son = route.lire_son_16k(wav)
            if son is None:
                raise RuntimeError("son illisible")
            # « verbatim » garde les « euh » et les répétitions ; « clean » les enlèverait.
            entrees = processeur.apply_transcription_request(son, language="fr", transcript_mode="verbatim")
            entrees = entrees.to(modele.device, dtype=modele.dtype)
            sorties = modele.generate(**entrees, return_alignment_logits=True, max_new_tokens=1024)
            textes = processeur.decode(sorties.sequences, skip_special_tokens=True)
            cale = processeur.align_word_timestamps(
                textes, sorties.alignment_logits, entrees["attention_mask"], language="fr",
                audio_chunk_index=entrees.get("audio_chunk_index"))[0]
            if cale["unaligned_words"]:
                raise RuntimeError(f"{len(cale['unaligned_words'])} mot(s) sans heure : mesure arrêtée")
            mots = [{"mot": c["text"], "debutSec": float(c["timestamp"][0]), "finSec": float(c["timestamp"][1])}
                    for c in cale["chunks"]]
            # Même recherche des « euh » dans le son que la route, pour comparer à armes égales.
            mots, _ = hesitations.avec_pauses_remplies(son, 16000, mots)
        return {"mots": mots}

    return _adaptateur("cohere-transcribe-nano", depot_modele, revision, None,
                       "code et poids dits libres, données d'apprentissage non lues à la source (01/01/2027)",
                       transcrire, fichiers)


def adaptateurs():
    """{ nom, licence, commercial, temoin, revision, transcrire(chemin_son) -> { mots }, fichiers() }."""
    return [
        _whisper(TEMOIN, "Systran/faster-whisper-small", "536b0662742c02347bc0e980a01041f333bce120"),
        # Empreintes entières non relevées (hébergeur hors du réseau de la session) : à fixer avant de mesurer.
        _whisper("whisper-medium", "Systran/faster-whisper-medium", None),
        _whisper("whisper-large-v3-turbo", "dropbox-dash/faster-whisper-large-v3-turbo", None),
        _cohere(),
    ]


# --------------------------------------------------------------------------------------------------------------- mesure

def _additionner(parts):
    somme = {k: sum(p[k] for p in parts) for k in ("attendus", "remplaces", "oublies", "ajoutes")}
    euh = {k: sum(p["euh"][k] for p in parts) for k in ("attendus", "trouves", "inventes")}
    euh["par"] = {k: sum(p["euh"]["par"][k] for p in parts) for k in ("modele", "acoustique")}
    return {**somme, "taux": _taux(somme), "euh": euh}


def _decalages(vrais, entendus):
    """Écart absolu (s) du début des mots bien compris. Repère seulement : le calage a son propre banc."""
    a, b = _sans_euh(vrais), _sans_euh(entendus)
    return [abs(b[j]["debutSec"] - a[i]["debutSec"]) for i, j in aligner_mots(a, b)
            if i is not None and j is not None and _forme_comparee(a[i]) == _forme_comparee(b[j])]


def mesurer(outil, dossier=PRISES_PAR_DEFAUT, passages=3, privees=False):
    """Toutes les prises, `passages` fois ; les erreurs sont celles du premier passage. Prises privées : chaque prise
    n'est désignée que par son rang, et aucun mot ne sort d'ici."""
    verites = sorted(glob.glob(os.path.join(dossier, "*.verite.json")))
    if not verites:
        raise ValueError("aucune prise")
    prises = []
    for chemin in verites:
        with open(chemin, encoding="utf-8") as f:
            v = json.load(f)
        prises.append((chemin[: -len(".verite.json")] + ".flac", v["mots"], v["dureeSec"]))

    t0 = time.perf_counter()
    outil["transcrire"](prises[0][0])  # chargement du modèle, hors du calcul compté
    chargement = time.perf_counter() - t0

    premiers, calcul, stable = [None] * len(prises), 0.0, True
    for passage in range(passages):
        for i, (son, _, duree) in enumerate(prises):
            t0 = time.perf_counter()
            mots = outil["transcrire"](son)["mots"]
            calcul += time.perf_counter() - t0
            verifier_texte(mots, duree)
            if passage == 0:
                premiers[i] = mots
            stable = stable and mots == premiers[i]

    par_prise = [{
        "prise": i + 1 if privees else os.path.basename(son)[: -len(".flac")],
        "mesure": {**erreurs_de_mots(vrais, premiers[i]), "euh": euh_entendus(vrais, premiers[i])},
    } for i, (son, vrais, _) in enumerate(prises)]
    decalages = [d for i, (_, vrais, _d) in enumerate(prises) for d in _decalages(vrais, premiers[i])]
    return {
        **{k: outil[k] for k in ("nom", "licence", "commercial", "temoin", "revision")},
        "prises": len(prises), "passages": passages, "identiqueAChaquePassage": stable,
        "mesure": _additionner([p["mesure"] for p in par_prise]), "parPrise": par_prise,
        "decalageDebutMedianMs": round(statistics.median(decalages) * 1000, 3) if decalages else None,
        "calculSecParMin": round(calcul / (passages * sum(p[2] for p in prises) / 60), 1),
        "chargementSec": round(chargement, 1), "memoireGo": memoire_max_go(), "tailleMo": taille_mo(outil["fichiers"]()),
    }


def tableau(resultats):
    """Le tableau Markdown du document."""
    def n(x, f="{:.0f}"):
        return "non mesuré" if x is None else f.format(x)

    lignes = ["| Outil | Erreurs de mots | Remplacés / oubliés / ajoutés | « Euh » trouvés (modèle + son) | « Euh » inventés "
              "| Calcul (s / min) | Mémoire (Go) | Disque (Mo) | Décalage médian des débuts (ms) |",
              "|---|---|---|---|---|---|---|---|---|"]
    for r in resultats:
        m = r.get("mesure")
        if m:
            e = m["euh"]
            mots = (f"{m['taux'] * 100:.1f} % | {m['remplaces']} / {m['oublies']} / {m['ajoutes']} | "
                    f"{e['trouves']} / {e['attendus']} ({e['par']['modele']} + {e['par']['acoustique']}) | {e['inventes']}")
        else:
            mots = "non mesuré | non mesuré | non mesuré | non mesuré"
        lignes.append(f"| `{r['nom']}` | {mots} | {n(r.get('calculSecParMin'))} | {n(r.get('memoireGo'), '{:.2f}')} | "
                      f"{n(r.get('tailleMo'))} | {n(r.get('decalageDebutMedianMs'))} |")
    return "\n".join(lignes)


def principal(argv=None):
    p = argparse.ArgumentParser(prog="banc_texte", add_help=False, description=AIDE)
    p.add_argument("--prises", default=PRISES_PAR_DEFAUT)
    p.add_argument("--prises-privees", help="dossier HORS du dépôt (*.verite.json et *.flac) : seuls des chiffres sortent")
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
    if a.prises_privees and sortie_dans_le_depot(a.prises_privees):
        print("Refus : --prises-privees doit être HORS du dépôt", file=sys.stderr)
        return 2
    os.makedirs(a.sortie, exist_ok=True)

    def ecrire(nom, contenu):
        with open(os.path.join(a.sortie, nom), "w", encoding="utf-8") as f:
            f.write(contenu)

    if a.outil:
        outil = next(x for x in adaptateurs() if x["nom"] == a.outil)
        try:
            r = mesurer(outil, a.prises_privees or a.prises, a.passages, privees=bool(a.prises_privees))
        except Exception as erreur:
            if not a.prises_privees:
                raise
            # Un message d'erreur peut porter un nom de fichier privé : seul son type sort.
            print(f"{a.outil} : échec ({type(erreur).__name__})", file=sys.stderr)
            return 1
        ecrire(f"{a.outil}.json", json.dumps(r, indent=2, ensure_ascii=False))
        return 0

    resultats = []
    source = ["--prises-privees", a.prises_privees] if a.prises_privees else ["--prises", a.prises]
    for outil in adaptateurs():  # un processus par outil : la mémoire la plus haute est la sienne seule
        fichier = os.path.join(a.sortie, f"{outil['nom']}.json")
        with contextlib.suppress(FileNotFoundError):
            os.remove(fichier)
        subprocess.run([sys.executable, os.path.realpath(__file__), "--outil", outil["nom"], *source,
                        "--sortie", a.sortie, "--passages", str(a.passages)], check=False)
        if os.path.exists(fichier):
            with open(fichier, encoding="utf-8") as f:
                resultats.append(json.load(f))
        else:  # modèle introuvable, révision à fixer… : la ligne reste « non mesuré »
            resultats.append({k: outil[k] for k in ("nom", "licence", "commercial", "temoin", "revision")})
    decision = choisir(resultats)
    ecrire("banc_texte.json", json.dumps({"resultats": resultats, **decision}, indent=2, ensure_ascii=False))
    print(tableau(resultats))
    print(json.dumps(decision, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(principal())
