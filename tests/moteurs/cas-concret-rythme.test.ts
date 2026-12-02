/**
 * FICHE 34 — brancher les poses du rythme du cas concret dans les TROUS du plan de scènes.
 *
 * ÉTEINT (le défaut : `posesRythme` absent de l'appel, donc `actif !== true`) : `poserPosesCasConcret` rend LE MÊME
 * plan — mêmes scènes, mêmes bornes, mêmes empreintes : la sortie d'avant la fiche, à l'identique.
 * ALLUMÉ : les poses T/P/L de `effetsPermis("cas-concret", niveau)` ∩ la table du module se posent dans les TROUS du
 * plan, JAMAIS sur une scène existante (durée et bornes des scènes existantes inchangées), et les petits objets
 * passent par les objets INSCRITS du registre, seulement quand la porte `objetsPermis` les ouvre.
 *
 * Les quatre cas du plan sont couverts : 1080 × 1920 (9:16) et 1920 × 1080 (16:9), durée courte (2 s) et longue (24 s).
 * Aucun appel réseau, aucun appel payant : le plan est construit à la main, l'IA n'est jamais appelée.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGUE_BRIQUES, estPiece } from "@/briques/plan-scenes/catalogue";
import { PIECES_OBJETS } from "@/briques/plan-scenes/briques/objets-inscrits";
import { avecEmpreintes } from "@/briques/plan-scenes/empreinte";
import { VERSION_PLAN_SCENES, type FormatPlan, type MotMinute, type PlanValide, type ScenePlan } from "@/briques/plan-scenes/schema";
import { SCENE_MIN_MS, TRANSITION_MAX_MS, TRANSITION_MIN_MS } from "@/briques/plan-scenes/zones";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import { planScenesCasConcret, type GroupePourPlan } from "@/moteurs/montage-cas-concret/plan-scenes";
import {
  EFFETS_POSES_CAS_CONCRET,
  EFFETS_SANS_MOT_CAS_CONCRET,
  EFFETS_SANS_PIECE_CAS_CONCRET,
  FAMILLES_POSES_CAS_CONCRET,
  GENERATEUR_RYTHME_CAS_CONCRET,
  NIVEAU_RYTHME_CAS_CONCRET,
  PIECES_POSES_CAS_CONCRET,
  effetsDistribuablesCasConcret,
  effetsPosablesCasConcret,
  effetsPosesCasConcret,
  niveauPosesCasConcret,
  poserPosesCasConcret,
  posesDuRythmeCasConcret,
  ratioDuPlan,
  type DemandePosesCasConcret,
} from "@/moteurs/montage-cas-concret/rythme";

/** Les deux formats du plan : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const FORMAT_9_16: FormatPlan = { largeur: 1080, hauteur: 1920, fps: 25 };
const FORMAT_16_9: FormatPlan = { largeur: 1920, hauteur: 1080, fps: 25 };

/** Les deux ratios, avec leur format, dans l'ordre du plan. */
const RATIOS: readonly { ratio: RatioEffet; format: FormatPlan }[] = [
  { ratio: "9:16", format: FORMAT_9_16 },
  { ratio: "16:9", format: FORMAT_16_9 },
];

/** Durées du plan : courte (≤ 2 s) et longue. */
const DUREES = [2, 24];

/** Les quatre niveaux de la matrice B.3, du plus calme au plus dense. */
const NIVEAUX = ["aucun", ...NIVEAUX_RYTHME] as const;

/** Mots réguliers (un toutes les 400 ms), tous forts (« facture », « devis ») : une pose qui exige un mot fort a de quoi se poser. */
function motsDe(dureeMs: number): MotMinute[] {
  const n = Number.isFinite(dureeMs) && dureeMs > 0 ? Math.floor(dureeMs / 400) + 1 : 2;
  return Array.from({ length: n }, (_, i) => ({ texte: i % 2 === 0 ? "facture" : "devis", debutMs: i * 400, finMs: i * 400 + 300 }));
}

