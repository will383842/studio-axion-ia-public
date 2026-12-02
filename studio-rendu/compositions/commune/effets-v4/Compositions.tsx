/**
 * FICHE 26 (plan des effets V4) : planches Remotion 9:16 et 16:9 de tous les effets.
 *
 * DEUX compositions par composant, inscrites dans `Racine.tsx` par UNE ligne : `<Nom>-9x16` (1080 × 1920) et
 * `<Nom>-16x9` (1920 × 1080), à 25 i/s. La 9:16 dure 75 images (3 s) et la 16:9 en dure 100 (4 s) ; les exemples
 * viennent tous de `./exemples.ts`. Aucune composition n'est appelée par un générateur : ce sont des planches de
 * contrôle lancées à la main dans le Studio Remotion.
 *
 * Les composants qui lisent leur image dans Remotion (`FlouMouvement`, `EventailCartes`, `TelephoneTroisD`,
 * `CadreVerticalSombre`, `CartesLogo`, `CaptureSurFlou`, `DefileEtiquettes`, `FinLogoNoir`) sont montés tels quels ;
 * ceux qui reçoivent `image` / `ips` en propriétés sont enveloppés ici, et l'enveloppe lit l'image courante. Rien
 * n'est branché : les interrupteurs des briques restent ÉTEINTS. Aucun réseau, aucune horloge propre, aucun hasard.
 *
 * BR-RACINE-V4-V1 (17 effets, 34 compositions) : quatre pièces éteintes ont reçu leurs deux planches, sans qu'aucune
 * ne soit branchée — le trait au feutre (`TraitFeutre`, X1-09), la barre de temps (`BarreTemps`, X1-16), le zoom à
 * travers un mot (`ZoomMot`, X1-05, la composition neuve de `./ZoomMot.tsx` qui compose la pièce pure
 * `habillage-commun/transition-zoom-mot.ts`) et « Étape N » sur décor flouté (`EtapeFondFlou`, `etape-fond-flou`,
 * pièces pures `titres-couverture/etapes.ts` et `fond-etape.ts`). Toujours UNE seule ligne dans `Racine.tsx`.
 */
import { Fragment } from "react";
import { AbsoluteFill, Composition, useCurrentFrame, useVideoConfig } from "remotion";
import { PALETTE } from "../../../../src/briques/charte/axion-2026";
import { FAMILLE_CSS_AXION } from "../../../../src/briques/jetons-motion";
import type { PositionMouvement } from "../../../../src/briques/motion/camera-couverture/flou-mouvement";
import { barreTemps, graduationsEnPx, reperesEnPx, TAILLE_GRADUATION } from "../../../../src/briques/motion/petits-objets/barre-temps";
import { effetIntonation } from "../../../../src/briques/motion/texte-effets/effets";
import { fondFlouSousEtape } from "../../../../src/briques/motion/titres-couverture/fond-etape";
import { ETAPE_HAUTEUR_PCT, ETAPE_LARGEUR_PCT, ETAPE_X_PCT, TAILLES_TEXTE, etapeMontante, pastilleContexte } from "../../../../src/briques/motion/titres-couverture/etapes";
import { BarreTemps } from "../../petits-objets/BarreTemps";
import { TraitFeutre } from "../../petits-objets/TraitFeutre";
import { CaptureSurFlou, type ProprietesCaptureSurFlou } from "../ecrans-couverture/CaptureSurFlou";
import { CadreVerticalSombre } from "../ecrans-couverture/CadreVerticalSombre";
import { DefileEtiquettes } from "../ecrans-couverture/DefileEtiquettes";
import { EventailCartes } from "../ecrans-couverture/EventailCartes";
import { FlouMouvement } from "../ecrans-couverture/FlouMouvement";
import { PleinEcranIcone } from "../ecrans-couverture/PleinEcranIcone";
import { TelephoneTroisD } from "../ecrans-couverture/TelephoneTroisD";
import { FinLogoNoir } from "../fin/FinLogoNoir";
import { CartesLogo, type ProprietesCartesLogo } from "../logos/CartesLogo";
import { RevelationLogo } from "../logos/RevelationLogo";
import { chargerPoliceMarque } from "../police-marque";
import { PastilleMontante } from "../texte-effets/PastilleMontante";
import { PilePastilles } from "../texte-effets/PilePastilles";
import { ZoomMot } from "./ZoomMot";
import {
  EXEMPLE_CADRE_VERTICAL_SOMBRE,
  EXEMPLE_CAPTURE_SUR_FLOU,
  exempleBarreTemps,
  exempleCartesLogo,
  exempleDefileEtiquettes,
  exempleEtapeFondFlou,
  exempleEventailCartes,
  exempleFinLogoNoir,
  exempleFlouMouvement,
  exempleMotEmphase,
  exemplePastilleMontante,
  exemplePilePastilles,
  exemplePleinEcranIcone,
  exempleRevelationLogo,
  exempleTelephoneTroisD,
  exempleTraitFeutre,
  exempleZoomMot,
  type ExempleBarreTemps,
  type ExempleEtapeFondFlou,
  type ExempleFlouMouvement,
  type ExempleMotEmphase,
  type ExemplePastilleMontante,
  type ExemplePilePastilles,
  type ExemplePleinEcranIcone,
  type ExempleRevelationLogo,
  type ExempleTraitFeutre,
  type ExempleZoomMot,
} from "./exemples";

