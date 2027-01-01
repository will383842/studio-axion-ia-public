"""Banc d'écoute des nettoyeurs de voix (B-15). ÉTUDE, hors production, gratuite.

Faut-il remplacer l'outil qui nettoie la voix ? Seulement si l'oreille entend la différence, à l'aveugle. Le témoin est le
nettoyage en service (`aligneur.son.debruiter_deepfilternet`) ; le candidat est DPDFNet, mélangé à la MÊME dose. Seconde
question, posée à part : l'ordre des filtres de la chaîne voix.
Importé par aucun module du service, aucune route, rien ne se lance à l'import ; les bibliothèques lourdes sont importées
dans les fonctions. La voix ne quitte pas la machine : seuls les poids sont téléchargés, à une révision figée.
Commandes et lecture : `docs/facecam/BANC-NETTOYAGE.md`. Ne jamais lancer sur le conteneur de production.
"""
import argparse
import base64
import glob
import importlib.util
import io
import json
import os
import random
import subprocess
import sys
import tempfile
import time
import wave

ICI = os.path.dirname(os.path.realpath(__file__))
sys.path.insert(0, ICI)                    # pour `banc_texte` et `banc_calage`
sys.path.insert(0, os.path.dirname(ICI))   # pour `aligneur`

from aligneur.son import CHAINE_VOIX, FREQUENCE  # noqa: E402
from banc_calage import PRISES_PAR_DEFAUT, sortie_dans_le_depot  # noqa: E402

OUTILS = ("deepfilternet", "dpdfnet")
TEMOIN, CANDIDAT = OUTILS
ORDRES = {"actuel": CHAINE_VOIX,
          "propose": "highpass=f=80:poles=2,deesser=i=0.35:m=0.5:f=0.5,"
                     "acompressor=threshold=-22dB:ratio=2.5:attack=8:release=160:makeup=2,"
                     "equalizer=f=4000:t=q:w=1.2:g=2.5"}
SUJETS = ("nettoyeurs", "ordre")
NOMS_PAQUETS = {"deepfilternet": ("df", "DeepFilterNet"), "dpdfnet": ("dpdfnet", "DPDFNet")}

# Poids de DPDFNet : dépôt et révision dont la licence a été lue (Apache 2.0). Une autre révision : arrêt.
DEPOT_POIDS = "Ceva-IP/DPDFNet"
REVISION_POIDS = "dd6818d0"
MODELE_DPDFNET = "dpdfnet2_48khz_hr"
FICHIER_POIDS = f"onnx/{MODELE_DPDFNET}.onnx"

CIBLE_ECOUTE_LUFS = -23.0
ECART_EGAUX_LU = 0.2
RETARD_MAX_SEC = 0.005
RECHERCHE_RETARD_SEC = 0.1
EXTRAITS_MAX = 10
EXTRAIT_SEC = 8.0
EXTRAIT_MIN_SEC = 3.0
EXTRAIT_MUET = 1e-3          # valeur efficace sous laquelle un extrait n'a rien à faire écouter
PREFERENCES_MIN = 7
CALCUL_MAX_SEC_PAR_MIN = 60.0
REPONSES = ("A", "B", "P")
AIDE = "Banc d'écoute des nettoyeurs de voix (hors production, gratuit). Exemple : python etudes/banc_nettoyage.py --sortie /tmp/banc"


class Refus(RuntimeError):
    """Raison écrite par ce banc, sans nom de fichier : elle peut être affichée telle quelle."""


# ---------------------------------------------------------------------------------------------------------------- règle

def paires(extraits: list[str], graine: int) -> list[dict]:
    """{ extrait, a, b } : le côté du nouveau est tiré au sort, extrait par extrait."""
    sort = random.Random(graine)
    resultat = []
    for extrait in extraits:
        a, b = ("nouveau", "temoin") if sort.random() < 0.5 else ("temoin", "nouveau")
        resultat.append({"extrait": extrait, "a": a, "b": b})
    return resultat


