/** RELECTURE-93 : le master d'un aperçu (sans mention) n'est jamais déposé sur le stockage. */
import { describe, expect, it } from "vitest";
import { deposerComposition } from "../../studio-rendu/src/operations/composition";

const depots = { master: { urlDepot: "u-master" }, vignette: { urlDepot: "u-vignette" } };
const deposes = async (exportP: { apercu?: unknown }) => {
  const recus: string[] = [];
  await deposerComposition({ sortie: "u-video", ...depots, apercu: !!exportP.apercu }, { video: "v", master: "m", vignette: "g" }, async (url) => void recus.push(url));
  return recus;
};

describe("le dépôt d'une composition complète", () => {
  it("aperçu : la vidéo et la vignette seulement", async () => {
    expect(await deposes({ apercu: { largeur: 540, hauteur: 960 } })).toEqual(["u-video", "u-vignette"]);
  });
  it("vraie vidéo : les trois, comme avant", async () => {
    expect(await deposes({})).toEqual(["u-video", "u-master", "u-vignette"]);
  });
});
