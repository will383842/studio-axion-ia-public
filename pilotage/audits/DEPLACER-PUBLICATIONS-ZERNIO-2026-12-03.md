# Diagnostic : déplacer une publication du calendrier et synchroniser la date avec Zernio

- Fiche : CAL-DEPLACER
- Date : 2026-12-03
- Base examinée : `master` au commit `77bb2e5`
- Nature : rapport seul. Aucun code produit n'est modifié par cette branche.
- Tests lancés : `pnpm install --frozen-lockfile` puis `vitest run` sur les 7 fichiers qui touchent au déplacement
  (`tests/calendrier/cal-11c-deplacer.test.tsx`, `deplacer-publication-locale.test.ts`, `deplacer-publication-locale-apercu.test.tsx`,
  `cal-23-deplacer.test.ts`, `cal-23-deplacer-depuis-apercu.test.tsx`, `tests/carte-calendrier-creneau.test.ts`,
  `tests/carte-calendrier-actions-avertissement.test.ts`) : **157 tests verts**. Aucun d'eux ne couvre le cas qui échoue (voir C2).
- Reproduction : un test jetable (non commité) a rejoué le cas C2 sur Pinterest, Instagram, LinkedIn et Facebook. Résultat identique sur les quatre.

---

## 1. Résumé en cinq lignes

1. **Le glisser-déposer existe mais n'est branché nulle part** : la grille semaine sait déplacer une carte, mais la page ne lui donne jamais la fonction qui enregistre (C1).
2. **Le champ « Déplacer au » de la fiche envoie la demande au mauvais service** pour toute publication déjà confiée à Zernio : le Studio l'envoie au service « publication locale », qui la refuse (« déjà chez le diffuseur »). C'est la cause principale du symptôme, sur **tous les réseaux**, pas seulement Pinterest (C2).
3. **L'heure ne peut jamais changer** : seul un champ de date existe, et tous les services gardent l'heure (C4).
4. **Le Studio ne sait pas modifier la date d'un post chez Zernio** : le client Zernio refuse toute mise à jour d'un post programmé (seule la promotion d'un brouillon est permise). Le seul chemin existant est « retirer chez Zernio puis recréer », et il n'est pas atteignable depuis la grille semaine (C5).
5. **Zernio → Studio** : la synchronisation toutes les 15 minutes lit bien `scheduledFor`, mais, par décision écrite (L0-11), **elle n'applique jamais** la date de Zernio à une publication née dans le Studio : elle la range dans `dateExterne` et sonne la cloche. Le webhook Zernio existe mais n'écoute aucun événement de post (C8, C9).

---

## 2. Diagnostic prouvé

### C1 · Glisser-déposer : présent dans la grille, jamais branché

| Preuve | Ce qu'elle montre |
| --- | --- |
| `src/components/calendrier/GrilleSemaine.tsx:143` | La grille accepte une propriété `onDeplacer?: (entree, jour) => void`. |
| `src/components/calendrier/GrilleSemaine.tsx:191-208` | Règles du dépôt (`peutGlisser`, `decisionDepot`) : même réseau, jour non passé, jour différent. |
| `src/components/calendrier/GrilleSemaine.tsx:219-244` | Classe `GesteDeplacement` (souris, doigt, clavier) : elle ne fait que **proposer** un jour à `onDeplacer`. |
| `src/components/calendrier/GrilleSemaine.tsx:409-410` | **Sans `onDeplacer`, la grille est rendue sans geste** (`corpsGrille(p, undefined)`). |
| `src/components/calendrier/ApercuPublication.tsx:454` | Seul endroit où la page rend `GrilleSemaine` : **aucun `onDeplacer` n'est passé**. |
| `src/app/(studio)/calendrier/page.tsx:244` | La vue semaine passe par `SemaineAvecApercu` (donc par la ligne ci-dessus). |
| `src/app/(studio)/calendrier/page.tsx:351` et `src/components/calendrier/GrilleMois.tsx` | La vue mois n'a aucun geste de déplacement (rien à brancher). |
| `src/components/calendrier/DecalerEntree.tsx:117` | Le bouton clavier « Déplacer » (`BoutonDeplacer`) est défini mais **n'est importé par aucun écran** (seulement par `tests/calendrier/cal-11c-deplacer.test.tsx`). |

Conclusion : sur ordinateur, une carte ne peut pas être saisie. Ce n'est pas un refus serveur, c'est un fil jamais raccordé.

### C2 · Champ « Déplacer au » de la fiche : mauvais aiguillage (cause principale)

Chaîne complète, prouvée :

1. La grille semaine ne reçoit **que** des entrées de clé `publication:<id>|<réseau>` : `page.tsx:160-175` construit la semaine depuis `listerCalendrier` puis `entreeDepuisPublication`, qui écrit `cle: \`publication:${p.id}|${p.reseau}\`` (`src/components/calendrier/apercu-reseau.ts:380`). Aucune entrée `creneau:` n'arrive dans la grille.
2. Pour une publication déjà confiée à Zernio (`via: "zernio"`, `etatEnvoi: "envoye"`, `idExterne` rempli, statut `programmee`), l'état affiché est `programme`. La règle `estPublicationLocaleDeplacable` (`apercu-reseau.ts:159-169`) ne regarde ni `via` ni `envoyeChezZernio` : elle répond **vrai**. Le champ de date est donc **actif** (`ApercuPublication.tsx:266-275`) et la phrase dessous dit « seul le calendrier du Studio change » (`PHRASE_DEPLACER_LOCAL`, `apercu-reseau.ts:137`), ce qui est faux pour ce post.
3. `changerDate` (`ApercuPublication.tsx:384-433`) teste d'abord `locale` (ligne 388) et appelle `deplacerPublicationLocaleAction` (lignes 409-411). La branche « programmée » (CAL-23, qui sait parler à Zernio) n'est jamais atteinte : `estProgrammeeDeplacable` exige une clé `creneau:` (`apercu-reseau.ts:143-152`), absente de la grille.
4. Le service local refuse : `indiceEnvoi` rend `"diffuseur"` dès que `p.via === "zernio"` (`src/services/deplacer-publication-locale.ts:90-91`), d'où le refus ligne 133 : **« Cette publication est déjà chez le diffuseur : elle ne se déplace pas d'ici. »** La carte revient à son jour.

Reproduction (test jetable, non commité) : sur Pinterest, Instagram, LinkedIn et Facebook, `estPublicationLocaleDeplacable` = vrai, `estProgrammeeDeplacable` = faux, et `deplacerPublicationLocale` rend `{ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.dejaChezDiffuseur }`.

À noter : l'action CAL-23 `deplacerProgrammationAction` sait déjà traiter une clé `publication:` (elle retrouve le créneau par `creneauDeLaCarteServeur`, `src/app/(studio)/calendrier/actions/deplacer.ts:36-42` et `60-71`). C'est seulement l'aiguillage côté écran qui ne l'appelle pas.

### C3 · Publication locale reliée à un créneau : refus qui renvoie vers un bouton absent

Même chemin local, cas « ligne `manuel` encore dans le Studio, mais avec un créneau d'envoi » : refus `creneauLie` (`deplacer-publication-locale.ts:155-160`), phrase « déplacez le créneau depuis sa carte de créneau (« Décaler ») ». Or la grille semaine ne montre aucune carte de créneau (point 1 de C2). Le propriétaire se retrouve sans geste possible.

### C4 · L'heure ne change jamais

- Le champ est `type="date"` seul (`ApercuPublication.tsx:266-275`), avec la phrase « L'heure ne change pas. » (ligne 277, et `apercu-reseau.ts:132` et `137`).
- Le service local garde l'heure de Paris (`deplacer-publication-locale.ts`, calcul `heureDeParis(p.date)` puis `instantParis(nouveauJour, heure)`).
- CAL-23 garde l'heure de chaque réseau (`actions/deplacer.ts:59`, commentaire « l'heure de Paris de chaque réseau est gardée »).

