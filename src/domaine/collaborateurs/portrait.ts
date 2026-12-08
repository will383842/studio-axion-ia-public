/**
 * Règles du portrait de collaborateur (fiche G3), RECOPIÉES de `studio-rendu/compositions/commune/portrait-collaborateur/plan.ts`
 * car `src/` n'importe jamais `studio-rendu/`. Un test (g3-portrait-concordance) vérifie que les deux copies disent pareil.
 */
export const VERSION_PORTRAIT_COLLABORATEUR = "portrait-collaborateur/1";
export type RatioPortrait = "1:1" | "4:5";
export const DIMENSIONS_PORTRAIT: Readonly<Record<RatioPortrait, { largeur: number; hauteur: number }>> = Object.freeze({
  "1:1": Object.freeze({ largeur: 1080, hauteur: 1080 }),
  "4:5": Object.freeze({ largeur: 1080, hauteur: 1350 }),
});

export type ProprietesPortrait = { version: typeof VERSION_PORTRAIT_COLLABORATEUR; prenom: string; role: string; lieu: string; photo: string; ratio: RatioPortrait };

export const libelleRolePortrait = (genre: "f" | "m" | "n"): string => `${genre === "f" ? "collaboratrice" : "collaborateur"} du réseau Axion-IA.com`;
export const ratioPourReseau = (reseau: string): RatioPortrait => (reseau === "instagram" ? "4:5" : "1:1");

const propre = (t: string): string => t.replace(/\s+/g, " ").trim();

export function proprietesPortrait(e: { prenom: string; genre: "f" | "m" | "n"; lieu: string; photo: string; ratio: RatioPortrait }): ProprietesPortrait {
  const prenom = propre(e.prenom);
  if (!prenom) throw new Error("Portrait de collaborateur · le prénom est vide.");
  if (prenom.length > 40) throw new Error("Portrait de collaborateur · le prénom dépasse 40 signes.");
  const lieu = propre(e.lieu);
  if (lieu.length > 60) throw new Error("Portrait de collaborateur · le lieu dépasse 60 signes.");
  return { version: VERSION_PORTRAIT_COLLABORATEUR, prenom, role: libelleRolePortrait(e.genre), lieu, photo: e.photo, ratio: e.ratio };
}
