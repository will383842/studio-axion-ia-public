/**
 * FICHE 05 — distributeur des effets (« quel effet à quel instant »).
 *
 * Tests directs, à attente exacte : conversion de la sortie du planificateur de RYTHME-REFERENCE-v1, calage sur les
 * mots, densités des trois niveaux, plein-cadre, effets lourds, mots forts, espacement d'un même effet, chevauchement
 * des calques et des plein-cadre, `permis` et « a-venir », ratios 1080×1920 (9:16) et 1920×1080 (16:9), durées 5 s et
 * 180 s, déterminisme par la graine, et pureté du fichier (aucun réseau, aucune horloge, aucun `Math.random`).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planifierRythme } from "@/briques/rythme-video";
import {
  budgetLourd,
  DENSITES,
  depuisPlanificateur,
  distribuerEffets,
  ESPACEMENT_MEME_EFFET_MS,
  FENETRE_MOT_MS,
  MOT_INDEX_INCONNU,
  PORTEES_LOURDES,
  ZONE_PAR_PORTEE,
  type EntreeDistribution,
  type MotAppui,
} from "@/briques/rythme-video/distributeur";
import type { DescripteurEffet, InstantRythme, PorteeEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import type { SortieRythme, TypeEvenement } from "@/briques/rythme-video/planifier";

/* --- Fabriques de test ----------------------------------------------------------------------------------------- */

function descripteur(id: string, portee: PorteeEffet, extra: Partial<DescripteurEffet> = {}): DescripteurEffet {
  return {
    id,
    famille: "C",
    portee,
    dureeMs: { min: 600, max: 1200 },
    ratios: ["9:16", "16:9"],
    exigeVisage: false,
    exigeVideoFacecam: false,
    exigeMotFort: false,
    motsMax: 4,
    etat: "pret",
    source: "test-fiche-05",
    ...extra,
  };
}

/** Des mots forts (lexique de `estMotFort`) espacés régulièrement. */
function motsForts(nb: number, pasMs: number, texte = "argent"): MotAppui[] {
  return Array.from({ length: nb }, (_, i) => ({ mot: texte, debutMs: i * pasMs }));
}

/** Des mots faibles, un fort sur deux. */
function motsAlternes(nb: number, pasMs: number): MotAppui[] {
  return Array.from({ length: nb }, (_, i) => ({ mot: i % 2 === 0 ? "le" : "facture", debutMs: i * pasMs }));
}

/** Les instants 0, pas, 2·pas… jusqu'à la durée de la vidéo. */
function instantsReguliers(dureeMs: number, pasMs: number, force: InstantRythme["force"] = "accent"): InstantRythme[] {
  const liste: InstantRythme[] = [];
  for (let t = 0; t < dureeMs; t += pasMs) liste.push({ tMs: t, motIndex: MOT_INDEX_INCONNU, force });
  return liste;
}

function appuis(tempsMs: readonly number[], force: InstantRythme["force"] = "accent"): InstantRythme[] {
  return tempsMs.map((tMs) => ({ tMs, motIndex: MOT_INDEX_INCONNU, force }));
}

const CAMERA = [
  descripteur("cam-a", "camera"),
  descripteur("cam-b", "camera"),
  descripteur("cam-c", "camera"),
  descripteur("cam-d", "camera"),
];

/** Entrée par défaut : 60 s en dynamique, un appui et un mot fort par seconde, quatre effets de cadre. */
function entree(extra: Partial<EntreeDistribution> = {}): EntreeDistribution {
  const dureeMs = extra.dureeMs ?? 60000;
  return {
    instants: instantsReguliers(dureeMs, 1000),
    mots: motsForts(Math.ceil(dureeMs / 1000) + 1, 1000),
    dureeMs,
    niveau: "dynamique",
    ratio: "9:16",
    permis: ["cam-a", "cam-b", "cam-c", "cam-d"],
    catalogue: CAMERA,
    graine: 7,
    ...extra,
  };
}

const ecarts = (valeurs: readonly number[]): number[] => valeurs.slice(1).map((v, i) => v - valeurs[i]);

/* --- depuisPlanificateur --------------------------------------------------------------------------------------- */

const TYPES_COUPE_TEST: readonly TypeEvenement[] = ["plan-large", "plan-serre", "carte-plein-ecran"];

