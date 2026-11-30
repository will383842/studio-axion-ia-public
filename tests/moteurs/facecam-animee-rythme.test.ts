/**
 * FICHE 32 du plan des effets V4 (« brancher-facecam-animee-v1 ») — `rythmeFacecamAnimee`, le rythme du face caméra animé.
 *
 * Ce que la fiche exige, et que ces tests vérifient :
 *  - ÉTEINT (le défaut : `rythmeVideo.facecam-animee` absent, ou lecture en échec) → `{ poses: [] }`, soit le
 *    comportement d'avant la fiche : la chaîne v4 rend EXACTEMENT le même plan, sans une scène de plus ;
 *  - niveau « dynamique » TOUJOURS : c'est le seul cran que `CRANS_PERMIS` ouvre à ce générateur ;
 *  - SEULS les effets de famille T en calques : ni les zooms (ils restent au zoom gratuit de la prise, C8-Z09), ni les
 *    familles C, P, V, L, F (la v4 les dessine elle-même) ;
 *  - ALLUMÉ : AUCUNE pose pendant une plaquette v4 — les poses sont retirées par `retirerPiecesSousV4`, la même
 *    fonction et la même marge (200 ms) que les pièces du plan de scènes, en 1080×1920 (9:16) ET 1920×1080 (16:9),
 *    durée courte (≤ 2 s) et longue ;
 *  - les deux ratios sont éprouvés sur la règle ENTIÈRE (tout le catalogue de famille T en calques), pas seulement
 *    sur les poses du jour : la règle tient quand les effets deviendront `pret`.
 *
 * Les tests injectent la lecture : aucun dépôt, aucun service, aucun réseau. Deux appels identiques rendent le même
 * résultat. La chaîne v4 est éprouvée par le VRAI `avancerChaineV4` au pas « rendu », `rendre` factice qui CAPTE son
 * entrée (aucun appel, aucune dépense).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { PlanFacecamAnimee } from "@/domaine/facecam-animee/plan";
import { VERSION_PLAN_SCENES, schemaPlanStrict, type PlanValide, type ScenePlan } from "@/briques/plan-scenes/schema";
import { SCENE_MIN_MS } from "@/briques/plan-scenes/zones";
import { avecEmpreintes } from "@/briques/plan-scenes/empreinte";
import { MARGE_V4_MS, intervallesV4, retirerPiecesSousV4 } from "@/briques/plan-scenes-generateurs/filtre-v4";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis, niveauParDefaut, niveauxPermis } from "@/briques/rythme-video/effets/par-generateur";
import { depuisPlanificateur, distribuerEffets } from "@/briques/rythme-video/distributeur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { avancerChaineV4, VERSION_CHAINE_V4, type EtatChaineV4, type OutilsChaineV4 } from "@/moteurs/montage-facecam-animee/chaine-v4";
import type { MotTranscrit } from "@/moteurs/montage-facecam-animee/realisateur";
import {
  GENERATEUR_RYTHME_V4,
  NIVEAU_RYTHME_V4,
  effetsDuRythmeV4,
  horsPlaquettesV4,
  poserRythmeAuPlan,
  ratioDuPlan,
  rythmeFacecamAnimee,
  type DepsRythmeFacecamAnimee,
  type EntreeRythmeFacecamAnimee,
} from "@/moteurs/montage-facecam-animee/rythme";

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");

/** Le plan v4 de la répétition générale : 82,667 s, 1080 × 1920, ses plaquettes (`elementsV4`) couvrent la ligne de temps. */
const PLAN_V4 = JSON.parse(readFileSync(join(__dirname, "..", "..", "docs/facecam-animee-v4/repetition-generale/plan-realisateur.json"), "utf8")) as PlanFacecamAnimee;

