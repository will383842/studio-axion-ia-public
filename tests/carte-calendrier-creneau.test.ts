/**
 * Une carte du calendrier suit son créneau jusque chez Zernio : déplacer ou retirer une carte « publication » (épingle, image)
 * passe par le créneau relié, et ne laisse aucune carte fantôme à l'ancienne date. Doublures seulement : aucun appel réseau.
 */
import { describe, expect, it, vi } from "vitest";
import type { LotEcritures } from "@/domaine/depots";
import type { EnvoiPlanifie } from "@/domaine/envoi-planifie";
import type { Publication } from "@/domaine/types";
import type { CreneauPlan } from "@/services/plan-editorial";
import { annulerCarte, creneauDeLaCarte, deplacerCarte, retirerCarte, type DepsCarteCreneau } from "@/services/carte-calendrier-creneau";
import type { ResultatDeplacement } from "@/services/deplacer-programmation";
import type { ResultatRetrait } from "@/services/retirer-programmation";

vi.mock("server-only", () => ({}));

const AVANT = "2026-12-14T08:30:00.000Z";
const APRES = "2026-12-16T08:30:00.000Z";
const LE = "2026-12-10T10:00:00.000Z";
const CLE_DIFF = "a".repeat(64);

const creneau = (sur: Partial<CreneauPlan> = {}): CreneauPlan => ({
  id: "cre_1", jourVise: "2026-12-14", heuresParReseau: { pinterest: AVANT }, compteCible: "axion", visuelId: "vis_1", statut: "programme", decalages: 0, ...sur,
} as CreneauPlan);

const ligne = (sur: Partial<Publication> = {}): Publication => ({
  id: "pub_envoi:vis_1:pinterest:v0:cre_1", visuelId: "vis_1", reseau: "pinterest", statut: "programmee", via: "manuel", date: AVANT, texte: "Épingle", creeLe: LE, modifieLe: LE, ...sur,
} as Publication);

const chezZernio = (sur: Partial<Publication> = {}): Publication => ligne({ id: "pub-z1", via: "zernio", etatEnvoi: "envoye", idExterne: "z_1", cleEnvoi: CLE_DIFF, ...sur });

function monde(publications: Publication[], creneaux: CreneauPlan[], envois: Partial<EnvoiPlanifie>[] = [{ creneauId: "cre_1", cleDiffuseur: CLE_DIFF }]) {
  const pubs = new Map(publications.map((p) => [p.id, structuredClone(p)]));
  const cres = new Map(creneaux.map((c) => [c.id, structuredClone(c)]));
  const lots: LotEcritures[] = [];
  const d: DepsCarteCreneau = {
    publications: {
      obtenir: async (id) => structuredClone(pubs.get(id) ?? null),
      lister: async (f) => [...pubs.values()].filter((p) => !f || f(p)).map((p) => structuredClone(p)),
    },
    creneau: async (id) => structuredClone(cres.get(id) ?? null),
    creneaux: async (f) => [...cres.values()].filter(f).map((c) => structuredClone(c)),
    envois: async (id) => envois.filter((e) => e.creneauId === id) as EnvoiPlanifie[],
    appliquer: async (lot) => {
      lots.push(lot);
      for (const s of lot.supprimer) pubs.delete(s.id);
      for (const e of lot.enregistrer) pubs.set(e.entite.id, e.entite as Publication);
    },
    maintenant: () => LE,
  };
  return { d, pubs, cres, lots };
}

describe("relier une carte à son créneau", () => {
  it("la ligne pub_ et la Publication Zernio mènent au même créneau", async () => {
    const { d } = monde([ligne(), chezZernio()], [creneau()]);
    expect(await creneauDeLaCarte(d, "pub_envoi:vis_1:pinterest:v0:cre_1", "pinterest")).toBe("cre_1");
    expect(await creneauDeLaCarte(d, "pub-z1", "pinterest")).toBe("cre_1");
  });
  it("préfère le créneau dont l'heure est la date de la carte ; plusieurs sans date commune : rien n'est deviné", async () => {
    const autre = creneau({ id: "cre_2", heuresParReseau: { pinterest: APRES }, statut: "valide" });
    expect(await creneauDeLaCarte(monde([ligne()], [creneau(), autre]).d, "pub_envoi:vis_1:pinterest:v0:cre_1", "pinterest")).toBe("cre_1");
    expect(await creneauDeLaCarte(monde([ligne({ date: "2026-12-20T08:30:00.000Z" })], [creneau(), autre]).d, "pub_envoi:vis_1:pinterest:v0:cre_1", "pinterest")).toBeNull();
  });
  it.each([
    ["vidéo", { videoId: "vid_1" }],
    ["publiée", { statut: "publiee" as const }],
    ["reprise du diffuseur", { rapatrieeLe: LE }],
    ["déjà retirée", { retireeLe: LE }],
    ["autre réseau", { reseau: "linkedin" as const }],
  ])("refus : %s", async (_n, sur) => {
    expect(await creneauDeLaCarte(monde([ligne(sur as Partial<Publication>)], [creneau()]).d, "pub_envoi:vis_1:pinterest:v0:cre_1", "pinterest")).toBeNull();
  });
  it("un créneau archivé, retiré ou sans heure pour ce réseau n'est pas relié", async () => {
    for (const c of [creneau({ statut: "archive" }), creneau({ retireLe: LE }), creneau({ heuresParReseau: { linkedin: AVANT } })]) {
      expect(await creneauDeLaCarte(monde([ligne()], [c]).d, "pub_envoi:vis_1:pinterest:v0:cre_1", "pinterest")).toBeNull();
    }
  });
});