describe("depuisPlanificateur — conversion de la sortie de RYTHME-REFERENCE-v1", () => {
  const sortie: SortieRythme = {
    niveau: "dynamique",
    plans: [
      { debutMs: 0, finMs: 2000 },
      { debutMs: 2000, finMs: 4000 },
    ],
    reserves: [],
    evenements: [
      { tMs: 3600, dureeMs: 1100, type: "effet-texte", force: 2 },
      { tMs: 400, dureeMs: 900, type: "plan-serre", force: 1 },
      { tMs: 2400, dureeMs: 1500, type: "carte-plein-ecran", force: 3 },
      { tMs: 1200, dureeMs: 800, type: "zoom-impact", force: 2 },
      { tMs: 3000, dureeMs: 900, type: "pastille", force: 1 },
      { tMs: 4200, dureeMs: 1200, type: "plan-large", force: 1 },
    ],
  };

  it("chaque événement devient un appui trié : « coupe » si l'image change, « accent » sinon", () => {
    expect(depuisPlanificateur(sortie)).toEqual([
      { tMs: 400, motIndex: MOT_INDEX_INCONNU, force: "coupe" },
      { tMs: 1200, motIndex: MOT_INDEX_INCONNU, force: "accent" },
      { tMs: 2400, motIndex: MOT_INDEX_INCONNU, force: "coupe" },
      { tMs: 3000, motIndex: MOT_INDEX_INCONNU, force: "accent" },
      { tMs: 3600, motIndex: MOT_INDEX_INCONNU, force: "accent" },
      { tMs: 4200, motIndex: MOT_INDEX_INCONNU, force: "coupe" },
    ]);
  });

  it("deux événements au même instant ne font qu'un appui, et la coupe l'emporte", () => {
    const double: SortieRythme = {
      ...sortie,
      evenements: [
        { tMs: 1000, dureeMs: 800, type: "zoom-impact", force: 2 },
        { tMs: 1000, dureeMs: 900, type: "plan-large", force: 1 },
        { tMs: 2000, dureeMs: 900, type: "pastille", force: 1 },
        { tMs: 2000, dureeMs: 900, type: "effet-texte", force: 2 },
      ],
    };
    expect(depuisPlanificateur(double)).toEqual([
      { tMs: 1000, motIndex: MOT_INDEX_INCONNU, force: "coupe" },
      { tMs: 2000, motIndex: MOT_INDEX_INCONNU, force: "accent" },
    ]);
  });

  it("les débuts de plan ne sont pas repris (les événements de type plan SONT les coupes)", () => {
    const sansEvenement: SortieRythme = { ...sortie, evenements: [] };
    expect(depuisPlanificateur(sansEvenement)).toEqual([]);
  });

  it("total : une sortie illisible rend [] sans lever", () => {
    const valeurs: readonly unknown[] = [
      null,
      undefined,
      {},
      { evenements: "x" },
      { evenements: [null, { tMs: Number.NaN }, { tMs: "1000" }, { tMs: -50, type: "pastille" }] },
      { evenements: [{ tMs: 10, type: "type-inconnu" }] },
    ];
    expect(depuisPlanificateur(valeurs[0] as SortieRythme)).toEqual([]);
    expect(depuisPlanificateur(valeurs[1] as SortieRythme)).toEqual([]);
    expect(depuisPlanificateur(valeurs[2] as SortieRythme)).toEqual([]);
    expect(depuisPlanificateur(valeurs[3] as SortieRythme)).toEqual([]);
    expect(depuisPlanificateur(valeurs[4] as SortieRythme)).toEqual([
      { tMs: 0, motIndex: MOT_INDEX_INCONNU, force: "accent" },
    ]);
    expect(depuisPlanificateur(valeurs[5] as SortieRythme)).toEqual([
      { tMs: 10, motIndex: MOT_INDEX_INCONNU, force: "accent" },
    ]);
  });

  it("déterministe : deux appels rendent le même plan", () => {
    expect(depuisPlanificateur(sortie)).toEqual(depuisPlanificateur(sortie));
  });

  describe("intégration : planificateur réel, 5 s et 180 s, 1080×1920 et 1920×1080", () => {
    const CAS = [
      { dureeMs: 5000, format: "vertical" as const },
      { dureeMs: 5000, format: "horizontal" as const },
      { dureeMs: 180000, format: "vertical" as const },
      { dureeMs: 180000, format: "horizontal" as const },
    ];
    const NIVEAUX_TEST = ["sobre", "standard", "dynamique"] as const;

    for (const cas of CAS) {
      for (const niveau of NIVEAUX_TEST) {
        it(`${cas.dureeMs} ms, ${cas.format}, ${niveau} : appuis triés, uniques, forces conformes au type`, () => {
          const motsMs = Array.from({ length: Math.ceil(cas.dureeMs / 500) }, (_, i) => i * 500);
          const reference = planifierRythme({
            dureeMs: cas.dureeMs,
            format: cas.format,
            generateur: "facecam",
            niveau,
            motsMs,
          });
          const instants = depuisPlanificateur(reference);

          const attendus = new Map<number, InstantRythme["force"]>();
          for (const evenement of reference.evenements) {
            const tMs = Math.max(0, Math.round(evenement.tMs));
            const force: InstantRythme["force"] = TYPES_COUPE_TEST.includes(evenement.type) ? "coupe" : "accent";
            if (!attendus.has(tMs) || force === "coupe") attendus.set(tMs, force);
          }
          expect(instants).toEqual(
            [...attendus.entries()]
              .sort((a, b) => a[0] - b[0])
              .map(([tMs, force]) => ({ tMs, motIndex: MOT_INDEX_INCONNU, force })),
          );
          expect(new Set(instants.map((i) => i.tMs)).size).toBe(instants.length);
          for (const instant of instants) {
            expect(instant.tMs).toBeGreaterThanOrEqual(0);
            expect(instant.tMs).toBeLessThanOrEqual(cas.dureeMs);
            expect(["coupe", "accent"]).toContain(instant.force);
            expect(instant.motIndex).toBe(MOT_INDEX_INCONNU);
          }
          if (reference.evenements.length > 0) expect(instants.length).toBeGreaterThan(0);
        });
      }
    }
  });
});

/* --- Calage sur les mots --------------------------------------------------------------------------------------- */