/** Une scène d'écran ordinaire (légende), la pièce du stock : rien de ce que la fiche pose. */
function ecran(id: string, debutMs: number, finMs: number): ScenePlan {
  return {
    id,
    version: 1,
    mots: { premier: 0, dernier: 0 },
    debutMs,
    finMs,
    niveau: 1,
    position: "centre",
    transition: { entree: "fondu", sortie: "fondu", dureeMs: 400 },
    piece: "legende",
    parametres: { texte: "un écran du cas", sousTexte: "", style: "bandeau" },
  } as unknown as ScenePlan;
}

/** Un plan de scènes validé, à la main : les scènes données, les mots réguliers, les empreintes calculées. */
function planDeTest(o: { format: FormatPlan; dureeMs: number; scenes: readonly ScenePlan[] }): PlanValide {
  return avecEmpreintes({
    version: VERSION_PLAN_SCENES,
    format: o.format,
    facecam: false,
    dureeMs: o.dureeMs,
    habillage: { fond: "ivoire", accent: "terracotta" },
    mots: motsDe(o.dureeMs),
    scenes: [...o.scenes],
  });
}

/** Le plan des essais : deux écrans aux extrémités, un GRAND TROU au milieu (24 s) ou aucun trou (2 s, collé). */
const planTroue = (format: FormatPlan, dureeMs = 24000): PlanValide =>
  planDeTest({ format, dureeMs, scenes: [ecran("s1", 0, 1000), ecran("s2", dureeMs - 1000, dureeMs)] });

/** Le plan SANS trou : un seul écran qui couvre toute la durée. */
const planPlein = (format: FormatPlan, dureeMs = 24000): PlanValide => planDeTest({ format, dureeMs, scenes: [ecran("s1", 0, dureeMs)] });

/** Ce qui identifie une scène existante : ses bornes, son contenu, son empreinte. */
const identite = (s: ScenePlan & { empreinte?: string }) => ({
  id: s.id,
  debutMs: s.debutMs,
  finMs: s.finMs,
  piece: s.piece,
  parametres: s.parametres,
  position: s.position,
  niveau: s.niveau,
  transition: s.transition,
  empreinte: s.empreinte,
});

/** Les scènes d'un plan qui ne viennent pas de la fiche : celles dont l'identifiant commence par « r ». */
const scenesPosees = (plan: PlanValide) => plan.scenes.filter((s) => /^r\d+$/.test(s.id));

const descripteur = (id: string) => CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id);

describe("rythme du cas concret — la porte est ÉTEINTE par défaut", () => {
  it("éteint : le MÊME plan est rendu (mêmes scènes, mêmes bornes, mêmes empreintes)", () => {
    for (const { format } of RATIOS) {
      for (const duree of DUREES) {
        const plan = planTroue(format, duree * 1000);
        const avant = plan.scenes.map(identite);
        const apres = poserPosesCasConcret({ actif: false, plan });
        expect(apres).toBe(plan);
        expect(apres.scenes.map(identite)).toEqual(avant);
        expect(apres.scenes).toHaveLength(plan.scenes.length);
      }
    }
  });

  it("seul `true` exact allume : toute autre valeur éteint", () => {
    const plan = planTroue(FORMAT_9_16);
    for (const actif of [undefined, null, false, 0, 1, "true", "oui", {}, [], { actif: true }] as unknown[]) {
      expect(poserPosesCasConcret({ actif: actif as boolean, plan }), JSON.stringify(actif) ?? "undefined").toBe(plan);
    }
  });

  it("allumé mais AUCUN niveau ouvert (« aucun ») : le plan reçu, tel quel", () => {
    const plan = planTroue(FORMAT_9_16);
    expect(poserPosesCasConcret({ actif: true, plan, niveau: "aucun" })).toBe(plan);
    expect(effetsPermis(GENERATEUR_RYTHME_CAS_CONCRET, "aucun")).toEqual([]);
  });

  it("allumé mais aucun TROU (un écran couvre toute la durée) : le plan reçu, tel quel", () => {
    for (const { format } of RATIOS) {
      const plan = planPlein(format);
      expect(poserPosesCasConcret({ actif: true, plan, niveau: "dynamique" })).toBe(plan);
    }
  });
});