/** Les deux sorties de la fiche : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const RATIOS: { ratio: RatioEffet; largeur: number; hauteur: number }[] = [
  { ratio: "9:16", largeur: 1080, hauteur: 1920 },
  { ratio: "16:9", largeur: 1920, hauteur: 1080 },
];

/** Durées du montage : courte (≤ 2 s) et longue. */
const DUREES = [2, 30];

/** Interrupteur allumé (le réglage lu est `{}` : allumé sans niveau). */
const ALLUME: DepsRythmeFacecamAnimee = { lire: async () => ({}) };
/** Interrupteur éteint : c'est le défaut (`lireReglageRythme` rend `null` tant que rien n'est écrit en base). */
const ETEINT: DepsRythmeFacecamAnimee = { lire: async () => null };

/** Mots réguliers (un toutes les 0,5 s) ; un mot sur trois est fort (lexique de `estMotFort`). */
function motsDe(dureeSec: number, pas = 0.5): MotTranscrit[] {
  const forts = ["facture", "devis", "client", "gratuit", "diagnostic", "temps", "argent"];
  const sortie: MotTranscrit[] = [];
  let i = 0;
  for (let t = 0; t + pas <= dureeSec + 1e-9; t += pas, i++) sortie.push({ w: i % 3 === 0 ? forts[Math.floor(i / 3) % forts.length]! : "et", a: +t.toFixed(3), f: +(t + pas * 0.8).toFixed(3) });
  return sortie;
}

/** Le plan v4 porte-t-il une plaquette qui recouvre `[debutMs, finMs]` (marge comprise) ? Le test du filtre, à l'identique. */
const sousPlaquette = (debutMs: number, finMs: number, elements: readonly { debutMs: number; finMs: number }[], margeMs = MARGE_V4_MS): boolean =>
  elements.some((e) => debutMs < e.finMs + margeMs && e.debutMs - margeMs < finMs);

/** Une pose fabriquée (le catalogue ne pose rien aujourd'hui : la règle se prouve sur des poses fabriquées). */
const pose = (effetId: string, debutMs: number, finMs: number): PoseEffet => ({ effetId, debutMs, finMs, motIndex: 0, zone: "bas" });

/** Plan de scènes minimal mais VALIDE (`schemaPlanStrict`) : le socle des tests de pose. */
function planDeScenes(scenes: ScenePlan[], dureeMs = 30_000, largeur = 1080, hauteur = 1920): PlanValide {
  return avecEmpreintes({
    version: VERSION_PLAN_SCENES,
    format: { largeur, hauteur, fps: 25 },
    facecam: true,
    dureeMs,
    habillage: { fond: "ivoire", accent: "orange" },
    mots: [],
    scenes,
  });
}

/** Une scène « legende » du stock, à sa place. */
function scene(id: string, debutMs: number, finMs: number): ScenePlan {
  return {
    id,
    version: 1,
    mots: { premier: 0, dernier: 0 },
    debutMs,
    finMs,
    niveau: 1,
    position: "bas",
    transition: { entree: "fondu", sortie: "fondu", dureeMs: 400 },
    piece: "legende",
    parametres: { texte: "Une scène du stock", sousTexte: "", style: "bandeau" },
  };
}

/* ------------------------------------------------------------------ */
/* 1. Éteint : la sortie d'avant la fiche                              */
/* ------------------------------------------------------------------ */

