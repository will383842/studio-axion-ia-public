import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BilanSemaine } from "@/components/calendrier/BilanSemaine";
import { bilanSemaine, type LigneBilanFormat } from "@/domaine/calendrier/format-editorial";

const rendre = (lignes: LigneBilanFormat[], inconnus = 0) => renderToStaticMarkup(<BilanSemaine bilan={{ lignes, inconnus }} />);
const ligne = (o: Partial<LigneBilanFormat> = {}): LigneBilanFormat => ({ format: "reel", reseau: "instagram", cible: 2, programme: 0, manque: 2, autorise: true, joursManques: [], ...o });

describe("BilanSemaine", () => {
  const cibles = [{ format: "reel" as const, reseau: "instagram", parSemaine: 2 }];

  it("vraie bilanSemaine : ligne orange avec état en texte et jour manqué", () => {
    const html = rendre(bilanSemaine([], cibles, "2026-11-11").lignes);
    expect(html).not.toContain('role="table"');
    expect(html).toContain('scope="col"');
    expect(html).toContain("Reel");
    expect(html).toContain("Instagram");
    expect(html).toContain("Manque 2");
    expect(html).toContain('data-manque="oui"');
    expect(html).toContain("#c2410c");
    expect(html).toContain("#fff1e6");
    expect(html).toContain("lun. 09/11");
  });

  it("vraie bilanSemaine : complet, pas d'orange", () => {
    const entrees = [
      { jour: "2026-11-09", reseau: "instagram", type: "video" as const, ratio: "9:16", dureeSec: 20 },
      { jour: "2026-11-11", reseau: "instagram", type: "video" as const, ratio: "9:16", dureeSec: 20 },
    ];
    const html = rendre(bilanSemaine(entrees, cibles, "2026-11-11").lignes);
    expect(html).toContain('data-manque="non"');
    expect(html).toContain("Complet");
    expect(html).not.toContain("#c2410c");
    expect(html).toContain("Aucun");
  });

  it("cible 0 : complet", () => {
    const html = rendre(bilanSemaine([], [{ format: "reel", reseau: "instagram", parSemaine: 0 }], "2026-11-11").lignes);
    expect(html).toContain("Complet");
    expect(html).toContain('data-manque="non"');
  });

  it("format non permis", () => {
    const html = rendre([ligne({ format: "epingle", reseau: "instagram", cible: 1, manque: 0, autorise: false })]);
    expect(html).toContain("Format non permis sur ce réseau");
    expect(html).not.toContain("#c2410c");
    expect(html).toContain("Sans objet");
    expect(html).not.toContain("Complet");
  });

  it("réseau inconnu : nom brut", () => {
    expect(rendre([ligne({ reseau: "mastodon" })])).toContain("mastodon");
  });

  it("date malformée : texte brut, pas d'exception", () => {
    expect(rendre([ligne({ joursManques: ["demain"] })])).toContain("demain");
  });

  it("aucune cible ; inconnus au singulier et au pluriel", () => {
    expect(rendre([])).toContain("Aucune cible");
    expect(rendre([], 1)).toContain("1 publication dont le format est inconnu n&#x27;est pas comptée");
    expect(rendre([], 2)).toContain("2 publications dont le format est inconnu ne sont pas comptées");
  });
});
