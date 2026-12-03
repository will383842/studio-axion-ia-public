# Import manuel dans le calendrier : état des lieux et plan

Fiche : CAL-IMPORT-MANUEL · rapport seul, aucun code produit · base `master` (aeffdf829) · 2026-12-04

Demande du propriétaire : déposer dans le calendrier un contenu **déjà fait** (image, infographie, infographie animée, carrousel en images ou en PDF, vidéo, Reel, Short, story), choisir le réseau (LinkedIn, Instagram, Facebook, TikTok, Pinterest, YouTube), la date et l'heure, écrire le texte (ou le faire proposer), le premier commentaire quand le réseau le permet, puis que la publication soit **programmée toute seule** chez Zernio, au bon format. Écran simple, peu de texte, 13 à 17 pouces et téléphone.

---

## 0. En bref

1. Le formulaire d'ajout existe (`AjouterEntree`), il dépose **un** fichier et garde le texte. Mais **rien de ce qu'on y importe ne part jamais chez Zernio** : le fichier déposé n'est ni un « visuel » ni une « vidéo » du Studio, et le tour d'envoi du calendrier n'accepte que ces deux objets (preuves en 2.1).
2. Le **fournisseur Zernio sait déjà presque tout faire** : images (carrousel), PDF LinkedIn, vidéo, Reel, Short, story, TikTok, épingle (image ou vidéo), premier commentaire sur LinkedIn, Instagram et Facebook. **Aucun lot du plan ne touche `src/fournisseurs/**`** en V1.
3. Le manque est entre les deux : créer un vrai contenu du Studio à partir des fichiers déposés, le valider d'un geste, et laisser le chemin d'envoi existant (brouillon 6 jours avant, puis promotion) faire le reste.
4. Plan : 10 lots Sonnet à fichiers disjoints. 5 peuvent partir **tout de suite** ; 3 attendent la PR #2104 (lot D, formulaire d'ajout) ; 2 touchent l'envoi et portent `sensible-a-fusionner`.
5. Hors V1, dit clairement à l'écran : YouTube vidéo longue, carrousel photo TikTok, PDF sur Instagram ou Facebook.

---

## 1. Ce qui existe déjà (preuves)

### 1.1 Formulaire et action d'ajout

| Brique | Ce qu'elle fait | Preuve |
|---|---|---|
| `AjouterEntree` | 4 questions : réseaux (cases), type (Vidéo, Carrousel, Infographie, Image), contenu (un fichier + textes), date et heure. Crée un créneau par réseau coché. | `src/components/calendrier/AjouterEntree.tsx:117-159` |
| Liste des réseaux du formulaire | `RESEAUX` : LinkedIn, Instagram, Facebook, TikTok, YouTube, YouTube Shorts. **Pinterest absent.** | `AjouterEntree.tsx:119`, `src/reseaux/index.ts:81-191` |
| `AjouterDuJour` | Bouton « + Ajouter ce jour-là » de la vue Jour, puis choix d'un réseau, puis le formulaire. | `src/components/calendrier/AjouterDuJour.tsx:15-41` |
| « + Ajouter » de l'en-tête | Mène à la vue Jour d'aujourd'hui, pas au formulaire. | `src/app/(studio)/calendrier/page.tsx:109-110` |
| `ajouterEntree` (serveur) | Contrôle jour, heure, compte, clé ; avertit (passé, proximité, quota) ; crée un créneau **« propose »** avec `videoId` ou `visuelId` et le texte. N'appelle jamais Zernio. | `src/app/(studio)/calendrier/actions/ajouter.ts:89-133` |
| `validerEntree` | Passe le créneau à « valide » puis demande l'envoi une fois. Geste séparé de l'ajout. | `actions/ajouter.ts:136-155`, `src/services/valider-entree.ts:1-40` |
| Import d'un tableau de publications | Une ligne = une publication texte (jour, heure, réseau, texte), sans média. | `src/app/(studio)/calendrier/importer/actions.ts:1-60` |
| Import d'un lot d'épingles | Pinterest : crée des visuels « épingle » et leurs créneaux. | `src/services/epingles/import-lot.ts:283`, `src/app/(studio)/calendrier/importer-epingles/` |
| Import d'une vidéo déjà faite | Hors calendrier (page « À publier ») : crée une vraie `Video` marquée `origineVideo: "importee"`. MP4, MOV, WebM ; 1 Go ; 3 s à 10 min. | `src/services/import-video-externe.ts:39,98`, `src/domaine/import-video-externe.ts:7-16` |

### 1.2 Dépôt de fichier et contrôle de format