describe("rythmeFacecamAnimee — réglage éteint : la sortie d'avant la fiche, à l'identique", () => {
  for (const { ratio, largeur, hauteur } of RATIOS) {
    for (const duree of DUREES) {
      it(`${largeur}×${hauteur} (${ratio}), ${duree} s : aucune pose`, async () => {
        const plan = { ...PLAN_V4, largeur, hauteur };
        const r = await rythmeFacecamAnimee({ mots: motsDe(duree), dureeSec: duree, ratio, plan }, ETEINT);
        expect(r).toEqual({ poses: [] });
      });
    }
  }

  it("le réglage est lu sur le générateur « facecam-animee », jamais sur une autre clé", async () => {
    const lus: string[] = [];
    const deps: DepsRythmeFacecamAnimee = {
      lire: async (generateur) => {
        lus.push(generateur);
        return null;
      },
    };
    await rythmeFacecamAnimee({ mots: motsDe(2), dureeSec: 2, ratio: "9:16", plan: PLAN_V4 }, deps);
    expect(lus).toEqual(["facecam-animee"]);
    expect(GENERATEUR_RYTHME_V4).toBe("facecam-animee");
  });

  it("une lecture en échec éteint (jamais allumé sur une panne)", async () => {
    const deps: DepsRythmeFacecamAnimee = {
      lire: async () => {
        throw new Error("panne");
      },
    };
    const r = await rythmeFacecamAnimee({ mots: motsDe(30), dureeSec: 30, ratio: "9:16", plan: PLAN_V4 }, deps);
    expect(r).toEqual({ poses: [] });
  });

  it("éteint, la chaîne v4 rend le plan du réalisateur À L'IDENTIQUE (sans plan de scènes)", async () => {
    const { entree, apres } = await rendre({});
    expect(entree.plan).toBe(PLAN_V4);
    expect(Object.keys(entree.plan as object)).not.toContain("planScenes");
    expect(apres.planScenes).toBeUndefined();
  });

  it("éteint, le plan de scènes passé au rendu est celui d'avant la fiche (même objet)", async () => {
    const memo = planDeScenes([scene("loin", 500_000, 501_000)]);
    const { entree, apres } = await rendre({}, memo);
    expect((entree.plan as { planScenes: PlanValide }).planScenes).toBe(memo);
    expect(apres.planScenes?.plan).toBe(memo);
  });
});

/* ------------------------------------------------------------------ */
/* 2. Le niveau : « dynamique », le seul cran permis                    */
/* ------------------------------------------------------------------ */

describe("rythmeFacecamAnimee — le niveau est « dynamique », le seul cran permis", () => {
  it("« dynamique » est le niveau par défaut du générateur, et le seul niveau permis", () => {
    expect(NIVEAU_RYTHME_V4).toBe("dynamique");
    expect(niveauParDefaut(GENERATEUR_RYTHME_V4)).toBe(NIVEAU_RYTHME_V4);
    expect(niveauxPermis(GENERATEUR_RYTHME_V4)).toEqual(["dynamique"]);
  });

  it("les trois autres niveaux n'ouvrent AUCUN effet à ce générateur", () => {
    for (const niveau of ["aucun", "sobre", "standard"]) expect(effetsPermis(GENERATEUR_RYTHME_V4, niveau), niveau).toEqual([]);
  });

  it("le dosage n'est pas lu : le niveau de la v4 ne dépend que de la matrice", async () => {
    // L'entrée du rythme ne porte aucun dosage : deux appels de même durée rendent le même résultat, quel que soit le cran.
    const e: EntreeRythmeFacecamAnimee = { mots: motsDe(30), dureeSec: 30, ratio: "9:16", plan: PLAN_V4 };
    expect(await rythmeFacecamAnimee(e, ALLUME)).toEqual(await rythmeFacecamAnimee(e, ALLUME));
  });
});

/* ------------------------------------------------------------------ */
/* 3. Seuls effets : famille T en calques                               */
/* ------------------------------------------------------------------ */

