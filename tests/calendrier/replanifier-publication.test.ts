/**
 * Replanifier une publication (ADR-0017). Tout est doublé : aucun dépôt réel, aucun fournisseur, aucun appel réseau.
 */
import { describe, expect, it, vi } from "vitest";
import type { LotEcritures } from "@/domaine/depots";
import type { EnvoiPlanifie } from "@/domaine/envoi-planifie";
import type { Publication } from "@/domaine/types";
import { PHRASES_REPLANIFICATION as P } from "@/domaine/calendrier/replanification";
import { cleMarqueEnVol, replanifierPublication, type DepsReplanification, type DemandeReplanification } from "@/services/replanifier-publication";
import type { CreneauPlan } from "@/services/plan-editorial";

const MAINTENANT = new Date("2026-12-03T10:00:00Z");
const ACTUEL = "2026-12-05T08:30:00Z"; // 09:30 à Paris
const CLE_ENVOI = "a".repeat(64);
const ancien = "2026-12-01T00:00:00Z";

const pub = (sur: Partial<Publication> = {}): Publication =>
  ({ id: "pub_1", visuelId: "vis_1", reseau: "linkedin", statut: "programmee", via: "zernio", date: ACTUEL, texte: "Texte", idExterne: "post-1", etatEnvoi: "envoye", cleEnvoi: CLE_ENVOI, dateExterne: "2026-12-05T08:31:00Z", creeLe: ancien, modifieLe: ancien, ...sur }) as Publication;
const envoi = (sur: Partial<EnvoiPlanifie> = {}): EnvoiPlanifie =>
  ({ id: "envoi:vis_1:linkedin:v0", cle: "envoi:vis_1:linkedin:v0", videoId: "vis_1", nature: "visuel", creneauId: "cre_1", cleDiffuseur: CLE_ENVOI, reseau: "linkedin", versionCreneau: 0, jour: "2026-12-05", heure: "09:30", statut: "programme", creeLe: ancien, modifieLe: ancien, ...sur }) as EnvoiPlanifie;
const creneau = (sur: Partial<CreneauPlan> = {}): CreneauPlan =>
  ({ id: "cre_1", jourVise: "2026-12-05", heuresParReseau: { linkedin: ACTUEL, instagram: "2026-12-04T09:00:00Z" }, compteCible: "c1", visuelId: "vis_1", statut: "programme", decalages: 0, creeLe: ancien, modifieLe: ancien, ...sur }) as CreneauPlan;

function monde(o: { p?: Publication; envois?: EnvoiPlanifie[]; creneaux?: CreneauPlan[]; zernio?: DepsReplanification["zernio"]; echecEcritures?: number; marques?: Record<string, string> } = {}) {
  const p = o.p ?? pub();
  const marques: Record<string, string> = { ...o.marques };
  const lots: LotEcritures[] = [];
  const notifs: { titre: string }[] = [];
  let echecs = o.echecEcritures ?? 0;
  const envois = o.envois ?? [envoi()];
  const creneaux = o.creneaux ?? [creneau()];
  const zernio = o.zernio === undefined ? { replanifier: vi.fn(async () => ({ etat: "replanifie" as const, post: { _id: "post-1", status: "scheduled", platforms: [] } })) } : o.zernio;
  const deps: DepsReplanification = {
    publication: async (id) => (id === p.id ? p : null),
    envoiDeLaPublication: async () => envois.find((e) => e.cleDiffuseur === p.cleEnvoi) ?? null,
    creneau: async (id) => creneaux.find((c) => c.id === id) ?? null,
    creneauxDeSource: async () => creneaux,
    envoisDuCreneau: async () => envois,
    zernio,
    appliquer: async (lot) => {
      if (echecs > 0) {
        echecs--;
        throw new Error("écriture refusée");
      }
      lots.push(lot);
    },
    etats: { lire: async (c) => marques[c], noter: async (c, v) => void (marques[c] = v) },
    notifier: async (n) => void notifs.push(n),
    maintenant: () => MAINTENANT,
  };
  return { deps, lots, notifs, marques, zernio };
}
const demande = (sur: Partial<DemandeReplanification> = {}): DemandeReplanification => ({ publicationId: "pub_1", reseau: "linkedin", jour: "2026-12-10", heure: "09:30", cleFormulaire: "cle-1", ...sur });
const VISE = "2026-12-10T08:30:00Z"; // envoyé à Zernio
const VISE_LOCAL = "2026-12-10T08:30:00.000Z"; // écrit dans le Studio (format de `instantParis`)
const entite = <T>(lot: LotEcritures, collection: string): T => lot.enregistrer.find((e) => e.collection === collection)!.entite as T;

