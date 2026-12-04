/** CAL-CIBLES : les cibles par format se règlent dans Réglages › Cadence (même donnée que le bilan) ; le calendrier renvoie vers Cadence. */
import { readFileSync } from "node:fs";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const stockage = new Map<string, unknown>();
const ecrireParametre = vi.fn(async (cle: string, valeur: unknown) => void stockage.set(cle, valeur));
vi.mock("server-only", () => ({}));
vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({})) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/services/_commun", async (o) => ({
  ...(await o<typeof import("@/services/_commun")>()),
  ecrireParametre: (c: string, v: unknown) => ecrireParametre(c, v),
  journaliser: vi.fn(async () => undefined),
  lireParametre: vi.fn(async (c: string, d: unknown) => (stockage.has(c) ? stockage.get(c) : d)),
}));

const { default: PageCadence } = await import("@/app/(studio)/reglages/cadence/page");

beforeEach(() => {
  stockage.clear();
  ecrireParametre.mockClear();
});

function trouverFormulaire(n: ReactNode): ReactElement<{ action: (d: FormData) => Promise<void> }> | null {
  if (!n || typeof n !== "object") return null;
  if (Array.isArray(n)) return n.map(trouverFormulaire).find(Boolean) ?? null;
  const el = n as ReactElement<{ children?: ReactNode; action?: unknown }>;
  if (el.type === "form") return el as ReactElement<{ action: (d: FormData) => Promise<void> }>;
  return trouverFormulaire(el.props?.children);
}

describe("Cadence : cibles par format", () => {
  it("affiche un champ par format et par réseau, avec la valeur actuelle", async () => {
    const html = renderToStaticMarkup(await PageCadence({ searchParams: Promise.resolve({}) }));
    for (const nom of ["cible-carrouselsInstagram", "cible-infographiesLinkedin", "cible-animeesTiktok", "cible-videosLinkedin", "cible-epinglesPinterest"]) expect(html).toContain(`name="${nom}"`);
    expect(html).toMatch(/name="cible-epinglesPinterest"[^>]*value="28"/);
  });

  it("enregistre les cibles sous la clé lue par le bilan du calendrier", async () => {
    const form = trouverFormulaire(await PageCadence({ searchParams: Promise.resolve({}) }));
    expect(form).not.toBeNull();
    const donnees = new FormData();
    donnees.set("cible-carrouselsInstagram", "6");
    donnees.set("cible-videosLinkedin", "3");
    await form!.props.action(donnees);
    const enregistre = stockage.get("calendrier.ciblesFormat") as Record<string, number>;
    expect(enregistre.carrouselsInstagram).toBe(6);
    expect(enregistre.videosLinkedin).toBe(3);
    expect(enregistre.epinglesPinterest).toBe(28); // champ non saisi : valeur actuelle gardée
    expect(enregistre.storiesInstagram).toBe(7); // stories conservées
  });
});

describe("Calendrier : lien vers Cadence", () => {
  const page = readFileSync("src/app/(studio)/calendrier/page.tsx", "utf8");
  it("affiche « Régler dans Cadence » vers /reglages/cadence, sans l'ancien écran", () => {
    expect(page).toContain('href="/reglages/cadence"');
    expect(page).toContain("Régler dans Cadence");
    expect(page).not.toContain("ReglerCiblesFormat");
    expect(page).not.toContain("Régler les cibles");
    expect(page).toContain("lireCiblesFormat"); // le bilan lit toujours la même donnée
  });
});
