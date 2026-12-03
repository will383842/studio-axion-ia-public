/** Rangée multi-format (Infographies) : quand une animée manque alors que les infographies fixes sont au complet, l'en-tête dit QUEL format manque. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { CIBLES_FORMAT_DEFAUT, type CiblesFormat } from "@/domaine/cadence/cibles-format";
import { rangeesDeCadence } from "@/components/calendrier/rangees-calendrier";
import { GrilleSemaine, texteManqueRangee } from "@/components/calendrier/GrilleSemaine";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const AUJ = "2026-11-11"; // mercredi
const e = (cle: string, jour: string, o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle, jour, reseau: "instagram", type: "infographie", etat: "programme", heure: "09:00", titre: cle, ...o });
const cibles = (o: Partial<CiblesFormat> = {}): CiblesFormat => ({ ...CIBLES_FORMAT_DEFAUT, infographiesInstagram: 2, animeesInstagram: 1, ...o });

describe("texteManqueRangee", () => {
  it("nomme le format, au singulier ou au pluriel, et les deux si besoin", () => {
    expect(texteManqueRangee({ manque: 1, manqueParFormat: { infographie: 0, "infographie-animee": 1 } })).toBe("1 infographie animée");
    expect(texteManqueRangee({ manque: 2, manqueParFormat: { infographie: 2, "infographie-animee": 0 } })).toBe("2 infographies");
    expect(texteManqueRangee({ manque: 3, manqueParFormat: { infographie: 2, "infographie-animee": 1 } })).toBe("2 infographies et 1 infographie animée");
    expect(texteManqueRangee({ manque: 2 })).toBe("2");
  });
});

describe("Rangée Infographies : le format manquant est nommé", () => {
  // 2 infographies fixes (cible 2) : les jours attendus (2 par semaine) sont couverts, l'animée (cible 1) manque.
  const entrees = [e("i1", "2026-11-09"), e("i2", "2026-11-12")];
  const rangees = rangeesDeCadence(cibles(), entrees, ["instagram"]);
  const infos = rangees.find((r) => r.id === "instagram-infographies")!;

  it("le manque par format est calculé", () => {
    expect(infos.manque).toBe(1);
    expect(infos.manqueParFormat).toMatchObject({ infographie: 0, "infographie-animee": 1 });
  });
  it("l'en-tête et l'aria-label disent « manque 1 infographie animée »", () => {
    const h = renderToStaticMarkup(<GrilleSemaine semaineDu={AUJ} aujourdhui={AUJ} entrees={entrees} reseaux={["instagram"]} rangees={rangees} />);
    const m = /data-rangee="instagram-infographies"[^>]*>\s*<div role="rowheader" aria-label="([^"]*)"/.exec(h);
    expect(m, "en-tête de la rangée Infographies").not.toBeNull();
    expect(m![1]).toContain("manque 1 infographie animée");
    expect(h).toContain("· manque 1 infographie animée");
  });
  it("aucune case orange arbitraire : pas de « Manque » sur un jour couvert", () => {
    const h = renderToStaticMarkup(<GrilleSemaine semaineDu={AUJ} aujourdhui={AUJ} entrees={entrees} reseaux={["instagram"]} rangees={rangees} />);
    for (const jour of ["2026-11-09", "2026-11-12"]) expect(h).not.toContain(`data-manque="instagram-infographies|${jour}"`);
  });
});
