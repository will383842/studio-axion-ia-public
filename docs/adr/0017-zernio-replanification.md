# ADR-0017 · Replanification d'une publication : la date change aussi chez Zernio

- Statut : validée par le fondateur le 03/12/2026
- Date : 2026-12-03
- Chantier : CAL-REPLANIFIER-SERVEUR (déplacer une publication du calendrier, date et heure, tous réseaux), suite du diagnostic CAL-DEPLACER
- Amende : ADR-0003 (D5), ADR-0004 (D6), ADR-0014, le journal `pilotage/journal/L0-11.md`. Précise : ADR-0015.

## Contexte

Le Studio sait déplacer une publication locale, mais pas celle qui est déjà confiée à Zernio : le client Zernio refuse tout `PUT /v1/posts/{id}` autre que la promotion d'un brouillon, et le seul chemin existant (retirer puis recréer) change l'identifiant du post, déplace tout le créneau et ne garde que le jour. Dans l'autre sens, la synchronisation range la date de Zernio dans `dateExterne` sans jamais la suivre (L0-11). L'API Zernio accepte pourtant la mise à jour en place d'un post programmé.

## Décision

**D1 · Une nouvelle forme de PUT.** `PUT /v1/posts/{id}` avec le corps exactement `{ scheduledFor }` est permis, sur un post **programmé** qui est à nous. Elle n'existe que dans `replanifier()` du client Zernio (route `replanifier-post`), jamais par la porte publique `requete()`. Garde, dans l'ordre : interrupteur `zernio.envoi_autorise` ; lecture avant (statut `scheduled`, origine Studio ou import Buffer, `metadata.studioCle` égale à la clé du journal, un seul réseau, aucune date propre au réseau qui diffère) ; date attendue égale à celle lue (60 s près), sinon conflit ; nouvelle date à la seconde, en UTC avec `Z`, au moins 30 minutes dans le futur ; filtre des mots interdits inchangé ; lecture après, seul juge (statut `scheduled` et date demandée à 1 s près). Un 5xx ou un délai sur le PUT ne déclenche jamais de renvoi : une relecture (GET) tranche — date relue égale à la cible et statut programmé = succès, sinon « à vérifier » (séquence GET, PUT, GET). Amende ADR-0003 (D5) et ADR-0004 (D6) : la liste fermée contient désormais trois formes de PUT sur un post (promotion, médias, replanification). Tout le reste reste refusé.

**D2 · Périmètre du code.** La modification du client (`src/fournisseurs/publication/zernio-client.ts`) est limitée à `replanifier()` et à la route `replanifier-post`. Elle vaut pour la PR CAL-REPLANIFIER-SERVEUR seulement.

**D3 · La date de Zernio s'applique (amende L0-11).** Quand la date change chez Zernio pour une publication née dans le Studio, programmée et pas encore partie, le calendrier du Studio suit (publication, journal d'envoi et créneau, en un seul lot), avec une entrée de journal et une cloche d'information. Réglage `zernio.date_suit_diffuseur`, défaut **vrai** ; faux = comportement L0-11 (date du Studio gardée, écart rangé dans `dateExterne`, cloche). Jamais pendant une replanification en cours du Studio : la marque « en vol » est posée avant l'appel Zernio ; après un succès elle n'est PAS vidée et expire d'elle-même (10 min), pour qu'un post lu avant par la synchro ne ramène pas l'ancienne date ; elle n'est vidée que sur refus ou conflit survenus avant tout PUT. De plus, la synchro ne suit la date de Zernio que si la publication relue porte encore la date sur laquelle la décision a été prise, sinon elle n'écrit rien (ni cloche).

**D4 · Pinterest.** Un post programmé dont l'épingle n'est pas encore partie peut être re-daté par ce PUT. ADR-0015 interdit seulement `POST /v1/posts/{id}/edit` et la modification d'une épingle déjà envoyée : cela ne change pas. Un brouillon Pinterest n'est jamais écrit chez Zernio : seule la date du journal d'envoi change, la promotion la relira.

**D5 · Vidéos incluses.** Reels, TikTok, YouTube et Shorts se déplacent par le même service et le même PUT : il ne touche que la date, jamais le média.

**Amendement ADR-0014.** Le dépôt enregistre désormais par `replanifierPublicationAction` (une publication, un réseau, date et heure) ; la reprogrammation de créneau (CAL-23, L4-06) reste pour les cartes de créneau.

## Règles communes

1. Jamais une publication publiée. 2. Jamais une date passée ni à moins de 30 minutes. 3. Fuseau Europe/Paris : jour `AAAA-MM-JJ` et heure `HH:MM` de Paris, converties par `instantParis` ; une heure inexistante (saut de printemps) est refusée. 4. Idempotence par `cleFormulaire` (marque dans les paramètres), rejeu = « déjà fait ». 5. Si Zernio échoue ou est ambigu, rien ne change dans le Studio, message clair. 6. Un seul réseau bouge. 7. Écriture locale conditionnelle : si la publication a changé entre la lecture et l'écriture, refus.

## Conséquences

- Nouveaux : `src/domaine/calendrier/replanification.ts`, `src/services/replanifier-publication.ts`, `src/services/aligner-date-diffuseur.ts`, action `replanifierPublicationAction`.
- Reste à faire côté écran (autres PR) : fiche avec date et heure, glisser branché, vue Agenda, relecture à l'ouverture.
