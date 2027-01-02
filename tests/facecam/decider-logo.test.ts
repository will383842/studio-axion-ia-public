/** D-12b : un Oui ou un Non par logo. Logos et manifeste inventés. */
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formeEmpreinte } from "@/briques/motion/logos-outils/permis";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";
import { reinitialiserDepots } from "@/donnees/memoire";
import { depots, ecrireParametre, lireParametre } from "@/services/_commun";

const dessin = (fill: string): DessinLogo => ({ vue: [0, 0, 24, 24], noeuds: [["path", { d: "M1 1h22v22z", fill }]] });
const DESSINS: Record<string, DessinLogo> = { claude: dessin("#123456"), notion: dessin("#0000ff"), zapier: dessin("#ff0000"), make: dessin("#00ff00"), gmail: dessin("#abcdef") };
const empreinte = (outil: string) => createHash("sha256").update(formeEmpreinte(DESSINS[outil]!)).digest("hex");
const monde = { session: true, manifeste: [] as unknown[] };
const entree = (outil: string, statut = "valide", plus: Record<string, unknown> = {}) => ({ outil, statut, empreinteSha256: empreinte(outil), adresseCharte: "https://marque.exemple/charte", reglesCharte: "Le logo peut être cité tel quel.", ...plus });

vi.mock("server-only", () => ({}));
vi.mock("@/services/auth", () => ({
  exigerSession: async () => {
    if (!monde.session) throw new Error("sans session");
    return { id: "s-1" };
  },
}));
vi.mock("@/briques/motion/logos-outils/manifeste", async (original) => ({
  ...(await original<typeof import("@/briques/motion/logos-outils/manifeste")>()),
  get MANIFESTE_LOGOS() {
    return monde.manifeste;
  },
  controlerEntreeLogo: () => [],
}));
vi.mock("@/briques/sous-titres/logos-des-outils", () => ({
  LOGO_DES_OUTILS: { claude: "claude" },
  dessinLogoOutil: (id: string) => DESSINS[id] ?? null,
}));

const { deciderLogo, listerLogos, tableLogosPermis } = await import("@/services/logos-outils");

const ORDRE = ["a-valider", "dessin-change", "deja-accepte", "accepte", "refuse", "conditions-inconnues", "interdit"];
const lignes = () => lireParametre<{ outil: string; decision: string }[]>("logosOutils.decisions", []);
const etats = async () => Object.fromEntries((await listerLogos()).map((l) => [l.outil, l.etat]));

beforeEach(() => {
  reinitialiserDepots();
  monde.session = true;
  monde.manifeste = [entree("claude"), entree("notion"), entree("zapier", "interdit"), entree("make", "valide", { empreinteSha256: "ancienne" })];
});

describe("la liste", () => {
  it("un logo par outil qui a un dessin, dans l'ordre utile", async () => {
    expect((await listerLogos()).map((l) => [l.outil, l.etat])).toEqual([
      ["notion", "a-valider"],
      ["claude", "deja-accepte"],
      ["gmail", "conditions-inconnues"],
      ["zapier", "interdit"],
      ["make", "a-valider"],
    ].sort((a, b) => ORDRE.indexOf(a[1]!) - ORDRE.indexOf(b[1]!)));
  });

  it("la page et les conditions viennent du manifeste, en https seulement", async () => {
    monde.manifeste = [entree("claude"), entree("notion", "valide", { adresseCharte: "http://marque.exemple" })];
    const l = await listerLogos();
    expect(l.find((x) => x.outil === "claude")).toMatchObject({ page: "https://marque.exemple/charte", conditions: "Le logo peut être cité tel quel.", empreinte: empreinte("claude") });
    expect(l.find((x) => x.outil === "notion")!.page).toBeUndefined();
    expect(l.find((x) => x.outil === "gmail")!.conditions).toBeUndefined();
  });

  it("dessin changé depuis l'accord", async () => {
    await ecrireParametre("logosOutils.decisions", [{ outil: "notion", empreinte: "hier", decision: "oui", le: "2026-01-01T00:00:00.000Z", auteur: "proprietaire" }]);
    expect((await etats()).notion).toBe("dessin-change");
  });

  it("sans session : refus", async () => {
    monde.session = false;
    await expect(listerLogos()).rejects.toThrow("sans session");
    await expect(deciderLogo("notion", empreinte("notion"), "oui")).rejects.toThrow("sans session");
    expect(await lignes()).toEqual([]);
  });
});

describe("la décision", () => {
  it("« oui » puis « non » : deux lignes, et le logo ne sort plus", async () => {
    await ecrireParametre("logosOutils.actif", true);
    const oui = await deciderLogo("notion", empreinte("notion"), "oui");
    expect(oui.find((l) => l.outil === "notion")).toMatchObject({ etat: "accepte", le: expect.any(String) });
    expect(Object.keys(await tableLogosPermis())).toContain("notion");
    const non = await deciderLogo("notion", empreinte("notion"), "non");
    expect(non.find((l) => l.outil === "notion")!.etat).toBe("refuse");
    expect((await lignes()).map((d) => d.decision)).toEqual(["oui", "non"]);
    expect(Object.keys(await tableLogosPermis())).not.toContain("notion");
    const journal = await depots().evenements.lister();
    expect(journal.filter((e) => e.type === "logo").map((e) => e.message).sort()).toEqual(["Logo Notion : non", "Logo Notion : oui"]);
  });

  it.each([
    ["gmail", "une marque dont on ne sait rien"],
    ["zapier", "une marque qui ne le permet pas"],
  ])("« oui » sur %s (%s) : refus, rien d'écrit", async (outil) => {
    await expect(deciderLogo(outil, empreinte(outil), "oui")).rejects.toThrow(/conditions/);
    expect(await lignes()).toEqual([]);
  });

  it("« non » est permis sans conditions relevées, et la date est montrée", async () => {
    const l = await deciderLogo("gmail", empreinte("gmail"), "non");
    expect(await lignes()).toHaveLength(1);
    expect(l.find((x) => x.outil === "gmail")).toMatchObject({ etat: "conditions-inconnues", le: expect.any(String) });
  });

  it("empreinte d'hier, outil inconnu : refus, rien d'écrit", async () => {
    await expect(deciderLogo("notion", empreinte("claude"), "oui")).rejects.toThrow("Ce logo a changé, rechargez la liste.");
    await expect(deciderLogo("inconnu", "x", "non")).rejects.toThrow(/n'existe pas/);
    await expect(deciderLogo("notion", empreinte("notion"), "peut-être" as "oui")).rejects.toThrow();
    expect(await lignes()).toEqual([]);
  });

  it.each([["pas une liste"], [[{ outil: "notion" }]]])("liste abîmée (%j) : refus, valeur brute intacte", async (abimee) => {
    await ecrireParametre("logosOutils.decisions", abimee);
    await expect(deciderLogo("notion", empreinte("notion"), "non")).rejects.toThrow(/illisible/);
    await expect(listerLogos()).rejects.toThrow(/illisible/);
    expect(await lireParametre("logosOutils.decisions", null)).toEqual(abimee);
  });

  it("deux décisions en même temps : deux lignes", async () => {
    await Promise.all([deciderLogo("notion", empreinte("notion"), "oui"), deciderLogo("claude", empreinte("claude"), "non")]);
    expect((await lignes()).map((d) => d.outil).sort()).toEqual(["claude", "notion"]);
  });

  it("réglage éteint : aucun logo dans la vidéo", async () => {
    await deciderLogo("notion", empreinte("notion"), "oui");
    expect(await tableLogosPermis()).toEqual({});
  });
});
