/** D-12 : quand un logo se montre. Logo d'essai inventé. */
import { describe, expect, it } from "vitest";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";
import { LOGO_DISCRET, poserLogos } from "@/briques/sous-titres/logos-discrets";
import type { SegmentRendu } from "@/briques/sous-titres/types-rendu";

const DESSIN: DessinLogo = { vue: [0, 0, 24, 24], noeuds: [["path", { d: "M2 2L22 12L2 22Z", fill: "#1B5E9E" }]] };
const table = Object.fromEntries(["notion", "gmail", "zapier", "hubspot", "make", "claude"].map((id) => [id, DESSIN]));
/** Un groupe par entrée : [début, texte]. */
const segments = (...g: [number, string][]) =>
  g.map(([debut, texte], i) => {
    const mots = texte.split(" ").map((mot, k) => ({ mot, debutSec: +(debut + k * 0.3).toFixed(3), finSec: +(debut + k * 0.3 + 0.25).toFixed(3) }));
    return { id: `s${i}`, debutSec: debut, finSec: mots.at(-1)!.finSec, mots } as unknown as SegmentRendu;
  });
const poser = (s: SegmentRendu[], occupes: { debutSec: number; finSec: number }[] = [], dureeSec = 60) => poserLogos({ segments: s, table, dureeSec, occupes });

describe("D-12 · instants", () => {
  it("outil cité trois fois : un seul logo, deux secondes", () => {
    expect(LOGO_DISCRET).toEqual({ dureeSec: 2, debutMinSec: 0.8, maxParVideo: 3, ecartSec: 1 });
    expect(poser(segments([5, "avec Notion"], [20, "dans Notion"], [40, "toujours Notion"]))).toEqual([{ outil: "notion", debutSec: 5.3, finSec: 7.3 }]);
  });

  it("cinq outils : trois, jamais deux ensemble, une seconde d'écart", () => {
    const r = poser(segments([2, "Notion"], [3, "Gmail"], [6, "Zapier"], [12, "HubSpot"], [18, "Gmail"]));
    expect(r.map((p) => p.outil)).toEqual(["notion", "zapier", "hubspot"]);
    for (let i = 1; i < r.length; i++) expect(r[i]!.debutSec - r[i - 1]!.finSec).toBeGreaterThanOrEqual(1);
  });

  it("une mention écartée laisse sa chance à la suivante : trop tôt, occupée", () => {
    expect(poser(segments([0.2, "Notion"], [10, "Notion"])).map((p) => p.debutSec)).toEqual([10]);
    expect(poser(segments([5, "Notion"], [10, "Notion"]), [{ debutSec: 6, finSec: 8 }]).map((p) => p.debutSec)).toEqual([10]);
  });

  it("un nom commun ne devient pas un logo", () => {
    expect(poser(segments([5, "on make ça."], [10, "Claude, bonjour."], [15, "Claude arrive"]))).toEqual([]);
    expect(poser(segments([5, "avec Make"])).map((p) => p.outil)).toEqual(["make"]);
  });

  it("outil sans logo dans la table : rien ; les instants ne dépendent pas du découpage", () => {
    expect(poser(segments([5, "avec Slack"]))).toEqual([]);
    const un = poser(segments([5, "je range tout dans Google Sheets"]));
    expect(un).toEqual(poser(segments([5, "je range tout"], [5.9, "dans Google"], [6.5, "Sheets"])));
  });

  it("au bord de la fin : pas de logo d'un éclair", () => {
    expect(poser(segments([9.5, "Notion"]), [], 10)).toEqual([]);
    expect(poser(segments([8, "Notion"]), [], 9.5)).toEqual([{ outil: "notion", debutSec: 8, finSec: 9.5 }]);
  });
});
