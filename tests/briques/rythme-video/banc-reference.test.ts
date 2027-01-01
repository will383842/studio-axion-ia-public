/**
 * FICHE 39 — LE CHEF D'ORCHESTRE REPRODUIT LA RÉFÉRENCE.
 *
 * Banc de la vidéo de référence (222,6 s) : on part des mots synthétiques déterministes (`donnees/mots-reference.ts`),
 * on fait parler le planificateur de RYTHME-REFERENCE-v1 sur ces mots, on lit la courbe d'accroche `densiteA`, on
 * distribue les effets par `distribuerEffets`, puis on MESURE le résultat avec `mesurerRythmeNiveau` (fiche 06).
 *
 * Attentes de la fiche :
 *  - dynamique : 24 à 36 coupes/min, plan médian de 1,6 à 2,4 s, première tranche de 30 s ≥ 1,3 × la moyenne ;
 *  - standard : 14 à 22 coupes/min ; sobre : 8 à 12 coupes/min ;
 *  - aucune coupe au milieu d'un mot ;
 *  - les mêmes coupes en 1080×1920 (9:16) et en 1920×1080 (16:9) ;
 *  - durées 5, 30, 60 et 180 s (et 2 s, durée courte) : aucune exception ;
 *  - pour les neuf générateurs, les effets posés sont toujours dans `effetsPermis` ; « neutre » ne pose rien.
 *
 * Les « coupes » mesurées sont les instants d'événement du planificateur : quand il reçoit les mots, chacun est calé
 * EXACTEMENT sur un début de mot, donc aucune coupe ne tombe au milieu d'un mot. Rien n'est modifié côté code.
 */
import { describe, expect, it } from "vitest";
import { mesurerRythmeNiveau, TOLERANCES_NIVEAU } from "@/briques/composition/rythme-mesure-niveaux";
import { densiteA } from "@/briques/rythme-video/courbe-accroche";
import {
  depuisPlanificateur,
  distribuerEffets,
  type MotAppui,
} from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import {
  effetsPermis,
  GENERATEURS_EFFETS,
  niveauParDefaut as niveauEffetsParDefaut,
} from "@/briques/rythme-video/effets/par-generateur";
import {
  planifierRythme,
  type FormatRythme,
  type NiveauRythme,
  type SortieRythme,
} from "@/briques/rythme-video";
import {
  DUREE_REFERENCE_MS,
  DUREE_REFERENCE_S,
  MOTS_REFERENCE,
  tronquer,
  type MotReference,
} from "./donnees/mots-reference";

/* --- Outils du banc -------------------------------------------------------------------------------------------- */

const NIVEAUX: readonly NiveauRythme[] = ["sobre", "standard", "dynamique"];
const FORMATS: readonly FormatRythme[] = ["vertical", "horizontal"];

/** Les débuts de mot, tels que le planificateur les attend (`motsMs`). */
const debuts = (mots: readonly MotReference[]): number[] => mots.map((m) => m.debutMs);

/** Les mots, tels que le distributeur les attend (`MotAppui`). */
const appuis = (mots: readonly MotReference[]): MotAppui[] => mots.map((m) => ({ mot: m.mot, debutMs: m.debutMs }));

/** Tout mot dont l'intervalle `[debut, fin)` contient strictement `tMs`. */
const motQuiContient = (mots: readonly MotReference[], tMs: number): MotReference | undefined =>
  mots.find((m) => m.debutMs < tMs && tMs < m.finMs);

/** La sortie du planificateur, calée sur les mots de la référence tronquée à `dureeS`. */
function planifier(dureeS: number, format: FormatRythme, niveau: NiveauRythme): SortieRythme {
  const dureeMs = dureeS * 1000;
  return planifierRythme({
    dureeMs,
    format,
    generateur: "facecam",
    niveau,
    motsMs: debuts(tronquer(dureeS)),
  });
}

/** Les instants de coupe du montage : un par événement du planificateur. */
const coupesDe = (sortie: SortieRythme): number[] => sortie.evenements.map((e) => e.tMs);

/** Intégrale de `densiteA` sur [0, dureeMs] : le nombre de coupes visé par la courbe de référence. */
function coupesVisees(dureeMs: number, niveau: NiveauRythme): number {
  const pasMs = 10;
  let aire = 0;
  let precedent = densiteA(0, dureeMs, niveau);
  for (let debut = 0; debut < dureeMs; debut += pasMs) {
    const fin = Math.min(dureeMs, debut + pasMs);
    const densite = densiteA(fin, dureeMs, niveau);
    aire += ((precedent + densite) / 2) * ((fin - debut) / 60000);
    precedent = densite;
  }
  return aire;
}

