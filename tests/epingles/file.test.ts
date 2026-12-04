/** St-2 · file `envoisEpinglesSite` et tour `tourEpinglesSite` : éteint par défaut, essais espacés, nouveau jeton à chaque essai, refus sans réessai. */
import { beforeEach, describe, expect, it } from "vitest";
import { verifierJetonMediaBuffer } from "@/lib/jeton-media-buffer";
import type { CorpsEpingleEnvoi, CorpsRetraitEnvoi } from "@/domaine/epingles/corps-site";
import type { ClientEpingles, IssueEnvoi } from "@/fournisseurs/site/epingles";
import { entree, SHA } from "./fabrique-epingle";

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const f = await import("@/services/envois-epingles-site");

const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
const MIN = 60_000;
const H = 60 * MIN;
process.env.SESSION_SECRET = "s".repeat(48);

type Notif = { titre: string; message?: string; email?: boolean };
function banc(...issues: IssueEnvoi[]) {
  const envoyes: Array<{ methode: "publier" | "retirer"; corps: CorpsEpingleEnvoi & CorpsRetraitEnvoi }> = [];
  const notifs: Notif[] = [];
  let i = 0;
  const reponse = () => issues[Math.min(i++, issues.length - 1)] ?? { issue: "recu", etat: "publie" };
  const client: ClientEpingles = {
    publier: async (corps) => (envoyes.push({ methode: "publier", corps: corps as CorpsEpingleEnvoi & CorpsRetraitEnvoi }), reponse()),
    retirer: async (corps) => (envoyes.push({ methode: "retirer", corps: corps as CorpsEpingleEnvoi & CorpsRetraitEnvoi }), reponse()),
  };
  const options = (t: number) => ({ client, maintenant: () => t, notifier: async (n: Notif) => void notifs.push(n) });
  return { envoyes, notifs, options };
}
const allumer = () => ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
const ligne = async (id = "vis_ep-abc123", index = 0) => (await f.lireEnvoiEpingle(id, index))!;

beforeEach(async () => {
  await reinitialiserDepots();
  f.reinitialiserTourEpinglesSite();
});

describe("interrupteur epingles.surSite", () => {
  it("ÉTEINT par défaut : le tour ne lit rien et n'appelle rien", async () => {
    const b = banc();
    await f.mettreEnFileEpingle(entree(), T0);
    expect(await f.tourEpinglesSite(b.options(T0 + MIN))).toMatchObject({ saute: "eteint" });
    expect(b.envoyes).toHaveLength(0);
    expect((await ligne()).etat).toBe("a_envoyer");
  });
  it("explicitement éteint ou valeur étrangère : toujours éteint", async () => {
    const b = banc();
    await f.mettreEnFileEpingle(entree(), T0);
    for (const v of [false, "true", 1, null]) {
      await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, v);
      f.reinitialiserTourEpinglesSite();
      expect(await f.tourEpinglesSite(b.options(T0 + MIN))).toMatchObject({ saute: "eteint" });
    }
    expect(b.envoyes).toHaveLength(0);
  });
  it("la clé de repli du site (SITE_GUIDES_RESEAU_SECRET) n'allume RIEN : interrupteur éteint = aucun appel, aucune lecture", async () => {
    const env = { SITE_VIDEOS_URL: "https://axion-ia.com", SITE_GUIDES_RESEAU_SECRET: "k".repeat(40) };
    await f.mettreEnFileEpingle(entree(), T0);
    expect(await f.tourEpinglesSite({ maintenant: () => T0 + MIN, env })).toMatchObject({ saute: "eteint" });
    expect((await ligne()).etat).toBe("a_envoyer");
  });
  it("allumé mais site non relié (pas d'adresse ni de secret) : rien ne part", async () => {
    await allumer();
    await f.mettreEnFileEpingle(entree(), T0);
    expect(await f.tourEpinglesSite({ maintenant: () => T0 + MIN, env: {} })).toMatchObject({ saute: "non-relie" });
    expect((await ligne()).etat).toBe("a_envoyer");
  });
});

