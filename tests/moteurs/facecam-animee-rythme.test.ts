/**
 * FICHE 32 — brancher `rythmeVideo.facecam-animee` : les calques de FAMILLE T du rythme, posés avec le plan de scènes
 * et RETIRÉS sous les plaquettes v4.
 *
 * ÉTEINT (le défaut) : aucune pose, aucun plan de scènes — la sortie d'avant la fiche, à l'identique. ALLUMÉ : le niveau
 * est toujours « dynamique » (le seul cran permis à ce générateur), les poses viennent de `effetsPermis("facecam-animee",
 * "dynamique")` restreint aux calques de la fiche (jamais un effet de famille C, F, L, P ou V, jamais un zoom), et AUCUNE
 * pose ne tombe pendant une plaquette v4 (marge de 200 ms de `retirerPiecesSousV4`). Les quatre cas du plan sont
 * couverts : 1080 × 1920 (9:16) et 1920 × 1080 (16:9), durée courte (2 s) et longue (30 s).
 *
 * Le chemin réel est éprouvé aussi : vraie `avancerChaineV4` au pas « rendu », `rendre` factice qui CAPTE son entrée,
 * réglage écrit dans les dépôts mémoire (aucun appel payant, aucun rendu).
 *
 * Les tests injectent la lecture : aucun dépôt, aucun service pour la partie pure. Deux appels identiques rendent le
 * même résultat (graine fixe).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOGUE_BRIQUES } from "@/briques/plan-scenes/catalogue";
import { estGardee } from "@/briques/plan-scenes/pieces-gardees";
import { intervallesV4, MARGE_V4_MS, retirerPiecesSousV4 } from "@/briques/plan-scenes-generateurs/filtre-v4";
import type { FormatPlan, PlanValide, SceneValide } from "@/briques/plan-scenes/schema";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import { niveauParDefaut } from "@/briques/rythme-video/constantes";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import type { PlanFacecamAnimee } from "@/domaine/facecam-animee/plan";
import { avancerChaineV4, VERSION_CHAINE_V4, type EtatChaineV4, type OutilsChaineV4 } from "@/moteurs/montage-facecam-animee/chaine-v4";
import type { MotTranscrit } from "@/moteurs/montage-facecam-animee/realisateur";
import {
  CALQUE_EXCEPTION_A_DEMANDER,
  NIVEAU_RYTHME_FACECAM_ANIMEE,
  PIECES_CALQUES,
  calquesFacecamAnimee,
  effetsCalquesFacecamAnimee,
  joindrePlansScenes,
  motsDitsDeLaPose,
  rythmeFacecamAnimee,
  type DemandeRythmeFacecamAnimee,
  type DependancesRythmeFacecamAnimee,
  type ResultatRythmeFacecamAnimee,
} from "@/moteurs/montage-facecam-animee/rythme";

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");

/** Plan v4 réel de la répétition générale : ses plaquettes `elementsV4` font foi. */
const PLAN_V4 = JSON.parse(readFileSync(join(__dirname, "..", "..", "docs/facecam-animee-v4/repetition-generale/plan-realisateur.json"), "utf8")) as PlanFacecamAnimee;

/** Les deux formats du plan : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const CAS: readonly { nom: string; format: FormatPlan }[] = [
  { nom: "9:16", format: { largeur: 1080, hauteur: 1920, fps: 25 } },
  { nom: "16:9", format: { largeur: 1920, hauteur: 1080, fps: 25 } },
];

/** Durées du plan : courte (≤ 2 s) et longue. */
const DUREES = [2, 30];

/** Mots réguliers (un toutes les 0,5 s), tous forts (« facture », « devis ») : un calque qui exige un mot fort a de quoi se poser. */
const motsDe = (dureeSec: number): MotTranscrit[] => {
  const n = Number.isFinite(dureeSec) && dureeSec > 0 ? Math.ceil(dureeSec / 0.5) + 1 : 2;
  return Array.from({ length: n }, (_, i) => ({ w: i % 2 === 0 ? "facture" : "devis", a: i * 0.5, f: i * 0.5 + 0.4 }));
};

