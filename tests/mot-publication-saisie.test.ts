/** T10 PR4 : saisie du mot à commenter d'une publication. Dépôts en mémoire, vraie garde de session, rien d'envoyé. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

process.env.SESSION_SECRET = "secret-fictif-de-test-pour-la-session-0123456789";
const temoin: { valeur?: string } = {};
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (temoin.valeur ? { value: temoin.valeur } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const site: { valeur: unknown } = { valeur: null };
vi.mock("@/services/cibles-site", () => ({ lireCiblesSite: async () => site.valeur }));
const guideCat = (code: string, actif = true) => ({ code, type: "guide", titre: code, actif, test: false });

const { depots, reinitialiserDepots } = await import("@/donnees/memoire");
const { signerJeton, DUREE_COURTE_SEC } = await import("@/lib/jeton-session");
const { enregistrerMotPublicationAction } = await import("../src/app/(studio)/calendrier/actions/enregistrer-mot");
const { verifierMotPublication } = await import("@/services/mot-publication-saisie");
type Publication = import("@/domaine/types").Publication;

const MIDI = "2026-11-11T11:00:00Z";
const cle = (id: string, reseau: string) => `publication:${id}|${reseau}`;

async function session(): Promise<void> {
  const jti = "session-fictive";
  await depots().sessions.enregistrer({ id: jti, jti, appareil: "essai", ip: "local", resterConnecte: false, expireLe: new Date(Date.now() + 3_600_000).toISOString(), derniereActivite: MIDI, creeLe: MIDI, modifieLe: MIDI });
  temoin.valeur = await signerJeton({ jti, rc: false }, DUREE_COURTE_SEC);
}
const pub = (id: string, p: Partial<Publication> = {}): Promise<Publication> =>
  depots().publications.enregistrer({ id, creeLe: MIDI, modifieLe: MIDI, videoId: "v", reseau: "instagram", statut: "programme", via: "zernio", date: "2026-11-12T08:00:00Z", texte: "Tapez GUIDE pour le recevoir.", ...p } as Publication);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(MIDI));
  reinitialiserDepots();
  temoin.valeur = undefined;
  site.valeur = { catalogue: ["guide-a", "g1", "g2"].map((c) => guideCat(c)), liaisons: [], luLe: 0, ignores: 0, depuisCopie: false };
});
afterEach(() => vi.useRealTimers());

describe("enregistrerMotPublicationAction", () => {
  it("sans session : redirection, rien d'écrit", async () => {
    await pub("p1");
    await expect(enregistrerMotPublicationAction(cle("p1", "instagram"), "GUIDE")).rejects.toMatchObject({ digest: expect.stringContaining("/connexion") });
    expect((await depots().publications.obtenir("p1"))?.motCommentaire).toBeUndefined();
  });

  it("enregistre le mot normalisé et le guide, sans allumer la réponse automatique", async () => {
    await session();
    await pub("p1", { texte: "Tapez GUIDE pour le recevoir." });
    const r = await enregistrerMotPublicationAction(cle("p1", "instagram"), " guide! ", "guide-a");
    expect(r).toMatchObject({ ok: true, donnees: { motCommentaire: "GUIDE", guideId: "guide-a" } });
    const p = await depots().publications.obtenir("p1");
    expect(p).toMatchObject({ motCommentaire: "GUIDE", guideId: "guide-a" });
    expect(p?.reponseAutoMot).toBeUndefined();
    expect(p?.statut).toBe("programme");
  });

  it("refuse en français un mot absent de la légende, sans écrire", async () => {
    await session();
    await pub("p1", { texte: "Un texte sans le mot." });
    const r = await enregistrerMotPublicationAction(cle("p1", "instagram"), "GUIDE");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/apparaître dans la légende/);
    expect((await depots().publications.obtenir("p1"))?.motCommentaire).toBeUndefined();
  });

  it("refuse une Story et un réseau sans mot", async () => {
    await session();
    await pub("s1", { story: true, texte: "GUIDE" });
    await pub("l1", { reseau: "linkedin", texte: "GUIDE" });
    for (const [id, reseau] of [["s1", "instagram"], ["l1", "linkedin"]]) {
      const r = await enregistrerMotPublicationAction(cle(id, reseau), "GUIDE");
      expect(r.ok).toBe(false);
      expect((await depots().publications.obtenir(id))?.motCommentaire).toBeUndefined();
    }
  });

  it("refuse un conflit de guide sur le même réseau, accepte le même guide ou un autre réseau", async () => {
    await session();
    await pub("a", { texte: "Tapez GUIDE.", motCommentaire: "GUIDE", guideId: "g1" });
    await pub("b", { texte: "Tapez GUIDE.", reseau: "instagram" });
    await pub("c", { texte: "Tapez GUIDE.", reseau: "facebook" });
    const refus = await enregistrerMotPublicationAction(cle("b", "instagram"), "GUIDE", "g2");
    expect(refus.ok).toBe(false);
    if (!refus.ok) expect(refus.message).toMatch(/déjà utilisé/);
    expect((await depots().publications.obtenir("b"))?.motCommentaire).toBeUndefined();
    expect((await enregistrerMotPublicationAction(cle("b", "instagram"), "GUIDE", "g1")).ok).toBe(true);
    expect((await enregistrerMotPublicationAction(cle("c", "facebook"), "GUIDE", "g2")).ok).toBe(true);
  });

  it("un mot vide retire le mot et le guide", async () => {
    await session();
    await pub("p1", { texte: "Tapez GUIDE.", motCommentaire: "GUIDE", guideId: "g1" });
    expect((await enregistrerMotPublicationAction(cle("p1", "instagram"), "  ")).ok).toBe(true);
    const p = await depots().publications.obtenir("p1");
    expect(p?.motCommentaire).toBeUndefined();
    expect(p?.guideId).toBeUndefined();
  });

  it("guide non fourni : le guide déjà rangé est conservé", async () => {
    await session();
    await pub("p1", { texte: "Tapez GUIDE.", motCommentaire: "GUIDE", guideId: "g1" });
    await enregistrerMotPublicationAction(cle("p1", "instagram"), "GUIDE");
    expect((await depots().publications.obtenir("p1"))?.guideId).toBe("g1");
  });

  it("refuse une clé de créneau ou une publication introuvable", async () => {
    await session();
    expect((await enregistrerMotPublicationAction("creneau:x|instagram", "GUIDE")).ok).toBe(false);
    expect((await enregistrerMotPublicationAction(cle("inconnue", "instagram"), "GUIDE")).ok).toBe(false);
  });
});

describe("enregistrerMotPublicationAction : état de la publication et guide", () => {
  const ecrit = async (id: string) => (await depots().publications.obtenir(id))?.motCommentaire;
  it.each([
    ["statut programmee", { statut: "programmee" }],
    ["idExterne présent", { idExterne: "zer_1" }],
    ["etatEnvoi en-cours", { etatEnvoi: "en-cours" }],
    ["statut publiee", { statut: "publiee" }],
    ["statut echec", { statut: "echec" }],
    ["statut annule", { statut: "annule" }],
  ])("refuse sans écrire : %s", async (_n, champs) => {
    await session();
    await pub("p1", champs as Partial<Publication>);
    const r = await enregistrerMotPublicationAction(cle("p1", "instagram"), "GUIDE");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/confiée|partie|introuvable/);
    expect(await ecrit("p1")).toBeUndefined();
  });

  it.each([[42], [{}], [["g1"]], ["x".repeat(81)], ["inconnu"]])("guide refusé sans lever ni écrire : %j", async (g) => {
    await session();
    await pub("p1");
    const r = await enregistrerMotPublicationAction(cle("p1", "instagram"), "GUIDE", g);
    expect(r.ok).toBe(false);
    expect(await ecrit("p1")).toBeUndefined();
  });

  it("refuse un élément actif du catalogue qui n'est pas de type guide (adresse)", async () => {
    await session();
    await pub("p1");
    site.valeur = { catalogue: [{ code: "adr-1", type: "adresse", titre: "Adresse", actif: true, test: false }], liaisons: [], luLe: 0, ignores: 0, depuisCopie: false };
    const r = await enregistrerMotPublicationAction(cle("p1", "instagram"), "GUIDE", "adr-1");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/introuvable ou inactif/);
    expect(await ecrit("p1")).toBeUndefined();
  });

  it("refuse clairement si le catalogue du site est indisponible", async () => {
    await session();
    await pub("p1");
    site.valeur = null;
    const r = await enregistrerMotPublicationAction(cle("p1", "instagram"), "GUIDE", "g1");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/indisponible/);
    expect(await ecrit("p1")).toBeUndefined();
  });

  it("préserve texte, idExterne vide, visuelId et autres champs après écriture", async () => {
    await session();
    await pub("p1", { visuelId: "vis-1", texte: "Tapez GUIDE pour le recevoir.", hashtags: ["a"] } as Partial<Publication>);
    expect((await enregistrerMotPublicationAction(cle("p1", "instagram"), "GUIDE", "g1")).ok).toBe(true);
    expect(await depots().publications.obtenir("p1")).toMatchObject({ visuelId: "vis-1", texte: "Tapez GUIDE pour le recevoir.", statut: "programme", videoId: "v", motCommentaire: "GUIDE", guideId: "g1" });
  });

  it("refuse si la publication est confiée entre la lecture et l'écriture (relecture avant écriture)", async () => {
    await session();
    await pub("p1");
    const d = depots();
    const vrai = d.publications.obtenir.bind(d.publications);
    let n = 0;
    vi.spyOn(d.publications, "obtenir").mockImplementation(async (id: string) => {
      const p = await vrai(id);
      return ++n >= 2 && p ? ({ ...p, idExterne: "zer_9" } as Publication) : p;
    });
    const r = await enregistrerMotPublicationAction(cle("p1", "instagram"), "GUIDE");
    expect(r.ok).toBe(false);
    expect(await vrai("p1").then((p) => p?.motCommentaire)).toBeUndefined();
  });
});

describe("enregistrerMotPublicationAction : vérification sur la publication relue", () => {
  it("vérifie le mot contre la légende fraîche (relue sous verrou), pas contre celle lue avant", async () => {
    await session();
    await pub("p1");
    const d = depots();
    const vrai = d.publications.obtenir.bind(d.publications);
    let n = 0;
    vi.spyOn(d.publications, "obtenir").mockImplementation(async (id: string) => {
      const p = await vrai(id);
      return ++n >= 2 && p ? ({ ...p, texte: "Légende réécrite sans le mot." } as Publication) : p;
    });
    const r = await enregistrerMotPublicationAction(cle("p1", "instagram"), "GUIDE");
    expect(r.ok).toBe(false);
    expect(await vrai("p1").then((p) => p?.motCommentaire)).toBeUndefined();
  });
});

describe("verifierMotPublication (pur)", () => {
  const base = { id: "p", reseau: "facebook", texte: "Tapez GUIDE ici." } as Publication;
  it("refuse « comment… » dans la légende", () => {
    const v = verifierMotPublication({ ...base, texte: "Commentez GUIDE" }, "", [], { mot: "GUIDE" });
    expect(v.ok).toBe(false);
  });
  it("refuse un mot invalide", () => {
    expect(verifierMotPublication(base, "", [], { mot: "deux mots" }).ok).toBe(false);
  });
});
