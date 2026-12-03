/**
 * Fiche 11 du plan des effets V4 : dessin du GROS MOT ITALIQUE SOULIGNÉ + FLÈCHE (#2) et du SURLIGNAGE D'UN GROUPE (#18).
 *
 * Composants PURS de présentation : tout le calcul (phases, gardes, bandes par ligne, orientation de la flèche) vient
 * de `mot-emphase.ts` (src/briques/motion/texte-effets) ; l'image et la cadence sont reçues en propriétés, comme pour
 * les autres pièces de `commune/texte-effets`. Aucune horloge, aucun hasard, aucune mesure.
 *
 * RÉUTILISATION SANS MODIFICATION : `TraceSvg` dessine le soulignement, `OBJET_FLECHE_DROITE` la flèche,
 * `OBJET_SURLIGNEUR` les bandes du groupe, `couleurDuTon` toutes les couleurs (jamais une couleur en dur). Chaque
 * pièce animée reçoit l'avancement pur sous forme de nombre d'images (avancement × durée d'entrée de la pièce) : elle
 * garde son propre easing, et ses bornes 0 et 1 tombent juste.
 *
 * Police du mot mis en avant : Instrument Serif Italique, chargée EN LOCAL (`../polices/InstrumentSerif-Italic.ttf`,
 * SIL OFL 1.1) ; une police illisible ARRÊTE le rendu (jamais une police de secours).
 */
import React from "react";
import { cancelRender, continueRender, delayRender } from "remotion";
import type { FondAxion } from "../../../../src/briques/jetons-motion";
import type { TonObjet } from "../../../../src/briques/motion/petits-objets/contrat";
import { OBJET_FLECHE_DROITE } from "../../../../src/briques/motion/petits-objets/fleches";
import { IMAGES_ENTREE, IMAGES_SORTIE } from "../../../../src/briques/motion/petits-objets/progres";
import { OBJET_SURLIGNEUR } from "../../../../src/briques/motion/petits-objets/soulignements";
import { couleurDuTon } from "../../../../src/briques/motion/petits-objets/tons";
import { TraceSvg } from "../../../../src/briques/motion/petits-objets/TraceSvg";
import {
  emphaseAuTemps,
  flecheHorsVisage,
  MOT_EMPHASE,
  motEmphase,
  soulignementEmphase,
  surlingageGroupe,
  type BoiteMot,
  type SoulignementEmphase,
} from "../../../../src/briques/motion/texte-effets/mot-emphase";
import policeItalique from "../polices/InstrumentSerif-Italic.ttf";

/** Famille CSS de la police italique du mot mis en avant (fichier local, jamais de CDN). */
export const FAMILLE_MOT_EMPHASE = "Axion Instrument Serif Italique";

/** Taille de la lettre du mot mis en avant, en px (image de 1080 de large). */
export const TAILLE_MOT_EMPHASE_PX = 96;

/** Toile des petits objets (comme `TraceSvg` et `soulignements.tsx`) : le soulignement s'y dessine en unités. */
const TOILE = 1000;
/** Écart entre le bas du mot et son soulignement, en % de la hauteur de l'image. */
const ECART_SOULIGNEMENT_PCT = 0.6;
/** Durée donnée aux pièces animées : leur entrée, plus la sortie, plus une image (opacité pleine pendant tout le tracé). */
const DUREE_PIECE = IMAGES_ENTREE + IMAGES_SORTIE + 1;

let chargementPolice: Promise<void> | null = null;

/**
 * Charge la police italique du mot mis en avant, une fois par page de rendu. Rien ne s'exécute au niveau du module ;
 * sans navigateur (`document` absent) rien n'est chargé, donc les tests de rendu statique restent purs.
 */
export function chargerPoliceMotEmphase(): void {
  if (chargementPolice || typeof document === "undefined") return;
  const attente = delayRender("Police du mot mis en avant");
  const face = new FontFace(FAMILLE_MOT_EMPHASE, `url(${policeItalique})`);
  chargementPolice = face.load().then(
    (chargee) => {
      document.fonts.add(chargee);
      continueRender(attente);
    },
    (e: unknown) => {
      const err = new Error(`Police du mot mis en avant illisible (${face.family}) : ${e instanceof Error ? e.message : String(e)}`);
      cancelRender(err);
      throw err;
    },
  );
  chargementPolice.catch(() => undefined);
}

/** Chemin SVG du soulignement dans la toile de 1000 unités (`TraceSvg` s'en sert tel quel). */
export function cheminSoulignement(s: SoulignementEmphase): string {
  const u = (pct: number): string => ((pct * TOILE) / 100).toFixed(1);
  const y = u(s.yPct + ECART_SOULIGNEMENT_PCT);
  return `M ${u(s.xPct)} ${y} L ${u(s.xPct + s.largeurPct)} ${y}`;
}

/** Cadre commun : la pièce remplit l'image, aucun clic ne passe au travers. */
const CADRE: React.CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none" };

