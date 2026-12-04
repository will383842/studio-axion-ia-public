/** CAL-09 · Semaine « Par réseau » : couloirs, densités Compact/Visuel retenues, « + N autres » qui montre toute la case. Aucun appel réel. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrilleSemaine, DENSITES_SEMAINE } from "@/components/calendrier/GrilleSemaine";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const AUJ = "2026-11-11"; // mercredi
const carte = (i: number, o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle: `p${i}|linkedin`, jour: AUJ, reseau: "linkedin", type: "video", etat: "brouillon", heure: `${String(8 + i).padStart(2, "0")}:00`, titre: `Titre ${i}`, ...o });
const cinq = [0, 1, 2, 3, 4].map((i) => carte(i));
const rendre = (p: Partial<Parameters<typeof GrilleSemaine>[0]> = {}) => renderToStaticMarkup(<GrilleSemaine semaineDu={AUJ} aujourdhui={AUJ} entrees={cinq} {...p} />);
const nbCartes = (html: string) => (html.match(/data-carte="/g) ?? []).length;
const nbMontrees = (html: string) => nbCartes(html.replace(/<details[\s\S]*?<\/details>/g, ""));

describe("CAL-09 · couloirs", () => {
  it("une ligne par réseau et une colonne par jour", () => {
    const html = rendre({ reseaux: ["linkedin", "tiktok"] });
    expect((html.match(/data-couloir="/g) ?? []).length).toBe(2);
    expect((html.match(/data-entete-jour="/g) ?? []).length).toBe(7);
    expect((html.match(/data-case="/g) ?? []).length).toBe(14);
  });
});

describe("CAL-09 · densités", () => {
  it("Compact montre plus de cartes que Visuel, sans titre ; Visuel montre le titre", () => {
    expect(DENSITES_SEMAINE.compact.max).toBeGreaterThan(DENSITES_SEMAINE.visuel.max);
    const c = rendre({ densite: "compact" });
    const v = rendre({ densite: "visuel" });
    expect(nbMontrees(c)).toBe(DENSITES_SEMAINE.compact.max);
    expect(nbMontrees(v)).toBe(DENSITES_SEMAINE.visuel.max);
    expect(c).not.toContain("Titre 0");
    expect(v).toContain("Titre 0");
  });
  it("au-delà de la place, la case dit « + N autres » avec le bon compte", () => {
    const html = rendre({ densite: "visuel" });
    expect(html).toContain(`+ ${5 - DENSITES_SEMAINE.visuel.max} autres`);
  });
  it("sans « + N autres » nécessaire, rien n'est affiché", () => {
    expect(rendre({ densite: "compact", entrees: cinq.slice(0, 2) })).not.toContain("autre");
  });
  it("un clic sur « + N autres » montre toutes les publications de la case (elles restent dans la page, repliées)", () => {
    const html = rendre({ densite: "visuel" });
    expect(html).toMatch(/<details[^>]*data-plus="linkedin\|2026-11-11"/);
    expect(nbCartes(html)).toBe(5);
  });
  it("un lien ou un geste fourni garde la main sur « + N autres »", () => {
    const html = rendre({ densite: "visuel", lienPlus: (r, j) => `/jour/${j}?r=${r}` });
    expect(html).toContain('href="/jour/2026-11-11?r=linkedin"');
    expect(html).not.toContain("<details");
    expect(nbCartes(html)).toBe(DENSITES_SEMAINE.visuel.max);
  });
  it("maxParCase explicite l'emporte sur la densité", () => {
    expect(nbCartes(rendre({ densite: "compact", maxParCase: 1, onVoirPlus: () => {} }))).toBe(1);
  });
});