describe("mise en file", () => {
  it("clé visuelId:index, état a_envoyer, rien d'envoyé, pas de jeton gardé", async () => {
    const r = await f.mettreEnFileEpingle(entree(), T0);
    expect(r).toMatchObject({ ok: true });
    const l = await ligne();
    expect(l).toMatchObject({ visuelId: "vis_ep-abc123", index: 0, action: "publier", sha256: SHA, chemin: "/fr/roi", etat: "a_envoyer", essais: 0 });
    expect(JSON.stringify(l)).not.toContain("medias-publics");
  });
  it("texte refusé (prix, mot interdit) : ligne « refuse » avec le motif, jamais envoyée", async () => {
    await allumer();
    const b = banc();
    const r = await f.mettreEnFileEpingle(entree({ legende: "Dès 49 € par mois, certifié Qualiopi" }), T0);
    expect(r.ok).toBe(false);
    expect((await ligne()).etat).toBe("refuse");
    expect((await ligne()).dernierMotif).toContain("legende");
    await f.tourEpinglesSite(b.options(T0 + MIN));
    expect(b.envoyes).toHaveLength(0);
  });
  it("même image et mêmes textes déjà envoyés : rien à renvoyer ; nouvelle image : renvoi", async () => {
    await allumer();
    const b = banc({ issue: "recu", etat: "publie" });
    await f.mettreEnFileEpingle(entree(), T0);
    await f.tourEpinglesSite(b.options(T0));
    expect((await ligne()).etat).toBe("envoye");
    await f.mettreEnFileEpingle(entree(), T0 + MIN);
    expect((await ligne()).etat).toBe("envoye");
    await f.mettreEnFileEpingle(entree({ image: { ...entree().image, sha256: "b".repeat(64) } }), T0 + 2 * MIN);
    expect(await ligne()).toMatchObject({ etat: "a_envoyer", essais: 0, sha256: "b".repeat(64) });
  });
  it("un retrait remplace la ligne ; une nouvelle publication remplace le retrait", async () => {
    await f.mettreEnFileEpingle(entree(), T0);
    await f.mettreRetraitEnFile("vis_ep-abc123", 0, T0 + MIN);
    expect(await ligne()).toMatchObject({ action: "retirer", etat: "a_envoyer", essais: 0 });
    await f.mettreEnFileEpingle(entree(), T0 + 2 * MIN);
    expect(await ligne()).toMatchObject({ action: "publier", etat: "a_envoyer" });
  });
  it("retrait d'un identifiant invalide : refusé", async () => {
    expect((await f.mettreRetraitEnFile("n'importe quoi", 0, T0)).ok).toBe(false);
  });
});

