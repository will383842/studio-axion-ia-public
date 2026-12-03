/**
 * L0-08 : promotion automatique des brouillons (D7-03). Faux serveur Zernio (faux fetch), dépôt en mémoire, notification
 * et états doublés : aucun appel réel, aucun interrupteur d'envoi ouvert par défaut. Données fictives, horloge fictive.
 */
import { describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "./helpers/next-mocks";
import type { Depot } from "@/domaine/depots";
import type { EnvoiPlanifie } from "@/domaine/envoi-planifie";
import { creerEnvoi, validerEnvoi } from "@/services/envois-planifies";
import {
  REGLAGE_ENVOI_CALENDRIER,
  promouvoirEnvoisPlanifies,
  type EtatsPromotion,
  type NotificationPromotion,
  type OptionsPromotionEnvois,
} from "@/services/promotion-envois";
import { creerFauxClientZernio, postExemple, type AppelEnregistre, type ReponsePreparee } from "./zernio/aides/faux-zernio";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const H = 3_600_000;
const MIN = 60_000;

function doublure(): Depot<EnvoiPlanifie> {
  const t = new Map<string, EnvoiPlanifie>();
  return {
    async lister(f) { return structuredClone([...t.values()].filter((e) => !f || f(e))); },
    async obtenir(id) { const e = t.get(id); return e ? structuredClone(e) : null; },
    async trouver(f) { const e = [...t.values()].find(f); return e ? structuredClone(e) : null; },
    async enregistrer(e) { t.set(e.id, structuredClone(e)); return structuredClone(e); },
    async modifier(id, p) { const a = t.get(id); if (!a) throw new Error("introuvable"); const s = { ...a, ...structuredClone(p) }; t.set(id, s); return structuredClone(s); },
    async supprimer(id) { return t.delete(id); },
    async compter(f) { return [...t.values()].filter((e) => !f || f(e)).length; },
  };
}

function etatsEnMemoire(): EtatsPromotion & { table: Map<string, string> } {
  const table = new Map<string, string>();
  return { table, async lire(cle) { return table.get(cle); }, async noter(cle, valeur) { table.set(cle, valeur); } };
}

/** Faux serveur Zernio avec mémoire : un brouillon par entrée, le PUT le programme (sauf `refusPut`). */
function fauxServeur(brouillons: { cle: string; id: string }[], options: { apresPutIncertain?: boolean } = {}) {
  const posts = new Map(brouillons.map((b) => [b.id, postExemple({ _id: b.id, metadata: { origine: "studio", studioCle: b.cle } })]));
  const reponse = (a: AppelEnregistre): ReponsePreparee => {
    const chemin = new URL(a.url).pathname.replace(/^\/api/, "");
    if (a.methode === "GET" && chemin === "/v1/posts") {
      const statut = new URL(a.url).searchParams.get("status");
      return { statut: 200, corps: { posts: [...posts.values()].filter((p) => p.status === statut) } };
    }
    const id = chemin.split("/").pop() as string;
    const p = posts.get(id);
    if (!p) return { statut: 404, corps: { error: "introuvable" } };
    if (a.methode === "PUT") {
      if (options.apresPutIncertain) return { statut: 200, corps: { post: p } }; // 200 mais le post reste brouillon
      const j = a.json as { scheduledFor: string };
      posts.set(id, { ...p, status: "scheduled", scheduledFor: j.scheduledFor });
      return { statut: 200, corps: { post: posts.get(id) } };
    }
    return { statut: 200, corps: { post: p } };
  };
  return { posts, reponse };
}

const NOW0 = Date.parse("2026-11-20T08:00:00Z");

async function monter(opts: {
  entrees?: { jour: string; heure?: string; valider?: boolean; videoId?: string; reseau?: string; consentementTiktok?: boolean; niveauConfidentialiteTiktok?: string }[];
  now?: number;
  envoi?: boolean;
  calendrier?: boolean;
  editoriale?: boolean | "absent";
  sansBrouillon?: boolean;
  apresPutIncertain?: boolean;
}) {
  const depot = doublure();
  const cles: string[] = [];
  let i = 0;
  for (const e of opts.entrees ?? []) {
    const env = await creerEnvoi(depot, { videoId: e.videoId ?? `vid-${++i}`, reseau: (e.reseau ?? "linkedin") as never, versionCreneau: 1, jour: e.jour, heure: e.heure }, "2026-01-01T00:00:00.000Z");
    if (e.consentementTiktok !== undefined || e.niveauConfidentialiteTiktok !== undefined) await depot.modifier(env.id, { consentementTiktok: e.consentementTiktok, niveauConfidentialiteTiktok: e.niveauConfidentialiteTiktok });
    if (e.valider !== false) await validerEnvoi(depot, env.id, "le fondateur", "2026-01-02T00:00:00.000Z");
    cles.push(env.id);
  }
  const serveur = fauxServeur(opts.sansBrouillon ? [] : cles.map((c, k) => ({ cle: c, id: `exemple-post-${k + 1}` })), { apresPutIncertain: opts.apresPutIncertain });
  const { client, faux, horloge } = creerFauxClientZernio(serveur.reponse);
  const t0 = opts.now ?? NOW0;
  horloge.avancer(t0 - horloge.maintenant());
  const notifications: NotificationPromotion[] = [];
  const etats = etatsEnMemoire();
  const options: OptionsPromotionEnvois = {
    depot,
    client,
    reglages: { envoiAutorise: async () => opts.envoi ?? true, envoiCalendrierAutorise: async () => opts.calendrier ?? true, ...(opts.editoriale === "absent" ? {} : { editorialeActive: async () => opts.editoriale !== false }) },
    maintenant: horloge.maintenant,
    attendre: horloge.attendre,
    etats,
    notifier: async (n) => { notifications.push(n); },
  };
  const lancer = () => promouvoirEnvoisPlanifies(options);
  const puts = () => faux.appels.filter((a) => a.methode === "PUT");
  return { options, depot, cles, faux, horloge, notifications, etats, lancer, puts, serveur };
}

/** Jour et heure de Paris (hiver, UTC+1) pour un instant UTC donné : HH:MM = UTC + 1 h. */
const parisHiver = (ms: number): { jour: string; heure: string } => {
  const d = new Date(ms + H);
  return { jour: d.toISOString().slice(0, 10), heure: d.toISOString().slice(11, 16) };
};
const entreeA = (ms: number, extra: { valider?: boolean } = {}) => ({ ...parisHiver(ms), ...extra });

/** Entrée Pinterest alignée sur son brouillon Zernio (tableau « 111 ») : `lancer` promeut avec le tableau attendu. */
async function monterPinterest(ms: number) {
  const m = await monter({ entrees: [{ ...entreeA(ms), reseau: "pinterest" }] });
  const p = m.serveur.posts.get("exemple-post-1")!;
  m.serveur.posts.set("exemple-post-1", { ...p, platforms: [{ ...p.platforms![0], platform: "pinterest", platformSpecificData: { boardId: "111" } }] });
  return { ...m, lancer: () => promouvoirEnvoisPlanifies({ ...m.options, tableauAttendu: async () => "111" }) };
}

describe("L0-08 · promotion automatique", () => {
  it("brouillon à H-3 h : un PUT, puis programme ; deux exécutions : un seul PUT", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 3 * H)] });
    const r1 = await m.lancer();
    expect(m.puts()).toHaveLength(1);
    expect((m.puts()[0].json as { isDraft: boolean }).isDraft).toBe(false);
    expect(r1.lignes[0].etat).toBe("programme");
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("programme");
    const r2 = await m.lancer();
    expect(m.puts()).toHaveLength(1);
    expect(r2.lignes.every((l) => l.etat !== "programme")).toBe(true);
  });

  it("plus de 3 h avant : pas encore, aucun PUT ; 1 seconde de plus que 3 h : toujours pas", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 3 * H + 60_000)] });
    const r = await m.lancer();
    expect(m.puts()).toHaveLength(0);
    expect(r.lignes[0].etat).toBe("pas-encore");
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("valide");
  });

  it("à H-30 min et en dessous : a-reprogrammer, une notification (une seule), zéro PUT", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 30 * MIN), entreeA(NOW0 + 10 * MIN), entreeA(NOW0 - 5 * MIN)] });
    const r = await m.lancer();
    expect(r.lignes.map((l) => l.etat)).toEqual(["a-reprogrammer", "a-reprogrammer", "a-reprogrammer"]);
    expect(m.puts()).toHaveLength(0);
    expect(m.notifications).toHaveLength(3);
    await m.lancer();
    expect(m.notifications).toHaveLength(3); // pas de rappel à chaque tour
    expect(m.puts()).toHaveLength(0);
  });

  it("juste au-dessus de H-30 min (31 min) : promu", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 31 * MIN)] });
    expect((await m.lancer()).lignes[0].etat).toBe("programme");
    expect(m.puts()).toHaveLength(1);
  });

  // PARTIE 3 · fenêtre Pinterest : 7 jours au lieu de 3 h (les épingles sont créées jusqu'à 6 jours avant).
  it("une épingle Pinterest à 5 jours est promue (fenêtre de 7 jours)", async () => {
    const m = await monterPinterest(NOW0 + 5 * 24 * H);
    const r = await m.lancer();
    expect(r.lignes[0].etat).toBe("programme");
    expect(m.puts()).toHaveLength(1);
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("programme");
  });

  it("une épingle Pinterest à J+7 exact est encore promue (borne incluse), un seul PUT", async () => {
    const m = await monterPinterest(NOW0 + 7 * 24 * H);
    const r = await m.lancer();
    expect(r.lignes[0].etat).toBe("programme");
    expect(m.puts()).toHaveLength(1);
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("programme");
  });

  it.each([
    ["1 minute après J+7", 7 * 24 * H + MIN],
    ["J+8", 8 * 24 * H],
  ] as const)("une épingle Pinterest à %s reste « pas-encore » : zéro PUT, statut valide", async (_n, delta) => {
    const m = await monterPinterest(NOW0 + delta);
    const r = await m.lancer();
    expect(r.lignes[0].etat).toBe("pas-encore");
    expect(m.puts()).toHaveLength(0);
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("valide");
  });

  it.each(["tiktok", "instagram", "facebook"])("un post %s à 5 jours reste « pas-encore » (fenêtre de 3 h)", async (reseau) => {
    const m = await monter({ entrees: [{ ...entreeA(NOW0 + 5 * 24 * H), reseau, consentementTiktok: true, niveauConfidentialiteTiktok: "public" }] });
    const r = await m.lancer();
    expect(r.lignes[0].etat).toBe("pas-encore");
    expect(m.puts()).toHaveLength(0);
  });

  it("une épingle Pinterest à 30 min ou moins : « a-reprogrammer » comme avant, zéro PUT", async () => {
    const m = await monter({ entrees: [{ ...entreeA(NOW0 + 30 * MIN), reseau: "pinterest" }] });
    const r = await m.lancer();
    expect(r.lignes[0].etat).toBe("a-reprogrammer");
    expect(m.notifications).toHaveLength(1);
    expect(m.puts()).toHaveLength(0);
  });

  it("après a-verifier : zéro nouvel appel au tour suivant, même avec un nouveau client", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 2 * H)], apresPutIncertain: true });
    const r1 = await m.lancer();
    expect(r1.lignes[0].etat).toBe("a-verifier");
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("valide");
    const appelsAvant = m.faux.appels.length;
    const r2 = await m.lancer();
    expect(m.faux.appels.length).toBe(appelsAvant);
    expect(r2.lignes[0].etat).toBe("a-verifier");
    expect(m.puts()).toHaveLength(1);
  });

  it("un a-verifier arrête le lot : l'entrée suivante n'est pas promue", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 2 * H), entreeA(NOW0 + 2 * H + 5 * MIN)], apresPutIncertain: true });
    const r = await m.lancer();
    expect(r.lignes.map((l) => l.etat)).toEqual(["a-verifier", "arret"]);
    expect(m.puts()).toHaveLength(1);
  });

  it.each([
    ["envoi général fermé", { envoi: false, calendrier: true }],
    ["réglage du calendrier fermé", { envoi: true, calendrier: false }],
    ["les deux fermés", { envoi: false, calendrier: false }],
  ])("interrupteur coupé (%s) : zéro appel, zéro écriture", async (_n, reglages) => {
    const m = await monter({ entrees: [entreeA(NOW0 + 2 * H)], ...reglages });
    const r = await m.lancer();
    expect(m.faux.appels).toHaveLength(0);
    expect(r.refus).toBeTruthy();
    expect(r.lignes).toHaveLength(0);
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("valide");
    expect(m.notifications).toHaveLength(0);
    expect(m.etats.table.size).toBe(0);
  });

  it("un réglage illisible (lecture qui échoue) vaut fermé", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 2 * H)] });
    const r = await promouvoirEnvoisPlanifies({ ...m.options, reglages: { ...m.options.reglages, envoiAutorise: async () => { throw new Error("base illisible"); } } });
    expect(m.faux.appels).toHaveLength(0);
    expect(r.refus).toBeTruthy();
  });

  it("l'interrupteur coupé en cours de lot arrête avant le PUT suivant", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 2 * H), entreeA(NOW0 + 2 * H + 5 * MIN)] });
    let lectures = 0;
    const r = await promouvoirEnvoisPlanifies({ ...m.options, reglages: { ...m.options.reglages, envoiCalendrierAutorise: async () => ++lectures <= 2 } });
    expect(m.puts()).toHaveLength(1);
    expect(r.lignes.map((l) => l.etat)).toEqual(["programme", "arret"]);
  });

  it("entrée sans valideeLe : jamais promue (brouillon non validé à H-3 h : zéro PUT, zéro passage à programmé)", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 3 * H, { valider: false })] });
    const r = await m.lancer();
    expect(m.puts()).toHaveLength(0);
    expect(r.lignes[0].etat).toBe("non-valide");
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("brouillon");
    expect(m.faux.appels).toHaveLength(0);
  });

  it("statut valide mais valideeLe absent, illisible ou dans le futur : jamais promue", async () => {
    for (const valideeLe of [undefined, "pas-une-date", "2027-01-01T00:00:00.000Z", ""]) {
      const m = await monter({ entrees: [entreeA(NOW0 + 2 * H)] });
      await m.depot.modifier(m.cles[0], { valideeLe: valideeLe as string | undefined });
      const r = await m.lancer();
      expect(m.puts(), String(valideeLe)).toHaveLength(0);
      expect(r.lignes[0].etat).toBe("non-valide");
      expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("valide");
    }
  });

  it("les autres statuts (programme, confirme, a-envoyer, envoye, echec, annule) ne sont jamais touchés", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 2 * H)] });
    for (const statut of ["programme", "confirme", "a-envoyer", "envoye", "echec", "annule"] as const) {
      await m.depot.modifier(m.cles[0], { statut });
      await m.lancer();
      expect(m.faux.appels, statut).toHaveLength(0);
      expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe(statut);
    }
  });

  it("un ajout entre H-3 h et H-30 min est promu au premier tour", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 4 * H)] });
    const r0 = await m.lancer();
    expect(r0.lignes[0].etat).toBe("pas-encore");
    const ajout = await creerEnvoi(m.depot, { videoId: "vid-ajout", reseau: "linkedin", versionCreneau: 1, ...entreeA(NOW0 + 90 * MIN) }, "2026-11-20T07:59:00.000Z");
    await validerEnvoi(m.depot, ajout.id, "le fondateur", "2026-11-20T07:59:30.000Z");
    // le brouillon Zernio de l'ajout existe côté serveur
    m.serveur.posts.set("exemple-post-ajout", postExemple({ _id: "exemple-post-ajout", metadata: { origine: "studio", studioCle: ajout.id } }));
    const r1 = await m.lancer();
    expect(r1.lignes.find((l) => l.cle === ajout.id)?.etat).toBe("programme");
    expect(m.puts()).toHaveLength(1);
  });

  it("changement d'heure du 25/10/2026 : heure répétée = première occurrence (00:30 UTC)", async () => {
    const m = await monter({ entrees: [{ jour: "2026-10-25", heure: "02:30" }], now: Date.parse("2026-10-24T22:00:00Z") });
    expect((await m.lancer()).lignes[0].etat).toBe("programme");
    expect((m.puts()[0].json as { scheduledFor: string }).scheduledFor).toBe("2026-10-25T00:30:00Z");
  });

  it("25/10/2026 : à H-3 h exact de la première occurrence promu, une minute avant la fenêtre non", async () => {
    const t = Date.parse("2026-10-25T00:30:00Z");
    const a = await monter({ entrees: [{ jour: "2026-10-25", heure: "02:30" }], now: t - 3 * H });
    expect((await a.lancer()).lignes[0].etat).toBe("programme");
    const b = await monter({ entrees: [{ jour: "2026-10-25", heure: "02:30" }], now: t - 3 * H - MIN });
    expect((await b.lancer()).lignes[0].etat).toBe("pas-encore");
    const c = await monter({ entrees: [{ jour: "2026-10-25", heure: "02:30" }], now: t - 30 * MIN });
    expect((await c.lancer()).lignes[0].etat).toBe("a-reprogrammer");
  });

  it("changement d'heure du 28/03/2027 : heure inexistante 02:30 = 03:30 Paris (01:30 UTC)", async () => {
    const m = await monter({ entrees: [{ jour: "2027-03-28", heure: "02:30" }], now: Date.parse("2027-03-27T23:00:00Z") });
    expect((await m.lancer()).lignes[0].etat).toBe("programme");
    expect((m.puts()[0].json as { scheduledFor: string }).scheduledFor).toBe("2027-03-28T01:30:00Z");
    const tard = await monter({ entrees: [{ jour: "2027-03-28", heure: "02:30" }], now: Date.parse("2027-03-28T01:10:00Z") });
    expect((await tard.lancer()).lignes[0].etat).toBe("a-reprogrammer");
    expect(tard.puts()).toHaveLength(0);
  });

  it("jamais de promotion avec une date passée ou illisible, ni sans heure", async () => {
    const m = await monter({ entrees: [{ jour: "2026-11-19", heure: "09:00" }, { jour: "2026-11-21" }] });
    await m.depot.modifier(m.cles[1], { heure: undefined });
    const r = await m.lancer();
    expect(m.puts()).toHaveLength(0);
    expect(r.lignes.map((l) => l.etat)).toEqual(["a-reprogrammer", "refuse"]);
  });

  it("sans brouillon chez Zernio : aucun PUT, l'entrée reste valide", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 2 * H)], sansBrouillon: true });
    const r = await m.lancer();
    expect(r.lignes[0].etat).toBe("sans-brouillon");
    expect(m.puts()).toHaveLength(0);
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("valide");
  });

  it("aucune entrée à promouvoir : aucun appel réseau", async () => {
    const m = await monter({ entrees: [] });
    await m.lancer();
    expect(m.faux.appels).toHaveLength(0);
  });

  it("le nom du réglage d'envoi du calendrier est celui de L7-08", async () => {
    const Z = await import("@/services/zernio");
    expect(Z.PARAM_ENVOI_CALENDRIER).toBe("zernio.envoi_calendrier_autorise");
    expect(REGLAGE_ENVOI_CALENDRIER).toBe(Z.PARAM_ENVOI_CALENDRIER);
    expect(REGLAGE_ENVOI_CALENDRIER).not.toBe(Z.PARAM_ARRET_ZERNIO);
  });

  // CORRECTIF du 12/11/2026, 15 h 15 (1) : la promotion d'une entrée VALIDÉE reste permise pour LinkedIn, Facebook, Instagram ;
  // une entrée NON validée n'est jamais promue, quel que soit le réseau.
  it.each(["linkedin", "facebook", "instagram"])("entrée validée %s : promue (un PUT)", async (reseau) => {
    const m = await monter({ entrees: [{ ...entreeA(NOW0 + 2 * H), reseau }] });
    const r = await m.lancer();
    expect(r.lignes[0].etat).toBe("programme");
    expect(m.puts()).toHaveLength(1);
  });

  it.each(["linkedin", "facebook", "instagram", "tiktok"])("entrée non validée (brouillon) sur %s : jamais promue, zéro appel", async (reseau) => {
    const m = await monter({ entrees: [{ ...entreeA(NOW0 + 2 * H, { valider: false }), reseau, consentementTiktok: true, niveauConfidentialiteTiktok: "public" }] });
    const r = await m.lancer();
    expect(r.lignes[0].etat).toBe("non-valide");
    expect(m.faux.appels).toHaveLength(0);
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("brouillon");
  });

  it.each(["idée", "à valider", "à corriger", "brouillon"])("statut « %s » : jamais promu, quel que soit le réseau", async (statut) => {
    for (const reseau of ["linkedin", "facebook", "instagram", "tiktok"]) {
      const m = await monter({ entrees: [{ ...entreeA(NOW0 + 2 * H), reseau, consentementTiktok: true, niveauConfidentialiteTiktok: "public" }] });
      await m.depot.modifier(m.cles[0], { statut: statut as never });
      await m.lancer();
      expect(m.puts(), `${statut}/${reseau}`).toHaveLength(0);
      expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe(statut);
    }
  });

  // CORRECTIF (2) : TikTok sans consentement et niveau de confidentialité : ni promotion ni PUT, l'entrée reste telle quelle, une alerte.
  it.each([
    ["consentement absent", { niveauConfidentialiteTiktok: "public" }],
    ["consentement faux", { consentementTiktok: false, niveauConfidentialiteTiktok: "public" }],
    ["niveau absent", { consentementTiktok: true }],
    ["niveau vide", { consentementTiktok: true, niveauConfidentialiteTiktok: "" }],
    ["les deux absents", {}],
  ])("TikTok validé, %s : zéro PUT, entrée inchangée, une alerte, une seule au rejeu", async (_n, champs) => {
    const m = await monter({ entrees: [{ ...entreeA(NOW0 + 2 * H), reseau: "tiktok", ...champs }] });
    const r = await m.lancer();
    expect(m.puts()).toHaveLength(0);
    expect(r.lignes[0].etat).toBe("refuse");
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("valide");
    expect(m.notifications).toHaveLength(1);
    expect(m.notifications[0]).toMatchObject({ cle: m.cles[0], motif: "tiktok-incomplet" });
    await m.lancer();
    expect(m.puts()).toHaveLength(0);
    expect(m.notifications).toHaveLength(1);
  });

  it("TikTok validé avec consentement ET niveau renseignés : promu", async () => {
    const m = await monter({ entrees: [{ ...entreeA(NOW0 + 2 * H), reseau: "tiktok", consentementTiktok: true, niveauConfidentialiteTiktok: "public" }] });
    const r = await m.lancer();
    expect(r.lignes[0].etat).toBe("programme");
    expect(m.puts()).toHaveLength(1);
    expect(m.notifications).toHaveLength(0);
  });

  it("brouillon Zernio sur TikTok alors que l'entrée n'est pas TikTok et que les champs manquent : zéro PUT, alerte", async () => {
    const m = await monter({ entrees: [{ ...entreeA(NOW0 + 2 * H), reseau: "instagram" }] });
    const p = m.serveur.posts.get("exemple-post-1")!;
    m.serveur.posts.set("exemple-post-1", { ...p, platforms: [{ ...p.platforms![0], platform: "tiktok" }] });
    const r = await m.lancer();
    expect(m.puts()).toHaveLength(0);
    expect(r.lignes[0].etat).toBe("refuse");
    expect(m.notifications[0]?.motif).toBe("tiktok-incomplet");
  });

  it("TikTok incomplet à plus de 3 h : pas d'alerte, aucun PUT", async () => {
    const m = await monter({ entrees: [{ ...entreeA(NOW0 + 5 * H), reseau: "tiktok" }] });
    await m.lancer();
    expect(m.puts()).toHaveLength(0);
    expect(m.notifications).toHaveLength(0);
  });

  // CORRECTIF (3) : publication.editoriale_active (défaut FAUX) lu avant toute écriture ; réglage inexistant = FAUX.
  it.each([
    ["faux", false],
    ["inexistant (pas encore créé par L7-08)", "absent"],
  ] as const)("réglage publication.editoriale_active %s : rien n'est promu, zéro appel", async (_n, editoriale) => {
    const m = await monter({ entrees: [entreeA(NOW0 + 2 * H)], editoriale });
    const r = await m.lancer();
    expect(r.refus).toBeDefined();
    expect(m.faux.appels).toHaveLength(0);
    expect((await m.depot.obtenir(m.cles[0]))?.statut).toBe("valide");
  });

  it("réglage publication.editoriale_active illisible ou coupé en cours de lot : fermé", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 2 * H)] });
    const r = await promouvoirEnvoisPlanifies({ ...m.options, reglages: { ...m.options.reglages, editorialeActive: async () => { throw new Error("base illisible"); } } });
    expect(r.refus).toBeDefined();
    expect(m.faux.appels).toHaveLength(0);
    const n = await monter({ entrees: [entreeA(NOW0 + 2 * H), entreeA(NOW0 + 2 * H + MIN)] });
    let lectures = 0;
    await promouvoirEnvoisPlanifies({ ...n.options, reglages: { ...n.options.reglages, editorialeActive: async () => ++lectures <= 2 } });
    expect(n.puts()).toHaveLength(1);
  });
});

