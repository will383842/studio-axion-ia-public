import "../interrupteurs-inventaire.test";
import type { Domaine } from "../interrupteurs-inventaire.test";

/** Domaine « tableau » de l'inventaire des interrupteurs (règle `domaineDe` du fichier principal). Lancer CE fichier rejoue l'inventaire ENTIER. */
export const DOMAINE: Domaine = {
  nom: "tableau",
  litterales: {},
  constantes: [
    { cle: "tableau.styleTire", etat: "allume", appel: "src/services/tableau-creation.ts", motif: /PARAM_STYLE_TIRE_TABLEAU, true\)\.catch\(\(\) => false\)\) === true/ },
    { cle: "tableau.lectureCaptureClaude", etat: "allume", appel: "src/services/lecture-capture-claude.ts", motif: /l<unknown>\(PARAM_LECTURE_CAPTURE_CLAUDE, true\);\s*return v === true \|\| v === undefined \|\| v === null/ },
    { cle: "regardeur.tableau", etat: "eteint", appel: "src/services/regard-tableau-reglage.ts", motif: /lire\(PARAM_REGARD_TABLEAU, false\)\)\.catch\(\(\) => false\)\) === true/ }, // S-10-BRANCHER-v20l livré ÉTEINT : regard de Claude sur le tableau (Q7, plafond tbreg) ; seul un `true` exact écrit en base allume
    { cle: "tableau.prononciations", etat: "eteint", appel: "src/services/tableau-creation.ts", motif: /lireParametre<unknown>\(PARAM_PRONONCIATIONS_TABLEAU, false\)\.catch\(\(\) => false\)\) === true/ }, // S2-16-c-v20l : drapeau figé au lancement, base de prononciation passée au moteur
    { cle: "tableau.raccords", etat: "allume", appel: "src/services/tableau-branchements.ts", motif: /lireParametre<unknown>\(PARAM_RACCORDS_TABLEAU, true\)\.catch\(\(\) => true\)\) !== false/ }, // BR-TABLEAU-RACCORDS-c-v20j : allumé par défaut, seul false écrit éteint
    { cle: "tableau.preteAvecRemarques", etat: "allume", appel: "src/services/tableau-remarques.ts", motif: /l<unknown>\(PARAM_PRETE_AVEC_REMARQUES, true\)\) !== false/ }, // S-13-d-v20j ; ALLUMER-PAYANTS-e-v1 : allumé par défaut, seul `false` écrit éteint
  ],
  gabarits: [],
  planScenes: {},
  retouche: {},
  exclusCles: {
    "tableau.historiqueStyles": "memoire",
    "tableau.methode": "valeur",
  },
  parExpression: {
    "services/tableau-deja-vu-usine.ts:id": { exclu: "relais" }, // passe-plat (id) => lireParametre(id, false) ; clé tableau.deja_vu_usine.actif, seul true allume
    "services/regard-tableau-reglage.ts:id": { couvre: "regardeur.tableau" }, // passe-plat (id, defaut) => lireParametre(id, defaut) ; la clé regardeur.tableau est déjà en table (S-10-BRANCHER-v20l)
  },
  env: [],
  nombre: { litterales: 0, constantes: 6, gabarits: 0, planScenes: 0, retouche: 0, exclusCles: 2, parExpression: 2, env: 0 },
  retirees: [],
};
