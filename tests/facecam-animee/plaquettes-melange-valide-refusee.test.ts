/**
 * S-15-b3-v21s · face caméra animée : dans UNE opération `plaquettesV4` du chat, un MÉLANGE d'une demande valide et d'une
 * refusée — la valide est RENDUE (re-rendu gratuit de la version gardée, 0 Opus, 0 vidéo, 0 IA) et la refusée est SIGNALÉE
 * avec sa raison par la lecture/l'application des opérations (`index.ts` ~524-529 : ce `refus` est ce que le moteur joint
 * au message quand RIEN n'a pu être appliqué ; ici la valide passe, le rendu part). Banc recopié de retouche-plaquettes-s15b3.test.ts.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { appliquerOperationsPlaquettes, lireOperationsPlaquettes, listerPlaquettes } from "@/domaine/facecam-animee/appliquer-plaquettes";
import type { PlanFacecamAnimee } from "@/domaine/facecam-animee/plan";
import type { CommandeFabrication, MotHorodate, Travail } from "@/domaine/types";
import { creerMoteurMontageFacecamAnimee, ID_MOTEUR_FACECAM_ANIMEE } from "@/moteurs/montage-facecam-animee";
import type { OutilsChaineV4 } from "@/moteurs/montage-facecam-animee/chaine-v4";
import type { ParentRetouche, ResultatFabrication } from "@/moteurs/types";

const RACINE = join(__dirname, "..", "..");
const PLAN_VALIDE = JSON.parse(readFileSync(join(RACINE, "docs/facecam-animee-v4/repetition-generale/plan-realisateur.json"), "utf8")) as PlanFacecamAnimee;
const BRUT = JSON.parse(readFileSync(join(RACINE, "tests/fixtures/img7747-v2-montage-reel.json"), "utf8")) as { mots: MotHorodate[] };
const SCRIPT = /const SCRIPT =\s*"([^"]+)"/.exec(readFileSync(join(RACINE, "tests/facecam-reprise-cartes.test.ts"), "utf8"))![1];
const DUREE_PRISE = 130.732;
const PRISE = "studio/dev/entree/facecam-animee/f-1.mov";

const motsForts = [...new Set(PLAN_VALIDE.groupes.flatMap((g) => g.mots.filter((m) => m.fort).map((m) => m.w.replace(/[.,;:!?…«»"“”()]/g, ""))))];
const REPONSE = { cartes: [], fenetres: [], calques: [], zooms: [], motions: [], elementsV4: PLAN_VALIDE.elementsV4!.map((e) => { const { medias, ...reste } = e; void medias; return reste; }), motsForts };

const COMMANDE = { videoId: "v-1", formatId: "facecam-animee", moteurId: ID_MOTEUR_FACECAM_ANIMEE, ratios: ["9:16"], briques: {}, distribution: [], entrees: { facecamAnimee: { priseCle: PRISE, fichierId: "f-1", texteValide: SCRIPT, accordEssaiReel: true } } } as unknown as CommandeFabrication;

/** Outils doubles qui COMPTENT chaque appel (aucun réseau). */
function outilsDoubles() {
  const o = {
    transcrire: vi.fn(async () => ({ mots: BRUT.mots, dureeSec: DUREE_PRISE })),
    reperer: vi.fn(async () => null),
    plafondClaudeAtteint: vi.fn(async () => false),
    appelerRealisateur: vi.fn(async () => ({ ok: true as const, donnees: REPONSE })),
    videos: vi.fn(async (d: { plan: PlanFacecamAnimee }) => {
      const els = (d.plan.elementsV4 ?? []).map((e, i) => (PLAN_VALIDE.elementsV4![i].medias ? { ...e, medias: PLAN_VALIDE.elementsV4![i].medias } : e));
      const noms = [...new Set(els.flatMap((e) => e.medias ?? []))].filter((m) => m.startsWith("broll/")).map((m) => m.slice("broll/".length));
      return { plan: { ...d.plan, elementsV4: els }, fichiers: noms.map((nom) => ({ nom, cle: `studio/dev/facecam-animee/v-1/broll/${nom}` })), manques: [] };
    }),
    planScenes: { appeler: vi.fn(async () => ({ ok: false as const, raison: "double" })) },
    rendre: vi.fn(async (d: { idRendu: string; plan: PlanFacecamAnimee }) => ({ cle: `studio/dev/facecam-animee/v-1/${d.idRendu}.mp4`, vignetteCle: `studio/dev/facecam-animee/v-1/${d.idRendu}.jpg`, dureeSec: d.plan.duree, taille: 34_000_000 })),
  };
  return o;
}
type Doubles = ReturnType<typeof outilsDoubles>;
const enOutils = (o: Doubles, sansAppelPlanScenes = false) => ({ ...o, planScenes: sansAppelPlanScenes ? {} : o.planScenes }) as unknown as OutilsChaineV4;