describe("story en brouillon : interrupteur zernio.stories relu avant la promotion", () => {
  const rendreStory = (m: Awaited<ReturnType<typeof monter>>) => {
    for (const [id, p] of m.serveur.posts) m.serveur.posts.set(id, { ...p, platforms: [{ platform: "instagram", accountId: "exemple-compte-1", status: "pending", platformSpecificData: { contentType: "story" } }] });
  };
  for (const [nom, lire] of [["éteint", async () => false], ["illisible", async () => { throw new Error("lecture"); }], ["non branché", undefined]] as const) {
    it(`${nom} : refus, aucun PUT, l'envoi reste en brouillon/valide`, async () => {
      const m = await monter({ entrees: [entreeA(NOW0 + 3 * H)] });
      rendreStory(m);
      if (lire) m.options.reglages.storiesActives = lire;
      const r = await promouvoirEnvoisPlanifies(m.options);
      expect(r.lignes[0].etat).toBe("refuse");
      expect(r.lignes[0].raison).toContain("STORY_ETEINTE");
      expect(m.puts()).toHaveLength(0);
      expect((await m.depot.obtenir(m.cles[0]))?.statut).not.toBe("programme");
    });
  }
  it("allumé : la story est promue", async () => {
    const m = await monter({ entrees: [entreeA(NOW0 + 3 * H)] });
    rendreStory(m);
    m.options.reglages.storiesActives = async () => true;
    await promouvoirEnvoisPlanifies(m.options);
    expect(m.puts()).toHaveLength(1);
  });
});

