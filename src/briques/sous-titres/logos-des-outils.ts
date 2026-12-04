/**
 * C8-L12 pièce A : correspondance outil → logo validé (LOGOS_MARQUES, validation de Williams du 29/11). PUR, ÉTEINT :
 * aucun appelant ; le branchement lira `logosOutils.actif` (seul `true` allume).
 *
 * Aucun alias d'import de l'application, ni React, ni Remotion, ni réseau : ce fichier est lu par le rendu.
 * Il ne fait que lire des données locales, il n'appelle rien et ne pose aucun réglage.
 */
import { LOGOS_MARQUES } from "../motion/logos-marques/donnees";
import type { DessinLogo } from "../motion/logos-outils/types";

/**
 * Clé = `id` de `NOMS_OUTILS` (`./noms-outils.ts`) ; valeur = clé de `LOGOS_MARQUES`.
 * chatgpt, excel, canva, outlook, slack, teams, copilot, pennylane, qonto : aucun logo validé correspondant → texte seul.
 * copilot n'est PAS githubcopilot.
 */
export const LOGO_DES_OUTILS: Readonly<Record<string, string>> = Object.freeze({
  claude: "claude",
  notion: "notion",
  zapier: "zapier",
  make: "make",
  gmail: "gmail",
  "google-sheets": "googlesheets",
  hubspot: "hubspot",
  whatsapp: "whatsapp",
  gemini: "googlegemini",
  mistral: "mistralai",
  perplexity: "perplexity",
});

/**
 * Dessin du logo validé d'un outil, ou `null` (le rendu retombe alors en texte seul). `null` aussi pour un outil inconnu,
 * une valeur sans correspondance, un logo non « valide » ou sans tracé.
 */
export function dessinLogoOutil(outilId: string): DessinLogo | null {
  const cle = Object.hasOwn(LOGO_DES_OUTILS, outilId) ? LOGO_DES_OUTILS[outilId] : undefined;
  const l = cle !== undefined && Object.hasOwn(LOGOS_MARQUES, cle) ? LOGOS_MARQUES[cle] : undefined;
  if (!l || l.statut !== "valide" || !l.d) return null;
  return { vue: [...l.vue] as DessinLogo["vue"], noeuds: [["path", { d: l.d, fill: l.couleur }]] };
}

/**
 * Table `logoId` → dessin, prête pour `geometriePastilleLogo` / `resoudreLogo`. La clé est l'`id` de l'outil, celui que
 * la pastille recevra comme `logoId` dans `DemandePastilleLogo`. Seuls les outils à logo validé y figurent.
 */
export function tableLogosOutils(): Record<string, DessinLogo> {
  const table: Record<string, DessinLogo> = {};
  for (const cle of Object.keys(LOGO_DES_OUTILS)) {
    const dessin = dessinLogoOutil(cle);
    if (dessin) table[cle] = dessin;
  }
  return table;
}