describe("déplacer : Zernio suit, la carte change de jour, aucun fantôme", () => {
  it("succès : la ligne pub_ prend la nouvelle heure, la Publication Zernio libérée sort du calendrier", async () => {
    const m = monde([ligne(), chezZernio()], [creneau()]);
    const deplacer = vi.fn(async (): Promise<ResultatDeplacement> => {
      // Ce que fait `deplacerProgrammation` : nouvelle heure sur le créneau, Publication Zernio libérée (« absent »).
      m.cres.set("cre_1", creneau({ statut: "valide", jourVise: "2026-12-16", heuresParReseau: { pinterest: APRES }, decalages: 1 }));
      m.pubs.set("pub-z1", { ...m.pubs.get("pub-z1")!, etatEnvoi: "absent" });
      return { ok: true, etat: "deplace", message: "Déplacée.", creneauId: "cre_1" };
    });
    const r = await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f1" }, deplacer);
    expect(r).toMatchObject({ ok: true, etat: "deplace" });
    expect(deplacer).toHaveBeenCalledWith({ creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f1" });
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_1")!.date).toBe(APRES);
    expect(m.pubs.get("pub-z1")).toMatchObject({ retireeLe: LE, etatEnvoi: "absent", idExterne: "z_1" });
    expect(m.lots).toHaveLength(1);
    expect(m.lots[0].supprimer).toEqual([]);
  });
  it("échec du déplacement : rien n'est touché", async () => {
    const m = monde([ligne(), chezZernio()], [creneau()]);
    const r = await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f1" }, async () => ({ ok: false, etat: "reste", message: "Rien changé." }));
    expect(r.ok).toBe(false);
    expect(m.lots).toEqual([]);
    expect(m.pubs.get("pub-z1")!.retireeLe).toBeUndefined();
  });
  it("une Publication Zernio encore vivante (pas libérée) reste à sa place", async () => {
    const m = monde([chezZernio()], [creneau()]);
    await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f1" }, async () => {
      m.cres.set("cre_1", creneau({ heuresParReseau: { pinterest: APRES } }));
      return { ok: true, etat: "deplace", message: "Déplacée.", creneauId: "cre_1" };
    });
    expect(m.pubs.get("pub-z1")!.retireeLe).toBeUndefined();
  });
  it("une erreur de remise en ordre ne change pas le succès rendu", async () => {
    const m = monde([ligne()], [creneau()]);
    m.d.appliquer = async () => { throw new Error("disque plein"); };
    const erreur = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f1" }, async () => {
      m.cres.set("cre_1", creneau({ heuresParReseau: { pinterest: APRES } }));
      return { ok: true, etat: "deplace", message: "Déplacée.", creneauId: "cre_1" };
    });
    expect(r.ok).toBe(true);
    expect(r.avertissement).toMatch(/pas pu être remis en ordre/);
    expect(erreur).toHaveBeenCalled();
    erreur.mockRestore();
  });
});

describe("retirer : retrait chez Zernio, puis plus aucune carte", () => {
  const retire: ResultatRetrait = { ok: true, etat: "retire", message: "Retirée.", creneauId: "cre_1", annulableJusquA: "2026-12-10T10:00:10.000Z" };
  it("succès : la ligne pub_ jamais envoyée est rangée (retireeLe, pas effacée), la Publication Zernio est gardée mais retirée", async () => {
    const m = monde([ligne(), chezZernio()], [creneau()]);
    const retirer = vi.fn(async () => retire);
    expect(await retirerCarte(m.d, "cre_1", retirer)).toEqual(retire);
    expect(retirer).toHaveBeenCalledWith("cre_1");
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_1")).toMatchObject({ retireeLe: LE });
    expect(m.pubs.get("pub-z1")).toMatchObject({ etatEnvoi: "absent", retireeLe: LE, idExterne: "z_1" });
  });
  it("une publication déjà publiée n'est jamais touchée", async () => {
    const m = monde([chezZernio({ id: "pub-z2", statut: "publiee", cleEnvoi: "b".repeat(64) }), chezZernio()], [creneau()]);
    await retirerCarte(m.d, "cre_1", async () => retire);
    expect(m.pubs.get("pub-z2")!.retireeLe).toBeUndefined();
  });
  it("refus du retrait : rien n'est touché", async () => {
    const m = monde([ligne(), chezZernio()], [creneau()]);
    await retirerCarte(m.d, "cre_1", async () => ({ ok: false, etat: "refuse", message: "Non." }));
    expect(m.lots).toEqual([]);
    expect(m.pubs.size).toBe(2);
  });
});

