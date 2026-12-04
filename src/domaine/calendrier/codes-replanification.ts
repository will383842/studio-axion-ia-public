/**
 * Codes rendus à l'écran par la replanification d'une publication (ADR-0017).
 * Module sans "use server" : un fichier d'actions serveur n'exporte que des fonctions asynchrones,
 * sinon tout le module tombe en erreur 500 au chargement (incident du 04/12, garde : tests/calendrier/garde-use-server-exports.test.ts).
 */
export const CODES_REPLANIFICATION = {
  refuse: "REPLANIFICATION_REFUSEE",
  conflit: "REPLANIFICATION_CONFLIT",
  "a-verifier": "REPLANIFICATION_A_VERIFIER",
} as const;