describe("distributeur — les poses sont calées sur les mots", () => {
  it("debutMs est toujours le début d'un mot, et motIndex l'indexe", () => {
    const mots = motsForts(4, 6000);
    const poses = distribuerEffets(
      entree({
        dureeMs: 24000,
        mots,
        instants: appuis([6100, 12100, 18050]),
      }),
    );
    expect(poses.map((p) => p.debutMs)).toEqual([6000, 12000, 18000]);
    expect(poses.map((p) => p.motIndex)).toEqual([1, 2, 3]);
    for (const pose of poses) expect(mots[pose.motIndex]!.debutMs).toBe(pose.debutMs);
  });

  it(`un appui sans mot à moins de ${FENETRE_MOT_MS} ms ne pose rien`, () => {
    const mots = motsForts(2, 6000);
    expect(distribuerEffets(entree({ dureeMs: 12000, mots, instants: appuis([3000]) }))).toEqual([]);
    expect(distribuerEffets(entree({ dureeMs: 12000, mots, instants: appuis([6000 + FENETRE_MOT_MS]) }))).toHaveLength(1);
    expect(distribuerEffets(entree({ dureeMs: 12000, mots, instants: appuis([6000 + FENETRE_MOT_MS + 1]) }))).toEqual([]);
  });

  it("le mot déclaré par l'appui l'emporte sur le mot le plus proche", () => {
    const mots: MotAppui[] = [
      { mot: "argent", debutMs: 0 },
      { mot: "argent", debutMs: 11900 },
      { mot: "argent", debutMs: 12200 },
    ];
    const poses = distribuerEffets(
      entree({ dureeMs: 60000, mots, instants: [{ tMs: 12100, motIndex: 1, force: "accent" }] }),
    );
    expect(poses).toHaveLength(1);
    expect(poses[0]!.motIndex).toBe(1);
    expect(poses[0]!.debutMs).toBe(11900);
  });

  it("un appui hors vidéo ou illisible ne pose rien ; une force inconnue vaut « accent »", () => {
    const mots = motsForts(2, 6000);
    const catalogue = [
      descripteur("coupe-a", "coupe", { dureeMs: { min: 300, max: 300 } }),
      descripteur("cam-a", "camera", { dureeMs: { min: 500, max: 500 } }),
    ];
    const permis = ["coupe-a", "cam-a"];
    expect(distribuerEffets(entree({ dureeMs: 12000, mots, catalogue, permis, instants: appuis([60000]) }))).toEqual([]);
    expect(distribuerEffets(entree({ dureeMs: 12000, mots, catalogue, permis, instants: appuis([Number.NaN]) }))).toEqual([]);
    // Force inconnue : « accent », donc un effet hors coupe (jamais l'effet de coupe).
    const poses = distribuerEffets(
      entree({
        dureeMs: 12000,
        mots,
        catalogue,
        permis,
        instants: [{ tMs: 6000, motIndex: MOT_INDEX_INCONNU, force: "inconnue" as never }],
      }),
    );
    expect(poses).toEqual([{ effetId: "cam-a", debutMs: 6000, finMs: 6500, motIndex: 1, zone: "cadre" }]);
  });

  it("la pose ne couvre jamais plus de motsMax mots", () => {
    const mots = motsForts(6, 2000);
    const long = { dureeMs: { min: 5000, max: 5000 }, motsMax: 4 };
    const court = { dureeMs: { min: 5000, max: 5000 }, motsMax: 1 };
    const poses = distribuerEffets(
      entree({
        dureeMs: 12000,
        mots,
        instants: appuis([0]),
        catalogue: [descripteur("cam-a", "camera", long)],
      }),
    );
    expect(poses).toHaveLength(1);
    expect(poses[0]!.finMs).toBe(5000);
    expect(
      distribuerEffets(
        entree({
          dureeMs: 12000,
          mots,
          instants: appuis([0]),
          catalogue: [descripteur("cam-a", "camera", court)],
        }),
      ),
    ).toEqual([]);
  });

  it("une pose ne dépasse jamais la fin de la vidéo", () => {
    const mots = motsForts(3, 1000);
    const long = descripteur("cam-a", "camera", { dureeMs: { min: 3000, max: 3000 }, motsMax: 8 });
    const moyen = descripteur("cam-b", "camera", { dureeMs: { min: 1000, max: 2000 }, motsMax: 8 });
    // 3 s d'effet ne tiennent pas sur un mot à 2 s de la fin : rien n'est posé.
    expect(
      distribuerEffets(entree({ dureeMs: 3000, mots, instants: appuis([2000]), catalogue: [long], permis: ["cam-a"] })),
    ).toEqual([]);
    const poses = distribuerEffets(
      entree({ dureeMs: 3000, mots, instants: appuis([1000]), catalogue: [moyen], permis: ["cam-b"] }),
    );
    expect(poses).toHaveLength(1);
    expect(poses[0]!.finMs).toBeLessThanOrEqual(3000);
    expect(poses[0]!.finMs - poses[0]!.debutMs).toBeGreaterThanOrEqual(1000);
  });
});

/* --- Appuis « coupe » et « accent » ---------------------------------------------------------------------------- */

