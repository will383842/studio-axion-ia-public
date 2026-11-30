import "../interrupteurs-inventaire.test";
import type { Domaine } from "../interrupteurs-inventaire.test";

/** Domaine « divers » de l'inventaire des interrupteurs (règle `domaineDe` du fichier principal). Lancer CE fichier rejoue l'inventaire ENTIER. */
export const DOMAINE: Domaine = {
  nom: "divers",
  litterales: {},
  constantes: [
    // A1b : interrupteur de la tâche quotidienne des épingles d'articles, allumé par défaut et couvert par
    // tests/pinterest/a1b-epingles-articles-auto.test.ts (les tours partent sans réglage écrit). Constaté, pas allumé ici :
    // même forme que `site.reglages` (défaut objet `{ actif: true }`, clé connue de la table, donc hors R-9).
    { cle: "epingles.articlesAuto", etat: "allume", appel: "src/services/epingles/epingles-articles-auto.ts", motif: /lireParametre<ReglagesEpinglesArticles>\(PARAM_REGLAGES, \{ actif: true \}\)/ },
  ],
  gabarits: [],
  planScenes: {},
  retouche: {},
  exclusCles: {
    "epingles.articlesAuto.derniere": "memoire", // date du dernier tour abouti (donnée, pas un interrupteur)
    "epingles.articlesAuto.faits": "memoire", // slugs déjà traités (donnée, pas un interrupteur)
    "epingles.articlesAuto.compteur": "memoire", // nombre d'épingles d'articles préparées (donnée, pas un interrupteur)
  },
  parExpression: {
    "services/_commun.ts:id: string": { exclu: "relais" },
    "services/epingles/inserer-epingle.ts:PREFIXE_PLAN_INSERTION + s.cle": { exclu: "memoire" }, // plan d'insertion noté pour rejeu (donnée, pas un interrupteur)
  },
  env: [
    { nom: "USINE_TOUT_ARRETER", fichier: "src/app/api/usine/commandes/route.ts" },
    { nom: "STUDIO_PORTE_SECRET", fichier: "src/usine/garde-porte.ts" },
  ],
  nombre: { litterales: 0, constantes: 1, gabarits: 0, planScenes: 0, retouche: 0, exclusCles: 3, parExpression: 2, env: 2 },
  retirees: [],
};
