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

  it("vraie bilanSemaine : état en texte, rouge doux, jour manqué replié", () => {
    const html = rendre(bilanSemaine([], cibles, "2026-11-11").lignes);
    expect(html).not.toContain("<table");
    expect(html).toContain("Reel");
    expect(html).toContain("Instagram");
    expect(html).toContain("manque 2");
    expect(html).toContain('data-manque="oui"');
    expect(html).toContain('data-etat="rien"');
    expect(html).toContain("<details");
    expect(html).toContain("lun. 09/11");
  });

  it("vraie bilanSemaine : complet, pas d'orange", () => {
    const entrees = [
      { jour: "2026-11-09", reseau: "instagram", type: "video" as const, ratio: "9:16", dureeSec: 20 },
      { jour: "2026-11-11", reseau: "instagram", type: "video" as const, ratio: "9:16", dureeSec: 20 },
    ];
    const html = rendre(bilanSemaine(entrees, cibles, "2026-11-11").lignes);
    expect(html).toContain('data-manque="non"');
    expect(html).toContain('data-etat="atteint"');
    expect(html).not.toContain("manque ");
    expect(html).not.toContain("<details");
  });

  it("cible 0 : complet", () => {
    const html = rendre(bilanSemaine([], [{ format: "reel", reseau: "instagram", parSemaine: 0 }], "2026-11-11").lignes);
    expect(html).toContain('data-manque="non"');
    expect(html).not.toContain("manque ");
  });

  it("format non permis", () => {
    const html = rendre([ligne({ format: "epingle", reseau: "instagram", cible: 1, manque: 0, autorise: false })]);
    expect(html).toContain("Format non permis sur ce réseau");
    expect(html).toContain('data-manque="non"');
    expect(html).toContain("Sans objet");
    expect(html).not.toContain("complet");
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
    // Instagram : 2 reels sur 5 + 3 carrousels pour 1 visé. Le surplus de carrousels ne comble pas les reels : 3 sur 6, manque 3.
    expect(g[1]).toMatchObject({ cible: 6, programme: 3, manque: 3 });
    expect(g.every((x) => x.lignes.length > 0)).toBe(true);
    expect(regrouperBilan({ lignes: [], inconnus: 0 })).toEqual([]);
  });
  it("pourcentage : 2/5 = 40 %, plafonné à 100 %, sans cible 0", () => {
    expect(pourcentage(2, 5)).toBe(40);
    expect(pourcentage(3, 1)).toBe(100);
    expect(pourcentage(1, 0)).toBe(0);
  });
  it("cartes : une par réseau, résumé global, barres 40 % et 100 %, role progressbar", () => {
    const h = renderToStaticMarkup(<BilanSemaine bilan={bilan} />);
    expect(h).not.toContain("<table");
    expect((h.match(/data-groupe-bilan=/g) ?? []).length).toBe(3);
    expect(h.replace(/<[^>]+>/g, "")).toContain("5 sur 9 visées par format");
    expect(h).toContain("width:40%");
    expect(h).toContain("width:100%");
    expect(h).toContain('role="progressbar"');
    expect(h).toContain('aria-valuenow="2"');
    expect(h).toContain('aria-valuemax="5"');
    expect(h).toContain("manque 3");
    expect(h).toContain("2/5");
    expect(h).toContain("grid-cols-1");
  });
  it("dépassement : barre bornée à 100 % et badge « +2 »", () => {
    const h = renderToStaticMarkup(<BilanSemaine bilan={{ lignes: [ligne({ format: "carrousel", cible: 3, programme: 5, manque: 0 })], inconnus: 0 }} />);
    expect(h).toContain("+2");
    expect(h).toContain("data-depassement");
    expect(h).not.toMatch(/width:(10[1-9]|1[1-9]\d|[2-9]\d\d)%/);
    expect(h).toContain("width:100%");
    expect(h).toContain('aria-valuenow="3"');
    expect(h).toContain('aria-valuemax="3"');
    expect(h).toContain('data-etat="atteint"');
  });
  it("sans dépassement : pas de badge", () => {
    expect(renderToStaticMarkup(<BilanSemaine bilan={{ lignes: [ligne({ cible: 3, programme: 3, manque: 0 })], inconnus: 0 }} />)).not.toContain("data-depassement");
  });
  it("compact : un bloc par réseau, une ligne par format, aria-label clair", () => {
    const h = renderToStaticMarkup(<BilanCompact bilan={bilan} />);
    expect((h.match(/data-groupe-bilan=/g) ?? []).length).toBe(3);
    expect((h.match(/data-ligne-bilan/g) ?? []).length).toBe(4);
    expect(h).toContain('aria-label="Instagram, Carrousel : cible 1, programmé 3, complet"');
    expect(h).toContain("+2");
    expect(h).toContain('aria-label="TikTok, Carrousel : cible 1, programmé 0, manque 1, jours manqués lun. 09/11"');
    expect(h).toContain("width:40%");
    expect(h).toContain("manque 3");
  });
  it("mêmes chiffres dans le compact et dans le tableau", () => {
    const t = renderToStaticMarkup(<BilanSemaine bilan={bilan} />);
    const c = renderToStaticMarkup(<BilanCompact bilan={bilan} />);
    for (const motif of ["manque 3", "manque 1", "lun. 09/11"]) {
      expect(t).toContain(motif);
      expect(c).toContain(motif);
    }
    for (const g of regrouperBilan(bilan)) {
      expect(t).toContain(`${g.programme}<span class="text-base font-bold text-texte-doux"> / ${g.cible}</span>`);
      expect(c).toContain(`${g.programme}<span class="text-base font-bold text-texte-doux"> / ${g.cible}</span>`);
    }
  });
});
