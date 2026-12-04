/**
 * V1-K : le menu dit « À publier » comme la page, et plus de bleu dans la barre de gauche, la cloche et la 404.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { STYLE_BARRE_TERRACOTTA } from "@/components/coquille/style-barre";
import { ENTREE_A_PUBLIER } from "@/components/coquille/navigation";
import PageIntrouvable from "@/app/not-found";
import IntrouvableStudio from "@/app/(studio)/not-found";

const RACINE = join(__dirname, "../..");
const lire = (p: string) => readFileSync(join(RACINE, p), "utf-8");
const CSS = lire("src/app/globals.css");


describe("V1-K · menu et couleurs", () => {
  it("le menu s'appelle « À publier », comme la page", () => {
    expect(ENTREE_A_PUBLIER.libelle).toBe("À publier");
  });

  it("la barre de gauche et les onglets du bas sont en terracotta, sans bleu ni couleur en dur", () => {
    for (const [nom, valeur] of Object.entries(STYLE_BARRE_TERRACOTTA)) {
      expect(String(valeur), nom).not.toMatch(/#[0-9a-fA-F]{3,6}\b|\brgba?\(|\bhsl\(/);
    }
    expect(String((STYLE_BARRE_TERRACOTTA as Record<string, string>)["--barre-fond"])).toContain("var(--orange)");
    expect(lire("src/components/coquille/BarreLaterale.tsx")).toContain("style={STYLE_BARRE_TERRACOTTA}");
    expect(lire("src/components/coquille/OngletsBas.tsx")).toContain("style={STYLE_BARRE_TERRACOTTA}");
  });

  it("globals.css n'est pas touché (zone partagée)", () => {
    expect(CSS).toContain("--barre-fond: #a9d6f5;");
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