/** Lecture éteinte / allumée, sans dépôt. */
const lire = (valeur: { niveau?: string } | null): DependancesRythmeFacecamAnimee => ({ lire: async () => valeur });

/** Demande complète pour un format, une durée et un plan v4 donnés. */
const demande = (format: FormatPlan, dureeSec: number, plan: PlanFacecamAnimee = PLAN_V4): DemandeRythmeFacecamAnimee => ({ plan, mots: motsDe(dureeSec), dureeSec, format });

/** Les poses d'une lecture allumée. */
const poses = async (format: FormatPlan, dureeSec: number, plan: PlanFacecamAnimee = PLAN_V4): Promise<ResultatRythmeFacecamAnimee> => rythmeFacecamAnimee(demande(format, dureeSec, plan), lire({}));

/** Un plan v4 sans aucune plaquette : les calques ont alors tout le champ libre. */
const sansPlaquette = (): PlanFacecamAnimee => ({ ...PLAN_V4, elementsV4: [] });

/** Un plan v4 dont les plaquettes couvrent toute la vidéo : rien ne peut survivre dessous. */
const couvrantTout = (dureeSec: number): PlanFacecamAnimee => ({ ...PLAN_V4, elementsV4: [{ id: "e1", debut: 0, fin: dureeSec }] });

/** Un plan v4 à plaquettes serrées (une toutes les 3 s, 2 s de large) : la plupart des calques tombent dessous. */
const plaquettesSerrees = (dureeSec: number): PlanFacecamAnimee => ({
  ...PLAN_V4,
  elementsV4: Array.from({ length: Math.floor(dureeSec / 3) }, (_, i) => ({ id: `e${i + 1}`, debut: i * 3, fin: i * 3 + 2 })),
});

/** Un plan v4 à deux plaquettes larges : il reste de la place avant, entre et après. */
const quelquesPlaquettes = (dureeSec: number): PlanFacecamAnimee => ({
  ...PLAN_V4,
  elementsV4: [
    { id: "e1", debut: Math.round(dureeSec * 0.3), fin: Math.round(dureeSec * 0.5) },
    { id: "e2", debut: Math.round(dureeSec * 0.6), fin: Math.round(dureeSec * 0.7) },
  ],
});

/** Recouvrement d'un intervalle avec une plaquette, marge de 200 ms comprise (la règle de `retirerPiecesSousV4`). */
const sousPlaquette = (debutMs: number, finMs: number, plaquettes: readonly { debutMs: number; finMs: number }[]): boolean =>
  plaquettes.some((e) => debutMs < e.finMs + MARGE_V4_MS && e.debutMs - MARGE_V4_MS < finMs);

/** Famille et portée d'un effet du catalogue. */
const descripteur = (id: string) => CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id);

describe("rythmeFacecamAnimee — réglage éteint : la sortie d'avant la fiche, à l'identique", () => {
  for (const { nom, format } of CAS) {
    for (const duree of DUREES) {
      it(`${nom}, ${duree} s : aucune pose, aucun plan de scènes`, async () => {
        expect(await rythmeFacecamAnimee(demande(format, duree), lire(null))).toEqual({ poses: [], plan: null });
      });
    }
  }

  it("le réglage est lu sur le générateur « facecam-animee », jamais sur une autre clé", async () => {
    const lus: string[] = [];
    await rythmeFacecamAnimee(demande(CAS[0].format, 30), {
      lire: async (generateur) => {
        lus.push(generateur);
        return null;
      },
    });
    expect(lus).toEqual(["facecam-animee"]);
  });

  it("une durée illisible ou nulle ne pose rien, même réglage allumé", async () => {
    for (const duree of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(await rythmeFacecamAnimee(demande(CAS[0].format, duree), lire({}))).toEqual({ poses: [], plan: null });
    }
  });

  it("aucun mot lisible : rien à poser", async () => {
    expect(await rythmeFacecamAnimee({ plan: PLAN_V4, mots: [], dureeSec: 30, format: CAS[0].format }, lire({}))).toEqual({ poses: [], plan: null });
    // Entrées absurdes (mot vide, instants illisibles, entrée nulle) : écartées, jamais une exception.
    const absurdes = [{ w: "", a: Number.NaN, f: Number.NaN }, null, { w: "devis", a: Number.NEGATIVE_INFINITY, f: 1 }] as unknown as MotTranscrit[];
    expect(await rythmeFacecamAnimee({ plan: PLAN_V4, mots: absurdes, dureeSec: 30, format: CAS[0].format }, lire({}))).toEqual({ poses: [], plan: null });
  });
});

