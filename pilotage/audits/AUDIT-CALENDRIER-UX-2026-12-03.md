# Audit UX et fonctionnel — page /calendrier (3 décembre 2026)

Rapport seul : aucun fichier produit n'est modifié. Base auditée : `master` au commit `77bb2e5`.

Périmètre lu : `src/app/(studio)/calendrier/**` (page, actions, sous-routes), `src/components/calendrier/**`, les tests `tests/**calendrier**`.
Les quatre PR en cours (barre collante, haut de page allégé, marqueurs « Manqué » discrets et en-têtes en puces, bilan en cartes) ne sont pas refaites ici ; quand un constat tombe dans un de leurs fichiers, il est marqué **« après fusion des 4 PR »**.

Méthode : pour chaque élément interactif, on vérifie dans le code que le geste existe et est branché, que l'action serveur existe et revalide `/calendrier`, que l'adresse visée existe (route cherchée), les états chargement / erreur / vide, le clavier et l'ARIA. Les constats sont tirés du code ; ceux qui demandent une confirmation à l'écran le disent.

---

## 0. Résultat des tests du calendrier

Commande : `pnpm install` puis `pnpm vitest run` sur les 121 fichiers `tests/**calendrier**` (hors e2e Playwright).

**121 fichiers : 116 verts, 5 rouges. 1 986 tests : 1 980 verts, 6 rouges, plus 1 fichier qui ne se charge pas.**

| Test rouge | Cause constatée |
|---|---|
| `tests/calendrier-grille-rangees.test.tsx` › case attendue et vide : « Manque » avec icône ; jour passé : « Manqué » | Le test attend `bg-orange-doux` sur la case « Manque » ; le code rend `bg-ambre-doux` (`GrilleSemaine.tsx:468`). |
| `tests/calendrier-cablage-grille.test.tsx` › une case attendue vide est en orange avec texte et icône | Même cause (orange attendu, ambre rendu). |
| `tests/calendrier-cablage-grille.test.tsx` › pastille de mot à commenter en alerte quand le guide manque | Classe d'alerte attendue sur `data-pastille-mot="manquant"` absente (`CarteEntreeCalendrier.tsx` : `border-ambre bg-ambre-doux`). |
| `tests/calendrier/cal-13c-etat-grille.test.tsx` › un envoi refusé est « À corriger », pas « Programmé » (×2) | La page contient « Programmé » ailleurs que sur la carte : la légende « Repères » liste tous les états (`LegendeCalendrier.tsx:35-37`). Le test cherche le mot dans tout le bloc ordinateur. |
| `tests/calendrier/defauts-affichage-0a.test.tsx` › la colonne des libellés est assez large (152 px mini) | Le test attend `grid-cols-[minmax(152px,max-content)_…]` ; le code a `minmax(132px,176px)` (`GrilleSemaine.tsx:600`). |
| `tests/calendrier/cal-03b-media-branche.test.tsx` (fichier entier) | Le simulacre de `@/services/_commun` n'exporte pas `creerVerrou`, utilisé par `src/services/couts.ts:344`. |

Les cinq premiers touchent `GrilleSemaine.tsx`, pris par la PR 3 : les corriger **après fusion des 4 PR** (lot H).

---

## 1. Tableau des problèmes (classés par gravité)

Gravité : **bloquant** = un geste ne marche pas ou un chiffre est faux ; **important** = l'utilisateur se perd ou se trompe ; **mineur** = finition.

