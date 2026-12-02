/** Une épingle = UNE carte, même quand Zernio a confirmé « publiée ». Dépôts en mémoire, données fictives. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { raisonPasChezZernio } from "@/components/calendrier/CarteEntreeCalendrier";
import { entreeDepuisPublication } from "@/components/calendrier/apercu-reseau";
import { ecarterDoublonsEnvoi } from "@/domaine/doublon-envoi";

vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({})) }));
const { depots, reinitialiserDepots } = await import("@/donnees/memoire");
const { listerCalendrier } = await import("@/services/publications");
const { listerEntrees } = await import("@/services/calendrier");

const T = "2026-12-02T07:30:00.000Z";
const base = { reseau: "pinterest", date: T, texte: "Audit IA", creeLe: "2026-11-20T10:00:00.000Z", modifieLe: "2026-11-20T10:00:00.000Z" };
const A = (o = {}) => ({ ...base, id: "pub_envoi:vis_ep1:pinterest:v0", visuelId: "vis_ep1", statut: "programmee", via: "manuel", ...o });
const B = (o = {}) => ({ ...base, id: "pub-b1", visuelId: "vis_ep1", statut: "programmee", via: "zernio", canalId: "c1:pin:b1", etatEnvoi: "envoye", idExterne: "z1", cleEnvoi: "k".repeat(64), ...o });

async function ids(): Promise<{ cal: string[]; ent: string[] }> {
  const cal = (await listerCalendrier("2026-12-01T00:00:00.000Z", "2026-12-10T23:59:59.000Z")).flatMap((j) => j.publications.map((p) => p.id));
  const ent = (await listerEntrees({ publications: depots().publications, creneaux: depots().creneauxEditoriaux, videos: depots().videos, visuels: depots().visuels } as never, "2026-12-01", "2026-12-10")).map((e) => e.cle.replace("publication:", ""));
  return { cal, ent };
}
async function poser(...l: object[]) { for (const p of l) await depots().publications.enregistrer(p as never); }

beforeEach(async () => {
  reinitialiserDepots();
  for (const p of await depots().publications.lister()) await depots().publications.supprimer(p.id);
});

describe("listerCalendrier et listerEntrees", () => {
  it("A programmee + B envoyee : une carte (non-régression)", async () => {
    await poser(A(), B());
    expect(await ids()).toEqual({ cal: ["pub-b1"], ent: ["pub-b1"] });
  });
  it("A publiee + B publiee : une carte, B", async () => {
    await poser(A({ statut: "publiee" }), B({ statut: "publiee" }));
    expect(await ids()).toEqual({ cal: ["pub-b1"], ent: ["pub-b1"] });
  });
  it("A seule (vis_ep2) reste, publiee ou programmee", async () => {
    await poser(A({ id: "pub_envoi:vis_ep2:pinterest:v0", visuelId: "vis_ep2", date: "2026-12-03T11:30:00.000Z" }), A({ id: "pub_envoi:vis_ep2:pinterest:v1", visuelId: "vis_ep2", statut: "publiee" }));
    const r = await ids();
    expect(r.cal.length).toBe(2);
    expect(r.ent.length).toBe(2);
  });
  it("A publiee avec urlPubliee n'est pas écartée", async () => {
    await poser(A({ statut: "publiee", urlPubliee: "https://exemple.test/p" }), B());
    expect((await ids()).cal.sort()).toEqual(["pub-b1", "pub_envoi:vis_ep1:pinterest:v0"]);
  });
  it("même visuel à deux dates : deux cartes", async () => {
    await poser(A(), B(), A({ id: "pub_envoi:vis_ep1:pinterest:v1", date: "2026-12-05T07:30:00.000Z" }), B({ id: "pub-b2", date: "2026-12-05T07:30:00.000Z", idExterne: "z2", cleEnvoi: "j".repeat(64) }));
    expect((await ids()).cal.sort()).toEqual(["pub-b1", "pub-b2"]);
  });
  it("B refusée + B envoyée : l'envoyée seule ; B refusée seule reste", async () => {
    await poser(B({ id: "pub-r", etatEnvoi: "refuse", idExterne: undefined, cleEnvoi: undefined }), B());
    expect((await ids()).cal).toEqual(["pub-b1"]);
    await depots().publications.supprimer("pub-b1");
    expect((await ids()).cal).toEqual(["pub-r"]);
  });
  it("rapatriée zr_ de même idExterne : une carte ; sans B : reste", async () => {
    const zr = { ...base, id: "zr_1", via: "zernio", statut: "programmee", idExterne: "z1", rapatrieeLe: "2026-12-01T00:00:00.000Z" };
    await poser(B(), zr);
    expect((await ids()).cal).toEqual(["pub-b1"]);
    await depots().publications.supprimer("pub-b1");
    expect((await ids()).cal).toEqual(["zr_1"]);
  });
});

describe("rapprochement A/B : canal, jour de Paris, un seul B par A", () => {
  it("deux B même visuel même jour, canaux différents : deux cartes", async () => {
    await poser(B(), B({ id: "pub-b2", canalId: "c2:pin:b2", idExterne: "z2", cleEnvoi: "j".repeat(64) }));
    expect((await ids()).cal.sort()).toEqual(["pub-b1", "pub-b2"]);
  });
  it("B refusée sur un tableau reste malgré un B envoyé sur un autre", async () => {
    await poser(B(), B({ id: "pub-r", canalId: "c2:pin:b2", etatEnvoi: "refuse", idExterne: undefined, cleEnvoi: undefined }));
    expect((await ids()).cal.sort()).toEqual(["pub-b1", "pub-r"]);
  });
  it("B d'une autre date que A : une carte (B)", async () => {
    await poser(A(), B({ date: "2026-12-06T07:30:00.000Z" }));
    expect((await ids()).cal).toEqual(["pub-b1"]);
  });
  it("frontière de jour à Paris : A 23:30 UTC (le 3 à Paris) et B 07:00 UTC le 3 = même jour, une carte", () => {
    const a = A({ date: "2026-12-02T23:30:00.000Z" });
    const b = B({ date: "2026-12-03T07:00:00.000Z" });
    expect(ecarterDoublonsEnvoi([a, b] as never, [b] as never).map((p) => p.id)).toEqual(["pub-b1"]);
  });
  it("jour de Paris : a1 à 23:30 UTC (le 3 à Paris) est couverte par b du 3, a0 du 2 reste", () => {
    const a0 = A({ date: "2026-12-02T10:00:00.000Z" });
    const a1 = A({ id: "pub_envoi:vis_ep1:pinterest:v1", date: "2026-12-02T23:30:00.000Z" });
    const b = B({ date: "2026-12-03T07:00:00.000Z" });
    expect(ecarterDoublonsEnvoi([a0, a1, b] as never, [b] as never).map((p) => p.id).sort()).toEqual(["pub-b1", "pub_envoi:vis_ep1:pinterest:v0"]);
  });
  it("B du même visuel 20 jours plus tard : A reste (deux cartes)", () => {
    const a = A();
    const b = B({ date: "2026-12-22T07:30:00.000Z" });
    expect(ecarterDoublonsEnvoi([a, b] as never, [b] as never).map((p) => p.id).sort()).toEqual(["pub-b1", "pub_envoi:vis_ep1:pinterest:v0"]);
  });
  it("A v0 + A v1 + un seul B : v1 reste", () => {
    const a0 = A({ date: "2026-12-02T07:30:00.000Z" });
    const a1 = A({ id: "pub_envoi:vis_ep1:pinterest:v1", date: "2026-12-02T15:30:00.000Z" });
    const b = B();
    expect(ecarterDoublonsEnvoi([a0, a1, b] as never, [b] as never).map((p) => p.id).sort()).toEqual(["pub-b1", "pub_envoi:vis_ep1:pinterest:v1"]);
  });
});

describe("A + B + C rapatriée", () => {
  it("une seule carte, B", async () => {
    const zr = { ...base, id: "zr_3", via: "zernio", statut: "programmee", idExterne: "z1", rapatrieeLe: "2026-12-01T00:00:00.000Z" };
    await poser(A(), B(), zr);
    expect(await ids()).toEqual({ cal: ["pub-b1"], ent: ["pub-b1"] });
  });
});

describe("ecarterDoublonsEnvoi (pur)", () => {
  it("rapatriée de même cleEnvoi écartée", () => {
    const zr = { ...B({ id: "zr_2", visuelId: undefined, idExterne: "autre" }), rapatrieeLe: "2026-12-01T00:00:00.000Z" };
    expect(ecarterDoublonsEnvoi([B(), zr] as never, []).map((p) => p.id)).toEqual(["pub-b1"]);
  });
});

describe("badge « Pas chez Zernio »", () => {
  const carte = { etat: "programme", jour: "2026-12-04" };
  it("entrée envoyée chez Zernio : pas de badge", () => {
    expect(raisonPasChezZernio({ ...carte, envoyeChezZernio: true }, "2026-12-02")).toBeUndefined();
  });
  it("ligne A programmée à J+2 : badge conservé", () => {
    expect(raisonPasChezZernio(carte, "2026-12-02")).toMatch(/Pas chez Zernio/);
  });
  it("entreeDepuisPublication pose le champ sans chezDiffuseur", () => {
    const e = entreeDepuisPublication({ ...B(), statut: "programmee" } as never);
    expect(e.envoyeChezZernio).toBe(true);
    expect(e.chezDiffuseur).toBeUndefined();
    expect(entreeDepuisPublication(A() as never).envoyeChezZernio).toBeUndefined();
  });

  it("envoi Zernio hors plage : la ligne locale porte envoiConnu (jamais Manquée) ; sans envoi, non", async () => {
    // Envoi à 6 jours (11 déc.), hors de la plage : connu. Au-delà de 7 jours il ne compte plus (voir plus bas).
    await poser(A({ date: "2026-12-05T07:30:00.000Z" }), B({ date: "2026-12-11T07:30:00.000Z" }));
    const j = (await listerCalendrier("2026-12-01T00:00:00.000Z", "2026-12-10T23:59:59.000Z")).flatMap((x) => x.publications);
    expect(j.map((p) => p.id)).toEqual(["pub_envoi:vis_ep1:pinterest:v0"]);
    expect(j[0].envoiConnu).toBe(true);
  });
  it("ligne locale seule : pas d'envoiConnu", async () => {
    await poser(A());
    const j = (await listerCalendrier("2026-12-01T00:00:00.000Z", "2026-12-10T23:59:59.000Z")).flatMap((x) => x.publications);
    expect(j[0].envoiConnu).toBeUndefined();
  });
  it("envoi visible : la ligne locale est écartée", async () => {
    await poser(A(), B());
    expect((await ids()).cal).toEqual(["pub-b1"]);
  });
});

describe("envoiConnu : envois utiles à 7 jours au plus", () => {
  const ligne = () => A({ date: "2026-12-05T07:30:00.000Z" });
  // Envoi hors de la plage affichée (après le 10) : il ne couvre pas la ligne, mais peut la rendre « connue ».
  const envoiHors = (o = {}) => B({ id: "pub-h1", date: "2026-12-11T07:30:00.000Z", ...o });
  async function connue(): Promise<boolean | undefined> {
    const cal = await listerCalendrier("2026-12-01T00:00:00.000Z", "2026-12-10T23:59:59.000Z");
    return cal.flatMap((j) => j.publications).find((p) => p.id === "pub_envoi:vis_ep1:pinterest:v0")?.envoiConnu;
  }
  it("envoi envoyé à 6 jours : connue", async () => {
    await poser(ligne(), envoiHors());
    expect(await connue()).toBe(true);
  });
  it("envoi refusé : pas connue", async () => {
    await poser(ligne(), envoiHors({ etatEnvoi: "refuse", idExterne: undefined }));
    expect(await connue()).toBeUndefined();
  });
  it("envoi à 8 jours : pas connue", async () => {
    await poser(ligne(), envoiHors({ date: "2026-12-13T07:30:00.000Z" }));
    expect(await connue()).toBeUndefined();
  });
});