### C5 · Aucune mise à jour de date chez Zernio

| Preuve | Ce qu'elle montre |
| --- | --- |
| `src/fournisseurs/publication/zernio-client.ts:6-8` | « tout PUT /v1/posts/{id} est refusé par la porte publique et réservé à `promouvoir()` ». |
| `zernio-client.ts:437-463` | Seules deux formes de PUT existent : `{ isDraft: false, scheduledFor }` (promotion) et `{ mediaItems }`. Un `{ scheduledFor }` seul est refusé avant le réseau. |
| `zernio-client.ts:786` | Toute tentative de PUT par la porte publique lève « PUT d'un post réservé à promouvoir() ». |
| `zernio-client.ts:1034` | `promouvoir()` refuse un post qui n'est plus un brouillon (« Le post n'est plus un brouillon »). Un post **programmé** ne peut donc pas être re-daté. |
| `src/services/deplacer-programmation.ts:1-20` | CAL-23 fait « annuler puis recréer » : `retirer()` (DELETE chez Zernio, `zernio-client.ts:1095-1107`), nouvelle version du créneau, puis le tour d'envoi recrée le post plus tard. |
| `deplacer-programmation.ts:330` | Sans port de retrait, rien ne bouge si un post existe chez Zernio. |
| `docs/adr/0003-zernio-put-promotion.md:68`, `docs/adr/0004-zernio-garde-fous-envoi.md:21` (D6) | La liste fermée est une **décision écrite** : l'élargir demande un amendement d'ADR. |

Ce que dit l'API (extrait commité `docs/zernio/openapi-extrait-1.418.1.json`, route `PUT /v1/posts/{postId}`) : « Draft, scheduled, failed, partial, and cancelled posts can be edited » ; `scheduledFor` et `timezone` sont acceptés ; `isDraft` omis garde l'état ; les mises à jour hors brouillon relancent la validation par réseau (réponse 400 possible) ; un `platforms[].scheduledFor` propre à un réseau peut surcharger la date générale. Une mise à jour **en place** est donc possible côté Zernio ; c'est le Studio qui se l'interdit.