describe("distributeur — un « coupe » reçoit un effet de coupe, un « accent » un effet hors coupe", () => {
  it("la portée « coupe » ne se pose que sur un appui « coupe », et réciproquement", () => {
    const mots = motsForts(3, 6000);
    const catalogue = [
      descripteur("coupe-a", "coupe", { dureeMs: { min: 300, max: 300 } }),
      descripteur("cam-a", "camera", { dureeMs: { min: 600, max: 600 } }),
    ];
    const poses = distribuerEffets(
      entree({
        dureeMs: 18000,
        mots,
        catalogue,
        permis: ["coupe-a", "cam-a"],
        instants: [
          { tMs: 0, motIndex: MOT_INDEX_INCONNU, force: "coupe" },
          { tMs: 6000, motIndex: MOT_INDEX_INCONNU, force: "accent" },
          { tMs: 12000, motIndex: MOT_INDEX_INCONNU, force: "coupe" },
        ],
      }),
    );
    expect(poses).toEqual([
      { effetId: "coupe-a", debutMs: 0, finMs: 300, motIndex: 0, zone: "cadre" },
      { effetId: "cam-a", debutMs: 6000, finMs: 6600, motIndex: 1, zone: "cadre" },
    ]);
  });

  it("sans effet de coupe au catalogue, les appuis « coupe » restent nus", () => {
    const mots = motsForts(3, 6000);
    const poses = distribuerEffets(
      entree({
        dureeMs: 18000,
        mots,
        instants: [
          { tMs: 0, motIndex: MOT_INDEX_INCONNU, force: "coupe" },
          { tMs: 6000, motIndex: MOT_INDEX_INCONNU, force: "accent" },
        ],
      }),
    );
    expect(poses.map((p) => p.debutMs)).toEqual([6000]);
  });

  it("la zone de la pose suit la portée", () => {
    const mots = motsForts(3, 6000);
    const catalogue = [
      descripteur("coupe-a", "coupe", { dureeMs: { min: 300, max: 300 } }),
      descripteur("calc-a", "calque"),
      descripteur("plein-a", "plein-cadre"),
    ];
    const poses = distribuerEffets(
      entree({
        dureeMs: 18000,
        mots,
        catalogue,
        permis: ["coupe-a", "calc-a", "plein-a"],
        instants: [
          { tMs: 0, motIndex: MOT_INDEX_INCONNU, force: "coupe" },
          { tMs: 6000, motIndex: MOT_INDEX_INCONNU, force: "accent" },
        ],
      }),
    );
    for (const pose of poses) {
      const portee = catalogue.find((d) => d.id === pose.effetId)!.portee;
      expect(pose.zone).toBe(ZONE_PAR_PORTEE[portee]);
    }
    expect(poses.map((p) => p.zone)).toEqual(["cadre", "bas"]);
  });
});

/* --- Permis, état, ratio --------------------------------------------------------------------------------------- */

describe("distributeur — permis, « a-venir » et ratio", () => {
  it("permis vide : aucun effet, même avec un catalogue fourni", () => {
    expect(distribuerEffets(entree({ permis: [] }))).toEqual([]);
  });

  it("un effet hors permis n'est jamais posé", () => {
    const poses = distribuerEffets(entree({ permis: ["cam-b"] }));
    expect(poses.length).toBeGreaterThan(0);
    for (const pose of poses) expect(pose.effetId).toBe("cam-b");
  });

  it("un effet « a-venir » n'est jamais posé", () => {
    const catalogue = [descripteur("cam-a", "camera"), descripteur("cam-b", "camera", { etat: "a-venir" })];
    const poses = distribuerEffets(entree({ catalogue, permis: ["cam-a", "cam-b"] }));
    expect(poses.length).toBeGreaterThan(0);
    for (const pose of poses) expect(pose.effetId).toBe("cam-a");
    expect(
      distribuerEffets(entree({ catalogue: [descripteur("cam-b", "camera", { etat: "a-venir" })], permis: ["cam-b"] })),
    ).toEqual([]);
  });

  it("un effet validé sur un autre ratio n'est jamais posé", () => {
    const catalogue = [
      descripteur("v-916", "camera", { ratios: ["9:16"] }),
      descripteur("h-169", "camera", { ratios: ["16:9"] }),
      descripteur("les-deux", "camera", { ratios: ["9:16", "16:9"] }),
    ];
    const permis = ["v-916", "h-169", "les-deux"];
    const vertical = distribuerEffets(entree({ catalogue, permis, ratio: "9:16" }));
    const horizontal = distribuerEffets(entree({ catalogue, permis, ratio: "16:9" }));
    expect(new Set(vertical.map((p) => p.effetId))).toEqual(new Set(["v-916", "les-deux"]));
    expect(new Set(horizontal.map((p) => p.effetId))).toEqual(new Set(["h-169", "les-deux"]));
    expect(distribuerEffets(entree({ catalogue: [descripteur("v-916", "camera", { ratios: ["9:16"] })], permis: ["v-916"], ratio: "16:9" }))).toEqual([]);
  });

  it("un ratio inconnu ne pose rien", () => {
    expect(distribuerEffets(entree({ ratio: "3:2" as never }))).toEqual([]);
  });

  it("total : une entrée illisible rend [] sans lever", () => {
    const valeurs: readonly unknown[] = [null, undefined, {}, { dureeMs: 0 }, { dureeMs: Number.NaN }, { dureeMs: 60000, permis: [] }];
    for (const valeur of valeurs) {
      expect(() => distribuerEffets(valeur as EntreeDistribution)).not.toThrow();
      expect(distribuerEffets(valeur as EntreeDistribution)).toEqual([]);
    }
    expect(distribuerEffets(entree({ mots: [] }))).toEqual([]);
    expect(distribuerEffets(entree({ instants: [] }))).toEqual([]);
    expect(distribuerEffets(entree({ catalogue: [] }))).toEqual([]);
  });

  it("l'entrée n'est pas modifiée", () => {
    const entreeTest = entree();
    const copie = JSON.parse(JSON.stringify(entreeTest)) as EntreeDistribution;
    distribuerEffets(entreeTest);
    expect(JSON.parse(JSON.stringify(entreeTest))).toEqual(copie);
  });
});