describe("rythme du cas concret — les poses permises (table ∩ matrice B.3)", () => {
  it("la table est celle de la fiche : les familles T, P, L et F du catalogue, jamais C ni V", () => {
    expect([...FAMILLES_POSES_CAS_CONCRET]).toEqual(["T", "P", "L", "F"]);
    expect([...EFFETS_POSES_CAS_CONCRET]).toEqual(["pastille-montante", "pile-pastilles", "mot-emphase", "surlignage-groupe", "nuage-papiers", "liste-construite", "liste-cascade", "noir-blanc-tampon", "fin-logo-noir", "barre-temps"]);
    for (const id of EFFETS_POSES_CAS_CONCRET) expect(FAMILLES_POSES_CAS_CONCRET, id).toContain(descripteur(id)!.famille);
    expect([...EFFETS_SANS_MOT_CAS_CONCRET]).toEqual(["nuage-papiers", "barre-temps"]);
    expect(descripteur("nuage-papiers")).toMatchObject({ famille: "F", portee: "calque" });
    expect(descripteur("barre-temps")).toMatchObject({ famille: "F", portee: "enveloppe-video" });
    expect(GENERATEUR_RYTHME_CAS_CONCRET).toBe("cas-concret");
    expect(NIVEAU_RYTHME_CAS_CONCRET).toBe("sobre");
  });

  it("les poses permises sont un sous-ensemble de la matrice du cas concret, à tous les niveaux", () => {
    for (const niveau of NIVEAUX) {
      const permis = effetsPermis(GENERATEUR_RYTHME_CAS_CONCRET, niveau);
      for (const id of effetsPosesCasConcret(niveau)) expect(permis, `${niveau} : ${id}`).toContain(id);
    }
    // « aucun » n'est pas ouvert au cas concret : le cran qui retire tout ne pose rien.
    expect(effetsPosesCasConcret("aucun")).toEqual([]);
    expect(effetsPosesCasConcret("sobre")).toEqual(["mot-emphase", "fin-logo-noir"]);
    expect(effetsPosesCasConcret("standard")).toEqual(["pastille-montante", "mot-emphase", "surlignage-groupe", "nuage-papiers", "fin-logo-noir"]);
    expect(effetsPosesCasConcret("dynamique")).toEqual([...EFFETS_POSES_CAS_CONCRET]);
  });

  it("les poses DISTRIBUABLES ajoutent les deux effets sans mot de la fiche br-papier-barre-v1", () => {
    expect(effetsDistribuablesCasConcret("sobre")).toEqual(["mot-emphase"]);
    expect(effetsDistribuablesCasConcret("standard")).toEqual(["pastille-montante", "mot-emphase", "nuage-papiers"]);
    expect(effetsDistribuablesCasConcret("dynamique")).toEqual(["pastille-montante", "pile-pastilles", "mot-emphase", "nuage-papiers", "liste-construite", "liste-cascade", "barre-temps"]);
    for (const id of EFFETS_SANS_MOT_CAS_CONCRET) expect(effetsDistribuablesCasConcret("dynamique"), id).toContain(id);
  });

  it("les DECISIONS de poses (sans scène) : éteintes par défaut, papier et barre de temps ouverts par la matrice", () => {
    const plan = planTroue(FORMAT_9_16, 24000);
    expect(posesDuRythmeCasConcret({ actif: false, plan })).toEqual([]);
    expect(posesDuRythmeCasConcret({ actif: true, plan, niveau: "aucun" })).toEqual([]);
    const poses = posesDuRythmeCasConcret({ actif: true, plan, niveau: "dynamique" });
    expect(Array.isArray(poses)).toBe(true);
    for (const pose of poses) expect(effetsDistribuablesCasConcret("dynamique")).toContain(pose.effetId);
    // Deux appels identiques : mêmes décisions (graine fixe, aucune horloge).
    expect(posesDuRythmeCasConcret({ actif: true, plan, niveau: "dynamique" })).toEqual(poses);
  });

  it("les poses POSABLES sont celles qui ont une pièce : les trois autres sont écartées, jamais inventées", () => {
    expect(effetsPosablesCasConcret("dynamique")).toEqual(["pastille-montante", "pile-pastilles", "mot-emphase", "liste-construite", "liste-cascade"]);
    for (const id of EFFETS_SANS_PIECE_CAS_CONCRET) {
      expect(Object.hasOwn(PIECES_POSES_CAS_CONCRET, id), id).toBe(false);
      expect(effetsPosablesCasConcret("dynamique"), id).not.toContain(id);
    }
    // Le pourquoi des deux effets sans mot : le distributeur ne pose jamais un descripteur qui ne couvre aucun mot.
    expect(descripteur("noir-blanc-tampon")).toMatchObject({ famille: "L", portee: "enveloppe-video", motsMax: 0 });
    expect(descripteur("fin-logo-noir")).toMatchObject({ famille: "P", portee: "plein-cadre", motsMax: 0 });
    // Le surlignage, lui, se dessinerait sur les mots des sous-titres : aucune pièce du plan de scènes ne sait le tracer.
    expect(descripteur("surlignage-groupe")).toMatchObject({ famille: "T", portee: "calque" });
  });

  it("un niveau absent ou inconnu retombe sur le profil du générateur (« sobre »)", () => {
    for (const niveau of [undefined, null, 42, {}, [], "n'importe quoi", "Dynamique", "toString", "__proto__"]) {
      expect(niveauPosesCasConcret(niveau)).toBe(NIVEAU_RYTHME_CAS_CONCRET);
      expect(effetsPosesCasConcret(niveau)).toEqual(effetsPosesCasConcret("sobre"));
    }
    for (const niveau of NIVEAUX) expect(niveauPosesCasConcret(niveau)).toBe(niveau);
  });

  it("le catalogue partagé n'est jamais modifié : les poses de la fiche restent « a-venir »", () => {
    const avant = CATALOGUE_EFFETS_RYTHME.map((d) => `${d.id}:${d.etat}`).join("|");
    poserPosesCasConcret({ actif: true, plan: planTroue(FORMAT_9_16), niveau: "dynamique" });
    expect(CATALOGUE_EFFETS_RYTHME.map((d) => `${d.id}:${d.etat}`).join("|")).toBe(avant);
    for (const id of effetsPosablesCasConcret("dynamique")) expect(descripteur(id)!.etat, id).toBe("a-venir");
  });
});

