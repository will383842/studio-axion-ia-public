/**
 * FICHE 34 du plan des effets V4 (« brancher-cas-concret-v1 ») — le rythme du cas concret.
 *
 * Ce que la fiche exige, et que ces tests vérifient :
 *  - ÉTEINT (le défaut : `rythmeVideo.cas-concret` absent, ou lecture en échec) → `niveau: null` et aucune pose : le
 *    plan de scènes du cas concret est rendu TEL QUEL, avec les mêmes empreintes de scènes qu'avant la fiche ;
 *  - ALLUMÉ : le niveau vient de `niveauDepuisDosage(cran, "cas-concret")` et les poses du distributeur sont limitées
 *    aux familles T, P et L ∩ `effetsPermis("cas-concret", niveau)` — jamais un effet qui exige un visage (le cas
 *    concret n'a aucune image de visage) ;
 *  - les poses sont posées dans les TROUS du plan de scènes, JAMAIS sur une scène existante ni sur une autre pose :
 *    les scènes existantes gardent leurs bornes et leur durée, au caractère près ;
 *  - les petits objets passent par les objets INSCRITS au catalogue ET permis par le profil (`objetsPermis`) : aucun
 *    objet inventé, aucun paramètre fabriqué — une pose que la pièce refuse est abandonnée ;
 *  - les deux sorties de la fiche : 1080 × 1920 (9:16) et 1920 × 1080 (16:9), durée courte (≤ 2 s) et longue ;
 *  - le câblage : `planScenesCasConcret` lit le rythme sur le générateur « cas-concret » et pose les poses dans les
 *    trous, derrière `rythme.actif` (absent = éteint).
 *
 * Les tests injectent la lecture : aucun dépôt, aucun service, aucun réseau. Deux appels identiques rendent le même
 * résultat (graine fixe). La règle des poses est éprouvée sur TOUT le catalogue de la liste, pas seulement sur les
 * effets `pret` du jour : elle tiendra quand les effets de famille T sortiront.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGUE_BRIQUES } from "@/briques/plan-scenes/catalogue";
import { avecEmpreintes } from "@/briques/plan-scenes/empreinte";
import { VERSION_PLAN_SCENES, schemaPlanStrict, type MotMinute, type PlanValide, type ScenePlan } from "@/briques/plan-scenes/schema";
import { SCENE_MIN_MS } from "@/briques/plan-scenes/zones";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { cleTranche, planScenesCasConcret, type GroupePourPlan } from "@/moteurs/montage-cas-concret/plan-scenes";
import {
  EFFETS_POSABLES_CAS_CONCRET,
  FAMILLES_POSABLES_CAS_CONCRET,
  GENERATEUR_RYTHME_CAS_CONCRET,
  GRAINE_RYTHME_CAS_CONCRET,
  PIECE_PAR_EFFET,
  effetsDuRythmeCasConcret,
  niveauRythmeCasConcret,
  poserRythmeAuPlan,
  ratioDuPlan,
  rythmeCasConcret,
  type DepsRythmeCasConcret,
} from "@/moteurs/montage-cas-concret/rythme";

/** Les deux sorties de la fiche : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const RATIOS: { ratio: RatioEffet; largeur: number; hauteur: number }[] = [
  { ratio: "9:16", largeur: 1080, hauteur: 1920 },
  { ratio: "16:9", largeur: 1920, hauteur: 1080 },
];

/** Durées du montage : courte (≤ 2 s) et longues. */
const DUREES = [1.8, 30, 180] as const;

/** Interrupteur allumé (le réglage lu est `{}` : allumé sans niveau — c'est le DOSAGE qui décide). */
const ALLUME: DepsRythmeCasConcret = { lire: async () => ({}) };
/** Interrupteur éteint : c'est le défaut (`lireReglageRythme` rend `null` tant que rien n'est écrit en base). */
const ETEINT: DepsRythmeCasConcret = { lire: async () => null };

/** Mots forts du lexique de `estMotFort` (le distributeur les exige pour les poses des familles T et P). */
const FORTS = ["facture", "devis", "client", "gratuit", "diagnostic", "argent", "temps"] as const;

/** Parole régulière (un mot toutes les 0,5 s), un mot sur trois fort : les appuis tombent sur des mots lisibles. */
function parole(dureeSec: number, pas = 0.5): MotMinute[] {
  const mots: MotMinute[] = [];
  let i = 0;
  for (let t = 0; t + pas <= dureeSec + 1e-9; t += pas, i++) {
    mots.push({
      texte: i % 3 === 0 ? FORTS[Math.floor(i / 3) % FORTS.length]! : "et",
      debutMs: Math.round(t * 1000),
      finMs: Math.round((t + pas * 0.8) * 1000),
    });
  }
  return mots;
}