/* --- Densités -------------------------------------------------------------------------------------------------- */

describe("distributeur — densité des effets hors coupe", () => {
  it("dynamique : 1 / 6 s (cible 1 / 6-8 s) — 10 poses sur 60 s", () => {
    const poses = distribuerEffets(entree({ dureeMs: 60000, niveau: "dynamique" }));
    expect(poses.map((p) => p.debutMs)).toEqual([0, 6000, 12000, 18000, 24000, 30000, 36000, 42000, 48000, 54000]);
    for (const ecart of ecarts(poses.map((p) => p.debutMs))) expect(ecart).toBeGreaterThanOrEqual(6000);
  });

  it("standard : 1 / 10 s (cible 1 / 10-12 s) — 6 poses sur 60 s", () => {
    const poses = distribuerEffets(entree({ dureeMs: 60000, niveau: "standard" }));
    expect(poses.map((p) => p.debutMs)).toEqual([0, 10000, 20000, 30000, 40000, 50000]);
  });

  it("sobre : 1 / 20 s — 3 poses sur 60 s", () => {
    const poses = distribuerEffets(entree({ dureeMs: 60000, niveau: "sobre" }));
    expect(poses.map((p) => p.debutMs)).toEqual([0, 20000, 40000]);
  });

  it("« aucun » ne pose rien", () => {
    expect(distribuerEffets(entree({ niveau: "aucun" }))).toEqual([]);
  });

  it("un niveau inconnu retombe sur « standard »", () => {
    expect(distribuerEffets(entree({ niveau: "tres-dynamique" as never })).map((p) => p.debutMs)).toEqual([
      0, 10000, 20000, 30000, 40000, 50000,
    ]);
  });

  it("les appuis « coupe » ne consomment pas la densité des effets hors coupe", () => {
    const mots = motsForts(8, 1000);
    const catalogue = [
      descripteur("coupe-a", "coupe", { dureeMs: { min: 300, max: 300 } }),
      descripteur("cam-a", "camera", { dureeMs: { min: 500, max: 500 } }),
      descripteur("cam-b", "camera", { dureeMs: { min: 500, max: 500 } }),
    ];
    const poses = distribuerEffets(
      entree({
        dureeMs: 8000,
        mots,
        catalogue,
        permis: ["coupe-a", "cam-a", "cam-b"],
        instants: [
          { tMs: 0, motIndex: MOT_INDEX_INCONNU, force: "coupe" },
          { tMs: 1000, motIndex: MOT_INDEX_INCONNU, force: "accent" },
          { tMs: 7000, motIndex: MOT_INDEX_INCONNU, force: "accent" },
        ],
      }),
    );
    // Si la pose de coupe comptait dans la densité, l'accent de 1 s serait écarté (1 s < 6 s).
    expect(poses.map((p) => p.debutMs)).toEqual([0, 1000, 7000]);
    expect(poses[0]!.effetId).toBe("coupe-a");
    expect(new Set(poses.slice(1).map((p) => p.effetId))).toEqual(new Set(["cam-a", "cam-b"]));
  });
});

/* --- Plein-cadre et effets lourds ------------------------------------------------------------------------------ */

describe("distributeur — plein-cadre et effets lourds", () => {
  const PLEIN = [descripteur("plein-a", "plein-cadre", { dureeMs: { min: 500, max: 500 }, motsMax: 8 })];

  it("plein-cadre : 1 / 20 s en dynamique (plus rare que la densité générale)", () => {
    const poses = distribuerEffets(
      entree({ dureeMs: 180000, niveau: "dynamique", catalogue: PLEIN, permis: ["plein-a"] }),
    );
    expect(poses.map((p) => p.debutMs)).toEqual([0, 20000, 40000]);
    for (const ecart of ecarts(poses.map((p) => p.debutMs))) expect(ecart).toBeGreaterThanOrEqual(20000);
  });

  it("plein-cadre : 1 / 30 s en standard et 1 / 60 s en sobre", () => {
    expect(
      distribuerEffets(entree({ dureeMs: 180000, niveau: "standard", catalogue: PLEIN, permis: ["plein-a"] })).map(
        (p) => p.debutMs,
      ),
    ).toEqual([0, 30000, 60000]);
    expect(
      distribuerEffets(entree({ dureeMs: 180000, niveau: "sobre", catalogue: PLEIN, permis: ["plein-a"] })).map(
        (p) => p.debutMs,
      ),
    ).toEqual([0, 60000, 120000]);
  });

  it("budget d'effets lourds : 1 jusqu'à 15 s, 2 jusqu'à 60 s, 3 au-delà", () => {
    expect(budgetLourd(5000)).toBe(1);
    expect(budgetLourd(15000)).toBe(1);
    expect(budgetLourd(15001)).toBe(2);
    expect(budgetLourd(60000)).toBe(2);
    expect(budgetLourd(60001)).toBe(3);
    expect(budgetLourd(180000)).toBe(3);

    const quinze = distribuerEffets(entree({ dureeMs: 15000, catalogue: PLEIN, permis: ["plein-a"] }));
    expect(quinze.map((p) => p.debutMs)).toEqual([0]);
    const soixante = distribuerEffets(entree({ dureeMs: 60000, catalogue: PLEIN, permis: ["plein-a"] }));
    expect(soixante.map((p) => p.debutMs)).toEqual([0, 20000]);
    const centQuatreVingts = distribuerEffets(entree({ dureeMs: 180000, catalogue: PLEIN, permis: ["plein-a"] }));
    expect(centQuatreVingts).toHaveLength(3);
  });

  it("une enveloppe-video compte comme un effet lourd", () => {
    const catalogue = [
      descripteur("env-a", "enveloppe-video", { dureeMs: { min: 500, max: 500 }, motsMax: 8 }),
      descripteur("plein-a", "plein-cadre", { dureeMs: { min: 500, max: 500 }, motsMax: 8 }),
    ];
    const poses = distribuerEffets(entree({ dureeMs: 15000, catalogue, permis: ["env-a", "plein-a"] }));
    expect(poses).toHaveLength(1);
    expect(PORTEES_LOURDES).toContain("enveloppe-video");
  });
});

