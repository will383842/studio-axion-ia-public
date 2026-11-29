/**
 * FICHE 17 (effets V4) : CARTES-LOGO — carte qui tourne avec flou puis éventail, et carrousel entrant par la droite
 * (#10, #12).
 *
 * Composant NON BRANCHÉ (`CARTES_LOGO_ACTIF` reste éteint) : il lit seulement l'image courante et la configuration
 * vidéo, puis délègue toute la géométrie et toute l'animation à la brique pure `cartes-logo`. Aucune horloge, aucun
 * hasard, aucune mesure.
 *
 * Une carte = un logo + son nom. Le tracé n'est dessiné que si le logo est UTILISABLE : un logo « a-valider » est
 * refusé hors `apercu` (règle de statut de `revelation.ts`) et la carte garde alors son nom seul. Les couleurs
 * viennent de la charte (`couleursSur`) : aucun hexadécimal en dur. Le tracé porte la couleur officielle de la
 * marque, ou un aplat de la charte quand `teinte` le demande (une marque sombre se lit mal sur le fond noir).
 *
 * Deux modes : `carrousel` (défaut) monte le carrousel de `carrouselLogos` ; `tournante` monte la carte qui tourne
 * (`carteLogoTournante`) puis l'éventail qui prend le relais. Le flou de mouvement des échos pilote un filtre CSS
 * `blur()` : le flou est rendu sans multiplier les couches inutilement.
 */
import type { CSSProperties, JSX } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { CHARTE_AXION, FAMILLE_CSS_AXION, couleursSur, type FondAxion } from "../../../../src/briques/jetons-motion";
import type { EchoMouvement } from "../../../../src/briques/motion/camera-couverture/flou-mouvement";
import {
  DUREE_ROTATION,
  carteLogoCentree,
  carteLogoTournante,
  carrouselLogos,
  logoDeCarte,
  type BoiteCarteLogo,
  type LogoDeCarte,
} from "../../../../src/briques/motion/logos-marques/cartes-logo";

export type ModeCartesLogo = "carrousel" | "tournante";

/** Teinte du tracé : couleur officielle de la marque, ou aplat de la charte (lisible sur le fond). */
export type TeinteCartesLogo = "marque" | "ivoire" | "noir";

export type ProprietesCartesLogo = {
  /** Identifiants de logos (`LOGOS_MARQUES`), dans l'ordre d'entrée (2 à 6). Hors bornes : rien n'est rendu. */
  logos?: readonly string[];
  /** Début de l'animation (s). */
  debut?: number;
  /** `carrousel` (défaut) : les cartes entrent par la droite ; `tournante` : une carte tourne, puis l'éventail. */
  mode?: ModeCartesLogo;
  /** Aperçu : les logos « a-valider » sont alors dessinés (sinon la carte garde son nom seul). */
  apercu?: boolean;
  /** Teinte du tracé ; `marque` par défaut (une marque sombre se lit mal sur le fond noir : passer `ivoire`). */
  teinte?: TeinteCartesLogo;
  fond?: FondAxion;
};

/** Couleur du tracé : couleur officielle de la marque, ou aplat de la charte. */
function couleurDuTrace(couleurMarque: string, teinte: TeinteCartesLogo): string {
  if (teinte === "ivoire") return CHARTE_AXION.ivoire;
  if (teinte === "noir") return CHARTE_AXION.noir;
  return typeof couleurMarque === "string" && couleurMarque.trim() !== "" ? couleurMarque : CHARTE_AXION.ivoire;
}

/** Boîte d'une carte à l'écran (l'éventail fournit déjà son rayon). */
type Boite = { x: number; y: number; w: number; h: number; rayon?: number };

const borne01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/**
 * Amplitude du flou de mouvement (px) : déplacement des échos, la rotation comptant pour la course de son bord
 * (un demi-tour de carte = une course de `π × côté / 2`).
 */
function amplitudeFlou(echos: EchoMouvement[], cote: number): number {
  let max = 0;
  for (const e of echos) {
    const course = Math.abs(e.drot) * (Math.PI / 180) * (cote / 2);
    max = Math.max(max, Math.hypot(e.dx, e.dy) + course);
  }
  return max;
}

/** Filtre CSS de flou de mouvement : `undefined` au repos (aucun filtre, aucune couche inutile). */
function flouDe(echos: EchoMouvement[], cote: number): string | undefined {
  const amplitude = amplitudeFlou(echos, cote);
  return amplitude > 0.35 ? `blur(${(amplitude * 0.6).toFixed(2)}px)` : undefined;
}