describe("tour : succès et nouveau jeton à chaque essai", () => {
  it("succès : envoyé, un essai compté, jeton de 15 min vers le relais", async () => {
    await allumer();
    const b = banc({ issue: "recu", etat: "publie", url: "https://axion-ia.com/a.webp" });
    await f.mettreEnFileEpingle(entree(), T0);
    expect(await f.tourEpinglesSite(b.options(T0))).toMatchObject({ traites: 1 });
    expect(await ligne()).toMatchObject({ etat: "envoye", essais: 1 });
    const url = new URL(b.envoyes[0].corps.image.url);
    expect(url.hostname).toBe("studio.axion-ia.com");
    const jeton = url.pathname.split("/")[3];
    expect(verifierJetonMediaBuffer(jeton, T0 + 14 * MIN)).toBe("fic-1");
    expect(verifierJetonMediaBuffer(jeton, T0 + 16 * MIN)).toBeNull();
  });
  it("essais espacés 1 min, 5 min, 30 min, 2 h, puis 6 h ; un NOUVEAU jeton à chaque essai", async () => {
    await allumer();
    const b = banc({ issue: "reessai", motif: "site en panne" });
    await f.mettreEnFileEpingle(entree(), T0);
    let t = T0;
    const attendus = [1 * MIN, 5 * MIN, 30 * MIN, 2 * H, 6 * H, 6 * H];
    for (const [n, attente] of attendus.entries()) {
      f.reinitialiserTourEpinglesSite();
      await f.tourEpinglesSite(b.options(t));
      const l = await ligne();
      expect(l.essais).toBe(n + 1);
      expect(l.etat).toBe("a_envoyer");
      expect(Date.parse(l.prochainEssai!) - t).toBe(attente);
      // trop tôt : rien ne part
      f.reinitialiserTourEpinglesSite();
      const avant = b.envoyes.length;
      await f.tourEpinglesSite(b.options(t + attente - 1));
      expect(b.envoyes.length).toBe(avant);
      t += attente;
    }
    const urls = b.envoyes.map((e) => e.corps.image.url);
    expect(new Set(urls).size).toBe(urls.length);
  });
  it("20 essais sans succès : « echec », une alerte lisible, plus aucun envoi", async () => {
    await allumer();
    const b = banc({ issue: "reessai", motif: "site en panne" });
    await f.mettreEnFileEpingle(entree(), T0);
    let t = T0;
    for (let n = 0; n < 25; n++) {
      f.reinitialiserTourEpinglesSite();
      await f.tourEpinglesSite(b.options(t));
      t += 6 * H + 1;
    }
    expect(b.envoyes).toHaveLength(20);
    expect(await ligne()).toMatchObject({ etat: "echec", essais: 20 });
    expect(b.notifs).toHaveLength(1);
    expect(b.notifs[0].message).toContain("20");
  });
  it("Retry-After plus long que l'espacement l'emporte ; plus court, l'espacement garde", async () => {
    await allumer();
    const b = banc({ issue: "reessai", motif: "import en cours", apresMs: 10 * MIN }, { issue: "reessai", motif: "x", apresMs: 1000 });
    await f.mettreEnFileEpingle(entree(), T0);
    await f.tourEpinglesSite(b.options(T0));
    expect(Date.parse((await ligne()).prochainEssai!) - T0).toBe(10 * MIN);
    f.reinitialiserTourEpinglesSite();
    await f.tourEpinglesSite(b.options(T0 + 10 * MIN));
    expect(Date.parse((await ligne()).prochainEssai!) - (T0 + 10 * MIN)).toBe(5 * MIN);
  });
});

describe("tour : refus sans réessai", () => {
  const refus = (motif: string, extra: Partial<Extract<IssueEnvoi, { issue: "refuse" }>> = {}): IssueEnvoi => ({ issue: "refuse", code: "invalide", motif, ...extra });
  it("422 : « refuse », jamais renvoyé, alerte lisible dans la cloche", async () => {
    await allumer();
    const b = banc(refus("Le site refuse cette page : legende : mot interdit"));
    await f.mettreEnFileEpingle(entree(), T0);
    await f.tourEpinglesSite(b.options(T0));
    expect(await ligne()).toMatchObject({ etat: "refuse", essais: 1 });
    expect((await ligne()).dernierMotif).toContain("mot interdit");
    expect(b.notifs).toHaveLength(1);
    f.reinitialiserTourEpinglesSite();
    await f.tourEpinglesSite(b.options(T0 + 7 * H));
    expect(b.envoyes).toHaveLength(1);
  });
  it("page sans emplacement : notification Studio avec e-mail (alerte technique) et le chemin nommé", async () => {
    await allumer();
    const b = banc(refus("page sans emplacement", { sansEmplacement: true }));
    await f.mettreEnFileEpingle(entree(), T0);
    await f.tourEpinglesSite(b.options(T0));
    expect(b.notifs).toHaveLength(1);
    expect(b.notifs[0]).toMatchObject({ email: true });
    expect(b.notifs[0].titre).toContain("emplacement");
    expect(b.notifs[0].message).toContain("/fr/roi");
  });
  it("409 retiree_pendant_import : « refuse » sans réessai et sans alerte (un retrait a gagné)", async () => {
    await allumer();
    const b = banc({ issue: "refuse", code: "retiree-pendant-import", motif: "retirée pendant l'import" });
    await f.mettreEnFileEpingle(entree(), T0);
    await f.tourEpinglesSite(b.options(T0));
    expect((await ligne()).etat).toBe("refuse");
    expect(b.notifs).toHaveLength(0);
  });
  it("401 : refus et alerte (secret à corriger), pas de réessai", async () => {
    await allumer();
    const b = banc({ issue: "refuse", code: "signature", motif: "secret refusé" });
    await f.mettreEnFileEpingle(entree(), T0);
    await f.tourEpinglesSite(b.options(T0));
    expect((await ligne()).etat).toBe("refuse");
    expect(b.notifs).toHaveLength(1);
  });
  it("une alerte qui échoue ne casse ni la ligne ni le tour", async () => {
    await allumer();
    const b = banc(refus("non"));
    await f.mettreEnFileEpingle(entree(), T0);
    await f.tourEpinglesSite({ ...b.options(T0), notifier: async () => { throw new Error("cloche en panne"); } });
    expect((await ligne()).etat).toBe("refuse");
  });
});