/** mesureRythmeNiveau sur la vidéo de référence d'un niveau, en vertical (les coupes ne dépendent pas du cadre). */
function mesurerReference(niveau: NiveauRythme) {
  const sortie = planifier(DUREE_REFERENCE_S, "vertical", niveau);
  const coupes = coupesDe(sortie);
  return { sortie, coupes, mesure: mesurerRythmeNiveau(coupes, DUREE_REFERENCE_MS, niveau) };
}

/* --- Les mots de référence ------------------------------------------------------------------------------------- */

describe("mots de référence — flux synthétique déterministe", () => {
  it("222,6 s de mots, environ 2,6 mots/s, débuts croissants et fin exacte", () => {
    expect(DUREE_REFERENCE_MS).toBe(222600);
    expect(DUREE_REFERENCE_S).toBe(222.6);
    expect(MOTS_REFERENCE.length).toBeGreaterThan(400);

    const motsParSeconde = MOTS_REFERENCE.length / DUREE_REFERENCE_S;
    expect(motsParSeconde).toBeGreaterThanOrEqual(2.3);
    expect(motsParSeconde).toBeLessThanOrEqual(2.9);

    for (let i = 1; i < MOTS_REFERENCE.length; i++) {
      const mot = MOTS_REFERENCE[i]!;
      const precedent = MOTS_REFERENCE[i - 1]!;
      expect(mot.debutMs).toBeGreaterThan(precedent.debutMs);
      expect(mot.debutMs).toBeGreaterThanOrEqual(precedent.finMs);
      expect(mot.dureeMs).toBeGreaterThan(0);
      expect(mot.finMs).toBe(mot.debutMs + mot.dureeMs);
    }
    expect(MOTS_REFERENCE[0]!.debutMs).toBe(0);
    expect(MOTS_REFERENCE[MOTS_REFERENCE.length - 1]!.finMs).toBe(DUREE_REFERENCE_MS);
  });

  it("phrases de 6 à 14 mots et silences de 150 à 400 ms entre deux phrases", () => {
    const parPhrase = new Map<number, MotReference[]>();
    for (const mot of MOTS_REFERENCE) {
      const liste = parPhrase.get(mot.phrase) ?? [];
      liste.push(mot);
      parPhrase.set(mot.phrase, liste);
    }
    expect(parPhrase.size).toBeGreaterThan(10);

    for (const [phrase, mots] of parPhrase) {
      // La dernière phrase peut être interrompue par la fin de la vidéo : elle seule a le droit d'être plus courte.
      const derniere = phrase === Math.max(...parPhrase.keys());
      if (!derniere) {
        expect(mots.length, `phrase ${phrase}`).toBeGreaterThanOrEqual(6);
        expect(mots.length, `phrase ${phrase}`).toBeLessThanOrEqual(14);
      }
    }

    for (let i = 1; i < MOTS_REFERENCE.length; i++) {
      const mot = MOTS_REFERENCE[i]!;
      const precedent = MOTS_REFERENCE[i - 1]!;
      if (mot.phrase === precedent.phrase) continue;
      const silenceMs = mot.debutMs - precedent.finMs;
      expect(silenceMs, `silence avant la phrase ${mot.phrase}`).toBeGreaterThanOrEqual(150);
      expect(silenceMs, `silence avant la phrase ${mot.phrase}`).toBeLessThanOrEqual(400);
    }
  });

  it("le lexique contient des mots forts que le distributeur peut reconnaître", () => {
    const forts = new Set(
      MOTS_REFERENCE.filter((m) =>
        ["argent", "client", "devis", "resultat", "facture", "temps", "formation", "chiffres", "gratuit"].includes(
          m.mot.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(),
        ),
      ).map((m) => m.mot),
    );
    expect(forts.size).toBeGreaterThanOrEqual(5);
  });

  it("tronquer : mots commencés avant la durée, sans exception", () => {
    for (const dureeS of [2, 5, 30, 60, 180, DUREE_REFERENCE_S]) {
      const mots = tronquer(dureeS);
      expect(mots.length, `${dureeS} s`).toBeGreaterThan(0);
      for (const mot of mots) expect(mot.debutMs, `${dureeS} s`).toBeLessThan(dureeS * 1000);
    }
    expect(tronquer(DUREE_REFERENCE_S)).toHaveLength(MOTS_REFERENCE.length);
    for (const invalide of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => tronquer(invalide)).not.toThrow();
      expect(tronquer(invalide)).toEqual([]);
    }
  });

  it("déterministe : deux lectures rendent exactement le même flux", () => {
    expect(tronquer(30)).toEqual(tronquer(30));
    expect(MOTS_REFERENCE[42]).toEqual(MOTS_REFERENCE[42]);
  });
});

