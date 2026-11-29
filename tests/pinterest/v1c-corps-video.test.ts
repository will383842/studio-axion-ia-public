/**
 * V1c : le corps Zernio accepte une épingle VIDÉO vers Pinterest (9:16, 4 s à 5 min, 1 Go au plus, 1 080 px).
 * Fonctions pures, aucun réseau. Données fictives (exemple.test).
 */
import { describe, expect, it } from "vitest";
import { raisonsVideoEpingle, type DemandePublication, type VideoEpingle } from "@/fournisseurs/types";
import { corpsPostZernio, mediasDemandes } from "@/fournisseurs/publication/zernio-corps";

const MAINTENANT = Date.parse("2026-11-29T08:00:00Z");
const OPTIONS = { maintenant: MAINTENANT, domaineSite: "exemple.fr" };
const VIDEO: VideoEpingle = { mime: "video/mp4", largeur: 1080, hauteur: 1920, dureeSec: 10, taille: 5 * 1024 * 1024 };
const video = (p: Partial<VideoEpingle> = {}): VideoEpingle => ({ ...VIDEO, ...p });

const base: DemandePublication = {
  reseau: "pinterest",
  texte: "Description d'exemple",
  date: "2026-12-05T10:00:00Z",
  fichierCle: "https://exemple.test/clip.mp4",
  cible: "compte-pin:pin:111",
  cleEnvoi: "c".repeat(64),
  epingle: { titre: "Titre d'exemple", lien: "https://exemple.fr/page" },
};
const demandeVideo = (p: Partial<DemandePublication> = {}): DemandePublication => ({ ...base, format: "9:16", videoEpingle: VIDEO, ...p });
const demandeImage = (): DemandePublication => ({
  ...base,
  fichierCle: "https://exemple.test/a.png",
  images: [{ url: "https://exemple.test/a.png", texteAlternatif: "Une photo d'exemple" }],
});

describe("V1c · raisonsVideoEpingle", () => {
  it("vidéo conforme : aucune raison", () => {
    expect(raisonsVideoEpingle(VIDEO)).toEqual([]);
  });
  it("bornes acceptées : 4 s, 300 s, 1 Go pile", () => {
    expect(raisonsVideoEpingle(video({ dureeSec: 4 }))).toEqual([]);
    expect(raisonsVideoEpingle(video({ dureeSec: 300 }))).toEqual([]);
    expect(raisonsVideoEpingle(video({ taille: 1_073_741_824 }))).toEqual([]);
  });
  it.each([
    ["3 s", { dureeSec: 3 }],
    ["301 s", { dureeSec: 301 }],
    ["1 073 741 825 octets", { taille: 1_073_741_825 }],
    ["1 079 px", { largeur: 1079, hauteur: 1918 }],
    ["16:9", { largeur: 1920, hauteur: 1080 }],
    ["video/quicktime", { mime: "video/quicktime" as unknown as "video/mp4" }],
  ])("refus : %s", (_nom, p) => {
    expect(raisonsVideoEpingle(video(p)).length).toBeGreaterThan(0);
  });
});

describe("V1c · mediasDemandes Pinterest", () => {
  it("vidéo conforme acceptée : un seul média de type vidéo", () => {
    expect(mediasDemandes(demandeVideo())).toEqual([{ type: "video", url: base.fichierCle }]);
  });
  it.each([
    ["3 s", { dureeSec: 3 }],
    ["301 s", { dureeSec: 301 }],
    ["1 073 741 825 octets", { taille: 1_073_741_825 }],
    ["1 079 px", { largeur: 1079, hauteur: 1918 }],
    ["16:9", { largeur: 1920, hauteur: 1080 }],
    ["video/quicktime", { mime: "video/quicktime" as unknown as "video/mp4" }],
  ])("vidéo refusée : %s", (_nom, p) => {
    expect(() => mediasDemandes(demandeVideo({ videoEpingle: video(p) }))).toThrow(/Rien n'a été envoyé/);
  });
  it("vidéo refusée si le format n'est pas 9:16", () => {
    expect(() => mediasDemandes(demandeVideo({ format: "16:9" }))).toThrow(/9:16/);
  });
  it("image + vidéo refusées", () => {
    const d = demandeVideo({ images: [{ url: "https://exemple.test/a.png", texteAlternatif: "Une photo d'exemple" }] });
    expect(() => mediasDemandes(d)).toThrow(/pas les deux/);
  });
  it("vidéo sans videoEpingle refusée", () => {
    const d = demandeVideo();
    delete d.videoEpingle;
    expect(() => mediasDemandes(d)).toThrow(/mesures/);
  });
  it("plusieurs images toujours refusées", () => {
    const im = { url: "https://exemple.test/a.png", texteAlternatif: "Une photo d'exemple" };
    expect(() => mediasDemandes({ ...demandeImage(), images: [im, im] })).toThrow(/exactement un média/);
  });
});

describe("V1c · corps Zernio", () => {
  it("corps vidéo : type video, aucun champ de couverture", () => {
    const corps = corpsPostZernio(demandeVideo(), OPTIONS);
    expect(corps.mediaItems).toEqual([{ type: "video", url: base.fichierCle }]);
    const texte = JSON.stringify(corps);
    expect(texte).not.toContain("coverImageUrl");
    expect(texte).not.toContain("coverImageKeyFrameTime");
    expect(corps.platforms[0].platformSpecificData).toEqual({ boardId: "111", title: "Titre d'exemple", link: "https://exemple.fr/page" });
  });
  it("corps vidéo : un refus de vidéo remonte aussi par corpsPostZernio", () => {
    expect(() => corpsPostZernio(demandeVideo({ videoEpingle: video({ dureeSec: 3 }) }), OPTIONS)).toThrow(/Rien n'a été envoyé/);
  });
  it("non-régression : l'épingle image donne exactement le même corps qu'avant", () => {
    expect(corpsPostZernio(demandeImage(), OPTIONS)).toEqual({
      content: "Description d'exemple",
      isDraft: true,
      scheduledFor: "2026-12-05T10:00:00Z",
      timezone: "Europe/Paris",
      platforms: [{ platform: "pinterest", accountId: "compte-pin", platformSpecificData: { boardId: "111", title: "Titre d'exemple", link: "https://exemple.fr/page" } }],
      mediaItems: [{ type: "image", url: "https://exemple.test/a.png", altText: "Une photo d'exemple" }],
      metadata: { origine: "studio", studioCle: "c".repeat(64) },
    });
  });
  it("une image seule sans vidéo reste une épingle image", () => {
    expect(mediasDemandes(demandeImage())).toEqual([{ type: "image", url: "https://exemple.test/a.png", altText: "Une photo d'exemple" }]);
  });
});
