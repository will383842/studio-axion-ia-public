/**
 * Réglages (base de connaissances, carrousels, tutoriel d'outil) : quand un bouton échoue, la page est rouverte avec
 * `?erreur=` et le message s'affiche (même modèle que Cadence). Plus d'échec silencieux.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const redirections: string[] = [];
vi.mock("next/navigation", () => ({
  redirect: (vers: string) => {
    redirections.push(vers);
    throw new Error(`REDIRECT ${vers}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
vi.mock("@/services/_commun", async (o) => ({ ...(await o<typeof import("@/services/_commun")>()), ecrireParametre: async () => { throw new Error("écriture impossible"); } }));
vi.mock("@/visuels/interrupteur", () => ({ definirGenerateur: async () => { throw new Error("générateur indisponible"); }, generateurAllume: async () => false }));
vi.mock("@/services/tutoriel-console", async (o) => ({ ...(await o<typeof import("@/services/tutoriel-console")>()), basculerReglage: async () => ({ ok: false, raison: "réglage refusé" }), enregistrerTexteMention: async () => ({ ok: false, raison: "texte refusé" }) }));

beforeEach(() => { redirections.length = 0; });

const formulaire = (champs: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(champs)) f.set(k, v); return f; };

describe("échec visible après un bouton", () => {
  it("base de connaissances : Allumer qui échoue renvoie vers ?erreur=", async () => {
    const { basculerSourceUsineFormulaire, basculerGardienChiffresFormulaire } = await import("@/app/(studio)/reglages/base-connaissances/actions");
    await expect(basculerSourceUsineFormulaire(formulaire({ valeur: "oui" }))).rejects.toThrow("REDIRECT");
    await expect(basculerGardienChiffresFormulaire(formulaire({ valeur: "oui" }))).rejects.toThrow("REDIRECT");
    expect(redirections).toHaveLength(2);
    for (const r of redirections) expect(r).toMatch(/^\/reglages\/base-connaissances\?erreur=.+/);
  });
  it("carrousels : Allumer qui échoue renvoie vers ?erreur=", async () => {
    const { basculerGenerateurFormulaire } = await import("@/app/(studio)/reglages/carrousels/actions");
    await expect(basculerGenerateurFormulaire(formulaire({ famille: "carrousels", valeur: "oui" }))).rejects.toThrow("REDIRECT");
    expect(redirections[0]).toMatch(/^\/reglages\/carrousels\?erreur=.+/);
  });
  it("tutoriel d'outil : refus renvoie vers ?erreur= avec la raison", { timeout: 30_000 }, async () => {
    const { basculerReglageFormulaire, enregistrerTexteFormulaire } = await import("@/app/(studio)/reglages/tutoriel-outil/actions");
    await expect(basculerReglageFormulaire(formulaire({ cle: "x", valeur: "oui" }))).rejects.toThrow("REDIRECT");
    await expect(enregistrerTexteFormulaire(formulaire({ texte: "t" }))).rejects.toThrow("REDIRECT");
    expect(decodeURIComponent(redirections[0] ?? "")).toContain("réglage refusé");
    expect(redirections[1]).toMatch(/^\/reglages\/tutoriel-outil\?erreur=/);
  });
  it("les trois pages lisent ?erreur= et l'affichent", () => {
    for (const d of ["base-connaissances", "carrousels", "tutoriel-outil"]) {
      const page = readFileSync(`src/app/(studio)/reglages/${d}/page.tsx`, "utf8");
      expect(page).toContain("searchParams");
      expect(page).toMatch(/role="alert"/);
    }
  });
});