Limites du chemin CAL-23 actuel, même s'il était atteignable : il déplace **tout le créneau** (tous ses réseaux à la fois), il supprime le post chez Zernio (nouvel identifiant, épingle Pinterest recréée en brouillon), et il ne change que le jour.

### C6 · Vidéos (Reels, TikTok, YouTube, Shorts)

`apercu-reseau.ts:208-209` et `129` : une publication `type: "video"` affiche « Cette publication se déplace depuis sa vidéo : ouvrez-la pour changer sa date. » et le champ est désactivé. Aucune page vidéo n'offre de champ de date (aucun `type="date"` ni action de reprogrammation sous `src/app/(studio)/videos/`). Les vidéos ne se déplacent donc **nulle part**.

### C7 · Publications reprises de Zernio (« rapatriées »)

`ApercuPublication.tsx:252-261` (fiche en lecture seule, phrase `PHRASE_LECTURE_SEULE_DIFFUSEUR`, `apercu-reseau.ts:329`) et `GrilleSemaine.tsx:191-194` (`peutGlisser` faux). Choix délibéré (RAP-3) : elles se déplacent chez Zernio, et le Studio suit (voir C8).

### C8 · Téléphone (vue Agenda)

`page.tsx:232` rend `VueAgenda` **sans** `onChangerDate` ; `VueAgenda.tsx:90-94` affiche alors « Pour changer la date, ouvrez la vue Semaine. » (`VueAgenda.tsx:44`). Aucun déplacement possible sur téléphone.

### C9 · Zernio → Studio

| Preuve | Ce qu'elle montre |
| --- | --- |
| `src/services/zernio.ts:74`, `585-588` | `synchroniserEtatsZernio` tourne au plus toutes les 15 minutes. |
| `src/services/boucle.ts:314` | Lancée par la boucle de fond du Studio. |
| `src/app/(studio)/calendrier/actions/relire-diffuseur.ts:31` | Relecture forcée, mais le bouton (`BoutonRelireDiffuseur`) n'apparaît que dans `BandeauEcartDiffuseur.tsx:47`, donc seulement quand un écart est signalé. Rien ne relit à l'ouverture de la page. |
| `src/services/zernio.ts:725-746` | **L0-11** : pour une publication née dans le Studio, la date du Studio fait foi ; un écart de plus de 60 s (`ECART_DATE_TOLERE_MS`, ligne 76) est rangé dans `dateExterne` et produit une cloche « Date différente chez le diffuseur ». **La date du calendrier ne bouge pas.** Seule une rapatriée suit Zernio (RAP-2). Décision tracée dans `pilotage/journal/L0-11.md`. |
| `src/app/api/crochets/zernio/route.ts` + `src/services/parcours-mot.ts:143-147` | Un webhook Zernio signé existe, mais il ne traite que `workflow.run.completed`, `comment.received` et `message.received`, et il est éteint sauf interrupteurs `PARCOURS_MOT_ENABLED` / `MOTS_ENABLED`. Aucun événement de post n'est lu. |

### Réponses directes aux questions de la mission

- Le glisser-déposer existe-t-il ? **Oui** (grille semaine, souris, doigt et clavier). Est-il branché ? **Non** (C1).
- Pourquoi le déplacement échoue-t-il ? **Mauvais aiguillage de l'écran** vers le service local, qui refuse toute publication déjà chez Zernio (C2) ; refus « créneau lié » sans bouton accessible (C3). Ce n'est pas un cadenas d'affichage et ce n'est pas propre à Pinterest. Une publication **publiée** ou **passée** est en plus verrouillée exprès (`FicheEntree.tsx:115-122`), ce qui est voulu.
- Existe-t-il une action serveur de replanification qui appelle Zernio ? **Oui, en partie** : `deplacerProgrammationAction` (CAL-23) retire chez Zernio puis laisse le tour d'envoi recréer. Elle ne fait pas de mise à jour en place, ne change pas l'heure, déplace tout le créneau, et l'écran ne l'appelle pas pour les cartes de la grille.
- Existe-t-il une synchro Zernio → Studio ? **Oui, toutes les 15 minutes**, mais elle **n'applique pas** `scheduledFor` aux publications du Studio (L0-11). Pas de webhook de post.

---

## 3. Décisions à faire valider par le propriétaire avant le code

