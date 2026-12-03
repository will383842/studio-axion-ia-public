/**
 * C7 · Story Instagram envoyée en BROUILLON, premier commentaire prévu. Client simulé : aucun appel réseau réel.
 * Zernio n'affiche pas la légende d'une story et n'a pas de premier commentaire pour elle : le corps ne le porte jamais,
 * et le Studio le dit (« à la main ») au lieu d'annoncer « transmis ».
 */
import { describe, expect, it } from "vitest";
import { cleEnvoiPublication } from "@/domaine/outil-publication";
import { creerPublicationZernio } from "@/fournisseurs/publication/zernio";
import type { LecteurMedia } from "@/fournisseurs/publication/zernio-medias";
import type { DemandeZernio } from "@/fournisseurs/publication/zernio-corps";
import { creerFauxClientZernio, CLE_FICTIVE, postExemple, type AppelEnregistre, type ReponsePreparee } from "./aides/faux-zernio";

const CLE = cleEnvoiPublication("video-exemple", "instagram", "2026-11-05T10:00:00Z", "story");
const flux = () => new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array([1])); c.close(); } });
const lire: LecteurMedia = async () => ({ corps: flux(), taille: 1 });
const demande = (p: Partial<DemandeZernio> = {}): DemandeZernio => ({
  reseau: "instagram", texte: "Texte d'exemple", date: "2026-11-05T10:00:00Z", fichierCle: "https://exemple-r2.test/v.mp4",
  cible: "exemple-compte-1", cleEnvoi: CLE, mode: "brouillon", format: "9:16", dureeSec: 15, ...p,
});
const serveur = (a: AppelEnregistre): ReponsePreparee => {
  if (a.url.endsWith("/v1/media/presign")) return { statut: 200, corps: { uploadUrl: "https://exemple-stockage.test/depot/x", publicUrl: "https://exemple-cdn.test/m/x.mp4" } };
  if (a.url.startsWith("https://exemple-stockage.test")) return { statut: 200, corps: {} };
  if (a.methode === "POST" && a.url.endsWith("/v1/posts")) return { statut: 201, corps: { post: postExemple({ _id: "exemple-post-7" }) } };
  return { statut: 404, corps: {} };
};
const monter = () => {
  const t = creerFauxClientZernio(serveur);
  return { ...t, f: creerPublicationZernio(CLE_FICTIVE, { clientPret: t.client, lire, maintenant: t.horloge.maintenant }) };
};
const posts = (faux: { appels: AppelEnregistre[] }) => faux.appels.filter((a) => a.methode === "POST" && a.url.endsWith("/v1/posts"));

describe("C7 · story Instagram en brouillon", () => {
  it("corps exact : brouillon, contentType story, aucun firstComment, aucune publication immédiate", async () => {
    const { f, faux } = monter();
    await f.envoyer(demande({ story: true, premierCommentaire: "Voir le guide en lien" }));
    const [p] = posts(faux);
    expect(p.json).toEqual({
      content: "Texte d'exemple",
      isDraft: true,
      scheduledFor: "2026-11-05T10:00:00Z",
      timezone: "Europe/Paris",
      platforms: [{ platform: "instagram", accountId: "exemple-compte-1", platformSpecificData: { contentType: "story" } }],
      mediaItems: [{ type: "video", url: "https://exemple-cdn.test/m/x.mp4" }],
      metadata: { origine: "studio", studioCle: CLE },
    });
    expect(p.corps).not.toMatch(/firstComment|publishNow|shareToFeed/);
  });

  it("le Studio ne dit pas « transmis » : le premier commentaire d'une story est à poser à la main", async () => {
    const { f } = monter();
    const r = await f.envoyer(demande({ story: true, premierCommentaire: "Voir le guide en lien" }));
    expect(r).toEqual({ idExterne: "exemple-post-7", via: "zernio", statut: "brouillon", premierCommentaire: "a-la-main" });
  });

  it("story sans premier commentaire : rien n'est annoncé ; post ordinaire : toujours « transmis »", async () => {
    const { f } = monter();
    expect((await f.envoyer(demande({ story: true }))).premierCommentaire).toBeUndefined();
    const { f: g, faux } = monter();
    const r = await g.envoyer(demande({ premierCommentaire: "Voir le guide", cleEnvoi: cleEnvoiPublication("video-exemple", "instagram", "2026-11-05T10:00:00Z", "post") }));
    expect(r.premierCommentaire).toBe("transmis");
    expect(posts(faux)[0].json).toMatchObject({ platforms: [{ platformSpecificData: { firstComment: "Voir le guide" } }] });
  });
});
