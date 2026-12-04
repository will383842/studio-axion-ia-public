import { describe, expect, it } from "vitest";
import { PASTILLES_CALENDRIER, RESEAUX_CALENDRIER, basculerReseau } from "@/components/calendrier/BarreFiltres";
import { lireReseaux } from "@/components/calendrier/lire-reseaux";

const TOUS = [...RESEAUX_CALENDRIER];

describe("pastilles de réseau (lot A)", () => {
  it("éteindre Pinterest seul : Pinterest absent, les autres restent, et le lien est relu tel quel", () => {
    const actifs = basculerReseau(TOUS, "pinterest");
    expect(actifs).toEqual(["linkedin", "instagram", "facebook", "tiktok", "youtube", "youtube-shorts"]);
    expect(lireReseaux(actifs.join(","))).toEqual(actifs);
    expect(lireReseaux(actifs.join(",")).includes("pinterest")).toBe(false);
  });
  it("un vieux lien aux quatre anciens réseaux n'est plus lu comme « tous »", () => {
    expect(lireReseaux("linkedin,instagram,facebook,tiktok")).toEqual(["linkedin", "instagram", "facebook", "tiktok"]);
  });
  it("éteindre puis rallumer rend la liste complète (adresse sans reseaux=)", () => {
    const rallume = basculerReseau(basculerReseau(TOUS, "pinterest"), "pinterest");
    expect(rallume).toEqual(TOUS);
    expect(rallume.length).toBe(RESEAUX_CALENDRIER.length);
  });
  it("YouTube a sa pastille, Shorts n'en a pas", () => {
    expect(PASTILLES_CALENDRIER).toContain("youtube");
    expect(PASTILLES_CALENDRIER).not.toContain("youtube-shorts");
  });
  it("YouTube est éteignable et emmène les Shorts ; ordre conservé au rallumage", () => {
    const sans = basculerReseau(TOUS, "youtube");
    expect(sans).toEqual(["linkedin", "instagram", "facebook", "tiktok", "pinterest"]);
    expect(lireReseaux(sans.join(","))).toEqual(sans);
    expect(basculerReseau(sans, "youtube")).toEqual(TOUS);
  });
  it("les Shorts suivent YouTube à la lecture", () => {
    expect(lireReseaux("youtube")).toEqual(["youtube", "youtube-shorts"]);
    expect(lireReseaux("youtube-shorts")).toEqual([]);
  });
});