| N° | Décision | Pourquoi elle est nécessaire |
| --- | --- | --- |
| D1 | Autoriser une nouvelle forme de `PUT /v1/posts/{id}` : `{ scheduledFor }` seul, sur un post **programmé** à nous. Amendement de l'ADR-0003 (D5) et de l'ADR-0004 (D6), par une nouvelle ADR `docs/adr/0017-zernio-replanification.md`. | Sans elle, la mise à jour chez Zernio (besoin 2) est impossible sans supprimer le post. |
| D2 | Autoriser une modification de `src/fournisseurs/publication/zernio-client.ts` (zone interdite aux lots ordinaires). | Le nouvel appel vit dans le client à liste fermée. Voir Lot 1. |
| D3 | Amender L0-11 : quand la date change **chez Zernio** pour un post du Studio, le calendrier du Studio suit (au lieu de `dateExterne` + cloche). | Besoin 3. Sans cette décision, la synchro continue d'ignorer la date de Zernio. Proposition : interrupteur `zernio.date_suit_diffuseur` (paramètre, défaut **vrai** une fois la décision prise). |
| D4 | Pinterest : un post programmé (épingle pas encore partie) peut être re-daté par ce PUT. L'ADR-0015 interdit seulement `POST /v1/posts/{id}/edit` et la modification d'une épingle **déjà envoyée** à Pinterest. | Lever le doute par écrit dans la même ADR. |
| D5 | Vidéos : les inclure dans le même geste (même service, même PUT) ou garder « depuis sa vidéo ». | Le plan ci-dessous les **inclut** (Reels, TikTok, YouTube) : le PUT ne touche que la date, pas le média. À confirmer. |

Aucune décision ne touche `src/domaine/types.ts`, `package.json`, le lockfile, `.github/**`, `scripts/**` ni les `Dockerfile*`.

---

## 4. Règles communes (pour tous les lots)

1. **Jamais une publication publiée** : refus si `statut` local est `publiee`, ou si le post relu chez Zernio n'est pas `scheduled` (ou `draft`, voir R6).
2. **Jamais une date passée** : la nouvelle date doit être ≥ maintenant + 30 minutes (même marge que `PROMOTION_MARGE_MIN_MS`, `zernio-client.ts:304`), sinon Zernio publierait tout de suite. La date d'origine ne doit pas être passée non plus.
3. **Fuseau Europe/Paris** : la saisie est un jour `AAAA-MM-JJ` et une heure `HH:MM` de Paris ; l'instant envoyé est calculé par `instantParis` (`src/lib/horloge-paris.ts`) puis écrit en ISO UTC à la seconde avec `Z` (format exigé par la garde existante). Heure d'été et d'hiver testées (fin mars et fin octobre). Une heure inexistante (saut de printemps) est refusée.
4. **Idempotence** : chaque demande porte une `cleFormulaire` (`/^[A-Za-z0-9_-]{1,64}$/`, comme `actions/deplacer.ts:19`). Marque `replanification:<publicationId>:<cleFormulaire>` = instant visé, dans `parametres` (même procédé que `deplacer-publication-locale.ts:104-115`). Rejeu = « déjà fait », aucun appel. Si Zernio porte déjà l'instant visé (GET avant), pas de PUT.
5. **Échec chez Zernio = rien ne change dans le Studio** : l'ordre est toujours GET avant → PUT → GET après → écritures locales. Tout refus, délai dépassé ou réponse ambiguë avant le GET après laisse le Studio intact et renvoie un message clair (tableau des messages en Lot 3). Si Zernio a changé mais que l'écriture locale échoue : une seconde tentative, puis marque « à vérifier » et cloche ; la synchro (Lot 8) remettra le Studio à la date de Zernio.
6. **Brouillon chez Zernio** (épingles Pinterest en attente de validation, `status: "draft"`) : aucun PUT. On change seulement la date du journal d'envoi (`EnvoiPlanifie.jour` / `heure`), puisque la promotion relit cette date (`promouvoir()`).
7. **Un seul réseau bouge** : on déplace la publication d'un réseau, pas tout le créneau (contrairement à CAL-23).
8. **Interrupteurs** : `zernio.envoi_autorise` faux ⇒ refus clair, rien ne change (le client lève déjà `envoi-coupe`).
9. **Verrou et concurrence** : action sous `sousVerrou` ; écriture locale conditionnelle (même idée que `ecrireSiInchange`, `zernio.ts:256`) : si la publication a changé entre la lecture et l'écriture, refus « la publication vient de changer, rechargez ».
10. **Dépôt public** : aucune clé, aucun identifiant de compte, aucun prix ni nom de client dans les tests, les messages ou les journaux (identifiants de test fictifs).

---

## 5. Plan d'implémentation (lots à fichiers disjoints)

Ordre : Lot 0 → Lot 1 → Lot 2 → Lot 3 → Lot 4 → (Lots 5, 6 en parallèle) → Lots 7, 9 **après fusion** → Lot 8 → Lot 10 (facultatif).

Fichiers signalés « en cours de modification par d'autres PR » : `GrilleSemaine.tsx`, `BilanSemaine.tsx`, `EnTeteCalendrier.tsx`, `AlerteCadence.tsx`, `page.tsx`. Seuls les **Lots 7 et 9** y touchent (`GrilleSemaine.tsx`, `page.tsx`) : ils sont marqués **« après fusion »**.

### Lot 0 · Décision écrite (docs seulement)