describe("chemin zernio-programme", () => {
  it("Zernio replanifie : un seul lot local (publication, envoi, créneau du seul réseau visé)", async () => {
    const m = monde();
    const r = await replanifierPublication(m.deps, demande());
    expect(r).toMatchObject({ ok: true, etat: "replanifie", date: VISE_LOCAL });
    expect(r.ok && r.message).toBe("Déplacée au jeudi 10 décembre à 09:30 (heure de Paris), aussi chez Zernio.");
    expect(m.zernio!.replanifier).toHaveBeenCalledWith({ postId: "post-1", cleJournal: CLE_ENVOI, dateAttendue: "2026-12-05T08:31:00Z", scheduledFor: VISE }); // dateExterne de la publication d'exemple
    expect(m.lots).toHaveLength(1);
    const p = entite<Publication>(m.lots[0], "publications");
    expect(p.date).toBe(VISE_LOCAL);
    expect(p.dateExterne).toBeUndefined();
    expect(p.cleEnvoi).toBe(CLE_ENVOI);
    expect(p.idExterne).toBe("post-1");
    expect(entite<EnvoiPlanifie>(m.lots[0], "envoisPlanifies")).toMatchObject({ jour: "2026-12-10", heure: "09:30", cle: "envoi:vis_1:linkedin:v0", versionCreneau: 0 });
    const c = entite<CreneauPlan>(m.lots[0], "creneauxEditoriaux");
    expect(c.heuresParReseau).toEqual({ linkedin: VISE_LOCAL, instagram: "2026-12-04T09:00:00Z" }); // l'autre réseau ne bouge pas
    expect(c.jourVise).toBe("2026-12-04"); // plus petit jour de Paris des heures du créneau
    expect(m.marques[cleMarqueEnVol("pub_1")]).toBe(MAINTENANT.toISOString()); // toujours « en vol » : la marque expire d'elle-même
  });

  it("deja-fait chez Zernio : le Studio suit, un seul lot", async () => {
    const m = monde({ zernio: { replanifier: vi.fn(async () => ({ etat: "deja-fait" as const, post: { _id: "post-1", status: "scheduled", platforms: [] } })) } });
    expect(await replanifierPublication(m.deps, demande())).toMatchObject({ ok: true });
    expect(m.lots).toHaveLength(1);
  });

  it("l'heure change aussi (pas seulement le jour) : 14:45 le même jour", async () => {
    const m = monde();
    const r = await replanifierPublication(m.deps, demande({ jour: "2026-12-05", heure: "14:45" }));
    expect(r).toMatchObject({ ok: true, date: "2026-12-05T13:45:00.000Z" });
  });

  it.each([
    ["refuse", { etat: "refuse" as const, raison: "Validation failed for linkedin." }, "refuse"],
    ["conflit", { etat: "conflit" as const, raison: "x", post: { _id: "p", status: "scheduled", platforms: [] } }, "conflit"],
    ["a-verifier", { etat: "a-verifier" as const, raison: "x" }, "a-verifier"],
  ])("Zernio %s : zéro écriture", async (_n, reponse, etat) => {
    const m = monde({ zernio: { replanifier: vi.fn(async () => reponse) } });
    const r = await replanifierPublication(m.deps, demande());
    expect(r).toMatchObject({ ok: false, etat });
    expect(m.lots).toHaveLength(0);
  });

  it("le refus de Zernio garde son motif lisible", async () => {
    const m = monde({ zernio: { replanifier: vi.fn(async () => ({ etat: "refuse" as const, raison: "Validation failed for linkedin." })) } });
    const r = await replanifierPublication(m.deps, demande());
    expect(r.ok === false && r.message).toBe("Zernio a refusé le changement de date : Validation failed for linkedin. Rien n'a été changé.");
  });

  it.each([
    ["envoi coupé", "envoi-coupe", "refuse", P["envoi-coupe"]],
    ["réponse perdue", "a-verifier", "a-verifier", P["zernio-a-verifier"]],
    ["lecture exigée", "lecture-requise", "a-verifier", P["zernio-a-verifier"]],
    ["Zernio muet", "indisponible", "refuse", P["zernio-injoignable"]],
  ])("exception Zernio (%s) : zéro écriture, message clair", async (_n, code, etat, message) => {
    const m = monde({ zernio: { replanifier: vi.fn(async () => { throw Object.assign(new Error("secret technique"), { code }); }) } });
    const r = await replanifierPublication(m.deps, demande());
    expect(r).toMatchObject({ ok: false, etat, message });
    expect(m.lots).toHaveLength(0);
  });

  it.each([
    ["404", "introuvable", "Cette publication n'existe plus chez Zernio. Rien n'a été changé dans le Studio."],
    ["accès refusé", "acces", "Zernio refuse l'accès : vérifiez la connexion à Zernio dans les Réglages. Rien n'a été changé dans le Studio."],
    ["limite de débit", "debit", "Zernio demande d'attendre, réessayez dans une minute. Rien n'a été changé dans le Studio."],
    ["doublon", "doublon", "Zernio signale un doublon de cette publication. Rien n'a été changé dans le Studio : relisez la publication."],
  ])("%s : phrase propre et distincte, zéro écriture, marque en vol vidée", async (_n, code, message) => {
    const m = monde({ zernio: { replanifier: vi.fn(async () => { throw Object.assign(new Error("technique"), { code }); }) } });
    const r = await replanifierPublication(m.deps, demande());
    expect(r).toMatchObject({ ok: false, etat: "refuse", message });
    expect(message).not.toBe(P["zernio-injoignable"]);
    expect(m.lots).toHaveLength(0);
    expect(m.marques[cleMarqueEnVol("pub_1")]).toBe("");
  });

  it("succès chez Zernio : la marque en vol N'est PAS vidée (elle expire d'elle-même)", async () => {
    const m = monde();
    expect(await replanifierPublication(m.deps, demande())).toMatchObject({ ok: true, etat: "replanifie" });
    expect(m.marques[cleMarqueEnVol("pub_1")]).toBe(MAINTENANT.toISOString());
  });

  it("refus ou conflit de Zernio : la marque en vol est vidée", async () => {
    for (const reponse of [{ etat: "refuse" as const, raison: "Validation failed." }, { etat: "conflit" as const, raison: "x", post: { _id: "p", status: "scheduled", platforms: [] } }]) {
      const m = monde({ zernio: { replanifier: vi.fn(async () => reponse) } });
      await replanifierPublication(m.deps, demande());
      expect(m.marques[cleMarqueEnVol("pub_1")]).toBe("");
    }
  });

  it("sans dateExterne (réglage coupé) : la date attendue est celle de la publication", async () => {
    const m = monde({ p: pub({ dateExterne: undefined }) });
    await replanifierPublication(m.deps, demande());
    expect(m.zernio!.replanifier).toHaveBeenCalledWith(expect.objectContaining({ dateAttendue: ACTUEL }));
  });

  it("exception inconnue : à vérifier, zéro écriture", async () => {
    const m = monde({ zernio: { replanifier: vi.fn(async () => { throw new Error("boum"); }) } });
    expect(await replanifierPublication(m.deps, demande())).toMatchObject({ ok: false, etat: "a-verifier" });
    expect(m.lots).toHaveLength(0);
  });

  it("rejeu de la même clé : un seul appel Zernio", async () => {
    const m = monde();
    const r1 = await replanifierPublication(m.deps, demande());
    expect(r1.ok && r1.etat).toBe("replanifie");
    // Le dépôt a pris la date : on rejoue avec une publication déjà à l'instant visé.
    const m2 = monde({ p: pub({ date: VISE_LOCAL }), marques: { ...m.marques } });
    const r2 = await replanifierPublication(m2.deps, demande());
    expect(r2).toMatchObject({ ok: true, etat: "deja-fait" });
    expect(m2.zernio!.replanifier).not.toHaveBeenCalled();
    expect(m2.lots).toHaveLength(0);
  });

  it("échec local après succès Zernio : une 2e tentative réussit", async () => {
    const m = monde({ echecEcritures: 1 });
    expect(await replanifierPublication(m.deps, demande())).toMatchObject({ ok: true, etat: "replanifie" });
    expect(m.lots).toHaveLength(1);
    expect(m.notifs).toHaveLength(0);
  });

  it("échec local persistant après succès Zernio : marque à vérifier et cloche, un seul appel Zernio", async () => {
    const m = monde({ echecEcritures: 5 });
    const r = await replanifierPublication(m.deps, demande());
    expect(r).toMatchObject({ ok: false, etat: "a-verifier", ecritures: false, message: P.ecriture });
    expect(m.marques["replanification-a-verifier:pub_1"]).toBe(MAINTENANT.toISOString());
    expect(m.notifs).toHaveLength(1);
    expect(m.zernio!.replanifier).toHaveBeenCalledTimes(1);
  });

  it("zernio === null : aucun appel, refus", async () => {
    const m = monde({ zernio: null });
    expect(await replanifierPublication(m.deps, demande())).toMatchObject({ ok: false, etat: "refuse", message: P["zernio-absent"] });
    expect(m.lots).toHaveLength(0);
  });

  it.each(["pinterest", "instagram", "linkedin", "facebook", "tiktok", "youtube-shorts"] as const)("%s : même chemin, même appel", async (reseau) => {
    const m = monde({ p: pub({ reseau }) });
    expect(await replanifierPublication(m.deps, demande({ reseau }))).toMatchObject({ ok: true });
    expect(m.zernio!.replanifier).toHaveBeenCalledTimes(1);
  });

  it("une vidéo (D5) passe par le même chemin", async () => {
    const m = monde({ p: pub({ visuelId: undefined, videoId: "vid_1", reseau: "tiktok" }), envois: [envoi({ reseau: "tiktok" as never })], creneaux: [] });
    expect(await replanifierPublication(m.deps, demande({ reseau: "tiktok" }))).toMatchObject({ ok: true });
    expect(m.zernio!.replanifier).toHaveBeenCalledTimes(1);
  });
});

