/**
 * Story Instagram et Facebook (Zernio : platformSpecificData.contentType = "story"). Vrai constructeur, aucun faux service.
 * Source : docs.zernio.com/platforms/{instagram,facebook}/posts et /media, lues le 2026-12-02.
 */
import { describe, expect, it } from "vitest";
import { corpsPostZernio, type DemandeZernio } from "@/fournisseurs/publication/zernio-corps";

const MAINTENANT = Date.parse("2026-12-02T08:00:00Z");
const CIBLES: Record<string, string> = { instagram: "compte-2", facebook: "compte-1:fb:page-1", linkedin: "compte-1:li:42" };

function demande(reseau: string, extra: Partial<DemandeZernio> = {}): DemandeZernio {
  return {
    reseau: reseau as never, texte: "Texte d'exemple", date: "2026-12-03T11:00:00Z", fichierCle: "https://exemple.test/s.mp4",
    mode: "brouillon", cible: CIBLES[reseau], cleEnvoi: `envoi:s1:${reseau}:story`, format: "9:16", dureeSec: 15, ...extra,
  } as DemandeZernio;
}
const corps = (d: DemandeZernio) => corpsPostZernio(d, { maintenant: MAINTENANT });
const specifique = (d: DemandeZernio) => corps(d).platforms[0].platformSpecificData as Record<string, unknown>;

describe("story Instagram et Facebook", () => {
  it("Instagram : contentType story, ni Reel (shareToFeed) ni premier commentaire", () => {
    const s = specifique(demande("instagram", { story: true, premierCommentaire: "Voir le guide" }));
    expect(s).toEqual({ contentType: "story" });
  });

  it("Facebook : contentType story avec la page explicite, jamais reel, pas de premier commentaire", () => {
    const s = specifique(demande("facebook", { story: true, premierCommentaire: "Voir le guide" }));
    expect(s).toEqual({ pageId: "page-1", contentType: "story" });
  });

  it("une story image (un seul média) est acceptée", () => {
    const c = corps(demande("instagram", { story: true, images: [{ url: "https://exemple.test/s.jpg", texteAlternatif: "Visuel" }] }));
    expect(c.mediaItems).toHaveLength(1);
    expect(c.mediaItems?.[0].type).toBe("image");
  });

  it("la story reste un envoi séparé : sans drapeau story, le post garde son comportement (Reel / page)", () => {
    expect(specifique(demande("instagram"))).toEqual({ shareToFeed: true });
    expect(specifique(demande("facebook"))).toEqual({ pageId: "page-1", contentType: "reel" });
    const post = corps(demande("instagram", { cleEnvoi: "envoi:s1:instagram:post" }));
    const story = corps(demande("instagram", { story: true }));
    expect(post.metadata).not.toEqual(story.metadata); // deux clés d'envoi distinctes : jamais un doublon
    expect(story.platforms).toHaveLength(1);
  });

  it("refus avant le réseau : réseau sans story, plusieurs images, vidéo non verticale ou hors durée", () => {
    expect(() => corps(demande("linkedin", { story: true }))).toThrow(/Instagram et Facebook/);
    const deux = [{ url: "https://exemple.test/1.jpg", texteAlternatif: "a" }, { url: "https://exemple.test/2.jpg", texteAlternatif: "b" }];
    expect(() => corps(demande("instagram", { story: true, images: deux }))).toThrow(/exactement un média/);
    expect(() => corps(demande("instagram", { story: true, format: "16:9" }))).toThrow(/verticale/);
    expect(() => corps(demande("instagram", { story: true, dureeSec: 61 }))).toThrow(/3 à 60/);
    expect(() => corps(demande("instagram", { story: true, dureeSec: undefined }))).toThrow(/3 à 60/);
    expect(() => corps(demande("facebook", { story: true, dureeSec: 121 }))).toThrow(/1 à 120/);
    expect(() => corps(demande("facebook", { story: true, dureeSec: 90 }))).not.toThrow(); // 90 s : refusé en Reel, permis en story
  });
});