| # | Gravité | Fichier:ligne | Ce que voit l'utilisateur | Cause | Correctif proposé |
|---|---|---|---|---|---|
| 1 | bloquant | `src/components/calendrier/lire-reseaux.ts:11` | Un clic sur la pastille **Pinterest** (tous réseaux allumés) ne fait rien : Pinterest reste affiché. Impossible de masquer Pinterest seul. | `basculerReseau` rend `linkedin,instagram,facebook,tiktok`. `lireReseaux` reconnaît la liste des « 4 anciens réseaux » et la traduit en « tous » (5). | Garder la compatibilité seulement pour les liens anciens : un marqueur explicite (`?reseaux=tous`), ou ignorer la règle dès que l'adresse vient de la barre (ajouter `&v=2` dans `suiteReseaux`). Le plus simple : supprimer la règle des 4 anciens réseaux (les vieux liens montreront 4 réseaux au lieu de 5, sans gravité). Ajouter un test « éteindre Pinterest → 4 réseaux ». |
| 2 | bloquant | `src/components/calendrier/FicheRapatriees.tsx:31-35`, `VueJour.tsx:59`, `apercu-reseau.ts:393` | En **vue Jour**, les cartes d'image, de carrousel, d'infographie et d'épingle ne réagissent pas au clic : rien ne s'ouvre. | Lien de carte = `lienSource`, rempli seulement pour une vidéo (`/videos/{id}`). Le tiroir ne s'ouvre que pour les publications reprises du diffuseur (`onOuvrir={e.chezDiffuseur ? … : undefined}`). Les autres cartes sont des `<div role="group">`. | Ouvrir **toutes** les cartes dans le même tiroir `ApercuPublication` que la semaine (avec « Ouvrir la vidéo » quand il y a une vidéo). Brancher le vrai changement de date (voir n° 7), pas un `onChangerDate={() => undefined}`. |
| 3 | bloquant | `src/components/calendrier/PanneauAFaire.tsx:40` + `src/app/(studio)/calendrier/page.tsx:170` | Dans « À faire », un clic sur une publication autre qu'une vidéo mène à la vue Jour, où la carte ne s'ouvre pas (n° 2) : on ne trouve pas quoi corriger. | `href: e.lienSource ?? adresseVueJour(e.jour)`. | Une fois le n° 2 corrigé, mener à `…?vue=jour&date=J&ouvrir=<clé>`, et laisser la vue Jour ouvrir le tiroir sur cette clé. Ou ouvrir le tiroir directement depuis le panneau (composant client qui a déjà les entrées de la semaine). |
| 4 | bloquant | `src/app/(studio)/calendrier/page.tsx:316-322,351` + `GrilleMois.tsx:20-35` | En **vue Mois**, allumer ou éteindre une pastille de réseau change l'adresse mais **ni la grille ni le total ne changent**. YouTube n'y apparaît jamais, mais est compté dans « N publications ». | `VueMois` filtre avec `filtres` (sans `reseaux`) et n'envoie pas `reseaux` à `GrilleMois`, qui prend la liste par défaut (5 réseaux, sans YouTube). | Passer `reseaux={reseauxActifs}` (élargi à YouTube quand tout est allumé) à `GrilleMois`, et ajouter `reseaux` aux critères de `filtrerParTexte`. Calculer le total sur les mêmes entrées que la grille. **Après fusion des 4 PR** (page.tsx). |
| 5 | bloquant | `src/components/calendrier/AjouterEntree.tsx:90` | Formulaire « + Ajouter » : la question « 2. Quel type ? » (Vidéo, Carrousel, Infographie, Image) **n'est pas enregistrée**. | `typeContenu` n'est jamais envoyé à `ajouterEntree` ; `SaisieEntree` n'a pas de champ type (`actions/ajouter.ts:20-38`). | Ajouter `type` à `SaisieEntree`, le valider côté serveur et l'écrire sur le créneau. Sinon, retirer la question. |
| 6 | bloquant | `src/app/(studio)/calendrier/charger-plan.ts:44`, `PlanDuJour.tsx`, `actions/ajouter.ts:117` | Après « Ajouter », **rien n'apparaît dans la semaine**. En vue Jour, le bloc « Plan du jour » montre un identifiant technique (`manuel-…` ou un identifiant de vidéo) au lieu d'un titre. | L'ajout crée un *créneau* de plan, pas une *publication*. La grille et l'agenda ne lisent que `listerCalendrier` (publications). `PlanDuJour` affiche `titre: c.videoId ?? c.visuelId ?? c.id`. | (a) Montrer les créneaux « Proposée » dans la grille et l'agenda : cartes pointillées, état « Proposée », au jour et sur le réseau choisis. (b) Titre lisible : titre de la vidéo ou du visuel, sinon « Publication LinkedIn de 09:00 ». (c) Message de succès : « Ajouté. Vous le verrez dans la semaine, en pointillé. » À confirmer à l'écran. |
| 7 | important | `src/components/calendrier/VueAgenda.tsx:44,90-95` | **Téléphone** : dans le tiroir d'une publication, changer la date affiche « Pour changer la date, ouvrez la vue Semaine. » Or, sur téléphone, la vue Semaine **est** l'agenda : impasse. | `VueAgenda` est rendue sans `onChangerDate` (`page.tsx:232`). Seul `SemaineAvecApercu` sait déplacer. | Sortir la logique `changerDate` de `SemaineAvecApercu` (`ApercuPublication.tsx:384-450`) dans un crochet partagé (`useChangerDate`), et la brancher dans `VueAgenda` et dans la fiche de la vue Jour (n° 2). |
| 8 | important | `src/components/calendrier/ApercuPublication.tsx:454` | **Ordinateur** : la grille de la semaine n'a **aucun « + »**, les en-têtes de jour ne s'ouvrent pas et les cartes ne se glissent pas. Pourtant, semaine vide, la grille dit « Cliquez sur « + » dans un jour pour ajouter une publication » (`GrilleSemaine.tsx:587`). | `GrilleSemaine` est rendue sans `lienAjout`/`onAjouter`, sans `lienJour`/`onOuvrirJour` et sans `onDeplacer`. Tout existe dans la grille mais rien n'est branché. | Dans `SemaineAvecApercu` : passer `lienJour={(j) => adresseVueJour(j, suite)}` et `lienAjout={(j, r) => …?vue=jour&date=j&ajout=r}` (la vue Jour ouvre alors « Ajouter ce jour-là » avec le réseau coché). Passer `onDeplacer` branché sur le même crochet que le n° 7. Sans ça, corriger la phrase de la grille (après fusion). |
| 9 | important | `src/components/calendrier/GrilleSemaine.tsx:450,623-624` (+ `rangees-calendrier.ts:183-216`, `format-editorial.ts`) | Pinterest : l'en-tête de rangée « Épingles » affiche **31/28** ; le bilan affiche **31/29** ; l'en-tête du réseau dit **« manque 1 publication »** alors que 31 > 28. Incompréhensible. | Trois chiffres différents : la rangée Épingles (cible 28) ; le bilan du réseau = épingles 28 + infographies Pinterest 1 = 29, sans dire laquelle manque ; le manque du réseau = somme des manques par rangée (épingles 0 + infographies 1). Une rangée sans détail par format est écrite « N publication(s) » au lieu de nommer le format. En plus, 31 épingles ne comblent pas 1 infographie, ce qui est juste mais jamais expliqué. | (a) `texteManqueReseau` : nommer le format de chaque rangée (« manque 1 infographie »), jamais « publication ». (b) En-tête de réseau : pas de total agrégé de formats différents ; une puce par format (« Épingles 31/28 ✓ · Infographies 0/1 »). La PR 3 fait les puces ; vérifier ensuite qu'elle reprend ce libellé. (c) Bilan : même rendu par format, pas de « 31/29 » global, ou bien « 31 sur 29 dont 1 infographie manquante ». **Après fusion des 4 PR**. |
| 10 | important | `src/app/(studio)/calendrier/page.tsx:182-183,224-226` ; `BandeauAujourdhui.tsx:12-20` ; `GrilleMois.tsx:35` ; `rangees-calendrier.ts:56-57` | Les compteurs ne disent pas la même chose : « 33 publications » sous l'en-tête, 31 dans le bilan, un autre nombre dans « Aujourd'hui ». Le constat en production (« 25 vues · 0 ok · 33 publications ») vient de là : plusieurs comptes collés sans explication. | Quatre définitions de « publication » : la page compte tout sauf les essais (idées, manquées et refusées comprises) ; le bandeau Aujourd'hui exclut les idées seulement ; la vue Mois exclut les essais puis les idées ; le bilan et la grille utilisent la liste blanche `compte`. La chaîne exacte « vues · ok » n'existe pas sur `master` : elle vient sans doute d'une branche en cours. À revoir quand elle arrivera. | Une seule fonction `compte()` (déjà exportée par `rangees-calendrier.ts`) pour tous les compteurs du calendrier. Un seul compteur visible par période, avec un mot clair : « 31 publications prévues ». Jamais deux nombres collés sans unité ni « ok ». **Après fusion des 4 PR** (page, bandeau, bilan). |
| 11 | important | `src/components/calendrier/BarreFiltres.tsx:9` + `page.tsx:176` + `ApercuPublication.tsx:362` | Les publications **YouTube** sont visibles tant que les 5 réseaux sont allumés. Dès qu'on éteint un réseau, elles disparaissent, et aucune pastille YouTube ne permet de les retrouver. En vues Jour et Mois, elles ne sont jamais montrées (`VueJour` et `GrilleMois` utilisent la liste par défaut). | `RESEAUX_CALENDRIER` ne contient pas `youtube` ni `youtube-shorts`, alors que le bilan, la légende et les cibles les connaissent. | Ajouter une pastille YouTube (ou « YouTube et Shorts ») dans `RESEAUX_CALENDRIER` et dans `lireReseaux`. Vérifier les 3 vues. |
| 12 | important | `src/components/calendrier/EnTeteCalendrier.tsx` (barre) + `page.tsx:113,296` | « + Ajouter » n'ouvre pas de formulaire : il mène à la vue Jour **d'aujourd'hui**, où il faut encore cliquer « + Ajouter ce jour-là » puis choisir un réseau. Depuis la vue Jour d'un autre jour, « + Ajouter » ramène à aujourd'hui. | `lienAjouter = /calendrier?vue=jour&date=<aujourd'hui>`, commentaire « en attendant le formulaire ». | « + Ajouter » ouvre directement le formulaire dans un tiroir (`AjouterEntree` dans `TiroirAccessible`), avec la date de la période affichée (le jour affiché en vue Jour). **Après fusion des 4 PR** (en-tête et page). |
| 13 | important | `src/components/calendrier/AjouterDuJour.tsx:293-302` + `AjouterEntree.tsx:113-166` | Formulaire d'ajout **sans aucune mise en forme** (cases brutes, aucune classe), difficile au doigt. Le réseau est demandé deux fois (boutons radio de `AjouterDuJour`, puis cases « 1. Sur quels réseaux ? » avec tous les réseaux). Date écrite « Ajouter le 2026-12-03 ». | Formulaire jamais habillé ; deux composants empilés. | Habiller avec les classes du Studio (cases de 44 px, `fieldset` en cartes). Supprimer la question de `AjouterDuJour` (le formulaire la pose déjà, réseau prérempli). Date lisible (« jeudi 3 décembre »). |
| 14 | important | `src/components/calendrier/AjouterEntree.tsx:115,166` ; `PanneauAFaire.tsx` | Trois noms pour le même état : « Elle arrive « À valider » », puis « Ajouté en « Proposée » : à valider », et « À valider » dans le panneau À faire. | Libellés écrits à la main à chaque endroit. | Un seul mot, celui de la pastille de la carte (« Proposée »), et une phrase : « Ajoutée en Proposée : rien ne part sans votre validation. » |
| 15 | important | `src/components/calendrier/GrilleSemaine.tsx:173` ; `DupliquerEntree.tsx` | Message de la grille « ouvrez la publication et choisissez Dupliquer » : le bouton **Dupliquer n'existe pas** dans le tiroir. | `DupliquerEntree` n'est importé nulle part dans `src/` (seulement par les tests). | Ajouter `DupliquerEntree` au tiroir `ApercuPublication`, ou changer le message (après fusion). |
| 16 | important | `src/components/calendrier/VueAgenda.tsx:68` | Téléphone : à l'ouverture, la page **saute toute seule** vers le jour d'aujourd'hui, au-delà de l'en-tête, des filtres et de « À faire ». L'utilisateur ne voit pas le haut de page. | `scrollIntoView({ block: "start" })` au montage, sur la page entière. | Ne pas faire défiler la page ; au plus, mettre le focus sur le titre du jour sans défilement (`preventScroll`), ou un lien « Aller à aujourd'hui ». |
| 17 | important | `src/app/(studio)/calendrier/page.tsx:235-239` + `GrilleSemaine.tsx:583-590,690` | Semaine vide ou filtrée à vide sur ordinateur : **deux messages vides** l'un sous l'autre (« Semaine libre » / « Rien à afficher » de la page, puis « Rien de prévu… cliquez sur + » de la grille). Avec filtre, la grille dit « cliquez sur + » au lieu de « aucun résultat ». | La page et la grille gèrent chacune l'état vide ; `filtresActifs` n'est pas passé à la grille. | Un seul état vide : celui de la page. La grille ne rend pas son message quand la page en montre un (prop `sansMessageVide`). **Après fusion des 4 PR**. |
| 18 | important | `src/app/(studio)/calendrier/page.tsx:213` | Vue Semaine naviguée par flèches (`?semaine=3`), puis clic sur **Mois** : on revient au mois en cours, pas au mois de la semaine regardée. | Sans `?date=`, le lien « Mois » ne porte aucune date. | `mois: /calendrier?vue=mois&date=${lundiCle}${suite}`. **Après fusion des 4 PR**. |
| 19 | important | `src/components/calendrier/ApercuPublication.tsx:105-108,289-294` | Tiroir : jusqu'à 4 boutons de retrait différents selon les cas (« Retirer du calendrier », « Retirer la programmation », « Supprimer », « Retirer (repris) »). L'utilisateur ne sait pas lequel choisir. | Gestes empilés lot après lot. | Un seul bouton « Retirer… » qui ouvre un choix expliqué (« du calendrier seulement » / « aussi chez le diffuseur »), selon les cas permis. |
| 20 | important | `src/components/calendrier/BoutonValiderBrouillonsPinterest.tsx:51-60` + `page.tsx:220` | Le bouton « Valider les brouillons Pinterest (7 prochains jours) » est visible **toujours** : semaine passée, semaine lointaine, aucun brouillon. Il porte sur les 7 prochains jours, pas sur la semaine affichée. Résultat possible : « 0 épingle validée, 0 laissée. » | Aucun compte de brouillons passé au bouton. | Passer le nombre de brouillons Pinterest des 7 prochains jours ; masquer à 0 ; libellé « Valider 12 épingles en brouillon ». La PR 2 range le bouton : vérifier ensuite ce point. **Après fusion des 4 PR**. |
| 21 | important | `src/components/calendrier/CarteEntreeCalendrier.tsx:200,337` ; `apercu-reseau.ts:77,79` | Mots techniques sur les cartes et les filtres : « Pas chez Zernio », « Brouillon sur Zernio », « Programmée sur Zernio ». Ailleurs, on lit « le diffuseur ». « Cadre : 9:16 » dans le tiroir (`ApercuPublication.tsx:181`). | Nom du fournisseur repris tel quel. | Un seul mot partout : « diffuseur » (ou « outil de publication ») : « Pas encore envoyée », « Brouillon chez le diffuseur ». Remplacer « Cadre : 9:16 » par « Format vertical (9:16) ». |
| 22 | important | `src/components/calendrier/Filtres.tsx:50` ; `EnTeteCalendrier.tsx:62` | Téléphone : le panneau « Filtrer » (260 px, positionné en absolu sous le bouton) peut **déborder à droite** quand le bouton tombe en bout de ligne, d'où un défilement horizontal. Le panneau ne se ferme ni par Échap ni par un clic dehors. | `absolute` sans ancrage à droite ni bornage à l'écran ; `<details>` natif. | Sous 640 px : panneau en pleine largeur (`fixed inset-x-4`) ou feuille du bas. Fermer à Échap et au clic dehors (petit composant client). |
| 23 | important | `src/components/calendrier/Filtres.tsx:8,37` | Les filtres « Type » proposent Vidéo / Carrousel / Infographie / Image, alors que les cartes disent « Épingle », « Reel », « Short », « Vidéo longue ». « État » liste plus de 12 cases. | Le filtre suit le type technique, la carte suit le format affiché. | Filtrer par **format affiché** (les mêmes mots que les pastilles). Regrouper les états en 4 : À faire (à corriger, à valider, brouillon), Prévues, Parties, Autres. |
| 24 | mineur | `src/components/calendrier/EnTeteCalendrier.tsx:38-39` | « Mes textes » (panneau Filtrer) ouvre l'onglet **Ma voix** d'Écrire. | Lien `/ecrire/voix`, redirigé vers `/ecrire?onglet=voix`. Le panneau `PanneauMesTextes` existe mais n'est branché nulle part. | Renommer le lien « Ma voix », ou le brancher sur `PanneauMesTextes`. **Après fusion des 4 PR**. |
| 25 | mineur | `src/components/calendrier/LegendeCalendrier.tsx:42` | La légende « Repères » explique « Case en pointillé coloré = créneau attendu, encore vide ». Cette case n'apparaît jamais. | La grille n'a pas de `attendu` ; elle montre « Manque » ou « À prévoir » à la place. | Remplacer la ligne par les repères vraiment affichés (« Manque », « À prévoir », « 2/4 »). Ne lister dans « États » que les états qu'on peut voir. Ça règle aussi les 2 tests `cal-13c` rouges si la légende n'écrit plus « Programmé ». |
| 26 | mineur | `src/components/calendrier/SectionStories.tsx:72` | « 3 story prévue, aucun objectif » (faute d'accord). En bas de page, une ligne par jour « lun. 0 sur 1 mar. 0 sur 1 … » très textuelle. | Pluriel figé. | Pluriel (`story`/`stories`, `prévue`/`prévues`). 7 petites cases cochées ou vides au lieu du texte, total à droite (« 3/7 »). |
| 27 | mineur | `src/components/calendrier/ReglerCiblesFormat.tsx:33,36,39` | « Les stories se règlent dans Réglages > Cadence » est du texte, pas un lien. Bouton « Enregistrer » de 38 px sur téléphone. Message d'erreur en couleur fixe `#c2410c` (mauvais contraste en thème sombre). | Écrits à la main. | Lien vers `/reglages/cadence` (la route existe). Bouton `min-h-11 lg:min-h-[38px]`. Couleur par jeton (`text-orange-vif`). |
| 28 | mineur | `src/components/calendrier/CiblesFormat.tsx:37` | Vider un champ de cible pour retaper un nombre y remet tout de suite « 0 » (on obtient « 05 »). | `borneCible(Number(""))` = 0 à chaque frappe. | Garder la saisie brute en état local ; borner à la sortie du champ ou à l'enregistrement. |
| 29 | mineur | `src/components/calendrier/CarteEntreeCalendrier.tsx:315` | Le cadenas n'est expliqué que par une infobulle (`title`), invisible au doigt et au clavier. | `title="Verrouillée"`. | Mettre la raison dans le tiroir (« Déjà partie : on ne peut plus la changer ») ; sur la carte, garder l'icône et le libellé ARIA déjà présent. |
| 30 | mineur | `src/components/calendrier/PanneauAFaire.tsx:58-63,113-118` | « À faire » prend une carte entière même vide (« Rien à faire pour le moment. »). Le bandeau de départ dit « Réponses aux commentaires : à la main », une phrase sans contexte. | Panneau toujours rendu. | Panneau vide = une ligne (ou masqué). Phrase : « Les réponses aux commentaires se font à la main, dans À traiter » (avec lien). |
| 31 | mineur | `src/app/(studio)/calendrier/page.tsx:191,225` | La période est dite deux fois : « Cette semaine » dans la barre, puis « 1 déc. – 7 déc. · N publications » dessous. `libellePeriode` (« Semaine du 1er au 7 décembre ») n'est pas utilisé en vue Semaine. | Deux libellés. | Barre : « Cette semaine · 1–7 déc. » ; supprimer la ligne du dessous. La PR 2 refait cette rangée : à vérifier ensuite. **Après fusion des 4 PR**. |
| 32 | mineur | `src/app/(studio)/calendrier/page.tsx:300-302` | Vue Jour : lien « ← Retour à la semaine » en plus du bouton « Semaine » de la barre. | Doublon. | Garder un seul des deux (le lien est plus clair sur téléphone ; alors masquer le bouton segmenté en vue Jour). **Après fusion des 4 PR**. |
| 33 | mineur | `src/components/calendrier/ApercuPublication.tsx:94,163-171` | Tiroir : « Précédente », « Suivante », « Fermer » font 38 px de haut sur téléphone (cible au doigt trop petite). | `min-h-[38px]`. | `min-h-11 lg:min-h-[38px]`, comme la barre. |
| 34 | mineur | `src/components/calendrier/VueAgenda.tsx:101` (calcul `masque`) | La phrase « Aucune publication avec ces filtres » ne sort jamais dans l'agenda : un jour filtré à vide dit « Vous n'avez rien de prévu ce jour ». | L'agenda reçoit des entrées **déjà filtrées** par la page, puis compare à ces mêmes entrées. | Passer aussi la liste non filtrée (`toutes`) pour savoir si le jour était vraiment vide. |
| 35 | mineur | code mort | Rien de visible, mais du code à porter. | `page.tsx:63` `libelleMois` inutilisé ; `EnTeteCalendrier.tsx:59-66` branche « ancien panneau » jamais atteinte (les 3 vues passent `filtres`) ; `PlanDuJour.tsx` et `charger-plan.ts:34` `void aujourdhui` ; `Vues.tsx` (sélecteur de densité), `PanneauMesTextes.tsx`, `DupliquerEntree.tsx`, `calendrier/BandeauHorsLigne.tsx` importés seulement par les tests ; commentaires « quatre réseaux » alors qu'il y en a cinq (`page.tsx:101,106`, `BarreFiltres.tsx:27`, `EnTeteCalendrier.tsx:18`). | Brancher ce qui sert (n° 15, 24), supprimer le reste avec ses tests. Les fichiers des 4 PR : **après fusion**. |