async function jusquAuBout(m: ReturnType<typeof creerMoteurMontageFacecamAnimee>, t: Travail): Promise<{ travail: Travail; resultat?: ResultatFabrication }> {
  let r: { travail: Travail; resultat?: ResultatFabrication } = { travail: t };
  for (let k = 0; k < 15 && r.travail.statut !== "termine" && r.travail.statut !== "echec"; k++) r = await m.avancer(r.travail, COMMANDE);
  return r;
}

/** Version d'origine finie par la vraie chaîne, puis son projet passé par la base (JSON). */
async function versionOrigine() {
  const o = outilsDoubles();
  const m = creerMoteurMontageFacecamAnimee({ outils: async () => enOutils(o, true), statutFormat: "masque" });
  const fin = await jusquAuBout(m, await m.lancer(COMMANDE, { travailId: "trav-1", versionId: "ver-1", titre: "Essai" }));
  expect(fin.travail.statut).toBe("termine");
  const parent: ParentRetouche = { versionId: "ver-1", projetMontage: JSON.parse(JSON.stringify(fin.resultat!.projetMontage)), pistes: [] };
  return { parent };
}

const CTX = { travailId: "trav-2", versionId: "ver-2", titre: "Essai", maintenant: Date.UTC(2026, 10, 18, 12) };
const demande = (parent: ParentRetouche | undefined, operations?: unknown[]) => ({ commande: COMMANDE, contexte: CTX, planIds: ["p-1"], consigne: "Refaire", parent, ...(operations ? { operations } : {}) }) as Parameters<ReturnType<typeof creerMoteurMontageFacecamAnimee>["retoucher"]>[0];

/** Retouche gratuite ET plaquettes allumées ; compte les appels qui seraient payés. */
async function essai(parent: ParentRetouche, operations: unknown[]) {
  const o = outilsDoubles();
  const m = creerMoteurMontageFacecamAnimee({ outils: async () => enOutils(o), retoucheGratuite: () => true, statutFormat: "masque", plaquettes: () => true });
  const t = await m.retoucher(demande(parent, operations));
  const apres = await jusquAuBout(m, t);
  const payants = [o.transcrire, o.reperer, o.appelerRealisateur, o.videos, o.planScenes.appeler, o.plafondClaudeAtteint].reduce((n, f) => n + f.mock.calls.length, 0);
  return { o, t, apres, payants };
}

/** Une plaquette qui a du texte (pour la demande valide) et le plan gardé lu du parent. */
function cibles(parent: ParentRetouche) {
  const plan = parent.projetMontage!.plan as PlanFacecamAnimee;
  const liste = listerPlaquettes(plan);
  const avecMots = liste.find((p) => p.mots?.length)!;
  return { plan, liste, avecMots };
}
const enUneOperation = (internes: unknown[]) => [{ type: "plaquettesV4", operations: internes }];

