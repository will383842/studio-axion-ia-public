/** T15 · une seule pastille de format par carte, le contenu qui bouge se distingue du fixe, le nom du réseau reste dit à l'oral. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteEntreeCalendrier, type EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { PastilleFormat } from "@/components/calendrier/PastilleFormat";

const carte = (o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle: "c", jour: "2026-12-03", reseau: "linkedin", type: "video", etat: "programme", heure: "09:00", ...o });
const html = (e: EntreeCarte, p: Partial<Parameters<typeof CarteEntreeCalendrier>[0]> = {}) => renderToStaticMarkup(<CarteEntreeCalendrier entree={e} {...p} />);
const compter = (h: string, motif: string) => h.split(motif).length - 1;

describe("carte : un seul format", () => {
  it.each([
    carte(),
    carte({ reseau: "instagram", reel: true, dureeSec: 30 }),
    carte({ reseau: "instagram", type: "carrousel", visuels: 6 }),
    carte({ reseau: "pinterest", type: "image" }),
    carte({ reseau: "linkedin", type: "video", animee: true }),
    carte({ reseau: "tiktok" }),
  ])("une pastille data-format, pas d'ancien repère (%#)", (e) => {
    const h = html(e);
    expect(compter(h, "data-format=")).toBe(1);
    expect(h).not.toContain("data-format-libelle");
    expect(h).not.toContain("data-video");
    expect(h).not.toContain("data-reel");
    expect(h).not.toContain("border-accent");
  });

  it("ce qui bouge : pastille foncée (data-bouge=oui) ; image fixe : claire (non)", () => {
    expect(html(carte())).toContain('data-bouge="oui"');
    expect(html(carte({ reseau: "linkedin", type: "video", animee: true }))).toContain('data-bouge="oui"');
    expect(html(carte({ type: "image" }))).toContain('data-bouge="non"');
    expect(html(carte({ type: "carrousel" }))).toContain('data-bouge="non"');
  });

  it("carrousel de 6 visuels : dit à l'oral, « 6 » à l'écran", () => {
    const h = html(carte({ reseau: "instagram", type: "carrousel", visuels: 6 }));
    expect(h).toContain("Carrousel");
    expect(h).toContain("data-visuels");
    expect(h).toContain(" de 6 visuels");
    expect(h).toContain("Instagram, Carrousel, 6 visuels");
  });

  it("vidéo TikTok : « Vidéo » une seule fois ; durée dite", () => {
    const h = html(carte({ reseau: "tiktok", dureeSec: 45 }));
    expect(compter(h.replace(/aria-label="[^"]*"/, ""), "Vidéo")).toBe(1);
    expect(h).toContain("data-duree");
    expect(h).toContain(", durée 45 s");
  });

  it("une vidéo LinkedIn marquée reel se lit « Vidéo », pas « Reel »", () => {
    const h = html(carte({ reel: true }));
    expect(h).toContain("Vidéo");
    expect(h).not.toContain("Reel");
  });

  it("avecNomReseau=false : le nom n'est plus écrit, il reste dans l'aria-label", () => {
    const h = html(carte({ reseau: "instagram", type: "image" }), { avecNomReseau: false });
    expect(h.replace(/aria-label="[^"]*"/, "")).not.toContain("Instagram");
    expect(h).toMatch(/aria-label="Instagram, /);
    expect(html(carte({ reseau: "instagram", type: "image" }))).toContain(">Instagram<");
  });

  it("le format passé en propriété l'emporte (Short, Vidéo longue)", () => {
    expect(html(carte({ reseau: "youtube" }), { format: "video-longue" })).toContain('data-format="video-longue"');
    expect(html(carte({ reseau: "youtube-shorts" }), { format: "short" })).toContain('data-format="short"');
  });
});

describe("PastilleFormat", () => {
  it("story vidéo : bouge", () => {
    expect(renderToStaticMarkup(<PastilleFormat format="story" type="video" />)).toContain('data-bouge="oui"');
    expect(renderToStaticMarkup(<PastilleFormat format="story" type="image" />)).toContain('data-bouge="non"');
  });
  it("jamais de couleur de réseau ni de bleu dans la pastille", () => {
    for (const f of ["reel", "image"] as const) {
      const h = renderToStaticMarkup(<PastilleFormat format={f} />);
      expect(h).not.toContain("--c");
      expect(h).not.toContain("accent");
    }
  });
});