/* ---------------------------------------------------------------------------------------------------------- */
/* Enveloppes des composants qui reçoivent l'image et la cadence en propriétés                                */
/* ---------------------------------------------------------------------------------------------------------- */

/** Flou de mouvement : un bloc de la charte traverse la toile, le composant en répète les échos. */
function PlancheFlouMouvement(props: ExempleFlouMouvement) {
  const { width, height } = useVideoConfig();
  const cote = Math.round(Math.min(width, height) * 0.42);
  const position = (tS: number): PositionMouvement => {
    const angle = 2 * Math.PI * props.periodes * tS;
    return {
      x: props.amplitudePx * Math.sin(angle),
      y: props.amplitudePx * 0.35 * Math.cos(angle),
      rot: props.angleMaxDeg * Math.sin(angle + Math.PI / 3),
    };
  };
  return (
    <AbsoluteFill style={{ background: PALETTE.noir }}>
      <FlouMouvement position={position} echos={props.echos} flouMaxPx={props.flouMaxPx}>
        <div
          data-planche-flou-mouvement=""
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: cote,
            height: Math.round(cote * 0.62),
            transform: "translate(-50%, -50%)",
            boxSizing: "border-box",
            borderRadius: Math.round(cote * 0.16),
            background: PALETTE.orange,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: Math.round(cote * 0.06),
            padding: `0 ${Math.round(cote * 0.1)}px`,
          }}
        >
          {[1, 0.72, 0.46].map((part, i) => (
            <span
              key={i}
              style={{
                display: "block",
                width: `${Math.round(part * 100)}%`,
                height: Math.round(cote * 0.09),
                borderRadius: 999,
                background: i === 1 ? PALETTE.ivoire : PALETTE.gris,
              }}
            />
          ))}
        </div>
      </FlouMouvement>
    </AbsoluteFill>
  );
}

function PlanchePastilleMontante(props: ExemplePastilleMontante) {
  chargerPoliceMarque();
  const image = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: PALETTE.noir }}>
      <PastilleMontante {...props} image={image} ips={fps} />
    </AbsoluteFill>
  );
}

function PlanchePilePastilles(props: ExemplePilePastilles) {
  chargerPoliceMarque();
  const image = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: PALETTE.noir }}>
      <PilePastilles {...props} image={image} ips={fps} />
    </AbsoluteFill>
  );
}

