/**
 * I1b · insérer une épingle au milieu du calendrier (service + action serveur).
 * Dépôts en mémoire, aucun appel réel : rien ne part chez le diffuseur. Données fictives.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({ id: "s1" })) }));
vi.mock("server-only", () => ({}));

import { reinitialiserDepots } from "@/donnees/memoire";
import type { EnvoiPlanifie } from "@/domaine/envoi-planifie";
import { instantParis } from "@/lib/horloge-paris";
import { heureAffichageParis } from "@/domaine/plan-editorial/statuts";
import type { CreneauEditorial, StatutPlan } from "@/domaine/plan-editorial/types";
import type { Visuel } from "@/domaine/visuels/visuel";
import { exigerSession } from "@/services/auth";
import { insererEpingleAction } from "@/app/(studio)/calendrier/actions/inserer-epingle";
import { PREFIXE_PLAN_INSERTION, insererEpingle } from "@/services/epingles/inserer-epingle";

let d: ReturnType<typeof reinitialiserDepots>;
const HEURES = ["08:30", "10:30", "12:30", "14:30", "16:30"];
const A = "cpt:pin:a";
const B = "cpt:pin:b";

beforeEach(() => {
  d = reinitialiserDepots();
  vi.useFakeTimers({ now: new Date("2026-12-01T08:00:00Z") });
  vi.mocked(exigerSession).mockImplementation(async () => ({ id: "s1" }) as never);
});

interface Opt {
  tableau?: string;
  statut?: StatutPlan;
  decalages?: number;
  pinterest?: boolean;
}

function entree(id: string, jour: string, heure: string, o: Opt = {}): CreneauEditorial {
  return {
    id,
    jourVise: jour,
    heuresParReseau: o.pinterest === false ? { linkedin: instantParis(jour, heure) } : { pinterest: instantParis(jour, heure) },
    compteCible: o.tableau ?? A,
    visuelId: `vis-${id}`,
    statut: o.statut ?? "valide",
    decalages: o.decalages ?? 0,
  };
}

function visuel(id: string, lien: string): Visuel {
  return {
    id,
    famille: "epingle",
    titre: "Épingle fictive",
    entree: { type: "session" },
    statut: "valide",
    modeTexte: "import",
    versionSpec: 1,
    coutCentimes: 0,
    creeLe: "2026-11-01T00:00:00Z",
    modifieLe: "2026-11-01T00:00:00Z",
    epingle: {
      titre: "Épingle fictive",
      lien,
      texteAlternatif: "",
      contenuIA: false,
      cle: `cle-${id}`,
      image: { cle: `img-${id}`, largeur: 1000, hauteur: 1500, mime: "image/jpeg", sha256: "a".repeat(64), taille: 1000 },
    },
  };
}

/** Écrit le visuel de l'épingle (lien fictif) puis son créneau. */
async function poser(c: CreneauEditorial, lien = `https://exemple.fr/${c.id}`): Promise<void> {
  if (c.visuelId) await d.visuels.enregistrer(visuel(c.visuelId, lien));
  await d.creneauxEditoriaux.enregistrer(c);
}

const envoi = (creneauId: string, sur: Partial<EnvoiPlanifie> = {}): EnvoiPlanifie =>
  ({
    id: `envoi:${creneauId}:pinterest:v0`,
    cle: `envoi:${creneauId}:pinterest:v0`,
    videoId: `vis-${creneauId}`,
    nature: "visuel",
    creneauId,
    reseau: "pinterest",
    versionCreneau: 0,
    jour: "2026-12-10",
    heure: "08:30",
    statut: "programme",
    creeLe: "2026-12-01T00:00:00Z",
    modifieLe: "2026-12-01T00:00:00Z",
    ...sur,
  }) as EnvoiPlanifie;

async function lire(id: string): Promise<CreneauEditorial> {
  const c = await d.creneauxEditoriaux.obtenir(id);
  if (!c) throw new Error(`Créneau absent : ${id}`);
  return c;
}