describe("refus sans aucun appel", () => {
  it.each([
    ["publiée", pub({ statut: "publiee" })],
    ["retirée", pub({ retireeLe: ancien })],
    ["envoi en cours", pub({ etatEnvoi: "en-cours" })],
    ["envoi à vérifier", pub({ etatEnvoi: "a-verifier" })],
    ["simulation", pub({ via: "simulation" })],
    ["rapatriée", pub({ rapatrieeLe: ancien })],
  ])("%s", async (_n, p) => {
    const m = monde({ p });
    const r = await replanifierPublication(m.deps, demande());
    expect(r.ok).toBe(false);
    expect(m.zernio!.replanifier).not.toHaveBeenCalled();
    expect(m.lots).toHaveLength(0);
  });

  it.each([
    ["date passée", demande({ jour: "2026-12-02" }), P["date-passee"]],
    ["moins de 30 min", demande({ jour: "2026-12-03", heure: "11:20" }), P["trop-proche"]],
    ["jour illisible", demande({ jour: "demain" }), P["jour-illisible"]],
    ["heure illisible", demande({ heure: "9h" }), P["heure-illisible"]],
    ["heure inexistante", demande({ jour: "2027-03-28", heure: "02:30" }), P["heure-inexistante"]],
    ["clé de formulaire illisible", demande({ cleFormulaire: "pas valide !" }), P["a-change"]],
  ])("%s", async (_n, d, message) => {
    const m = monde();
    expect(await replanifierPublication(m.deps, d)).toMatchObject({ ok: false, etat: "refuse", message });
    expect(m.zernio!.replanifier).not.toHaveBeenCalled();
  });

  it("origine passée", async () => {
    const m = monde({ p: pub({ date: "2026-12-02T08:30:00Z" }) });
    expect(await replanifierPublication(m.deps, demande())).toMatchObject({ ok: false, message: P.passee });
    expect(m.zernio!.replanifier).not.toHaveBeenCalled();
  });

  it("publication introuvable, autre réseau", async () => {
    const m = monde();
    expect(await replanifierPublication(m.deps, demande({ publicationId: "autre" }))).toMatchObject({ ok: false, message: P.introuvable });
    expect(await replanifierPublication(m.deps, demande({ reseau: "facebook" }))).toMatchObject({ ok: false, message: P["reseau-different"] });
  });

  it("même date : inchangé, aucun appel", async () => {
    const m = monde();
    expect(await replanifierPublication(m.deps, demande({ jour: "2026-12-05", heure: "09:30" }))).toMatchObject({ ok: true, etat: "inchange" });
    expect(m.zernio!.replanifier).not.toHaveBeenCalled();
  });
});

