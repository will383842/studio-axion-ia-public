/**
 * Brouillons « Face caméra animée » et « Cas concret » : leur écran ne lit pas `?brouillon=`. Plus de faux paramètre : la carte dit
 * « Recommencer » et mène à l'écran de dépôt (comme ActionsArret), partout où un lien de brouillon est construit.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/IlYA", () => ({ IlYA: () => null }));
import { adresseFicheVideo, adresseReprise } from "@/formats";
import { CarteBrouillon } from "@/components/creation/CarteBrouillon";

const video = (formatId: string) => ({ id: "v1", titre: "Ma vidéo", statut: "brouillon", modifieLe: "2026-12-04T10:00:00.000Z", etapeAssistant: "sujet", format: { id: formatId, icone: "video" } }) as never;

describe("adresse d'un brouillon", () => {
  it("face caméra animée et cas concret : l'écran de dépôt, sans ?brouillon=", () => {
    expect(adresseReprise("facecam-animee", "v1")).toBe("/face-camera-animee");
    expect(adresseReprise("cas-concret", "v1")).toBe("/cas-concret");
    expect(adresseFicheVideo({ id: "v1", statut: "brouillon", format: { id: "facecam-animee" } })).toBe("/face-camera-animee");
    expect(adresseFicheVideo({ id: "v1", statut: "brouillon", format: { id: "cas-concret" } })).toBe("/cas-concret");
  });
  it("les autres formats reprennent toujours dans l'assistant", () => {
    expect(adresseReprise("avocat", "v1")).toBe("/nouvelle/avocat?brouillon=v1");
    expect(adresseFicheVideo({ id: "v1", statut: "brouillon", format: { id: "avocat" } })).toBe("/nouvelle/avocat?brouillon=v1");
  });
});

describe("CarteBrouillon", () => {
  it("« Recommencer » et pas de faux ?brouillon= pour les deux formats sans reprise", () => {
    for (const f of ["facecam-animee", "cas-concret"]) {
      const html = renderToStaticMarkup(createElement(CarteBrouillon, { video: video(f) }));
      expect(html).toContain("Recommencer");
      expect(html).not.toContain("Reprendre");
      expect(html).not.toContain("brouillon=");
    }
  });
  it("« Reprendre » inchangé pour un format qui rouvre son brouillon", () => {
    const html = renderToStaticMarkup(createElement(CarteBrouillon, { video: video("avocat") }));
    expect(html).toContain("Reprendre");
    expect(html).toContain("/nouvelle/avocat?brouillon=v1");
  });
});

describe("les redirections et notifications ne fabriquent plus de faux ?brouillon=", () => {
  it("page assistant : les deux écrans dédiés sont ouverts sans paramètre", () => {
    const src = readFileSync("src/app/(studio)/nouvelle/[format]/page.tsx", "utf8");
    expect(src).not.toContain("/face-camera-animee?brouillon=");
    expect(src).not.toMatch(/\$\{ecranCasConcret\}\?brouillon=/);
    expect(src).not.toContain("Paramètre transmis, pas encore lu par l'écran");
  });
  it("fiche vidéo et relance de crédit passent par adresseReprise", () => {
    expect(readFileSync("src/app/(studio)/videos/[id]/page.tsx", "utf8")).toContain("adresseReprise(");
    const credits = readFileSync("src/services/credits.ts", "utf8");
    expect(credits).toContain("adresseReprise(");
    expect(credits).not.toContain("`/nouvelle/${v.formatId}?brouillon=${v.id}`");
  });
});
