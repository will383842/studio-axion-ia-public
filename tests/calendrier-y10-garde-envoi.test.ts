/**
 * Y10 · garde d'envoi : un créneau ne part pas sans validation datée, et rien ne part chez Zernio sans passer par le calendrier.
 * Faux dépôt, faux client qui lève au moindre appel, aucun réseau, données fictives.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "./helpers/next-mocks";
import type { Depot } from "@/domaine/depots";
import type { EnvoiPlanifie } from "@/domaine/envoi-planifie";
import { estPubliable, STATUTS_PLAN, transitionAutorisee, transitionner, validerProposition } from "@/domaine/plan-editorial/statuts";
import type { CreneauEditorial } from "@/domaine/plan-editorial/types";
import { STATUTS_CRENEAU_ENVOYABLES } from "@/domaine/plan-editorial/envoyable";
import { tourEnvoisCalendrier, type CreneauCalendrier, type DepsEnvoiCreneau } from "@/services/envoi-depuis-creneau";
import { validerEntree, type DepsValiderEntree } from "@/services/valider-entree";
import type { CreneauPlan } from "@/services/plan-editorial";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const NOW = Date.parse("2026-12-03T08:00:00Z");

/* ---------------------------------------------------------------- statuts */

const creneauDomaine = (statut: CreneauEditorial["statut"], p: Partial<CreneauEditorial> = {}): CreneauEditorial =>
  ({ id: "c1", jourVise: "2026-12-10", compteCible: "compte-1", statut, decalages: 0, heuresParReseau: {}, ...p }) as CreneauEditorial;

describe("Y10 · un créneau ne devient jamais « programmé » sans validation", () => {
  it("seul « valide » mène à « programme » ; propose, à valider, échec-sans-validation, publié, archivé : refus", () => {
    for (const de of STATUTS_PLAN) expect(transitionAutorisee(de, "programme")).toBe(de === "valide" || de === "echec");
  });
  it("propose et à valider ne passent pas à « programme » par transitionner", () => {
    for (const de of ["propose", "a_valider"] as const) {
      const r = transitionner(creneauDomaine(de), "programme", "studio");
      expect(r.ok).toBe(false);
    }
  });
  it("l'usine ne programme, ne publie et ne met en échec jamais", () => {
    for (const vers of ["programme", "publie", "echec", "valide"] as const) expect(transitionner(creneauDomaine("valide"), vers, "usine").ok).toBe(false);
  });
  it("« à valider → valide » ne passe pas par un simple changement de statut : il faut la trace du fondateur", () => {
    expect(transitionner(creneauDomaine("a_valider"), "valide", "studio").ok).toBe(false);
    expect(validerProposition(creneauDomaine("a_valider"), "usine", "2026-12-03T08:00:00Z", "will").ok).toBe(false);
    const ok = validerProposition(creneauDomaine("a_valider"), "studio", "2026-12-03T08:00:00Z", "will");
    expect(ok.ok && ok.creneau.valideePar).toBe("will");
  });
  it("estPubliable : seul un créneau « valide » portant date et auteur de validation", () => {
    for (const s of STATUTS_PLAN.filter((x) => x !== "valide")) expect(estPubliable(creneauDomaine(s, { valideeLe: "2026-12-03T08:00:00Z", valideePar: "will" })).ok).toBe(false);
    expect(estPubliable(creneauDomaine("valide")).ok).toBe(false);
    expect(estPubliable(creneauDomaine("valide", { valideeLe: "2026-12-03T08:00:00Z", valideePar: "will" })).ok).toBe(true);
  });
  it("revenir à « à valider » efface l'ancienne validation", () => {
    const r = transitionner(creneauDomaine("valide", { valideeLe: "2026-12-03T08:00:00Z", valideePar: "will" }), "a_valider", "studio");
    expect(r.ok && r.creneau.valideeLe).toBeUndefined();
  });
});

/* ---------------------------------------------------------------- validation (service) */

function depsValidation(statut: CreneauPlan["statut"], o: { ouverts?: boolean; heure?: string } = {}) {
  let c = creneauDomaine(statut, { heuresParReseau: { linkedin: o.heure ?? "2026-12-10T11:00:00Z" } }) as CreneauPlan;
  const ecrits: string[] = [];
  const envoyer = vi.fn(async () => undefined);
  const deps: DepsValiderEntree = {
    obtenir: async () => c,
    enregistrer: async (x) => { ecrits.push(x.statut); c = x; return x; },
    versAValider: async () => { c = { ...c, statut: "a_valider" }; },
    reglagesOuverts: async () => o.ouverts ?? false,
    envoyer,
  };
  return { deps, ecrits, envoyer, lire: () => c };
}

