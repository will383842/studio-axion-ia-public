# Banc des coupes (fiche B-01)

Dire par des chiffres si une coupe est bonne : 12 prises de synthèse dont chaque mot a un instant connu, et un outil qui note
les coupes. Outil hors production, sans réseau.

## Mesurer

    pnpm exec tsx outils/banc-coupes/mesurer.ts

Écrit `depart.json` (`{ "version": 1, "notes": NotePrise[] }`, triées par nom) et affiche le tableau. Deux lancements rendent
le même fichier. `noterPrise(verite, coupes)` est une fonction pure, réutilisable avec d'autres coupes (temps de la prise).

**Ce banc juge les coupes, pas la mise en texte** : les mots donnés à `calculerCoupes` viennent de la vérité (vidéo libre,
sans texte validé, sans ponctuation, réglages par défaut). Si le moteur de coupes change, refaire `depart.json`.

## Règles de note

Tolérance des bords : 0,08 s. Les coupes qui se touchent n'en font qu'une.

- Mot rogné : une coupe entame un mot voulu de plus de 0,08 s sans le retirer en entier.
- Retiré à tort : mot voulu couvert en entier, à 0,08 s près de chaque bord (et au moins à moitié, pour les mots très courts).
- « Euh » retiré : au moins 80 % de sa durée est coupée.
- Reprise bonne : toutes les versions ratées sont retirées et la version gardée ne l'est pas.
- Blanc traité : un blanc de plus de 0,6 s touché par au moins une coupe.

Dans la vérité, `silences` liste les intervalles sans mot d'au moins 0,15 s ; `reprises` donne des indices de `mots`,
bornes comprises.

## Les cas

| Prise | Contenu |
|---|---|
| cas-01 | « euh » long, moyen et court, blancs longs |
| cas-02 | « euh » collé aux mots |
| cas-03 | phrases recommencées une fois (2 essais) |
| cas-04 | phrase recommencée deux fois (3 essais) |
| cas-05 | reprises partielles : seule la fin de la phrase est redite |
| cas-06 | « vous vous », « nous nous », « très très » voulus |
| cas-07 | « vous attendez » et « Ben » voulus |
| cas-08 | respirations, fins de mot douces en « s » et en « f » |
| cas-09 | prise faible |
| cas-10 | rue : grondement et passages de voitures |
| cas-11 | saturation |
| cas-12 | écho |

## Refabriquer les sons

    python3 outils/banc-coupes/fabriquer.py

Besoins : `espeak-ng` (1.51), `ffmpeg`, Python 3 avec `numpy`. Graine fixe. Les sons (FLAC mono, 16 kHz, 16 bits) et les
vérités sont écrits dans `tests/fixtures/banc-coupes/`. Avec d'autres versions de ces programmes, les octets peuvent différer.

## Voix et licence

- Voix : eSpeak NG, `fr-fr`, synthèse par formants. Aucun clonage, aucune voix d'une personne. Les voix MBROLA et les voix
  Piper ne sont pas utilisées.
- Licence du programme et de ses données de voix : GPL, version 3 ou ultérieure (fichier `copyright` du paquet installé ;
  source : <https://github.com/espeak-ng/espeak-ng/blob/master/COPYING>). La voix `fr-fr` n'a pas de licence à part.
- Sons produits : la GPL-3, section 2, dit que la sortie d'un programme couvert n'est couverte que si, par son contenu, elle
  constitue elle-même une œuvre couverte (<https://www.gnu.org/licenses/gpl-3.0.html#section2>). Nous lisons qu'une phrase
  dite par le synthétiseur n'en est pas une, et que les sons peuvent être publiés. C'est notre lecture, pas un avis juridique.
- Texte lu le 01/01/2027, dans la copie installée avec le paquet (les liens n'ont pas été ouverts).
