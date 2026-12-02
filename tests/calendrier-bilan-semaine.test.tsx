import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BilanSemaine } from "@/components/calendrier/BilanSemaine";
import { bilanSemaine } from "@/domaine/calendrier/format-editorial";

describe("BilanSemaine", () => {
  const cibles = [{ format: "reel" as const, reseau: "instagram", parSemaine: 2 }];

  it("affiche une ligne en orange quand il manque des publications", () => {
    const html = renderToStaticMarkup(<BilanSemaine bilan={bilanSemaine([], cibles, "2026-11-11")} />);
    expect(html).toContain('role="table"');
    expect(html).toContain('scope="col"');
    expect(html).toContain("Reel");
    expect(html).toContain("Instagram");
    expect(html).toContain("#c2410c");
    expect(html).toContain("#fff1e6");
    expect(html).toContain("lun. 09/11");
  });

  it("pas d'orange quand la cible est atteinte", () => {
    const entrees = [
      { jour: "2026-11-09", reseau: "instagram", type: "video" as const, ratio: "9:16", dureeSec: 20 },
      { jour: "2026-11-11", reseau: "instagram", type: "video" as const, ratio: "9:16", dureeSec: 20 },
    ];
    const html = renderToStaticMarkup(<BilanSemaine bilan={bilanSemaine(entrees, cibles, "2026-11-11")} />);
    expect(html).not.toContain("#c2410c");
    expect(html).toContain("Aucun");
  });

  it("signale les formats inconnus et l'absence de cible", () => {
    const html = renderToStaticMarkup(<BilanSemaine bilan={{ lignes: [], inconnus: 2 }} />);
    expect(html).toContain("Aucune cible");
    expect(html).toContain("2 publications");
  });
});