/* --- Le rythme de la référence --------------------------------------------------------------------------------- */

describe("le chef d'orchestre reproduit la référence", () => {
  it("dynamique : 24 à 36 coupes/min, plan médian de 1,6 à 2,4 s, première tranche ≥ 1,3 × la moyenne", () => {
    const { coupes, mesure } = mesurerReference("dynamique");
    const tolerance = TOLERANCES_NIVEAU.dynamique;

    expect(coupes.length).toBeGreaterThan(0);
    expect(mesure.coupesParMinute).toBeGreaterThanOrEqual(tolerance.coupesParMinuteMin);
    expect(mesure.coupesParMinute).toBeLessThanOrEqual(tolerance.coupesParMinuteMax);
    expect(mesure.planMedianS).toBeGreaterThanOrEqual(tolerance.planMedianSMin);
    expect(mesure.planMedianS).toBeLessThanOrEqual(tolerance.planMedianSMax);

    expect(mesure.parTranche30s.length).toBeGreaterThan(1);
    const moyenne = coupes.length / mesure.parTranche30s.length;
    expect(mesure.parTranche30s[0]).toBeGreaterThanOrEqual(1.3 * moyenne);
  });

  it("standard : 14 à 22 coupes/min", () => {
    const { mesure } = mesurerReference("standard");
    expect(mesure.coupesParMinute).toBeGreaterThanOrEqual(TOLERANCES_NIVEAU.standard.coupesParMinuteMin);
    expect(mesure.coupesParMinute).toBeLessThanOrEqual(TOLERANCES_NIVEAU.standard.coupesParMinuteMax);
  });

  it("sobre : 8 à 12 coupes/min", () => {
    const { mesure } = mesurerReference("sobre");
    expect(mesure.coupesParMinute).toBeGreaterThanOrEqual(TOLERANCES_NIVEAU.sobre.coupesParMinuteMin);
    expect(mesure.coupesParMinute).toBeLessThanOrEqual(TOLERANCES_NIVEAU.sobre.coupesParMinuteMax);
  });

  it("densiteA : accroche à 1,35 × le corps sur une vidéo longue, dernier tiers à 0,8 ×", () => {
    expect(densiteA(0, DUREE_REFERENCE_MS, "dynamique")).toBeCloseTo(40.5, 6);
    expect(densiteA(60000, DUREE_REFERENCE_MS, "dynamique")).toBeCloseTo(30, 6);
    expect(densiteA(200000, DUREE_REFERENCE_MS, "dynamique")).toBeCloseTo(24, 6);

    // Le total mesuré suit l'intégrale de la courbe de référence à 15 % près (référence : 114 coupes).
    const visees = coupesVisees(DUREE_REFERENCE_MS, "dynamique");
    const { coupes } = mesurerReference("dynamique");
    expect(coupes.length).toBeGreaterThanOrEqual(visees * 0.85);
    expect(coupes.length).toBeLessThanOrEqual(visees * 1.15);
  });

  it("aucune coupe au milieu d'un mot, à tous les niveaux et dans les deux cadres", () => {
    const mots = tronquer(DUREE_REFERENCE_S);
    const debutsConnus = new Set(mots.map((m) => m.debutMs));
    for (const niveau of NIVEAUX) {
      const duVertical = coupesDe(planifier(DUREE_REFERENCE_S, "vertical", niveau));
      const duHorizontal = coupesDe(planifier(DUREE_REFERENCE_S, "horizontal", niveau));
      for (const coupe of [...duVertical, ...duHorizontal]) {
        expect(debutsConnus.has(coupe), `${niveau} · ${coupe} ms`).toBe(true);
        expect(motQuiContient(mots, coupe), `${niveau} · ${coupe} ms`).toBeUndefined();
      }
    }
  });

  it("les mêmes coupes en 1080×1920 (9:16) et en 1920×1080 (16:9)", () => {
    for (const niveau of NIVEAUX) {
      for (const dureeS of [2, 5, 30, 60, 180, DUREE_REFERENCE_S]) {
        const vertical = planifier(dureeS, "vertical", niveau);
        const horizontal = planifier(dureeS, "horizontal", niveau);
        expect(coupesDe(vertical), `${dureeS} s · ${niveau}`).toEqual(coupesDe(horizontal));
        expect(vertical.plans, `${dureeS} s · ${niveau}`).toEqual(horizontal.plans);
      }
    }
  });

  it("durées 5, 30, 60, 180 s (et 2 s) : aucune exception, coupes finies et bornées", () => {
    for (const dureeS of [2, 5, 30, 60, 180]) {
      const dureeMs = dureeS * 1000;
      for (const format of FORMATS) {
        for (const niveau of NIVEAUX) {
          const faire = () => planifier(dureeS, format, niveau);
          expect(faire, `${dureeS} s · ${format} · ${niveau}`).not.toThrow();
          const sortie = faire();
          const coupes = coupesDe(sortie);
          expect([...coupes].sort((a, b) => a - b), `${dureeS} s · ${niveau}`).toEqual(coupes);
          for (const coupe of coupes) {
            expect(Number.isFinite(coupe)).toBe(true);
            expect(coupe).toBeGreaterThanOrEqual(0);
            expect(coupe).toBeLessThanOrEqual(dureeMs);
          }
        }
      }
    }
  });
});

