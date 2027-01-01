/** C8-L12 pièce A : table pure « outil → logo validé ». Éteinte : aucun appelant, sortie des sous-titres inchangée. */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LOGOS_MARQUES } from "@/briques/motion/logos-marques/donnees";
import { NOMS_OUTILS } from "@/briques/sous-titres/noms-outils";
import { LOGO_DES_OUTILS, dessinLogoOutil, tableLogosOutils } from "@/briques/sous-titres/logos-des-outils";
import { geometriePastilleLogo } from "@/briques/sous-titres/pastille-logo";

function fichiers(dossier: string): string[] {
  if (!existsSync(dossier)) return [];
  return readdirSync(dossier).flatMap((n) => {
    const p = join(dossier, n);
    return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

describe("logos des outils (C8-L12 pièce A)", () => {
  it("chaque clé est un outil connu", () => {
    const ids = NOMS_OUTILS.map((o) => o.id);
    for (const cle of Object.keys(LOGO_DES_OUTILS)) expect(ids, cle).toContain(cle);
  });

  it("chaque valeur est un logo validé", () => {
    for (const [outilId, cle] of Object.entries(LOGO_DES_OUTILS)) {
      expect(Object.hasOwn(LOGOS_MARQUES, cle), `${outilId} → ${cle}`).toBe(true);
      expect(LOGOS_MARQUES[cle]!.statut, `${outilId} → ${cle}`).toBe("valide");
    }
  });

  it("correspondance exacte outil → logo", () => {
    expect(LOGO_DES_OUTILS).toEqual({
      claude: "claude",
      notion: "notion",
      zapier: "zapier",
      make: "make",
      gmail: "gmail",
      "google-sheets": "googlesheets",
      hubspot: "hubspot",
      whatsapp: "whatsapp",
      gemini: "googlegemini",
      mistral: "mistralai",
      perplexity: "perplexity",
    });
    expect(Object.isFrozen(LOGO_DES_OUTILS)).toBe(true);
  });

  it("copilot et chatgpt en texte seul", () => {
    for (const id of ["copilot", "chatgpt", "inconnu", "", "__proto__"]) expect(dessinLogoOutil(id), id).toBeNull();
  });

  it("forme du dessin", () => {
    const dessin = dessinLogoOutil("notion")!;
    const notion = LOGOS_MARQUES.notion!;
    expect(dessin.vue).toHaveLength(4);
    for (const n of dessin.vue) expect(typeof n).toBe("number");
    expect(dessin.vue).toEqual(notion.vue);
    expect(dessin.vue).not.toBe(notion.vue);
    expect(dessin.noeuds).toHaveLength(1);
    const [balise, attributs] = dessin.noeuds[0]!;
    expect(balise).toBe("path");
    expect(attributs.d).toBe(notion.d);
    expect(attributs.d.length).toBeGreaterThan(0);
    expect(attributs.fill).toBe(notion.couleur);
  });

  it("écarte un logo non validé ou sans tracé", async () => {
    vi.resetModules();
    vi.doMock("@/briques/motion/logos-marques/donnees", () => ({
      LOGOS_MARQUES: {
        claude: { id: "claude", nom: "Claude", couleur: "#000000", vue: [0, 0, 24, 24], d: "M0 0H24V24H0Z", statut: "a-valider" },
        notion: { id: "notion", nom: "Notion", couleur: "#000000", vue: [0, 0, 24, 24], d: "", statut: "valide" },
      },
    }));
    try {
      const mod = await import("@/briques/sous-titres/logos-des-outils");
      expect(mod.dessinLogoOutil("claude")).toBeNull();
      expect(mod.dessinLogoOutil("notion")).toBeNull();
    } finally {
      vi.doUnmock("@/briques/motion/logos-marques/donnees");
      vi.resetModules();
    }
  });

  it("table", () => {
    const table = tableLogosOutils();
    expect(Object.keys(table).sort()).toEqual(Object.keys(LOGO_DES_OUTILS).sort());
    for (const cle of Object.keys(table)) expect(table[cle], cle).toEqual(dessinLogoOutil(cle));
    expect(tableLogosOutils()).toEqual(table);
  });

  it("avec la pastille", () => {
    const g = geometriePastilleLogo(
      { variante: "ligne", outilId: "notion", logoId: "notion", largeurImage: 1080, hauteurImage: 1920, tailleTextePx: 64, xCentre: 540, yCentre: 900 },
      tableLogosOutils(),
    );
    expect(g).not.toBeNull();
    expect(g!.avecLogo).toBe(true);
  });

  it("éteint : aucun appelant", () => {
    // appelants prévus : la composition, derrière la porte texte.logo-outil (C8-L12 pièce B), et le service des logos
    // permis (D-12, réglage `logosOutils.actif` éteint).
    const seulAppelant = (p: string) => /src\/(briques\/composition\/parametres|services\/logos-outils)\.ts$/.test(p.replace(/\\/g, "/"));
    const fautifs = [...fichiers("src"), ...fichiers("studio-rendu")].filter(
      (p) => p !== join("src", "briques", "sous-titres", "logos-des-outils.ts") && !seulAppelant(p) && readFileSync(p, "utf8").includes("logos-des-outils"),
    );
    expect(fautifs).toEqual([]);
  });
});