describe("chemin local", () => {
  const local = (sur: Partial<Publication> = {}) => pub({ via: "manuel", idExterne: undefined, etatEnvoi: undefined, cleEnvoi: undefined, dateExterne: undefined, ...sur });

  it("sans créneau : seule la publication change, aucun appel Zernio", async () => {
    const m = monde({ p: local(), creneaux: [], envois: [] });
    const r = await replanifierPublication(m.deps, demande());
    expect(r).toMatchObject({ ok: true, etat: "replanifie", date: VISE_LOCAL });
    expect(r.ok && r.message).toContain("seul le calendrier du Studio change");
    expect(m.zernio!.replanifier).not.toHaveBeenCalled();
    expect(m.lots[0].enregistrer.map((e) => e.collection)).toEqual(["publications"]);
  });

  it("avec créneau relié : publication, envoi et heure du réseau dans le même lot (remplace le refus « créneau lié »)", async () => {
    const m = monde({ p: local() });
    expect(await replanifierPublication(m.deps, demande())).toMatchObject({ ok: true });
    expect(m.lots).toHaveLength(1);
    expect(m.lots[0].enregistrer.map((e) => e.collection).sort()).toEqual(["creneauxEditoriaux", "envoisPlanifies", "publications"]);
    expect(entite<CreneauPlan>(m.lots[0], "creneauxEditoriaux").heuresParReseau).toEqual({ linkedin: VISE_LOCAL, instagram: "2026-12-04T09:00:00Z" });
  });

  it("échec d'écriture : rien n'est changé, message clair", async () => {
    const m = monde({ p: local(), echecEcritures: 1 });
    expect(await replanifierPublication(m.deps, demande())).toMatchObject({ ok: false, message: P["ecriture-locale"] });
  });

  it("publication changée entre la lecture et l'écriture : refus", async () => {
    const m = monde({ p: local(), creneaux: [], envois: [] });
    let n = 0;
    const lire = m.deps.publication;
    m.deps.publication = async (id) => {
      const p = await lire(id);
      return p && ++n > 1 ? { ...p, modifieLe: "2026-12-03T09:59:00Z" } : p;
    };
    expect(await replanifierPublication(m.deps, demande())).toMatchObject({ ok: false, message: P["a-change"] });
    expect(m.lots).toHaveLength(0);
  });
});

describe("chemin zernio-brouillon (épingle en attente)", () => {
  it("aucun appel Zernio ; la date du journal d'envoi change", async () => {
    const m = monde({ p: pub({ statut: "brouillon", reseau: "pinterest" }), envois: [envoi({ reseau: "pinterest" as never })], creneaux: [] });
    const r = await replanifierPublication(m.deps, demande({ reseau: "pinterest" }));
    expect(r).toMatchObject({ ok: true, etat: "replanifie" });
    expect(m.zernio!.replanifier).not.toHaveBeenCalled();
    expect(entite<EnvoiPlanifie>(m.lots[0], "envoisPlanifies")).toMatchObject({ jour: "2026-12-10", heure: "09:30" });
  });
});

describe("fuseau Europe/Paris", () => {
  it("heure d'été : 09:30 le 14/07/2027 = 07:30Z", async () => {
    const m = monde();
    expect(await replanifierPublication(m.deps, demande({ jour: "2027-07-14" }))).toMatchObject({ ok: true, date: "2027-07-14T07:30:00.000Z" });
  });
});
