/** SEO/GEO dans le fournisseur Zernio : faux client capturant le corps de création. Aucun appel réel. */
import { describe, expect, it } from "vitest";
import { cleEnvoiPublication } from "@/domaine/outil-publication";
import { creerPublicationZernio } from "@/fournisseurs/publication/zernio";
import type { DemandeZernio } from "@/fournisseurs/publication/zernio-corps";
import type { LecteurMedia } from "@/fournisseurs/publication/zernio-medias";
import { creerFauxClientZernio, CLE_FICTIVE, postExemple, type AppelEnregistre, type ReponsePreparee } from "./zernio/aides/faux-zernio";

const flux = () => new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array([1])); c.close(); } });
const lire: LecteurMedia = async () => ({ corps: flux(), taille: 1 });
const serveur = (a: AppelEnregistre): ReponsePreparee => {
  if (a.url.endsWith("/v1/media/presign")) return { statut: 200, corps: { uploadUrl: "https://exemple-stockage.test/depot/x", publicUrl: "https://exemple-cdn.test/m/x.mp4" } };
  if (a.url.startsWith("https://exemple-stockage.test")) return { statut: 200, corps: {} };
  if (a.methode === "POST" && a.url.endsWith("/v1/posts")) return { statut: 201, corps: { post: postExemple({ _id: "exemple-post-9" }) } };
  return { statut: 404, corps: {} };
};
type Spec = { link?: string; title?: string; firstComment?: string };
const spec = (c: unknown) => (c as { platforms: { platformSpecificData?: Spec }[] }).platforms[0].platformSpecificData ?? {};

const CLE_IG = cleEnvoiPublication("video-exemple", "instagram", "2026-11-05T10:00:00Z", "exemple-compte-1");
const CLE_PIN = "c".repeat(64);
const pinterest = (): DemandeZernio => ({ reseau: "pinterest", texte: "Description d'exemple", date: "", fichierCle: "https://exemple.test/a.png", cible: "exemple-compte-pin:pin:111", cleEnvoi: CLE_PIN, images: [{ url: "https://exemple.test/a.png", texteAlternatif: "Une photo d'exemple" }], epingle: { titre: "Titre d'exemple", lien: "https://exemple.fr/page" } }) as unknown as DemandeZernio;
const instagram = (r: Partial<DemandeZernio> = {}): DemandeZernio => ({ reseau: "instagram", texte: "Première ligne d'exemple", date: "", fichierCle: "https://exemple-r2.test/v.mp4", cible: "exemple-compte-1", cleEnvoi: CLE_IG, premierCommentaire: "Lisez https://exemple.fr/guide", ...r }) as DemandeZernio;

async function lancer(demande: DemandeZernio, o: { seo?: () => Promise<unknown>; coupe?: boolean; domaine?: () => Promise<unknown> } = {}) {
  const t = creerFauxClientZernio(serveur);
  const f = creerPublicationZernio(CLE_FICTIVE, {
    clientPret: t.client, lire, maintenant: t.horloge.maintenant,
    lirePinterestActif: async () => true, lireDomaineSite: o.domaine ?? (async () => "exemple.fr"),
    lirePremierCommentaireCoupe: async () => o.coupe === true,
    ...(o.seo ? { lireSeoGeoActif: o.seo } : {}),
  });
  await f.envoyer({ ...demande, date: new Date(t.horloge.maintenant() + 3 * 3600_000).toISOString() });
  const envoi = t.faux.appels.find((a) => a.methode === "POST" && a.url.endsWith("/v1/posts"))!;
  return { json: envoi.json as { content: string }, entetes: envoi.entetes };
}

