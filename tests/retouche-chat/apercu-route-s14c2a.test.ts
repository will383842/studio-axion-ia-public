// S-14-c2 pièce A : aperçu commun ajouté à la réponse d'un aperçu, seulement porte unique allumée et générateur donné.
// Doubles seulement : aucun appel payant, aucune écriture, aucun réseau.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { apercuCommun, PHRASE_IMPACT_NON_FOURNI } from "@/services/retouche-chat/apercu-commun";
import type { LireReglage } from "@/services/retouche-chat/generateurs";
import { INSTANT_MAX_MS, avecApercuCommun, instantValide } from "@/services/retouche-chat/apercu-route";
import type { ApercuRetouche } from "@/services/retouche-chat/service";

const plan = {
  scenes: [
    { id: "s1", debutMs: 0, finMs: 5000 },
    { id: "s2", debutMs: 5000, finMs: 10000 },
    { id: "s3", debutMs: 10000, finMs: 15000 },
  ],
} as never;
const r = {
  demande: "d",
  operations: [],
  impact: { scenes: ["s2"], total: 3, voixTouchee: false, phrase: "p" },
  remarques: [],
} as ApercuRetouche;

const entree = (instantMs?: unknown) => ({ generateur: "avocat", videoId: "v-1", instantMs });
const deps = (lire: LireReglage, lireVersionChoisie: (videoId: string) => Promise<{ plan: typeof plan } | null> = async () => ({ plan })) => ({ lire, lireVersionChoisie });
const allume: LireReglage = async () => true;

describe("S-14-c2 pièce A aperçu commun de la route", () => {
  it("(a) éteint : même objet", async () => {
    const eteints: LireReglage[] = [
      async (_c, defaut) => defaut,
      async () => false,
      async () => "true",
      async () => 1,
      async () => {
        throw new Error("panne");
      },
    ];
    for (const lire of eteints) {
      const lireVersionChoisie = vi.fn(async () => ({ plan }));
      const sortie = await avecApercuCommun(r, entree(12400), { lire, lireVersionChoisie });
      expect(sortie).toBe(r);
      expect(lireVersionChoisie).not.toHaveBeenCalled();
    }
  });

  it("(b) sans générateur : même objet", async () => {
    const lireVersionChoisie = vi.fn(async () => ({ plan }));
    const sortie = await avecApercuCommun(r, { generateur: undefined, videoId: "v-1" }, deps(allume, lireVersionChoisie));
    expect(sortie).toBe(r);
    expect(lireVersionChoisie).not.toHaveBeenCalled();
  });

  it("(c) allumé : le commun est celui de l'entrée calculée à la main", async () => {
    const sortie = await avecApercuCommun(r, entree(), deps(allume));
    expect(sortie.commun).toEqual(
      apercuCommun({
        generateur: "avocat",
        format: "avocat",
        operations: r.operations,
        impact: r.impact,
        plan,
        instant: null,
      }),
    );
    expect(sortie.demande).toBe("d");
    expect(sortie.operations).toEqual([]);
    expect(sortie.impact).toEqual(r.impact);
    expect(sortie.remarques).toEqual([]);
  });

  it("(d) instant : borné et entier, sinon null", async () => {
    const avec = async (instantMs?: unknown) => (await avecApercuCommun(r, entree(instantMs), deps(allume))).commun?.instant;
    expect(await avec(12400)).toBe("À 0:12, scène 3.");
    for (const invalide of [undefined, -1, "12", 1.5, 36_000_001]) expect(await avec(invalide)).toBeNull();
    expect(instantValide(36_000_000)).toBe(36_000_000);
    expect(INSTANT_MAX_MS).toBe(36_000_000);
  });

  it("(e) version absente ou en erreur : pas d'exception, impact non fourni", async () => {
    const absente = async () => null;
    const enErreur = async (): Promise<{ plan: typeof plan } | null> => {
      throw new Error("panne");
    };
    for (const lireVersionChoisie of [absente, enErreur]) {
      const sortie = await avecApercuCommun(r, entree(), deps(allume, lireVersionChoisie));
      expect(sortie.commun?.ceQuiChange).toBe(PHRASE_IMPACT_NON_FOURNI);
    }
  });

  it("(f) éteint : aucun appelant", () => {
    const racine = process.cwd();
    const parcourir = (d: string): string[] =>
      readdirSync(join(racine, d)).flatMap((nom) => {
        const c = join(d, nom);
        return statSync(join(racine, c)).isDirectory() ? parcourir(c) : /\.tsx?$/.test(nom) ? [c] : [];
      });
    const importeurs = parcourir("src").filter(
      (f) => !f.replace(/\\/g, "/").endsWith("services/retouche-chat/apercu-route.ts") && readFileSync(join(racine, f), "utf8").includes("apercu-route"),
    );
    // S-14-c2b : la route est l'unique appelant.
    expect(importeurs.map((f) => f.replace(/\\/g, "/"))).toEqual(["src/app/api/retouche-chat/route.ts"]);
  });
});