/**
 * Panne réaliste PENDANT `insererEpingle` : le 2e enregistrement de créneau échoue. La ligne de journal du 2e
 * décalage est déjà écrite, mais le créneau, lui, n'a pas bougé (rang = décalages + 1).
 * Rend la fonction qui rétablit l'enregistrement normal.
 */
function panneAuDeuxiemeEnregistrement(): () => void {
  const enregistrer = d.creneauxEditoriaux.enregistrer.bind(d.creneauxEditoriaux);
  let appels = 0;
  const espion = vi.spyOn(d.creneauxEditoriaux, "enregistrer").mockImplementation(async (c) => {
    appels += 1;
    if (appels === 2) throw new Error("panne simulée au 2e enregistrement");
    return enregistrer(c);
  });
  return () => espion.mockRestore();
}

/** Jour de 5 épingles libres, liens tous différents (aucune contrainte de lien entre elles). */
async function jourPlein(jour: string, prefixe: string): Promise<void> {
  for (const [i, heure] of HEURES.entries()) await poser(entree(`${prefixe}${i}`, jour, heure, { tableau: i % 2 ? B : A }), `https://exemple.fr/${prefixe}${i}`);
}

const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

/** Contrôle indépendant des règles Pinterest sur le calendrier final du compte fictif. */
async function controlerCalendrier(): Promise<void> {
  const creneaux = (await d.creneauxEditoriaux.lister((c) => c.statut !== "archive")).filter((c) => c.heuresParReseau.pinterest);
  const parJour = new Map<string, CreneauEditorial[]>();
  for (const c of creneaux) parJour.set(c.jourVise, [...(parJour.get(c.jourVise) ?? []), c]);
  for (const [jour, liste] of parJour) {
    expect(liste.length, `au plus 5 épingles le ${jour}`).toBeLessThanOrEqual(5);
    for (let i = 0; i < liste.length; i++)
      for (let k = i + 1; k < liste.length; k++) {
        const a = heureAffichageParis(liste[i].heuresParReseau.pinterest!);
        const b = heureAffichageParis(liste[k].heuresParReseau.pinterest!);
        expect(Math.abs(minutes(a) - minutes(b)), `écart de 2 h le ${jour}`).toBeGreaterThanOrEqual(120);
      }
  }
}