describe("rythmeFacecamAnimee — réglage allumé : famille T en calques, jamais sous une plaquette", () => {
  for (const { nom, format } of CAS) {
    it(`${nom} : les calques existent (30 s), une scène par pose`, async () => {
      const r = await poses(format, 30, sansPlaquette());
      expect(r.plan).not.toBeNull();
      expect(r.poses.length).toBeGreaterThan(0);
      expect(r.plan!.scenes.length).toBe(r.poses.length);
    });

    for (const duree of DUREES) {
      it(`${nom}, ${duree} s : aucune pose ne tombe pendant une plaquette v4 (marge 200 ms)`, async () => {
        const plaquettes = intervallesV4(PLAN_V4);
        expect(plaquettes.length).toBeGreaterThan(0);
        const r = await poses(format, duree);
        for (const pose of r.poses) expect(sousPlaquette(pose.debutMs, pose.finMs, plaquettes), `${pose.effetId} ${pose.debutMs}-${pose.finMs}`).toBe(false);
        for (const scene of r.plan?.scenes ?? []) expect(sousPlaquette(scene.debutMs, scene.finMs, plaquettes), scene.id).toBe(false);
      });

      it(`${nom}, ${duree} s : plaquettes serrées — les calques survivants restent hors plaquette`, async () => {
        const plan = plaquettesSerrees(duree);
        const plaquettes = intervallesV4(plan);
        const r = await poses(format, duree, plan);
        for (const pose of r.poses) expect(sousPlaquette(pose.debutMs, pose.finMs, plaquettes)).toBe(false);
        for (const scene of r.plan?.scenes ?? []) expect(sousPlaquette(scene.debutMs, scene.finMs, plaquettes)).toBe(false);
      });
    }
  }

  it("une plaquette qui couvre toute la vidéo retire tous les calques : rien n'est posé", async () => {
    for (const { format } of CAS) expect(await poses(format, 30, couvrantTout(30))).toEqual({ poses: [], plan: null });
  });

  it("les poses gardées sont EXACTEMENT les scènes gardées (même compte, mêmes instants)", async () => {
    const r = await poses(CAS[0].format, 30, quelquesPlaquettes(30));
    expect(r.plan).not.toBeNull();
    expect(r.poses.length).toBeGreaterThan(0);
    expect(r.plan!.scenes.map((s) => [s.debutMs, s.finMs])).toEqual(r.poses.map((p) => [p.debutMs, p.finMs]));
    // Les identifiants gardent le rang d'origine des poses (aucune renumérotation) : une scène retirée ne renomme rien.
    for (const s of r.plan!.scenes) expect(s.id).toMatch(/^calque-\d+$/);
    expect(new Set(r.plan!.scenes.map((s) => s.id)).size).toBe(r.plan!.scenes.length);
    const sansFiltre = await poses(CAS[0].format, 30, sansPlaquette());
    for (const s of r.plan!.scenes) expect(sansFiltre.plan!.scenes.map((x) => x.id)).toContain(s.id);
  });

  it("le filtre RETIRE vraiment : un plan à deux plaquettes garde moins de calques qu'un plan vide", async () => {
    const libre = await poses(CAS[0].format, 30, sansPlaquette());
    const occupe = await poses(CAS[0].format, 30, quelquesPlaquettes(30));
    expect(occupe.poses.length).toBeLessThan(libre.poses.length);
    const plaquettes = intervallesV4(quelquesPlaquettes(30));
    for (const pose of occupe.poses) expect(sousPlaquette(pose.debutMs, pose.finMs, plaquettes)).toBe(false);
  });

  it("un plan v4 PLEIN (plaquettes jointives, celui de la répétition générale) ne laisse aucune place : rien n'est posé", async () => {
    const plaquettes = intervallesV4(PLAN_V4);
    for (let k = 1; k < plaquettes.length; k++) expect(plaquettes[k].debutMs).toBe(plaquettes[k - 1].finMs); // aucune trouée
    expect(await poses(CAS[0].format, 30)).toEqual({ poses: [], plan: null });
  });

  it("seuls des effets de famille T de portée « calque » sont posés, tous permis par la matrice", async () => {
    const permis = effetsPermis("facecam-animee", "dynamique");
    for (const { format } of CAS) {
      const r = await poses(format, 30, sansPlaquette());
      for (const pose of r.poses) {
        const d = descripteur(pose.effetId);
        expect(d, pose.effetId).toBeDefined();
        expect(d!.famille).toBe("T");
        expect(d!.portee).toBe("calque");
        expect(permis).toContain(pose.effetId);
        expect(Object.hasOwn(PIECES_CALQUES, pose.effetId)).toBe(true);
        expect(pose.debutMs).toBeGreaterThanOrEqual(0);
        expect(pose.finMs).toBeLessThanOrEqual(30000);
        expect(pose.finMs).toBeGreaterThan(pose.debutMs);
        expect(pose.motIndex).toBeGreaterThanOrEqual(0);
        expect(pose.zone).toBe("bas");
      }
    }
  });

  it("les autres familles et les autres portées de la matrice ne sont jamais posées", async () => {
    const matrice = effetsPermis("facecam-animee", "dynamique");
    const ecartes = matrice.filter((id) => {
      const d = descripteur(id);
      return d!.famille !== "T" || d!.portee !== "calque";
    });
    expect(ecartes.length).toBeGreaterThan(0); // la matrice en ouvre bien d'autres : c'est le module qui les écarte
    for (const id of ecartes) expect(effetsCalquesFacecamAnimee()).not.toContain(id);
    expect(effetsCalquesFacecamAnimee()).toEqual(matrice.filter((id) => Object.hasOwn(PIECES_CALQUES, id)));
  });

  it("le niveau est toujours « dynamique » : ni le cran du dosage ni le niveau en base n'en changent rien", async () => {
    expect(NIVEAU_RYTHME_FACECAM_ANIMEE).toBe("dynamique");
    expect(NIVEAU_RYTHME_FACECAM_ANIMEE).toBe(niveauParDefaut("facecam-animee"));
    const reference = await poses(CAS[0].format, 30, sansPlaquette());
    expect((await rythmeFacecamAnimee(demande(CAS[0].format, 30, sansPlaquette()), lire({ niveau: "sobre" }))).poses).toEqual(reference.poses);
    expect((await rythmeFacecamAnimee(demande(CAS[0].format, 30, sansPlaquette()), lire({ niveau: "dynamique" }))).poses).toEqual(reference.poses);
    // Les niveaux fermés par la matrice ne posent rien : c'est la matrice qui décide, jamais la valeur lue.
    expect(effetsPermis("facecam-animee", "sobre")).toEqual([]);
    expect(effetsPermis("facecam-animee", "standard")).toEqual([]);
    expect(effetsPermis("facecam-animee", "aucun")).toEqual([]);
  });

  it("deux appels identiques rendent le même résultat (graine fixe, aucune horloge)", async () => {
    for (const { format } of CAS) {
      const a = await poses(format, 30, quelquesPlaquettes(30));
      const b = await poses(format, 30, quelquesPlaquettes(30));
      expect(a).toEqual(b);
      expect(a.poses.length).toBeGreaterThan(0);
      expect(a.plan!.scenes.map((s) => s.empreinte)).toEqual(b.plan!.scenes.map((s) => s.empreinte));
    }
  });

  it("aucun zoom : le module ne rend que les poses et leur plan de scènes", async () => {
    const r = await poses(CAS[0].format, 30, sansPlaquette());
    expect(Object.keys(r).sort()).toEqual(["plan", "poses"]);
    for (const pose of r.poses) expect(Object.keys(pose).sort()).toEqual(["debutMs", "effetId", "finMs", "motIndex", "zone"]);
  });

  it("la partie pure (sans réglage) rend exactement ce que rend le service", async () => {
    const d = demande(CAS[0].format, 30, quelquesPlaquettes(30));
    expect(calquesFacecamAnimee(d)).toEqual(await poses(CAS[0].format, 30, quelquesPlaquettes(30)));
  });
});

