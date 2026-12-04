/**
 * ST-5 : le bon compte pour chaque réseau dans le formulaire d'ajout. Sans DOM (mini-moteur de crochets), aucun appel réel.
 */
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComptesEnvoi } from "@/domaine/comptes-envoi";

vi.setConfig({ testTimeout: 30000 });
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets, useId: () => "id-fixe" }));
type Saisie = Record<string, unknown>;
const ajouterEntree = vi.fn(async (s: Saisie): Promise<unknown> => ({ ok: true as const, donnees: { id: "c1", ...s } }));
vi.mock("@/app/(studio)/calendrier/actions/ajouter", () => ({ ajouterEntree: (s: Saisie) => ajouterEntree(s) }));
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier: async (_f: File, d: { entiteId: string }) => ({ fichierId: `fic-${d.entiteId}` }) }));

const { monter, trouver, texteDe, attendre } = await import("../aides/crochets-factices");
const { AjouterEntree } = await import("@/components/calendrier/AjouterEntree");
const { ChoixReseauxImport } = await import("@/components/calendrier/ChoixReseauxImport");
const { DepotMedia } = await import("@/components/calendrier/DepotMedia");
beforeEach(() => { monter(() => null, {}).rendre(); ajouterEntree.mockClear(); });

const COMPTES: ComptesEnvoi = {
  linkedin: { choix: [{ id: "li-page", nom: "Axion IA", genre: "page" }, { id: "li-profil", nom: "Prénom Test", genre: "profile" }] },
  facebook: { choix: [{ id: "fb-1", nom: "Axion IA" }, { id: "fb-2", nom: "Prénom Test" }] },
};
const base = { jour: "2026-12-10", reseau: "linkedin" as const, compteCible: "li-page" };
type Monte = ReturnType<typeof monter>;
const basculer = (m: Monte, r: string, coche: boolean) => (trouver(m.rendre(), (e) => e.type === ChoixReseauxImport)[0]!.props.onBasculer as (r: string, c: boolean) => void)(r, coche);
const cocher = (m: Monte, reseau: string, id: string) => (trouver(m.rendre(), (e) => e.type === "input" && e.props.name === `compte-${reseau}` && e.props.value === id)[0]!.props.onChange as (e: unknown) => void)({ target: { checked: true } });
const soumettre = async (m: Monte) => { (trouver(m.rendre(), (e) => e.type === "form")[0]!.props.onSubmit as (e: unknown) => void)({ preventDefault: () => undefined }); await attendre(); };
const deposer = (m: Monte) => (trouver(m.rendre(), (e) => e.type === DepotMedia)[0]!.props.onFichiers as (l: unknown) => void)([{ id: "f0", nom: "a.jpg", mime: "image/jpeg", taille: 1000, fichier: new File(["x"], "a.jpg", { type: "image/jpeg" }), mesure: { largeur: 1080, hauteur: 1350 } }]);
const programmer = (m: Monte) => trouver(m.rendre(), (e) => e.type === "button" && e.props.type === "submit")[0]!;

describe("chaque réseau reçoit SON compte", () => {
  it("LinkedIn + Facebook, un compte chacun : 2 cibles, jamais l'identifiant LinkedIn pour Facebook", async () => {
    const m = monter(AjouterEntree, { ...base, comptesReseau: COMPTES });
    basculer(m, "facebook", true);
    cocher(m, "linkedin", "li-page");
    cocher(m, "facebook", "fb-2");
    await soumettre(m);
    const par = Object.fromEntries(ajouterEntree.mock.calls.map((c) => [c[0]!.reseau, c[0]!.compteCible]));
    expect(par).toEqual({ linkedin: "li-page", facebook: "fb-2" });
  });
  it("les deux pages Facebook cochées : 2 cibles", async () => {
    const m = monter(AjouterEntree, { ...base, reseau: "facebook" as const, compteCible: "compte-studio", comptesReseau: COMPTES });
    cocher(m, "facebook", "fb-1");
    cocher(m, "facebook", "fb-2");
    await soumettre(m);
    expect(ajouterEntree.mock.calls.map((c) => c[0]!.compteCible).sort()).toEqual(["fb-1", "fb-2"]);
  });
  it("un réseau coché sans compte connu ne reprend pas le compte d'un autre réseau", async () => {
    const m = monter(AjouterEntree, { ...base, comptesReseau: {} });
    basculer(m, "facebook", true);
    await soumettre(m);
    const par = Object.fromEntries(ajouterEntree.mock.calls.map((c) => [c[0]!.reseau, c[0]!.compteCible]));
    expect(par).toEqual({ linkedin: "li-page", facebook: "compte-studio" });
  });
  it("le compte passé par ?compte= est coché d'avance", () => {
    const m = monter(AjouterEntree, { ...base, reseau: "facebook" as const, compteCoche: "fb-2", comptesReseau: COMPTES });
    const c = (id: string) => trouver(m.rendre(), (e) => e.type === "input" && e.props.name === "compte-facebook" && e.props.value === id)[0]!.props.checked;
    expect(c("fb-2")).toBe(true);
    expect(c("fb-1")).toBe(false);
  });
});

describe("« Programmer » attend le choix du compte", () => {
  it("2 comptes LinkedIn, aucun coché : bouton désactivé, message visible ; coché : actif", () => {
    const m = monter(AjouterEntree, { ...base, comptesReseau: COMPTES });
    deposer(m);
    expect(programmer(m).props.disabled).toBe(true);
    expect(texteDe(m.rendre())).toContain("Choisissez le compte LinkedIn");
    cocher(m, "linkedin", "li-profil");
    expect(programmer(m).props.disabled).toBe(false);
    expect(texteDe(m.rendre())).not.toContain("Choisissez le compte");
  });
  it("Facebook à 2 pages, aucune cochée : le message nomme Facebook", () => {
    const m = monter(AjouterEntree, { ...base, reseau: "facebook" as const, compteCible: "compte-studio", comptesReseau: COMPTES });
    deposer(m);
    expect(texteDe(m.rendre())).toContain("Choisissez le compte Facebook");
  });
  it("un seul compte : jamais bloqué", () => {
    const m = monter(AjouterEntree, { ...base, comptesReseau: { linkedin: { choix: [{ id: "li-page", nom: "Axion IA" }] } } });
    deposer(m);
    expect(programmer(m).props.disabled).toBe(false);
  });
});

describe("Pinterest", () => {
  it("un compte Pinterest relié : la case est active, plus grisée", () => {
    const html = renderToStaticMarkup(createElement(AjouterEntree, { ...base, reseau: "pinterest" as const, comptesReseau: { pinterest: { choix: [{ id: "pin:1", nom: "Axion" }] } } }) as ReactElement);
    expect(html).not.toContain("Aucun compte Pinterest relié.");
  });
});

describe("« Garder en proposé » attend aussi le choix du compte", () => {
  const proposer = (m: Monte) => trouver(m.rendre(), (e) => e.type === "button" && e.props.type === "button" && texteDe(e) === "Garder en proposé")[0]!;
  it("Facebook à 2 pages, aucune cochée : bouton désactivé, 0 appel, message affiché", async () => {
    const m = monter(AjouterEntree, { ...base, comptesReseau: COMPTES });
    basculer(m, "facebook", true);
    cocher(m, "linkedin", "li-page");
    expect(proposer(m).props.disabled).toBe(true);
    expect(texteDe(m.rendre())).toContain("Choisissez le compte Facebook");
    (proposer(m).props.onClick as () => void)();
    await attendre();
    expect(ajouterEntree).not.toHaveBeenCalled();
  });
});