describe("Y10 · valider une entrée écrit « valide », jamais « programme », et ne part pas seule", () => {
  it("à valider → valide, avec date et auteur ; envoi éteint : rien n'est envoyé", async () => {
    const m = depsValidation("a_valider");
    const r = await validerEntree(m.deps, "c1", "will", new Date(NOW));
    expect(r.ok).toBe(true);
    expect(m.ecrits).toEqual(["valide"]);
    expect(m.lire().valideePar).toBe("will");
    expect(m.envoyer).not.toHaveBeenCalled();
    expect(r.ok && r.libelle).toContain("envoi éteint");
  });
  it("même envoi allumé, la validation n'écrit jamais « programme »", async () => {
    const m = depsValidation("a_valider", { ouverts: true });
    await validerEntree(m.deps, "c1", "will", new Date(NOW));
    expect(m.ecrits).not.toContain("programme");
  });
  it.each(["programme", "publie", "echec", "archive"] as const)("un créneau « %s » ne se valide pas", async (statut) => {
    const m = depsValidation(statut);
    const r = await validerEntree(m.deps, "c1", "will", new Date(NOW));
    expect(r.ok).toBe(false);
    expect(m.ecrits).toEqual([]);
    expect(m.envoyer).not.toHaveBeenCalled();
  });
  it("heure passée : refus, rien d'écrit, rien d'envoyé", async () => {
    const m = depsValidation("a_valider", { ouverts: true, heure: "2026-12-03T07:00:00Z" });
    const r = await validerEntree(m.deps, "c1", "will", new Date(NOW));
    expect(r.ok).toBe(false);
    expect(m.ecrits).toEqual([]);
    expect(m.envoyer).not.toHaveBeenCalled();
  });
  it("entrée introuvable : refus clair", async () => {
    const m = depsValidation("a_valider");
    m.deps.obtenir = async () => null;
    expect(await validerEntree(m.deps, "zz", "will", new Date(NOW))).toEqual({ ok: false, message: "Cette entrée est introuvable." });
  });
});

/* ---------------------------------------------------------------- envoi depuis le créneau */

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

const creneau = (p: Partial<CreneauCalendrier> = {}): CreneauCalendrier => ({
  id: "c1", videoId: "m1", reseau: "linkedin", versionCreneau: 1, jour: "2026-12-03", heure: "12:00", statut: "valide",
  valideeLe: "2026-12-02T10:00:00Z", valideePar: "le fondateur", texte: "Texte d'exemple", ...p,
});

function montage(creneaux: CreneauCalendrier[]) {
  const appelsClient: string[] = [];
  const envoyerReel = vi.fn(async () => undefined);
  const client = new Proxy({}, { get: (_c, k) => () => { appelsClient.push(String(k)); throw new Error("appel Zernio interdit"); } });
  const deps: DepsEnvoiCreneau = {
    depot: doublure(),
    creneaux: async () => creneaux,
    client: client as never,
    reglages: { envoiAutorise: async () => true, envoiCalendrierAutorise: async () => true, editorialeActive: async () => true },
    maintenant: () => NOW,
    etats: { async lire() { return undefined; }, async noter() { /* rien */ } },
    notifier: async () => undefined,
    attendre: async () => undefined,
    envoyerReel,
  };
  return { deps, appelsClient, envoyerReel };
}

describe("Y10 · un créneau « programmé » ne part pas sans validation datée", () => {
  it("les seuls statuts envoyables sont « valide » et « programme »", () => {
    expect([...STATUTS_CRENEAU_ENVOYABLES]).toEqual(["valide", "programme"]);
  });
  it.each([
    ["programmé sans date de validation", { statut: "programme", valideeLe: undefined }],
    ["programmé avec une validation illisible", { statut: "programme", valideeLe: "n'importe quoi" }],
    ["programmé dont la validation est dans le futur", { statut: "programme", valideeLe: "2026-12-25T10:00:00Z" }],
    ["validé sans date de validation", { statut: "valide", valideeLe: undefined }],
    ["brouillon", { statut: "brouillon" }],
    ["à valider", { statut: "a_valider" }],
    ["idée proposée", { statut: "propose" }],
    ["échec", { statut: "echec" }],
    ["publié", { statut: "publie" }],
    ["archivé", { statut: "archive" }],
  ] as [string, Partial<CreneauCalendrier>][])("%s : aucun envoi, aucun appel Zernio", async (_nom, p) => {
    const m = montage([creneau(p)]);
    const r = await tourEnvoisCalendrier(m.deps);
    expect(r.lignes[0]?.etat).toBe("non-valide");
    expect(m.envoyerReel).not.toHaveBeenCalled();
    expect(m.appelsClient).toEqual([]);
  });
  it("témoin : un créneau validé et daté, lui, atteint bien le diffuseur (le faux client sait détecter un appel)", async () => {
    const m = montage([creneau()]);
    await tourEnvoisCalendrier(m.deps);
    expect(m.appelsClient.length + m.envoyerReel.mock.calls.length).toBeGreaterThan(0);
  });
  it("même validé, envoi général fermé : zéro appel", async () => {
    const m = montage([creneau()]);
    m.deps.reglages.envoiAutorise = async () => false;
    const r = await tourEnvoisCalendrier(m.deps);
    expect(r.lignes[0]?.etat).toBe("envoi-eteint");
    expect(m.envoyerReel).not.toHaveBeenCalled();
  });
});

