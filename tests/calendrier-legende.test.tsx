/** T15 · légende repliée : réseaux, formats, états. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ORDRE_RESEAUX } from "@/components/calendrier/BarreFiltres";
import { LegendeCalendrier } from "@/components/calendrier/LegendeCalendrier";

const h = renderToStaticMarkup(<LegendeCalendrier />);

describe("LegendeCalendrier", () => {
  it("un <details> fermé par défaut, avec son résumé", () => {
    expect(h).toContain("<details");
    expect(h).toContain("data-legende");
    expect(h).not.toMatch(/<details[^>]*\sopen/);
    expect(h).toContain("Repères : réseaux et formats");
  });
  it("sept réseaux dans l'ordre du calendrier, nom écrit", () => {
    const vus = [...h.matchAll(/data-legende-reseau="([a-z-]+)"/g)].map((m) => m[1]);
    expect(vus).toEqual([...ORDRE_RESEAUX]);
    for (const nom of ["LinkedIn", "Instagram", "Facebook", "TikTok", "YouTube", "YouTube Shorts", "Pinterest"]) expect(h).toContain(nom);
  });
  it("onze pastilles de format, avec exemples « Carrousel · 6 » et « Reel · 45 s »", () => {
    expect((h.match(/data-format="/g) ?? []).length).toBe(11);
    expect(h).toContain("data-visuels");
    expect(h).toContain("data-duree");
    expect(h).toContain("45 s");
  });
  it("la phrase du ▶ et les états", () => {
    expect(h).toContain("Pastille foncée avec ▶ : le contenu bouge (vidéo, reel, short, infographie animée). Pastille claire : image fixe.");
    expect(h).toContain("déjà partie ou passée");
    expect(h).toContain("Case en pointillé coloré = créneau attendu, encore vide");
  });
});