describe("rythme du cas concret — allumé : les poses se posent dans les TROUS (9:16 et 16:9)", () => {
  for (const { ratio, format } of RATIOS) {
    for (const duree of DUREES) {
      for (const niveau of NIVEAUX_RYTHME) {
        it(`${ratio}, ${duree} s, ${niveau} : aucune scène existante ne bouge, tout ce qui se pose est dans un trou`, () => {
          const plan = duree * 1000 > 2000 ? planTroue(format, duree * 1000) : planPlein(format, duree * 1000);
          const avant = plan.scenes.map(identite);
          const apres = poserPosesCasConcret({ actif: true, plan, niveau });
          // 1. Les scènes existantes : mêmes bornes, même contenu, même empreinte, au même rang.
          expect(apres.scenes.filter((s) => !/^r\d+$/.test(s.id)).map(identite)).toEqual(avant);
          // 2. L'en-tête du plan ne bouge pas non plus.
          expect({ version: apres.version, format: apres.format, facecam: apres.facecam, dureeMs: apres.dureeMs, habillage: apres.habillage, mots: apres.mots }).toEqual({
            version: plan.version,
            format: plan.format,
            facecam: plan.facecam,
            dureeMs: plan.dureeMs,
            habillage: plan.habillage,
            mots: plan.mots,
          });
          // 3. Les scènes neuves sont dans un TROU : elles ne touchent aucune scène existante, ni entre elles.
          const posees = scenesPosees(apres);
          for (const s of posees) {
            expect(s.finMs).toBeGreaterThan(s.debutMs);
            expect(s.finMs).toBeLessThanOrEqual(plan.dureeMs);
            expect(s.finMs - s.debutMs).toBeGreaterThanOrEqual(SCENE_MIN_MS);
            for (const e of plan.scenes) expect(s.debutMs < e.finMs && e.debutMs < s.finMs, `${s.id} sur ${e.id}`).toBe(false);
          }
          for (let k = 1; k < posees.length; k++) expect(posees[k]!.debutMs).toBeGreaterThanOrEqual(posees[k - 1]!.finMs);
          // 4. Tri par instant, identifiants uniques, aucune scène inventée.
          expect(apres.scenes.map((s) => s.debutMs)).toEqual([...apres.scenes.map((s) => s.debutMs)].sort((a, b) => a - b));
          expect(new Set(apres.scenes.map((s) => s.id)).size).toBe(apres.scenes.length);
          for (const s of posees) expect(estPiece(s.piece), s.piece).toBe(true);
          // 5. Tout ce qui se pose vient d'une pose POSABLE de ce niveau : aucune autre famille, aucun effet sans pièce,
          //    et (porte des objets fermée ici) aucune pièce `objet-…`.
          const piecesAttendues = new Set(effetsPosablesCasConcret(niveau).map((id) => PIECES_POSES_CAS_CONCRET[id]!.piece as string));
          for (const s of posees) expect(piecesAttendues, `${s.id} ${s.piece}`).toContain(s.piece);
          // 6. Les paramètres de chaque scène neuve passent le schéma de sa pièce (aucun paramètre inventé).
          for (const s of posees) expect(CATALOGUE_BRIQUES[s.piece as keyof typeof CATALOGUE_BRIQUES].schema.safeParse(s.parametres).success, `${s.id} ${s.piece}`).toBe(true);
          // 7. La transition reste dans les bornes du validateur (jamais plus du tiers de la scène).
          for (const s of posees) {
            expect(s.transition.dureeMs).toBeGreaterThanOrEqual(TRANSITION_MIN_MS);
            expect(s.transition.dureeMs).toBeLessThanOrEqual(TRANSITION_MAX_MS);
            expect(s.transition.dureeMs).toBeLessThanOrEqual(Math.floor((s.finMs - s.debutMs) / 3));
          }
          // 8. Sans trou, rien ne se pose : c'est le cas de la vidéo de 2 s, collée d'un seul écran.
          if (duree * 1000 <= 2000) expect(posees).toEqual([]);
        });
      }
    }
  }

  it("24 s : les DEUX formats posent vraiment, dans le trou", () => {
    for (const { ratio, format } of RATIOS) {
      const plan = planTroue(format, 24000);
      const apres = poserPosesCasConcret({ actif: true, plan, niveau: "dynamique" });
      const posees = scenesPosees(apres);
      expect(posees.length, ratio).toBeGreaterThan(0);
      for (const s of posees) {
        expect(s.debutMs).toBeGreaterThanOrEqual(1000);
        expect(s.finMs).toBeLessThanOrEqual(23000);
      }
      // Les poses viennent bien du distributeur : les pièces sont celles des poses posables du niveau.
      const piecesAttendues = new Set(["legende", "etapes", "liste-au-mot"]);
      expect(effetsPosablesCasConcret("dynamique").map((id) => PIECES_POSES_CAS_CONCRET[id]!.piece)).toEqual(["legende", "etapes", "legende", "liste-au-mot", "liste-au-mot"]);
      for (const s of posees) expect(piecesAttendues, s.piece).toContain(s.piece);
    }
  });

  it("la pièce posée est celle de la table, et la position suit la portée de l'effet", () => {
    for (const { format } of RATIOS) {
      const apres = poserPosesCasConcret({ actif: true, plan: planTroue(format, 24000), niveau: "dynamique" });
      for (const s of scenesPosees(apres)) {
        const pieces = Object.values(PIECES_POSES_CAS_CONCRET).map((p) => p.piece as string);
        const objets = Object.values(PIECES_POSES_CAS_CONCRET).map((p) => p.objet as string | undefined);
        expect([...pieces, ...objets.filter((o): o is string => !!o)]).toContain(s.piece);
        // Aucune pièce posée n'est un plein-cadre ici (les pièces de la table sont des calques) : la position est le centre.
        expect(s.position).toBe("centre");
        expect(s.niveau).toBe(1);
        expect(s.transition).toMatchObject({ entree: "fondu", sortie: "fondu" });
      }
    }
  });

  it("le texte des poses est RECOPIÉ des mots dits, jamais inventé", () => {
    const plan = planTroue(FORMAT_9_16, 24000);
    const dits = new Set(plan.mots.map((m) => m.texte));
    const apres = poserPosesCasConcret({ actif: true, plan, niveau: "dynamique" });
    for (const s of scenesPosees(apres)) {
      const p = s.parametres as { texte?: string; elements?: { texte: string }[]; lignes?: string[] };
      for (const bout of [p.texte, ...(p.elements ?? []).map((e) => e.texte), ...(p.lignes ?? [])]) {
        if (!bout) continue;
        for (const mot of bout.split(/\s+/)) expect(dits, mot).toContain(mot);
      }
    }
  });

  it("deux appels identiques rendent le même plan (graine fixe, aucune horloge)", () => {
    for (const { format } of RATIOS) {
      const plan = planTroue(format, 24000);
      const a = poserPosesCasConcret({ actif: true, plan, niveau: "dynamique" });
      const b = poserPosesCasConcret({ actif: true, plan, niveau: "dynamique" });
      expect(b).toEqual(a);
      expect(scenesPosees(a).length).toBeGreaterThan(0);
      // La même graine explicite rend le même plan ; le plan d'entrée n'est jamais modifié.
      expect(poserPosesCasConcret({ actif: true, plan, niveau: "dynamique", graine: 2027 })).toEqual(a);
      expect(plan.scenes.map(identite)).toEqual(planTroue(format, 24000).scenes.map(identite));
    }
  });
});