/** Une carte-logo : fond de la charte, filet, logo (si utilisable) et nom. */
function Carte({
  boite,
  logo,
  opacite,
  filtre,
  transform,
  teinte,
  fond,
}: {
  boite: Boite;
  logo: LogoDeCarte | null;
  opacite: number;
  filtre?: string;
  transform?: string;
  teinte: TeinteCartesLogo;
  fond: FondAxion;
}) {
  const c = couleursSur(fond);
  const cote = Math.min(boite.w, boite.h);
  const vue = logo ? logo.vue : [0, 0, 24, 24];
  return (
    <div
      style={{
        position: "absolute",
        left: boite.x,
        top: boite.y,
        width: boite.w,
        height: boite.h,
        borderRadius: boite.rayon ?? 0,
        background: c.panneauRelief,
        border: `2px solid ${c.filet}`,
        opacity: borne01(opacite),
        filter: filtre,
        transform,
        transformOrigin: "50% 50%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: cote * 0.07,
        overflow: "hidden",
      }}
    >
      {logo && logo.utilisable ? (
        <svg
          viewBox={`${vue[0]} ${vue[1]} ${vue[2]} ${vue[3]}`}
          width={cote * 0.46}
          height={cote * 0.46}
          role="img"
          aria-label={logo.nom}
          preserveAspectRatio="xMidYMid meet"
        >
          <path d={logo.d} fill={couleurDuTrace(logo.couleur, teinte)} />
        </svg>
      ) : null}
      <span
        style={{
          fontFamily: FAMILLE_CSS_AXION,
          fontSize: cote * 0.12,
          fontWeight: 600,
          lineHeight: 1.1,
          textAlign: "center",
          color: c.texte,
          padding: `0 ${boite.w * 0.06}px`,
        }}
      >
        {logo ? logo.nom : ""}
      </span>
    </div>
  );
}

/**
 * Cartes-logo : `carrousel` (2 à 6 cartes entrant par la droite) ou `tournante` (une carte tourne d'un tour complet
 * en 0,5 s avec flou de mouvement, puis l'éventail prend le relais). Hors bornes : rien n'est dessiné, sans erreur.
 */
export function CartesLogo({
  logos = [],
  debut = 0,
  mode = "carrousel",
  apercu = false,
  teinte = "marque",
  fond = "noir",
}: ProprietesCartesLogo): JSX.Element {
  const image = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const t = image / (fps > 0 ? fps : 25);
  const liste: readonly string[] = Array.isArray(logos) ? logos : [];
  const cadre: CSSProperties = {
    background: CHARTE_AXION[fond],
    fontFamily: FAMILLE_CSS_AXION,
    overflow: "hidden",
  };

  if (mode === "tournante") {
    const etat = carteLogoTournante(t, debut, { largeur: width, hauteur: height, cartes: liste.length });
    const centre: BoiteCarteLogo = carteLogoCentree({ largeur: width, hauteur: height });
    return (
      <AbsoluteFill style={cadre}>
        {t < debut + DUREE_ROTATION ? (
          <Carte
            boite={centre}
            logo={logoDeCarte(liste[0], apercu)}
            opacite={1}
            filtre={flouDe(etat.echos, centre.w)}
            transform={`perspective(1400px) rotateY(${etat.rotateY.toFixed(3)}deg)`}
            teinte={teinte}
            fond={fond}
          />
        ) : null}
        {etat.eventail
          ? etat.eventail.map((carte, i) => (
              <Carte
                key={i}
                boite={carte}
                logo={logoDeCarte(liste[i], apercu)}
                opacite={carte.opacite}
                filtre={flouDe(carte.echos, carte.w)}
                transform={`rotate(${carte.angleDeg.toFixed(3)}deg)`}
                teinte={teinte}
                fond={fond}
              />
            ))
          : null}
      </AbsoluteFill>
    );
  }

  const carrousel = carrouselLogos({
    n: liste.length,
    t,
    debut,
    largeur: width,
    hauteur: height,
    logos: liste,
    apercu,
  });

  return (
    <AbsoluteFill style={cadre}>
      {carrousel
        ? carrousel.cartes.map((carte, i) => (
            <Carte
              key={i}
              boite={carte}
              logo={carte.logo}
              opacite={carte.opacite}
              filtre={flouDe(carte.echos, carte.w)}
              teinte={teinte}
              fond={fond}
            />
          ))
        : null}
    </AbsoluteFill>
  );
}
