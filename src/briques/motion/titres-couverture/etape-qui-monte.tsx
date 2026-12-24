/**
 * PETIT OBJET — « Étape N qui monte » (C11-C2-b) : le titre de couverture des règles pures de `./etapes` devient une
 * PIÈCE du plan de scènes. PURE comme les autres petits objets : `valider` ne lève jamais, le rendu est déterministe
 * (même entrée = même image), imports relatifs seulement (dossier lu par le rendu).
 *
 * ÉTEINT : la pièce est de famille `objet` (donc gardée par la porte C9-33) et sa capacité `objet.etiquette` n'est
 * permise par AUCUN profil du code : rien ne la pose, la consigne, les plans et les vidéos restent ceux d'avant.
 * La prise floutée sous l'étape (`./fond-etape`) n'est pas ici : elle reste à la fiche qui branchera l'effet.
 */
import type { JSX } from "react";
import { FAMILLE_CSS_AXION, couleursSur } from "../../jetons-motion";
import type { DefinitionObjet, ProprietesObjet } from "../petits-objets/contrat";
import {
  ENTREE_S,
  ETAPE_HAUTEUR_PCT,
  ETAPE_LARGEUR_PCT,
  ETAPE_MOTS_MAX,
  ETAPE_NUMERO_MAX,
  ETAPE_NUMERO_MIN,
  ETAPE_X_PCT,
  ETAPE_Y_DEPART_PCT,
  ETAPE_Y_FINAL_PCT,
  SORTIE_S,
  TAILLES_TEXTE,
  TENUE_S,
  etapeMontante,
} from "./etapes";

/** Durée de référence de l'effet : entrée 0,3 s, tenue 2 s, sortie 0,2 s. */
export const DUREE_REFERENCE_S = ENTREE_S + TENUE_S + SORTIE_S;

const TOILE_LARGEUR = 1000;
/** La toile vaut un cadre de 1080 de large : les tailles de l'effet (en % de la hauteur du cadre) s'y transposent. */
const CADRE_LARGEUR_PX = 1080;
const CADRE_HAUTEUR_PX = 1920;
const ECHELLE_TOILE = TOILE_LARGEUR / CADRE_LARGEUR_PX;
const BANDE_HAUTEUR_PX = Math.round((ETAPE_HAUTEUR_PCT / 100) * CADRE_HAUTEUR_PX * ECHELLE_TOILE);
const POLICE_PX = Math.round((TAILLES_TEXTE.etape.taillePctHauteur / 100) * CADRE_HAUTEUR_PX * ECHELLE_TOILE);
/** Montée de l'effet (de `ETAPE_Y_DEPART_PCT` à `ETAPE_Y_FINAL_PCT`), en pixels de la toile. */
const MONTE_PX = Math.round(((ETAPE_Y_DEPART_PCT - ETAPE_Y_FINAL_PCT) / 100) * CADRE_HAUTEUR_PX * ECHELLE_TOILE);
/** En deçà, l'entrée ou la sortie de l'effet n'a plus une seule image : la pièce ne dessine rien. */
const IMAGES_MIN = 13;

/** Toile de la pièce : la bande de l'étape, plus la place de sa montée. */
export const TOILE_ETAPE_QUI_MONTE = { largeur: TOILE_LARGEUR, hauteur: BANDE_HAUTEUR_PX + MONTE_PX } as const;

/** Numéro d'étape (1 à 9) et libellé court (1 à 5 mots), mêmes bornes que l'effet. */
export interface ParametresEtapeQuiMonte {
  numero: number;
  libelle: string;
}

const arrondi = (n: number): number => Math.round(n * 100) / 100;

/** Jamais d'exception : `null` = la pièce n'apparaît pas. */
export function validerEtapeQuiMonte(p: unknown): ParametresEtapeQuiMonte | null {
  try {
    if (typeof p !== "object" || p === null || Array.isArray(p)) return null;
    const { numero, libelle } = p as Record<string, unknown>;
    if (typeof numero !== "number" || !Number.isInteger(numero) || numero < ETAPE_NUMERO_MIN || numero > ETAPE_NUMERO_MAX) return null;
    if (typeof libelle !== "string") return null;
    const texte = libelle.trim().replace(/\s+/g, " ");
    const mots = texte.split(" ").filter(Boolean).length;
    if (mots < 1 || mots > ETAPE_MOTS_MAX) return null;
    return { numero, libelle: texte };
  } catch {
    return null;
  }
}

export const OBJET_ETAPE_QUI_MONTE: DefinitionObjet<ParametresEtapeQuiMonte> = {
  id: "objet-etape-qui-monte",
  famille: "etiquette",
  capacite: "objet.etiquette",
  valider: validerEtapeQuiMonte,
  toile: TOILE_ETAPE_QUI_MONTE,
  dureeSec: { min: 2, max: 4 },
  donnees: "aucune",
  Rendu(pr: ProprietesObjet<ParametresEtapeQuiMonte>): JSX.Element {
    const p = validerEtapeQuiMonte(pr.parametres);
    if (!p || !Number.isFinite(pr.dureeImages) || pr.dureeImages < IMAGES_MIN) return <></>;
    // L'effet dure 2,5 s : les images de la scène sont mises à l'échelle de cette durée, mêmes proportions.
    const ips = pr.dureeImages / DUREE_REFERENCE_S;
    const { y, opacite, echelle } = etapeMontante({ ...p, debutImage: 0, ips })(pr.image);
    const c = couleursSur(pr.fond);
    const montee = arrondi(MONTE_PX * ((y - ETAPE_Y_FINAL_PCT) / (ETAPE_Y_DEPART_PCT - ETAPE_Y_FINAL_PCT)));
    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: opacite,
          transform: `scale(${arrondi(echelle)})`,
          transformOrigin: "center top",
          fontFamily: FAMILLE_CSS_AXION,
        }}
      >
        <div
          data-etape-qui-monte={p.numero}
          style={{
            position: "absolute",
            left: `${ETAPE_X_PCT}%`,
            top: montee,
            width: `${ETAPE_LARGEUR_PCT}%`,
            height: BANDE_HAUTEUR_PX,
            boxSizing: "border-box",
            background: c.texte,
            color: c.fond,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "0.4em",
            whiteSpace: "nowrap",
            overflow: "hidden",
            fontWeight: TAILLES_TEXTE.etape.graisse,
            fontSize: POLICE_PX,
          }}
        >
          <span>{`Étape ${p.numero}`}</span>
          <span>{p.libelle}</span>
        </div>
      </div>
    );
  },
};

/** Données de planche (entrées valides), lues plus tard par la planche des titres de couverture. */
export const EXEMPLES_ETAPE_QUI_MONTE: readonly ParametresEtapeQuiMonte[] = [
  { numero: 1, libelle: "Le bon réflexe" },
  { numero: 3, libelle: "On pose le cadre" },
  { numero: 5, libelle: "Le devis part" },
];
