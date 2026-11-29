import "../interrupteurs-inventaire.test";
import type { Domaine } from "../interrupteurs-inventaire.test";

/** Domaine « divers » de l'inventaire des interrupteurs (règle `domaineDe` du fichier principal). Lancer CE fichier rejoue l'inventaire ENTIER. */
export const DOMAINE: Domaine = {
  nom: "divers",
  litterales: {},
  constantes: [
    // ALLUMER-PAYANTS-b-v1 : tâche « épingles d'articles » allumée par défaut (`{ actif: true }`, `actif: false` écrit éteint).
    { cle: "epingles.articlesAuto", etat: "allume", appel: "src/services/epingles/epingles-articles-auto.ts", motif: /lireParametre<ReglagesEpinglesArticles>\(PARAM_REGLAGES, \{ actif: true \}\)/ },
  ],
  gabarits: [],
  planScenes: {},
  retouche: {},
  exclusCles: {
    // Mémoires de la tâche épingles : date du dernier tour, slugs déjà traités, compteur — des données, pas des interrupteurs.
    "epingles.articlesAuto.derniere": "memoire",
    "epingles.articlesAuto.faits": "memoire",
    "epingles.articlesAuto.compteur": "memoire",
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
