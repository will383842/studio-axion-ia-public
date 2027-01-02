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
import { EtapesCochees } from "./EtapesCochees";
import { CarteChecklist } from "../lot2/CarteChecklist";
import { PALETTE_V4 } from "../registre-v4";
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

/** D-10b : les mêmes textes inventés dans les deux dessins, côte à côte. Images : aucune cochée, une, toutes. */
const ETAPES = ["Vous notez la demande", "Le devis part seul", "La relance suit"];
export const IMAGES_ETAPES = [20, 45, 130] as const;
const DECL_ETAPES = [40, 70, 100];
const SceneEtapes = () => fond(<EtapesCochees titre="La méthode" lignes={ETAPES.map((texte, k) => ({ texte, a: DECL_ETAPES[k] }))} duree={150} />);
const SceneChecklist = () => fond(<CarteChecklist palette={PALETTE_V4} duree={150} decl={DECL_ETAPES} titre="La méthode" lignes={ETAPES} pastilles="picto" avecSons={false} />);
const FORMATS_PLANCHE = [["9x16", 1080, 1920], ["4x5", 1080, 1350], ["1x1", 1080, 1080], ["16x9", 1920, 1080]] as const;
/** La scène 9:16 réduite pour tenir dans un autre format (la carte n'existe qu'en 9:16 dans ce générateur). */
const cadrer = (Scene: () => React.ReactElement, largeur: number, hauteur: number) => function Cadree() {
  const e = Math.min(largeur / 1080, hauteur / 1920);
  return (
    <AbsoluteFill style={{ background: COULEURS.GRIS }}>
      <div style={{ position: "absolute", width: 1080, height: 1920, left: (largeur - 1080) / 2, top: 0, transform: `scale(${e})`, transformOrigin: "50% 0" }}>
        <Scene />
      </div>
    </AbsoluteFill>
  );
};

export function RacineLot7() {
  const format = { durationInFrames: DUREE_PLANCHE_LOT7, fps: 30, width: 1080, height: 1920 };
  return (
    <>
      <Composition id="PlancheTitreFixe" component={SceneTitre} {...format} defaultProps={{ texte: "Axion-IA.com répond à vos clients la nuit" }} />
      <Composition id="PlancheBarreRecherche" component={SceneBarre} {...format} defaultProps={{ texte: "comment répondre à un client ?" }} />
      <Composition id="PlancheCaptureInclinee" component={SceneCapture} {...format} defaultProps={{ zone: false }} />
      <Composition id="PlancheScene" component={SceneSeule} {...FORMAT_SCENE_SEULE} defaultProps={DEFAUTS_SCENE_SEULE} calculateMetadata={metaSceneSeule} />
      <Composition id="PlancheCaptureZone" component={SceneCapture} {...format} defaultProps={{ zone: true }} />
      {FORMATS_PLANCHE.flatMap(([nom, width, height]) =>
        ([["PlancheEtapes", SceneEtapes], ["PlancheChecklist", SceneChecklist]] as const).map(([id, Scene]) => (
          <Composition key={`${id}-${nom}`} id={`${id}-${nom}`} component={cadrer(Scene, width, height)} durationInFrames={150} fps={30} width={width} height={height} />
        )),
      )}
    </>
  );
}