describe("rythmeFacecamAnimee — seuls les effets de famille T en calques", () => {
  const permis = effetsPermis(GENERATEUR_RYTHME_V4, NIVEAU_RYTHME_V4);

  it("la liste est exactement la famille T en calques, permise au générateur", () => {
    const attendus = CATALOGUE_EFFETS_RYTHME.filter((d) => d.famille === "T" && d.portee === "calque" && permis.includes(d.id)).map((d) => d.id);
    expect(effetsDuRythmeV4()).toEqual(attendus);
    expect(effetsDuRythmeV4()).toContain("mot-emphase");
    expect(effetsDuRythmeV4()).toContain("liste-cascade");
  });

  it("tout effet permis est soit dans la liste, soit d'une autre famille ou d'une autre portée", () => {
    const liste = new Set(effetsDuRythmeV4());
    for (const id of permis) {
      if (liste.has(id)) continue;
      const d = CATALOGUE_EFFETS_RYTHME.find((x) => x.id === id)!;
      expect(d.famille !== "T" || d.portee !== "calque", id).toBe(true);
    }
    // L'escalier de la matrice n'ouvre que « dynamique » : la liste n'est jamais vide (elle tient la règle).
    expect(permis.length).toBeGreaterThan(0);
    expect(effetsDuRythmeV4().length).toBeGreaterThan(0);
  });

  it("aucun zoom : ni `zoom-impact` ni `mouvement-continu` (les zooms de la prise restent au module voisin, C8-Z09)", () => {
    expect(effetsDuRythmeV4()).not.toContain("zoom-impact");
    expect(effetsDuRythmeV4()).not.toContain("mouvement-continu");
    for (const id of effetsDuRythmeV4()) expect(CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id)!.portee).not.toBe("camera");
  });

  it("aucun effet hors famille T : ni plein-cadre, ni enveloppe, ni vidéo, ni lumière", () => {
    for (const id of effetsDuRythmeV4()) {
      const d = CATALOGUE_EFFETS_RYTHME.find((x) => x.id === id)!;
      expect(["T"], id).toContain(d.famille);
      expect(["calque"], id).toContain(d.portee);
      expect(["9:16", "16:9"], id).toEqual(expect.arrayContaining(d.ratios));
    }
    expect(effetsDuRythmeV4()).not.toContain("coupe-franche");
    expect(effetsDuRythmeV4()).not.toContain("plein-ecran-icone");
    expect(effetsDuRythmeV4()).not.toContain("etape-fond-flou");
  });
});

/* ------------------------------------------------------------------ */
/* 4. Allumé : jamais sous une plaquette v4                             */
/* ------------------------------------------------------------------ */