describe("SEO/GEO dans le fournisseur", { timeout: 30_000 }, () => {
  it("éteint (absent, faux ou autre que true) : corps identique à aujourd'hui", async () => {
    const sans = await lancer(pinterest());
    const faux = await lancer(pinterest(), { seo: async () => false });
    const texte = await lancer(pinterest(), { seo: async () => "true" });
    expect(faux.json).toEqual(sans.json);
    expect(texte.json).toEqual(sans.json);
    expect(spec(sans.json).link).toBe("https://exemple.fr/page");
  });
  it("allumé, Pinterest : lien avec UTM, titre et texte inchangés", async () => {
    const e = await lancer(pinterest(), { seo: async () => true });
    expect(spec(e.json).link).toContain("utm_source=pinterest&utm_medium=social");
    expect(spec(e.json).title).toBe("Titre d'exemple");
    expect(e.json.content).toBe("Description d'exemple");
  });
  it("allumé + « Premier commentaire » coupé : pas de firstComment", async () => {
    const e = await lancer(instagram(), { seo: async () => true, coupe: true });
    expect(spec(e.json).firstComment).toBeUndefined();
  });
  it("allumé, commentaire écrit : UTM sur le lien du site", async () => {
    const e = await lancer(instagram(), { seo: async () => true });
    expect(spec(e.json).firstComment).toMatch(/^Lisez https:\/\/exemple\.fr\/guide\?utm_source=instagram&utm_medium=social/);
  });
  it("story Instagram : pas de firstComment", async () => {
    const e = await lancer(instagram({ story: true, format: "9:16", dureeSec: 15 }), { seo: async () => true });
    expect(spec(e.json).firstComment).toBeUndefined();
  });
  it("Idempotency-Key identique allumé / éteint", async () => {
    const a = await lancer(pinterest(), { seo: async () => true });
    const b = await lancer(pinterest(), { seo: async () => false });
    expect(a.entetes["Idempotency-Key"]).toBeTruthy();
    expect(a.entetes["Idempotency-Key"]).toBe(b.entetes["Idempotency-Key"]);
  });
  it("lecture du réglage en erreur : éteint", async () => {
    const ref = await lancer(pinterest());
    const e = await lancer(pinterest(), { seo: async () => { throw new Error("base illisible"); } });
    expect(e.json).toEqual(ref.json);
  });
  it("interrupteur qui ne répond jamais : envoi en moins de 1,5 s, même corps", async () => {
    const ref = await lancer(pinterest());
    const debut = Date.now();
    const e = await lancer(pinterest(), { seo: () => new Promise(() => undefined) });
    expect(Date.now() - debut).toBeLessThan(1500);
    expect(e.json).toEqual(ref.json);
  });
  it("allumé mais domaine lent ou illisible : l'envoi part sans SEO (Instagram ne lit pas le domaine pour lui-même)", async () => {
    const ref = await lancer(instagram());
    for (const domaine of [() => new Promise<unknown>(() => undefined), async () => { throw new Error("illisible"); }]) {
      const e = await lancer(instagram(), { seo: async () => true, domaine });
      expect(spec(e.json).firstComment).toBe("Lisez https://exemple.fr/guide");
      expect(e.json).toEqual(ref.json);
    }
  });
  it("story : corps identique allumé et éteint", async () => {
    const s = () => instagram({ story: true, format: "9:16", dureeSec: 15 });
    const eteint = await lancer(s(), { seo: async () => false });
    const allume = await lancer(s(), { seo: async () => true });
    expect(allume.json).toEqual(eteint.json);
  });
  it("éteint, Instagram : le domaine n'est jamais lu ; allumé : lu une fois", async () => {
    let lectures = 0;
    const domaine = async () => { lectures++; return "exemple.fr"; };
    await lancer(instagram(), { seo: async () => false, domaine });
    expect(lectures).toBe(0);
    await lancer(instagram(), { seo: async () => true, domaine });
    expect(lectures).toBe(1);
  });
  it("éteint, Pinterest : domaine lent (> 500 ms) attendu sans borne, le lien est gardé", async () => {
    const lent = () => new Promise<unknown>((r) => setTimeout(() => r("exemple.fr"), 700));
    const e = await lancer(pinterest(), { domaine: lent });
    expect(spec(e.json).link).toBe("https://exemple.fr/page");
  });
});