/* --- Mots forts, même effet, chevauchements -------------------------------------------------------------------- */

describe("distributeur — mots forts, espacement d'un même effet, chevauchements", () => {
  it("un effet qui exige un mot fort ne se pose que sur un mot fort", () => {
    const mots = motsAlternes(6, 6000);
    const catalogue = ["a", "b", "c"].map((suffixe) =>
      descripteur(`fort-${suffixe}`, "camera", { exigeMotFort: true, dureeMs: { min: 500, max: 500 } }),
    );
    const poses = distribuerEffets(
      entree({
        dureeMs: 36000,
        mots,
        catalogue,
        permis: catalogue.map((d) => d.id),
        instants: appuis([0, 6000, 12000, 18000, 24000, 30000]),
      }),
    );
    expect(poses.map((p) => p.debutMs)).toEqual([6000, 18000, 30000]);
    expect(poses.map((p) => p.motIndex)).toEqual([1, 3, 5]);
    expect(poses.map((p) => p.zone)).toEqual(["cadre", "cadre", "cadre"]);
  });

  it("un effet sans exigence se pose sur n'importe quel mot", () => {
    const mots = motsAlternes(6, 6000);
    const poses = distribuerEffets(
      entree({ dureeMs: 36000, mots, instants: appuis([0, 6000, 12000, 18000, 24000, 30000]) }),
    );
    expect(poses.map((p) => p.debutMs)).toEqual([0, 6000, 12000, 18000, 24000, 30000]);
  });

  it(`un même effet ne revient jamais à moins de ${ESPACEMENT_MEME_EFFET_MS / 1000} s`, () => {
    const mots = motsForts(10, 6000);
    const catalogue = [descripteur("cam-a", "camera", { dureeMs: { min: 500, max: 500 } })];
    const poses = distribuerEffets(
      entree({ dureeMs: 60000, mots, catalogue, permis: ["cam-a"], instants: instantsReguliers(60000, 6000) }),
    );
    expect(poses.map((p) => p.debutMs)).toEqual([0, 24000, 48000]);
    for (const ecart of ecarts(poses.map((p) => p.debutMs))) expect(ecart).toBeGreaterThanOrEqual(ESPACEMENT_MEME_EFFET_MS);
  });

  it("jamais deux « calque » en même temps (et les poses longues le prouvent)", () => {
    const mots = motsForts(11, 6000);
    const instants = instantsReguliers(60000, 6000);
    const long = { dureeMs: { min: 8000, max: 8000 }, motsMax: 8 };
    const calques = ["a", "b", "c", "d"].map((suffixe) => descripteur(`calc-${suffixe}`, "calque", long));
    const posesCalque = distribuerEffets(
      entree({ dureeMs: 60000, mots, instants, catalogue: calques, permis: calques.map((d) => d.id) }),
    );
    const posesCadre = distribuerEffets(entree({ dureeMs: 60000, mots, instants }));
    expect(posesCalque.map((p) => p.debutMs)).toEqual([0, 12000, 24000, 36000, 48000]);
    expect(posesCadre).toHaveLength(10);
    for (let i = 0; i < posesCalque.length; i++) {
      for (let j = i + 1; j < posesCalque.length; j++) {
        const a = posesCalque[i]!;
        const b = posesCalque[j]!;
        expect(a.debutMs < b.finMs && b.debutMs < a.finMs).toBe(false);
      }
    }
  });

  it("jamais deux « plein-cadre » en même temps", () => {
    const mots = motsForts(6, 6000);
    const instants = instantsReguliers(30000, 6000);
    const long = { dureeMs: { min: 25000, max: 25000 }, motsMax: 8 };
    const court = { dureeMs: { min: 5000, max: 5000 }, motsMax: 8 };
    const pleins = [descripteur("plein-a", "plein-cadre", long), descripteur("plein-b", "plein-cadre", long)];
    const cadres = ["a", "b", "c", "d"].map((suffixe) => descripteur(`cam-${suffixe}`, "camera", court));
    const posesPlein = distribuerEffets(
      entree({ dureeMs: 30000, mots, instants, catalogue: pleins, permis: ["plein-a", "plein-b"] }),
    );
    const posesCadre = distribuerEffets(
      entree({ dureeMs: 30000, mots, instants, catalogue: cadres, permis: cadres.map((d) => d.id) }),
    );
    // Un plein-cadre de 25 s occupe l'écran : le suivant est écarté, même à 24 s (espacement respecté).
    expect(posesPlein.map((p) => p.debutMs)).toEqual([0]);
    expect(posesPlein[0]!.finMs).toBe(25000);
    expect(posesCadre.map((p) => p.debutMs)).toEqual([0, 6000, 12000, 18000, 24000]);
  });
});

