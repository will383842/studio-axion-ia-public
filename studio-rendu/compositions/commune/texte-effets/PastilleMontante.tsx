/**
 * Dessin d'UNE pastille qui monte du bas (fiche 10, effet #1). Composant PUR de présentation : l'animation et la
 * géométrie viennent toutes de `pastilleAuTemps` (src/briques/motion/texte-effets/pastille-montante.ts) ; ici, aucune
 * horloge, aucun hasard, aucune mesure. L'image et la cadence sont reçues en propriétés, comme pour les autres pièces
 * de `commune/texte-effets`. La police Manrope est déjà chargée par le rendu (`FAMILLE_CSS`, charte Axion 2026).
 * Couleurs : `PALETTE` / `PASTILLE_AXION` seulement — aucun bleu, aucun autre hexadécimal.
 */
import React from "react";
import { FAMILLE_CSS, PALETTE, avecOpacite } from "../../../../src/briques/charte/axion-2026";
import { PASTILLE_AXION } from "../../../../src/briques/sous-titres/pastille";
import { lignePastilleValide, pastilleAuTemps } from "../../../../src/briques/motion/texte-effets/pastille-montante";

/** Marges décoratives de la capsule, en em de la taille de la lettre (la géométrie pure mesure le texte seul). */
export const PASTILLE_VISUELLE = Object.freeze({ margeXEm: 0.35, margeYEm: 0.12, rayonEm: 0.5 });

export type ParametresPastilleVisuelle = {
  texte: string;
  /** Coin haut-gauche et taille du TEXTE mesuré, en px de l'image. */
  xPx: number;
  yPx: number;
  largeurPx: number;
  hauteurPx: number;
  /** Taille de la lettre, en px. */
  taillePx: number;
  /** Décalage vertical en % de la hauteur de la pastille (vient de `pastilleAuTemps`). */
  decalageYPct: number;
  echelle: number;
  opacite: number;
  /** Mot dit : texte orange (seul accent autorisé sur le noir de la pastille). */
  actif?: boolean;
  /** Indice de la marche, pour la pile en escalier (attribut de contrôle, aucun effet visuel). */
  marche?: number;
};

/** Capsule de la charte (noir, texte ivoire, coin entièrement arrondi, ombre très douce), sans aucun calcul animé. */
export const PastilleVisuelle: React.FC<ParametresPastilleVisuelle> = ({ texte, xPx, yPx, largeurPx, hauteurPx, taillePx, decalageYPct, echelle, opacite, actif = false, marche }) => {
  const margeX = PASTILLE_VISUELLE.margeXEm * taillePx;
  const margeY = PASTILLE_VISUELLE.margeYEm * taillePx;
  const ombre = PASTILLE_AXION.ombre;
  return (
    <div
      data-pastille-montante=""
      data-pastille-active={actif ? "" : undefined}
      data-pile-marche={marche}
      style={{
        position: "absolute",
        left: xPx - margeX,
        top: yPx - margeY,
        width: largeurPx + 2 * margeX,
        height: hauteurPx + 2 * margeY,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxSizing: "border-box",
        borderRadius: PASTILLE_VISUELLE.rayonEm * (hauteurPx + 2 * margeY),
        background: PALETTE.noir,
        color: actif ? PASTILLE_AXION.motDit : PASTILLE_AXION.texte,
        fontFamily: FAMILLE_CSS,
        fontWeight: PASTILLE_AXION.poids,
        fontStyle: "normal",
        fontSize: taillePx,
        lineHeight: 1,
        whiteSpace: "nowrap",
        opacity: opacite,
        transform: `translateY(${decalageYPct}%) scale(${echelle})`,
        transformOrigin: "50% 100%",
        boxShadow: `0 ${ombre.decalagePx}px ${ombre.flouPx}px ${avecOpacite(PALETTE.noir, ombre.opacite)}`,
        pointerEvents: "none",
      }}
    >
      {texte}
    </div>
  );
};

export type ParametresPastilleMontante = {
  texte: string;
  /** Image courante, reçue en propriété (aucune lecture du temps Remotion). */
  image: number;
  ips: number;
  /** Image absolue du début de la montée. */
  debutImage: number;
  /** Durée totale en images, fin comprise : vient de l'appelant, jamais figée ici. */
  dureeImages: number;
  /** Boîte du texte mesuré (coin haut-gauche et taille), en px de l'image. */
  xPx: number;
  yPx: number;
  largeurPx: number;
  hauteurPx: number;
  /** Taille de la lettre (défaut : 62 px de la « Pastille Axion »). */
  taillePx?: number;
  actif?: boolean;
};

/**
 * Une pastille (1 à 4 mots ; sinon rien n'est dessiné) animée par `pastilleAuTemps` : montée de 0,3 s avec un
 * dépassement ≤ 6 %, puis fondu de sortie sur les 6 dernières images de `dureeImages`.
 */
export const PastilleMontante: React.FC<ParametresPastilleMontante> = ({ texte, image, ips, debutImage, dureeImages, xPx, yPx, largeurPx, hauteurPx, taillePx = PASTILLE_AXION.taillePx, actif = false }) => {
  if (!lignePastilleValide(texte)) return null;
  const etat = pastilleAuTemps(image, ips, { debutImage, dureeImages });
  return <PastilleVisuelle texte={texte} xPx={xPx} yPx={yPx} largeurPx={largeurPx} hauteurPx={hauteurPx} taillePx={taillePx} decalageYPct={etat.decalageYPct} echelle={etat.echelle} opacite={etat.opacite} actif={actif} />;
};