- Créer `docs/adr/0017-zernio-replanification.md` : D1, D3, D4, D5 ci-dessus ; amendements ADR-0003 D5, ADR-0004 D6, journal L0-11, ADR-0014 (le dépôt enregistre désormais par la nouvelle action, plus par L4-06 seul).
- Aucun code. Statut « brouillon (à valider par le fondateur) ».

### Lot 1 · Client Zernio : `replanifier()` — **ZONE INTERDITE `src/fournisseurs/**`, accord explicite D2 requis**

Fichiers : `src/fournisseurs/publication/zernio-client.ts` ; nouveau `tests/zernio/replanifier.test.ts` ; mise à jour des tests de liste fermée existants (`tests/zernio/z1c-promotion.test.ts`, chercher « hors de la liste fermée » et « réservé à promouvoir »).

```ts
export interface DemandeReplanificationZernio {
  postId: string;
  /** Clé du journal (= metadata.studioCle du post) : le post doit être à nous. */
  cleJournal: string;
  /** Instant actuel attendu chez Zernio (ISO) : sinon conflit, rien n'est écrit. */
  dateAttendue: string;
  /** Nouvel instant, ISO UTC à la seconde avec Z, ≥ maintenant + 30 min. */
  scheduledFor: string;
}
export type ResultatReplanificationZernio =
  | { etat: "replanifie"; post: PostZernio }
  | { etat: "deja-fait"; post: PostZernio }
  | { etat: "refuse"; raison: string }          // garde non tenue : rien n'a été envoyé
  | { etat: "conflit"; raison: string; post: PostZernio } // date chez Zernio ≠ dateAttendue
  | { etat: "a-verifier"; raison: string; post?: PostZernio };
// dans ClientZernio :
replanifier(d: DemandeReplanificationZernio): Promise<ResultatReplanificationZernio>;
```

Règles : interrupteur `envoi_autorise` d'abord ; GET avant ; `status === "scheduled"` ; `metadata.origine` dans `ORIGINES_PROMOUVABLES` ; `metadata.studioCle === cleJournal` ; un seul réseau dans `platforms` et **aucun** `platforms[0].scheduledFor` différent de la date générale (sinon `a-verifier` : la surcharge par réseau garderait l'ancienne date) ; `scheduledFor` avant = `dateAttendue` à 60 s près (sinon `conflit`) ; déjà à la date visée ⇒ `deja-fait` ; PUT corps **exactement** `{ scheduledFor }` (nouvelle route `"replanifier-post"` dans `routeDuPut`, joignable seulement depuis `replanifier()`, comme `promouvoir()`) ; filtre des mots interdits inchangé ; 400 de validation par réseau ⇒ `refuse` avec le motif lisible (`zernio-motifs-refus.ts`) ; 5xx ou délai ⇒ GET après obligatoire, jamais de renvoi à l'aveugle ; GET après : `scheduledFor` = demandé à 1 s près et `status === "scheduled"`, sinon `a-verifier`.

Tests (sans réseau, `fetch` doublé) : forme du corps exacte ; refus avant réseau pour `{ scheduledFor, content }`, `{ scheduledFor, isDraft: true }`, date < 30 min, post `published`, post `draft`, origine étrangère, clé différente, surcharge par réseau ; `conflit` ; `deja-fait` sans PUT ; 400 ⇒ `refuse` ; 503 puis GET après ⇒ `a-verifier` ; interrupteur coupé ⇒ aucune requête ; la porte publique `requete()` refuse toujours `{ scheduledFor }`.

### Lot 2 · Règles pures de replanification

Fichiers : nouveau `src/domaine/calendrier/replanification.ts` ; nouveau `tests/calendrier/replanification-regles.test.ts`.

```ts
export type CheminReplanification = "local" | "zernio-programme" | "zernio-brouillon";
export type RefusReplanification = "publiee" | "passee" | "date-passee" | "trop-proche" | "jour-illisible" | "heure-illisible"
  | "heure-inexistante" | "rapatriee" | "en-cours" | "a-verifier" | "retiree" | "simulation" | "inchangee";
export function instantVise(jour: string, heure: string): { ok: true; iso: string } | { ok: false; refus: "jour-illisible" | "heure-illisible" | "heure-inexistante" };
export function controlerDate(isoVise: string, isoActuel: string, maintenant: Date): RefusReplanification | null; // règles 1-2
export function cheminDe(p: Pick<Publication, "statut" | "via" | "etatEnvoi" | "idExterne" | "rapatrieeLe" | "retireeLe">): CheminReplanification | RefusReplanification;
export const PHRASES_REPLANIFICATION: Readonly<Record<RefusReplanification | "conflit" | "zernio-refuse" | "zernio-a-verifier" | "envoi-coupe" | "ecriture", string>>;
```

