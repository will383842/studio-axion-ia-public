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
 */
import { AbsoluteFill, Composition, useCurrentFrame, useVideoConfig } from "remotion";
import { PALETTE } from "../../../../src/briques/charte/axion-2026";
import type { PositionMouvement } from "../../../../src/briques/motion/camera-couverture/flou-mouvement";
import { effetIntonation } from "../../../../src/briques/motion/texte-effets/effets";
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
import {
  EXEMPLE_CADRE_VERTICAL_SOMBRE,
  EXEMPLE_CAPTURE_SUR_FLOU,
  exempleCartesLogo,
  exempleDefileEtiquettes,
  exempleEventailCartes,
  exempleFinLogoNoir,
  exempleFlouMouvement,
  exempleMotEmphase,
  exemplePastilleMontante,
  exemplePilePastilles,
  exemplePleinEcranIcone,
  exempleRevelationLogo,
  exempleTelephoneTroisD,
  type ExempleFlouMouvement,
  type ExempleMotEmphase,
  type ExemplePastilleMontante,
  type ExemplePilePastilles,
  type ExemplePleinEcranIcone,
  type ExempleRevelationLogo,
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
/* Inscription des 26 compositions                                                                            */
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
    </>
  );
}