### Points vérifiés et sans défaut

- **Fuseau horaire** : tous les « aujourd'hui » passent par `cleJour` (Europe/Paris). Les jours sont des clés `AAAA-MM-JJ` formatées à midi UTC (pas de glissement). Les bornes de requête passent par `instantParis` (journées de 23 h ou de 25 h gérées). L'heure du formulaire d'ajout est dite « Paris ». Aucune lecture de l'heure du serveur trouvée.
- **Semaine lundi–dimanche** : `lundiDeLaSemaine` / `plageSemaine` (`src/lib/calendrier-plages.ts`), le bilan (`format-editorial.ts`), le mois (6 × 7 jours à partir du lundi) et `SectionStories` utilisent bien le lundi. Le décalage `?semaine=` est borné à ±52.
- **Flèches, Aujourd'hui, Semaine** : liens serveur valides dans les trois vues ; les filtres et les réseaux sont gardés.
- **Actions serveur** : `valider-brouillons-pinterest`, `cibles-format`, `ajouter`, `relire-diffuseur`, `decaler`, `deplacer`, `deplacer-publication-locale` commencent par `exigerSession()` et revalident `/calendrier`. Chaque bouton client a son état « en cours » (désactivé, `aria-busy`) et un message d'échec en français.
- **Tiroir** (`TiroirAccessible`) : `<dialog>` modal, Échap, focus piégé puis rendu à la carte d'origine ; `:focus-visible` global présent (`globals.css:322`).
- **Routes visées** : `/calendrier/a-relancer`, `/videos/[id]`, `/a-traiter`, `/reglages/cadence` et `/ecrire/voix` (redirection) existent.
- **États de chargement et d'erreur** de la page : `loading.tsx` et `error.tsx` présents.