describe("deux créneaux pour le même visuel", () => {
  const cre2 = () => creneau({ id: "cre_2", jourVise: "2026-12-14", heuresParReseau: { pinterest: AVANT } });
  const ligne2 = () => ligne({ id: "pub_envoi:vis_1:pinterest:v0:cre_2" });
  const retire: ResultatRetrait = { ok: true, etat: "retire", message: "Retirée.", creneauId: "cre_1", annulableJusquA: "2026-12-10T10:00:10.000Z" };
  it("retirer l'un ne touche pas la ligne de l'autre", async () => {
    const m = monde([ligne(), ligne2()], [creneau(), cre2()]);
    await retirerCarte(m.d, "cre_1", async () => retire);
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_1")!.retireeLe).toBe(LE);
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_2")!.retireeLe).toBeUndefined();
  });
  it("déplacer l'un ne change pas la date de l'autre", async () => {
    const m = monde([ligne(), ligne2()], [creneau(), cre2()]);
    await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f1" }, async () => {
      m.cres.set("cre_1", creneau({ heuresParReseau: { pinterest: APRES } }));
      return { ok: true, etat: "deplace", message: "Déplacée.", creneauId: "cre_1" };
    });
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_1")!.date).toBe(APRES);
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_2")!.date).toBe(AVANT);
  });
  it("la recherche de secours n'attrape pas la Publication Zernio de l'autre créneau", async () => {
    const m = monde([chezZernio({ cleEnvoi: undefined })], [creneau(), cre2()], []);
    await retirerCarte(m.d, "cre_1", async () => retire);
    expect(m.pubs.get("pub-z1")!.retireeLe).toBeUndefined();
  });
});

describe("annuler le retrait, retrait partiel, rangement en échec", () => {
  const retire: ResultatRetrait = { ok: true, etat: "retire", message: "Retirée.", creneauId: "cre_1", annulableJusquA: "2026-12-10T10:00:10.000Z" };
  it("annulation : la ligne rangée au retrait revient au calendrier", async () => {
    const m = monde([ligne()], [creneau()]);
    await retirerCarte(m.d, "cre_1", async () => retire);
    m.cres.set("cre_1", creneau({ statut: "archive", retireLe: LE }));
    const r = await annulerCarte(m.d, "cre_1", async () => ({ ok: true, creneauId: "cre_1-reprise", message: "Remise." }));
    expect(r.ok).toBe(true);
    // La reprise a un nouvel id : la ligne suit son créneau (suffixe réécrit), l'ancienne ligne rangée disparaît.
    expect(m.pubs.has("pub_envoi:vis_1:pinterest:v0:cre_1")).toBe(false);
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_1-reprise")).toMatchObject({ date: AVANT });
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_1-reprise")!.retireeLe).toBeUndefined();
  });
  it("horloges différentes (le créneau a son propre retireLe) : l'annulation restaure quand même", async () => {
    const RETIRE_LE = "2026-12-10T10:00:03.000Z"; // horloge de retirerProgrammation, différente de d.maintenant() (LE)
    const m = monde([ligne()], [creneau()]);
    await retirerCarte(m.d, "cre_1", async () => {
      m.cres.set("cre_1", creneau({ statut: "archive", retireLe: RETIRE_LE }));
      return retire;
    });
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_1")!.retireeLe).toBe(RETIRE_LE);
    await annulerCarte(m.d, "cre_1", async () => ({ ok: true, creneauId: "cre_1-reprise", message: "Remise." }));
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_1-reprise")!.retireeLe).toBeUndefined();
    expect(m.pubs.has("pub_envoi:vis_1:pinterest:v0:cre_1")).toBe(false);
  });
  it("annulation refusée : rien n'est touché", async () => {
    const m = monde([ligne({ retireeLe: LE })], [creneau({ statut: "archive", retireLe: LE })]);
    await annulerCarte(m.d, "cre_1", async () => ({ ok: false, message: "Hors délai." }));
    expect(m.lots).toEqual([]);
  });
  it("retrait partiel : seules les Publications Zernio dont l'envoi est annulé sont rangées, les lignes manuel restent", async () => {
    const m = monde([ligne(), chezZernio(), chezZernio({ id: "pub-z2", cleEnvoi: "b".repeat(64) })], [creneau()], [
      { creneauId: "cre_1", cleDiffuseur: CLE_DIFF, statut: "annule" }, { creneauId: "cre_1", cleDiffuseur: "b".repeat(64), statut: "programme" },
    ] as Partial<EnvoiPlanifie>[]);
    const r = await retirerCarte(m.d, "cre_1", async () => ({ ok: false, etat: "a-verifier", message: "À vérifier.", ecritures: true }));
    expect(r.ok).toBe(false);
    expect(m.pubs.get("pub-z1")!.retireeLe).toBe(LE);
    expect(m.pubs.get("pub-z2")!.retireeLe).toBeUndefined();
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_1")!.retireeLe).toBeUndefined();
  });
  it("échec du rangement au retrait : succès gardé, avertissement remonté", async () => {
    const m = monde([ligne()], [creneau()]);
    m.d.appliquer = async () => { throw new Error("disque plein"); };
    const erreur = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await retirerCarte(m.d, "cre_1", async () => retire);
    expect(r.ok).toBe(true);
    expect(r.avertissement).toBeTruthy();
    erreur.mockRestore();
  });
});