/* ---------------------------------------------------------------- rien chez Zernio hors calendrier */

const RACINE = join(__dirname, "..", "src");
function fichiers(dir: string, sortie: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const chemin = join(dir, nom);
    if (statSync(chemin).isDirectory()) fichiers(chemin, sortie);
    else if (/\.(ts|tsx)$/.test(nom)) sortie.push(chemin);
  }
  return sortie;
}
const rel = (f: string) => f.slice(RACINE.length + 1).replaceAll("\\", "/");
const TOUS = fichiers(RACINE).map((f) => ({ f: rel(f), s: readFileSync(f, "utf8") }));

describe("Y10 · rien ne part chez Zernio sans passer par le calendrier", () => {
  it("écrans et actions du calendrier : aucun client Zernio, aucun envoi direct", () => {
    const concernes = TOUS.filter((x) => x.f.startsWith("app/(studio)/calendrier/") || x.f.startsWith("components/calendrier/"));
    expect(concernes.length).toBeGreaterThan(40);
    // Lire ou retirer chez Zernio passe par des services (clientZernio) ; créer ou envoyer, jamais depuis un écran du calendrier.
    // (a-reprogrammer passe le fournisseur au service de reprise `reessayerEnvoi`, qui exige l'envoi ouvert et un créneau validé.)
    const interdits = /creerPost|fournisseurs\/publication\/zernio"|envoyerReel|envoyerVersBuffer|envoyerVisuel|\.envoyer\(/;
    const fautifs = concernes.filter((x) => interdits.test(x.s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))).map((x) => x.f);
    expect(fautifs).toEqual([]);
  });
  it("créer un post chez Zernio (`creerPost`) : le fournisseur d'envoi, et l'import Buffer qui ne crée que des brouillons", () => {
    const appels = TOUS.filter((x) => /\.creerPost\(/.test(x.s)).map((x) => x.f).sort();
    expect(appels).toEqual(["fournisseurs/publication/zernio.ts", "services/import-buffer/creer-brouillons.ts"]);
    const imp = TOUS.find((x) => x.f === "services/import-buffer/creer-brouillons.ts")?.s ?? "";
    expect(imp).toContain("isDraft: true");
    expect(imp.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")).not.toMatch(/publishNow|isDraft: false/);
  });
  it("le fournisseur d'envoi n'est appelé (`.envoyer(`) que par les services d'envoi connus, jamais par un écran", () => {
    const appels = TOUS.filter((x) => /(service|fournisseur\w*|p)\.envoyer\(/.test(x.s) && !x.f.startsWith("fournisseurs/")).map((x) => x.f).sort();
    expect(appels).toEqual(["services/publications.ts"]);
  });
  it("envoyerVersBuffer / envoyerReel / envoyerVisuel : appelés seulement par des services, jamais directement par une page ni un composant", () => {
    const re = /\b(envoyerVersBuffer|envoyerReel|envoyerVisuel)\(/;
    const dehors = TOUS.filter((x) => re.test(x.s) && (x.f.startsWith("components/") || (x.f.startsWith("app/") && !x.f.endsWith("actions.ts") && !x.f.includes("/actions/")))).map((x) => x.f);
    expect(dehors).toEqual([]);
  });
  it("envoyerReel est appelé en mode brouillon par le calendrier (envoi-depuis-creneau) : le corps envoyé est un brouillon daté", () => {
    const s = readFileSync(join(RACINE, "services/envoi-depuis-creneau.ts"), "utf8");
    expect(s).toMatch(/mode: "brouillon"/);
  });
});