---

## 2. Lots de correctifs

Règle : chaque lot touche des fichiers **disjoints** des autres et des fichiers des 4 PR (`EnTeteCalendrier.tsx`, `page.tsx`, `AlerteCadence.tsx`, `BandeauAujourdhui.tsx`, `GrilleSemaine.tsx`, `BilanSemaine.tsx`, `BilanCompact.tsx`). Les lots qui en ont besoin sont marqués **après fusion des 4 PR**.

### Lot A — Pastilles de réseau fiables (n° 1, 11) — tout de suite

Fichiers : `src/components/calendrier/lire-reseaux.ts`, `src/components/calendrier/BarreFiltres.tsx`, nouveau test `tests/calendrier-pastilles-reseaux.test.ts`.

1. Dans `lireReseaux`, supprimer la règle « 4 anciens réseaux = tous » (ou n'accepter que le mot `tous`).
2. Ajouter YouTube à la barre : `RESEAUX_CALENDRIER` gagne `youtube` (picto YouTube ; « Shorts » suit `youtube` ou a sa propre pastille, au choix du propriétaire). Vérifier que `basculerReseau` garde l'ordre `ORDRE_RESEAUX`.
3. Tests : éteindre Pinterest seul → 4 réseaux affichés et Pinterest absent ; éteindre puis rallumer → adresse sans `reseaux=` ; YouTube éteignable.
4. Vérifier à l'écran (17 pouces et 390 px) que la rangée de pastilles passe à la ligne sans débordement.

### Lot E — Tiroir partout et changement de date partagé (n° 7, 8, 15, 19, 21 tiroir, 33) — tout de suite

Fichiers : `src/components/calendrier/ApercuPublication.tsx`, `src/components/calendrier/VueAgenda.tsx`, `src/components/calendrier/DupliquerEntree.tsx`, nouveau `src/components/calendrier/useChangerDate.ts`, tests associés.

1. Sortir `changerDate` de `SemaineAvecApercu` (`ApercuPublication.tsx:384-450`) dans `useChangerDate({ entrees, aujourdhui, semaineDu, actions })`, qui rend `{ liste, changerDate, retour }`.
2. `VueAgenda` : utiliser ce crochet et passer `onChangerDate` réel au tiroir ; supprimer la phrase `PHRASE_DATE_EN_SEMAINE` (ou la garder seulement pour les entrées non déplaçables).
3. `SemaineAvecApercu` : passer à `GrilleSemaine` `lienJour` (vers la vue Jour, filtres gardés) et `lienAjout` (vers la vue Jour avec `&ajout=<réseau>`) ; passer `onDeplacer` / `onAnnulerDeplacement` branchés sur `useChangerDate`.
4. Tiroir : ajouter `DupliquerEntree` ; regrouper les gestes de retrait sous un bouton unique « Retirer… » avec choix expliqué ; boutons du haut en `min-h-11 lg:min-h-[38px]` ; « Cadre : 9:16 » → « Format vertical (9:16) ».
5. `VueAgenda` : supprimer le `scrollIntoView` au montage (n° 16) ; passer la liste non filtrée pour la phrase « Aucune publication avec ces filtres » (n° 34).
6. Tests : déplacement depuis l'agenda (doublure d'action) ; « + » présent sur un jour futur, absent sur un jour passé ; Dupliquer visible dans le tiroir ; aucun défilement automatique.