`cheminDe` : `via` `manuel` sans indice d'envoi ⇒ `local` ; `via: "zernio"`, `etatEnvoi: "envoye"`, `idExterne`, statut `programmee` ⇒ `zernio-programme` ; statut `brouillon` chez Zernio ⇒ `zernio-brouillon` ; `etatEnvoi` `en-cours` / `a-verifier` ⇒ refus ; rapatriée ⇒ `rapatriee` (elle se déplace chez Zernio) ; `simulation` ⇒ `simulation`. Aucun import de fournisseur.

Tests : heure d'été / d'hiver (29/03/2026 et 25/10/2026), heure inexistante 02:30 le 29/03/2026, marge 30 min à la minute près, chaque chemin, chaque refus.

### Lot 3 · Service `replanifierPublication`

Fichiers : nouveau `src/services/replanifier-publication.ts` ; nouveau `tests/calendrier/replanifier-publication.test.ts`.

```ts
export interface DemandeReplanification { publicationId: string; reseau: IdReseau; jour: string; heure: string; cleFormulaire: string }
export type ResultatReplanification =
  | { ok: true; etat: "replanifie" | "deja-fait" | "inchange"; message: string; publicationId: string; date: string }
  | { ok: false; etat: "refuse" | "conflit" | "a-verifier"; message: string; ecritures?: boolean };
export interface DepsReplanification {
  publication(id: string): Promise<Publication | null>;
  envoiDeLaPublication(p: Publication): Promise<EnvoiPlanifie | null>; // par p.cleEnvoi = cleDiffuseur
  creneau(id: string): Promise<CreneauPlan | null>;
  zernio: Pick<ClientZernio, "replanifier"> | null; // null = Lot 1 absent : chemin Zernio refusé
  appliquer(lot: LotEcritures): Promise<void>;
  etats: { lire(cle: string): Promise<string | undefined>; noter(cle: string, valeur: string): Promise<void> };
  notifier(n: { titre: string; message: string; lien: string }): Promise<void>; // cloche seulement
  maintenant(): Date;
}
export async function replanifierPublication(d: DepsReplanification, demande: DemandeReplanification): Promise<ResultatReplanification>;
export async function depsReplanificationServeur(): Promise<DepsReplanification>;
export const replanifierPublicationServeur: (demande: DemandeReplanification) => Promise<ResultatReplanification>;
```

Déroulé : rejeu (règle 4) → lecture → `cheminDe` → `instantVise` + `controlerDate` → selon le chemin :
- `local` : écriture `Publication.date` ; si un créneau est relié (même filtre que `creneauDeLaCarte`, `carte-calendrier-creneau.ts:46-55`), écrire aussi `heuresParReseau[reseau]` et l'`EnvoiPlanifie` (`jour`, `heure`) de ce réseau, **dans le même lot**. Cela remplace le refus `creneauLie` (C3).
- `zernio-programme` : `zernio.replanifier({ postId: p.idExterne, cleJournal: p.cleEnvoi, dateAttendue: p.date, scheduledFor })`. Seulement si `replanifie` ou `deja-fait` : un seul lot local (`Publication.date` = nouvel instant, `dateExterne` retiré, `modifieLe` ; `EnvoiPlanifie.jour` / `heure` ; `heuresParReseau[reseau]` du créneau, `jourVise` recalculé = plus petit jour de Paris des heures du créneau). Même clé d'envoi, même version (le post garde son identifiant).
- `zernio-brouillon` : aucun appel ; même lot local (règle 6).
- Échec local après succès Zernio : une nouvelle tentative, puis marque `replanification-a-verifier:<id>` et cloche ; `{ ok: false, etat: "a-verifier", ecritures: false }`.

Messages (exemples, à reprendre tels quels dans `PHRASES_REPLANIFICATION`) : succès « Déplacée au jeudi 10 décembre à 09:30 (heure de Paris), aussi chez Zernio. » ; refus Zernio « Zernio a refusé le changement de date : <motif>. Rien n'a été changé. » ; injoignable « Zernio ne répond pas. Rien n'a été changé dans le Studio : réessayez dans un instant. » ; conflit « La date a déjà été changée chez Zernio. Rien n'a été changé : rechargez la page. » ; envoi coupé « L'envoi vers Zernio est coupé dans les Réglages : rien n'a été changé. ».

Tests (tout doublé) : chaque chemin ; Zernio `refuse` / `conflit` / `a-verifier` / exception ⇒ **zéro écriture** (`appliquer` jamais appelé) ; rejeu ⇒ un seul appel Zernio ; publiée ⇒ refus sans appel ; date passée et < 30 min ⇒ refus sans appel ; créneau multi-réseaux : seul le réseau visé bouge ; échec d'écriture locale après succès Zernio ⇒ marque + cloche ; aucun appel quand `zernio === null` sur le chemin Zernio.

### Lot 4 · Action serveur

Fichiers : nouveau `src/app/(studio)/calendrier/actions/replanifier.ts` ; nouveau `tests/calendrier/replanifier-action.test.ts`.

```ts
"use server";
export async function replanifierPublicationAction(cle: string, jour: string, heure: string, cleFormulaire: string): Promise<Resultat<{ message: string; date: string }>>;
```