def verdict(reponses: list[str], cle: list[dict]) -> dict:
    """{ nouveau, temoin, pareil, suite }. « Pareil » compte pour le témoin : on ne change pas d'outil pour rien."""
    if len(reponses) != len(cle) or any(r not in REPONSES for r in reponses):
        raise ValueError(f"il faut {len(cle)} réponses, chacune A, B ou P (pareil)")
    comptes = {"nouveau": 0, "temoin": 0, "pareil": 0}
    for lettre, paire in zip(reponses, cle):
        comptes["pareil" if lettre == "P" else paire[lettre.lower()]] += 1
    temps = [p["tempsParMin"] for p in cle if "tempsParMin" in p]
    raison = None
    if len(cle) < EXTRAITS_MAX:  # « 7 sur 10 » : sous dix extraits, la règle ne tranche pas
        raison = f"{len(cle)} extraits, il en faut {EXTRAITS_MAX}"
    elif comptes["nouveau"] < PREFERENCES_MIN:
        raison = f"préféré {comptes['nouveau']} fois, il en faut {PREFERENCES_MIN}"
    elif temps and any(t is None for t in temps):
        raison = "temps de calcul non mesuré"
    elif temps and max(temps) > CALCUL_MAX_SEC_PAR_MIN:
        raison = f"trop lent : {max(temps):.0f} s par minute de son, {CALCUL_MAX_SEC_PAR_MIN:.0f} au plus"
    return {**comptes, "suite": "garder" if raison else "remplacer", **({"raison": raison} if raison else {})}


def revision_entiere(empreintes: list[str]) -> str:
    """L'empreinte entière de la révision figée ; absente du dépôt des poids : arrêt."""
    for empreinte in empreintes:
        if empreinte.startswith(REVISION_POIDS):
            return empreinte
    raise Refus(f"révision {REVISION_POIDS} des poids introuvable : aucune autre n'est prise")


# ------------------------------------------------------------------------------------------------------------------ son

def _octets_wav(signal) -> bytes:
    import numpy as np

    tampon = io.BytesIO()
    with wave.open(tampon, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(FREQUENCE)
        f.writeframes((np.clip(signal, -1.0, 1.0) * 32767).astype("<i2").tobytes())
    return tampon.getvalue()


def _niveau(signal) -> float:
    """Niveau intégré (LUFS) du son, mesuré par FFmpeg."""
    from aligneur.son import ecrire_wav, mesurer_ebur128

    with tempfile.TemporaryDirectory() as d:
        lufs = mesurer_ebur128(ecrire_wav(os.path.join(d, "x.wav"), signal))["lufs"]
    if lufs is None:
        raise Refus("niveau sonore impossible à mesurer")
    return lufs


def niveler(signal, cible_lufs: float = CIBLE_ECOUTE_LUFS):
    """Un gain seul, jamais de compression : à l'écoute, le plus fort paraît toujours le meilleur."""
    import numpy as np

    return (np.asarray(signal, dtype=np.float32) * 10 ** ((cible_lufs - _niveau(signal)) / 20)).astype(np.float32)


def egaux(a, b) -> bool:
    return abs(_niveau(a) - _niveau(b)) <= ECART_EGAUX_LU + 1e-9


def retard_sec(propre, signal) -> float:
    """Décalage (s) du son nettoyé sur le son d'origine, par corrélation, cherché à 0,1 s près."""
    import numpy as np

    n = min(len(propre), len(signal), 30 * FREQUENCE)
    taille = 1 << (2 * n - 1).bit_length()
    c = np.fft.irfft(np.fft.rfft(propre[:n], taille) * np.conj(np.fft.rfft(signal[:n], taille)), taille)
    m = min(int(RECHERCHE_RETARD_SEC * FREQUENCE), n - 1)
    fenetre = np.concatenate([c[taille - m:], c[: m + 1]])
    return float(int(np.argmax(fenetre)) - m) / FREQUENCE


def defaut_de_calage(propre, signal) -> str | None:
    """Ce qui fait refuser un outil : un son plus court ou plus long, ou qui arrive en retard sur l'image."""
    if len(propre) != len(signal):
        return f"longueur différente ({len(propre) - len(signal):+d} échantillon(s))"
    d = retard_sec(propre, signal)
    if abs(d) > RETARD_MAX_SEC:
        return f"retard de {d * 1000:.0f} ms"
    return None


def installe(nom: str) -> bool:
    return importlib.util.find_spec(nom) is not None


def _poids_dpdfnet() -> str:
    from huggingface_hub import HfApi, snapshot_download

    revision = revision_entiere([c.commit_id for c in HfApi().list_repo_commits(DEPOT_POIDS)])
    return os.path.join(snapshot_download(DEPOT_POIDS, revision=revision, allow_patterns=[FICHIER_POIDS]), FICHIER_POIDS)


_chemin_poids = None


def preparer(outil: str) -> None:
    """Charge le modèle avant la mesure du temps."""
    global _chemin_poids
    if outil == CANDIDAT:
        _chemin_poids = _poids_dpdfnet()
    else:
        from aligneur.son import charger_deepfilternet

        charger_deepfilternet()


def nettoyer(outil: str, signal, dose: float):
    """Le son nettoyé, à la dose donnée."""
    if outil == TEMOIN:
        from aligneur.son import debruiter_deepfilternet

        return debruiter_deepfilternet(signal, dose=dose)
    import dpdfnet

    from aligneur.son import melanger

    propre = dpdfnet.enhance(signal, FREQUENCE, model=MODELE_DPDFNET, onnx_path=_chemin_poids)
    defaut = defaut_de_calage(propre, signal)  # AVANT le mélange, qui rendrait la longueur d'origine
    if defaut:
        raise Refus(defaut)
    return melanger(propre, signal, dose)


def transcripteur():
    """Whisper `small` en local (celui du banc de mise en texte), ou None."""
    if not installe("faster_whisper"):
        return None
    from banc_texte import adaptateurs

    return lambda chemin: adaptateurs()[0]["transcrire"](chemin)["mots"]


def _erreurs(signal, attendus, transcrire) -> int | None:
    from aligneur.son import ecrire_wav
    from banc_texte import erreurs_de_mots

    try:
        with tempfile.TemporaryDirectory() as d:
            e = erreurs_de_mots(attendus, transcrire(ecrire_wav(os.path.join(d, "x.wav"), signal)))
    except Exception:  # noqa: BLE001 — modèle absent : la colonne reste « non mesuré »
        return None
    return e["remplaces"] + e["oublies"] + e["ajoutes"]


def _memoire_mo() -> float | None:
    try:
        import resource
    except ImportError:
        return None
    return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024 / 1e6, 1)


