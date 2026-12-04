/** Défauts d'affichage : libellés de rangée jamais coupés en plein mot ; en-tête de réseau qui nomme le format manquant. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { GrilleSemaine, texteManqueReseau, type RangeeGrille } from "@/components/calendrier/GrilleSemaine";

const AUJ = "2026-11-11";
const rangee = (id: string, o: Partial<RangeeGrille> = {}): RangeeGrille =>
  ({ id, reseau: "pinterest", libelle: "Infographies animées", accepte: () => true, cible: 2, programme: 2, manque: 0, ...o }) as RangeeGrille;
const rendre = (rangees: RangeeGrille[]) => renderToStaticMarkup(<GrilleSemaine semaineDu={AUJ} aujourdhui={AUJ} entrees={[]} reseaux={["pinterest"]} rangees={rangees} />);

describe("libellés de rangée", () => {
  it("aucune coupure en plein mot : classes anti-coupure présentes, break-all absent", () => {
    const h = rendre([rangee("p1", { libelle: "Publications" }), rangee("p2")]);
    const m = /<span aria-hidden="true" class="([^"]*)">\s*Infographies animées/.exec(h);
    expect(m, "libellé de rangée").not.toBeNull();
    expect(m![1]).toContain("break-normal");
    expect(m![1]).toContain("hyphens-none");
    expect(m![1]).not.toMatch(/break-all|break-words/);
    expect(h).not.toContain("break-all");
  });
  it("la colonne des libellés est bornée (132 à 176 px)", () => {
    expect(rendre([rangee("p1")])).toContain("grid-cols-[minmax(132px,176px)_");
  });
});

describe("en-tête de réseau : formats manquants nommés", () => {
  it("un format manquant", () => {
    const h = rendre([rangee("p1", { programme: 31, cible: 29, manque: 1, manqueParFormat: { infographie: 0, "infographie-animee": 1 } })]);
    expect(h).toContain("manque 1 infographie animée");
    expect(h).toContain("; manque 1 infographie animée");
    // Jamais d'agrégat « 31 sur 29 » : une puce par rangée.
    expect(h).not.toContain("31 sur 29 programmées");
  });
  it("deux formats manquants", () => {
    const h = rendre([rangee("p1", { manque: 3, manqueParFormat: { infographie: 2, "infographie-animee": 1 } })]);
    expect(h).toContain("manque 2 infographies et 1 infographie animée");
  });
  it("rien ne manque : pas de « manque » dans l'en-tête de réseau", () => {
    const h = rendre([rangee("p1", { manque: 0, manqueParFormat: { infographie: 0, "infographie-animee": 0 } })]);
    expect(/data-groupe-reseau[^]*?<\/div><\/div>/.exec(h)![0]).not.toContain("manque");
  });
  it("le marqueur de case attendue ne porte aucun texte visible", () => {
    const h = rendre([rangee("p1", { programme: 0, cible: 5, manque: 5, joursAttendus: [1, 2, 3, 4, 5] })]);
    expect(h).toMatch(/data-manque="p1\|2026-11-09"[^>]*aria-label="Publication attendue, manquée"[^>]*><span aria-hidden="true" class="[^"]*"><\/span><\/span>/);
  });
  it("texteManqueReseau additionne les rangées", () => {
    expect(texteManqueReseau([{ manque: 1, manqueParFormat: { infographie: 1 } }, { manque: 1, manqueParFormat: { infographie: 1 } }])).toBe("2 infographies");
    expect(texteManqueReseau([{ manque: 2 }])).toBe("2 publications");
  });
});
