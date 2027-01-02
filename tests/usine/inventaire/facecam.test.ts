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
  exclusCles: {
    // X-18b : marque « dernier passage fait », pas un interrupteur.
    "gardePriseFacecam.passage": "dedoublonnage",
  },
  parExpression: {
    // Lecteur du registre face caméra : ses clés sont celles de `src/domaine/facecam-reglages.ts`.
    "services/reglages-facecam.ts:cle": { exclu: "relais" },
    // D-13 : captures en attente d'une variante (données).
    "services/captures-facecam.ts:cleAttente(varianteId)": { exclu: "memoire" },
    // X-18b : état et avis de la garde de la prise (données et marque « déjà prévenu »).
    "services/garde-prise-facecam.ts:cleEtat(videoId)": { exclu: "memoire" },
    "services/garde-prise-facecam.ts:cleAvis(video.id)": { exclu: "dedoublonnage" },
  },
  env: [],
  nombre: { litterales: 0, constantes: 0, gabarits: 0, planScenes: 0, retouche: 0, exclusCles: 1, parExpression: 4, env: 0 },
  retirees: [],
};