/** Une pose fabriquée (le catalogue ne pose rien aujourd'hui : la règle se prouve sur des poses fabriquées). */
const pose = (effetId: string, debutMs: number, finMs: number): PoseEffet => ({ effetId, debutMs, finMs, motIndex: 0, zone: "haut" });

/** Plan de scènes minimal mais VALIDE (`schemaPlanStrict`) : le socle des tests de pose. */
function planDeScenes(scenes: ScenePlan[], o: { dureeMs?: number; largeur?: number; hauteur?: number; mots?: MotMinute[] } = {}): PlanValide {
  return avecEmpreintes({
    version: VERSION_PLAN_SCENES,
    format: { largeur: o.largeur ?? 1080, hauteur: o.hauteur ?? 1920, fps: 25 },
    facecam: false,
    dureeMs: o.dureeMs ?? 30_000,
    habillage: { fond: "ivoire", accent: "terracotta" },
    mots: o.mots ?? [],
    scenes,
  });
}

/** Une scène du stock, à sa place. */
function scene(id: string, debutMs: number, finMs: number): ScenePlan {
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
    parametres: { texte: "Une scène du stock", sousTexte: "", style: "bandeau" },
  } as ScenePlan;
}

/** Un plan du socle avec un trou : la scène du stock tient 0 → 10 s, la vidéo dure 30 s. */
const socle = (mots: MotMinute[] = parole(20), largeur = 1080, hauteur = 1920) =>
  planDeScenes([scene("stock", 0, 10_000)], { dureeMs: 30_000, largeur, hauteur, mots });

/** Les scènes d'un plan, réduites à ce qui doit rester INCHANGÉ (bornes, durée, pièce, empreinte). */
const empreintes = (plan: PlanValide) => plan.scenes.map((s) => `${s.id}:${s.debutMs}-${s.finMs}:${s.empreinte}`);

/* ------------------------------------------------------------------ */
/* 1. Éteint : la sortie d'avant la fiche                               */
/* ------------------------------------------------------------------ */

describe("rythmeCasConcret — réglage éteint : la sortie d'avant la fiche", () => {
  for (const { ratio, largeur, hauteur } of RATIOS) {
    for (const duree of DUREES) {
      it(`${ratio}, ${duree} s : aucune pose, aucun niveau imposé`, async () => {
        const plan = planDeScenes([scene("stock", 0, 10_000)], { dureeMs: Math.round(duree * 1000), largeur, hauteur, mots: parole(duree) });
        const r = await rythmeCasConcret({ plan, cran: "dynamique" }, ETEINT);
        expect(r).toEqual({ niveau: null, poses: [] });
      });
    }
  }

  it("une lecture en échec éteint (jamais allumé sur une panne)", async () => {
    const enPanne: DepsRythmeCasConcret = {
      lire: async () => {
        throw new Error("panne");
      },
    };
    await expect(rythmeCasConcret({ plan: socle(), cran: "dynamique" }, enPanne)).resolves.toEqual({ niveau: null, poses: [] });
    const quiLeveToutCourt: DepsRythmeCasConcret = {
      lire: () => {
        throw new Error("panne synchrone");
      },
    };
    await expect(rythmeCasConcret({ plan: socle(), cran: "dynamique" }, quiLeveToutCourt)).resolves.toEqual({ niveau: null, poses: [] });
  });

  it("le réglage est lu sur le générateur « cas-concret », jamais sur une autre clé", async () => {
    const lus: string[] = [];
    const deps: DepsRythmeCasConcret = {
      lire: async (generateur) => {
        lus.push(generateur);
        return null;
      },
    };
    await rythmeCasConcret({ plan: socle(), cran: "equilibre" }, deps);
    expect(lus).toEqual(["cas-concret"]);
    expect(GENERATEUR_RYTHME_CAS_CONCRET).toBe("cas-concret");
  });

  it("une entrée absurde ne pose rien et ne lève jamais", async () => {
    await expect(rythmeCasConcret(undefined as never, ALLUME)).resolves.toEqual({ niveau: "standard", poses: [] });
    await expect(rythmeCasConcret({ plan: undefined as never }, ALLUME)).resolves.toEqual({ niveau: "standard", poses: [] });
  });
});

/* ------------------------------------------------------------------ */
/* 2. Le niveau, et la liste des effets de la fiche                     */
/* ------------------------------------------------------------------ */

