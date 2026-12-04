/**
 * RÉVÉLATION DE LOGO — CUBE QUI TOURNE, LETTRES QUI ARRIVENT (fiche 16 du plan des effets V4, #7).
 *
 * Composant PUR de présentation : l'image et la cadence arrivent en propriétés (aucune horloge Remotion, aucun
 * hasard, aucune mesure). Tout l'état animé vient du module pur `src/briques/motion/logos-marques/revelation.ts`.
 *
 * Le cube a 4 faces et tourne par quarts de tour : il démarre sur la face 3 et s'arrête net sur la face logo
 * (0) en 0,75 s. Une fois le cube arrêté, les lettres du nom arrivent une par une (toutes les 2 images) sur la
 * face logo. Le dessin du logo vient de `donnees.ts` via `logoPourRevelation` ; un identifiant inconnu ou un
 * dessin encore « a-valider » hors aperçu donne un repli en texte seul (le nom).
 *
 * Le carré du logo ne dépasse jamais 40 % de la petite dimension et reste centré : même taille en 9:16
 * (1080 × 1920) et en 16:9 (1920 × 1080). Couleurs : `PALETTE` de la charte, plus la couleur officielle de la
 * marque quand `teinte` vaut « marque ».
 */
import React from "react";
import { FAMILLE_CSS, PALETTE } from "../../../../src/briques/charte/axion-2026";
import {
  CUBE_REVELATION,
  cubeAuTemps,
  geometrieRevelationLogo,
  lettresAuTemps,
  logoPourRevelation,
} from "../../../../src/briques/motion/logos-marques/revelation";

/** Teinte du tracé : couleur officielle de la marque, ou aplat blanc / noir. */
export type TeinteRevelation = "marque" | "blanc" | "noir";

export interface ProprietesRevelationLogo {
  /** Identifiant du logo dans `LOGOS_MARQUES`. */
  id: string;
  /** Image courante depuis le début du passage (reçue en propriété). */
  image: number;
  /** Cadence de rendu, en images par seconde. */
  ips: number;
  /** Largeur de l'image, en pixels (1080 en 9:16, 1920 en 16:9 ; 1080 par défaut). */
  largeur?: number;
  /** Hauteur de l'image, en pixels (1920 en 9:16, 1080 en 16:9 ; 1920 par défaut). */
  hauteur?: number;
  /** Image absolue où la révélation commence. */
  debutImage?: number;
  /** Autorise un logo encore « a-valider » (planche d'aperçu seulement). */
  apercu?: boolean;
  /** Couleur du tracé ; « marque » par défaut. */
  teinte?: TeinteRevelation;
  /** Fond de la composition ; transparent par défaut. */
  fond?: string;
  /** Opacité globale du bloc, de 0 à 1. */
  opacite?: number;
}

/** Perspective du cube, en pixels (assez profonde pour lire les 4 faces). */
const PERSPECTIVE_PX = 1200;

/** Part de la face logo occupée par le symbole dessiné. */
const PART_SYMBOLE = 0.72;

/** Cadence sûre : une valeur absurde retombe sur la cadence de repli du module pur. */
function cadenceSure(ips: number): number {
  return Number.isFinite(ips) && ips > 0 ? ips : 25;
}

/** Couleurs de la face logo : la teinte choisit un fond et un tracé toujours lisibles. */
function couleursFace(teinte: TeinteRevelation): { fond: string; logo: string; texte: string; accent: string } {
  if (teinte === "blanc") {
    return { fond: PALETTE.noir, logo: PALETTE.blanc, texte: PALETTE.ivoire, accent: PALETTE.orange };
  }
  if (teinte === "noir") {
    return { fond: PALETTE.ivoire, logo: PALETTE.noir, texte: PALETTE.noir, accent: PALETTE.terracotta };
  }
  return { fond: PALETTE.ivoire, logo: PALETTE.noir, texte: PALETTE.noir, accent: PALETTE.terracotta };
}

/**
 * Composition : le cube tourne puis les lettres du nom arrivent sur sa face logo. Rien n'est dessiné hors du
 * carré centré ; aucune valeur animée n'est recalculée ici (tout vient des fonctions pures).
 */