`exigerSession()` ; `essayer(() => sousVerrou(...))` ; `lireCleFiche(cle)` doit être d'origine `publication` (une clé `creneau:` garde CAL-23) ; codes `REPLANIFICATION_REFUSEE`, `REPLANIFICATION_CONFLIT`, `REPLANIFICATION_A_VERIFIER` ; `revalidatePath("/calendrier")` au succès et si `ecritures`. Tests : session exigée, clé illisible, clé `creneau:` refusée, codes rendus, revalidation.

### Lot 5 · Fiche de la publication : date + heure, bon aiguillage, glisser branché

Fichiers : `src/components/calendrier/ApercuPublication.tsx`, `src/components/calendrier/apercu-reseau.ts` ; nouveau `tests/calendrier/replanifier-depuis-apercu.test.tsx` ; mise à jour de `tests/calendrier/deplacer-publication-locale-apercu.test.tsx` et `cal-23-deplacer-depuis-apercu.test.tsx` si leurs attentes de phrase changent. (Aucun fichier de la liste « en cours ».)

- `apercu-reseau.ts` : nouveau champ `replanifiable?: true` posé par `entreeDepuisPublication` quand `cheminDe(p)` (Lot 2) est un chemin et que le jour n'est pas passé ; `estPublicationLocaleDeplacable` exclut `envoyeChezZernio` (corrige C2 même si la suite tarde) ; nouvelles phrases « La date et l'heure changent aussi chez Zernio. » / « Rien n'est encore parti : seul le calendrier du Studio change. ».
- `ApercuPublication.tsx` :
  - le champ « Déplacer au » devient deux champs (`type="date"` `min={aujourdhui}` + `type="time"` `step={300}`) et un bouton **« Enregistrer la date »** (plus d'enregistrement à chaque `onChange`) ; libellés reliés (`htmlFor`), message en `role="status"` / `role="alert"` (déjà présent) ; nouvelle propriété `onChangerDateHeure?: (jour: string, heure: string) => void` (l'ancienne `onChangerDate` reste pour `FicheRapatriees.tsx` et `VueAgenda.tsx`) ;
  - `SemaineAvecApercu` : nouvelle injection `replanifier = replanifierPublicationAction` ; aiguillage : entrée `replanifiable` ⇒ `replanifier` ; clé `creneau:` ⇒ CAL-23 / L4-06 comme aujourd'hui ; sinon phrase de verrou. Affichage optimiste puis retour arrière si refus (mécanisme `deplacements` existant, étendu à l'heure) ;
  - **branchement du glisser** : passer `onDeplacer={(e, jour) => replanifier(e.cle, jour, e.heure, crypto.randomUUID())}` (heure gardée) et `onAnnulerDeplacement` (remet l'ancien jour par la même action, nouvelle clé) à `<GrilleSemaine>` ligne 454. C'est un changement dans `ApercuPublication.tsx` seulement : `GrilleSemaine.tsx` sait déjà faire.
- Tests : C2 rejoué (carte Zernio ⇒ appel `replanifier`, jamais `deplacerLocale`) pour Pinterest, Instagram, LinkedIn, Facebook, TikTok, YouTube ; refus ⇒ carte revenue + message ; date passée bloquée côté écran ; heure modifiée transmise ; dépôt d'une carte (doublure de `GesteDeplacement.lacher`) ⇒ appel avec l'heure d'origine ; annulation 10 s (ADR-0014).

### Lot 6 · Téléphone (vue Agenda)

Fichiers : `src/components/calendrier/VueAgenda.tsx` ; nouveau `tests/calendrier/agenda-replanifier.test.tsx`.

`VueAgenda` reçoit une injection par défaut `replanifier = replanifierPublicationAction` (comme `SemaineAvecApercu`) et passe `onChangerDateHeure` à la fiche ; plus besoin de `page.tsx` (C8). Le message « ouvrez la vue Semaine » ne reste que pour une entrée non replanifiable.

### Lot 7 · Grille semaine : qui peut glisser — **APRÈS FUSION (touche `GrilleSemaine.tsx`)**

Fichiers : `src/components/calendrier/GrilleSemaine.tsx` ; test `tests/calendrier/grille-glisser-replanifiable.test.tsx`.

`peutGlisser` (ligne 191) : exige en plus `entree.replanifiable === true` ou une clé `creneau:` ; la carte non déplaçable n'a ni poignée ni `aria-grabbed`, et l'annonce clavier dit pourquoi. Sans ce lot, le Lot 5 fonctionne déjà : une carte non déplaçable lâchée reçoit simplement le refus du serveur.

### Lot 8 · Synchro Zernio → Studio : la date de Zernio s'applique (après décision D3)

Fichiers : nouveau `src/services/aligner-date-diffuseur.ts` ; `src/services/zernio.ts` (bloc lignes 725-746 seulement, appel du nouveau module) ; `tests/calendrier/synchro-date-verite.test.ts` (attentes L0-11 à réécrire) ; nouveau `tests/calendrier/aligner-date-diffuseur.test.ts`.

```ts
export function changementDateDepuisDiffuseur(p: Publication, post: PostZernio, o: { suitDiffuseur: boolean; replanificationEnVol: boolean }):
  | { genre: "aucun" }
  | { genre: "suivre"; date: string }          // le calendrier prend la date de Zernio
  | { genre: "signaler"; dateExterne: string }; // comportement L0-11 actuel
export async function appliquerDateDiffuseur(d: DepsAlignement, p: Publication, date: string): Promise<boolean>; // Publication + EnvoiPlanifie + créneau, un seul lot
```

Règles : seulement statut `programmee` (ou `brouillon` chez Zernio) et post non publié ; écart > `ECART_DATE_TOLERE_MS` ; `suitDiffuseur` lu dans le paramètre `zernio.date_suit_diffuseur` ; **jamais** pendant une replanification du Studio (marque du Lot 3 encore « en vol » ou plus récente que la lecture) ; journal « Déplacée chez Zernio : ancienne → nouvelle (heure de Paris) » et cloche d'information (pas d'alerte). Interrupteur faux ⇒ comportement L0-11 inchangé.