describe("niveauRythmeCasConcret — le cran du dosage, traduit", () => {
  it("chaque cran : sobre → sobre, equilibre → standard, dynamique → dynamique", () => {
    for (const cran of ["sobre", "equilibre", "dynamique"] as const) {
      expect(niveauRythmeCasConcret(cran), cran).toBe(niveauDepuisDosage(cran, GENERATEUR_RYTHME_CAS_CONCRET));
    }
    expect(niveauRythmeCasConcret("sobre")).toBe("sobre");
    expect(niveauRythmeCasConcret("equilibre")).toBe("standard");
    expect(niveauRythmeCasConcret("dynamique")).toBe("dynamique");
  });

  it("un cran absent ou inconnu retombe sur « standard », sans jamais lever", () => {
    for (const cran of [undefined, null, "", "inconnu", 42, [], {}, "toString", "__proto__"]) {
      expect(["aucun", ...NIVEAUX_RYTHME], String(cran)).toContain(niveauRythmeCasConcret(cran));
      expect(niveauRythmeCasConcret(cran), String(cran)).toBe("standard");
    }
  });
});

describe("effetsDuRythmeCasConcret — les familles T, P et L, bornées par la matrice", () => {
  it("la liste est celle des familles T, P et L du catalogue, dans l'ordre du catalogue", () => {
    expect(FAMILLES_POSABLES_CAS_CONCRET).toEqual(["T", "P", "L"]);
    expect(EFFETS_POSABLES_CAS_CONCRET).toEqual(
      CATALOGUE_EFFETS_RYTHME.filter((d) => ["T", "P", "L"].includes(d.famille)).map((d) => d.id),
    );
    expect(EFFETS_POSABLES_CAS_CONCRET.length).toBeGreaterThan(0);
  });

  it("tout id rendu est dans la liste ET permis au générateur, à chaque niveau", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      const permis = new Set(effetsPermis(GENERATEUR_RYTHME_CAS_CONCRET, niveau));
      for (const id of effetsDuRythmeCasConcret(niveau)) {
        expect(EFFETS_POSABLES_CAS_CONCRET, `${niveau} / ${id}`).toContain(id);
        expect(permis.has(id), `${niveau} / ${id}`).toBe(true);
      }
    }
  });

  it("jamais les familles C, V ni F (les zooms et les formes ne sont pas de cette fiche)", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      for (const id of effetsDuRythmeCasConcret(niveau)) {
        const d = CATALOGUE_EFFETS_RYTHME.find((x) => x.id === id)!;
        expect(FAMILLES_POSABLES_CAS_CONCRET, `${niveau} / ${id}`).toContain(d.famille);
        expect(d.portee, id).not.toBe("camera");
      }
    }
  });

  it("jamais un effet qui exige un visage : le cas concret n'a aucune image de visage", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      for (const id of effetsDuRythmeCasConcret(niveau)) {
        const d = CATALOGUE_EFFETS_RYTHME.find((x) => x.id === id)!;
        expect(d.exigeVisage, id).toBe(false);
        expect(d.exigeVideoFacecam, id).toBe(false);
      }
    }
    expect(effetsDuRythmeCasConcret("dynamique")).not.toContain("etape-fond-flou");
    expect(effetsDuRythmeCasConcret("dynamique")).not.toContain("zoom-impact");
  });

  it("« aucun » et un niveau inconnu n'ouvrent rien", () => {
    expect(effetsDuRythmeCasConcret("aucun")).toEqual([]);
    expect(effetsDuRythmeCasConcret("inconnu")).toEqual([]);
    expect(effetsDuRythmeCasConcret(undefined)).toEqual([]);
  });

  it("l'escalier ne redescend jamais : sobre ⊆ standard ⊆ dynamique", () => {
    const sobre = effetsDuRythmeCasConcret("sobre");
    const standard = effetsDuRythmeCasConcret("standard");
    const dynamique = effetsDuRythmeCasConcret("dynamique");
    for (const id of sobre) expect(standard, id).toContain(id);
    for (const id of standard) expect(dynamique, id).toContain(id);
  });

  it("la table des pièces couvre EXACTEMENT les effets posables qui ont une pièce au plan de scènes", () => {
    for (const id of Object.keys(PIECE_PAR_EFFET)) {
      expect(EFFETS_POSABLES_CAS_CONCRET, id).toContain(id);
      // La pièce est INSCRITE au catalogue du plan de scènes : aucune pièce inventée.
      expect(Object.hasOwn(CATALOGUE_BRIQUES, PIECE_PAR_EFFET[id]!), PIECE_PAR_EFFET[id]).toBe(true);
    }
    // La famille L n'a aucune pièce (une enveloppe vidéo n'est pas une scène) : c'est documenté, et testé plus bas.
    for (const d of CATALOGUE_EFFETS_RYTHME.filter((x) => x.famille === "L")) {
      expect(Object.hasOwn(PIECE_PAR_EFFET, d.id), d.id).toBe(false);
    }
  });
});

