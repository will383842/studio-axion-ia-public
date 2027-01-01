/** X-23 : les cartes « expliquer », rendues par l'opération `composition` existante, sans mode. */
import { Composition } from "remotion";
import type { COMPOSITION_ECRAN_EN_GRAND, ProprietesEcranEnGrand } from "../../../../../src/briques/motion/expliquer";
import { EcranEnGrand } from "./EcranEnGrand";

// Types seulement depuis la brique : le paquet de rendu ne résout pas ses alias. Le type tient l'identifiant égal.
const ECRAN: typeof COMPOSITION_ECRAN_EN_GRAND = "EcranEnGrand";

const DEFAUT: ProprietesEcranEnGrand = { ratio: "9:16", largeur: 1080, hauteur: 1920, hauteurVideo: 1920, disposition: "plein-ecran", fps: 25, images: 125, src: "", cadre: { x: 40, y: 637, l: 1000, h: 563 }, image: { x: 0, y: 0, l: 1000, h: 563 } };

const meta = ({ props }: { props: ProprietesEcranEnGrand }) => ({ width: props.largeur, height: props.hauteur, fps: props.fps, durationInFrames: Math.max(1, props.images) });

export function CompositionsExpliquer() {
  return <Composition id={ECRAN} component={EcranEnGrand} durationInFrames={125} fps={25} width={1080} height={1920} defaultProps={DEFAUT} calculateMetadata={meta} />;
}