/* --- Les neuf générateurs -------------------------------------------------------------------------------------- */

describe("les neuf générateurs : poses ⊆ effetsPermis, neutre ne pose rien", () => {
  const DUREES = [2, DUREE_REFERENCE_S] as const;
  const RATIOS = ["9:16", "16:9"] as const;

  for (const generateur of GENERATEURS_EFFETS) {
    for (const ratio of RATIOS) {
      for (const dureeS of DUREES) {
        it(`${generateur} · ${ratio} · ${dureeS} s : chaque pose est permise`, () => {
          const dureeMs = dureeS * 1000;
          const niveauEffets = niveauEffetsParDefaut(generateur);
          const niveauPlan: NiveauRythme = niveauEffets === "aucun" ? "sobre" : niveauEffets;
          const format: FormatRythme = ratio === "16:9" ? "horizontal" : "vertical";
          const mots = tronquer(dureeS);
          const sortie = planifierRythme({
            dureeMs,
            format,
            generateur,
            niveau: niveauPlan,
            motsMs: debuts(mots),
          });
          const permis = effetsPermis(generateur, niveauEffets);

          const poses = distribuerEffets({
            instants: depuisPlanificateur(sortie),
            mots: appuis(mots),
            dureeMs,
            niveau: niveauEffets,
            ratio,
            permis,
            catalogue: CATALOGUE_EFFETS_RYTHME,
            graine: 39,
          });

          for (const pose of poses) {
            expect(permis, `${generateur} · ${ratio} · ${pose.effetId}`).toContain(pose.effetId);
            expect(pose.debutMs).toBeGreaterThanOrEqual(0);
            expect(pose.finMs).toBeGreaterThan(pose.debutMs);
            expect(pose.finMs).toBeLessThanOrEqual(dureeMs);
          }

          if (generateur === "neutre") {
            expect(permis).toEqual([]);
            expect(poses).toEqual([]);
          }
        });
      }
    }
  }

  it("les générateurs filmés qui permettent « etape-fond-flou » posent au moins un effet sur la référence", () => {
    // X-16 : la face caméra ne permet plus « etape-fond-flou » (fond jamais modifié).
    expect(effetsPermis("facecam", "dynamique")).not.toContain("etape-fond-flou");
    for (const generateur of ["demo-facecam", "avocat"] as const) {
      const niveauEffets = niveauEffetsParDefaut(generateur);
      const niveauPlan: NiveauRythme = niveauEffets === "aucun" ? "sobre" : niveauEffets;
      const mots = tronquer(DUREE_REFERENCE_S);
      const sortie = planifierRythme({
        dureeMs: DUREE_REFERENCE_MS,
        format: "vertical",
        generateur,
        niveau: niveauPlan,
        motsMs: debuts(mots),
      });
      const poses = distribuerEffets({
        instants: depuisPlanificateur(sortie),
        mots: appuis(mots),
        dureeMs: DUREE_REFERENCE_MS,
        niveau: niveauEffets,
        ratio: "9:16",
        permis: effetsPermis(generateur, niveauEffets),
        catalogue: CATALOGUE_EFFETS_RYTHME,
        graine: 39,
      });
      expect(poses.length, generateur).toBeGreaterThan(0);
    }
  });

  it("déterministe : deux distributions identiques rendent le même plan", () => {
    const mots = tronquer(DUREE_REFERENCE_S);
    const sortie = planifierRythme({
      dureeMs: DUREE_REFERENCE_MS,
      format: "horizontal",
      generateur: "facecam",
      niveau: "standard",
      motsMs: debuts(mots),
    });
    const entree = {
      instants: depuisPlanificateur(sortie),
      mots: appuis(mots),
      dureeMs: DUREE_REFERENCE_MS,
      niveau: "standard" as const,
      ratio: "16:9" as const,
      permis: effetsPermis("facecam", "standard"),
      catalogue: CATALOGUE_EFFETS_RYTHME,
      graine: 39,
    };
    expect(distribuerEffets(entree)).toEqual(distribuerEffets(entree));
  });
});
