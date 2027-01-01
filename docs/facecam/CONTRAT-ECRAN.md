# Contrat de l'écran « Face caméra »

Vaut pour cet écran seulement. Toute fiche d'écran cite ce contrat et garde `tests/facecam/contrat-ecran.test.ts` vert.

## Règles
- **Couleurs** : fond ivoire `#FAF8F3`, texte encre `#14100E`, sombre mocha `#2A2520`, orange `#B23F16` réservé aux actions. Manrope seule. Pas de bleu. Ne pas utiliser `.charte-publique` (pages publiques `/v/…`).
- **Marque** : « Axion-IA.com » toujours en entier. Aucun slogan sur un écran d'outil.
- **Tailles d'essai** : 390, 820 (portrait et paysage) et 1 280 px, sans défilement horizontal.
- **Lisibilité** : texte d'au moins 14 px ; contraste 4,5:1 (3:1 pour grands titres et contours). Zones à toucher d'au moins 44 px ; bouton principal 56 px ; contour de focus 3 px.
- **Clavier** : curseur avant/après aux flèches ; prompteur, espace = pause. Changements d'état annoncés aux lecteurs d'écran. Animations coupées si le système le demande (`prefers-reduced-motion`).
- **États** : chaque zone a ses quatre états (vide, chargement, erreur, succès). Une erreur dit quoi faire.
- **Poids** : lecteur, chat et avant/après chargés à la demande, place réservée pour éviter les sauts. Poids JavaScript mesuré avant et après, écrit dans la PR (repère : 75 Ko).
- **Mots** : « LUT » → « Couleurs » ; « Habillage » → « Titres et cartes » ; « Dosage » → « Animations ». « HDR », « Log », « ProRes » jamais seuls : toujours avec leur explication. « carte simple » interdit.
- **Coût réel** : seulement dans le compte rendu d'une vidéo finie ; précédé de « environ » ; en euros dès 1 euro, en centimes en dessous ; jamais avant ni pendant la fabrication. L'alerte de budget est sans montant et n'empêche jamais une vidéo.

## Ce que la garde contrôle
Les fichiers ou dossiers de `ECRANS_SUIVIS` (`tests/facecam/garde-contrat-ecran.ts`), et eux seuls : un composant réutilisé qui n'y figure pas n'est pas contrôlé. Les commentaires ne comptent pas.

- **Couleurs en dur** : seules les 4 valeurs de `COULEURS_ECRAN` passent, plus `transparent`, `current`, `currentColor` et `inherit`. Tout autre hexadécimal, `rgb()`, `hsl()`, `oklch()` ou couleur de palette (`blue-500`, `white`, `black`…) est refusé.
- **Jetons** : `JETONS_ADMIS` passent, `JETONS_REFUSES` sont refusés, dans `var(--nom)` comme dans les classes (`bg-nom`, `text-nom`…). Un autre `var(--nom)` n'est refusé que s'il sert de couleur.
- **Texte** : refusé `text-xs`, une taille arbitraire ou un `fontSize` sous 14 px.
- **Focus** : `outline-none` ou `outline: none` sans focus de remplacement.
- **Textes affichés** : mots interdits, « Axion-IA » sans « .com ». Un terme technique est tenu pour expliqué sous la forme « HDR (…) », « HDR : … » ou « … (HDR) ».
- **Images** : `alt` obligatoire.

## À cocher dans chaque PR d'écran (la garde ne le prouve pas)
- [ ] Orange réservé aux actions ; Manrope seule ; pas de bleu
- [ ] 390, 820 (portrait et paysage) et 1 280 px sans défilement horizontal
- [ ] Contraste réel 4,5:1 (3:1 grands titres et contours)
- [ ] Zones à toucher ≥ 44 px, bouton principal 56 px, focus visible de 3 px
- [ ] Flèches sur l'avant/après, espace sur le prompteur, états annoncés
- [ ] `prefers-reduced-motion` respecté
- [ ] Quatre états par zone ; chaque erreur dit quoi faire
- [ ] Chargement à la demande, place réservée, poids JavaScript avant et après écrit ici
- [ ] Aucun slogan
- [ ] Coût : compte rendu d'une vidéo finie seulement, jamais avant ni pendant
