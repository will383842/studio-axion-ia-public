/** X-23 : les cartes « expliquer », rendues par l'opération `composition` existante, sans mode. */
import { Composition } from "remotion";
import { COMPOSITION_ECRAN_EN_GRAND, type ProprietesEcranEnGrand } from "../../../../../src/briques/motion/expliquer-rendu";
import { EcranEnGrand } from "./EcranEnGrand";

const DEFAUT: ProprietesEcranEnGrand = { ratio: "9:16", largeur: 1080, hauteur: 1920, hauteurVideo: 1920, disposition: "plein-ecran", fps: 25, images: 125, src: "", cadre: { x: 40, y: 637, l: 1000, h: 563 }, image: { x: 0, y: 0, l: 1000, h: 563 } };

const meta = ({ props }: { props: ProprietesEcranEnGrand }) => ({ width: props.largeur, height: props.hauteur, fps: props.fps, durationInFrames: Math.max(1, props.images) });

export function CompositionsExpliquer() {
  return <Composition id={COMPOSITION_ECRAN_EN_GRAND} component={EcranEnGrand} durationInFrames={125} fps={25} width={1080} height={1920} defaultProps={DEFAUT} calculateMetadata={meta} />;
}