/* --- Déterminisme et graine ------------------------------------------------------------------------------------ */

describe("distributeur — déterminisme et graine", () => {
  it("deux appels identiques rendent le même plan, dans le même ordre", () => {
    const entreeTest = entree({ dureeMs: 180000, ratio: "16:9" });
    const premier = distribuerEffets(entreeTest);
    const second = distribuerEffets(entreeTest);
    expect(second).toEqual(premier);
    expect(JSON.stringify(second)).toBe(JSON.stringify(premier));
    expect(premier.length).toBeGreaterThan(0);
  });

  it("l'ordre des appels ne change rien : la graine suffit", () => {
    const a = entree({ graine: 11 });
    const b = entree({ graine: 22 });
    const premier = distribuerEffets(a);
    const autre = distribuerEffets(b);
    expect(distribuerEffets(a)).toEqual(premier);
    expect(distribuerEffets(b)).toEqual(autre);
    expect(distribuerEffets(a)).toEqual(premier);
  });

  it("la graine change le choix des effets (aucun autre hasard)", () => {
    const catalogue = ["a", "b", "c", "d", "e", "f"].map((id) => descripteur(`cam-${id}`, "camera"));
    const permis = catalogue.map((d) => d.id);
    const plans = new Set<string>();
    for (let graine = 0; graine < 12; graine++) {
      const poses = distribuerEffets(entree({ dureeMs: 180000, catalogue, permis, graine }));
      expect(poses.length).toBeGreaterThan(0);
      plans.add(poses.map((p) => `${p.effetId}@${p.debutMs}`).join(","));
    }
    expect(plans.size).toBeGreaterThan(1);
  });

  it("la durée posée reste dans les bornes du descripteur", () => {
    const catalogue = [descripteur("cam-a", "camera", { dureeMs: { min: 600, max: 1200 } })];
    const poses = distribuerEffets(entree({ dureeMs: 180000, catalogue, permis: ["cam-a"], graine: 3 }));
    expect(poses.length).toBeGreaterThan(0);
    for (const pose of poses) {
      expect(pose.finMs - pose.debutMs).toBeGreaterThanOrEqual(600);
      expect(pose.finMs - pose.debutMs).toBeLessThanOrEqual(1200);
    }
  });
});

/* --- Invariants généraux : 5 s et 180 s, 9:16 et 16:9 ----------------------------------------------------------- */

