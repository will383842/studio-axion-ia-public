/**
 * V1-K : le menu dit « À publier » comme la page, et plus de bleu dans la barre de gauche, la cloche et la 404.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ENTREE_A_PUBLIER } from "@/components/coquille/navigation";
import PageIntrouvable from "@/app/not-found";
import IntrouvableStudio from "@/app/(studio)/not-found";

const RACINE = join(__dirname, "../..");
const lire = (p: string) => readFileSync(join(RACINE, p), "utf-8");
const CSS = lire("src/app/globals.css");

function bloc(sel: string): string {
  const i = CSS.indexOf(`\n${sel} {`);
  return CSS.slice(i, CSS.indexOf("\n}", i));
}
function teinte(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const estBleu = (hex: string) => teinte(hex) >= 170 && teinte(hex) <= 270;

describe("V1-K · menu et couleurs", () => {
  it("le menu s'appelle « À publier », comme la page", () => {
    expect(ENTREE_A_PUBLIER.libelle).toBe("À publier");
  });

  it.each([":root", ".theme-sombre"])("la barre de gauche n'est pas bleue (%s)", (sel) => {
    const b = bloc(sel);
    for (const nom of ["barre-fond", "barre-trait", "barre-actif", "barre-accent"]) {
      const m = new RegExp(`--${nom}:\\s*(#[0-9a-fA-F]{6})`).exec(b);
      expect(m, nom).not.toBeNull();
      expect(estBleu(m![1]!), `${nom} ${m![1]}`).toBe(false);
    }
  });

  it("la 404 (page seule et dans la coquille) passe l'accent en terracotta", () => {
    for (const Page of [PageIntrouvable, IntrouvableStudio]) {
      const html = renderToStaticMarkup(Page());
      expect(html).toContain("--accent:var(--orange-vif)");
    }
  });

  it("la pastille de la cloche passe l'accent en terracotta", () => {
    const src = lire("src/components/coquille/Cloche.tsx");
    expect(src).toContain("--accent");
    expect(src).toContain("--orange-vif");
  });
});