| Brique | Ce qu'elle fait | Preuve |
|---|---|---|
| `DepotMedia` | **Un seul** fichier (`<input type="file">` sans `multiple`), MP4, PDF, PNG, JPEG. | `src/components/calendrier/DepotMedia.tsx:67` |
| `envoyerFichierChoisi` | Envoie le fichier au stockage (`/api/depots`, entité « entree »), puis renvoie son identifiant de **fichier** comme `videoId` ou `visuelId`. | `DepotMedia.tsx:33-48` (ligne 44) |
| `verifierFormat` | Type MIME et poids par réseau. La durée n'est contrôlée que si on la donne ; **personne ne la donne**. Aucun contrôle de ratio, de dimensions, ni du nombre d'images. | `src/domaine/calendrier/formats-media.ts:25-34,58-74` |
| Limites connues | Instagram : JPEG seul ; TikTok et YouTube : vidéo seule ; Pinterest : image seule (la vidéo d'épingle existe pourtant, V1c). | `formats-media.ts:27-33` |

### 1.3 Texte et premier commentaire

| Brique | Ce qu'elle fait | Preuve |
|---|---|---|
| `ProposerTexte` | Une phrase de description + bouton « Proposer » ; un texte et un premier commentaire par réseau, modifiables ; contrôle du texte saisi. | `src/components/calendrier/ProposerTexte.tsx:33-105` |
| Premier commentaire à l'écran | Champ affiché pour **tous** les réseaux sauf TikTok (donc aussi YouTube, Pinterest et les stories). | `ProposerTexte.tsx:93-100` |
| `proposerTexteImporte` | Types `video`, `carrousel`, `infographie` (pas `image`, pas `story`). Exige la phrase de description. Un texte adapté par réseau. | `src/services/texte-post.ts:71-131` |
| Premier commentaire proposé | Rien pour TikTok, sinon un texte type. | `src/services/premier-commentaire.ts:76-80` |

### 1.4 Envoi vers Zernio

| Brique | Ce qu'elle fait | Preuve |
|---|---|---|
| Tour d'envoi du calendrier | Lit les créneaux validés. **Vidéo : jamais envoyée** (« ne part pas seule depuis le calendrier »). Visuel : LinkedIn, Instagram, Facebook, Pinterest seulement. | `src/services/branchement-envoi-calendrier.ts:233-250`, `src/domaine/reseaux-visuel-envoi.ts:8-13` |
| Texte vide | Créneau marqué « à compléter », ne part pas. | `branchement-envoi-calendrier.ts:116` |
| Brouillon puis promotion | Brouillon créé au plus tôt 6 jours avant (Zernio garde les médias 7 jours), puis PUT `{ isDraft: false, scheduledFor }` au moins 30 min avant. | `src/domaine/fenetre-creation-envoi.ts:2`, `src/services/envoi-depuis-creneau.ts:1-12`, ADR-0003 D5 |
| Envoi d'un visuel du créneau | Exige un **`Visuel`** avec `rendu` (pages en images, ou PDF pour LinkedIn) et un texte alternatif par image. | `src/services/envoi-visuel-creneau.ts:56-81` |
| `envoyerVisuel` | Visuel validé ; LinkedIn = **toujours** un PDF ; Instagram et Facebook = images ; story = une seule image ; refuse un premier commentaire non transmissible. | `src/services/publications.ts:1362,1366,1401,1403` |
| Vidéo par « À publier » | `envoyerParOutilAction` : brouillon Zernio d'une vidéo, premier commentaire, accord TikTok à chaque envoi. **Pas de promotion automatique** sur ce chemin. | `src/services/a-publier-zernio.ts:112-150`, `publications.ts:1035` |
| Format et durée transmis | Seulement pour YouTube Shorts et Facebook. | `publications.ts:1073` |

### 1.5 Fournisseur Zernio (zone sensible, lecture seule ici)

| Capacité | Preuve |
|---|---|
| Plateformes : Instagram, Facebook, LinkedIn, TikTok, Pinterest, YouTube **Shorts** ; YouTube long non porté. | `src/fournisseurs/publication/zernio-corps.ts:131-137` |
| Premier commentaire transmis : LinkedIn, Instagram, Facebook seulement. | `zernio-corps.ts:141-143` |
| Images par post : Instagram 20, Facebook 10, LinkedIn 20, TikTok 35, Pinterest 1. Texte alternatif exigé (125 signes). | `zernio-corps.ts:27,193-201` |
| PDF : LinkedIn seul, 100 Mo, titre exigé (60 signes). | `zernio-corps.ts:169-180` |
| Reel Instagram (toute vidéo seule), Reel Facebook (9:16, 3 à 60 s). | `zernio-corps.ts:257,269` |
| Story : Instagram et Facebook, un média, vidéo 9:16 (Instagram 3-60 s, Facebook 1-120 s), sans premier commentaire. | `zernio-corps.ts:207-215,250-262` |
| YouTube Shorts : 9:16, 3 min au plus, réglages exigés. | `zernio-corps.ts:281-302` |
| TikTok : accord, niveau de confidentialité, interactions, jamais de premier commentaire. | `zernio-corps.ts:321-336` |
| Pinterest : tableau explicite, titre, lien du site, image ou vidéo 9:16. | `zernio-corps.ts:182-191,304-320` |
| Téléversement des médias (presign puis PUT), liste fermée de chemins. | `src/fournisseurs/publication/zernio-client.ts:281-282,353,966-983`, ADR-0004 D6 et D10 |

### 1.6 Tests existants

`tests/calendrier/cal-25-formulaire.test.tsx`, `cal-25-media-depose.test.ts`, `cal-26b-ajout.test.tsx`, `cal-27-proposer-texte.test.ts`, `ajouter-du-jour.test.tsx`, `tests/calendrier-ajout-manuel.test.ts`, `tests/import-video-externe.test.ts`. Écran : `tests/e2e-ui/*.spec.ts` (projets « mobile » 390 px et « bureau » 1440 px, Studio en simulation, `playwright.ui.config.ts:27-33`).

---

## 2. Matrice type × réseau

### 2.1 Ce qui se passe aujourd'hui

Légende : ✅ oui · ⚠️ en partie · ❌ non · — n'existe pas sur ce réseau.

Les six questions, pour **tous** les réseaux, sauf exception écrite dans la case :

| Type | Import possible ? | Texte saisi ? | Texte proposé ? | Premier commentaire ? | Part chez Zernio ? | Contrôle de format ? |
|---|---|---|---|---|---|---|
| Image seule | ⚠️ un fichier ; Instagram : JPEG seul ; TikTok, YouTube : refusé ; Pinterest : pas dans la liste | ✅ | ⚠️ le type « image » est envoyé comme « vidéo » (`AjouterEntree.tsx:152`) | ⚠️ champ partout sauf TikTok ; **perdu si le texte est vide** (`ajouter.ts:125`, `AjouterEntree.tsx:90`) | ❌ (B1) | ⚠️ type et poids seulement |
| Infographie (image fixe) | comme Image seule | ✅ | ✅ | comme Image seule | ❌ (B1) | ⚠️ type et poids |
| Infographie animée (MP4) | ⚠️ MP4 seul ; Pinterest : pas dans la liste | ✅ | ⚠️ proposée comme « infographie », sans durée | comme Image seule | ❌ (B2) | ⚠️ type et poids ; durée jamais mesurée |
| Carrousel en images | ❌ un seul fichier (`DepotMedia.tsx:67`) | ✅ | ✅ | comme Image seule | ❌ (B1, B4) | ❌ nombre d'images non contrôlé |
| Carrousel en PDF | ⚠️ LinkedIn seul ; ailleurs « format refusé » | ✅ | ✅ | comme Image seule | ❌ (B1) | ⚠️ poids ; titre du document jamais demandé |
| Vidéo | ⚠️ MP4 seul ; Pinterest : pas dans la liste | ✅ | ✅ | comme Image seule | ❌ (B2) | ⚠️ type et poids |
| Reel (Instagram, Facebook) | ⚠️ pas de choix « Reel » ; déposé comme vidéo | ✅ | ⚠️ rien de propre au Reel | comme Image seule | ❌ (B2) | ❌ 9:16 et durée non contrôlés |
| Short (YouTube Shorts) | ⚠️ comme vidéo | ✅ | ⚠️ | ❌ champ affiché à tort (YouTube n'en a pas) | ❌ (B2) | ❌ 3 min non contrôlées (durée absente) |
| Story image (Instagram, Facebook) | ❌ aucun choix « story » (`ajouter.ts:21-39`) | — légende non affichée | — | ❌ | ❌ | ❌ |
| Story vidéo (Instagram, Facebook) | ❌ | — | — | ❌ | ❌ (B2, B15) | ❌ |

Exceptions de réseau valables pour toutes les lignes : TikTok n'affiche pas de premier commentaire (`ProposerTexte.tsx:93`) ; YouTube et Pinterest l'affichent à tort ; Pinterest ne peut pas être choisi (`AjouterEntree.tsx:119`).

### 2.2 Ce que permettent le réseau et Zernio (cible de la V1)

PC = premier commentaire transmis par Zernio.

| Type | LinkedIn | Instagram | Facebook | TikTok | Pinterest | YouTube |
|---|---|---|---|---|---|---|
| Image seule | ✅ PC | ✅ PC (JPEG, ratio 4:5 à 1,91:1) | ✅ PC | ❌ hors V1 (photo TikTok) | ✅ épingle (titre, lien du site, tableau) | — |
| Infographie fixe | ✅ PC | ✅ PC | ✅ PC | ❌ hors V1 | ✅ épingle | — |
| Infographie animée (MP4) | ✅ vidéo, PC | ✅ Reel, PC | ✅ vidéo ou Reel, PC | ✅ vidéo, accord | ✅ épingle vidéo 9:16 | ✅ Short si 9:16 ≤ 3 min ; sinon ❌ hors V1 |
| Carrousel en images | ✅ 20 images, PC | ✅ 20 images, PC | ✅ 10 images, PC | ❌ hors V1 | — (une image par épingle) | — |
| Carrousel en PDF | ✅ document, titre, PC | ❌ demander les images | ❌ demander les images | — | — | — |
| Vidéo | ✅ PC | ✅ (= Reel) PC | ✅ PC | ✅ accord | ✅ épingle vidéo 9:16 | ✅ Short ; long ❌ hors V1 |
| Reel | — | ✅ PC | ✅ 9:16, 3-60 s, PC | — | — | — |
| Short | — | — | — | — | — | ✅ 9:16, 3 min, **pas de PC** |
| Story image | — | ✅ **pas de PC** | ✅ **pas de PC** | — | — | — |
| Story vidéo | — | ✅ 9:16, 3-60 s, **pas de PC** | ✅ 9:16, 1-120 s, **pas de PC** | — | — | — |

Pas de premier commentaire (à dire à l'écran, en une ligne) : TikTok, YouTube, Pinterest, toute story. Source : `zernio-corps.ts:141-143,250-262`.

---

## 3. Manques et bugs

| N° | Gravité | Constat | Preuve |
|---|---|---|---|
| B1 | bloquant | Le fichier déposé devient `visuelId` ou `videoId`, mais c'est l'identifiant d'un **fichier**, pas d'un visuel ni d'une vidéo. À l'envoi : « fichier absent » ou « visuel non validé ». Rien ne part. | `DepotMedia.tsx:43-44` ; `envoi-visuel-creneau.ts:57,69-70` ; `publications.ts:1366` |
| B2 | bloquant | Toute vidéo d'un créneau est écartée du tour d'envoi (V1). TikTok et YouTube ne sont pas des réseaux d'envoi de visuel. | `branchement-envoi-calendrier.ts:245-250` ; `reseaux-visuel-envoi.ts:12` |
| B3 | bloquant | Après l'ajout, le créneau est « propose » : il faut un second geste (valider) ailleurs. La demande est « programmé automatiquement ». | `ajouter.ts:5,118-126` |
| B4 | bloquant | Un seul fichier : pas de carrousel en images. | `DepotMedia.tsx:67` |
| B5 | important | Premier commentaire écrit sans texte : perdu. Premier commentaire écrit pour YouTube, Pinterest ou une story : bloque l'envoi plus tard (« posez-le à la main »). | `ajouter.ts:125` ; `AjouterEntree.tsx:90` ; `ProposerTexte.tsx:93` ; `publications.ts:1362` |
| B6 | important | Pas de texte alternatif demandé : Instagram et Facebook refusent l'envoi d'images sans lui. | `envoi-visuel-creneau.ts:74-78` ; `zernio-corps.ts:196-198` |
| B7 | important | Durée, ratio, dimensions jamais mesurés : un Short de 4 min, une story 16:9 ou un Reel Facebook de 90 s ne sont refusés qu'au moment de l'envoi, des jours plus tard. | `DepotMedia.tsx:40,59` ; `formats-media.ts:70` |
| B8 | important | Format vérifié à l'écran pour le **premier** réseau coché seulement ; le fichier est envoyé au stockage **une fois par réseau**. | `AjouterEntree.tsx:151,87` |
| B9 | important | Pas de choix Reel, Short ou Story ; le type « image » est passé comme « vidéo » à la proposition de texte. | `AjouterEntree.tsx:140-152` |
| B10 | important | LinkedIn reçoit toujours un PDF : une image seule importée devrait partir en image. | `publications.ts:1401` |
| B11 | important | TikTok : accord, niveau de confidentialité et interactions jamais demandés dans le formulaire. YouTube Shorts : réglages exigés. | `zernio-corps.ts:281-287,321-336` |
| B12 | important | Pinterest absent du formulaire ; titre, lien du site, tableau jamais demandés. | `AjouterEntree.tsx:119` ; `zernio-corps.ts:304-320` |
| B13 | important | Instagram refuse le PNG au dépôt, sans proposer de conversion. Pinterest refuse la vidéo alors que l'épingle vidéo existe. | `formats-media.ts:27,33` |
| B14 | important | Ni la fenêtre de 6 jours ni la marge de 30 min ne sont dites : une publication importée pour dans 20 min finira « à reprogrammer » sans explication. | `fenetre-creation-envoi.ts:2` ; `valider-entree.ts:19` |
| B15 | important | Le chemin vidéo ne transmet ni « story » ni le format et la durée pour Instagram. | `publications.ts:1073` |
| B16 | mineur | « + Ajouter » de l'en-tête mène à aujourd'hui, pas au formulaire (déjà prévu au lot F de l'audit UX). | `page.tsx:109-110` |

---

## 4. Décisions (avec recommandation)

Le propriétaire a demandé de décider selon les recommandations. Les voici, à écrire dans une ADR (lot 0).

| N° | Décision | Recommandation |
|---|---|---|
| D1 | Le bouton principal « Programmer » vaut **validation du fondateur** pour ce contenu (ajout + validation en un seul geste, session connectée). Bouton secondaire : « Garder en proposé ». | **Oui.** C'est son geste, daté, sur un contenu qu'il a fait lui-même. Les interrupteurs d'envoi ne changent pas : fermés, rien ne part et l'écran le dit. |
| D2 | Les fichiers déposés deviennent un **vrai contenu du Studio** : un `Visuel` marqué `importe` (rendu = les images ou le PDF déposés, statut « valide ») ou une `Video` importée (service existant). Jamais un second chemin d'envoi. | **Oui.** Le chemin d'envoi existant garde ses protections (anti-doublon, promotion, retrait). |
| D3 | Lever l'exclusion des vidéos du tour d'envoi **seulement** pour les vidéos importées par ce formulaire (créneau `manuel-…`, vidéo `origineVideo: "importee"`, validée par une session, jamais par l'usine). | **Oui**, PR `sensible-a-fusionner`. |
| D4 | PDF sur Instagram ou Facebook. | **Non en V1.** Message : « Instagram veut des images : déposez les pages en JPG. » |
| D5 | YouTube vidéo longue, carrousel photo TikTok. | **Hors V1**, pastille grisée « pas encore possible ». Lot facultatif plus tard, dans `src/fournisseurs/**` (relecture Opus), après la PR « replanifier » du client Zernio. |
| D6 | Image PNG pour Instagram. | **Conversion JPEG dans le navigateur** (canvas), sans nouvelle dépendance. |
| D7 | Texte alternatif des images. | **Proposé automatiquement** (titre ou description), modifiable dans un volet replié « Texte pour malvoyants ». Obligatoire avant « Programmer » sur Instagram, Facebook, Pinterest. |
| D8 | Texte vide au clic sur « Programmer ». | **Proposer le texte** du réseau à la place, et demander de le relire (le bouton devient « Programmer avec ce texte »). Jamais d'envoi d'un texte non vu. |
| D9 | Accord TikTok. | Case cochée **à l'import, pour cette publication seulement**, gardée sur le créneau (le champ `consentementTiktok` existe déjà : `envoi-depuis-creneau.ts:50`). Niveau de confidentialité choisi à l'import, jamais déduit. |
| D10 | Story. | Case « Story » visible seulement pour Instagram et Facebook ; suit l'interrupteur des stories (`storiesActives`). |
| D11 | Un fichier, plusieurs réseaux. | Le fichier est envoyé **une fois** au stockage, puis rattaché à chaque créneau. |

---

## 5. L'écran voulu (fin 2026, peu de texte)

Un tiroir « Importer » (à droite sur ordinateur, feuille du bas sur téléphone), ouvert par « + Ajouter » ou le « + » d'une case. Trois blocs, un bouton.

1. **Déposer** : grande zone « Glissez vos fichiers ici » (plusieurs fichiers, réordonnables). Le type est **deviné** : 1 image = Image ; plusieurs images = Carrousel ; PDF = Carrousel PDF ; vidéo = Vidéo (et, si 9:16 et courte : puces « Reel », « Short », « Story »). Vignettes, durée, ratio, poids. Chaque contrôle est une pastille : vert = bon, orange = à corriger avec une phrase courte.
2. **Où et quand** : pastilles de réseau avec leur logo. Une pastille impossible pour ce contenu est grisée, une info-bulle dit pourquoi. Puis le compte (si plusieurs), date, heure, raccourcis « Demain 9:00 ». Une ligne grise : « Part chez le diffuseur le 8 déc. (6 jours avant) ».
3. **Texte** : un onglet par réseau coché, compteur de signes, bouton ✨ « Proposer ». Premier commentaire seulement là où il existe ; ailleurs une ligne : « Pas de premier commentaire sur TikTok. » Volets repliés : texte pour malvoyants, titre du document (LinkedIn PDF), titre et lien (Pinterest), accord et confidentialité (TikTok).

Bouton collant en bas : **Programmer** (accent). À côté, discret : « Garder en proposé ». Après : la carte apparaît dans la semaine.

Responsive : ordinateur 13 à 17 pouces, deux colonnes (aperçu à droite) dès 1024 px ; téléphone, une colonne, cibles de 44 px, pas de défilement horizontal.

---

## 6. Plan en lots Sonnet (fichiers disjoints)

Règles communes : un lot = une branche = une PR ; Studio en simulation pour tous les tests ; aucun interrupteur allumé ; aucun fichier de `src/fournisseurs/**` touché ; messages en français simple ; `pnpm vitest run` vert sur les fichiers du lot et `pnpm tsc --noEmit` vert.

### Ordre

```
Lot 0 (ADR) ─┬─ Lot 1 (règles pures) ─┬─ Lot 3 (service import) ─ Lot 4 (envoi visuel) ─ Lot 5 (envoi vidéo)
             │                        ├─ Lot 2 (mesures navigateur)
             │                        ├─ Lot 6 (dépôt multi-fichiers)
             │                        └─ Lot 7 (textes par réseau)
             └─ attendre #2104 ──────── Lot 8 (action serveur) ─ Lot 9 (formulaire assemblé) ─ Lot 10 (essais écran)
```

### Lot 0 · ADR « import manuel dans le calendrier » — tout de suite

- Fichiers : nouveau `docs/adr/0018-import-manuel-calendrier.md`.
- Contenu : D1 à D11 ci-dessus, et le lien avec ADR-0001 (source vidéo ou visuel), ADR-0003 (promotion), ADR-0004 D10 (médias), ADR-0010 (rien ne part sans validation), ADR-0015 (épingles).
- Acceptation : l'ADR cite les preuves de la section 3 ; validation du fondateur (label `attend-fondateur`).

### Lot 1 · Règles pures d'import par type et réseau — tout de suite

- Fichiers : nouveau `src/domaine/calendrier/import-manuel.ts` ; `src/domaine/calendrier/formats-media.ts` ; nouveaux `tests/calendrier/import-manuel-regles.test.ts`, mise à jour de `tests/calendrier/cal-25-media-depose.test.ts`.
- Contenu :
  - `deviner(fichiers)` → `image | carrousel | carrousel-pdf | video` ; `formatsPossibles(type, mesures)` → `reel | short | story | fil`.
  - `faisabilite(type, format, reseau)` → `{ ok } | { ok: false, raison }` (tableau 2.2, une seule source).
  - `premierCommentairePermis(reseau, format)` : réutilise `premierCommentaireTransmissibleZernio` (import seul, sans modifier le fichier) et dit non pour une story.
  - `controlerMedias(reseau, format, mesures[])` : nombre d'images (`IMAGES_MAX`), ratio, durée, poids, MIME ; une raison courte par écart.
  - `formats-media.ts` : vidéo d'épingle Pinterest (MP4 9:16, 1 Go), MOV accepté là où Zernio l'accepte (story), PNG Instagram = « à convertir » (pas refusé).
- Tests : chaque case du tableau 2.2 (60 cas), bornes exactes (Reel Facebook 3 et 60 s, story Instagram 3 et 60 s, Short 180 s, 10 et 11 images Facebook, 20 et 21 Instagram, PDF 100 Mo).
- Acceptation : aucune lecture de fichier, aucune horloge ; les 60 cas passent.

### Lot 2 · Mesures dans le navigateur — tout de suite

- Fichiers : nouveau `src/lib/mesurer-media.ts` ; nouveau `tests/lib/mesurer-media.test.ts`.
- Contenu : `mesurer(file)` → `{ mime, taille, largeur?, hauteur?, dureeSec?, pages? }` (balises `<img>` et `<video>`, délai max 10 s, jamais d'exception : mesure absente = « inconnue ») ; `pngVersJpeg(file)` par canvas, qualité 0,92.
- Tests : doublures de `HTMLVideoElement` et `Image` (jsdom), délai dépassé, fichier illisible.
- Acceptation : aucune nouvelle dépendance.

### Lot 3 · Service « créer le contenu importé » — après lot 1

- Fichiers : nouveau `src/services/import-manuel-calendrier.ts` ; `src/domaine/visuels/visuel.ts` (un champ optionnel `importe?: { le: string; fichierIds: string[] }`, rien d'autre ; ce dossier est copié dans l'image de rendu : champ optionnel sans effet sur le rendu) ; nouveau `tests/calendrier/import-manuel-service.test.ts`.
- Contenu :
  - Relit chaque fichier par `fichiersEnvoyes(ids, "entree", entiteId)` (jamais un identifiant du navigateur sans contrôle) ; refait `controlerMedias` côté serveur.
  - Images ou PDF → `Visuel` famille `carrousel` ou `infographie`, `importe`, `rendu` construit avec les clés déposées (pages `x1Cle = x2Cle`, `pdfCle` si PDF, vignette = page 1), statut « valide », `modeTexte` réel, textes alternatifs gardés.
  - Pinterest → réutilise la création d'épingle du lot d'épingles (`src/services/epingles/import-lot.ts`, appel seulement).
  - Vidéo → `creerVideoImportee` (`import-video-externe.ts:39`), textes posés dans le kit (`modifierTexteKit`), case « J'ai regardé la vidéo » cochée par le geste d'import.
  - Idempotent : même clé de formulaire = même contenu, jamais deux.
- Tests : chaque type ; fichier d'une autre entité refusé ; rejeu ; simulation.
- Acceptation : aucun appel à Zernio ; aucun interrupteur lu ou écrit.

### Lot 4 · Envoi d'un visuel importé — après lot 3 — `sensible-a-fusionner`

- Fichiers : `src/services/publications.ts` (fonction `envoyerVisuelValide` seulement) ; `src/services/envoi-visuel-creneau.ts` ; nouveau `tests/calendrier/import-manuel-envoi-visuel.test.ts`.
- Contenu : un visuel `importe` fait d'images part **en images** sur LinkedIn (pas en PDF) ; un visuel `importe` PDF part en document avec le titre saisi ; textes alternatifs pris sur le visuel importé ; story image inchangée.
- Tests : client Zernio doublé ; corps attendu par réseau (images, document, story, premier commentaire présent ou absent) ; porte fermée = zéro appel.
- Acceptation : les tests d'envoi existants restent verts sans changement d'attente.

### Lot 5 · Envoi d'une vidéo importée depuis le créneau — après lot 4 — `sensible-a-fusionner`

- Fichiers : `src/services/branchement-envoi-calendrier.ts` ; `src/services/publications.ts` (fonction `envoyerReel` seulement : passer `story`, format et durée pour Instagram et les stories) ; nouveau `tests/calendrier/import-manuel-envoi-video.test.ts`.
- Contenu : D3. Les autres vidéos restent écartées avec la même phrase. Accord TikTok et niveau lus sur le créneau (D9). YouTube : Shorts seulement. Brouillon 6 jours avant, puis promotion, comme les visuels.
- Tests : vidéo importée → brouillon puis promotion ; vidéo de l'usine → toujours écartée ; TikTok sans accord → refus avant le réseau ; story vidéo 16:9 → refus avant le réseau.
- Acceptation : aucune ligne pour une vidéo non importée ; aucune modification de `src/fournisseurs/**`.

### Lot 6 · Dépôt multi-fichiers — après lots 1 et 2

- Fichiers : `src/components/calendrier/DepotMedia.tsx` ; nouveau `src/components/calendrier/ApercuFichiers.tsx` ; nouveau `tests/calendrier/depot-multi-fichiers.test.tsx`.
- Contenu : zone de glisser-déposer + bouton « Choisir » (téléphone), `multiple`, ordre modifiable (flèches, pas seulement la souris), vignettes, pastilles de contrôle par réseau coché (B8), conversion PNG → JPEG proposée pour Instagram, envoi au stockage **une seule fois** (D11).
- Tests : 1 image, 12 images, 1 PDF, 1 vidéo 9:16 ; contrôle sur chaque réseau coché ; pas de double envoi.
- Acceptation : lecteur d'écran (noms des vignettes, ordre annoncé) ; cibles de 44 px.

### Lot 7 · Textes par réseau — après lot 1

- Fichiers : `src/components/calendrier/ProposerTexte.tsx` ; `src/services/texte-post.ts` (type `image` et `story` ajoutés à `TypeImporte`) ; `tests/calendrier/cal-27-proposer-texte.test.ts`.
- Contenu : un onglet par réseau ; premier commentaire seulement si `premierCommentairePermis` (B5) ; phrase d'une ligne sinon ; bouton ✨ par réseau ; proposition **sans** phrase de description quand un titre ou le texte des pages existe ; texte alternatif proposé (D7) ; compteur de signes par réseau.
- Tests : YouTube, Pinterest, TikTok et story sans champ de premier commentaire ; premier commentaire seul gardé ; type image bien transmis.
- Acceptation : aucun envoi ; une panne de l'assistant ne bloque rien.

### Lot 8 · Action serveur « importer et programmer » — **après fusion de #2104** et du lot 3

- Fichiers : `src/app/(studio)/calendrier/actions/ajouter.ts` ; `tests/calendrier-ajout-manuel.test.ts`.
- Contenu : `SaisieEntree` reçoit `fichierIds`, `format` (fil, reel, short, story), `textes` (premier commentaire gardé même si le texte est vide), `textesAlternatifs`, `epingle`, `tiktok`, `programmer`. Appelle le service du lot 3, crée le créneau (avec `story`), puis, si `programmer`, `validerEntree` (D1). Renvoie la date de départ chez le diffuseur (B14 : 6 jours avant, marge de 30 min).
- Tests : chaque type ; « Garder en proposé » ; date à moins de 30 min → avertissement clair ; rejeu ; interrupteurs fermés → « programmé dans le Studio, partira quand l'envoi sera ouvert ».

### Lot 9 · Formulaire assemblé — après lots 6, 7, 8 (et #2104 fusionnée)

- Fichiers : `src/components/calendrier/AjouterEntree.tsx` ; nouveau `src/components/calendrier/ChoixReseauxImport.tsx` ; `tests/calendrier/cal-26b-ajout.test.tsx`.
- Contenu : écran de la section 5 ; Pinterest ajouté ; pastilles grisées avec raison ; volets TikTok, Pinterest, LinkedIn PDF ; bouton collant « Programmer ».
- Ouverture en tiroir depuis « + Ajouter » : c'est `page.tsx`, donc **lot F de l'audit UX** (une ligne à lui confier), pas ce lot.

### Lot 10 · Essais d'écran de bout en bout — après lot 9

- Fichiers : nouveau `tests/e2e-ui/calendrier-import-manuel.spec.ts` ; nouveau dossier `tests/e2e-ui/fichiers-import/` (petits fichiers générés par le test : JPEG 1080×1350, PNG, 12 JPEG, PDF 3 pages, MP4 9:16 de 10 s, MP4 16:9 de 10 s, MP4 9:16 de 200 s simulé par mesure doublée).
- Projets « mobile » et « bureau ».

Scénarios (Studio en simulation : le diffuseur simulé reçoit le brouillon, rien de réel ne part) :

| # | Contenu | Réseau | Attendu |
|---|---|---|---|
| E1 | 1 JPEG | LinkedIn | Programmé ; brouillon simulé en **image** ; premier commentaire présent |
| E2 | 1 JPEG | Instagram | Programmé ; texte alternatif exigé puis proposé ; premier commentaire présent |
| E3 | 1 PNG | Instagram | Pastille « à convertir » ; après conversion : programmé en JPEG |
| E4 | 1 JPEG | Facebook | Programmé ; premier commentaire présent |
| E5 | 1 JPEG | Pinterest | Titre, lien du site, tableau demandés ; pas de champ de premier commentaire ; programmé |
| E6 | 1 JPEG | TikTok, YouTube | Pastilles grisées, raison lue à l'écran |
| E7 | 12 JPEG | Instagram | Programmé ; 12 images dans l'ordre choisi |
| E8 | 12 JPEG | Facebook | Refus clair « 10 images au plus » avant « Programmer » |
| E9 | 12 JPEG | LinkedIn | Programmé ; 12 images |
| E10 | PDF 3 pages | LinkedIn | Titre du document demandé ; programmé en document |
| E11 | PDF | Instagram, Facebook | Pastilles grisées, « déposez les pages en JPG » |
| E12 | MP4 9:16 10 s | Instagram (Reel) | Programmé en Reel ; premier commentaire présent |
| E13 | MP4 9:16 10 s | Facebook (Reel) | Programmé en Reel |
| E14 | MP4 9:16 10 s | YouTube Shorts | Programmé ; aucun champ de premier commentaire |
| E15 | MP4 9:16 10 s | TikTok | Accord et confidentialité demandés ; refus sans accord ; programmé avec |
| E16 | MP4 9:16 10 s | Pinterest | Épingle vidéo programmée |
| E17 | MP4 9:16 10 s | LinkedIn | Vidéo programmée ; premier commentaire présent |
| E18 | MP4 9:16 10 s | Instagram + Facebook (Story) | Case Story ; pas de premier commentaire ; programmé en story |
| E19 | JPEG 1080×1920 | Instagram (Story) | Story image programmée |
| E20 | MP4 16:9 10 s | Story ou Short | Refus clair « vertical (9:16) » |
| E21 | MP4 9:16 200 s | YouTube Shorts | Refus clair « 3 minutes au plus » |
| E22 | MP4 16:9 | YouTube long | Pastille grisée « pas encore possible » |
| E23 | Infographie animée MP4 | les 6 réseaux | Mêmes attentes que E12 à E17 |
| E24 | 1 JPEG, texte vide | LinkedIn | Clic « Programmer » : texte proposé, bouton « Programmer avec ce texte » |
| E25 | 1 JPEG, 3 réseaux | LinkedIn + Instagram + Facebook | 3 cartes ; fichier envoyé une fois |
| E26 | 1 JPEG | LinkedIn, « Garder en proposé » | Carte « Proposée », aucun brouillon |
| E27 | 1 JPEG, dans 20 min | LinkedIn | Avertissement « trop proche » avant d'ajouter |
| E28 | tous | téléphone 390 px et bureau 1440 px | Aucun défilement horizontal ; bouton collant visible |

Après chaque scénario : « Retirer la programmation » depuis la carte, puis vérifier qu'elle revient dans « À placer » et que le diffuseur simulé n'a plus le post.

### Essai réel (fiche manuelle, geste du fondateur, hors routine)

Une fois les lots 0 à 9 fusionnés et les interrupteurs ouverts par le fondateur : un contenu par réseau, date à **J+5 à 23:00** (dans la fenêtre de 6 jours, pour que le brouillon soit créé et visible chez Zernio), vérifier dans Zernio le format (ratio, nombre d'images, story, Reel, premier commentaire), puis « Retirer la programmation » dans le Studio et vérifier que le post a disparu chez Zernio (retrait gardé par GET avant, DELETE, GET après : `zernio-client.ts:1095-1127`). Aucune date proche, aucun « publier maintenant ».

---

## 7. Conflits avec les PR en cours

Branches lues après `git fetch origin` le 2026-12-04.

| Branche / PR | Fichiers touchés | Effet sur ce plan |
|---|---|---|
| `calendrier/lot-d-ajout` (#2104) | `actions/ajouter.ts`, `AjouterEntree.tsx`, `AjouterDuJour.tsx`, `charger-plan.ts`, `PlanDuJour.tsx`, tests d'ajout | **Lots 8 et 9 attendent sa fusion.** Elle ajoute `type` sur le créneau et habille le formulaire : on construit dessus. |
| `calendrier/lot-a-pastilles` (#2105) | `BarreFiltres.tsx`, `lire-reseaux.ts`, tests Pinterest | Aucun fichier commun. Lot 9 reprend ses mots (pastille YouTube) après fusion, sans attendre pour coder. |
| `calendrier/lot-g-textes` (#2106) | `CarteEntreeCalendrier.tsx`, `SectionStories.tsx`, `Filtres.tsx`, légende, cibles | Aucun fichier commun. `TYPES_CONTENU` vient de `CarteEntreeCalendrier.tsx` : le lot 9 l'importe seulement. |
| `calendrier/replanifier-serveur` (pas encore poussée ; plan de #2099) | `zernio-client.ts` (zone sensible), `zernio.ts`, `ApercuPublication.tsx`, `apercu-reseau.ts`, `VueAgenda.tsx`, `GrilleSemaine.tsx`, `page.tsx` | Aucun fichier commun en V1. Le lot facultatif « YouTube long / TikTok photo » (D5) **attend sa fusion** (même zone Zernio). |
| `calendrier/lot-hf-chiffres` (pas encore poussée ; lots H et F de #2101) | `page.tsx`, `EnTeteCalendrier.tsx`, `BandeauAujourdhui.tsx`, `GrilleMois.tsx`, bilan | Aucun fichier commun. L'ouverture du formulaire en tiroir depuis « + Ajouter » est **à lui confier** (une ligne dans `page.tsx`). |

Lots qui partent tout de suite : 0, 1, 2, puis 3, 6, 7 dès le lot 1 fusionné. Lots 4 et 5 : après le lot 3, `sensible-a-fusionner`. Lots 8 et 9 : après #2104.

## 8. Zone sensible `src/fournisseurs/**`

Aucun lot de la V1 n'y touche : le fournisseur sait déjà produire tous les corps nécessaires (section 1.5). Seul le lot facultatif D5 (YouTube long, carrousel photo TikTok) devrait modifier `zernio-corps.ts`, avec **relecture Opus obligatoire**, après la fusion de la PR « replanifier » du client Zernio.
