import React from "react";
/**
 * D-09 · PLANCHE DU LOT 7 (validation seulement, non inscrite) : trois images par modèle, en 9:16. Textes inventés.
 * `PlancheTitreFixe` et `PlancheBarreRecherche` : images 3 (entrée), 60 (posé), 88 (sortie).
 */
import { AbsoluteFill, Composition } from "remotion";
import { COULEURS, Polices } from "../lot1/commun-lot1";
import { TitreFixe } from "./TitreFixe";
import { BarreRecherche } from "./BarreRecherche";

export const DUREE_PLANCHE_LOT7 = 90;
export const IMAGES_PLANCHE_LOT7 = { debut: 3, milieu: 60, fin: 88 } as const;
type Props = { texte: string };

const fond = (enfant: React.ReactNode) => <AbsoluteFill style={{ background: COULEURS.GRIS }}><Polices>{enfant}</Polices></AbsoluteFill>;
const SceneTitre = ({ texte }: Props) => fond(<TitreFixe texte={texte} duree={DUREE_PLANCHE_LOT7} />);
const SceneBarre = ({ texte }: Props) => fond(<BarreRecherche question={texte} instants={[]} duree={DUREE_PLANCHE_LOT7} />);

export function RacineLot7() {
  const format = { durationInFrames: DUREE_PLANCHE_LOT7, fps: 30, width: 1080, height: 1920 };
  return (
    <>
      <Composition id="PlancheTitreFixe" component={SceneTitre} {...format} defaultProps={{ texte: "Axion-IA.com répond à vos clients la nuit" }} />
      <Composition id="PlancheBarreRecherche" component={SceneBarre} {...format} defaultProps={{ texte: "comment répondre à un client ?" }} />
    </>
  );
}