describe("S-15-b3 · mélange valide + refusée dans la même opération plaquettesV4", () => {
  it("(a) la valide est rendue (0 €, prise et sous-titres inchangés) ; la refusée est signalée avec sa raison", async () => {
    const { parent } = await versionOrigine();
    const c = cibles(parent);
    const internes = [{ type: "changer-texte", uid: c.avecMots.uid, mots: ["NOUVEAU"] }, { type: "retirer", uid: "plaquette-inexistante-99" }];
    // Témoin : la reprise SANS opération (version gardée refaite telle quelle).
    const temoin = await essai(parent, []);
    expect(temoin.apres.travail.statut).toBe("termine");
    const renduTemoin = temoin.o.rendre.mock.calls[0][0] as Record<string, unknown>;

    const { t, apres, payants, o } = await essai(parent, enUneOperation(internes));
    // La valide est rendue : reprise gratuite au rendu, vidéo terminée, aucun appel payant.
    expect(t.statut).toBe("en_file");
    expect(t.erreur).toBeUndefined();
    expect((t.parametres?.facecamAnimeeV4 as { etape: string }).etape).toBe("rendu");
    expect(apres.travail.statut).toBe("termine");
    expect(apres.travail.erreur).toBeUndefined();
    expect(payants).toBe(0);
    expect(o.rendre).toHaveBeenCalledTimes(1);
    expect(apres.resultat?.lignesReelles.every((l) => l.total.centimes === 0)).toBe(true);
    const rendu = o.rendre.mock.calls[0][0] as Record<string, unknown> & { plan: PlanFacecamAnimee };
    for (const cle of ["priseCle", "gardes", "recadrage", "videos"]) expect(rendu[cle], cle).toEqual(renduTemoin[cle]);
    expect(rendu.plan.groupes).toEqual((renduTemoin.plan as PlanFacecamAnimee).groupes); // sous-titres (coupes et mots) inchangés
    // Le changement de texte (la valide) est dans le plan rendu ; la plaquette fantôme (la refusée) n'a rien retiré.
    const apresListe = listerPlaquettes(rendu.plan);
    expect(apresListe).toHaveLength(c.liste.length);
    expect(apresListe.some((p) => p.mots?.join(" ") === "NOUVEAU")).toBe(true);
    // La refusée est signalée : la lecture puis l'application branchées par le moteur (index.ts ~524-529) rendent sa raison, sans empêcher la valide.
    const lues = lireOperationsPlaquettes(internes);
    expect(lues.remarques).toEqual([]);
    const r = appliquerOperationsPlaquettes(c.plan, lues.operations);
    expect(r.appliquees).toBe(1);
    expect(r.refus).toEqual(["Cette plaquette n'existe plus dans le plan."]);
  });

  it("(b) valide + illisible (choisir-variante) : la valide est rendue ; l'incomprise est signalée (remarque, jamais une exception)", async () => {
    const { parent } = await versionOrigine();
    const c = cibles(parent);
    const internes = [{ type: "changer-texte", uid: c.avecMots.uid, mots: ["NOUVEAU"] }, { type: "choisir-variante", uid: c.avecMots.uid, variante: "bleue" }];
    const { t, apres, payants, o } = await essai(parent, enUneOperation(internes));
    expect(t.statut).toBe("en_file");
    expect(apres.travail.statut).toBe("termine");
    expect(payants).toBe(0);
    expect(o.rendre).toHaveBeenCalledTimes(1);
    const rendu = o.rendre.mock.calls[0][0] as { plan: PlanFacecamAnimee };
    expect(listerPlaquettes(rendu.plan).some((p) => p.mots?.join(" ") === "NOUVEAU")).toBe(true);
    // La demande illisible est signalée par la remarque que le moteur joint au refus quand rien n'est appliqué (index.ts ~529).
    const lues = lireOperationsPlaquettes(internes);
    expect(lues.operations).toHaveLength(1);
    expect(lues.remarques).toEqual(["Changer l'animation d'une plaquette n'est pas encore possible."]);
  });
});
