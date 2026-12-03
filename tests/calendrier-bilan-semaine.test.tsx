import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BilanCompact } from "@/components/calendrier/BilanCompact";
import { BilanSemaine } from "@/components/calendrier/BilanSemaine";
import { pourcentage, regrouperBilan } from "@/components/calendrier/bilan-par-reseau";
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
    const td = html.match(/<td\b[^>]*data-manque="oui"[^>]*>/)?.[0] ?? "";
    expect(td).toMatch(/class="[^"]*\bbg-orange-doux\b/);
    expect(td).toMatch(/class="[^"]*\btext-orange-vif\b/);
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
    const td = html.match(/<td\b[^>]*data-manque="non"[^>]*>/)?.[0] ?? "";
    expect(td).not.toBe("");
    expect(td).not.toMatch(/orange/);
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
    const td = html.match(/<td\b[^>]*data-manque="non"[^>]*>/)?.[0] ?? "";
    expect(td).not.toBe("");
    expect(td).not.toMatch(/orange/);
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
    expect(rendre([], 1)).toContain("1 publication de format non reconnu n&#x27;est pas comptée");
    expect(rendre([], 2)).toContain("2 publications de format non reconnu ne sont pas comptées");
  });
});

describe("T15 · bilan par réseau puis par format", () => {
  const lignes = [
    ligne({ format: "carrousel", reseau: "tiktok", cible: 1, programme: 0, manque: 1, joursManques: ["2026-11-09"] }),
    ligne({ format: "reel", reseau: "instagram", cible: 5, programme: 2, manque: 3 }),
    ligne({ format: "carrousel", reseau: "instagram", cible: 1, programme: 3, manque: 0 }),
    ligne({ format: "video-longue", reseau: "linkedin", cible: 2, programme: 2, manque: 0 }),
  ];
  const bilan = { lignes, inconnus: 0 };

  it("regrouper : ordre du calendrier, totaux, aucun groupe vide", () => {
    const g = regrouperBilan(bilan);
    expect(g.map((x) => x.reseau)).toEqual(["linkedin", "instagram", "tiktok"]);
    expect(g[1]).toMatchObject({ cible: 6, programme: 5, manque: 3 });
    expect(g.every((x) => x.lignes.length > 0)).toBe(true);
    expect(regrouperBilan({ lignes: [], inconnus: 0 })).toEqual([]);
  });
  it("pourcentage : 2/5 = 40 %, plafonné à 100 %, sans cible 0", () => {
    expect(pourcentage(2, 5)).toBe(40);
    expect(pourcentage(3, 1)).toBe(100);
    expect(pourcentage(1, 0)).toBe(0);
  });
  it("tableau : un tbody par réseau, ligne de groupe, plus de colonne Réseau, barres 40 % et 100 %", () => {
    const h = renderToStaticMarkup(<BilanSemaine bilan={bilan} />);
    expect((h.match(/<tbody/g) ?? []).length).toBe(3);
    expect(h).toContain('scope="rowgroup"');
    expect(h).toContain('colSpan="5"');
    expect(h).not.toContain(">Réseau<");
    expect(h).toContain("Progression");
    expect(h).toContain("width:40%");
    expect(h).toContain("width:100%");
    expect(h).toContain("Complet");
    expect(h).toContain("Manque 3");
    expect(h.match(/<td\b[^>]*data-manque="oui"[^>]*>/)?.[0] ?? "").toMatch(/class="[^"]*\bbg-orange-doux text-orange-vif\b/);
    expect(h).not.toContain("background-color");
  });
  it("compact : un bloc par réseau, une ligne par format, aria-label clair", () => {
    const h = renderToStaticMarkup(<BilanCompact bilan={bilan} />);
    expect((h.match(/data-groupe-bilan=/g) ?? []).length).toBe(3);
    expect((h.match(/data-ligne-bilan/g) ?? []).length).toBe(4);
    expect(h).toContain('aria-label="Instagram, Carrousel : cible 1, programmé 3, complet"');
    expect(h).toContain('aria-label="TikTok, Carrousel : cible 1, programmé 0, manque 1, jours manqués lun. 09/11"');
    expect(h).toContain("width:40%");
    expect(h).toContain("Complet");
    expect(h).toContain("Manque 3");
  });
  it("mêmes chiffres dans le compact et dans le tableau", () => {
    const t = renderToStaticMarkup(<BilanSemaine bilan={bilan} />);
    const c = renderToStaticMarkup(<BilanCompact bilan={bilan} />);
    for (const motif of ["Manque 3", "Manque 1", "Complet", "lun. 09/11"]) {
      expect(t).toContain(motif);
      expect(c).toContain(motif);
    }
    for (const g of regrouperBilan(bilan)) {
      expect(t).toContain(`${g.programme} / ${g.cible}`);
      expect(c).toContain(`${g.programme} / ${g.cible}`);
    }
  });
});
