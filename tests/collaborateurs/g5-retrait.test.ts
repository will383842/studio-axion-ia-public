/**
 * G5 · retrait à la fin du contrat (ou au retrait de la page). Zernio simulé, stockage simulé, données fictives.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { depots, reinitialiserDepots } from "@/donnees/memoire";
import { ecrireParametre, lireParametre } from "@/services/_commun";
import type { CanalPublication } from "@/fournisseurs/types";
import type { CollaborateurDuSite } from "@/services/collaborateurs/collaborateurs-du-site";
import { PARAM_DERNIERE, PARAM_FAITS, PARAM_REGLAGES, tourCollaborateurs, etatsPourLeSite, idCreneauCollab } from "@/services/collaborateurs/collaborateurs-posts-auto";
import { retirerPagesRetirees, MAX_RETRAITS_PAR_TOUR, PARAM_RETIREES, type DepsRetrait } from "@/services/collaborateurs/retrait-collaborateurs";
import type { CreneauPlan } from "@/services/plan-editorial";

const A = "aaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbb";
const RESEAUX = ["linkedin", "instagram", "facebook"] as const;
const base = (cle: string, reseau: (typeof RESEAUX)[number], statut: CreneauPlan["statut"]): CreneauPlan => ({
  id: idCreneauCollab(cle, reseau), jourVise: "2026-12-14", heuresParReseau: { [reseau]: "2026-12-14T09:00:00.000Z" }, compteCible: "c", comptesParReseau: { [reseau]: "c" },
  visuelId: `vis-${cle}-${reseau}`, textes: { [reseau]: { texte: "t", premierCommentaire: "" } }, origine: "vous", statut, decalages: 0,
});
async function poser(cle: string, statuts: Partial<Record<(typeof RESEAUX)[number], CreneauPlan["statut"]>>) {
  for (const r of RESEAUX) if (statuts[r]) await depots().creneauxEditoriaux.enregistrer(base(cle, r, statuts[r]!));
}
const lire = async (cle: string, r: (typeof RESEAUX)[number]) => (await depots().creneauxEditoriaux.obtenir(idCreneauCollab(cle, r)))!;

function faux(o: { publications?: Record<string, { id: string; statut: string }[]>; refus?: boolean } = {}) {
  const supprimees: string[] = [];
  const effaces: { cle: string; portraits: boolean }[] = [];
  const journal: string[] = [];
  const deps: DepsRetrait = {
    publicationsDuCreneau: vi.fn(async (c: CreneauPlan) => o.publications?.[c.id] ?? []),
    supprimer: vi.fn(async (id: string) => (o.refus ? { ok: false } : (supprimees.push(id), { ok: true }))),
    effacerFichiers: vi.fn(async (cle: string, portraits: boolean) => void effaces.push({ cle, portraits })),
    journaliser: async (m: string) => void journal.push(m),
    maintenant: () => "2026-12-10T08:00:00.000Z",
  };
  return { deps, supprimees, effaces, journal };
}
const en = (...cles: string[]): CollaborateurDuSite[] => cles.map((cle) => ({ cle, prenom: "Prénom-test", genre: "n", lieu: "en Isère", urlPage: "https://exemple.test/p", urlPhoto: "https://exemple.test/p.png", secteurs: [], publieLe: "2026-12-01T09:00:00Z" }));

beforeEach(() => reinitialiserDepots());

describe("G5 · retrait d'une page qui n'est plus en ligne", () => {
  it("créneaux pas encore partis : archivés ; fichiers effacés ; page marquée retirée", async () => {
    await poser(A, { linkedin: "a_valider", instagram: "propose", facebook: "valide" });
    const f = faux();
    const r = await retirerPagesRetirees({ connues: [A], enLigne: en(B), deps: f.deps });
    expect(r.retirees).toEqual([A]);
    for (const x of RESEAUX) expect((await lire(A, x)).statut).toBe("archive");
    expect(f.effaces).toEqual([{ cle: A, portraits: true }]);
    expect(f.supprimees).toEqual([]);
  });

  it("créneau programmé : le post est retiré chez le diffuseur par supprimerEntree, puis le créneau est archivé", async () => {
    await poser(A, { linkedin: "programme", instagram: "a_valider", facebook: "a_valider" });
    const f = faux({ publications: { [idCreneauCollab(A, "linkedin")]: [{ id: "pub-1", statut: "programmee" }] } });
    await retirerPagesRetirees({ connues: [A], enLigne: en(B), deps: f.deps });
    expect(f.supprimees).toEqual(["pub-1"]);
    expect((await lire(A, "linkedin")).statut).toBe("archive");
  });

  it("retrait refusé par le diffuseur : le créneau reste programmé, rien n'est effacé, la page n'est pas marquée retirée", async () => {
    await poser(A, { linkedin: "programme", instagram: "a_valider", facebook: "a_valider" });
    const f = faux({ refus: true, publications: { [idCreneauCollab(A, "linkedin")]: [{ id: "pub-1", statut: "programmee" }] } });
    const r = await retirerPagesRetirees({ connues: [A], enLigne: en(B), deps: f.deps });
    expect(r.retirees).toEqual([]);
    expect((await lire(A, "linkedin")).statut).toBe("programme");
    expect(f.effaces).toEqual([]);
  });

  it("programmé sans publication retrouvée : rien n'est décidé (reprise au tour suivant)", async () => {
    await poser(A, { linkedin: "programme" });
    const f = faux();
    const r = await retirerPagesRetirees({ connues: [A], enLigne: en(B), deps: f.deps });
    expect(r.retirees).toEqual([]);
    expect((await lire(A, "linkedin")).statut).toBe("programme");
  });

  it("déjà publié : laissé tel quel (Zernio ne sait pas retirer) ; photo effacée, portrait gardé", async () => {
    await poser(A, { linkedin: "publie", instagram: "a_valider", facebook: "a_valider" });
    const f = faux();
    const r = await retirerPagesRetirees({ connues: [A], enLigne: en(B), deps: f.deps });
    expect((await lire(A, "linkedin")).statut).toBe("publie");
    expect((await lire(A, "instagram")).statut).toBe("archive");
    expect(f.effaces).toEqual([{ cle: A, portraits: false }]);
    expect(r.retirees).toEqual([A]);
  });

  it("effacement des fichiers impossible : la page n'est pas marquée retirée (reprise au tour suivant)", async () => {
    await poser(A, { linkedin: "a_valider" });
    const f = faux();
    f.deps.effacerFichiers = vi.fn(async () => { throw new Error("stockage sans effacement"); });
    const r = await retirerPagesRetirees({ connues: [A, B], enLigne: en(B), deps: f.deps });
    expect(r.retirees).toEqual([]);
    expect(await lireParametre<string[]>(PARAM_RETIREES, [])).toEqual([]);
  });
  it("retraits en masse (au-delà du plafond) : aucun retrait, journal « retraits en masse suspects »", async () => {
    const cles = Array.from({ length: MAX_RETRAITS_PAR_TOUR + 1 }, (_, i) => `${i}`.padStart(16, "0"));
    const f = faux();
    const r = await retirerPagesRetirees({ connues: [...cles, B], enLigne: en(B), deps: f.deps });
    expect(r.retirees).toEqual([]);
    expect(f.effaces).toEqual([]);
    expect(f.journal.join(" ")).toContain("retraits en masse suspects");
  });
  it("liste vide alors que le Studio connaît une page : aucun retrait, journal « liste vide suspecte »", async () => {
    await poser(A, { linkedin: "a_valider", instagram: "a_valider", facebook: "a_valider" });
    const f = faux();
    const r = await retirerPagesRetirees({ connues: [A], enLigne: [], deps: f.deps });
    expect(r.retirees).toEqual([]);
    expect((await lire(A, "linkedin")).statut).toBe("a_valider");
    expect(f.effaces).toEqual([]);
    expect(f.journal.join(" ")).toContain("liste vide suspecte");
  });

  it("page toujours en ligne : rien ; page déjà retirée : rien de nouveau", async () => {
    await poser(A, { linkedin: "a_valider" });
    const f = faux();
    expect((await retirerPagesRetirees({ connues: [A], enLigne: en(A), deps: f.deps })).retirees).toEqual([]);
    expect(f.effaces).toEqual([]);
    await ecrireParametre(PARAM_RETIREES, [A]);
    await retirerPagesRetirees({ connues: [A], enLigne: en(B), deps: f.deps });
    expect(f.effaces).toEqual([]);
  });

  it("l'état renvoyé au site dit « retire_studio » pour un créneau archivé par le retrait, « publie » pour un post parti", async () => {
    await poser(A, { linkedin: "publie", instagram: "a_valider", facebook: "a_valider" });
    await retirerPagesRetirees({ connues: [A], enLigne: en(B), deps: faux().deps });
    const retirees = new Set(await lireParametre<string[]>(PARAM_RETIREES, []));
    const posts = etatsPourLeSite(await depots().creneauxEditoriaux.lister(() => true), retirees);
    const parReseau = Object.fromEntries(posts.map((p) => [p.reseau, p.etat]));
    expect(parReseau).toEqual({ linkedin: "publie", instagram: "retire_studio", facebook: "retire_studio" });
  });
});

describe("G5 · dans le tour quotidien", () => {
  const CANAUX: CanalPublication[] = [
    { id: "li", organisationId: "z", nom: "Profil fictif", service: "linkedin", genre: "profile", deconnecte: false },
    { id: "ig", organisationId: "z", nom: "Instagram fictif", service: "instagram", deconnecte: false },
    { id: "fb", organisationId: "z", nom: "Axion-IA.com", service: "facebook", genre: "page", deconnecte: false },
  ];
  it("une page disparue de la liste : ses créneaux sont archivés et le site est prévenu ; liste vide : rien", async () => {
    await ecrireParametre(PARAM_REGLAGES, { actif: true });
    await ecrireParametre(PARAM_FAITS, [A]);
    await poser(A, { linkedin: "a_valider", instagram: "a_valider", facebook: "a_valider" });
    const envoyerEtats = vi.fn(async () => ({ ok: true as const }));
    const d = (liste: CollaborateurDuSite[]) => ({
      maintenant: () => new Date("2026-12-10T10:00:00.000Z"),
      lireCollaborateurs: async () => ({ ok: true as const, enLigne: liste }),
      canaux: async () => CANAUX,
      visuel: async () => null,
      texte: async () => null,
      envoyerEtats,
      retrait: faux().deps,
    });
    await tourCollaborateurs(d([]));
    expect((await lire(A, "linkedin")).statut).toBe("a_valider");
    await ecrireParametre(PARAM_DERNIERE, null);
    await tourCollaborateurs(d(en(B)));
    expect((await lire(A, "linkedin")).statut).toBe("archive");
    const envoye = (envoyerEtats.mock.calls.at(-1) as unknown as [{ etat: string }[]])[0];
    expect(envoye.every((p) => p.etat === "retire_studio")).toBe(true);
  });
});
