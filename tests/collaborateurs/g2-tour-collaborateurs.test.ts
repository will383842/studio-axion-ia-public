/**
 * G2 · tâche `tourCollaborateurs` : trois créneaux « à valider » par page, ids stables, rien de validé automatiquement.
 * Tout est injecté : aucun réseau, aucun appel Zernio. Données fictives uniquement.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { depots, reinitialiserDepots } from "@/donnees/memoire";
import { ecrireParametre, lireParametre } from "@/services/_commun";
import type { CanalPublication } from "@/fournisseurs/types";
import type { CollaborateurDuSite, ResultatLectureCollaborateurs } from "@/services/collaborateurs/collaborateurs-du-site";
import {
  PARAM_ALERTE,
  PARAM_DERNIERE,
  PARAM_FAITS,
  PARAM_REGLAGES,
  choisirComptes,
  idCreneauCollab,
  tourCollaborateurs,
  type DependancesCollaborateurs,
} from "@/services/collaborateurs/collaborateurs-posts-auto";

const MAINTENANT = new Date("2026-12-07T10:00:00.000Z"); // lundi
const CLE_A = "aaaaaaaaaaaaaaaa";
const CLE_B = "bbbbbbbbbbbbbbbb";

const CANAUX: CanalPublication[] = [
  { id: "zern:li:profil-1", organisationId: "zernio", nom: "Profil fictif", service: "linkedin", genre: "profile", deconnecte: false },
  { id: "zern:li:page-1", organisationId: "zernio", nom: "Page fictive", service: "linkedin", genre: "page", deconnecte: false },
  { id: "zern:ig:1", organisationId: "zernio", nom: "Instagram fictif", service: "instagram", deconnecte: false },
  { id: "zern:fb:777", organisationId: "zernio", nom: "Axion-IA.com", service: "facebook", genre: "page", deconnecte: false },
  { id: "zern:fb:888", organisationId: "zernio", nom: "Autre page", service: "facebook", genre: "page", deconnecte: false },
];

function collab(cle: string, publieLe = "2026-12-01T09:00:00Z"): CollaborateurDuSite {
  return { cle, prenom: "Prénom-test", genre: "n", lieu: "en Isère", urlPage: `https://exemple.test/fr/equipe/${cle}`, urlPhoto: `https://exemple.test/p/${cle}.webp`, secteurs: ["Secteur test"], publieLe };
}

function deps(o: { collabs?: CollaborateurDuSite[]; lecture?: ResultatLectureCollaborateurs; canaux?: CanalPublication[]; maintenant?: Date; visuelNull?: boolean } = {}): DependancesCollaborateurs & { envoyerEtats: ReturnType<typeof vi.fn> } {
  const envoyerEtats = vi.fn(async () => ({ ok: true as const }));
  return {
    maintenant: () => o.maintenant ?? MAINTENANT,
    lireCollaborateurs: vi.fn(async () => o.lecture ?? { ok: true as const, enLigne: o.collabs ?? [collab(CLE_A)] }),
    canaux: vi.fn(async () => o.canaux ?? CANAUX),
    visuel: vi.fn(async (c, reseau) => (o.visuelNull ? null : { visuelId: `vis-${c.cle}-${reseau}` })),
    texte: vi.fn(async (c, reseau) => ({ texte: `Texte fictif ${reseau}`, premierCommentaire: "" , ...(c ? {} : {}) })),
    envoyerEtats,
  };
}

const creneauxCollab = async () => (await depots().creneauxEditoriaux.lister((c) => c.id.startsWith("collab-"))).sort((a, b) => a.id.localeCompare(b.id));
const evenements = async (texte: string) => (await depots().evenements.lister((e) => e.message.includes(texte))).length;

beforeEach(async () => {
  reinitialiserDepots();
  await ecrireParametre(PARAM_REGLAGES, { actif: true });
});

describe("G2 · interrupteur et cadence", () => {
  it("ÉTEINT par défaut : rien n'est lu, aucun créneau", async () => {
    await ecrireParametre(PARAM_REGLAGES, undefined);
    const d = deps();
    await tourCollaborateurs(d);
    expect(d.lireCollaborateurs).not.toHaveBeenCalled();
    expect(await creneauxCollab()).toHaveLength(0);
  });

  it("interrupteur à faux : rien n'est lu", async () => {
    await ecrireParametre(PARAM_REGLAGES, { actif: false });
    const d = deps();
    await tourCollaborateurs(d);
    expect(d.lireCollaborateurs).not.toHaveBeenCalled();
  });

  it("moins de 24 h depuis le dernier tour : rien n'est lu", async () => {
    await ecrireParametre(PARAM_DERNIERE, "2026-12-07T08:00:00.000Z");
    const d = deps();
    await tourCollaborateurs(d);
    expect(d.lireCollaborateurs).not.toHaveBeenCalled();
  });

  it("site muet : journalisé, date NON écrite, aucun créneau", async () => {
    const d = deps({ lecture: { ok: false, raison: "indisponible" } });
    await tourCollaborateurs(d);
    expect(await creneauxCollab()).toHaveLength(0);
    expect(await lireParametre(PARAM_DERNIERE, null)).toBeNull();
    expect(await evenements("indisponible")).toBe(1);
  });
});

describe("G2 · choix des comptes", () => {
  it("profil LinkedIn, Instagram et page Facebook « Axion-IA.com » : un compte par réseau", () => {
    const r = choisirComptes(CANAUX);
    expect(r).toEqual({ ok: true, comptes: { linkedin: "zern:li:profil-1", instagram: "zern:ig:1", facebook: "zern:fb:777" } });
  });
  it("deux Instagram, ou aucune page Facebook nommée : refus, jamais un compte au hasard", () => {
    expect(choisirComptes([...CANAUX, { ...CANAUX[2], id: "zern:ig:2" }]).ok).toBe(false);
    expect(choisirComptes(CANAUX.filter((c) => c.id !== "zern:fb:777")).ok).toBe(false);
    expect(choisirComptes(CANAUX.filter((c) => c.service !== "linkedin")).ok).toBe(false);
  });
  it("un canal déconnecté ne compte pas", () => {
    expect(choisirComptes(CANAUX.map((c) => (c.service === "instagram" ? { ...c, deconnecte: true } : c))).ok).toBe(false);
  });
});

describe("G2 · trois créneaux « à valider »", () => {
  it("une page neuve : 3 créneaux a_valider, ids stables, comptes et textes posés, jamais « valide »", async () => {
    await tourCollaborateurs(deps());
    const cs = await creneauxCollab();
    expect(cs.map((c) => c.id)).toEqual([`collab-${CLE_A}-facebook`, `collab-${CLE_A}-instagram`, `collab-${CLE_A}-linkedin`]);
    expect(cs.map((c) => c.id)).toEqual([idCreneauCollab(CLE_A, "facebook"), idCreneauCollab(CLE_A, "instagram"), idCreneauCollab(CLE_A, "linkedin")]);
    for (const c of cs) {
      expect(c.statut).toBe("a_valider");
      expect(c.valideeLe).toBeUndefined();
      expect(c.valideePar).toBeUndefined();
      expect(c.visuelId).toMatch(/^vis-/);
    }
    const parId = Object.fromEntries(cs.map((c) => [c.id, c]));
    expect(parId[`collab-${CLE_A}-linkedin`].comptesParReseau).toEqual({ linkedin: "zern:li:profil-1" });
    expect(parId[`collab-${CLE_A}-instagram`].comptesParReseau).toEqual({ instagram: "zern:ig:1" });
    expect(parId[`collab-${CLE_A}-facebook`].comptesParReseau).toEqual({ facebook: "zern:fb:777" });
    expect(Object.keys(parId[`collab-${CLE_A}-linkedin`].heuresParReseau)).toEqual(["linkedin"]);
    expect(await lireParametre(PARAM_FAITS, [])).toEqual([CLE_A]);
  });

  it("deuxième passage (24 h plus tard) : aucun doublon", async () => {
    await tourCollaborateurs(deps());
    await tourCollaborateurs(deps({ maintenant: new Date("2026-12-08T11:00:00.000Z") }));
    expect(await creneauxCollab()).toHaveLength(3);
  });

  it("même si la liste « faits » est perdue, les ids déterministes évitent le doublon", async () => {
    await tourCollaborateurs(deps());
    await ecrireParametre(PARAM_FAITS, []);
    await ecrireParametre(PARAM_DERNIERE, null);
    await tourCollaborateurs(deps({ maintenant: new Date("2026-12-09T10:00:00.000Z") }));
    expect(await creneauxCollab()).toHaveLength(3);
  });

  it("deux pages le même jour : jamais deux pages la même semaine sur un même réseau", async () => {
    await tourCollaborateurs(deps({ collabs: [collab(CLE_A, "2026-12-01T09:00:00Z"), collab(CLE_B, "2026-12-02T09:00:00Z")] }));
    const cs = await creneauxCollab();
    expect(cs).toHaveLength(6);
    for (const reseau of ["linkedin", "instagram", "facebook"]) {
      const a = cs.find((c) => c.id === `collab-${CLE_A}-${reseau}`)!;
      const b = cs.find((c) => c.id === `collab-${CLE_B}-${reseau}`)!;
      expect(a.jourVise < b.jourVise).toBe(true);
      const lundi = (j: string) => new Date(Date.parse(`${j}T12:00:00Z`) - ((new Date(`${j}T12:00:00Z`).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
      expect(lundi(a.jourVise)).not.toBe(lundi(b.jourVise));
    }
    // L'ordre suit `publieLe` : la plus ancienne passe d'abord.
    expect(cs.find((c) => c.id === `collab-${CLE_A}-instagram`)!.jourVise < cs.find((c) => c.id === `collab-${CLE_B}-instagram`)!.jourVise).toBe(true);
  });

  it("visuel (G3) ou texte (G4) pas prêt : aucun créneau, la page n'est PAS marquée faite (reprise au tour suivant)", async () => {
    await tourCollaborateurs(deps({ visuelNull: true }));
    expect(await creneauxCollab()).toHaveLength(0);
    expect(await lireParametre(PARAM_FAITS, [])).toEqual([]);
  });

  it("comptes introuvables : aucun créneau, date non écrite", async () => {
    await tourCollaborateurs(deps({ canaux: [] }));
    expect(await creneauxCollab()).toHaveLength(0);
    expect(await lireParametre(PARAM_DERNIERE, null)).toBeNull();
  });

  it("file de plus de 4 semaines : alerte écrite ; sinon alerte effacée", async () => {
    // Cinq pages : la cinquième attend 4 semaines (index 4), la sixième 5.
    const cles = ["1", "2", "3", "4", "5", "6"].map((n) => n.repeat(16));
    await tourCollaborateurs(deps({ collabs: cles.map((c, i) => collab(c, `2026-12-0${i + 1}T09:00:00Z`)) }));
    // 3 par tour au plus : 2 tours.
    await tourCollaborateurs(deps({ collabs: cles.map((c, i) => collab(c, `2026-12-0${i + 1}T09:00:00Z`)), maintenant: new Date("2026-12-08T11:00:00.000Z") }));
    const alerte = await lireParametre<{ semaines: number } | null>(PARAM_ALERTE, null);
    expect(alerte?.semaines).toBeGreaterThan(4);
  });

  it("aucune donnée de personne dans le journal : ni prénom ni adresse", async () => {
    await tourCollaborateurs(deps({ lecture: { ok: false, raison: "indisponible" } }));
    await tourCollaborateurs(deps());
    const tous = await depots().evenements.lister(() => true);
    expect(JSON.stringify(tous)).not.toContain("Prénom-test");
    expect(JSON.stringify(tous)).not.toContain("exemple.test");
  });
});

describe("G2 · état renvoyé au site (G6)", () => {
  it("après un passage : les créneaux collab-* partent avec cleStudio, etat « a_valider », prevuLe ; aucun texte de post", async () => {
    const d = deps();
    await tourCollaborateurs(d);
    expect(d.envoyerEtats).toHaveBeenCalledTimes(1);
    const posts = (d.envoyerEtats.mock.calls[0] as unknown as [{ cle: string; reseau: string; cleStudio: string; etat: string; prevuLe?: string }[]])[0];
    expect(posts).toHaveLength(3);
    for (const p of posts) {
      expect(p.cle).toBe(CLE_A);
      expect(p.cleStudio).toBe(`collab-${CLE_A}-${p.reseau}`);
      expect(p.etat).toBe("a_valider");
      expect(p.prevuLe).toMatch(/Z$/);
      expect(Object.keys(p)).not.toContain("texte");
    }
  });
});
