# Banc du calage des mots et de la mise en texte

## Calage des mots (B-03a)

Banc : `studio-aligneur/etudes/banc_calage.py` (hors production). Témoin : le modèle en service,
`VOXPOPULI_ASR_BASE_10K_FR`.

### État au 01/01/2027

- **Aucune mesure n'est faite** : ni la session qui a écrit le banc, ni la tentative ci-dessous n'avaient accès aux
  poids des modèles (hébergeurs hors de leur réseau). La commande est plus bas.
- **Choix : aucun tant que les mesures manquent.**
- **Secours : `whisper-silences`** (temps de Whisper recalés sur les silences du son), licence claire, aucun modèle de
  plus. Sa précision reste à mesurer.
- **Si `whisper-silences` devient le choix, il n'y a pas de secours sous licence claire** : aucun des trois autres outils
  n'est permis aujourd'hui. Aucun secours n'est désigné dans ce cas ; le pilote tranchera pour B-04.
- **Le modèle en service ne permet pas l'usage commercial** (poids CC BY-NC 4.0). Il ne sert que de témoin.

### Tentative de mesure du 01/01/2027

Banc lancé en entier (12 prises, 3 passages demandés par outil), limité par cgroup à 2 cœurs et 6 Go, Python 3.11,
torch et torchaudio 2.8.0, transformers 4.56.2, faster-whisper 1.1.1, numpy 2.1.3. Les bibliothèques viennent de PyPI
(torch en variante `+cu128`, sans carte graphique, et non `+cpu` comme l'image : `download.pytorch.org` est refusé). Ce
n'est donc pas l'image de production. Aucun outil n'a pu charger son modèle : aucun poids téléchargé, aucun chiffre.
Les 30 essais `tests.test_banc_calage` passent.

Message du mandataire réseau, le même pour les quatre :
`Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)`

| Outil | Hôte refusé | Erreur rendue par le banc |
|---|---|---|
| `actuel-voxpopuli` | `download.pytorch.org` | `urllib.error.URLError` |
| `bofenghuang` | `huggingface.co` (révision `46bbc508…`) | `requests.exceptions.ProxyError` |
| `jonatasgrosman` | `huggingface.co` (révision `7c79e105…`) | `requests.exceptions.ProxyError` |
| `whisper-silences` | `huggingface.co` (`Systran/faster-whisper-small`, `revision/main`) | `LocalEntryNotFoundError` après le refus |

Pour mesurer : ouvrir ces deux hôtes (et ceux vers lesquels ils redirigent les fichiers) à la machine de mesure, ou
lancer la commande plus bas sur une machine qui y a accès.

Défaut à connaître : le banc fixe la révision des deux modèles wav2vec2 qu'il télécharge, mais pas celle de
`whisper-silences` (la transcription demande `main`). Avant de retenir un chiffre de cet outil, vérifier que la copie
téléchargée est bien `536b0662742c02347bc0e980a01041f333bce120`.

### Résultats

Débuts et fins : écart à la vérité, après retrait du décalage appris sur une prise sur deux et vérifié sur les autres.
Seuils : mémoire ≤ 4,5 Go ; ≤ 120 s de calcul par minute de son ; ≥ 95 % des débuts à moins de 40 ms.

Un mot **non placé** est un mot que l'outil n'a pas trouvé : son temps est pris entre ses voisins. Les premières colonnes
et le choix comptent tous les mots ; les deux dernières, les seuls mots placés.

| Outil | Débuts méd. / p95 (ms) | Fins méd. / p95 (ms) | Débuts < 40 ms | Décalage début / fin (ms) | Calcul (s / min) | Mémoire (Go) | Disque (Mo) | Mots non placés | Débuts méd. / p95, mots placés (ms) | Débuts < 40 ms, mots placés |
|---|---|---|---|---|---|---|---|---|---|---|
| `actuel-voxpopuli` | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré |
| `bofenghuang` | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré |
| `jonatasgrosman` | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré |
| `whisper-silences` | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré | non mesuré |

### Licences

Relevé du 01/01/2027. « Commercial » vaut `None` tant que code, poids et données ne sont pas tous clairs. Une exception,
`whisper-silences` : il est permis bien que ses données ne soient pas détaillées, parce que son auteur publie
expressément le code **et les poids** sous MIT (« Whisper's code and model weights are released under the MIT License »)
et qu'aucun jeu sans usage commercial n'y est nommé. Les données restent des sons d'Internet à la licence non dite : un
risque demeure. Ceci n'est pas un avis juridique.

| Outil | Version | Code | Poids | Données d'apprentissage | Commercial |
|---|---|---|---|---|---|
| `actuel-voxpopuli` | torchaudio 2.8.0 | BSD 2 clauses | CC BY-NC 4.0 | VoxPopuli : CC0, avec renvoi à l'avis légal du Parlement européen pour le son brut | `False` |
| `bofenghuang` | révision `46bbc5088ec8a5921a501a2458fe27c789be0167` | non relevée à part (chargé ici par `transformers`) | Apache 2.0 | dont Multilingual TEDx, publié en CC BY-NC-ND 4.0 | `False` (par prudence) |
| `jonatasgrosman` | révision `7c79e105a6525d38e1e69f640b974b4a679723cc` | dépôt d'entraînement : MIT | Apache 2.0 | Common Voice 6.1 ; modèle de départ XLSR-53 (MLS, Common Voice, BABEL : licences non lues) | `None` |
| `whisper-silences` | faster-whisper 1.1.1, Whisper `small` (copie `Systran/faster-whisper-small`, révision `536b0662742c02347bc0e980a01041f333bce120`) | MIT | MIT | 680 000 heures de sons d'Internet, licence non dite | `True` |

La copie `Systran/faster-whisper-small` est sous licence MIT selon le relevé. La route de transcription ne fixe pas
encore cette révision : elle télécharge `small` sans la nommer.

Pages, toutes au 01/01/2027 :

- torchaudio, poids VoxPopuli (relue par cette session) :
  <https://github.com/pytorch/audio/blob/6e1c7fe9ff6d82b8665d0a46d859d3357d2ebaaa/src/torchaudio/pipelines/_wav2vec2/impl.py#L1172-L1183>
- VoxPopuli : <https://github.com/facebookresearch/voxpopuli/blob/f7a3bb98d664e1d031763ec4f7639c4a530c64e9/README.md#license>
- <https://huggingface.co/bofenghuang/asr-wav2vec2-ctc-french> et <https://openslr.org/100>
- <https://huggingface.co/jonatasgrosman/wav2vec2-large-xlsr-53-french> (poids : Apache 2.0) et licence MIT de son dépôt
  d'entraînement : <https://github.com/jonatasgrosman/wav2vec2-sprint/blob/eb0b8d647db1cf1aecc7a028fa0b96786d54e381/LICENSE>
- <https://huggingface.co/Systran/faster-whisper-small>
- <https://github.com/facebookresearch/fairseq/blob/3d262bb25690e4eb2e7d3c1309b1e9c406ca4b99/examples/wav2vec/README.md>
- <https://github.com/SYSTRAN/faster-whisper/blob/9e657b47cb71ed7aa32ce115ef0dca953ca39ae5/LICENSE>
- <https://github.com/openai/whisper/blob/86098128c0b4f24f0e2aa2994de830614b474227/README.md#license>

Hors la page de torchaudio, ces licences sont reprises du relevé des licences : la session du banc n'avait pas accès à
huggingface.co ni à openslr.org.

### Écartés

| Outil | Raison |
|---|---|
| `actuel-voxpopuli` | poids sans usage commercial |
| `bofenghuang` | une partie des données est sans usage commercial |
| `jonatasgrosman` | licence commerciale pas claire ; à mesurer quand même, au cas où les données de départ soient relues |
| `whisper-silences` | pas écarté : secours, non mesuré |

### Lancer la mesure (hors production)

Depuis la racine du dépôt, sur une machine qui a Docker et accès aux hébergeurs des modèles. **Jamais sur le conteneur
de production.**

    docker build -f deploiement/studio-aligneur/Dockerfile -t aligneur-banc .
    mkdir -p /tmp/banc
    docker run --rm --cpus 2 --memory 6g --user "$(id -u)" \
      -e HOME=/tmp -e PYTHONUSERBASE=/tmp/u -e HF_HOME=/tmp/hf \
      -v "$PWD":/depot:ro -v /tmp/banc:/sortie -w /depot/studio-aligneur aligneur-banc \
      sh -c 'pip install --user -q transformers==4.56.2 && python etudes/banc_calage.py --sortie /sortie'

`/tmp/banc/banc_calage.json` contient les chiffres (dont `motsNonPlaces`, `mesurePlaces` et `parPrise`), le choix, le
secours et les raisons ; le tableau ci-dessus est affiché à l'écran, suivi d'un détail par prise. Un outil qui ne se charge pas reste « non mesuré » et son erreur est affichée.

### Comment lire le banc

- 12 prises de synthèse (`tests/fixtures/banc-coupes/`), 3 passages par outil, un processus par outil.
- La voix est une synthèse par formants : elle compare les outils entre eux, elle ne dit pas la précision sur une voix
  humaine.
- « Sans décalage » : `latence=0.0`, `accrocher=False` pour le modèle en service (son supplément de fin de 0,18 s reste,
  le décalage appris le compense) ; temps CTC bruts pour les deux autres wav2vec2 ; `whisper-silences` garde son
  recalage sur les blancs, qui fait partie de l'outil. Les chiffres bruts sont dans le JSON (`sansDecalage`).
- `whisper-silences` appelle la transcription de la route telle qu'elle est, sans glossaire. Un mot du texte qu'elle
  n'écrit pas prend le temps entre ses voisins et compte dans les écarts.
- La mémoire est la plus haute du processus, chargement du modèle compris. Le chargement est hors du temps de calcul.

## Mise en texte (B-03b)