describe("rythmeFacecamAnimee — le plan de scènes des calques", () => {
  const plan = async (format: FormatPlan, dureeSec: number, p: PlanFacecamAnimee = sansPlaquette()): Promise<PlanValide> => (await poses(format, dureeSec, p)).plan!;

  for (const { nom, format } of CAS) {
    it(`${nom} : format du plan, face caméra, mots de la vidéo, empreintes par scène`, async () => {
      const p = await plan(format, 30);
      expect(p.format).toEqual(format);
      expect(p.facecam).toBe(true);
      expect(p.mots.length).toBe(motsDe(30).length);
      expect(p.dureeMs).toBeGreaterThanOrEqual(30000);
      expect(p.habillage).toEqual({ fond: "ivoire", accent: "terracotta" });
      for (const s of p.scenes) {
        expect(s.empreinte).toMatch(/^[0-9a-f]{16}$/);
        expect(s.version).toBe(1);
        expect(s.niveau).toBe(1);
        expect(s.finMs).toBeGreaterThan(s.debutMs);
        expect(s.mots.premier).toBeLessThanOrEqual(s.mots.dernier);
      }
    });
  }

  it("chaque scène est posée en bas (jamais devant le visage) avec une entrée douce", async () => {
    const p = await plan(CAS[0].format, 30);
    for (const s of p.scenes) {
      expect(s.position).toBe("bas");
      expect(["fondu", "glisse-haut", "glisse-gauche", "zoom-doux"]).toContain(s.transition.entree);
      expect(s.transition.dureeMs).toBeGreaterThanOrEqual(200);
      expect(s.transition.dureeMs).toBeLessThanOrEqual(800);
      expect(s.transition.dureeMs).toBeLessThanOrEqual(Math.max(200, Math.floor((s.finMs - s.debutMs) / 3)));
    }
  });

  it("les pièces posées sont hors porte : jamais un objet `objet-*`", async () => {
    const p = await plan(CAS[0].format, 30);
    for (const s of p.scenes) {
      expect(["legende", "etapes", "liste-au-mot"]).toContain(s.piece);
      expect(s.piece.startsWith("objet-")).toBe(false);
    }
  });

  it("les pièces de la table ne sont jamais gardées par `objetsPermis` (la porte n'est pas forcée)", () => {
    for (const { piece } of Object.values(PIECES_CALQUES)) expect(estGardee(CATALOGUE_BRIQUES[piece]), piece).toBe(false);
  });

  it("la pièce suit la table des calques, avec le repli d'une légende quand la pièce en demande trop", async () => {
    const r = await poses(CAS[0].format, 30, sansPlaquette());
    for (const [k, s] of r.plan!.scenes.entries()) {
      const voulue = PIECES_CALQUES[r.poses[k]!.effetId]!;
      if (voulue.piece === "legende") {
        expect(s.piece).toBe("legende");
        expect((s.parametres as { style: string }).style).toBe(voulue.style);
        continue;
      }
      // Deux mots dits ou plus : la pièce de liste (2 à 6 éléments) ; un seul mot : la légende de repli.
      expect(s.piece === voulue.piece || s.piece === "legende").toBe(true);
      if (s.piece === voulue.piece) {
        const elements = (s.parametres as { elements: { surMot: number; aMs: number }[] }).elements;
        expect(elements.length).toBeGreaterThanOrEqual(2);
        expect(elements.length).toBeLessThanOrEqual(6);
        expect(elements[0]!.aMs).toBe(0);
        for (const e of elements) expect(e.surMot).toBeGreaterThanOrEqual(s.mots.premier);
      } else {
        expect((s.parametres as { style: string }).style).toBe("bandeau");
      }
    }
  });

  it("le texte d'une légende ne montre que des mots DITS, coupé à la fin d'un mot", async () => {
    const p = await plan(CAS[0].format, 30);
    const mots = motsDe(30);
    for (const s of p.scenes.filter((x) => x.piece === "legende")) {
      const texte = (s.parametres as { texte: string }).texte;
      expect(texte.length).toBeGreaterThan(0);
      expect(texte.length).toBeLessThanOrEqual(80);
      for (const mot of texte.split(" ")) expect(mots.map((m) => m.w)).toContain(mot);
      expect((s.parametres as { sousTexte: string }).sousTexte).toBe("");
    }
  });

  it("les scènes ne se chevauchent jamais (portée exclusive du distributeur)", async () => {
    const p = await plan(CAS[0].format, 30);
    const triees = [...p.scenes].sort((a, b) => a.debutMs - b.debutMs);
    for (let k = 1; k < triees.length; k++) expect(triees[k].debutMs).toBeGreaterThanOrEqual(triees[k - 1].finMs);
  });
});