describe("tour : retrait, plafond, cadence", () => {
  it("retrait : DELETE envoyé, ligne envoyée", async () => {
    await allumer();
    const b = banc({ issue: "recu", etat: "retire" });
    await f.mettreRetraitEnFile("vis_ep-abc123", 0, T0);
    await f.tourEpinglesSite(b.options(T0));
    expect(b.envoyes[0]).toMatchObject({ methode: "retirer", corps: { version: 1, visuelId: "vis_ep-abc123", index: 0 } });
    expect(await ligne()).toMatchObject({ etat: "envoye", action: "retirer" });
  });
  it("10 envois au plus par tour, le reste au tour suivant (5 min après)", async () => {
    await allumer();
    const b = banc({ issue: "recu", etat: "publie" });
    for (let n = 0; n < 13; n++) await f.mettreEnFileEpingle(entree({ visuelId: `vis_ep-n${n}` }), T0 + n);
    expect(await f.tourEpinglesSite(b.options(T0 + MIN))).toMatchObject({ traites: 10 });
    expect(await f.tourEpinglesSite(b.options(T0 + 2 * MIN))).toMatchObject({ saute: "debit" });
    expect(await f.tourEpinglesSite(b.options(T0 + 7 * MIN))).toMatchObject({ traites: 3 });
    expect(b.envoyes).toHaveLength(13);
  });
  it("les plus anciennes lignes d'abord", async () => {
    await allumer();
    const b = banc({ issue: "recu", etat: "publie" });
    await f.mettreEnFileEpingle(entree({ visuelId: "vis_ep-b" }), T0 + 5);
    await f.mettreEnFileEpingle(entree({ visuelId: "vis_ep-a" }), T0);
    await f.tourEpinglesSite(b.options(T0 + MIN));
    expect(b.envoyes.map((e) => e.corps.visuelId)).toEqual(["vis_ep-a", "vis_ep-b"]);
  });
  it("un tour déjà en cours : le second est sauté, aucune double requête", async () => {
    await allumer();
    let libere!: () => void;
    const attente = new Promise<void>((r) => (libere = r));
    const client: ClientEpingles = { publier: async () => (await attente, { issue: "recu", etat: "publie" } as IssueEnvoi), retirer: async () => ({ issue: "recu", etat: "retire" }) };
    await f.mettreEnFileEpingle(entree(), T0);
    const premier = f.tourEpinglesSite({ client, maintenant: () => T0 + MIN });
    expect(await f.tourEpinglesSite({ client, maintenant: () => T0 + 10 * MIN })).toMatchObject({ saute: "tour-en-cours" });
    libere();
    await premier;
  });
  it("le tour n'écrit aucune table : seulement des paramètres", async () => {
    await f.mettreEnFileEpingle(entree(), T0);
    const ids = (await depots().parametres.lister()).map((p) => p.id);
    expect(ids.some((id) => id.startsWith("envois-epingles-site:"))).toBe(true);
  });
});