/* ------------------------------------------------------------------ */
/* 3. Allumé : les poses du distributeur                                */
/* ------------------------------------------------------------------ */

describe("rythmeCasConcret — réglage allumé", () => {
  for (const { ratio, largeur, hauteur } of RATIOS) {
    for (const duree of DUREES) {
      it(`${ratio}, ${duree} s : les poses restent dans la liste et dans la vidéo`, async () => {
        const plan = planDeScenes([scene("stock", 0, 10_000)], { dureeMs: Math.round(duree * 1000), largeur, hauteur, mots: parole(duree) });
        const r = await rythmeCasConcret({ plan, cran: "equilibre" }, ALLUME);
        expect(r.niveau).toBe("standard");
        for (const p of r.poses) {
          expect(EFFETS_POSABLES_CAS_CONCRET, p.effetId).toContain(p.effetId);
          expect(p.debutMs).toBeGreaterThanOrEqual(0);
          expect(p.finMs).toBeGreaterThan(p.debutMs);
          expect(p.finMs).toBeLessThanOrEqual(Math.round(duree * 1000));
        }
      });
    }
  }

  it("les poses sont les mêmes à chaque appel (graine fixe, aucune horloge)", async () => {
    const plan = socle();
    const premier = await rythmeCasConcret({ plan, cran: "dynamique" }, ALLUME);
    const second = await rythmeCasConcret({ plan, cran: "dynamique" }, ALLUME);
    expect(second).toEqual(premier);
    expect(GRAINE_RYTHME_CAS_CONCRET).toBe(2034);
  });

  it("le réglage lu ne change pas le niveau : c'est le DOSAGE qui décide", async () => {
    const avecNiveau: DepsRythmeCasConcret = { lire: async () => ({ niveau: "dynamique" }) };
    for (const cran of ["sobre", "equilibre", "dynamique"]) {
      const a = await rythmeCasConcret({ plan: socle(), cran }, avecNiveau);
      const b = await rythmeCasConcret({ plan: socle(), cran }, ALLUME);
      expect(a).toEqual(b);
    }
  });

  it("une durée illisible, nulle ou sans mot ne pose rien (jamais d'exception)", async () => {
    for (const dureeMs of [0, Number.NaN, Number.POSITIVE_INFINITY, -3]) {
      const r = await rythmeCasConcret({ plan: planDeScenes([scene("stock", 0, 1000)], { dureeMs, mots: parole(2) }), cran: "equilibre" }, ALLUME);
      expect(r, String(dureeMs)).toEqual({ niveau: "standard", poses: [] });
    }
    const sansMot = await rythmeCasConcret({ plan: planDeScenes([scene("stock", 0, 10_000)], { dureeMs: 30_000 }), cran: "equilibre" }, ALLUME);
    expect(sansMot.poses).toEqual([]);
  });

  it("aujourd'hui, aucune pose ne sort — et c'est la conséquence de la règle, pas un oubli", async () => {
    // ÉTAT DOCUMENTÉ (même esprit que les fiches 31 et 32) : les six effets de famille T, les deux de famille P et
    // l'effet de famille L du catalogue sont `a-venir`, et le distributeur n'accepte que `pret`. La règle, elle, est
    // tenue pour TOUT le catalogue (tests ci-dessus) et le restera quand ces effets deviendront `pret` : la preuve, la
    // MÊME distribution avec les descripteurs passés à `pret` pose bel et bien, et ces poses se posent dans les trous.
    const r = await rythmeCasConcret({ plan: socle(), cran: "dynamique" }, ALLUME);
    expect(r.poses).toEqual([]);
    const permis = effetsDuRythmeCasConcret("dynamique");
    expect(permis.length).toBeGreaterThan(0);
    const tous = CATALOGUE_EFFETS_RYTHME.filter((d) => permis.includes(d.id));
    expect(tous.map((d) => d.id)).toEqual(permis);
    // Aucun effet de la liste n'est `pret` aujourd'hui : le distributeur n'en pose donc aucun.
    expect(tous.every((d) => d.etat === "a-venir")).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* 4. La pose dans le plan de scènes : les TROUS                        */
/* ------------------------------------------------------------------ */

describe("poserRythmeAuPlan — une scène par pose, dans les trous", () => {
  it("aucune pose : le MÊME plan est rendu (éteint = identique)", () => {
    const plan = socle();
    expect(poserRythmeAuPlan(plan, [])).toBe(plan);
  });

  it("une pose qui tombe dans un trou pose une scène valide, sur les mots DITS", () => {
    const plan = socle();
    const apres = poserRythmeAuPlan(plan, [pose("mot-emphase", 10_200, 11_400)]);
    expect(apres).not.toBe(plan);
    expect(apres.scenes.map((s) => s.id)).toEqual(["stock", "ry-mot-emphase-1"]);
    const neuve = apres.scenes[1]!;
    expect(neuve.piece).toBe("legende");
    expect(neuve.niveau).toBe(1);
    expect(neuve.position).toBe("haut");
    expect(neuve.debutMs).toBe(10_200);
    expect(neuve.finMs).toBe(11_400);
    expect(neuve.parametres).toEqual({ texte: neuve.texte, sousTexte: "", style: "bandeau" });
    // Les mots DITS sous la pose (10,5 s et 11,0 s), recopiés du plan : rien d'inventé.
    expect(neuve.texte).toBe("facture et");
    expect(neuve.mots).toEqual({ premier: 21, dernier: 22 });
    expect(schemaPlanStrict.safeParse(apres).success).toBe(true);
    expect(apres.scenes.every((s) => /^[0-9a-f]{16}$/.test(s.empreinte))).toBe(true);
  });

  it("une pose plein-cadre (famille P) prend la légende de style « titre », position « plein »", () => {
    const apres = poserRythmeAuPlan(socle(), [pose("fin-logo-noir", 10_200, 12_000)]);
    const neuve = apres.scenes.find((s) => s.id.startsWith("ry-"))!;
    expect(neuve.piece).toBe("legende");
    expect(neuve.position).toBe("plein");
    expect(neuve.parametres).toEqual({ texte: neuve.texte, sousTexte: "", style: "titre" });
  });

  it("les scènes existantes ne sont NI déplacées NI redimensionnées (bornes et empreintes identiques)", () => {
    const plan = socle();
    const avant = empreintes(plan);
    const avantJson = JSON.stringify(plan.scenes);
    const apres = poserRythmeAuPlan(plan, [pose("mot-emphase", 10_200, 11_400), pose("liste-cascade", 12_000, 13_000)]);
    // Les scènes du stock sont recopiées TELLES QUELLES : mêmes objets, mêmes bornes, mêmes empreintes.
    const existantes = apres.scenes.filter((s) => !s.id.startsWith("ry-"));
    expect(existantes).toEqual(plan.scenes);
    expect(JSON.stringify(plan.scenes)).toBe(avantJson);
    expect(empreintes(apres).filter((_e, i) => i < existantes.length)).toEqual(avant);
    for (const s of apres.scenes.filter((x) => x.id === "stock")) {
      expect(s.debutMs).toBe(0);
      expect(s.finMs).toBe(10_000);
    }
  });

  it("une pose qui chevauche une scène existante est abandonnée (jamais deux choses à l'écran)", () => {
    const plan = socle();
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", 9_500, 10_500)])).toBe(plan);
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", 0, 11_000)])).toBe(plan);
  });

  it("deux poses qui se chevauchent : la première gardée, la seconde abandonnée", () => {
    const apres = poserRythmeAuPlan(socle(), [pose("mot-emphase", 10_200, 11_400), pose("liste-cascade", 11_000, 12_000)]);
    expect(apres.scenes.map((s) => s.id)).toEqual(["stock", "ry-mot-emphase-1"]);
  });

  it("une pose trop courte (< 600 ms), sans mot dit, ou hors de la vidéo est abandonnée", () => {
    const plan = socle();
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", 10_200, 10_200 + SCENE_MIN_MS - 1)])).toBe(plan);
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", Number.NaN, 12_000)])).toBe(plan);
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", 10_200, Number.POSITIVE_INFINITY)])).toBe(plan);
    // Après le dernier mot (19,5 s) : la pose ne montre rien de dit, elle est abandonnée.
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", 25_000, 26_500)])).toBe(plan);
    // Entièrement après la fin de la vidéo : aucune scène ne tient.
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", 40_000, 41_500)])).toBe(plan);
  });

  it("les deux ratios : même règle, la pose ne change pas de place", () => {
    for (const { ratio, largeur, hauteur } of RATIOS) {
      const plan = socle(parole(20), largeur, hauteur);
      expect(ratioDuPlan(plan), ratio).toBe(ratio);
      const apres = poserRythmeAuPlan(plan, [pose("mot-emphase", 10_200, 11_400)]);
      expect(apres.scenes.map((s) => s.id), ratio).toEqual(["stock", "ry-mot-emphase-1"]);
      expect(schemaPlanStrict.safeParse(apres).success, ratio).toBe(true);
      expect(apres.scenes[1]!.debutMs, ratio).toBe(10_200);
      expect(apres.scenes[1]!.finMs, ratio).toBe(11_400);
    }
  });

  it("durée courte (≤ 2 s) : une pose qui tient dans la vidéo est posée, une pose plus longue est bornée", () => {
    const court = planDeScenes([scene("stock", 0, 400)], { dureeMs: 1_800, mots: parole(1.8) });
    const apres = poserRythmeAuPlan(court, [pose("mot-emphase", 600, 1_400)]);
    expect(apres.scenes.map((s) => s.id)).toEqual(["stock", "ry-mot-emphase-1"]);
    expect(apres.scenes[1]!.finMs).toBe(1_400);
    // Une pose qui dépasse la fin de la vidéo est bornée par elle, jamais au-delà.
    const bornee = poserRythmeAuPlan(court, [pose("mot-emphase", 1_000, 5_000)]);
    expect(bornee.scenes[1]!.finMs).toBe(1_800);
    expect(schemaPlanStrict.safeParse(bornee).success).toBe(true);
  });

  it("la famille L n'a aucune pièce : une pose de lumière est abandonnée (jamais une pièce inventée)", () => {
    const plan = socle();
    expect(poserRythmeAuPlan(plan, [pose("noir-blanc-tampon", 10_200, 11_400)])).toBe(plan);
  });

  it("un effet inconnu, vide ou hérité d'`Object.prototype` est abandonné", () => {
    const plan = socle();
    for (const id of ["", "effet-inconnu", "toString", "__proto__", "constructor"]) {
      expect(poserRythmeAuPlan(plan, [pose(id, 10_200, 11_400)]), id).toBe(plan);
    }
  });

  it("petit objet : `objet-surligneur` n'est posé QUE si le profil le permet (`objetsPermis`)", () => {
    const plan = socle();
    // Sans permission : la pose du surlignage est abandonnée (la pièce est gardée par la porte C9-33).
    expect(poserRythmeAuPlan(plan, [pose("surlignage-groupe", 10_200, 11_400)])).toBe(plan);
    expect(poserRythmeAuPlan(plan, [pose("surlignage-groupe", 10_200, 11_400)], { objetsPermis: [] })).toBe(plan);
    expect(poserRythmeAuPlan(plan, [pose("surlignage-groupe", 10_200, 11_400)], { objetsPermis: ["objet-etape"] })).toBe(plan);
    // Permis : la pièce INSCRITE est posée, avec les paramètres que sa définition accepte.
    const apres = poserRythmeAuPlan(plan, [pose("surlignage-groupe", 10_200, 11_400)], { objetsPermis: ["objet-surligneur"] });
    expect(apres.scenes.map((s) => s.id)).toEqual(["stock", "ry-surlignage-groupe-1"]);
    const neuve = apres.scenes[1]!;
    expect(neuve.piece).toBe("objet-surligneur");
    expect(CATALOGUE_BRIQUES["objet-surligneur"].schema.safeParse(neuve.parametres).success).toBe(true);
    expect(schemaPlanStrict.safeParse(apres).success).toBe(true);
    // Un petit objet n'entre JAMAIS sans permission : `surlignage-groupe` est le seul de la table dans ce cas.
    const pieces = CATALOGUE_BRIQUES as Record<string, { famille: string }>;
    const gardees = Object.values(PIECE_PAR_EFFET).filter((piece) => pieces[piece]?.famille === "objet");
    expect(gardees).toEqual(["objet-surligneur"]);
  });

  it("ne lève jamais, même sur une entrée absurde", () => {
    const plan = socle();
    expect(poserRythmeAuPlan(plan, undefined as unknown as PoseEffet[])).toBe(plan);
    expect(poserRythmeAuPlan(plan, null as unknown as PoseEffet[])).toBe(plan);
    expect(poserRythmeAuPlan(undefined as unknown as PlanValide, [pose("mot-emphase", 10_200, 11_400)])).toBeUndefined();
    const sansMots = { ...plan, mots: null as never };
    expect(poserRythmeAuPlan(sansMots, [pose("mot-emphase", 10_200, 11_400)])).toBe(sansMots);
    expect(poserRythmeAuPlan(plan, [undefined as unknown as PoseEffet, null as unknown as PoseEffet])).toBe(plan);
  });

  it("quand les effets de la liste deviennent `pret`, leurs poses se posent dans les trous", () => {
    // La règle de la fiche est prouvée de bout en bout : distribution des poses (descripteurs passés à `pret`), puis
    // pose dans le plan. Aujourd'hui, le distributeur n'en pose aucune (tous `a-venir`) : la règle est prête.
    const prets = CATALOGUE_EFFETS_RYTHME.map((d) => (EFFETS_POSABLES_CAS_CONCRET.includes(d.id) ? { ...d, etat: "pret" as const } : d));
    const mots = parole(20).map((m) => ({ mot: m.texte, debutMs: m.debutMs }));
    const dureeMs = 30_000;
    const rythme = planifierRythme({ dureeMs, format: "vertical", generateur: GENERATEUR_RYTHME_CAS_CONCRET, niveau: "dynamique", motsMs: mots.map((m) => m.debutMs) });
    const posees = distribuerEffets({
      instants: depuisPlanificateur(rythme),
      mots,
      dureeMs,
      niveau: "dynamique",
      ratio: "9:16",
      permis: EFFETS_POSABLES_CAS_CONCRET,
      catalogue: prets,
      graine: GRAINE_RYTHME_CAS_CONCRET,
    });
    expect(posees.length).toBeGreaterThan(0);
    // La scène du stock ne tient que 2 s : les poses du distributeur tombent dans le trou qui suit.
    const plan = planDeScenes([scene("stock", 0, 2_000)], { dureeMs, mots: parole(20) });
    const apres = poserRythmeAuPlan(plan, posees, { objetsPermis: ["objet-surligneur"] });
    const stock = apres.scenes.find((s) => s.id === "stock")!;
    expect([stock.debutMs, stock.finMs]).toEqual([0, 2_000]);
    const poseesDansLePlan = apres.scenes.filter((s) => s.id.startsWith("ry-"));
    expect(poseesDansLePlan.length).toBeGreaterThan(0);
    for (const s of poseesDansLePlan) {
      // Aucune pose ne chevauche la scène du stock, aucune ne dure moins de `SCENE_MIN_MS`.
      expect(s.debutMs < stock.finMs && stock.debutMs < s.finMs, s.id).toBe(false);
      expect(s.finMs - s.debutMs, s.id).toBeGreaterThanOrEqual(SCENE_MIN_MS);
      expect(EFFETS_POSABLES_CAS_CONCRET, s.id).toContain(s.id.replace(/^ry-/, "").replace(/-\d+$/, ""));
    }
    // Toute pose NON posée l'est pour une raison de la règle : trop courte, à cheval sur une scène, ou sans mot dit.
    for (const p of posees) {
      const fin = Math.min(p.finMs, dureeMs);
      if (poseesDansLePlan.some((s) => s.debutMs === p.debutMs && s.finMs === fin)) continue;
      const tropCourte = fin - p.debutMs < SCENE_MIN_MS;
      const chevauche = p.debutMs < stock.finMs && stock.debutMs < fin;
      const sansMot = !parole(20).some((m) => m.debutMs >= p.debutMs && m.debutMs < fin);
      expect(tropCourte || chevauche || sansMot, `${p.effetId}@${p.debutMs}`).toBe(true);
    }
    expect(schemaPlanStrict.safeParse(apres).success).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* 5. Le câblage : `planScenesCasConcret`                               */
/* ------------------------------------------------------------------ */

const SEGMENTS = [
  { texte: "Votre devis part en trois minutes sans aucune relance manuelle.", debutMs: 0, finMs: 3000 },
  { texte: "Le client signe sur son telephone en 12 secondes.", debutMs: 3000, finMs: 6000 },
  { texte: "Un tableau de bord montre les 42 devis du mois.", debutMs: 6000, finMs: 9500 },
];
const GROUPES: GroupePourPlan[] = [{ id: "corps", ecrans: SEGMENTS.map((s, i) => ({ id: `e${i + 1}`, texteDit: s.texte, debutMs: s.debutMs, finMs: s.finMs })) }];

describe("câblage du cas concret — le rythme posé derrière `rythme.actif`", () => {
  it("sans option `rythme` : rien n'est lu, rien ne change", async () => {
    const sans = await planScenesCasConcret({ groupes: GROUPES });
    const eteint = await planScenesCasConcret({ groupes: GROUPES, rythme: { actif: false } });
    expect(Object.keys(sans.tranches).sort()).toEqual(["corps/e1", "corps/e2", "corps/e3"]);
    expect(JSON.stringify(eteint.tranches)).toBe(JSON.stringify(sans.tranches));
  });

  it("allumé mais réglage éteint (`lire` → null) : les tranches sont IDENTIQUES, empreintes comprises", async () => {
    const sans = await planScenesCasConcret({ groupes: GROUPES });
    const lu: string[] = [];
    const avec = await planScenesCasConcret({
      groupes: GROUPES,
      rythme: {
        actif: true,
        cran: "equilibre",
        lire: async (generateur) => {
          lu.push(generateur);
          return null;
        },
      },
    });
    // Le générateur est bien celui de la fiche : la lecture a EU LIEU, et elle a éteint le rythme.
    expect(lu).toEqual(["cas-concret"]);
    expect(JSON.stringify(avec.tranches)).toBe(JSON.stringify(sans.tranches));
    expect(avec.tranches[cleTranche("corps", "e1")]!.scenes.map((s) => s.empreinte)).toEqual(
      sans.tranches[cleTranche("corps", "e1")]!.scenes.map((s) => s.empreinte),
    );
  });

  it("allumé, réglage lu : aucune scène existante n'est déplacée, les tranches restent valides", async () => {
    const sans = await planScenesCasConcret({ groupes: GROUPES });
    const avec = await planScenesCasConcret({ groupes: GROUPES, rythme: { actif: true, cran: "dynamique", lire: async () => ({}) } });
    for (const cle of Object.keys(sans.tranches)) {
      const avant = sans.tranches[cle]!;
      const apres = avec.tranches[cle]!;
      expect(schemaPlanStrict.safeParse(apres).success, cle).toBe(true);
      // Aujourd'hui, les effets de la liste sont tous `a-venir` : aucune pose ne sort, donc rien ne bouge.
      expect(apres.scenes.map((s) => `${s.id}:${s.debutMs}-${s.finMs}`), cle).toEqual(avant.scenes.map((s) => `${s.id}:${s.debutMs}-${s.finMs}`));
    }
  });

  it("une lecture en panne n'empêche pas la fabrication (le plan sort tel quel)", async () => {
    const sans = await planScenesCasConcret({ groupes: GROUPES });
    const enPanne = await planScenesCasConcret({
      groupes: GROUPES,
      rythme: {
        actif: true,
        lire: async () => {
          throw new Error("panne");
        },
      },
    });
    expect(JSON.stringify(enPanne.tranches)).toBe(JSON.stringify(sans.tranches));
  });

  it("le mémo gardé reste BRUT : le plan du groupe n'est pas modifié par les poses", async () => {
    const r = await planScenesCasConcret({ groupes: GROUPES, rythme: { actif: true, cran: "dynamique", lire: async () => ({}) } });
    const garde = r.memo.corps!.plan!;
    expect(garde.scenes.every((s) => !s.id.startsWith("ry-"))).toBe(true);
    // Mémo : même entrée, le plan gardé est réutilisé tel quel (aucun appel refait).
    const encore = await planScenesCasConcret({ groupes: GROUPES, memo: r.memo, rythme: { actif: true, cran: "dynamique", lire: async () => ({}) } });
    expect(encore.memo.corps).toBe(r.memo.corps);
  });

  it("`plan-scenes.ts` appelle le rythme, et son budget de commentaires « EFFETS-V4 » est tenu (≤ 10 lignes)", () => {
    const source = readFileSync("src/moteurs/montage-cas-concret/plan-scenes.ts", "utf8");
    expect(source).toMatch(/import \{ poserRythmeAuPlan, rythmeCasConcret \} from "\.\/rythme";/);
    expect(source).toMatch(/if \(o\.rythme\?\.actif === true\) \{/);
    expect(source).toMatch(/await rythmeCasConcret\(\{ plan, cran: o\.rythme\.cran \}/);
    expect(source).toMatch(/plan = poserRythmeAuPlan\(plan, rythme\.poses/);
    const lignes = source.split("\n").filter((l) => l.includes("EFFETS-V4"));
    expect(lignes.length).toBeGreaterThan(0);
    expect(lignes.length).toBeLessThanOrEqual(10);
    expect(lignes[0]).toMatch(/EFFETS-V4 \(fiche 34\)/);
  });
});

/* ------------------------------------------------------------------ */
/* 6. Pureté du fichier                                                 */
/* ------------------------------------------------------------------ */

describe("pureté du fichier", () => {
  const source = readFileSync(new URL("../../src/moteurs/montage-cas-concret/rythme.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun Math.random", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:/);
  });

  it("aucun import relatif : les alias `@/` sont seuls employés", () => {
    const imports = source.match(/^import .*$/gm) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const ligne of imports) expect(ligne).not.toMatch(/from "\./);
  });

  it("ne lève jamais : aucun `throw` dans le module", () => {
    expect(source).not.toMatch(/\bthrow\b/);
  });

  it("le ratio est lu sur le plan, jamais en dur", () => {
    expect(ratioDuPlan({ format: { largeur: 1080, hauteur: 1920 } })).toBe("9:16");
    expect(ratioDuPlan({ format: { largeur: 1920, hauteur: 1080 } })).toBe("16:9");
    expect(ratioDuPlan({ format: { largeur: 1080, hauteur: 1080 } })).toBe("16:9");
    expect(ratioDuPlan({})).toBe("16:9");
  });
});