export const RevelationLogo: React.FC<ProprietesRevelationLogo> = ({
  id,
  image,
  ips,
  largeur = 1080,
  hauteur = 1920,
  debutImage = 0,
  apercu = false,
  teinte = "marque",
  fond = "transparent",
  opacite = 1,
}) => {
  const cadence = cadenceSure(ips);
  const depart = Number.isFinite(debutImage) ? debutImage : 0;

  const cube = cubeAuTemps(image / cadence, depart / cadence);
  const geometrie = geometrieRevelationLogo(largeur, hauteur);
  const resolution = logoPourRevelation(id, { apercu });
  const nom = resolution.nom;
  const dessin = "repli" in resolution ? null : resolution;
  const couleurs = couleursFace(teinte);
  const couleurLogo = dessin && teinte === "marque" ? dessin.couleur : couleurs.logo;

  // Les lettres commencent une fois le cube arrêté sur la face logo.
  const debutLettres = depart + Math.ceil(CUBE_REVELATION.dureeSec * cadence);
  const etatsLettres = lettresAuTemps(nom, image, cadence, debutLettres);
  let rangLettre = 0;

  const demi = geometrie.cote / 2;
  const tailleLettre = Math.max(10, Math.round(geometrie.cote * (dessin ? 0.09 : 0.14)));
  const tailleSymbole = Math.round(geometrie.cote * PART_SYMBOLE);

  const styleFace: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Math.round(geometrie.cote * 0.06),
    background: couleurs.fond,
    border: `1px solid ${PALETTE.gris}`,
    overflow: "hidden",
    backfaceVisibility: "hidden",
  };

  return (
    <div
      data-revelation-logo=""
      data-largeur={largeur}
      data-hauteur={hauteur}
      role="img"
      aria-label={nom}
      style={{ position: "absolute", inset: 0, overflow: "hidden", background: fond, opacity: Number.isFinite(opacite) ? Math.min(1, Math.max(0, opacite)) : 1 }}
    >
      {/* Le carré du logo : ≤ 40 % de la petite dimension, centré dans l'image. */}
      <div
        data-cote={geometrie.cote}
        style={{
          position: "absolute",
          left: geometrie.x,
          top: geometrie.y,
          width: geometrie.cote,
          height: geometrie.cote,
          perspective: PERSPECTIVE_PX,
        }}
      >
        <div
          data-cube-angle={cube.rotateY.toFixed(3)}
          data-face-visible={cube.faceVisible}
          style={{ position: "absolute", inset: 0, transformStyle: "preserve-3d", transform: `rotateY(${cube.rotateY.toFixed(3)}deg)` }}
        >
          {[0, 1, 2, 3].map((face) => {
            const faceLogo = face === 0;
            return (
              <div
                key={face}
                data-cube-face={face}
                data-face-logo={faceLogo ? "" : undefined}
                style={{ ...styleFace, transform: `rotateY(${face * 90}deg) translateZ(${demi}px)` }}
              >
                {faceLogo ? (
                  <div
                    data-face-logo-contenu=""
                    style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: Math.round(geometrie.cote * 0.04) }}
                  >
                    {dessin ? (
                      <svg
                        viewBox={`${dessin.vue[0]} ${dessin.vue[1]} ${dessin.vue[2]} ${dessin.vue[3]}`}
                        width={tailleSymbole}
                        height={tailleSymbole}
                        role="presentation"
                        preserveAspectRatio="xMidYMid meet"
                      >
                        <path d={dessin.d} fill={couleurLogo} />
                      </svg>
                    ) : null}
                    <div
                      data-lettres-revelation=""
                      style={{
                        display: "flex",
                        alignItems: "baseline",
                        justifyContent: "center",
                        fontFamily: FAMILLE_CSS,
                        fontWeight: 700,
                        fontSize: tailleLettre,
                        lineHeight: 1,
                        color: couleurs.texte,
                        whiteSpace: "pre",
                      }}
                    >
                      {Array.from(nom).map((caractere, indice) => {
                        if (/\s/u.test(caractere)) return <span key={`espace-${indice}`}> </span>;
                        const etat = etatsLettres[rangLettre];
                        rangLettre += 1;
                        return (
                          <span
                            key={`lettre-${indice}`}
                            data-lettre={indice}
                            style={{
                              display: "inline-block",
                              opacity: etat ? etat.opacite : 0,
                              transform: `translateY(${etat ? etat.decalageYPct : 100}%)`,
                            }}
                          >
                            {caractere}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <span aria-hidden="true" style={{ display: "block", width: Math.max(2, Math.round(geometrie.cote * 0.02)), height: Math.round(geometrie.cote * 0.18), borderRadius: 999, background: couleurs.accent }} />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
