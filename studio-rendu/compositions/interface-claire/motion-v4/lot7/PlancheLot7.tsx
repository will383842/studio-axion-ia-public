import React from "react";
/**
 * D-09 · PLANCHE DU LOT 7 (validation seulement, non inscrite) : trois images par modèle, en 9:16. Textes inventés.
 * `PlancheTitreFixe` et `PlancheBarreRecherche` : images 3 (entrée), 60 (posé), 88 (sortie).
 */
import { AbsoluteFill, Composition } from "remotion";
import { COULEURS, Polices } from "../lot1/commun-lot1";
import { TitreFixe } from "./TitreFixe";
import { BarreRecherche } from "./BarreRecherche";
import { CaptureInclinee } from "./CaptureInclinee";
import { DEFAUTS_SCENE_SEULE, FORMAT_SCENE_SEULE, metaSceneSeule, SceneSeule } from "./SceneSeule";

export const DUREE_PLANCHE_LOT7 = 90;
export const IMAGES_PLANCHE_LOT7 = { debut: 3, milieu: 60, fin: 88 } as const;
type Props = { texte: string };

const fond = (enfant: React.ReactNode) => <AbsoluteFill style={{ background: COULEURS.GRIS }}><Polices>{enfant}</Polices></AbsoluteFill>;
const SceneTitre = ({ texte }: Props) => fond(<TitreFixe texte={texte} duree={DUREE_PLANCHE_LOT7} />);
/** Aucune vraie capture dans le dépôt : un faux écran dessiné par le code (rectangles, faux texte). */
const FAUX_ECRAN = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="#fff"/><rect width="360" height="1080" fill="#B0AEA5"/>${[0, 1, 2, 3, 4].map((k) => `<rect x="440" y="${120 + k * 180}" width="${1300 - k * 140}" height="60" fill="#5E5D59"/><rect x="440" y="${200 + k * 180}" width="900" height="34" fill="#B0AEA5"/>`).join("")}</svg>`,
)}`;
type PropsCapture = { zone: boolean };
const SceneCapture = ({ zone }: PropsCapture) => fond(<CaptureInclinee src={FAUX_ECRAN} largeur={1920} hauteur={1080} zone={zone ? { x: 0.2, y: 0.05, l: 0.4, h: 0.35 } : undefined} duree={DUREE_PLANCHE_LOT7} />);
const SceneBarre = ({ texte }: Props) => fond(<BarreRecherche question={texte} instants={[]} duree={DUREE_PLANCHE_LOT7} />);

export function RacineLot7() {
  const format = { durationInFrames: DUREE_PLANCHE_LOT7, fps: 30, width: 1080, height: 1920 };
  return (
    <>
      <Composition id="PlancheTitreFixe" component={SceneTitre} {...format} defaultProps={{ texte: "Axion-IA.com répond à vos clients la nuit" }} />
      <Composition id="PlancheBarreRecherche" component={SceneBarre} {...format} defaultProps={{ texte: "comment répondre à un client ?" }} />
      <Composition id="PlancheCaptureInclinee" component={SceneCapture} {...format} defaultProps={{ zone: false }} />
      <Composition id="PlancheScene" component={SceneSeule} {...FORMAT_SCENE_SEULE} defaultProps={DEFAUTS_SCENE_SEULE} calculateMetadata={metaSceneSeule} />
      <Composition id="PlancheCaptureZone" component={SceneCapture} {...format} defaultProps={{ zone: true }} />
    </>
  );
}