def _nettoyage_mesure(outil, signal, dose):
    """(son nettoyé, mesures sans les mots). Le son est refusé s'il n'est plus calé sur l'image."""
    import numpy as np

    from aligneur.son import _db, _pas

    t0 = time.perf_counter()
    propre = nettoyer(outil, signal, dose)
    calcul = time.perf_counter() - t0
    defaut = defaut_de_calage(propre, signal)
    if defaut:
        raise Refus(defaut)
    puissances = np.sort(np.mean(_pas(propre) ** 2, axis=1))
    faibles = puissances[: max(1, len(puissances) // 10)]
    return propre, {"fond_db": round(float(_db(np.mean(faibles))), 1), "erreurs_mots": None,
                    "temps_par_min": round(calcul / (len(signal) / FREQUENCE / 60), 2), "memoire_mo": _memoire_mo(),
                    "longueur_egale": True}


def mesurer(outil, signal, dose=None, attendus=None, transcrire=None) -> dict:
    """{ fond_db, erreurs_mots, temps_par_min, memoire_mo, longueur_egale }. `erreurs_mots` : erreurs APRÈS nettoyage
    moins erreurs AVANT ; None sans texte de référence ou sans modèle."""
    from aligneur.son import dose_nettoyage

    propre, mesures = _nettoyage_mesure(outil, signal, dose_nettoyage(signal)[0] if dose is None else dose)
    if attendus and transcrire:
        apres, avant = _erreurs(propre, attendus, transcrire), _erreurs(signal, attendus, transcrire)
        mesures["erreurs_mots"] = None if apres is None or avant is None else apres - avant
    return mesures


# -------------------------------------------------------------------------------------------------------------- extraits

def extraits_de(prises: list[dict], sujet: str) -> list[tuple[int, int, int]]:
    """(rang de la prise, début, fin) en échantillons : dix au plus, de 8 s au plus, pris à tour de rôle dans les prises.
    Dose 0 : le nettoyage ne touche pas la prise, il n'y a rien à comparer entre les deux outils."""
    import numpy as np

    files = []
    for i, prise in enumerate(prises):
        if sujet == "nettoyeurs" and not prise["dose"]:
            continue
        x, pas = prise["signal"], int(EXTRAIT_SEC * FREQUENCE)
        fenetres = [(i, a, min(a + pas, len(x))) for a in range(0, len(x), pas)]
        files.append([(p, a, b) for p, a, b in fenetres
                      if b - a >= EXTRAIT_MIN_SEC * FREQUENCE and float(np.sqrt(np.mean(x[a:b] ** 2))) >= EXTRAIT_MUET])
    choisis = []
    while any(files) and len(choisis) < EXTRAITS_MAX:
        for f in files:
            if f and len(choisis) < EXTRAITS_MAX:
                choisis.append(f.pop(0))
    return choisis


def _filtrer(signal, chaine: str):
    import numpy as np

    from aligneur.media import executer

    brut = ["-f", "f32le", "-ar", str(FREQUENCE), "-ac", "1"]
    r = executer(["ffmpeg", "-v", "error", "-nostdin", *brut, "-i", "pipe:0", "-af", chaine, *brut, "pipe:1"],
                 entree=np.asarray(signal, dtype=np.float32).tobytes())
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def page(sons: list[tuple]) -> str:
    """Une page seule, sons dedans, aucun réseau. Ni nom d'outil, ni durée, ni poids : rien qui trahisse A ou B."""
    def adresse(x):
        return "data:audio/wav;base64," + base64.b64encode(_octets_wav(x)).decode("ascii")

    blocs = []
    for n, (a, b) in enumerate(sons, 1):
        boutons = "".join(f'<label><input type="radio" name="q{n}" value="{v}" onchange="noter()">{t}</label> '
                          for v, t in (("A", "A"), ("B", "B"), ("P", "Pareil")))
        blocs.append(f'<fieldset><legend>Extrait {n}</legend>'
                     f'<button type="button" data-son="{adresse(a)}" onclick="jouer(this)">Écouter A</button> '
                     f'<button type="button" data-son="{adresse(b)}" onclick="jouer(this)">Écouter B</button> '
                     f'<p>Je préfère : {boutons}</p></fieldset>')
    return ("<!doctype html><html lang=\"fr\"><head><meta charset=\"utf-8\"><title>Écoute à l'aveugle</title>"
            "<style>body{font:18px sans-serif;max-width:40em;margin:auto;padding:1em}button{font:inherit;padding:.5em 1em}"
            "#lettres{font:28px monospace}</style></head><body><h1>Écoute à l'aveugle</h1>"
            "<p>Au casque, une seule fois. Pour chaque extrait, écoutez A puis B et choisissez.</p>"
            + "".join(blocs)
            + f"<p>À recopier (les {len(sons)} lettres) : <output id=\"lettres\"></output></p>"
            "<script>var enCours;function jouer(b){if(enCours)enCours.pause();enCours=new Audio(b.dataset.son);enCours.play()}"
            f"function noter(){{var l='';for(var i=1;i<={len(sons)};i++){{var c=document.querySelector('input[name=q'+i+']:checked');"
            "l+=c?c.value:'·'}document.getElementById('lettres').textContent=l}noter()</script></body></html>")


# ------------------------------------------------------------------------------------------------------------- parcours

def _prises(dossier: str) -> list[str]:
    chemins = sorted(glob.glob(os.path.join(dossier, "*.flac")) + glob.glob(os.path.join(dossier, "*.wav")))
    if not chemins:
        raise Refus("aucune prise (*.flac ou *.wav)")
    return chemins


def _attendus(chemin: str) -> list | None:
    verite = os.path.splitext(chemin)[0] + ".verite.json"
    if not os.path.isfile(verite):
        return None
    with open(verite, encoding="utf-8") as f:
        return json.load(f)["mots"]


def _ecrire(chemin: str, contenu: str) -> None:
    with open(chemin, "w", encoding="utf-8") as f:
        f.write(contenu)


def _processus_outil(outil: str, source: str, travail: str) -> int:
    """Un outil, toutes les prises, dans son propre processus : la mémoire la plus haute est la sienne seule."""
    import numpy as np

    from aligneur.son import dose_nettoyage, lire_son

    resultat = os.path.join(travail, f"{outil}.json")
    try:
        preparer(outil)
        traitees = []
        for i, chemin in enumerate(_prises(source)):
            signal = lire_son(chemin, FREQUENCE)
            dose = dose_nettoyage(signal)[0]
            if not dose:
                continue
            propre, mesures = _nettoyage_mesure(outil, signal, dose)
            np.save(os.path.join(travail, f"{outil}-{i}.npy"), propre)
            traitees.append((i, dose, signal, propre, mesures, _attendus(chemin)))
        # Les mots après tout le nettoyage : le modèle de transcription ne gonfle pas la mémoire relevée.
        transcrire = transcripteur()
        for _i, _dose, signal, propre, mesures, attendus in traitees:
            if attendus and transcrire:
                apres, avant = _erreurs(propre, attendus, transcrire), _erreurs(signal, attendus, transcrire)
                mesures["erreurs_mots"] = None if apres is None or avant is None else apres - avant
        _ecrire(resultat, json.dumps({"prises": [{"prise": i + 1, "dose": d, **m} for i, d, _s, _p, m, _a in traitees]}))
        return 0
    except Refus as erreur:
        _ecrire(resultat, json.dumps({"refus": str(erreur)}))
    except Exception as erreur:  # noqa: BLE001 — un message d'erreur peut porter un nom de fichier : seul son type sort
        _ecrire(resultat, json.dumps({"refus": f"échec ({type(erreur).__name__})"}))
    return 1


def _lancer(args: list[str]) -> int:
    return subprocess.run([sys.executable, os.path.realpath(__file__), *args], check=False).returncode


def _banc(source: str, sortie: str, sujet: str, graine: int) -> int:
    import numpy as np

    from aligneur.son import dose_nettoyage, lire_son

    prises = []
    for chemin in _prises(source):
        signal = lire_son(chemin, FREQUENCE)
        prises.append({"signal": signal, "dose": dose_nettoyage(signal)[0]})
    places = extraits_de(prises, sujet)
    if not places:
        raise Refus("aucun extrait à comparer : le nettoyage ne touche aucune de ces prises")

    mesures = {}
    with tempfile.TemporaryDirectory() as travail:
        for outil in OUTILS if sujet == "nettoyeurs" else (TEMOIN,):
            if not any(p["dose"] for p in prises):
                break
            _lancer(["--outil", outil, "--prises", source, "--travail", travail])
            resultat = os.path.join(travail, f"{outil}.json")
            if not os.path.isfile(resultat):
                raise Refus(f"{outil} : arrêté sans résultat")
            with open(resultat, encoding="utf-8") as f:
                r = json.load(f)
            if "refus" in r:
                raise Refus(f"{outil} refusé : {r['refus']}")
            mesures[outil] = r["prises"]
        nettoyes = {(outil, m["prise"] - 1): np.load(os.path.join(travail, f"{outil}-{m['prise'] - 1}.npy"))
                    for outil, liste in mesures.items() for m in liste}

    sort = paires([f"e{n}" for n in range(1, len(places) + 1)], graine)
    ordonnes = {}
    sons = []
    for (i, a, b), paire in zip(places, sort):
        if sujet == "nettoyeurs":
            deux = {"temoin": nettoyes[(TEMOIN, i)], "nouveau": nettoyes[(CANDIDAT, i)]}
        else:
            if i not in ordonnes:
                base = nettoyes.get((TEMOIN, i), prises[i]["signal"])
                ordonnes[i] = {"temoin": _filtrer(base, ORDRES["actuel"]), "nouveau": _filtrer(base, ORDRES["propose"])}
            deux = ordonnes[i]
        nivele = {nom: niveler(x[a:b]) for nom, x in deux.items()}
        crete = max(float(np.max(np.abs(x))) for x in nivele.values())
        if crete > 0.999:  # le même recul des deux côtés : ils restent au même niveau
            nivele = {nom: x * (0.999 / crete) for nom, x in nivele.items()}
        sons.append((nivele[paire["a"]], nivele[paire["b"]]))

    if sujet == "nettoyeurs":
        temps = [m["temps_par_min"] for m in mesures[CANDIDAT]]
        sort = [{**p, "tempsParMin": max(temps) if temps else None} for p in sort]
    os.makedirs(sortie, exist_ok=True)
    _ecrire(os.path.join(sortie, "page.html"), page(sons))
    _ecrire(os.path.join(sortie, "cle.json"), json.dumps({"sujet": sujet, "paires": sort}, indent=2))
    _ecrire(os.path.join(sortie, "banc_nettoyage.json"), json.dumps({
        "sujet": sujet, "modele": MODELE_DPDFNET, "revisionPoids": REVISION_POIDS, "outils": mesures,
        "extraits": [{"rang": n, "prise": i + 1, "debutSec": round(a / FREQUENCE, 2)} for n, (i, a, _b) in enumerate(places, 1)],
        "prisesSansNettoyage": [i + 1 for i, p in enumerate(prises) if not p["dose"]],
    }, indent=2, ensure_ascii=False))
    print(f"{len(places)} extrait(s) : ouvrir page.html au casque, puis --depouiller LETTRES --cle cle.json")
    return 0


def principal(argv=None) -> int:
    p = argparse.ArgumentParser(prog="banc_nettoyage", add_help=False, description=AIDE)
    p.add_argument("--prises", default=PRISES_PAR_DEFAUT)
    p.add_argument("--prises-privees", help="dossier HORS du dépôt (*.flac ou *.wav) : seuls des rangs et des chiffres sortent")
    p.add_argument("--sortie", help="dossier HORS du dépôt pour la page, la clé et le rapport")
    p.add_argument("--sujet", choices=SUJETS, default=SUJETS[0])
    p.add_argument("--graine", type=int, help="pour refaire le même tirage ; absente : tirée au sort")
    p.add_argument("--depouiller", metavar="LETTRES")
    p.add_argument("--cle", help="le cle.json écrit à côté de la page")
    p.add_argument("--outil", choices=OUTILS, help=argparse.SUPPRESS)
    p.add_argument("--travail", help=argparse.SUPPRESS)
    p.add_argument("--aide", "-h", "--help", action="store_true")
    a = p.parse_args(argv)

    if a.outil and a.travail:
        return _processus_outil(a.outil, a.prises, a.travail)
    if a.depouiller is not None:
        if not a.cle:
            print("Il faut --cle cle.json", file=sys.stderr)
            return 2
        with open(a.cle, encoding="utf-8") as f:
            cle = json.load(f)
        try:
            r = verdict(list(a.depouiller.strip().upper()), cle["paires"])
        except ValueError as erreur:
            print(f"Refus : {erreur}", file=sys.stderr)
            return 2
        print(json.dumps({"sujet": cle["sujet"], **r}, indent=2, ensure_ascii=False))
        return 0
    if a.aide or not a.sortie:
        print(AIDE)
        return 0
    if sortie_dans_le_depot(a.sortie):
        print("Refus : --sortie doit être HORS du dépôt, ex. --sortie /tmp/banc", file=sys.stderr)
        return 2
    if a.prises_privees and sortie_dans_le_depot(a.prises_privees):
        print("Refus : --prises-privees doit être HORS du dépôt", file=sys.stderr)
        return 2
    for outil in OUTILS if a.sujet == "nettoyeurs" else (TEMOIN,):
        paquet, nom = NOMS_PAQUETS[outil]
        if not installe(paquet):
            print(f"{nom} n'est pas installé (voir docs/facecam/BANC-NETTOYAGE.md, « Installer »)", file=sys.stderr)
            return 2
    graine = a.graine if a.graine is not None else random.SystemRandom().randrange(1 << 30)
    try:
        return _banc(a.prises_privees or a.prises, a.sortie, a.sujet, graine)
    except Refus as erreur:
        print(str(erreur), file=sys.stderr)
        return 1
    except Exception as erreur:  # noqa: BLE001
        if not a.prises_privees:
            raise
        print(f"échec ({type(erreur).__name__})", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(principal())
