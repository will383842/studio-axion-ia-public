import "../interrupteurs-inventaire.test";
import type { Domaine } from "../interrupteurs-inventaire.test";

/** Domaine « divers » de l'inventaire des interrupteurs (règle `domaineDe` du fichier principal). Lancer CE fichier rejoue l'inventaire ENTIER. */
export const DOMAINE: Domaine = {
  nom: "divers",
  litterales: {},
  constantes: [
    { cle: "epingles.articlesAuto", etat: "allume", appel: "src/services/epingles/epingles-articles-auto.ts", motif: /lireParametre<ReglagesEpinglesArticles>\(PARAM_REGLAGES, \{ actif: true \}\)/ },
    { cle: "epingles.articlesAuto.derniere", etat: "valeur", appel: "src/services/epingles/epingles-articles-auto.ts", motif: /lireParametre<string \| null>\(PARAM_DERNIERE, null\)/ },
    { cle: "epingles.articlesAuto.faits", etat: "valeur", appel: "src/services/epingles/epingles-articles-auto.ts", motif: /lireParametre<string\[\]>\(PARAM_FAITS, \[\]\)/ },
    { cle: "epingles.articlesAuto.compteur", etat: "valeur", appel: "src/services/epingles/epingles-articles-auto.ts", motif: /lireParametre<unknown>\(PARAM_COMPTEUR, 0\)/ },
  ],
  gabarits: [],
  planScenes: {},
  retouche: {},
  exclusCles: {},
  parExpression: {
    "services/_commun.ts:id: string": { exclu: "relais" },
    "services/epingles/inserer-epingle.ts:PREFIXE_PLAN_INSERTION + s.cle": { exclu: "memoire" }, // plan d'insertion noté pour rejeu (donnée, pas un interrupteur)
  },
  env: [
    { nom: "USINE_TOUT_ARRETER", fichier: "src/app/api/usine/commandes/route.ts" },
    { nom: "STUDIO_PORTE_SECRET", fichier: "src/usine/garde-porte.ts" },
  ],
  nombre: { litterales: 0, constantes: 4, gabarits: 0, planScenes: 0, retouche: 0, exclusCles: 0, parExpression: 2, env: 2 },
  retirees: [],
};