describe("I1b · insérer une épingle au milieu du calendrier", () => {
  it("a) cas nominal : la cible prend le 10/12 à son heure, une épingle part au 11 ; journal et compteurs suivent", async () => {
    await jourPlein("2026-12-10", "j10-");
    await poser(entree("cible", "2026-12-20", "10:30"), "https://exemple.fr/p1");

    const r = await insererEpingle({ id: "cible", jour: "2026-12-10", raison: "Priorité", cle: "k-a" });
    expect(r).toEqual({ ok: true, deplaces: 2, jour: "2026-12-10" });

    const cible = await lire("cible");
    expect(cible).toMatchObject({ jourVise: "2026-12-10", decalages: 1 });
    expect(cible.heuresParReseau.pinterest).toBe(instantParis("2026-12-10", "10:30"));
    const poussee = await lire("j10-1");
    expect(poussee).toMatchObject({ jourVise: "2026-12-11", decalages: 1 });
    expect(poussee.heuresParReseau.pinterest).toBe(instantParis("2026-12-11", "10:30"));

    const journal = await d.journalDecalages.lister();
    expect(journal).toHaveLength(2);
    expect(journal.map((l) => [l.creneauId, l.nouveauJour, l.raison])).toEqual([
      ["cible", "2026-12-10", "Priorité"],
      ["j10-1", "2026-12-11", "Priorité"],
    ]);
    for (const ligne of journal) expect(ligne.id).toContain(":k-a#");
    // Le plan a été noté AVANT les décalages (il fait foi pour un rejeu).
    expect((await d.parametres.obtenir(PREFIXE_PLAN_INSERTION + "k-a"))?.valeur).toMatchObject({
      cibleId: "cible",
      jour: "2026-12-10",
      deplacements: [{ id: "cible" }, { id: "j10-1" }],
    });
    await controlerCalendrier();
  });

  it("b) rien de ce qui est chez le diffuseur ne bouge : « programme » et brouillon restent au même jour, à la même heure", async () => {
    await poser(entree("m1", "2026-12-10", "08:30", { tableau: A }), "https://exemple.fr/m1");
    await poser(entree("m2", "2026-12-10", "12:30", { tableau: B }), "https://exemple.fr/m2");
    await poser(entree("m3", "2026-12-10", "14:30", { tableau: A }), "https://exemple.fr/m3");
    // Statut « valide » : seule la garde du diffuseur peut les rendre non mobiles.
    await poser(entree("prog", "2026-12-10", "16:30", { tableau: B }), "https://exemple.fr/prog");
    await d.envoisPlanifies.enregistrer(envoi("prog", { statut: "programme" }));
    await poser(entree("brou", "2026-12-10", "18:30", { tableau: A }), "https://exemple.fr/brou");
    await d.envoisPlanifies.enregistrer(envoi("brou", { statut: "brouillon", cleDiffuseur: "c".repeat(64) }));
    await poser(entree("cible", "2026-12-20", "10:30", { tableau: A }), "https://exemple.fr/p1");

    const avant = { prog: await lire("prog"), brou: await lire("brou") };
    const r = await insererEpingle({ id: "cible", jour: "2026-12-10", raison: "r", cle: "k-b" });
    expect(r.ok).toBe(true);

    for (const id of ["prog", "brou"] as const) {
      const apres = await lire(id);
      expect(apres.jourVise).toBe(avant[id].jourVise);
      expect(apres.heuresParReseau.pinterest).toBe(avant[id].heuresParReseau.pinterest);
      expect(apres.decalages).toBe(0);
    }
    const journal = await d.journalDecalages.lister();
    expect(journal.map((l) => l.creneauId).sort()).toEqual(["cible", "m3"].sort());
    await controlerCalendrier();
  });

  it("c) rejeu de la même clé : même résultat, aucune nouvelle ligne de journal, compteurs inchangés", async () => {
    await jourPlein("2026-12-10", "j10-");
    await poser(entree("cible", "2026-12-20", "10:30"), "https://exemple.fr/p1");

    const premier = await insererEpingle({ id: "cible", jour: "2026-12-10", raison: "r", cle: "k-c" });
    expect(premier).toEqual({ ok: true, deplaces: 2, jour: "2026-12-10" });
    const journalApresPremier = await d.journalDecalages.lister();
    expect(journalApresPremier).toHaveLength(2);
    const cibleApresPremier = await lire("cible");
    const pousseeApresPremier = await lire("j10-1");

    const second = await insererEpingle({ id: "cible", jour: "2026-12-10", raison: "r", cle: "k-c" });
    expect(second).toEqual({ ok: true, deplaces: 2, jour: "2026-12-10" });
    expect(await d.journalDecalages.lister()).toHaveLength(2);
    const cibleApresSecond = await lire("cible");
    expect(cibleApresSecond).toMatchObject({ jourVise: cibleApresPremier.jourVise, decalages: cibleApresPremier.decalages });
    const pousseeApresSecond = await lire("j10-1");
    expect(pousseeApresSecond).toMatchObject({ jourVise: pousseeApresPremier.jourVise, decalages: pousseeApresPremier.decalages });
  });

  it("d) panne PENDANT l'insertion : le plan est déjà noté ; le rejeu termine sans 2e ligne pour la cible", async () => {
    await jourPlein("2026-12-10", "j10-");
    await poser(entree("cible", "2026-12-20", "10:30"), "https://exemple.fr/p1");

    // Le 2e décalage (j10-1) échoue APRÈS avoir écrit sa ligne de journal : le plan doit donc déjà être noté.
    const reparer = panneAuDeuxiemeEnregistrement();
    const panne = await insererEpingle({ id: "cible", jour: "2026-12-10", raison: "Priorité", cle: "k-d" });
    reparer();

    expect(panne).toEqual({ ok: false, message: "Insertion à moitié faite : relancez avec le même formulaire pour la terminer." });
    expect((await d.parametres.obtenir(PREFIXE_PLAN_INSERTION + "k-d"))?.valeur).toMatchObject({
      cibleId: "cible",
      jour: "2026-12-10",
      deplacements: [{ id: "cible" }, { id: "j10-1" }],
    });
    expect(await lire("cible")).toMatchObject({ jourVise: "2026-12-10", decalages: 1 });
    expect(await lire("j10-1")).toMatchObject({ jourVise: "2026-12-10", decalages: 0 });
    expect((await d.journalDecalages.lister()).filter((l) => l.creneauId === "cible")).toHaveLength(1);
    expect(await d.journalDecalages.lister()).toHaveLength(2);

    const rejeu = await insererEpingle({ id: "cible", jour: "2026-12-10", raison: "Priorité", cle: "k-d" });
    expect(rejeu).toEqual({ ok: true, deplaces: 2, jour: "2026-12-10" });
    expect(await lire("cible")).toMatchObject({ jourVise: "2026-12-10", decalages: 1 });
    expect(await lire("j10-1")).toMatchObject({ jourVise: "2026-12-11", decalages: 1 });
    // Aucune 2e ligne pour la cible : le rejeu ne la redécale pas, et j10-1 réutilise sa ligne.
    const journal = await d.journalDecalages.lister();
    expect(journal).toHaveLength(2);
    expect(journal.filter((l) => l.creneauId === "cible")).toHaveLength(1);
    expect(journal.filter((l) => l.creneauId === "j10-1")).toHaveLength(1);
  });

  it("e) refus : jour sans place, cible programmée, créneau LinkedIn — message clair et AUCUNE écriture", async () => {
    // Jour sans place : 5 épingles déjà programmées (donc non mobiles) occupent le 10/12.
    for (const [i, heure] of HEURES.entries()) await poser(entree(`fixe${i}`, "2026-12-10", heure, { statut: "programme", tableau: i % 2 ? B : A }), `https://exemple.fr/fixe${i}`);
    await poser(entree("cible", "2026-12-20", "10:30"), "https://exemple.fr/p1");
    const sansPlace = await insererEpingle({ id: "cible", jour: "2026-12-10", raison: "r", cle: "k-e1" });
    expect(sansPlace.ok).toBe(false);
    if (!sansPlace.ok) expect(sansPlace.message).toContain("n'a pas de place");
    expect(await d.journalDecalages.lister()).toHaveLength(0);
    expect(await d.parametres.obtenir(PREFIXE_PLAN_INSERTION + "k-e1")).toBeNull();

    // Cible programmée : la garde la rend non mobile.
    d = reinitialiserDepots();
    await poser(entree("cibleProg", "2026-12-20", "10:30"), "https://exemple.fr/p1");
    await d.envoisPlanifies.enregistrer(envoi("cibleProg", { statut: "programme" }));
    const programmee = await insererEpingle({ id: "cibleProg", jour: "2026-12-10", raison: "r", cle: "k-e2" });
    expect(programmee.ok).toBe(false);
    if (!programmee.ok) expect(programmee.message).toContain("déjà confiée au diffuseur");
    expect(await d.journalDecalages.lister()).toHaveLength(0);
    expect(await d.parametres.obtenir(PREFIXE_PLAN_INSERTION + "k-e2")).toBeNull();

    // Créneau d'un autre réseau : ce n'est pas une épingle Pinterest.
    d = reinitialiserDepots();
    await poser(entree("linkedin", "2026-12-20", "10:30", { pinterest: false }), "https://exemple.fr/p1");
    const reseau = await insererEpingle({ id: "linkedin", jour: "2026-12-10", raison: "r", cle: "k-e3" });
    expect(reseau).toEqual({ ok: false, message: "Seule une épingle Pinterest s'insère ainsi." });
    expect(await d.journalDecalages.lister()).toHaveLength(0);
    expect(await d.parametres.obtenir(PREFIXE_PLAN_INSERTION + "k-e3")).toBeNull();
  });

  it("f) la même clé pour une autre épingle est refusée : « déjà servi »", async () => {
    await jourPlein("2026-12-10", "j10-");
    await poser(entree("cible", "2026-12-20", "10:30"), "https://exemple.fr/p1");
    expect(await insererEpingle({ id: "cible", jour: "2026-12-10", raison: "r", cle: "k-f" })).toMatchObject({ ok: true });
    const journalAvant = await d.journalDecalages.lister();

    const autre = await insererEpingle({ id: "j10-0", jour: "2026-12-10", raison: "r", cle: "k-f" });
    expect(autre).toEqual({ ok: false, message: "Ce formulaire a déjà servi pour une autre épingle : rouvrez-le." });
    expect(await lire("j10-0")).toMatchObject({ jourVise: "2026-12-10", decalages: 0 });
    expect(await d.journalDecalages.lister()).toHaveLength(journalAvant.length);
  });

  it("g) concurrence : deux insertions en parallèle passent l'une après l'autre ; au plus 5 le 10/12, journal lié aux décalages", async () => {
    // 4 épingles MOBILES + 1 fixe le 10/12. Une insertion seule pousse l'épingle de 10:30 et ajoute sa cible : 5.
    // Sans verrou, les deux partiraient du même état, pousseraient la même épingle et ajouteraient deux cibles → 6.
    await poser(entree("m0", "2026-12-10", "08:30", { tableau: A }), "https://exemple.fr/m0");
    await poser(entree("m1", "2026-12-10", "10:30", { tableau: B }), "https://exemple.fr/m1");
    await poser(entree("m2", "2026-12-10", "12:30", { tableau: A }), "https://exemple.fr/m2");
    await poser(entree("m3", "2026-12-10", "14:30", { tableau: B }), "https://exemple.fr/m3");
    await poser(entree("fixe", "2026-12-10", "16:30", { statut: "programme", tableau: A }), "https://exemple.fr/fixe");
    await poser(entree("t1", "2026-12-20", "10:30", { tableau: A }), "https://exemple.fr/t1");
    await poser(entree("t2", "2026-12-21", "10:30", { tableau: B }), "https://exemple.fr/t2");

    const [r1, r2] = await Promise.all([
      insererEpingle({ id: "t1", jour: "2026-12-10", raison: "r1", cle: "k-g1" }),
      insererEpingle({ id: "t2", jour: "2026-12-10", raison: "r2", cle: "k-g2" }),
    ]);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    // La seconde insertion voit l'état laissé par la première : sa cible prend la place libérée à 10:30.
    expect(await lire("t2")).toMatchObject({ jourVise: "2026-12-10", decalages: 1 });
    const le10 = (await d.creneauxEditoriaux.lister((c) => c.jourVise === "2026-12-10" && c.statut !== "archive")).filter(
      (c) => c.heuresParReseau.pinterest,
    );
    expect(le10).toHaveLength(5);
    await controlerCalendrier();

    // Chaque ligne de journal est cohérente avec le compteur et le jour final de SON créneau.
    const journal = await d.journalDecalages.lister();
    const parCreneau = new Map<string, typeof journal>();
    for (const ligne of journal) parCreneau.set(ligne.creneauId, [...(parCreneau.get(ligne.creneauId) ?? []), ligne]);
    for (const [id, lignes] of parCreneau) {
      const c = await lire(id);
      const rang = (l: (typeof journal)[number]) => Number(l.id.slice(l.id.lastIndexOf("#") + 1));
      const rangs = lignes.map(rang).sort((a, b) => a - b);
      expect(rangs, `rangs du journal de ${id}`).toEqual(Array.from({ length: lignes.length }, (_, i) => i + 1));
      expect(c.decalages, `compteur de ${id}`).toBe(lignes.length);
      expect(c.jourVise, `jour final de ${id}`).toBe(lignes.find((l) => rang(l) === rangs[rangs.length - 1])?.nouveauJour);
    }
  });

  it("j) rejeu : créneau confié au diffuseur entre-temps → sa ligne de journal ne le déplace pas", async () => {
    await jourPlein("2026-12-10", "j10-");
    await poser(entree("cible", "2026-12-20", "10:30"), "https://exemple.fr/p1");

    // Panne au 2e décalage : la ligne de journal de j10-1 existe (rang = décalages + 1), le créneau n'a pas bougé.
    const reparer = panneAuDeuxiemeEnregistrement();
    const panne = await insererEpingle({ id: "cible", jour: "2026-12-10", raison: "r", cle: "k-j" });
    reparer();
    expect(panne).toMatchObject({ ok: false });
    expect(await d.journalDecalages.lister((l) => l.creneauId === "j10-1")).toHaveLength(1);
    expect(await lire("j10-1")).toMatchObject({ jourVise: "2026-12-10", decalages: 0 });

    // Entre-temps, j10-1 a été confié au diffuseur : le rejeu ne doit plus appliquer son décalage.
    await d.envoisPlanifies.enregistrer(envoi("j10-1", { statut: "programme" }));
    const rejeu = await insererEpingle({ id: "cible", jour: "2026-12-10", raison: "r", cle: "k-j" });
    expect(rejeu.ok).toBe(true);
    expect(await lire("j10-1")).toMatchObject({ jourVise: "2026-12-10", decalages: 0 });
    expect((await lire("j10-1")).heuresParReseau.pinterest).toBe(instantParis("2026-12-10", "10:30"));
    expect(await d.journalDecalages.lister((l) => l.creneauId === "j10-1")).toHaveLength(1);
  });

  it("k) cible d'une autre famille : refus avec le message exact, aucune écriture", async () => {
    // Visuel présent, mais ce n'est pas une épingle Pinterest.
    await d.visuels.enregistrer({ ...visuel("vis-cibleAutre", "https://exemple.fr/x"), famille: "infographie", epingle: undefined });
    await d.creneauxEditoriaux.enregistrer(entree("cibleAutre", "2026-12-20", "10:30"));

    const r = await insererEpingle({ id: "cibleAutre", jour: "2026-12-10", raison: "r", cle: "k-k" });
    expect(r).toEqual({ ok: false, message: "Seule une épingle Pinterest s'insère ainsi." });
    expect(await d.journalDecalages.lister()).toHaveLength(0);
    expect(await d.parametres.obtenir(PREFIXE_PLAN_INSERTION + "k-k")).toBeNull();
  });

  it("h) action sans session : exigerSession lève, rien n'est écrit", async () => {
    await poser(entree("cible", "2026-12-20", "10:30"), "https://exemple.fr/p1");
    vi.mocked(exigerSession).mockImplementationOnce(async () => {
      throw new Error("SESSION_REQUISE");
    });
    await expect(insererEpingleAction({ id: "cible", jour: "2026-12-10", raison: "r", cle: "k-h" })).rejects.toThrow("SESSION_REQUISE");
    expect(await d.journalDecalages.lister()).toHaveLength(0);
    expect(await d.parametres.obtenir(PREFIXE_PLAN_INSERTION + "k-h")).toBeNull();
    expect(await lire("cible")).toMatchObject({ jourVise: "2026-12-20", decalages: 0 });
  });

  it("i) le service ne contient ni « decalerEntree » ni « zernio »", () => {
    const source = readFileSync(fileURLToPath(new URL("../../src/services/epingles/inserer-epingle.ts", import.meta.url)), "utf8");
    expect(source).not.toContain("decalerEntree");
    expect(source.toLowerCase()).not.toContain("zernio");
  });
});