describe("EXCEPTION À DEMANDER — surlignage-groupe n'est pas posé", () => {
  it("l'effet est bien ouvert par la matrice pour ce générateur (c'est le module qui l'écarte)", () => {
    expect(effetsPermis("facecam-animee", "dynamique")).toContain(CALQUE_EXCEPTION_A_DEMANDER);
    expect(Object.hasOwn(PIECES_CALQUES, CALQUE_EXCEPTION_A_DEMANDER)).toBe(false);
    expect(effetsCalquesFacecamAnimee()).not.toContain(CALQUE_EXCEPTION_A_DEMANDER);
  });

  it("aucune pose de cet effet, sur les deux formats et les deux durées", async () => {
    for (const { format } of CAS) for (const duree of DUREES) for (const pose of (await poses(format, duree, sansPlaquette())).poses) expect(pose.effetId).not.toBe(CALQUE_EXCEPTION_A_DEMANDER);
  });

  it("le module dit « EXCEPTION À DEMANDER » et n'importe jamais le rendu v4 interdit", () => {
    const source = readFileSync(new URL("../../src/moteurs/montage-facecam-animee/rythme.ts", import.meta.url), "utf8");
    expect(source).toContain("EXCEPTION À DEMANDER");
    expect(source).toContain(CALQUE_EXCEPTION_A_DEMANDER);
    const imports = (source.match(/^import .*$/gm) ?? []).join("\n");
    for (const interdit of ["VideoAnimeeV4", "briques-v4", "master-v4", "videos-v4", "zoom-gratuit"]) expect(imports).not.toContain(interdit);
  });
});

