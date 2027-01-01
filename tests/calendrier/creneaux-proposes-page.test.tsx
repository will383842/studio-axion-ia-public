/**
 * Un créneau « propose » (« Garder en proposé ») se voit dans la Semaine, le Mois et le Jour, en pointillé, sans jamais compter
 * comme une publication. Dépôts en mémoire, aucun appel réel, données fictives.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30000 });
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/calendrier", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
vi.mock("@/services/publications", () => ({ listerCalendrier: async () => [], listerAProgrammer: async () => [] }));
import { reinitialiserDepots } from "@/donnees/memoire";
import type { CreneauPlan } from "@/services/plan-editorial";

let d: ReturnType<typeof reinitialiserDepots>;
const creneau = (o: Partial<CreneauPlan> & { id: string; typeContenu?: string }): CreneauPlan =>
  ({ jourVise: "2026-12-05", heuresParReseau: { linkedin: "2026-12-05T08:00:00.000Z" }, compteCible: "compte-fictif-1", videoId: "v1", statut: "propose", decalages: 0, ...o }) as CreneauPlan;
const ajouter = (o: Parameters<typeof creneau>[0]) => d.creneauxEditoriaux.enregistrer(creneau(o) as never);

async function rendre(params: Record<string, string>) {
  vi.resetModules();
  vi.useFakeTimers({ now: new Date("2026-12-04T10:00:00Z"), toFake: ["Date"] });
  const { default: Page } = await import("../../src/app/(studio)/calendrier/page");
  return renderToStaticMarkup(await Page({ searchParams: Promise.resolve(params) }));
}
const carte = (h: string) => h.match(/<[a-z]+ [^>]*data-carte="propose:[^"]*"[^>]*>/g) ?? [];

beforeEach(async () => {
  d = reinitialiserDepots();
  await ajouter({ id: "c1", typeContenu: "infographie" });
});

describe("créneau proposé : visible dans les trois vues", () => {
  it("Semaine : une carte en pointillé, réseau LinkedIn, le samedi 5, lien vers le Plan du jour", async () => {
    const h = await rendre({ vue: "semaine" });
    const cartes = carte(h);
    expect(cartes.length).toBeGreaterThanOrEqual(1);
    expect(cartes[0]).toContain('data-etat="idee"');
    expect(cartes[0]).toContain('data-reseau="linkedin"');
    expect(cartes[0]).toContain("vue=jour&amp;date=2026-12-05");
    expect(cartes[0]).toContain("#plan-du-jour");
    // Dans la grille (la dernière carte de la page ; l’agenda du téléphone vient avant), la case est celle de LinkedIn, le 5.
    const avant = h.slice(0, h.lastIndexOf('data-carte="propose:c1:linkedin"'));
    expect(avant.slice(avant.lastIndexOf('data-case="')).startsWith('data-case="linkedin|2026-12-05"')).toBe(true);
  });
  it("Semaine : ne compte pas comme publication", async () => {
    const h = await rendre({ vue: "semaine" });
    expect(h).toContain("0 publication cette semaine");
  });
  it("Mois : une puce en pointillé dans le jour 5, vers le Plan du jour, sans compter", async () => {
    const h = await rendre({ vue: "mois", date: "2026-12" });
    const jour5 = h.slice(h.indexOf('data-jour="2026-12-05"'), h.indexOf('data-jour="2026-12-06"'));
    expect(jour5).toContain('data-proposee="propose:c1:linkedin"');
    expect(jour5).toContain("#plan-du-jour");
    expect(h).toContain("0 publication");
    expect(h).not.toContain("1 publication");
  });
  it("Jour : la carte est dans la grille et le Plan du jour est là", async () => {
    const h = await rendre({ vue: "jour", date: "2026-12-05" });
    expect(carte(h)).toHaveLength(1);
    expect(h).toContain('id="plan-du-jour"');
    expect(h).toContain("Plan du jour");
  });
  it("jamais prise pour une publication : ni glissable, ni ouvrable en aperçu", async () => {
    const h = await rendre({ vue: "jour", date: "2026-12-05" });
    expect(h).not.toContain('data-glissable="propose:');
    expect(h).toContain('data-fixe="propose:c1:linkedin"');
    const s = await rendre({ vue: "semaine" });
    expect(s).not.toContain('data-glissable="propose:');
  });
});

describe("créneau proposé : filtres", () => {
  it("réseau éteint : absent partout", async () => {
    for (const vue of ["semaine", "mois", "jour"]) {
      const h = await rendre({ vue, date: "2026-12-05", reseaux: "tiktok" });
      expect(h).not.toContain("propose:c1");
    }
  });
  it("type : « infographie » le garde, « video » l'écarte", async () => {
    expect(await rendre({ vue: "semaine", types: "infographie" })).toContain("propose:c1:linkedin");
    expect(await rendre({ vue: "semaine", types: "video" })).not.toContain("propose:c1");
    expect(await rendre({ vue: "mois", date: "2026-12", types: "video" })).not.toContain("propose:c1");
  });
  it("mot : cherché dans le titre", async () => {
    expect(await rendre({ vue: "semaine", q: "publication linkedin" })).toContain("propose:c1:linkedin");
    expect(await rendre({ vue: "semaine", q: "zzzz" })).not.toContain("propose:c1");
    expect(await rendre({ vue: "jour", date: "2026-12-05", q: "zzzz" })).not.toContain('data-carte="propose:');
  });
  it("un créneau d'un autre statut n'est pas une proposition", async () => {
    d = reinitialiserDepots();
    await ajouter({ id: "c2", statut: "a_valider" });
    expect(await rendre({ vue: "semaine" })).not.toContain("propose:c2");
  });
});
