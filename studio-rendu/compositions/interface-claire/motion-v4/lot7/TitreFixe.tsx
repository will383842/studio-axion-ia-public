import React from "react";
/**
 * D-09 · TITRE FIXE (lot 7, éteint) : une promesse DITE, posée au-dessus de la tête, immobile après son entrée, puis qui part.
 * Plaque ivoire, texte encre, un seul mot en orange, aucune ombre floue. Mouvement commun seulement, aucune pulsation, aucun son.
 * Ce n'est pas un bandeau de nom : `src/moteurs/montage-facecam/regles-titre-fixe.ts` (`controlerTitre`).
 */
import { useCurrentFrame } from "remotion";
import { Anim, BAS_M1, COULEURS, Plaque, W, corpsPour } from "../lot1/commun-lot1";
import type { EtatAnim } from "../lot1/commun-lot1";
import { decaler, entrer, sortir, taille } from "../communs/mouvement";

/** Largeur de l'emprise M1 (0,10 → 0,90 L). */
export const LARGEUR_GABARIT = Math.round(0.8 * W);
export const CORPS_MAX = 72;
export const CORPS_MIN = 44;
const PAD_V = 0.27;
const PAD_H = 0.36;
const CONTOUR = 10;
/** Chasse moyenne d'une capitale Montserrat Black (la même que `corpsPour`). */
const CHASSE = 0.79;
const IMAGES_SORTIE = 6;

/* Recopie de `regles-titre-fixe.ts` (le rendu n'importe rien de `src/`), égalité tenue par un essai. */
export const SIGNES_PAR_LIGNE = 23;
const SEUL_SUR_UNE_LIGNE = 14;
const INSEPARABLES = new Set(["de", "le", "la", "et", "à"]);
export function couperTitre(texte: string): string[] {
  const mots = texte.split(/\s+/).filter(Boolean);
  const entier = mots.join(" ");
  if (!entier) return [];
  if (entier.length <= SEUL_SUR_UNE_LIGNE) return [entier];
  let coupe: string[] = [entier];
  let pire = Infinity;
  for (let k = 1; k < mots.length; k++) {
    if (INSEPARABLES.has(mots[k - 1].toLowerCase())) continue;
    const lignes = [mots.slice(0, k).join(" "), mots.slice(k).join(" ")];
    const longue = Math.max(lignes[0].length, lignes[1].length);
    if (longue < pire) [pire, coupe] = [longue, lignes];
  }
  return coupe;
}

/** L'entrée de la plaque : la courbe commune, puis la sortie, finie à la dernière image. */
export function etatEntreeSortie(i: number, duree: number): EtatAnim {
  const p = entrer(i + 1);
  const reste = sortir(i - (duree - IMAGES_SORTIE - 1), IMAGES_SORTIE);
  return { visible: i >= 0 && reste > 0, scale: taille(p) * taille(reste), scaleX: 1, rotate: 0, x: 0, y: 0, opacity: p * reste };
}

/** Dimensions de la plaque, calculées sur le texte ENTIER. Une ligne trop longue est resserrée : rien ne déborde. */
export function mesurerTitre(texte: string) {
  const lignes = couperTitre(texte);
  const signes = Math.max(1, ...lignes.map((l) => l.length));
  const corps = corpsPour(lignes, (LARGEUR_GABARIT - CONTOUR) / (1 + (2 * PAD_H) / (SIGNES_PAR_LIGNE * CHASSE)), CORPS_MAX, CORPS_MIN);
  const marge = 2 * PAD_H * corps + CONTOUR;
  const naturelle = signes * corps * CHASSE;
  const dedans = Math.min(naturelle, LARGEUR_GABARIT - marge);
  const inter = 0.1 * corps;
  const n = Math.max(1, lignes.length);
  const hauteur = Math.round(n * corps + (n - 1) * inter + 2 * PAD_V * corps + CONTOUR);
  return { lignes, corps, inter, largeur: Math.round(dedans + marge), hauteur, haut: BAS_M1 - hauteur, serrage: dedans / naturelle };
}

/** Le seul mot en orange : le premier chiffre dit, sinon le mot le plus long. */
function motFort(mots: string[]): number {
  const chiffre = mots.findIndex((m) => /\d/.test(m));
  return chiffre >= 0 ? chiffre : mots.reduce((a, m, k) => (m.length > mots[a].length ? k : a), 0);
}

export function TitreFixe({ texte, duree }: { texte: string; duree: number }) {
  const i = useCurrentFrame();
  const { lignes, corps, inter, largeur, hauteur, haut, serrage } = mesurerTitre(texte);
  if (!lignes.length) return null;
  const fort = motFort(lignes.join(" ").split(" "));
  let rang = 0;
  return (
    <Anim etat={etatEntreeSortie(i, duree)} origine="50% 100%" style={{ position: "absolute", left: (W - largeur) / 2, top: haut, width: largeur, height: hauteur }}>
      <Plaque fond={COULEURS.IVOIRE} texte={COULEURS.ENCRE} corps={corps} largeur={largeur} padV={PAD_V} padH={PAD_H} style={{ height: hauteur, flexDirection: "column", gap: inter }}>
        {lignes.map((ligne, k) => (
          <span key={k} style={{ display: "block", opacity: entrer(i + 1 - decaler(k)), transform: serrage < 1 ? `scaleX(${serrage.toFixed(4)})` : undefined }}>
            {ligne.split(" ").map((m, j) => {
              const orange = rang++ === fort;
              return (
                <React.Fragment key={j}>
                  {j > 0 ? " " : ""}
                  <span data-orange={orange ? "true" : undefined} style={orange ? { color: COULEURS.ORANGE_MARQUE } : undefined}>{m}</span>
                </React.Fragment>
              );
            })}
          </span>
        ))}
      </Plaque>
    </Anim>
  );
}