describe("joindrePlansScenes — le plan gardé fait foi", () => {
  const scene = (id: string, debutMs: number, finMs: number) => ({ id, debutMs, finMs, empreinte: "0".repeat(16) }) as unknown as SceneValide;
  const garde = { version: "plan-scenes-1", format: { largeur: 1080, hauteur: 1920, fps: 25 }, facecam: true, dureeMs: 60_000, habillage: { fond: "noir", accent: "orange" }, mots: [], scenes: [scene("s1", 10_000, 12_000)] } as unknown as PlanValide;

  it("sans plan gardé : le plan des calques tel quel", async () => {
    const calques = (await poses(CAS[0].format, 30, sansPlaquette())).plan!;
    expect(joindrePlansScenes(calques, null)).toBe(calques);
    expect(joindrePlansScenes(calques, undefined)).toBe(calques);
  });

  it("avec un plan gardé : scènes rangées par instant, format et habillage du plan gardé, empreintes recalculées", async () => {
    const calques = (await poses(CAS[0].format, 30, sansPlaquette())).plan!;
    const joint = joindrePlansScenes(calques, garde);
    expect(joint.format).toEqual(garde.format);
    expect(joint.habillage).toEqual(garde.habillage);
    expect(joint.dureeMs).toBe(Math.max(garde.dureeMs, calques.dureeMs));
    expect(joint.scenes.length).toBe(calques.scenes.length + 1);
    const debuts = joint.scenes.map((s) => s.debutMs);
    expect(debuts).toEqual([...debuts].sort((a, b) => a - b));
    for (const s of joint.scenes) expect(s.empreinte).toMatch(/^[0-9a-f]{16}$/);
    expect(joint.scenes.some((s) => s.id === "s1")).toBe(true);
  });
});

