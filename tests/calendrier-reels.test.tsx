/** Reels du calendrier : règle (9:16, 3 à 60 s sur Facebook), repère sur la carte, section de la semaine, avertissements. Données fictives. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AlerteReel } from "@/components/calendrier/AlerteReel";
import { CarteEntreeCalendrier, libelleCarte, type EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { SectionReels, lignesReels } from "@/components/calendrier/SectionReels";
import { alertesReel, estReel, ratioDeVideo } from "@/domaine/calendrier/reels";
import { REEL_FACEBOOK_DUREE_SEC } from "@/fournisseurs/publication/zernio-corps";

const JOURS = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
const carte = (plus: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle: "publication:p1|instagram", jour: JOURS[0], reseau: "instagram", type: "video", etat: "programme", ...plus });

describe("estReel", () => {
  it("Instagram : une vidéo 9:16 est un Reel, quelle que soit la durée", () => {
    expect(estReel({ reseau: "instagram", type: "video", ratio: "9:16" })).toBe(true);
    expect(estReel({ reseau: "instagram", type: "video", ratio: "9:16", dureeSec: 200 })).toBe(true);
  });
  it("Facebook : 9:16 et durée dans les limites de l'envoi (bornes incluses), durée connue obligatoire", () => {
    expect(estReel({ reseau: "facebook", type: "video", ratio: "9:16", dureeSec: REEL_FACEBOOK_DUREE_SEC.min })).toBe(true);
    expect(estReel({ reseau: "facebook", type: "video", ratio: "9:16", dureeSec: REEL_FACEBOOK_DUREE_SEC.max })).toBe(true);
    expect(estReel({ reseau: "facebook", type: "video", ratio: "9:16", dureeSec: REEL_FACEBOOK_DUREE_SEC.max + 1 })).toBe(false);
    expect(estReel({ reseau: "facebook", type: "video", ratio: "9:16", dureeSec: REEL_FACEBOOK_DUREE_SEC.min - 1 })).toBe(false);
    expect(estReel({ reseau: "facebook", type: "video", ratio: "9:16" })).toBe(false);
  });
  it("jamais : autre format, autre réseau, image ou carrousel", () => {
    expect(estReel({ reseau: "instagram", type: "video", ratio: "4:5" })).toBe(false);
    expect(estReel({ reseau: "instagram", type: "video" })).toBe(false);
    expect(estReel({ reseau: "linkedin", type: "video", ratio: "9:16", dureeSec: 30 })).toBe(false);
    expect(estReel({ reseau: "tiktok", type: "video", ratio: "9:16", dureeSec: 30 })).toBe(false);
    expect(estReel({ reseau: "instagram", type: "image", ratio: "9:16" })).toBe(false);
    expect(estReel({ reseau: "instagram", type: "carrousel", ratio: "9:16" })).toBe(false);
  });
});

describe("alertesReel", () => {
  it("avertit si le format n'est pas 9:16, sans rien bloquer", () => {
    const [phrase] = alertesReel({ reseau: "instagram", type: "video", ratio: "16:9" });
    expect(phrase).toContain("16:9");
    expect(phrase).toContain("9:16");
    expect(phrase).toContain("Rien n'est bloqué");
  });
  it("Facebook : avertit si la durée sort de 3 à 60 s", () => {
    expect(alertesReel({ reseau: "facebook", type: "video", ratio: "9:16", dureeSec: 90 })[0]).toContain("3 à 60 s");
    expect(alertesReel({ reseau: "facebook", type: "video", ratio: "9:16", dureeSec: 2 })[0]).toContain("2 s");
  });
  it("aucun avertissement si tout est conforme ou inconnu, ni pour une image ou un autre réseau", () => {
    expect(alertesReel({ reseau: "facebook", type: "video", ratio: "9:16", dureeSec: 30 })).toEqual([]);
    expect(alertesReel({ reseau: "instagram", type: "video" })).toEqual([]);
    expect(alertesReel({ reseau: "instagram", type: "video", ratio: "9:16", dureeSec: 500 })).toEqual([]);
    expect(alertesReel({ reseau: "instagram", type: "image", ratio: "4:5" })).toEqual([]);
    expect(alertesReel({ reseau: "linkedin", type: "video", ratio: "1:1" })).toEqual([]);
  });
});

describe("ratioDeVideo", () => {
  it("garde 9:16 s'il y est, sinon le premier ; vide : inconnu", () => {
    expect(ratioDeVideo(["1:1", "9:16"])).toBe("9:16");
    expect(ratioDeVideo(["16:9", "1:1"])).toBe("16:9");
    expect(ratioDeVideo([])).toBeUndefined();
    expect(ratioDeVideo(undefined)).toBeUndefined();
  });
});

describe("carte du calendrier", () => {
  it("porte le repère « Reel » seulement si l'entrée en est un, et le dit à l'oral", () => {
    const avec = renderToStaticMarkup(<CarteEntreeCalendrier entree={carte({ reel: true })} />);
    expect(avec).toContain('data-format="reel"');
    expect(avec).toContain(">Reel<");
    expect(avec).toContain("Instagram, Reel");
    expect(avec).not.toContain("Vidéo, Reel");
    expect(renderToStaticMarkup(<CarteEntreeCalendrier entree={carte()} />)).not.toContain('data-format="reel"');
    expect(libelleCarte(carte())).not.toContain("Reel");
  });
});

describe("SectionReels", () => {
  const reels = [
    { cle: "a", reseau: "instagram", jour: JOURS[0] },
    { cle: "b", reseau: "instagram", jour: JOURS[0] },
    { cle: "c", reseau: "facebook", jour: JOURS[2] },
    { cle: "d", reseau: "instagram", jour: "2026-11-20" },
  ];
  it("compte par réseau et par jour, hors semaine exclu", () => {
    const [insta, fb] = lignesReels(reels, JOURS);
    expect(insta.total).toBe(2);
    expect(insta.jours).toEqual([{ jour: JOURS[0], nombre: 2 }]);
    expect(fb.total).toBe(1);
  });
  it("rend une section Reels séparée, en français", () => {
    const html = renderToStaticMarkup(<SectionReels entrees={reels} jours={JOURS} />);
    expect(html).toContain("data-section-reels");
    expect(html).toContain(">Reels<");
    expect(html).toContain("2 Reels prévus cette semaine");
    expect(html).toContain("1 Reel prévu cette semaine");
    expect(html).not.toContain("Grenoble");
  });
  it("ne rend rien sans Reel ni sans jour", () => {
    expect(renderToStaticMarkup(<SectionReels entrees={[]} jours={JOURS} />)).toBe("");
    expect(renderToStaticMarkup(<SectionReels entrees={reels} jours={[]} />)).toBe("");
  });
});

describe("AlerteReel", () => {
  it("rend l'avertissement ou rien", () => {
    expect(renderToStaticMarkup(<AlerteReel description={{ reseau: "facebook", type: "video", ratio: "1:1", dureeSec: 30 }} />)).toContain("data-alerte-reel");
    expect(renderToStaticMarkup(<AlerteReel description={{ reseau: "facebook", type: "video", ratio: "9:16", dureeSec: 30 }} />)).toBe("");
  });
});
