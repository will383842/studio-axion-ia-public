import "../interrupteurs-inventaire.test";
import type { Domaine } from "../interrupteurs-inventaire.test";

/** Domaine « facecam » de l'inventaire des interrupteurs (règle `domaineDe` du fichier principal). Lancer CE fichier rejoue l'inventaire ENTIER. */
export const DOMAINE: Domaine = {
  nom: "facecam",
  litterales: {},
  constantes: [],
  gabarits: [],
  planScenes: {},
  retouche: {},
  exclusCles: {},
  parExpression: {
    // Lecteur du registre face caméra : ses clés sont celles de `src/domaine/facecam-reglages.ts`.
    "services/reglages-facecam.ts:cle": { exclu: "relais" },
  },
  env: [],
  nombre: { litterales: 0, constantes: 0, gabarits: 0, planScenes: 0, retouche: 0, exclusCles: 0, parExpression: 1, env: 0 },
  retirees: [],
};
