/**
 * Déplacer une publication LOCALE programmée (ligne « manuel / programmee » du Studio, pas encore partie chez le diffuseur) :
 * changement de date local, aucun appel au diffuseur. Refus si la ligne est déjà chez un outil, rapatriée, passée, en cours
 * d'envoi, ou si la source est déjà occupée ; l'heure de Paris est gardée (heure d'été comme heure d'hiver) ; un rejeu de la
 * clé de formulaire ne refait rien. Aucun dépôt réel : tout est une doublure.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LotEcritures } from "@/domaine/depots";
import type { Publication } from "@/domaine/types";
import type { DepsDeplacerPublicationLocale } from "@/services/deplacer-publication-locale";

const revalide = vi.hoisted(() => ({ appels: [] as string[] }));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => void revalide.appels.push(p), revalidateTag: () => undefined }));
vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({ id: "s1" })) }));
// Le câblage serveur passe par le vrai service ; un test peut lui imposer une réponse pour vérifier ce que l'action en fait.
vi.mock("@/services/deplacer-publication-locale", async (orig) => {
  const m = await orig<typeof import("@/services/deplacer-publication-locale")>();
  return { ...m, deplacerPublicationLocaleServeur: vi.fn(m.deplacerPublicationLocaleServeur) };
});

const service = await import("@/services/deplacer-publication-locale");
const { deplacerPublicationLocale, deplacerPublicationLocaleServeur, CODES_DEPLACEMENT_LOCAL, PHRASES_DEPLACEMENT_LOCAL } = service;
const { deplacerPublicationLocaleAction } = await import("../../src/app/(studio)/calendrier/actions/deplacer-publication-locale");

const ID = "pub_envoi:vis_1:linkedin:v0";
const CLE_FICHE = `publication:${ID}|linkedin`;
const MAINTENANT = new Date("2026-11-11T10:00:00.000Z"); // 11:00 à Paris (heure d'hiver)

const pub = (sur: Partial<Publication> = {}): Publication => ({
  id: ID,
  visuelId: "vis_1",
  reseau: "linkedin",
  statut: "programmee",
  via: "manuel",
  date: "2026-11-12T08:00:00.000Z", // 09:00 à Paris
  texte: "Le texte",
  creeLe: "2026-11-01T00:00:00.000Z",
  modifieLe: "2026-11-01T00:00:00.000Z",
  ...sur,
});

function monde(opts: { pubs?: Publication[]; maintenant?: Date; ecritureEchoue?: boolean; creneaux?: Record<string, unknown>[] } = {}) {
  const pubs = new Map<string, Publication>((opts.pubs ?? [pub()]).map((p) => [p.id, p] as const));
  const marques = new Map<string, string>();
  let appliques = 0;
  const deps: DepsDeplacerPublicationLocale = {
    publication: async (id) => (pubs.get(id) as Publication | undefined) ?? null,
    publicationsDeSource: async (visuelId, reseau) => [...pubs.values()].filter((p) => p.visuelId === visuelId && p.reseau === reseau),
    appliquer: async (lot: LotEcritures) => {
      appliques++;
      if (opts.ecritureEchoue) throw new Error("écriture impossible");
      for (const { collection, entite } of lot.enregistrer) if (collection === "publications") pubs.set(entite.id, entite as Publication);
    },
    etats: { lire: async (c) => marques.get(c), noter: async (c, v) => void marques.set(c, v) },
    maintenant: () => opts.maintenant ?? MAINTENANT,
    ...(opts.creneaux ? { creneauxDuVisuel: async (v: string) => opts.creneaux!.filter((c) => c.visuelId === v) as never } : {}),
  };
  return { deps, pubs, marques, appliques: () => appliques };
}

const demande = (sur: Record<string, unknown> = {}) => ({ publicationId: ID, reseau: "linkedin" as const, nouveauJour: "2026-11-14", cle: "form-1", ...sur });

beforeEach(() => {
  revalide.appels.length = 0;
  vi.clearAllMocks();
});

describe("publication locale · déplacer garde l'heure de Paris et n'appelle personne", () => {
  it("change la date ISO du Studio au nouveau jour, à la même heure de Paris", async () => {
    const m = monde();
    const r = await deplacerPublicationLocale(m.deps, demande());
    expect(r).toMatchObject({ ok: true, etat: "deplace", publicationId: ID });
    expect(m.pubs.get(ID)!.date).toBe("2026-11-14T08:00:00.000Z"); // 09:00 à Paris (hiver)
    expect(m.pubs.get(ID)!.modifieLe).toBe(MAINTENANT.toISOString());
    expect(m.appliques()).toBe(1);
    expect(r.ok && r.message).toContain("seul le calendrier du Studio change");
  });

  it("garde 09:00 à Paris à cheval sur le changement d'heure (automne et printemps)", async () => {
    const cas = [
      // Automne : 24/10 09:00 CEST (UTC+2) → 26/10 09:00 CET (UTC+1).
      { maintenant: new Date("2026-10-20T10:00:00.000Z"), depart: "2026-10-24T07:00:00.000Z", jour: "2026-10-26", attendu: "2026-10-26T08:00:00.000Z" },
      // Printemps : 27/03 09:00 CET (UTC+1) → 30/03 09:00 CEST (UTC+2).
      { maintenant: new Date("2026-03-25T10:00:00.000Z"), depart: "2026-03-27T08:00:00.000Z", jour: "2026-03-30", attendu: "2026-03-30T07:00:00.000Z" },
    ];
    for (const c of cas) {
      const m = monde({ maintenant: c.maintenant, pubs: [pub({ date: c.depart })] });
      const r = await deplacerPublicationLocale(m.deps, demande({ nouveauJour: c.jour }));
      expect(r.ok, c.jour).toBe(true);
      expect(m.pubs.get(ID)!.date, c.jour).toBe(c.attendu);
    }
  });

  it("même jour : « inchangé », aucune écriture", async () => {
    const m = monde();
    const r = await deplacerPublicationLocale(m.deps, demande({ nouveauJour: "2026-11-12" }));
    expect(r.ok && r.etat).toBe("inchange");
    expect(m.appliques()).toBe(0);
  });

  it("un état d'envoi « absent » reste local : la date se déplace", async () => {
    const m = monde({ pubs: [pub({ etatEnvoi: "absent" })] });
    expect((await deplacerPublicationLocale(m.deps, demande())).ok).toBe(true);
  });

  it("un rejeu de la même clé ne déplace rien de plus", async () => {
    const m = monde();
    expect((await deplacerPublicationLocale(m.deps, demande())).ok).toBe(true);
    const date = m.pubs.get(ID)!.date;
    const encore = await deplacerPublicationLocale(m.deps, demande());
    expect(encore.ok && encore.etat).toBe("deja-fait");
    expect(m.pubs.get(ID)!.date).toBe(date);
    expect(m.appliques()).toBe(1);
  });
});

describe("publication locale · refus honnêtes, rien n'est écrit", () => {
  it("déjà chez le diffuseur : identifiant, adresse publiée, ou envoi commencé", async () => {
    for (const sur of [{ idExterne: "z-1" }, { urlPubliee: "https://exemple.fr/p" }, { envoiCommenceLe: "2026-11-10T09:00:00Z" }, { etatEnvoi: "envoye" as const }]) {
      const m = monde({ pubs: [pub(sur)] });
      const r = await deplacerPublicationLocale(m.deps, demande());
      expect(r, JSON.stringify(sur)).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.dejaChezDiffuseur });
      expect(m.appliques()).toBe(0);
    }
  });

  it("en cours d'envoi ou à vérifier : refus avant toute écriture", async () => {
    const enCours = monde({ pubs: [pub({ etatEnvoi: "en-cours" })] });
    expect(await deplacerPublicationLocale(enCours.deps, demande())).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.enCours });
    const aVerifier = monde({ pubs: [pub({ etatEnvoi: "a-verifier" })] });
    expect(await deplacerPublicationLocale(aVerifier.deps, demande())).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.aVerifier });
    expect(enCours.appliques() + aVerifier.appliques()).toBe(0);
  });

  it("ligne Zernio ou rapatriée : « déjà chez le diffuseur »", async () => {
    const zernio = monde({ pubs: [pub({ via: "zernio" })] });
    expect(await deplacerPublicationLocale(zernio.deps, demande())).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.dejaChezDiffuseur });
    const rapatriee = monde({ pubs: [pub({ via: "zernio", visuelId: undefined, rapatrieeLe: "2026-11-01T00:00:00Z" })] });
    expect(await deplacerPublicationLocale(rapatriee.deps, demande())).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.dejaChezDiffuseur });
    expect(zernio.appliques() + rapatriee.appliques()).toBe(0);
  });

  it("un envoi du même visuel et réseau occupe déjà la source : la ligne locale ne bouge pas", async () => {
    const m = monde({ pubs: [pub(), pub({ id: "pub_reel", via: "zernio", date: "2026-11-20T08:00:00.000Z" })] });
    // La ligne réelle est un autre id : elle n'est pas celle qu'on déplace.
    m.deps.publication = async (id) => (id === ID ? pub() : null);
    expect(await deplacerPublicationLocale(m.deps, demande())).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.dejaChezDiffuseur });
    expect(m.appliques()).toBe(0);
  });

  it("jour d'origine passé, nouveau jour passé ou illisible : refus", async () => {
    const originePassee = monde({ pubs: [pub({ date: "2026-11-10T08:00:00.000Z" })] });
    expect(await deplacerPublicationLocale(originePassee.deps, demande())).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.originePassee });
    for (const nouveauJour of ["2026-11-10", "2026-13-40", "demain", ""]) {
      const m = monde();
      const r = await deplacerPublicationLocale(m.deps, demande({ nouveauJour }));
      expect(r.ok, nouveauJour).toBe(false);
      expect(m.appliques(), nouveauJour).toBe(0);
    }
  });

  it("une vidéo garde son propre chemin ; un réseau incohérent est refusé", async () => {
    const video = monde({ pubs: [pub({ visuelId: undefined, videoId: "vid_1" })] });
    expect(await deplacerPublicationLocale(video.deps, demande())).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.nonProgrammee });
    const reseau = monde();
    expect(await deplacerPublicationLocale(reseau.deps, demande({ reseau: "facebook" }))).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.reseauDifferent });
    expect(video.appliques() + reseau.appliques()).toBe(0);
  });

  it("une écriture qui échoue ne fait pas croire au succès et ne note pas la demande comme faite", async () => {
    const m = monde({ ecritureEchoue: true });
    const r = await deplacerPublicationLocale(m.deps, demande());
    expect(r).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.echecEcriture });
    expect(m.marques.size).toBe(0);
  });
});

describe("publication locale · l'action serveur exige une clé de fiche et une clé de formulaire", () => {
  const serveur = vi.mocked(deplacerPublicationLocaleServeur);

  it("succès : la phrase du service, la page est rafraîchie", async () => {
    serveur.mockResolvedValueOnce({ ok: true, etat: "deplace", message: "Déplacée au 14/11.", publicationId: ID });
    const r = await deplacerPublicationLocaleAction(CLE_FICHE, "2026-11-14", "form-1");
    expect(r).toEqual({ ok: true, donnees: { publicationId: ID, message: "Déplacée au 14/11." } });
    expect(revalide.appels).toEqual(["/calendrier"]);
    expect(serveur.mock.calls[0][0]).toMatchObject({ publicationId: ID, reseau: "linkedin", nouveauJour: "2026-11-14", cle: "form-1" });
  });

  it("refus : code et phrase du service, aucun rafraîchissement", async () => {
    serveur.mockResolvedValueOnce({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.dejaChezDiffuseur });
    const r = await deplacerPublicationLocaleAction(CLE_FICHE, "2026-11-14", "form-1");
    expect(r).toEqual({ ok: false, message: PHRASES_DEPLACEMENT_LOCAL.dejaChezDiffuseur, code: CODES_DEPLACEMENT_LOCAL.refuse });
    expect(revalide.appels).toEqual([]);
  });

  it("une clé d'une autre origine ou une clé de formulaire illisible : refus, le service n'est pas appelé", async () => {
    serveur.mockClear();
    expect((await deplacerPublicationLocaleAction("creneau:c1|linkedin", "2026-11-14", "form-1")).ok).toBe(false);
    expect((await deplacerPublicationLocaleAction(CLE_FICHE, "2026-11-14", "")).ok).toBe(false);
    expect((await deplacerPublicationLocaleAction(CLE_FICHE, "2026-11-14", "a b")).ok).toBe(false);
    expect(serveur).not.toHaveBeenCalled();
  });
});


describe("publication locale · un créneau d'envoi vivant : la carte seule ne se déplace pas (le tour d'envoi lit le créneau)", () => {
  const cre = (sur: Record<string, unknown> = {}) => ({ id: "cre_vis_1", visuelId: "vis_1", statut: "valide", decalages: 0, heuresParReseau: { linkedin: "2026-11-12T08:00:00.000Z" }, ...sur });

  it("créneau programmé ou validé pour ce réseau : refus vers « Décaler », rien n'est écrit", async () => {
    for (const statut of ["valide", "programme"]) {
      const m = monde({ creneaux: [cre({ statut })] });
      const r = await deplacerPublicationLocale(m.deps, demande());
      expect(r, statut).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.creneauLie });
      expect(PHRASES_DEPLACEMENT_LOCAL.creneauLie).toContain("Décaler");
      expect(m.pubs.get(ID)!.date).toBe("2026-11-12T08:00:00.000Z");
      expect(m.appliques()).toBe(0);
    }
  });

  it("plusieurs créneaux candidats : refus aussi, jamais un choix au hasard", async () => {
    const m = monde({ creneaux: [cre({ id: "cre_a" }), cre({ id: "cre_b" })] });
    expect((await deplacerPublicationLocale(m.deps, demande())).ok).toBe(false);
    expect(m.appliques()).toBe(0);
  });

  it("créneau archivé, retiré, publié, en échec, vidéo, ou sans heure pour ce réseau : la carte seule se déplace comme avant", async () => {
    const autres = [cre({ statut: "archive" }), cre({ retireLe: "2026-11-01T00:00:00Z" }), cre({ statut: "publie" }), cre({ statut: "echec" }), cre({ videoId: "vid_1" }), cre({ heuresParReseau: { pinterest: "2026-11-12T08:00:00.000Z" } })];
    for (const c of autres) {
      const m = monde({ creneaux: [c] });
      expect((await deplacerPublicationLocale(m.deps, demande())).ok, JSON.stringify(c)).toBe(true);
      expect(m.pubs.get(ID)!.date).toBe("2026-11-14T08:00:00.000Z");
    }
  });
});