### Lot C — Vue Jour : toutes les cartes s'ouvrent (n° 2, 3) — après le lot E

Fichiers : `src/components/calendrier/FicheRapatriees.tsx`, `src/components/calendrier/VueJour.tsx`, tests.

1. `VueJourAvecFiche` : `useFiche` sur **toutes** les entrées, `onOuvrir` sur toutes les cartes (`VueJour` : prop `onOuvrir` générale au lieu de `onOuvrirRapatriee`) ; utiliser `useChangerDate` (lot E) au lieu de `onChangerDate={() => undefined}`.
2. Lire `?ouvrir=<clé>` (prop `ouverteAuDepart`) pour ouvrir le tiroir à l'arrivée depuis « À faire ». La page passera la valeur **après fusion** (une ligne dans `page.tsx`, à ajouter au lot F).
3. Tests : en vue Jour, une carte d'épingle et une carte de carrousel ouvrent le tiroir ; Échap rend le focus à la carte.

### Lot D — Formulaire d'ajout utilisable (n° 5, 6, 13, 14) — tout de suite

Fichiers : `src/components/calendrier/AjouterEntree.tsx`, `src/components/calendrier/AjouterDuJour.tsx`, `src/app/(studio)/calendrier/actions/ajouter.ts`, `src/app/(studio)/calendrier/charger-plan.ts`, `src/components/calendrier/PlanDuJour.tsx`, tests `calendrier-ajout-manuel`.