### Lot 9 · Relecture à l'ouverture du calendrier — **APRÈS FUSION (touche `page.tsx`)**

Fichiers : nouveau `src/components/calendrier/RelectureAuChargement.tsx` (client, sans rendu visible sauf statut discret) ; nouveau `src/app/(studio)/calendrier/actions/relire-dates.ts` ; `src/app/(studio)/calendrier/page.tsx` (une ligne : rendre `<RelectureAuChargement />` dans la vue semaine) ; test `tests/calendrier/relecture-au-chargement.test.tsx`.

`relireDatesAction()` : `exigerSession()`, relecture limitée aux publications de la plage affichée, au plus une fois toutes les 5 minutes (horodatage dans `parametres`), sans `complet: true` (budget de requêtes). Au retour, si au moins une date a changé, `router.refresh()`.

### Lot 10 (facultatif) · Webhook de post Zernio

Fichiers : `src/app/api/crochets/zernio/route.ts` ; nouveau `src/services/crochet-posts-zernio.ts` ; test associé.

À ne lancer qu'après vérification, par une session qui peut joindre la documentation Zernio, des événements de post réellement envoyés (l'extrait commité cite `post.scheduled` et `post.status`, sans contrat). Le crochet ne fait **pas** confiance au contenu : il dépose seulement « relire le post X » ; la relecture passe par le Lot 8. Signature vérifiée comme aujourd'hui (`recevoirCrochetZernio`). Réglage d'abonnement aux webhooks chez Zernio : fait à la main par le propriétaire (la liste fermée D6 refuse `webhooks/*`).

---

## 6. Tableau des lots

| Lot | Fichiers | Dépend de | Zone sensible |
| --- | --- | --- | --- |
| 0 | `docs/adr/0017-zernio-replanification.md` | — | décision fondateur |
| 1 | `src/fournisseurs/publication/zernio-client.ts`, `tests/zernio/replanifier.test.ts`, tests de liste fermée | 0 | **`src/fournisseurs/**` interdit : accord D2 requis** |
| 2 | `src/domaine/calendrier/replanification.ts` + test | 0 | — |
| 3 | `src/services/replanifier-publication.ts` + test | 1, 2 | — |
| 4 | `src/app/(studio)/calendrier/actions/replanifier.ts` + test | 3 | — |
| 5 | `ApercuPublication.tsx`, `apercu-reseau.ts` + tests | 4 | — |
| 6 | `VueAgenda.tsx` + test | 4 | — |
| 7 | `GrilleSemaine.tsx` + test | 5 | **après fusion** |
| 8 | `src/services/aligner-date-diffuseur.ts`, `src/services/zernio.ts` + tests | 0 (D3), 2 | — |
| 9 | `RelectureAuChargement.tsx`, `actions/relire-dates.ts`, `page.tsx` + test | 8 | **après fusion** |
| 10 | `api/crochets/zernio/route.ts`, `services/crochet-posts-zernio.ts` | 8 | facultatif |

Aucun lot ne touche `src/domaine/types.ts`, `BilanSemaine.tsx`, `EnTeteCalendrier.tsx`, `AlerteCadence.tsx`, `package.json`, le lockfile, `.github/**`, `scripts/**` ni `Dockerfile*`.

## 7. Correctif minimal possible tout de suite (si les décisions tardent)

Sans D1 / D2, les Lots 2 à 5 peuvent être livrés avec `zernio: null` pour le chemin `zernio-programme` **remplacé** par l'action CAL-23 existante (`deplacerProgrammationAction`, retrait puis recréation, tout le créneau, jour seulement) : le Lot 5 corrige l'aiguillage (C2), branche le glisser (C1), et le propriétaire peut au moins changer le jour d'une publication déjà chez Zernio. L'heure et la mise à jour en place attendent le Lot 1.