export type ParametresMotEmphase = {
  /** Boîte du mot mesuré, en % de l'image (coin haut-gauche et taille) ; `texte` porte le mot. */
  boite: BoiteMot;
  /** Image courante, reçue en propriété (aucune lecture du temps Remotion). */
  image: number;
  ips: number;
  /** Image absolue où le mot commence à être dit. */
  debutMotImage: number;
  /** Image absolue de la fin du mot : la tenue va jusque-là plus 0,4 s. */
  finMotImage: number;
  fond: FondAxion;
  /** Ton du mot, du soulignement et de la flèche : jamais une couleur. */
  ton?: TonObjet;
  /** Taille de la lettre, en px (défaut `TAILLE_MOT_EMPHASE_PX`). */
  taillePx?: number;
};

/**
 * Le mot mis en avant (#2) : le mot en italique (apparition en 0,25 s), son soulignement tracé par `TraceSvg`
 * (0,25 s → 0,5 s) et la flèche de `OBJET_FLECHE_DROITE` (0,4 s → 0,7 s), orientée hors du visage. Le mot refusé par
 * `motEmphase` (plus d'un mot, plus de 14 lettres, plus large que 70 % de la largeur utile) ou l'emphase au repos ne
 * dessinent rien.
 */
export const MotEmphase: React.FC<ParametresMotEmphase> = ({ boite, image, ips, debutMotImage, finMotImage, fond, ton = "accent", taillePx = TAILLE_MOT_EMPHASE_PX }) => {
  chargerPoliceMotEmphase();
  const mot = motEmphase(boite.texte, boite.largeurPct);
  if (!mot) return null;
  const etat = emphaseAuTemps(image, ips, { debutMotImage, finMotImage });
  if (etat.mot.opacite <= 0) return null;

  const couleur = couleurDuTon(ton, fond);
  const soulignement = soulignementEmphase(boite);
  const fleche = flecheHorsVisage(boite);
  const parametresFleche = fleche === null ? null : { de: { x: fleche.de.xPct, y: fleche.de.yPct }, vers: { x: fleche.vers.xPct, y: fleche.vers.yPct } };
  const flecheValide = parametresFleche === null ? null : OBJET_FLECHE_DROITE.valider(parametresFleche);

  return (
    <div data-mot-emphase="" style={CADRE}>
      <div
        data-mot-emphase-mot=""
        data-opacite={etat.mot.opacite}
        style={{
          position: "absolute",
          left: `${boite.xPct}%`,
          top: `${boite.yPct}%`,
          width: `${boite.largeurPct}%`,
          height: `${boite.hauteurPct}%`,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          fontFamily: FAMILLE_MOT_EMPHASE,
          fontStyle: "italic",
          fontSize: taillePx,
          lineHeight: 1,
          color: couleur,
          opacity: etat.mot.opacite,
          transform: `scale(${etat.mot.echelle})`,
          transformOrigin: "50% 100%",
        }}
      >
        {mot.texte}
      </div>
      {soulignement === null ? null : (
        <svg viewBox={`0 0 ${TOILE} ${TOILE}`} width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          <TraceSvg d={cheminSoulignement(soulignement)} t={etat.soulignement} ton={ton} fond={fond} epaisseur={MOT_EMPHASE.epaisseurSoulignement} />
        </svg>
      )}
      {flecheValide === null ? null : (
        <div data-mot-emphase-fleche="" style={CADRE}>
          {OBJET_FLECHE_DROITE.Rendu({ image: etat.fleche * IMAGES_ENTREE, fps: ips, dureeImages: DUREE_PIECE, fond, ton, graine: 0, parametres: flecheValide })}
        </div>
      )}
    </div>
  );
};

export type ParametresSurlingageGroupe = {
  /** 2 mots ou plus, chacun dans sa boîte (en % de l'image) : un seul mot par boîte, 14 lettres au plus. */
  boitesMots: BoiteMot[];
  /** Image absolue du début de chaque mot, dans l'ordre des mots. */
  debutsMots: number[];
  image: number;
  ips: number;
  fond: FondAxion;
  /** Ton des bandes : jamais une couleur (défaut « accent »). */
  ton?: TonObjet;
};

/**
 * Surlignage d'un groupe (#18) : une bande par ligne, balayée dans l'ordre des mots, dessinée par `OBJET_SURLIGNEUR`
 * (son avancement pur lui est donné en images, donc son propre easing). Groupe refusé par `surlingageGroupe` : rien.
 */
export const SurlingageGroupe: React.FC<ParametresSurlingageGroupe> = ({ boitesMots, debutsMots, image, ips, fond, ton = "accent" }) => {
  const bandes = surlingageGroupe(boitesMots, image, ips, debutsMots);
  if (!bandes) return null;
  return (
    <div data-surlingage-groupe="" style={CADRE}>
      {bandes.map((bande) => {
        const parametres = OBJET_SURLIGNEUR.valider({ x: bande.xPct, y: bande.yPct + bande.hauteurPct / 2, largeur: bande.largeurPct });
        if (parametres === null) return null;
        return (
          <div key={bande.ligne} data-surlingage-ligne={bande.ligne} style={CADRE}>
            {OBJET_SURLIGNEUR.Rendu({ image: bande.avancement * IMAGES_ENTREE, fps: ips, dureeImages: DUREE_PIECE, fond, ton, graine: 0, parametres })}
          </div>
        );
      })}
    </div>
  );
};