describe("rythme du cas concret — les petits objets passent par les objets INSCRITS seulement", () => {
  it("la table ne cite que des pièces connues, et son petit objet est INSCRIT au registre", () => {
    for (const spec of Object.values(PIECES_POSES_CAS_CONCRET)) {
      expect(estPiece(spec.piece), spec.piece).toBe(true);
      if (spec.objet) {
        expect(Object.hasOwn(PIECES_OBJETS, spec.objet), spec.objet).toBe(true);
        expect(spec.mode, spec.objet).toBeDefined();
      }
    }
    expect(PIECES_POSES_CAS_CONCRET["liste-cascade"]).toMatchObject({ objet: "objet-liste-cascade", mode: "cascade" });
    expect(PIECES_POSES_CAS_CONCRET["liste-construite"]).toMatchObject({ objet: "objet-liste-cascade", mode: "construite" });
  });

  it("porte des objets FERMÉE (le défaut) : aucune pièce `objet-…` n'est jamais posée", () => {
    for (const { format } of RATIOS) {
      const plan = planTroue(format, 24000);
      const apres = poserPosesCasConcret({ actif: true, plan, niveau: "dynamique" });
      expect(scenesPosees(apres).length).toBeGreaterThan(0);
      for (const s of scenesPosees(apres)) expect(s.piece.startsWith("objet-"), s.piece).toBe(false);
      // Une liste non permise se pose quand même : la pièce de repli, qui n'est pas gardée par la porte.
      for (const s of scenesPosees(apres)) expect(Object.hasOwn(PIECES_OBJETS, s.piece)).toBe(false);
    }
  });

  it("porte ouverte : la pièce `objet-…` posée est toujours INSCRITE et permise", () => {
    for (const { ratio, format } of RATIOS) {
      const plan = planTroue(format, 24000);
      const permis = Object.keys(PIECES_OBJETS);
      const apres = poserPosesCasConcret({ actif: true, plan, niveau: "dynamique", objetsPermis: permis });
      // La porte ouverte CHANGE la pose : la liste devient le petit objet INSCRIT, dans le mode de son effet.
      const objets = scenesPosees(apres).filter((s) => s.piece.startsWith("objet-"));
      expect(objets.length, ratio).toBeGreaterThan(0);
      expect(objets.map((s) => s.piece)).toContain("objet-liste-cascade");
      for (const s of objets) {
        const p = s.parametres as { lignes: string[]; mode: string; instantsMs: number[] };
        expect(["construite", "cascade"]).toContain(p.mode);
        expect(p.lignes.length).toBeGreaterThanOrEqual(2);
        expect(p.instantsMs).toHaveLength(p.lignes.length);
      }
      for (const s of scenesPosees(apres)) {
        if (!s.piece.startsWith("objet-")) continue;
        expect(Object.hasOwn(PIECES_OBJETS, s.piece), s.piece).toBe(true);
        expect(permis).toContain(s.piece);
      }
      // Une pièce inconnue à la porte n'ouvre rien : la pose reste sur la pièce de repli.
      const inconnu = poserPosesCasConcret({ actif: true, plan, niveau: "dynamique", objetsPermis: ["objet-qui-nexiste-pas"] });
      for (const s of scenesPosees(inconnu)) expect(s.piece.startsWith("objet-"), s.piece).toBe(false);
    }
  });
});

