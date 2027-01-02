/** X-34 : « À retenir pour la suite ? ». Aucune action : l'écran qui la pose décide. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteRegles, type ProprietesCarteRegles } from "@/components/facecam/parcours/CarteRegles";

const regle = { id: "habitude:x", sorte: "habitude" as const, texte: "texte plus grand", phrase: "« texte plus grand » — demandé sur 2 de vos 3 dernières vidéos.", vues: 2 };
const rien = () => {};
const rendre = (plus: Partial<ProprietesCarteRegles> = {}) => renderToStaticMarkup(<CarteRegles proposees={[regle]} onRepondre={rien} onReessayer={rien} {...plus} />);

describe("X-34 · la carte", () => {
  it("rien à proposer : pas de carte", () => {
    expect(rendre({ proposees: [] })).toBe("");
  });
  it("une ligne par règle, avec Oui et Non en toutes lettres", () => {
    const html = rendre();
    for (const t of ["À retenir pour la suite ?", regle.phrase, "Oui, retenir", "Non, ne plus proposer"]) expect(html).toContain(t);
  });
  it("après un Oui, et en cas d'erreur", () => {
    expect(rendre({ proposees: [], retenu: true })).toContain("Retenu pour vos prochaines vidéos. Cette vidéo ne change pas.");
    const html = rendre({ erreur: "Ces règles ont changé, rechargez." });
    expect(html).toContain("Ces règles ont changé, rechargez.");
    expect(html).toContain("Réessayer");
  });
});