describe("motsDitsDeLaPose", () => {
  const mots = motsDe(4).map((m) => ({ texte: m.w, debutMs: Math.round(m.a * 1000), finMs: Math.round(m.f * 1000) }));
  it("part du mot d'appui et s'arrête à la fin de la pose", () => {
    expect(motsDitsDeLaPose(mots, { motIndex: 2, debutMs: 1000, finMs: 2000 })).toEqual([2, 3]);
    expect(motsDitsDeLaPose(mots, { motIndex: 0, debutMs: 0, finMs: 500 })).toEqual([0]);
  });
  it("un index hors bornes se retrouve au premier mot de l'instant de la pose ; hors de tout mot : []", () => {
    expect(motsDitsDeLaPose(mots, { motIndex: 99, debutMs: 1000, finMs: 1500 })).toEqual([2]);
    expect(motsDitsDeLaPose(mots, { motIndex: -1, debutMs: 200, finMs: 300 })).toEqual([]);
  });
});

describe("pureté du fichier", () => {
  const source = readFileSync(new URL("../../src/moteurs/montage-facecam-animee/rythme.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun Math.random", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:/);
  });

  it("ne lève jamais : aucun `throw` dans le module", () => {
    expect(source).not.toMatch(/\bthrow\b/);
  });

  it("le seul import de service est la lecture par défaut du réglage", () => {
    const imports = source.match(/^import .*$/gm) ?? [];
    expect(imports.filter((l) => l.includes("@/services/"))).toEqual(['import { lireReglageRythme } from "@/services/rythme-video";']);
  });

  it("le catalogue partagé des effets n'est jamais modifié (copie gelée, marquée « pret »)", () => {
    for (const d of CATALOGUE_EFFETS_RYTHME) if (Object.hasOwn(PIECES_CALQUES, d.id)) expect(d.etat).toBe("a-venir");
    expect(source).toContain('etat: "pret"');
  });
});

/* ------------------------------------------------------------------------------------------------------------ */
/* Chemin réel : la chaîne v4 au pas « rendu », réglage écrit dans les dépôts mémoire                            */
/* ------------------------------------------------------------------------------------------------------------ */

const demandeChaine = { videoId: "v-1", versionId: "ver-1", priseCle: "prises/brute.mp4", titre: "T" };

/** État au pas « rendu » : prise verticale (aucun recadrage), plan v4 donné, mémo de plan de scènes facultatif. */
function etatAuRendu(plan: PlanFacecamAnimee, memo?: PlanValide): EtatChaineV4 {
  return {
    version: VERSION_CHAINE_V4,
    etape: "rendu",
    demande: demandeChaine,
    transcription: { mots: [], dureeSec: 30, largeur: 1080, hauteur: 1920 },
    coupes: { mots: motsDe(30), gardes: [{ debutSec: 0, finSec: 30 }], dureeSec: 30 },
    realisation: { version: "complete", essais: 1, avertissements: 0, plan },
    videos: { fichiers: [], retirees: [], manques: [] },
    ...(memo ? { planScenes: { entree: "e", remarques: [], plan: memo } } : {}),
  } as unknown as EtatChaineV4;
}

/** Un pas de rendu réel, `rendre` factice : rend l'entrée captée et l'état d'après. */
async function rendre(etat: EtatChaineV4): Promise<{ entree: Record<string, unknown>; apres: EtatChaineV4 }> {
  const entrees: Record<string, unknown>[] = [];
  const outils = {
    transcrire: async () => {
      throw new Error("jamais appelé au pas « rendu »");
    },
    plafondClaudeAtteint: async () => false,
    rendre: async (d: Record<string, unknown>) => {
      entrees.push(d);
      return { cle: "rendus/a.mp4", vignetteCle: "rendus/a.jpg", dureeSec: 30, taille: 1 };
    },
  } as unknown as OutilsChaineV4;
  const apres = await avancerChaineV4(etat, outils);
  expect(apres.etape).toBe("prete");
  expect(entrees).toHaveLength(1);
  return { entree: entrees[0], apres };
}

