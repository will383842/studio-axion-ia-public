/**
 * TC1 · le texte et le premier commentaire d'un créneau se corrigent AU BON ENDROIT : `c.textes[réseau]`, la seule chose que l'envoi
 * lit (publications.ts, branchement-envoi-calendrier.ts). Jamais dans le réglage `calendrier.fiche.<clé>`, que l'envoi ne lit pas.
 * Dépôts en mémoire, vraie garde de session, données fictives, aucun appel réel.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

process.env.SESSION_SECRET = "secret-fictif-de-test-pour-la-session-0123456789";

const temoin: { valeur?: string } = {};
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (temoin.valeur ? { value: temoin.valeur } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { depots, reinitialiserDepots } = await import("@/donnees/memoire");
const { signerJeton, DUREE_COURTE_SEC } = await import("@/lib/jeton-session");
const { enregistrerFicheEntreeAction } = await import("../../src/app/(studio)/calendrier/actions");
const { etatEnvoiDuCreneau } = await import("@/services/branchement-envoi-calendrier");
type CreneauEditorial = import("@/domaine/plan-editorial/types").CreneauEditorial;

const MIDI = "2026-11-11T11:00:00Z";
const CLE = "creneau:c1|facebook";

async function ouvrirSession(): Promise<void> {
  const jti = "session-fictive";
  const maintenant = new Date().toISOString();
  await depots().sessions.enregistrer({ id: jti, jti, appareil: "essai", ip: "local", resterConnecte: false, expireLe: new Date(Date.now() + 3_600_000).toISOString(), derniereActivite: maintenant, creeLe: maintenant, modifieLe: maintenant });
  temoin.valeur = await signerJeton({ jti, rc: false }, DUREE_COURTE_SEC);
}

async function creneau(p: Partial<CreneauEditorial> = {}): Promise<CreneauEditorial> {
  return depots().creneauxEditoriaux.enregistrer({
    id: "c1", jourVise: "2026-11-12", compteCible: "compte-fictif", statut: "a_valider", decalages: 0,
    heuresParReseau: { facebook: "2026-11-12T08:00:00Z", instagram: "2026-11-12T08:00:00Z", tiktok: "2026-11-12T08:00:00Z", pinterest: "2026-11-12T08:00:00Z" },
    ...p,
  });
}
const relire = async () => (await depots().creneauxEditoriaux.obtenir("c1"))!;
const reglagesFiche = async () => (await depots().parametres.lister((p) => p.id.startsWith("calendrier.fiche."))).length;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(MIDI));
  reinitialiserDepots();
  await ouvrirSession();
});
afterEach(() => vi.useRealTimers());

describe("TC1 · enregistrerFicheEntreeAction sur un créneau", () => {
  it("écrit c.textes.facebook (texte et premier commentaire) et aucun réglage calendrier.fiche.*", async () => {
    await creneau();
    const r = await enregistrerFicheEntreeAction(CLE, { texte: "Texte corrigé.", premierCommentaire: "Commentaire corrigé." });
    expect(r).toMatchObject({ ok: true, donnees: { modifie: true } });
    expect((await relire()).textes?.facebook).toEqual({ texte: "Texte corrigé.", premierCommentaire: "Commentaire corrigé." });
    expect(await reglagesFiche()).toBe(0);
  });

  it("garde le texte et les autres réseaux quand on ne change que le premier commentaire", async () => {
    await creneau({ textes: { facebook: { texte: "Texte d'origine.", premierCommentaire: "" }, instagram: { texte: "Texte IG.", premierCommentaire: "" } } });
    await enregistrerFicheEntreeAction(CLE, { texte: "Texte d'origine.", premierCommentaire: "Ajout." });
    const c = await relire();
    expect(c.textes?.facebook).toEqual({ texte: "Texte d'origine.", premierCommentaire: "Ajout." });
    expect(c.textes?.instagram).toEqual({ texte: "Texte IG.", premierCommentaire: "" });
  });

  it("un créneau validé repasse « à valider » : plus de trace de validation, le texte change", async () => {
    await creneau({ statut: "valide", valideeLe: "2026-11-10T09:00:00Z", valideePar: "fondateur", textes: { facebook: { texte: "Ancien texte.", premierCommentaire: "" } } });
    const r = await enregistrerFicheEntreeAction(CLE, { texte: "Nouveau texte.", premierCommentaire: "" });
    expect(r).toMatchObject({ ok: true, donnees: { modifie: true, aRevalider: true } });
    const c = await relire();
    expect(c.statut).toBe("a_valider");
    expect(c.valideeLe).toBeUndefined();
    expect(c.textes?.facebook?.texte).toBe("Nouveau texte.");
    expect(await reglagesFiche()).toBe(0);
  });

  it("l'état d'envoi ne dit plus « à compléter » une fois le texte enregistré", async () => {
    await creneau();
    expect((await etatEnvoiDuCreneau(await relire(), "facebook")).aCompleter).toBeTruthy();
    await enregistrerFicheEntreeAction(CLE, { texte: "Texte prêt.", premierCommentaire: "" });
    expect((await etatEnvoiDuCreneau(await relire(), "facebook")).aCompleter).toBeUndefined();
  });

  it("refuse un premier commentaire sur un réseau qui ne le transmet pas (TikTok, Pinterest) : 0 écriture", async () => {
    await creneau();
    for (const reseau of ["tiktok", "pinterest"]) {
      const r = await enregistrerFicheEntreeAction(`creneau:c1|${reseau}`, { texte: "Texte.", premierCommentaire: "Commentaire." });
      expect(r.ok).toBe(false);
    }
    expect((await relire()).textes).toBeUndefined();
    expect(await reglagesFiche()).toBe(0);
  });

  it("créneau publié ou programmé : refus, rien n'est écrit", async () => {
    for (const statut of ["publie", "programme"] as const) {
      reinitialiserDepots();
      await ouvrirSession();
      await creneau({ statut });
      expect(await enregistrerFicheEntreeAction(CLE, { texte: "Texte pirate." })).toMatchObject({ ok: false, code: "FICHE_VERROUILLEE" });
      expect((await relire()).textes).toBeUndefined();
    }
  });

  it("bloquant 1 : A → B → A → valider → B ne se perd pas en silence (clé de rejeu liée à l'état de départ)", async () => {
    await creneau({ statut: "valide", valideeLe: "2026-11-10T09:00:00Z", valideePar: "fondateur", textes: { facebook: { texte: "Texte A.", premierCommentaire: "" } } });
    expect(await enregistrerFicheEntreeAction(CLE, { texte: "Texte B.", premierCommentaire: "" })).toMatchObject({ ok: true });
    expect((await relire()).statut).toBe("a_valider");
    expect(await enregistrerFicheEntreeAction(CLE, { texte: "Texte A.", premierCommentaire: "" })).toMatchObject({ ok: true });
    await depots().creneauxEditoriaux.enregistrer({ ...(await relire()), statut: "valide", valideeLe: "2026-11-10T10:00:00Z", valideePar: "fondateur" });
    const r = await enregistrerFicheEntreeAction(CLE, { texte: "Texte B.", premierCommentaire: "" });
    const c = await relire();
    // Soit B est écrit (et le créneau repasse à valider), soit un refus clair : jamais « Enregistré » avec A encore en place.
    if (r.ok) expect(c.textes?.facebook?.texte).toBe("Texte B.");
    else expect(r.code).toBe("FICHE_VERROUILLEE");
    expect(c.statut === "valide" && c.textes?.facebook?.texte === "Texte A." && r.ok).toBe(false);
  });

  it("bloquant 2 : créneau pas encore validé, texte trop long pour Pinterest → refus, 0 écriture", async () => {
    await creneau();
    const r = await enregistrerFicheEntreeAction("creneau:c1|pinterest", { texte: "x".repeat(4000) });
    expect(r.ok).toBe(false);
    expect((await relire()).textes).toBeUndefined();
  });
});
