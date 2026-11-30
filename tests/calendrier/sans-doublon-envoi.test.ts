/** Une épingle = UNE carte au calendrier : la ligne « manuel » de programmerVisuel s'efface devant la Publication d'envoi (zernio) du même visuel. Dépôts en mémoire, données fictives. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ecarterDoublonsEnvoi, estLigneDeProgrammation } from "@/domaine/doublon-envoi";

vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({})) }));
const { depots, reinitialiserDepots } = await import("@/donnees/memoire");
const { listerCalendrier } = await import("@/services/publications");
const { listerEntrees } = await import("@/services/calendrier");

const T = "2026-11-30T07:30:00.000Z";
const base = { reseau: "pinterest", date: T, texte: "Audit IA aux Ulis", creeLe: "2026-11-20T10:00:00.000Z", modifieLe: "2026-11-20T10:00:00.000Z" };
const ligne = { ...base, id: "pub_envoi:vis_ep-1:pinterest:v0", visuelId: "vis_ep-1", statut: "programmee", via: "manuel" };
const envoi = { ...base, id: "pub-abc123", visuelId: "vis_ep-1", statut: "brouillon", via: "zernio", canalId: "c1:pin:b1", etatEnvoi: "envoye", idExterne: "z1", cleEnvoi: "k".repeat(64) };

beforeEach(async () => {
  reinitialiserDepots();
  // Les publications de démonstration tombent dans la plage testée (dates relatives à aujourd'hui) : on part d'un dépôt
  // vide, sinon « une seule carte » et « rien n'est supprimé » compteraient aussi pub-5 à pub-8.
  for (const p of await depots().publications.lister()) await depots().publications.supprimer(p.id);
});

describe("ecarterDoublonsEnvoi (pur)", () => {
  it("reconnaît la ligne de programmation", () => {
    expect(estLigneDeProgrammation(ligne as never)).toBe(true);
    expect(estLigneDeProgrammation(envoi as never)).toBe(false);
    expect(estLigneDeProgrammation({ ...ligne, idExterne: "z" } as never)).toBe(false);
  });
  it("écarte la ligne quand l'envoi du même visuel et réseau existe", () => {
    expect(ecarterDoublonsEnvoi([ligne, envoi] as never, [envoi] as never).map((p) => p.id)).toEqual(["pub-abc123"]);
  });
  it("garde la ligne sans envoi, ou si l'envoi a échoué / refusé, ou autre réseau / autre visuel", () => {
    expect(ecarterDoublonsEnvoi([ligne] as never, []).length).toBe(1);
    expect(ecarterDoublonsEnvoi([ligne] as never, [{ ...envoi, etatEnvoi: "refuse" }] as never).length).toBe(1);
    expect(ecarterDoublonsEnvoi([ligne] as never, [{ ...envoi, statut: "echec" }] as never).length).toBe(1);
    expect(ecarterDoublonsEnvoi([ligne] as never, [{ ...envoi, reseau: "linkedin" }] as never).length).toBe(1);
    expect(ecarterDoublonsEnvoi([ligne] as never, [{ ...envoi, visuelId: "autre" }] as never).length).toBe(1);
  });
  it("ne touche pas une publication manuelle d'une vidéo", () => {
    const v = { ...ligne, id: "p2", visuelId: undefined, videoId: "vid1" };
    expect(ecarterDoublonsEnvoi([v] as never, [{ ...envoi, visuelId: undefined, videoId: "vid1" }] as never).length).toBe(1);
  });
});

describe("calendrier : une seule carte par épingle", () => {
  it("listerCalendrier : seule la publication d'envoi reste", async () => {
    await depots().publications.enregistrer(ligne as never);
    await depots().publications.enregistrer(envoi as never);
    const jours = await listerCalendrier("2026-11-30T00:00:00.000Z", "2026-12-06T23:59:59.000Z");
    expect(jours.flatMap((j) => j.publications.map((p) => p.id))).toEqual(["pub-abc123"]);
  });
  it("listerCalendrier : sans envoi, la ligne reste visible", async () => {
    await depots().publications.enregistrer(ligne as never);
    const jours = await listerCalendrier("2026-11-30T00:00:00.000Z", "2026-12-06T23:59:59.000Z");
    expect(jours.flatMap((j) => j.publications.map((p) => p.id))).toEqual(["pub_envoi:vis_ep-1:pinterest:v0"]);
  });
  it("listerEntrees : une seule entrée de publication", async () => {
    await depots().publications.enregistrer(ligne as never);
    await depots().publications.enregistrer(envoi as never);
    const d = depots();
    const e = await listerEntrees({ publications: d.publications, creneaux: d.creneauxEditoriaux, videos: d.videos, visuels: d.visuels } as never, "2026-11-30", "2026-12-06");
    expect(e.filter((x) => x.origine === "publication").map((x) => x.cle)).toEqual(["publication:pub-abc123"]);
  });
  it("rien n'est supprimé du dépôt", async () => {
    await depots().publications.enregistrer(ligne as never);
    await depots().publications.enregistrer(envoi as never);
    await listerCalendrier("2026-11-30T00:00:00.000Z", "2026-12-06T23:59:59.000Z");
    expect((await depots().publications.lister()).length).toBe(2);
  });
});
