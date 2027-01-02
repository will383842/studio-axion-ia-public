import "../interrupteurs-inventaire.test";
import type { Domaine } from "../interrupteurs-inventaire.test";

/** Domaine « divers » de l'inventaire des interrupteurs (règle `domaineDe` du fichier principal). Lancer CE fichier rejoue l'inventaire ENTIER. */
export const DOMAINE: Domaine = {
  nom: "divers",
  litterales: {},
  constantes: [
    { cle: "epingles.articlesAuto", etat: "allume", appel: "src/services/epingles/epingles-articles-auto.ts", motif: /lireParametre<ReglagesEpinglesArticles>\(PARAM_REGLAGES, \{ actif: true \}\)/ },
    { cle: "epingles.surSite", etat: "eteint", appel: "src/services/envois-epingles-site.ts", motif: /lireParametre<unknown>\(PARAM_EPINGLES_SUR_SITE, false\)\) === true/ },
    {
      // Posts des pages de collaborateurs : ÉTEINT (défaut `undefined`, seul `actif === true` allume).
      cle: "collaborateurs.postsAuto",
      etat: "eteint",
      appel: "src/services/collaborateurs/collaborateurs-posts-auto.ts",
      motif: /lireParametre<ReglagesCollaborateurs \| undefined>\(PARAM_REGLAGES, undefined\);\s*if \(reglages\?\.actif !== true\) return;/,
    },
  ],
  gabarits: [],
  planScenes: {},
  retouche: {},
  exclusCles: {
    "gardePriseFacecam.passage": "dedoublonnage", // X-18b : marque « dernier passage fait »
    "gardePriseFacecam.passageSimulation": "dedoublonnage", // X-18b : marque « dernière simulation de retrait dite »
    "gardePriseFacecam.*": "memoire", // X-18b : état de la garde d'une vidéo, relu par la simulation (donnée, pas un interrupteur)
    "epingles.articlesAuto.derniere": "memoire", // date du dernier tour (donnée, pas un interrupteur)
    "epingles.articlesAuto.faits": "memoire", // slugs déjà traités (donnée, pas un interrupteur)
    "epingles.articlesAuto.compteur": "valeur", // nombre entier d'épingles préparées (valeur, pas un interrupteur)
    "epingles.sujetFaible": "valeur", // St-4 : listes d'identifiants { aVerifier, gardees } lues par le rattrapage en mode essai (liste tenue hors dépôt), pas un interrupteur
    "collaborateurs.postsAuto.derniere": "memoire", // date du dernier tour (donnée, pas un interrupteur)
    "collaborateurs.postsAuto.faits": "memoire", // clés dérivées des pages dont les créneaux existent
    "collaborateurs.postsAuto.photos": "memoire", // adresse de photo avec laquelle chaque visuel a été fabriqué
    "collaborateurs.postsAuto.retirees": "memoire", // clés des pages dont le retrait est terminé
    "collaborateurs.postsAuto.alerte": "memoire", // alerte de file longue posée par la tâche, affichée par le calendrier
  },
  parExpression: {
    "services/captures-facecam.ts:cleAttente(varianteId)": { exclu: "memoire" }, // D-13 : captures en attente (données)
    "services/garde-prise-facecam.ts:cleEtat(videoId)": { exclu: "memoire" }, // X-18b : état de la garde de la prise
    "services/garde-prise-facecam.ts:cleAvis(video.id)": { exclu: "dedoublonnage" }, // X-18b : « déjà prévenu »
    "services/_commun.ts:id: string": { exclu: "relais" },
    "services/import-manuel-calendrier.ts:cle": { exclu: "memoire" }, // mémo de rejeu `import-manuel-calendrier:video:<sha>` : identifiant de vidéo déjà créée (donnée, pas un interrupteur)
    "services/epingles/inserer-epingle.ts:PREFIXE_PLAN_INSERTION + s.cle": { exclu: "memoire" }, // plan d'insertion noté pour rejeu (donnée, pas un interrupteur)
    "services/epingles/branchements-site.ts:`${PREFIXE_DECLARATION_SITE}${visuelId}`": { exclu: "memoire" }, // St-3 : déclaration du lot pour le site (source, personne), donnée et non interrupteur
  },
  env: [
    { nom: "USINE_TOUT_ARRETER", fichier: "src/app/api/usine/commandes/route.ts" },
    { nom: "STUDIO_PORTE_SECRET", fichier: "src/usine/garde-porte.ts" },
  ],
  nombre: { litterales: 0, constantes: 3, gabarits: 0, planScenes: 0, retouche: 0, exclusCles: 12, parExpression: 7, env: 2 },
  retirees: [],
};
