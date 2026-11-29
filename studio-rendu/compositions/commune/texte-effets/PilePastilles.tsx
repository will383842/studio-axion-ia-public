/**
 * Dessin de la PILE EN ESCALIER (fiche 10, effet #6) : 2 à 6 pastilles placées par `geometrieEscalier`, chacune
 * apparaissant au début de SON mot. Tout le calcul (placement, échelle de marche, montée, sortie) vient de
 * `pileAuTemps` (src/briques/motion/texte-effets/pastille-montante.ts) ; ce composant ne fait que traduire l'état pur
 * en capsules de la charte. Aucune horloge, aucun hasard, aucune mesure : `image`, `ips` et la fin de tenue sont reçus
 * en propriétés. La police Manrope est déjà chargée par le rendu.
 */
import React from "react";
import { pileAuTemps, type ZoneSureEscalier } from "../../../../src/briques/motion/texte-effets/pastille-montante";
import { PastilleVisuelle } from "./PastilleMontante";

export type ParametresPilePastilles = {
  /** 2 à 6 pastilles de 1 à 4 mots ; sinon rien n'est dessiné. */
  lignes: string[];
  /** Image absolue du début de chaque mot déclencheur, dans l'ordre des lignes. */
  debutsMotsImages: number[];
  image: number;
  ips: number;
  /** Zone sûre : l'escalier y reste entièrement. */
  zone: ZoneSureEscalier;
  /** Taille de la première ligne, en px (les suivantes grandissent selon `ESCALIER`). */
  taillePx: number;
  /** Fin de tenue, en images absolues : fournie par l'appelant (aucune durée figée). */
  finImage?: number;
};

/**
 * Pile en escalier : `null` de `pileAuTemps` (hors règles) → rien. Chaque pastille reste à sa place ; la dernière
 * marche déjà apparue passe en orange (« mot dit »).
 */
export const PilePastilles: React.FC<ParametresPilePastilles> = ({ lignes, debutsMotsImages, image, ips, zone, taillePx, finImage }) => {
  const pile = pileAuTemps(lignes, debutsMotsImages, image, ips, zone, taillePx, finImage);
  if (!pile) return null;
  return (
    <div data-pile-pastilles="" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {pile.lignes.map((l, i) => (
        <PastilleVisuelle
          key={i}
          texte={l.texte}
          xPx={l.xPx}
          yPx={l.yPx}
          largeurPx={l.largeurPx}
          hauteurPx={l.hauteurPx}
          taillePx={l.taillePx}
          decalageYPct={l.decalageYPct}
          echelle={l.echelle}
          opacite={l.opacite}
          actif={i === pile.ligneActive}
          marche={i}
        />
      ))}
    </div>
  );
};
