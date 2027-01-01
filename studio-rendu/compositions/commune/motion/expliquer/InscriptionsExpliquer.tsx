/** X-23 : les cartes « expliquer », rendues par l'opération `composition` existante, sans mode. */
import { Composition } from "remotion";
import type { COMPOSITION_CAPTURE_TELEPHONE, COMPOSITION_ECRAN_EN_GRAND, COMPOSITION_JAUGE_CHIFFRE, ProprietesCaptureTelephone, ProprietesEcranEnGrand, ProprietesJaugeChiffre } from "../../../../../src/briques/motion/expliquer";
import { CaptureTelephone } from "./CaptureTelephone";
import { EcranEnGrand } from "./EcranEnGrand";
import { JaugeChiffre } from "./JaugeChiffre";

// Types seulement depuis la brique : le paquet de rendu ne résout pas ses alias. Le type tient l'identifiant égal.
const ECRAN: typeof COMPOSITION_ECRAN_EN_GRAND = "EcranEnGrand";
const TELEPHONE_ID: typeof COMPOSITION_CAPTURE_TELEPHONE = "CaptureTelephone";
const JAUGE_ID: typeof COMPOSITION_JAUGE_CHIFFRE = "JaugeChiffre";

const DEFAUT: ProprietesEcranEnGrand = { ratio: "9:16", largeur: 1080, hauteur: 1920, hauteurVideo: 1920, disposition: "plein-ecran", fps: 25, images: 125, src: "", cadre: { x: 40, y: 637, l: 1000, h: 563 }, image: { x: 0, y: 0, l: 1000, h: 563 } };

const DEFAUT_TELEPHONE: ProprietesCaptureTelephone = { ratio: "9:16", largeur: 1080, hauteur: 1920, hauteurVideo: 1920, disposition: "plein-ecran", fps: 25, images: 100, src: "", telephone: { x: 160, y: 192, l: 760, h: 1520 }, coupeY: 1267, bord: 23, rayon: 91, encoche: { l: 167, h: 30, rayon: 23 }, image: { l: 714, h: 1547 } };

const DEFAUT_JAUGE: ProprietesJaugeChiffre = { ratio: "9:16", largeur: 1080, hauteur: 960, hauteurVideo: 1920, disposition: "moitie-haute", fps: 25, images: 100, nombre: { y: 300, h: 220, taille: 160, texte: "40 %" }, jauge: { type: "arc", cx: 540, cy: 620, rayon: 360, epaisseur: 50, part: 0.4 }, sourceLigne: { y: 820, h: 100, taille: 40, texte: "Source : exemple" } };

const meta = ({ props }: { props: ProprietesEcranEnGrand | ProprietesCaptureTelephone | ProprietesJaugeChiffre }) => ({ width: props.largeur, height: props.hauteur, fps: props.fps, durationInFrames: Math.max(1, props.images) });

export function CompositionsExpliquer() {
  return (
    <>
      <Composition id={ECRAN} component={EcranEnGrand} durationInFrames={125} fps={25} width={1080} height={1920} defaultProps={DEFAUT} calculateMetadata={meta} />
      <Composition id={TELEPHONE_ID} component={CaptureTelephone} durationInFrames={100} fps={25} width={1080} height={1920} defaultProps={DEFAUT_TELEPHONE} calculateMetadata={meta} />
      <Composition id={JAUGE_ID} component={JaugeChiffre} durationInFrames={100} fps={25} width={1080} height={960} defaultProps={DEFAUT_JAUGE} calculateMetadata={meta} />
    </>
  );
}