describe("distributeur — invariants, 5 s et 180 s, 1080×1920 et 1920×1080", () => {
  const CATALOGUE: readonly DescripteurEffet[] = [
    descripteur("coupe-franche", "coupe", { dureeMs: { min: 200, max: 600 }, motsMax: 2 }),
    descripteur("zoom-doux", "camera", { dureeMs: { min: 800, max: 1600 } }),
    descripteur("incrust-bas", "calque", { dureeMs: { min: 1500, max: 3000 }, motsMax: 6 }),
    descripteur("carte-pleine", "plein-cadre", { dureeMs: { min: 1200, max: 2000 }, motsMax: 6 }),
    descripteur("habillage", "enveloppe-video", { dureeMs: { min: 1000, max: 1500 }, motsMax: 6 }),
    descripteur("chiffre-cle", "calque", { exigeMotFort: true, dureeMs: { min: 900, max: 1800 }, motsMax: 4 }),
    descripteur("pas-pret", "camera", { etat: "a-venir" }),
    descripteur("hors-permis", "camera"),
    descripteur("cadre-916", "camera", { ratios: ["9:16"] }),
    descripteur("cadre-169", "camera", { ratios: ["16:9"] }),
  ];
  const PERMIS = CATALOGUE.filter((d) => d.id !== "hors-permis").map((d) => d.id);
  const parId = new Map(CATALOGUE.map((d) => [d.id, d] as const));

  const CAS = [
    { dureeMs: 5000, format: "vertical" as const, ratio: "9:16" as RatioEffet },
    { dureeMs: 5000, format: "horizontal" as const, ratio: "16:9" as RatioEffet },
    { dureeMs: 180000, format: "vertical" as const, ratio: "9:16" as RatioEffet },
    { dureeMs: 180000, format: "horizontal" as const, ratio: "16:9" as RatioEffet },
  ];
  const NIVEAUX_TEST = ["sobre", "standard", "dynamique"] as const;

  for (const cas of CAS) {
    for (const niveau of NIVEAUX_TEST) {
      it(`${cas.dureeMs} ms, ${cas.ratio}, ${niveau} : toutes les règles tiennent ensemble`, () => {
        const mots: MotAppui[] = Array.from({ length: Math.ceil(cas.dureeMs / 500) + 1 }, (_, i) => ({
          mot: i % 3 === 0 ? "facture" : "le",
          debutMs: i * 500,
        }));
        const reference = planifierRythme({
          dureeMs: cas.dureeMs,
          format: cas.format,
          generateur: "facecam",
          niveau,
          motsMs: mots.map((m) => m.debutMs),
        });
        const poses = distribuerEffets({
          instants: depuisPlanificateur(reference),
          mots,
          dureeMs: cas.dureeMs,
          niveau,
          ratio: cas.ratio,
          permis: PERMIS,
          catalogue: CATALOGUE,
          graine: 2027,
        });

        const debutsMots = new Set(mots.map((m) => m.debutMs));
        const densite = DENSITES[niveau]!;
        const horsCoupe: number[] = [];
        let lourds = 0;
        const dernierParEffet = new Map<string, number>();

        for (let i = 0; i < poses.length; i++) {
          const pose = poses[i]!;
          const descripteurPose = parId.get(pose.effetId)!;
          if (i > 0) expect(pose.debutMs).toBeGreaterThanOrEqual(poses[i - 1]!.debutMs);
          expect(pose.effetId).not.toBe("hors-permis");
          expect(pose.effetId).not.toBe("pas-pret");
          expect(descripteurPose.etat).toBe("pret");
          expect(descripteurPose.ratios).toContain(cas.ratio);
          expect(pose.finMs).toBeGreaterThan(pose.debutMs);
          expect(pose.debutMs).toBeGreaterThanOrEqual(0);
          expect(pose.finMs).toBeLessThanOrEqual(cas.dureeMs);
          expect(debutsMots.has(pose.debutMs)).toBe(true);
          expect(mots[pose.motIndex]!.debutMs).toBe(pose.debutMs);
          expect(pose.zone).toBe(ZONE_PAR_PORTEE[descripteurPose.portee]);
          expect(pose.finMs - pose.debutMs).toBeGreaterThanOrEqual(descripteurPose.dureeMs.min);
          expect(pose.finMs - pose.debutMs).toBeLessThanOrEqual(descripteurPose.dureeMs.max);
          if (descripteurPose.exigeMotFort) expect(mots[pose.motIndex]!.mot).toBe("facture");
          const precedent = dernierParEffet.get(pose.effetId);
          if (precedent !== undefined) expect(pose.debutMs - precedent).toBeGreaterThanOrEqual(ESPACEMENT_MEME_EFFET_MS);
          dernierParEffet.set(pose.effetId, pose.debutMs);
          if (descripteurPose.portee !== "coupe") horsCoupe.push(pose.debutMs);
          if (PORTEES_LOURDES.includes(descripteurPose.portee)) lourds += 1;
        }

        for (const ecart of ecarts(horsCoupe)) expect(ecart).toBeGreaterThanOrEqual(densite.espacementMs);
        expect(lourds).toBeLessThanOrEqual(budgetLourd(cas.dureeMs));
        expect(horsCoupe.length).toBeLessThanOrEqual(Math.ceil(cas.dureeMs / densite.espacementMs));

        for (const portee of ["calque", "plein-cadre"] as const) {
          const memes = poses.filter((p) => parId.get(p.effetId)!.portee === portee);
          for (let i = 0; i < memes.length; i++) {
            for (let j = i + 1; j < memes.length; j++) {
              expect(memes[i]!.debutMs < memes[j]!.finMs && memes[j]!.debutMs < memes[i]!.finMs).toBe(false);
            }
          }
        }
      });
    }
  }
});

/* --- Effet court et effet long, dans les deux résolutions ------------------------------------------------------ */

describe("distributeur — effet court (≤ 2 s) et effet long (> 2 s), 1080×1920 et 1920×1080", () => {
  const COURT = descripteur("court", "camera", { dureeMs: { min: 300, max: 2000 } });
  const LONG = descripteur("long", "calque", { dureeMs: { min: 2001, max: 8000 }, motsMax: 12 });

  for (const ratio of ["9:16", "16:9"] as const) {
    it(`${ratio} : les deux se posent, chacun dans ses bornes`, () => {
      const mots = motsForts(31, 1000);
      const poses = distribuerEffets({
        instants: instantsReguliers(30000, 1000),
        mots,
        dureeMs: 30000,
        niveau: "dynamique",
        ratio,
        permis: ["court", "long"],
        catalogue: [COURT, LONG],
        graine: 5,
      });
      const durees = poses.map((p) => p.finMs - p.debutMs);
      expect(durees.some((d) => d <= 2000)).toBe(true);
      expect(durees.some((d) => d > 2000)).toBe(true);
      for (const pose of poses) {
        const d = pose.effetId === "court" ? COURT : LONG;
        expect(pose.finMs - pose.debutMs).toBeGreaterThanOrEqual(d.dureeMs.min);
        expect(pose.finMs - pose.debutMs).toBeLessThanOrEqual(d.dureeMs.max);
      }
    });
  }
});

/* --- Pureté du fichier ----------------------------------------------------------------------------------------- */

describe("distributeur — pureté", () => {
  const source = readFileSync(new URL("../../../src/briques/rythme-video/distributeur.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun Math.random", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:/);
  });

  it("le hasard ne vient que de la graine", () => {
    expect(source).toMatch(/aleaGraine/);
  });

  it("aucun import relatif : les alias `@/` sont seuls employés", () => {
    const imports = source.match(/^import .*$/gm) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const ligne of imports) expect(ligne).not.toMatch(/from "\./);
  });
});