describe("horsPlaquettesV4 — aucune pose pendant une plaquette v4, pour TOUT le catalogue retenu", () => {
  const elements = intervallesV4(PLAN_V4);
  const dernier = elements.at(-1)!;

  it("fixture : le plan v4 porte des plaquettes", () => {
    expect(elements.length).toBeGreaterThan(1);
    expect(dernier.finMs).toBeGreaterThan(60_000);
  });

  for (const { ratio, largeur, hauteur } of RATIOS) {
    it(`${largeur}×${hauteur} (${ratio}) : toute pose sous une plaquette est retirée, pour chacun des effets retenus`, () => {
      const plan = { ...PLAN_V4, largeur, hauteur };
      const poses: PoseEffet[] = [];
      for (const id of effetsDuRythmeV4()) {
        for (const e of elements.slice(0, 4)) {
          poses.push(pose(id, e.debutMs + 50, e.finMs - 50)); // dedans
          poses.push(pose(id, e.debutMs - 100, e.debutMs + 100)); // à cheval sur l'entrée
          poses.push(pose(id, e.finMs - 100, e.finMs + 100)); // à cheval sur la sortie
        }
      }
      expect(poses.length).toBeGreaterThan(0);
      const gardees = horsPlaquettesV4(plan, poses);
      expect(gardees).toEqual([]);
      for (const p of poses) expect(sousPlaquette(p.debutMs, p.finMs, elements), `${p.effetId} ${p.debutMs}`).toBe(true);
    });
  }

  it("une pose hors plaquette (et hors marge) survit ; la marge est bien de 200 ms", () => {
    const e = elements[0]!;
    const avant = pose("mot-emphase", Math.max(0, e.debutMs - 900), e.debutMs - MARGE_V4_MS); // finit PILE sur la marge : gardée
    const dedansMarge = pose("mot-emphase", Math.max(0, e.debutMs - 900), e.debutMs - MARGE_V4_MS + 1); // un ms de trop : retirée
    expect(horsPlaquettesV4(PLAN_V4, [avant])).toEqual([avant]);
    expect(horsPlaquettesV4(PLAN_V4, [dedansMarge])).toEqual([]);
    expect(MARGE_V4_MS).toBe(200);
  });

  it("sans plaquette (ou sans pose) : la liste reçue, telle quelle", () => {
    const sansPlaquette = { ...PLAN_V4, elementsV4: [] };
    const p = [pose("mot-emphase", 0, 1200)];
    expect(horsPlaquettesV4(sansPlaquette, p)).toEqual(p);
    expect(horsPlaquettesV4(PLAN_V4, [])).toEqual([]);
  });

  it("une entrée absurde ne lève jamais et ne pose rien", () => {
    const absurde = { ...PLAN_V4, elementsV4: [{ id: "x", debut: Number.NaN, fin: 3 }] } as unknown as PlanFacecamAnimee;
    expect(horsPlaquettesV4(absurde, [pose("mot-emphase", 0, 1200)])).toHaveLength(1);
    expect(horsPlaquettesV4(undefined as unknown as PlanFacecamAnimee, [pose("mot-emphase", 0, 1200)])).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ */
/* 5. Allumé : les poses du distributeur (et l'état d'aujourd'hui)      */
/* ------------------------------------------------------------------ */

describe("rythmeFacecamAnimee — réglage allumé", () => {
  for (const { ratio, largeur, hauteur } of RATIOS) {
    for (const duree of DUREES) {
      it(`${largeur}×${hauteur} (${ratio}), ${duree} s : aucune pose ne recouvre une plaquette`, async () => {
        const plan = { ...PLAN_V4, largeur, hauteur };
        const { poses } = await rythmeFacecamAnimee({ mots: motsDe(duree), dureeSec: duree, ratio, plan }, ALLUME);
        const elements = intervallesV4(plan);
        for (const p of poses) {
          expect(p.debutMs).toBeGreaterThanOrEqual(0);
          expect(p.finMs).toBeGreaterThan(p.debutMs);
          expect(sousPlaquette(p.debutMs, p.finMs, elements), p.effetId).toBe(false);
          expect(effetsDuRythmeV4()).toContain(p.effetId);
        }
      });
    }
  }

  it("les poses sont les mêmes à chaque appel (graine fixe, aucune horloge)", async () => {
    const e: EntreeRythmeFacecamAnimee = { mots: motsDe(30), dureeSec: 30, ratio: "9:16", plan: PLAN_V4 };
    const premier = await rythmeFacecamAnimee(e, ALLUME);
    const second = await rythmeFacecamAnimee(e, ALLUME);
    expect(second).toEqual(premier);
  });

  it("une durée illisible ou nulle ne pose rien", async () => {
    for (const duree of [0, Number.NaN, Number.POSITIVE_INFINITY, -3]) {
      const r = await rythmeFacecamAnimee({ mots: motsDe(2), dureeSec: duree, ratio: "9:16", plan: PLAN_V4 }, ALLUME);
      expect(r, String(duree)).toEqual({ poses: [] });
    }
  });

  it("aujourd'hui, aucune pose ne sort — et c'est la conséquence de la règle, pas un oubli", async () => {
    // ÉTAT DOCUMENTÉ (même esprit que la fiche 31) : les six effets de famille T en calques du catalogue sont `a-venir`,
    // et le distributeur n'accepte que `pret`. La règle, elle, est tenue pour TOUT le catalogue (tests ci-dessus) et le
    // restera quand ces effets deviendront `pret` : la preuve, la MÊME distribution avec un descripteur passé à `pret`
    // pose bel et bien, et la pose est alors retirée si elle tombe sous une plaquette.
    const { poses } = await rythmeFacecamAnimee({ mots: motsDe(30), dureeSec: 30, ratio: "9:16", plan: PLAN_V4 }, ALLUME);
    expect(poses).toEqual([]);
    const tous = CATALOGUE_EFFETS_RYTHME.filter((d) => effetsDuRythmeV4().includes(d.id));
    expect(tous.map((d) => d.id)).toEqual(effetsDuRythmeV4());
    expect(tous.every((d) => d.etat === "a-venir")).toBe(true);
    const mots = motsDe(30).map((m) => ({ mot: m.w, debutMs: Math.round(m.a * 1000) }));
    const plan = planifierRythme({ dureeMs: 30_000, format: "vertical", generateur: GENERATEUR_RYTHME_V4, niveau: NIVEAU_RYTHME_V4, motsMs: mots.map((m) => m.debutMs) });
    const entree = { instants: depuisPlanificateur(plan), mots, dureeMs: 30_000, niveau: NIVEAU_RYTHME_V4, ratio: "9:16" as RatioEffet, catalogue: CATALOGUE_EFFETS_RYTHME, graine: 2032 };
    expect(distribuerEffets({ ...entree, permis: effetsDuRythmeV4() })).toEqual([]);
    const prets = CATALOGUE_EFFETS_RYTHME.map((d) => (effetsDuRythmeV4().includes(d.id) ? { ...d, etat: "pret" as const } : d));
    const posees = distribuerEffets({ ...entree, catalogue: prets, permis: effetsDuRythmeV4() });
    expect(posees.length).toBeGreaterThan(0);
    for (const p of posees) expect(sousPlaquette(p.debutMs, p.finMs, intervallesV4(PLAN_V4)), p.effetId).toBe(true); // sous une plaquette : la chaîne les retire
    expect(horsPlaquettesV4(PLAN_V4, posees)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* 6. La pose dans le plan de scènes                                    */
/* ------------------------------------------------------------------ */

describe("poserRythmeAuPlan — une pièce « legende » par pose, dans les trous", () => {
  /** Mots couvrant 0 à 20 s : les poses des tests tombent entre 10 s et 12 s. */
  const mots: MotTranscrit[] = motsDe(20);
  const base = () => planDeScenes([scene("stock", 0, 10_000)]);

  it("aucune pose : le MÊME plan est rendu (éteint = identique)", () => {
    const plan = base();
    expect(poserRythmeAuPlan(plan, [], mots)).toBe(plan);
  });

  it("une pose qui tombe dans un trou pose une pièce « legende » valide, sur les mots DITS", () => {
    const plan = base();
    const apres = poserRythmeAuPlan(plan, [pose("mot-emphase", 10_200, 11_400)], mots);
    expect(apres).not.toBe(plan);
    expect(apres.scenes.map((s) => s.id)).toEqual(["stock", "ry-mot-emphase-1"]);
    const neuve = apres.scenes[1]!;
    expect(neuve.piece).toBe("legende");
    expect(neuve.niveau).toBe(1);
    expect(neuve.position).toBe("haut");
    expect(neuve.parametres).toEqual({ texte: neuve.texte, sousTexte: "", style: "bandeau" });
    // Les mots DITS sous la pose (10,5 s et 11,0 s), recopiés de la transcription : rien d'inventé.
    expect(neuve.texte).toBe("facture et");
    expect(neuve.mots).toEqual({ premier: 21, dernier: 22 });
    expect(schemaPlanStrict.safeParse(apres).success).toBe(true);
    expect(apres.scenes.every((s) => /^[0-9a-f]{16}$/.test(s.empreinte))).toBe(true);
  });

  it("une pose qui chevauche une scène du stock est abandonnée (jamais deux choses à l'écran)", () => {
    const plan = base();
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", 9_500, 10_500)], mots)).toBe(plan);
  });

  it("deux poses qui se chevauchent : la première gardée, la seconde abandonnée", () => {
    const apres = poserRythmeAuPlan(base(), [pose("mot-emphase", 10_200, 11_400), pose("liste-cascade", 11_000, 12_000)], mots);
    expect(apres.scenes.map((s) => s.id)).toEqual(["stock", "ry-mot-emphase-1"]);
  });

  it("une pose trop courte (< 600 ms) ou sans mot dit est abandonnée", () => {
    const plan = base();
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", 10_200, 10_200 + SCENE_MIN_MS - 1)], mots)).toBe(plan);
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", Number.NaN, 12_000)], mots)).toBe(plan);
    // Après le dernier mot (24,5 s) : la pose ne montre rien de dit, elle est abandonnée.
    const long = planDeScenes([scene("stock", 0, 10_000)], 40_000);
    expect(poserRythmeAuPlan(long, [pose("mot-emphase", 30_000, 31_500)], motsDe(25))).toBe(long);
  });

  it("les deux ratios : même règle, la pose ne change pas de place", () => {
    for (const { largeur, hauteur } of RATIOS) {
      const plan = planDeScenes([scene("stock", 0, 10_000)], 30_000, largeur, hauteur);
      const apres = poserRythmeAuPlan(plan, [pose("surlignage-groupe", 10_200, 11_400)], mots);
      expect(apres.scenes.map((s) => s.id)).toEqual(["stock", "ry-surlignage-groupe-1"]);
      expect(schemaPlanStrict.safeParse(apres).success).toBe(true);
    }
  });

  it("poser puis filtrer (le filtre de la chaîne) : plus rien sous une plaquette", () => {
    const elements = intervallesV4(PLAN_V4);
    const dedans = elements[1]!; // [1400, 3400] ms : une pose au milieu tombe sous la plaquette
    const plan = planDeScenes([scene("stock", 95_000, 96_000)], 100_000);
    const posees = poserRythmeAuPlan(plan, [pose("mot-emphase", dedans.debutMs + 100, dedans.finMs - 100), pose("mot-emphase", 90_000, 91_500)], motsDe(95));
    expect(posees.scenes.map((s) => s.id)).toEqual(["ry-mot-emphase-1", "ry-mot-emphase-2", "stock"]);
    const rendu = retirerPiecesSousV4(posees, elements);
    expect(rendu.scenes.map((s) => s.id)).toEqual(["ry-mot-emphase-2", "stock"]);
    for (const s of rendu.scenes) expect(sousPlaquette(s.debutMs, s.finMs, elements), s.id).toBe(false);
  });

  it("ne lève jamais, même sur une entrée absurde", () => {
    const plan = base();
    expect(poserRythmeAuPlan(plan, undefined as unknown as PoseEffet[], mots)).toBe(plan);
    expect(poserRythmeAuPlan(plan, [pose("mot-emphase", 10_200, 11_400)], undefined as unknown as MotTranscrit[])).toBe(plan);
    expect(poserRythmeAuPlan(undefined as unknown as PlanValide, [pose("mot-emphase", 10_200, 11_400)], mots)).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/* 7. La chaîne v4, bout en bout (pas « rendu », `rendre` capturé)      */
/* ------------------------------------------------------------------ */

const demande = { videoId: "v-1", versionId: "ver-1", priseCle: "prises/brute.mp4", titre: "T" };

/** État au pas « rendu » : le plan v4 de la répétition générale, ses mots, et le plan de scènes gardé (facultatif). */
function etatAuRendu(memo?: PlanValide): EtatChaineV4 {
  const mots = motsDe(82).map((m) => ({ w: m.w, a: m.a, f: m.f }));
  return {
    version: VERSION_CHAINE_V4,
    etape: "rendu",
    demande,
    coupes: { mots, gardes: [{ debutSec: 0, finSec: 80 }], dureeSec: 80 },
    realisation: { version: "complete", essais: 1, avertissements: 0, plan: PLAN_V4 },
    videos: { fichiers: [], retirees: [], manques: [] },
    ...(memo ? { planScenes: { entree: "e", remarques: [], plan: memo } } : {}),
  } as unknown as EtatChaineV4;
}

/** Un pas « rendu » avec un `rendre` factice qui CAPTE son entrée (aucun appel, aucune dépense). */
async function rendre(extra: Partial<OutilsChaineV4>, memo?: PlanValide) {
  const entrees: Record<string, unknown>[] = [];
  const outils = {
    transcrire: async () => {
      throw new Error("jamais appelé au pas « rendu »");
    },
    plafondClaudeAtteint: async () => false,
    rendre: async (d: Record<string, unknown>) => {
      entrees.push(d);
      return { cle: "rendus/a.mp4", vignetteCle: "rendus/a.jpg", dureeSec: 80, taille: 1 };
    },
    ...extra,
  } as unknown as OutilsChaineV4;
  const apres = await avancerChaineV4(etatAuRendu(memo), outils);
  expect(entrees).toHaveLength(1);
  return { apres, entree: entrees[0]! };
}

describe("chaîne v4 — l'interrupteur `rythmeVideo.facecam-animee`", () => {
  afterEach(() => reinitialiserDepots());

  it("allumé (dépôts mémoire) : rien sous une plaquette, et le mémo gardé reste brut", async () => {
    const memo = planDeScenes([scene("loin", 500_000, 501_000)]);
    const reference = await rendre({}, memo);
    await ecrireParametre("rythmeVideo.facecam-animee", true);
    const { entree, apres } = await rendre({}, memo);
    const rendu = (entree.plan as { planScenes: PlanValide }).planScenes;
    const elements = intervallesV4(PLAN_V4);
    for (const s of rendu.scenes) expect(sousPlaquette(s.debutMs, s.finMs, elements), s.id).toBe(false);
    expect(rendu.scenes.map((s) => s.id)).toEqual(["loin"]);
    // Aujourd'hui, aucune pose ne sort (les effets de famille T en calques sont `a-venir`) : la demande de rendu est
    // celle d'avant la fiche, au caractère près, et le mémo gardé n'est pas touché.
    expect(JSON.stringify(entree)).toBe(JSON.stringify(reference.entree));
    expect(apres.planScenes?.plan).toBe(memo);
    expect(memo.scenes).toHaveLength(1);
  });

  it("allumé sans plan de scènes : le plan du réalisateur passe tel quel", async () => {
    await ecrireParametre("rythmeVideo.facecam-animee", true);
    const { entree } = await rendre({});
    expect(entree.plan).toBe(PLAN_V4);
  });

  it("le rythme est lu sur la clé `rythmeVideo.facecam-animee` (le service, jamais une clé recopiée)", () => {
    const source = readFileSync("src/services/rythme-video.ts", "utf8");
    expect(source).toMatch(/lireParametre<unknown>\(`rythmeVideo\.\$\{generateur\}`, false\)/);
    const chaine = readFileSync("src/moteurs/montage-facecam-animee/chaine-v4.ts", "utf8");
    expect(chaine).toMatch(/from "\.\/rythme"/);
    expect(chaine).toMatch(/rythmeFacecamAnimee\(/);
    expect(chaine).toMatch(/poserRythmeAuPlan\(/);
    expect(chaine).toMatch(/retirerPiecesSousV4\(scenesPosees, intervallesV4\(/);
    expect(chaine).not.toMatch(/from\s+["'][^"']*studio-rendu/);
  });
});

/* ------------------------------------------------------------------ */
/* 8. Pureté du fichier                                                 */
/* ------------------------------------------------------------------ */

describe("pureté du fichier", () => {
  const source = readFileSync(new URL("../../src/moteurs/montage-facecam-animee/rythme.ts", import.meta.url), "utf8");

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
    expect(ratioDuPlan({ largeur: 1080, hauteur: 1920 })).toBe("9:16");
    expect(ratioDuPlan({ largeur: 1920, hauteur: 1080 })).toBe("16:9");
    expect(ratioDuPlan({ largeur: 1080, hauteur: 1080 })).toBe("16:9");
  });
});