describe("story : post liste sans platformSpecificData, lecture et débit", () => {
  /** Client dont la LISTE n'expose pas platformSpecificData alors que la lecture du post le porte. */
  const brancher = async (story: boolean, lireEnErreur = false) => {
    const m = await monter({ entrees: [entreeA(NOW0 + 3 * H), entreeA(NOW0 + 2 * H)] });
    if (story) for (const [id, p] of m.serveur.posts) m.serveur.posts.set(id, { ...p, platforms: [{ platform: "instagram", accountId: "exemple-compte-1", status: "pending", platformSpecificData: { contentType: "story" } }] });
    const { client, faux } = creerFauxClientZernio((a) => {
      if (a.methode === "GET" && new URL(a.url).pathname.endsWith("/v1/posts")) {
        const r = m.serveur.reponse(a) as { corps: { posts: { platforms?: { platformSpecificData?: unknown }[] }[] } };
        return { statut: 200, corps: { posts: r.corps.posts.map((p) => ({ ...p, platforms: p.platforms?.map(({ platformSpecificData: _s, ...x }) => x) })) } };
      }
      if (lireEnErreur && a.methode === "GET") return { statut: 503, corps: { error: "indisponible" } };
      return m.serveur.reponse(a);
    });
    client; faux;
    return { m, options: { ...m.options, client }, faux };
  };
  it("interrupteur éteint : la story est détectée par la lecture, refusée, aucun PUT", async () => {
    const { options, faux } = await brancher(true);
    const r = await promouvoirEnvoisPlanifies(options);
    expect(r.lignes.every((l) => l.etat === "refuse" && String(l.raison).includes("STORY_ETEINTE"))).toBe(true);
    expect(faux.appels.filter((a) => a.methode === "PUT")).toHaveLength(0);
    expect(faux.appels.filter((a) => a.methode === "GET" && !new URL(a.url).pathname.endsWith("/v1/posts")).length).toBeGreaterThan(0);
  });
  it("interrupteur allumé : aucune lecture du contrôle (seuls les GET de promouvoir)", async () => {
    const { options, faux } = await brancher(true);
    options.reglages.storiesActives = async () => true;
    await promouvoirEnvoisPlanifies(options);
    const gets = faux.appels.filter((a) => a.methode === "GET" && !new URL(a.url).pathname.endsWith("/v1/posts"));
    expect(gets).toHaveLength(4); // 2 posts × (GET avant + GET après)
  });
  it("lecture en échec : le lot s'arrête, rien n'est promu", async () => {
    const { options, faux } = await brancher(false, true);
    const r = await promouvoirEnvoisPlanifies(options);
    expect(faux.appels.filter((a) => a.methode === "PUT")).toHaveLength(0);
    expect(r.lignes.some((l) => l.etat === "programme")).toBe(false);
    expect(r.lignes.filter((l) => l.etat === "refuse")).toHaveLength(1); // le second est arrêté, pas tenté
  });
  it("le GET ajouté est compté dans le débit : 4 requêtes (éteint, liste sans précision), 3 si allumé", async () => {
    const { SuiviDebitImport } = await import("@/services/import-buffer/plafonds");
    for (const [allume, attendu] of [[false, 5], [true, 3]] as const) {
      const { options } = await brancher(false);
      const suivi = new SuiviDebitImport();
      const noter = vi.spyOn(suivi, "noterRequete");
      options.suivi = suivi;
      options.reglages.storiesActives = async () => allume;
      options.depot = options.depot; // un seul envoi dans le lot
      await promouvoirEnvoisPlanifies(options);
      expect(noter.mock.calls.length / 2).toBe(attendu); // 2 envois
    }
  });
});
