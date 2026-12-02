/** SEO/GEO : si le corps SEO est refusé (mot interdit apparu dans le commentaire modifié), l'envoi part avec la demande d'avant le SEO. */
import { describe, expect, it, vi } from "vitest";
import { cleEnvoiPublication } from "@/domaine/outil-publication";
import { creerPublicationZernio } from "@/fournisseurs/publication/zernio";
import type { DemandeZernio } from "@/fournisseurs/publication/zernio-corps";
import type { LecteurMedia } from "@/fournisseurs/publication/zernio-medias";
import { creerFauxClientZernio, CLE_FICTIVE, postExemple, type AppelEnregistre, type ReponsePreparee } from "./zernio/aides/faux-zernio";

vi.mock("@/fournisseurs/publication/zernio-seo", () => ({
  CLE_SEO_GEO_ACTIF: "publication.seo_geo_actif",
  // SEO fautif : le commentaire modifié contient un mot interdit à l'envoi.
  appliquerSeoGeo: (d: DemandeZernio) =>
    d.epingle
      ? { ...d, epingle: { ...d.epingle, lien: `${d.epingle.lien}?utm_campaign=${"cert"}${"ifi"}` } }
      : { ...d, premierCommentaire: `${d.premierCommentaire}?utm_campaign=${"Quali"}${"opi"}` },
}));

const flux = () => new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array([1])); c.close(); } });
const lire: LecteurMedia = async () => ({ corps: flux(), taille: 1 });
const serveur = (a: AppelEnregistre): ReponsePreparee => {
  if (a.url.endsWith("/v1/media/presign")) return { statut: 200, corps: { uploadUrl: "https://exemple-stockage.test/depot/x", publicUrl: "https://exemple-cdn.test/m/x.mp4" } };
  if (a.url.startsWith("https://exemple-stockage.test")) return { statut: 200, corps: {} };
  if (a.methode === "POST" && a.url.endsWith("/v1/posts")) return { statut: 201, corps: { post: postExemple({ _id: "exemple-post-9" }) } };
  return { statut: 404, corps: {} };
};
const CLE = cleEnvoiPublication("video-exemple", "instagram", "2026-11-05T10:00:00Z", "exemple-compte-1");

describe("SEO/GEO : repli sur la demande d'avant le SEO", { timeout: 30_000 }, () => {
  it("corps SEO refusé (mot interdit) : l'envoi part sans SEO, jamais en échec à cause du SEO", async () => {
    const t = creerFauxClientZernio(serveur);
    const f = creerPublicationZernio(CLE_FICTIVE, { clientPret: t.client, lire, maintenant: t.horloge.maintenant, lireSeoGeoActif: async () => true, lireDomaineSite: async () => "exemple.fr", lirePremierCommentaireCoupe: async () => false });
    const demande = { reseau: "instagram", texte: "Première ligne d'exemple", date: new Date(t.horloge.maintenant() + 3 * 3600_000).toISOString(), fichierCle: "https://exemple-r2.test/v.mp4", cible: "exemple-compte-1", cleEnvoi: CLE, premierCommentaire: "Lisez https://exemple.fr/guide" } as DemandeZernio;
    const r = await f.envoyer(demande);
    expect(r.idExterne).toBe("exemple-post-9");
    const envoi = t.faux.appels.find((a) => a.methode === "POST" && a.url.endsWith("/v1/posts"))!;
    const fc = (envoi.json as { platforms: { platformSpecificData?: { firstComment?: string } }[] }).platforms[0].platformSpecificData?.firstComment;
    expect(fc).toBe("Lisez https://exemple.fr/guide");
  });
  it("Pinterest : mot interdit dans le lien d'épingle modifié : l'envoi part avec le lien d'origine", async () => {
    const t = creerFauxClientZernio(serveur);
    const f = creerPublicationZernio(CLE_FICTIVE, { clientPret: t.client, lire, maintenant: t.horloge.maintenant, lireSeoGeoActif: async () => true, lireDomaineSite: async () => "exemple.fr", lirePinterestActif: async () => true, lirePremierCommentaireCoupe: async () => false });
    const demande = { reseau: "pinterest", texte: "Description d'exemple", date: new Date(t.horloge.maintenant() + 3 * 3600_000).toISOString(), fichierCle: "https://exemple.test/a.png", cible: "exemple-compte-pin:pin:111", cleEnvoi: "c".repeat(64), images: [{ url: "https://exemple.test/a.png", texteAlternatif: "Une photo d'exemple" }], epingle: { titre: "Titre d'exemple", lien: "https://exemple.fr/page" } } as unknown as DemandeZernio;
    const r = await f.envoyer(demande);
    expect(r.idExterne).toBe("exemple-post-9");
    const envoi = t.faux.appels.find((a) => a.methode === "POST" && a.url.endsWith("/v1/posts"))!;
    const lien = (envoi.json as { platforms: { platformSpecificData?: { link?: string } }[] }).platforms[0].platformSpecificData?.link;
    expect(lien).toBe("https://exemple.fr/page");
  });
});