1. `SaisieEntree.type` (valeurs de `TYPES_CONTENU`) validé et écrit sur le créneau ; `AjouterEntree` l'envoie.
2. `AjouterDuJour` : supprimer le choix de réseau (radio) ; ouvrir directement `AjouterEntree` avec le réseau prérempli (lire `?ajout=<réseau>` reçu en prop, câblé par le lot E côté lien).
3. Habiller le formulaire : `fieldset` en cartes, cases et boutons de 44 px, bouton principal « Ajouter » en accent, date lisible (« jeudi 3 décembre »).
4. Un seul mot d'état : « Proposée » (en-tête et message de succès).
5. `charger-plan.ts` : titre lisible (titre de la vidéo ou du visuel, sinon « Publication <Réseau> de HH:MM ») ; supprimer `void aujourdhui`.
6. Faire apparaître les créneaux « Proposée » dans la semaine : nouvelle fonction de lecture (dans `charger-plan.ts`) qui rend des `EntreeCarte` d'état « propose » (« idee » en pointillé). La page les fusionnera **après fusion** (lot F). À confirmer à l'écran avant de clore.
7. Tests : le type part bien ; message de succès ; le titre du plan n'est jamais un identifiant.

### Lot G — Textes, légende, stories, cibles (n° 21 cartes, 22, 23, 25 à 30) — tout de suite