describe("chaîne v4 — éteint : le plan passé au rendu est identique à celui d'avant la fiche", () => {
  it("sans mémo de plan de scènes : le plan du réalisateur, tel quel (même objet)", async () => {
    reinitialiserDepots();
    const plan = { ...PLAN_V4, elementsV4: [] };
    const { entree } = await rendre(etatAuRendu(plan));
    expect(entree.plan).toBe(plan);
    expect(Object.keys(entree.plan as object)).not.toContain("planScenes");
  });

  it("avec un mémo : le plan gardé filtré, exactement comme avant la fiche", async () => {
    reinitialiserDepots();
    const memo = (await poses(CAS[0].format, 30, sansPlaquette())).plan!;
    const plan = PLAN_V4;
    const { entree, apres } = await rendre(etatAuRendu(plan, memo));
    expect((entree.plan as { planScenes: PlanValide }).planScenes).toEqual(retirerPiecesSousV4(memo, intervallesV4(plan)));
    expect(apres.planScenes?.plan).toBe(memo); // le mémo gardé n'est jamais touché
  });
});

describe("chaîne v4 — allumé : les calques se posent avec le plan de scènes, jamais sous une plaquette", () => {
  it("plan sans plaquette : les calques arrivent dans le plan passé au rendu", async () => {
    reinitialiserDepots();
    await ecrireParametre("rythmeVideo.facecam-animee", true);
    const { entree } = await rendre(etatAuRendu({ ...PLAN_V4, elementsV4: [] }));
    const planScenes = (entree.plan as { planScenes?: PlanValide }).planScenes;
    expect(planScenes).toBeDefined();
    expect(planScenes!.scenes.length).toBeGreaterThan(0);
    for (const s of planScenes!.scenes) expect(s.id.startsWith("calque-")).toBe(true);
  });

  it("plan à deux plaquettes : des calques sortent, et AUCUN n'est posé pendant une plaquette", async () => {
    reinitialiserDepots();
    await ecrireParametre("rythmeVideo.facecam-animee", { actif: true });
    const plan = quelquesPlaquettes(30);
    const plaquettes = intervallesV4(plan);
    const { entree } = await rendre(etatAuRendu(plan));
    const planScenes = (entree.plan as { planScenes?: PlanValide }).planScenes;
    expect(planScenes?.scenes.length ?? 0).toBeGreaterThan(0);
    for (const s of planScenes!.scenes) {
      expect(sousPlaquette(s.debutMs, s.finMs, plaquettes), s.id).toBe(false);
      expect(s.id.startsWith("calque-")).toBe(true);
    }
  });

  it("plan v4 plein (répétition générale) : rien n'est posé, le plan passé au rendu reste celui du réalisateur", async () => {
    reinitialiserDepots();
    await ecrireParametre("rythmeVideo.facecam-animee", true);
    const { entree } = await rendre(etatAuRendu(PLAN_V4));
    expect(entree.plan).toBe(PLAN_V4);
    expect(Object.keys(entree.plan as object)).not.toContain("planScenes");
  });

  it("avec un mémo : les scènes du mémo sont gardées, les calques ajoutés, rien sous une plaquette", async () => {
    reinitialiserDepots();
    await ecrireParametre("rythmeVideo.facecam-animee", true);
    const sceneMemo = { id: "s1", version: 1, mots: { premier: 0, dernier: 0 }, debutMs: 100, finMs: 900, niveau: 1, position: "bas", transition: { entree: "fondu", sortie: "fondu", dureeMs: 400 }, piece: "legende", parametres: { texte: "Devis", sousTexte: "", style: "bandeau" }, empreinte: "0".repeat(16) };
    const memo = { version: "plan-scenes-1", format: CAS[0].format, facecam: true, dureeMs: 30_000, habillage: { fond: "ivoire", accent: "terracotta" }, mots: [], scenes: [sceneMemo] } as unknown as PlanValide;
    const plan = quelquesPlaquettes(30);
    const plaquettes = intervallesV4(plan);
    const { entree } = await rendre(etatAuRendu(plan, memo));
    const planScenes = (entree.plan as { planScenes?: PlanValide }).planScenes!;
    expect(planScenes.scenes.some((s) => s.id === "s1")).toBe(true);
    expect(planScenes.scenes.some((s) => s.id.startsWith("calque-"))).toBe(true);
    for (const s of planScenes.scenes) expect(sousPlaquette(s.debutMs, s.finMs, plaquettes), s.id).toBe(false);
  });
});