describe("rythme du cas concret — pureté et totalité", () => {
  it("ne lève JAMAIS : une entrée absurde rend le plan reçu, tel quel", () => {
    const plan = planTroue(FORMAT_9_16);
    const absurdes: unknown[] = [
      undefined,
      null,
      {},
      { actif: true },
      { actif: true, plan: null },
      { actif: true, plan: {} },
      { actif: true, plan: { ...plan, scenes: undefined } },
      { actif: true, plan: { ...plan, dureeMs: 0 } },
      { actif: true, plan: { ...plan, dureeMs: Number.NaN } },
      { actif: true, plan: { ...plan, mots: [] } },
      { actif: true, plan: { ...plan, mots: [null, { texte: 42, debutMs: "x", finMs: null }] } },
      { actif: true, plan: { ...plan, format: undefined } },
      { actif: true, plan, niveau: 42 },
      { actif: true, plan, graine: Number.NaN },
      { actif: true, plan: { ...plan, scenes: [] } },
    ];
    for (const d of absurdes) expect(() => poserPosesCasConcret(d as DemandePosesCasConcret), JSON.stringify(d) ?? "undefined").not.toThrow();
    expect(poserPosesCasConcret({ actif: true, plan: null as unknown as PlanValide })).toBeNull();
    // Sans mot, sans durée ou sans scène : LE MÊME plan que celui reçu (jamais une copie, jamais une scène neuve).
    const sansMots = { ...plan, mots: [] };
    const sansDuree = { ...plan, dureeMs: 0 };
    const sansScenes = { ...plan, scenes: [] };
    expect(poserPosesCasConcret({ actif: true, plan: sansMots })).toBe(sansMots);
    expect(poserPosesCasConcret({ actif: true, plan: sansDuree })).toBe(sansDuree);
    expect(poserPosesCasConcret({ actif: true, plan: sansScenes })).toBe(sansScenes);
  });

  it("ratio du plan : 16:9 quand la toile est plus large que haute, 9:16 sinon", () => {
    expect(ratioDuPlan(FORMAT_9_16)).toBe("9:16");
    expect(ratioDuPlan(FORMAT_16_9)).toBe("16:9");
    expect(ratioDuPlan(undefined)).toBe("9:16");
    expect(ratioDuPlan({ largeur: "1080", hauteur: 1920 })).toBe("9:16");
  });

  it("le module est PUR : aucun réseau, aucune horloge, aucun hasard, aucun import de service", () => {
    const source = readFileSync(new URL("../../src/moteurs/montage-cas-concret/rythme.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:|["']@\/services\//);
    expect(source).not.toMatch(/\bthrow\b/);
    expect(source).not.toMatch(/\bVideoAnimeeV4\b|briques-v4|reglages\.ts|travaux\.ts|contrat\.ts|monteur-facecam\.ts|fabrication\.ts/);
    expect(source).not.toMatch(/from "\.\.\//); // le module n'importe que par l'alias `@/` : rien du dossier moteur
  });

  it("les mots du plan ne sont jamais modifiés, ni les scènes existantes réécrites", () => {
    const plan = planTroue(FORMAT_16_9, 24000);
    const copie = JSON.parse(JSON.stringify(plan)) as PlanValide;
    poserPosesCasConcret({ actif: true, plan, niveau: "dynamique" });
    expect(JSON.parse(JSON.stringify(plan))).toEqual(copie);
  });
});

/* ------------------------------------------------------------------------------------------------------------ */
/* Le branchement dans `planScenesCasConcret` (plan de scènes du cas concret)                                     */
/* ------------------------------------------------------------------------------------------------------------ */

/** Deux groupes d'écrans, courts : le plan du stock couvre la durée, les tranches sont celles de la fiche. */
const GROUPES: GroupePourPlan[] = [
  { id: "corps", ecrans: [{ id: "e1", texteDit: "La facture part toute seule.", debutMs: 0, finMs: 2000 }, { id: "e2", texteDit: "Le devis arrive par SMS.", debutMs: 2000, finMs: 4000 }] },
];

describe("rythme du cas concret — le branchement dans le plan de scènes", () => {
  it("plan-scenes.ts : le repère EFFETS-V4 reste une retouche courte", () => {
    const source = readFileSync(new URL("../../src/moteurs/montage-cas-concret/plan-scenes.ts", import.meta.url), "utf8");
    expect(source).toContain('import { poserPosesCasConcret, type NiveauPosesCasConcret } from "./rythme";');
    expect(source).toContain("poserPosesCasConcret({ actif: o.posesRythme?.actif === true, plan,");
    expect((source.match(/^.*EFFETS-V4.*$/gm) ?? []).length).toBeLessThanOrEqual(10);
  });

  it("éteint (le défaut) : la sortie est celle d'avant la fiche, à l'identique", async () => {
    const sans = await planScenesCasConcret({ groupes: GROUPES });
    for (const posesRythme of [undefined, { actif: false }, { actif: false, niveau: "dynamique" as const }]) {
      const avec = await planScenesCasConcret({ groupes: GROUPES, ...(posesRythme ? { posesRythme } : {}) });
      expect(avec.tranches).toEqual(sans.tranches);
      expect(avec.memo).toEqual(sans.memo);
      expect(avec.remarques).toEqual(sans.remarques);
    }
  });

  it("allumé : aucune scène existante n'est déplacée, les tranches gardent leurs écrans", async () => {
    const sans = await planScenesCasConcret({ groupes: GROUPES });
    const avec = await planScenesCasConcret({ groupes: GROUPES, posesRythme: { actif: true, niveau: "dynamique" } });
    expect(Object.keys(avec.tranches).sort()).toEqual(Object.keys(sans.tranches).sort());
    for (const cle of Object.keys(sans.tranches)) {
      const avant = sans.tranches[cle]!.scenes.map((s) => ({ debutMs: s.debutMs, finMs: s.finMs, piece: s.piece, parametres: s.parametres, position: s.position, niveau: s.niveau, transition: s.transition }));
      const apres = avec.tranches[cle]!.scenes.map((s) => ({ debutMs: s.debutMs, finMs: s.finMs, piece: s.piece, parametres: s.parametres, position: s.position, niveau: s.niveau, transition: s.transition }));
      for (const scene of avant) expect(apres, cle).toContainEqual(scene);
      expect(apres.length, cle).toBeGreaterThanOrEqual(avant.length);
      expect(avec.tranches[cle]!.dureeMs).toBe(sans.tranches[cle]!.dureeMs);
    }
  });
});