Fichiers : `src/components/calendrier/LegendeCalendrier.tsx`, `SectionStories.tsx`, `ReglerCiblesFormat.tsx`, `CiblesFormat.tsx`, `CarteEntreeCalendrier.tsx`, `apercu-reseau.ts` (libellés seulement), `Filtres.tsx`, `FiltresCalendrier.tsx`, `PanneauAFaire.tsx`, tests de libellés concernés.

1. Légende : repères réellement affichés (« Manque », « À prévoir », « 2/4 », cadenas) ; ne plus écrire tous les états en toutes lettres (règle les 2 tests `cal-13c` ; sinon resserrer le test sur la carte).
2. Stories : accord singulier et pluriel ; 7 cases visuelles au lieu de « lun. 0 sur 1 … ».
3. Cibles : lien `/reglages/cadence` ; bouton de 44 px sur téléphone ; couleur d'erreur par jeton ; saisie brute bornée à la sortie du champ.
4. « Zernio » → « diffuseur » dans tous les libellés visibles (`CarteEntreeCalendrier.tsx:200,337`, `apercu-reseau.ts:77,79`) ; cadenas expliqué dans le tiroir.
5. Filtrer : panneau pleine largeur sous 640 px, fermeture à Échap et au clic dehors ; types = formats affichés ; états regroupés en 4.
6. À faire : panneau replié en une ligne quand il est vide ; phrase du bandeau de départ reformulée avec un lien vers « À traiter ».