/** Mise en emphase d'un mot : intonation pure de `texte-effets/effets.ts`, rendue centrée. */
function MotEmphase(props: ExempleMotEmphase) {
  chargerPoliceMarque();
  const image = useCurrentFrame();
  const { fps } = useVideoConfig();
  const style = effetIntonation(image, fps, props.options);
  return (
    <AbsoluteFill style={{ background: PALETTE.noir, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <span
        data-mot-emphase=""
        style={{ fontFamily: style.famille, fontWeight: style.graisse, fontSize: props.taillePx, lineHeight: 1, color: props.couleur }}
      >
        {props.texte}
      </span>
    </AbsoluteFill>
  );
}

function PlanchePleinEcranIcone(props: ExemplePleinEcranIcone) {
  chargerPoliceMarque();
  const image = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  return <PleinEcranIcone {...props} image={image} ips={fps} largeur={width} hauteur={height} />;
}

function PlancheRevelationLogo(props: ExempleRevelationLogo) {
  chargerPoliceMarque();
  const image = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  return <RevelationLogo {...props} image={image} ips={fps} largeur={width} hauteur={height} />;
}

function PlancheCartesLogo(props: ProprietesCartesLogo) {
  chargerPoliceMarque();
  return <CartesLogo {...props} />;
}

function PlancheCaptureSurFlou(props: ProprietesCaptureSurFlou) {
  chargerPoliceMarque();
  return <CaptureSurFlou {...props} />;
}

/* ---------------------------------------------------------------------------------------------------------- */
/* BR-RACINE-V4-V1 : les quatre pièces éteintes qui reçoivent leurs deux planches                              */
/* ---------------------------------------------------------------------------------------------------------- */

/**
 * Trait au feutre (X1-09) : le tracé avance sur les quatre cinquièmes de la composition (la pièce ne dessine rien
 * tant qu'il n'y a pas deux points), et le mot témoin est posé sous le trait — centré dans l'entourage, assis sur
 * le soulignement (le trait ouvert est tracé au bas de sa zone).
 */
export function PlancheTraitFeutre(props: ExempleTraitFeutre) {
  chargerPoliceMarque();
  const image = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progres = Math.min(1, image / Math.max(1, Math.round(durationInFrames * 0.8)));
  return (
    <AbsoluteFill style={{ background: PALETTE.noir }}>
      {props.traits.map((trait) => (
        <Fragment key={trait.genre}>
          <div
            data-mot-feutre={trait.genre}
            style={{
              position: "absolute",
              left: `${trait.zone.x}%`,
              width: `${trait.zone.largeur}%`,
              display: "flex",
              justifyContent: "center",
              fontFamily: FAMILLE_CSS_AXION,
              fontWeight: 800,
              fontSize: props.tailleMotPx,
              lineHeight: 1,
              color: PALETTE.ivoire,
              ...(trait.genre === "entourage"
                ? { top: `${trait.zone.y}%`, height: `${trait.zone.hauteur}%`, alignItems: "center" as const }
                : { bottom: `${100 - (trait.zone.y + trait.zone.hauteur)}%` }),
            }}
          >
            {props.mot}
          </div>
          <TraitFeutre genre={trait.genre} graine={props.graine} zone={trait.zone} progres={progres} ton={trait.ton} fond={props.fond} />
        </Fragment>
      ))}
    </AbsoluteFill>
  );
}

/**
 * Barre de temps (X1-16) : le composant dessine le rail et la barre ; les repères et les graduations chiffrées
 * viennent de la géométrie PURE de la pièce (`reperesEnPx`, `graduationsEnPx`, défaut 2 des planches V4), calculée
 * sur le cadre réel — c'est elle qui empêche deux graduations de se chevaucher dans la toile 16:9. À la première
 * image, le composant ne dessine rien (sa règle : barre vide, rien) : les repères sont alors seuls, puis le rail
 * apparaît dès que la barre a une largeur.
 */
export function PlancheBarreTemps(props: ExempleBarreTemps) {
  chargerPoliceMarque();
  const image = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const b = barreTemps({ image, dureeImages: durationInFrames, zone: props.zone, fond: props.fond });
  const cadre = { largeur: width, hauteur: height };
  return (
    <AbsoluteFill style={{ background: PALETTE.noir }}>
      <BarreTemps zone={props.zone} fond={props.fond} />
      {reperesEnPx(b, cadre).map((repere) => (
        <div
          key={`repere-${repere.position}`}
          data-repere={repere.position}
          style={{ position: "absolute", left: repere.x, top: repere.y, width: repere.largeur, height: repere.hauteur, background: PALETTE.ivoire }}
        />
      ))}
      {graduationsEnPx(b, cadre).map((graduation) => (
        <span
          key={`graduation-${graduation.part}`}
          data-graduation={graduation.part}
          style={{
            position: "absolute",
            left: graduation.x,
            top: graduation.y,
            width: graduation.largeur,
            height: graduation.hauteur,
            lineHeight: `${graduation.hauteur}px`,
            textAlign: "center",
            whiteSpace: "nowrap",
            fontFamily: FAMILLE_CSS_AXION,
            fontWeight: 700,
            fontSize: TAILLE_GRADUATION,
            color: PALETTE.ivoire,
          }}
        >
          {graduation.texte}
        </span>
      ))}
      <div
        data-progression-barre-temps=""
        style={{ position: "absolute", left: `${props.zone.gauche}%`, top: "4%", fontFamily: FAMILLE_CSS_AXION, fontWeight: 500, fontSize: 24, color: PALETTE.ivoire }}
      >
        progression {Math.round(b.progression * 100)} %
      </div>
    </AbsoluteFill>
  );
}

/** Zoom à travers un mot (X1-05) : l'enveloppe ne fait que charger la police, la composition est dans `./ZoomMot.tsx`. */
export function PlancheZoomMot(props: ExempleZoomMot) {
  chargerPoliceMarque();
  return <ZoomMot {...props} />;
}

/** Part de la fenêtre de flou atteinte à l'instant `t` (secondes) : montée sur `fonduSec`, tenue, descente sur `fonduSec`. */
function partDeLaFenetre(t: number, fenetre: { debutSec: number; finSec: number; fonduSec: number }): number {
  return Math.min(1, Math.max(0, (t - fenetre.debutSec) / fenetre.fonduSec), Math.max(0, (fenetre.finSec - t) / fenetre.fonduSec));
}

/**
 * « Étape N » sur décor flouté (etape-fond-flou, C11-T6b-c) : le décor témoin (des blocs de la charte, jamais une
 * personne) est flouté et assombri par la fenêtre PURE de `fondFlouSousEtape`, pendant que « Étape N » monte par
 * `etapeMontante` et que la pastille de contexte tient toute la composition. Le décor est dessiné par la planche :
 * le flou par filtre ne peut donc atteindre personne, et il s'éteint tout seul avec la fenêtre.
 */
export function PlancheEtapeFondFlou(props: ExempleEtapeFondFlou) {
  chargerPoliceMarque();
  const image = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const etat = etapeMontante({ numero: props.numero, libelle: props.libelle, debutImage: props.debutImage, ips: fps })(image);
  const fenetre = fondFlouSousEtape(props.debutImage / fps, props.options)[0];
  const part = fenetre ? partDeLaFenetre(image / fps, fenetre) : 0;
  const flouPx = fenetre ? fenetre.flouPx * part : 0;
  const assombrir = fenetre ? fenetre.assombrir * part : 0;
  const pastille = pastilleContexte({ texte: props.pastille, ratio: props.ratio });
  const cote = Math.round(Math.min(width, height) * 0.5);
  return (
    <AbsoluteFill style={{ background: PALETTE.noir }}>
      {/* Le décor témoin : une carte de la charte, sous la fenêtre de flou. */}
      <AbsoluteFill data-decor-etape="" style={{ filter: `blur(${flouPx}px)`, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: cote,
            height: Math.round(cote * 0.62),
            boxSizing: "border-box",
            borderRadius: Math.round(cote * 0.08),
            background: PALETTE.ivoire,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: Math.round(cote * 0.06),
            padding: `0 ${Math.round(cote * 0.1)}px`,
          }}
        >
          {[1, 0.72, 0.46].map((largeurPart, i) => (
            <span key={i} style={{ display: "block", width: `${Math.round(largeurPart * 100)}%`, height: Math.round(cote * 0.07), borderRadius: 999, background: i === 1 ? PALETTE.terracotta : PALETTE.gris }} />
          ))}
        </div>
      </AbsoluteFill>
      {/* L'assombrissement du décor : la part d'assombrissement de la fenêtre, sur un voile noir. */}
      <AbsoluteFill data-voile-etape={assombrir} style={{ background: PALETTE.noir, opacity: assombrir }} />
      {/* La pastille de contexte : coin haut gauche, au-dessus du visage, tenue toute la composition. */}
      <div
        data-pastille-etape=""
        style={{
          position: "absolute",
          left: `${pastille.x}%`,
          top: `${pastille.y}%`,
          width: `${pastille.largeur}%`,
          height: `${pastille.hauteur}%`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: FAMILLE_CSS_AXION,
          fontWeight: TAILLES_TEXTE.pastille.graisse,
          fontSize: Math.round((TAILLES_TEXTE.pastille.taillePctHauteur / 100) * height),
          color: PALETTE.ivoire,
        }}
      >
        {props.pastille}
      </div>
      {/* « Étape N » qui monte : hauteur, opacité et échelle viennent de la pièce pure. */}
      <div
        data-etape=""
        data-opacite-etape={etat.opacite}
        style={{
          position: "absolute",
          left: `${ETAPE_X_PCT}%`,
          top: `${etat.y}%`,
          width: `${ETAPE_LARGEUR_PCT}%`,
          height: `${ETAPE_HAUTEUR_PCT}%`,
          display: "flex",
          alignItems: "center",
          fontFamily: FAMILLE_CSS_AXION,
          color: PALETTE.ivoire,
          opacity: etat.opacite,
          transform: `scale(${etat.echelle})`,
          transformOrigin: "left center",
        }}
      >
        <span style={{ fontWeight: TAILLES_TEXTE.etape.graisse, fontSize: Math.round((TAILLES_TEXTE.etape.taillePctHauteur / 100) * height), lineHeight: 1 }}>
          Étape {props.numero}
        </span>
        <span style={{ fontWeight: TAILLES_TEXTE.pastille.graisse, fontSize: Math.round((TAILLES_TEXTE.etape.taillePctHauteur / 100) * height * 0.55), lineHeight: 1 }}>
          &nbsp;· {props.libelle}
        </span>
      </div>
    </AbsoluteFill>
  );
}

/* ---------------------------------------------------------------------------------------------------------- */
/* Inscription des 34 compositions                                                                            */
/* ---------------------------------------------------------------------------------------------------------- */

export function CompositionsEffetsV4() {
  return (
    <>
      <Composition id="FlouMouvement-9x16" component={PlancheFlouMouvement} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleFlouMouvement("9x16")} />
      <Composition id="FlouMouvement-16x9" component={PlancheFlouMouvement} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleFlouMouvement("16x9")} />

      <Composition id="PastilleMontante-9x16" component={PlanchePastilleMontante} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exemplePastilleMontante("9x16")} />
      <Composition id="PastilleMontante-16x9" component={PlanchePastilleMontante} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exemplePastilleMontante("16x9")} />

      <Composition id="PilePastilles-9x16" component={PlanchePilePastilles} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exemplePilePastilles("9x16")} />
      <Composition id="PilePastilles-16x9" component={PlanchePilePastilles} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exemplePilePastilles("16x9")} />

      <Composition id="MotEmphase-9x16" component={MotEmphase} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleMotEmphase("9x16")} />
      <Composition id="MotEmphase-16x9" component={MotEmphase} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleMotEmphase("16x9")} />

      <Composition id="PleinEcranIcone-9x16" component={PlanchePleinEcranIcone} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exemplePleinEcranIcone("9x16")} />
      <Composition id="PleinEcranIcone-16x9" component={PlanchePleinEcranIcone} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exemplePleinEcranIcone("16x9")} />

      <Composition id="EventailCartes-9x16" component={EventailCartes} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleEventailCartes("9x16")} />
      <Composition id="EventailCartes-16x9" component={EventailCartes} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleEventailCartes("16x9")} />

      <Composition id="TelephoneTroisD-9x16" component={TelephoneTroisD} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleTelephoneTroisD("9x16")} />
      <Composition id="TelephoneTroisD-16x9" component={TelephoneTroisD} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleTelephoneTroisD("16x9")} />

      <Composition id="CadreVerticalSombre-9x16" component={CadreVerticalSombre} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={EXEMPLE_CADRE_VERTICAL_SOMBRE} />
      <Composition id="CadreVerticalSombre-16x9" component={CadreVerticalSombre} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={EXEMPLE_CADRE_VERTICAL_SOMBRE} />

      <Composition id="RevelationLogo-9x16" component={PlancheRevelationLogo} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleRevelationLogo("9x16")} />
      <Composition id="RevelationLogo-16x9" component={PlancheRevelationLogo} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleRevelationLogo("16x9")} />

      <Composition id="CartesLogo-9x16" component={PlancheCartesLogo} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleCartesLogo("9x16")} />
      <Composition id="CartesLogo-16x9" component={PlancheCartesLogo} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleCartesLogo("16x9")} />

      <Composition id="CaptureSurFlou-9x16" component={PlancheCaptureSurFlou} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={EXEMPLE_CAPTURE_SUR_FLOU} />
      <Composition id="CaptureSurFlou-16x9" component={PlancheCaptureSurFlou} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={EXEMPLE_CAPTURE_SUR_FLOU} />

      <Composition id="DefileEtiquettes-9x16" component={DefileEtiquettes} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleDefileEtiquettes("9x16")} />
      <Composition id="DefileEtiquettes-16x9" component={DefileEtiquettes} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleDefileEtiquettes("16x9")} />

      <Composition id="FinLogoNoir-9x16" component={FinLogoNoir} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleFinLogoNoir("9x16")} />
      <Composition id="FinLogoNoir-16x9" component={FinLogoNoir} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleFinLogoNoir("16x9")} />

      {/* BR-RACINE-V4-V1 : quatre pièces éteintes, deux planches chacune. Rien n'est branché (aucun générateur ne les appelle). */}
      <Composition id="TraitFeutre-9x16" component={PlancheTraitFeutre} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleTraitFeutre("9x16")} />
      <Composition id="TraitFeutre-16x9" component={PlancheTraitFeutre} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleTraitFeutre("16x9")} />

      <Composition id="BarreTemps-9x16" component={PlancheBarreTemps} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleBarreTemps("9x16")} />
      <Composition id="BarreTemps-16x9" component={PlancheBarreTemps} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleBarreTemps("16x9")} />

      <Composition id="ZoomMot-9x16" component={PlancheZoomMot} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleZoomMot("9x16")} />
      <Composition id="ZoomMot-16x9" component={PlancheZoomMot} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleZoomMot("16x9")} />

      <Composition id="EtapeFondFlou-9x16" component={PlancheEtapeFondFlou} durationInFrames={75} fps={25} width={1080} height={1920} defaultProps={exempleEtapeFondFlou("9x16")} />
      <Composition id="EtapeFondFlou-16x9" component={PlancheEtapeFondFlou} durationInFrames={100} fps={25} width={1920} height={1080} defaultProps={exempleEtapeFondFlou("16x9")} />
    </>
  );
}
