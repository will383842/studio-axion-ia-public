/**
 * V1-K (plan ST-0) : la page /usine montre la porte, l'autonomie et les 20 dernières commandes de l'Usine.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ active: false, creneaux: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({})) }));
vi.mock("@/services/usine-porte", () => ({ usineActive: () => etat.active }));
vi.mock("@/services/autonomie-usine", () => ({ vueAutonomieUsine: vi.fn(async () => ({ actif: false, plafondCents: 0, utiliseCents: 0, pourcentage: 0, mois: "2026-12" })) }));
vi.mock("@/services/_commun", () => ({ depots: () => ({ creneauxEditoriaux: { lister: async () => etat.creneaux } }) }));
vi.mock("@/components/reglages/AutonomieUsine", () => ({ AutonomieUsine: () => <div data-test="autonomie" /> }));

import PageUsine from "@/app/(studio)/usine/page";
import ChargementUsine from "@/app/(studio)/usine/loading";

const creneau = (i: number, id = `usine:${i}`) => ({
  id,
  jourVise: `2026-12-${String(i + 1).padStart(2, "0")}`,
  heuresParReseau: { linkedin: `2026-12-${String(i + 1).padStart(2, "0")}T09:00:00Z` },
  compteCible: "compte-studio",
  videoId: "v1",
  statut: "propose",
  decalages: 0,
});

async function rendre() {
  return renderToStaticMarkup(await PageUsine());
}

describe("page /usine", () => {
  beforeEach(() => {
    etat.active = false;
    etat.creneaux = [];
    vi.unstubAllEnvs();
  });

  it("porte éteinte : « Usine éteinte », pas de bouton", async () => {
    vi.stubEnv("USINE_URL", "https://usine.exemple.test");
    const html = await rendre();
    expect(html).toContain("Usine éteinte");
    expect(html).not.toContain("Ouvrir l&#x27;Usine");
    expect(html).not.toContain("Ouvrir l'Usine");
  });

  it("porte allumée et adresse en https : bouton qui s'ouvre à part", async () => {
    etat.active = true;
    vi.stubEnv("USINE_URL", "https://usine.exemple.test");
    const html = await rendre();
    expect(html).toMatch(/Ouvrir l(&#x27;|')Usine/);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('href="https://usine.exemple.test"');
  });

  it("adresse qui ne commence pas par https : pas de bouton", async () => {
    etat.active = true;
    vi.stubEnv("USINE_URL", "http://usine.exemple.test");
    expect(await rendre()).not.toMatch(/Ouvrir l(&#x27;|')Usine/);
  });

  it("la carte d'autonomie est montrée", async () => {
    expect(await rendre()).toContain('data-test="autonomie"');
  });

  it("seulement les créneaux « usine: », 20 au plus, du plus récent au plus ancien", async () => {
    etat.creneaux = [...Array.from({ length: 25 }, (_, i) => creneau(i)), creneau(26, "manuel-1")];
    const html = await rendre();
    const dates = [...html.matchAll(/data-commande="([^"]+)"/g)].map((m) => m[1]!);
    expect(dates).toHaveLength(20);
    expect(dates[0]).toBe("usine:24");
    expect(dates[19]).toBe("usine:5");
    expect(html).not.toContain("manuel-1");
    expect(html).toContain("/calendrier?vue=jour&amp;date=2026-12-25&amp;ouvrir=usine%3A24");
  });

  it("aucune commande : phrase simple", async () => {
    expect(await rendre()).toContain("Aucune commande reçue pour le moment");
  });

  it("l'écran de chargement dit ce qu'il fait", () => {
    expect(renderToStaticMarkup(<ChargementUsine />)).toContain("Chargement");
  });
});