describe("carte à l'ancien format d'id (sans suffixe de créneau) : elle suit le créneau déplacé", () => {
  const ancienne = (sur: Partial<Publication> = {}): Publication => ligne({ id: "pub_envoi:vis_1:pinterest:v0", ...sur });
  const ok = async (): Promise<ResultatDeplacement> => ({ ok: true, etat: "deplace", message: "Déplacée.", creneauId: "cre_1" });
  const deplaceLeCreneau = (m: ReturnType<typeof monde>) => async (): Promise<ResultatDeplacement> => {
    m.cres.set("cre_1", { ...m.cres.get("cre_1")!, heuresParReseau: { pinterest: APRES }, decalages: 1 } as CreneauPlan);
    return ok();
  };

  it("sans cette correction la carte gardait l'ancienne date : maintenant elle prend celle du créneau", async () => {
    const m = monde([ancienne()], [creneau()]);
    await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f" }, deplaceLeCreneau(m));
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0")!.date).toBe(APRES);
    // invariant : toute carte pub_envoi « programmee » qui a un créneau porte la date de ce créneau
    for (const p of m.pubs.values()) if (p.id.startsWith("pub_envoi:") && p.statut === "programmee") expect(p.date).toBe(m.cres.get("cre_1")!.heuresParReseau.pinterest);
  });

  it("deux créneaux vivants à des heures différentes : la carte à l'heure du créneau déplacé le suit", async () => {
    const m = monde([ancienne()], [creneau(), creneau({ id: "cre_2", heuresParReseau: { pinterest: "2026-12-20T08:30:00.000Z" } })]);
    await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f" }, deplaceLeCreneau(m));
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0")!.date).toBe(APRES);
  });

  it("deux créneaux vivants à la MÊME heure : rien n'est deviné, la carte ancienne ne bouge pas", async () => {
    const m = monde([ancienne()], [creneau(), creneau({ id: "cre_2" })]);
    await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f" }, deplaceLeCreneau(m));
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0")!.date).toBe(AVANT);
  });

  it("une ligne publiée et une ligne suffixée d'un autre créneau (créneau archivé) ne bougent pas", async () => {
    const publiee = ligne({ id: "pub_envoi:vis_1:pinterest:v1", statut: "publiee" });
    const autre = ligne({ id: "pub_envoi:vis_1:pinterest:v0:cre_0" });
    const m = monde([ancienne(), publiee, autre], [creneau(), creneau({ id: "cre_0", statut: "archive" })]);
    await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f" }, deplaceLeCreneau(m));
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0")!.date).toBe(APRES);
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v1")!.date).toBe(AVANT);
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0:cre_0")!.date).toBe(AVANT);
  });

  it("un autre créneau archivé ou retiré ne bloque pas le rattachement", async () => {
    const m = monde([ancienne()], [creneau(), creneau({ id: "cre_0", statut: "archive" }), creneau({ id: "cre_9", retireLe: LE })]);
    await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f" }, deplaceLeCreneau(m));
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0")!.date).toBe(APRES);
  });

  it("déplacement refusé par le créneau : la carte ancienne ne change pas", async () => {
    const m = monde([ancienne()], [creneau()]);
    const r = await deplacerCarte(m.d, { creneauId: "cre_1", nouveauJour: "2026-12-16", cle: "f" }, async () => ({ ok: false, etat: "refuse", message: "non" }));
    expect(r.ok).toBe(false);
    expect(m.pubs.get("pub_envoi:vis_1:pinterest:v0")!.date).toBe(AVANT);
    expect(m.lots).toHaveLength(0);
  });
});