### Lot H — Tests rouges (section 0) — après fusion des 4 PR

Fichiers : tests seulement (`tests/calendrier-grille-rangees.test.tsx`, `tests/calendrier-cablage-grille.test.tsx`, `tests/calendrier/defauts-affichage-0a.test.tsx`, `tests/calendrier/cal-13c-etat-grille.test.tsx`, `tests/calendrier/cal-03b-media-branche.test.tsx`), plus `GrilleSemaine.tsx` si la décision est de suivre le test.

1. Relancer les tests sur `master` une fois les 4 PR fusionnées (la PR 3 change justement les marqueurs « Manqué » et les en-têtes).
2. Pour chaque rouge restant, décider : le test dit la règle (corriger le code) ou le code dit la règle (mettre le test à jour). Couleur du manque : orange ou ambre, une seule décision pour le calendrier entier.
3. `cal-03b-media-branche` : ajouter `creerVerrou` au simulacre (`vi.mock(..., async (importOriginal) => ({ ...(await importOriginal()), … }))`).

### Lot F — Chiffres uniques et page (n° 4, 9, 10, 12, 17, 18, 20, 24, 31, 32, 35 page) — après fusion des 4 PR

Fichiers : `src/app/(studio)/calendrier/page.tsx`, `src/components/calendrier/GrilleSemaine.tsx`, `BilanSemaine.tsx`, `BilanCompact.tsx`, `BandeauAujourdhui.tsx`, `EnTeteCalendrier.tsx`, `GrilleMois.tsx`, `BoutonValiderBrouillonsPinterest.tsx`, `src/components/calendrier/bilan-par-reseau.ts`.

1. **Une seule définition** : tous les compteurs (ligne de période, bandeau Aujourd'hui, mois, bilan, grille) passent par `compte()` de `rangees-calendrier.ts`. Test : même semaine → même nombre partout.
2. **Pinterest et toutes les rangées multi-formats** : `texteManqueReseau` nomme le format de chaque rangée ; en-tête de réseau = une puce par format (« Épingles 31/28 ✓ », « Infographies 0/1 ») ; bilan sans total agrégé trompeur. Test avec le cas réel : 31 épingles pour une cible de 28, 0 infographie pour une cible de 1 → aucun « 31/29 », manque écrit « 1 infographie ».
3. Vue Mois : `GrilleMois` reçoit `reseaux` ; filtres de réseau appliqués ; total = somme des pastilles.
4. « + Ajouter » ouvre le formulaire (lot D) dans un tiroir, à la date affichée ; vue Jour : la date du jour affiché.
5. Un seul état vide (prop `sansMessageVide` sur la grille, ou message de la grille supprimé) ; `filtresActifs` passé à la grille.
6. Lien « Mois » avec `date=<lundi de la semaine affichée>`.
7. Bouton Pinterest : masqué à 0 brouillon, libellé avec le nombre.
8. Libellé de période unique ; un seul retour à la semaine en vue Jour ; « Mes textes » renommé ou branché.
9. Brancher `?ouvrir=` (lot C) et les créneaux « Proposée » (lot D) dans la page.
10. Nettoyage : `libelleMois`, branche « ancien panneau » de `EnTeteCalendrier`, commentaires « quatre réseaux ».

### Lot I — Nettoyage du code non branché (n° 35 hors page) — tout de suite, après décision

Fichiers : `src/components/calendrier/Vues.tsx`, `PanneauMesTextes.tsx`, `BandeauHorsLigne.tsx` (copie du calendrier), leurs tests (`tests/calendrier/cal-09-couloirs.test.tsx`, `cal-28-mes-textes.test.tsx`, `cal-13-etats.test.tsx`).

1. Décider pour chacun : brancher (« Mes textes » → `PanneauMesTextes`) ou supprimer avec ses tests.
2. `DupliquerEntree` n'est pas ici : le lot E le branche.

### Ordre conseillé

1. En parallèle tout de suite : **A**, **D**, **E**, **G**, **I** (fichiers disjoints).
2. Puis **C** (dépend de E).
3. Après fusion des 4 PR : **H** (tests), puis **F** (page et chiffres), qui câble aussi ce que C et D préparent.
4. Pour finir : passage à l'écran sur un 17 pouces, une tablette (860 px, seuil de l'agenda) et un téléphone de 390 px, en relançant `tests/e2e-ui/calendrier-sans-debordement.spec.ts`.
