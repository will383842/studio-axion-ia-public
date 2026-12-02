/**
 * FICHE 31 — brancher `rythmeVideo.demo-facecam` : poses d'effets du distributeur, jamais sur la bulle visage ni sur
 * l'écran filmé.
 *
 * ÉTEINT (le défaut) : aucune pose, quel que soit le format ou la durée — la sortie d'avant la fiche. ALLUMÉ : le cran
 * du dosage pilote le niveau ; les poses viennent de `effetsPermis("demo-facecam", niveau)` (jamais un effet de famille
 * V) et leur boîte ne recouvre jamais la bulle visage ni l'écran filmé, en 1080×1920 (9:16) comme en 1920×1080 (16:9),
 * durée courte (2 s) et longue (30 s).
 *
 * Les deux obstacles sont les rectangles de `mise-en-page.ts` : la bulle visage et l'écran filmé. Ils couvrent le cadre
 * à eux deux (moitié / moitié), donc aucune portée à boîte n'a de place libre dans cette démo : la pose est gardée, sa
 * boîte est nulle, et rien ne se dessine par-dessus l'écran ni le visage.
 *
 * Les tests injectent la lecture : aucun dépôt, aucun service. Deux appels identiques rendent le même résultat.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import type { PorteeEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { placer, PORTEES_SANS_RECTANGLE, type Rectangle } from "@/briques/rythme-video/placement";
import { miseEnPageDemo, TAILLES_DEMO, type RatioDemo } from "@/moteurs/montage-demo-facecam/mise-en-page";
import { boiteDeLaPortee, effetsPermisDemoFacecam, obstaclesDeLaDemo, rythmeDemoFacecam, type DependancesRythmeDemoFacecam, type PoseDemo } from "@/moteurs/montage-demo-facecam/rythme";

/** Les deux formats du plan : 1080×1920 (9:16) et 1920×1080 (16:9). */
const CAS: readonly { ratio: RatioEffet; largeur: number; hauteur: number }[] = [
  { ratio: "9:16", largeur: 1080, hauteur: 1920 },
  { ratio: "16:9", largeur: 1920, hauteur: 1080 },
];

/** Durées du plan : courte (≤ 2 s) et longue. */
const DUREES = [2, 30];

/** Les trois crans ouverts du dosage (le quatrième, « aucun », ne pose rien). */
const CRANS: readonly DosageMotion[] = ["sobre", "equilibre", "dynamique"];

/** Commande réduite à ce que le rythme consulte, avec un cran de dosage explicite. */
const commande = (cran: DosageMotion): Pick<CommandeFabrication, "dosageMotion"> => ({ dosageMotion: { cran, choisiPar: "video" } });

/** Mots réguliers (un toutes les 0,5 s), tous forts (« facture », « devis ») : un effet qui exige un mot fort a de quoi se poser. */
const motsDe = (dureeSec: number): MotHorodate[] =>
  Array.from({ length: Math.ceil(dureeSec / 0.5) + 1 }, (_, i) => ({ mot: i % 2 === 0 ? "facture" : "devis", debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));

/** Lecture éteinte / allumée, sans dépôt. */
const lire = (valeur: { niveau?: string } | null): DependancesRythmeDemoFacecam => ({ lire: async () => valeur });

/** Recouvrement strict : deux rectangles qui se touchent bord à bord ne se recouvrent pas. */
const seRecouvrent = (a: Rectangle, b: Rectangle): boolean =>
  a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;

/** Famille d'un effet du catalogue, ou `undefined` si l'id est inconnu. */
const familleDe = (id: string) => CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id)?.famille;

/** Les poses d'une lecture allumée, pour un format, une durée et un cran donnés. */
const poses = async (ratio: RatioEffet, duree: number, cran: DosageMotion, valeur: { niveau?: string } | null = {}): Promise<PoseDemo[]> =>
  (await rythmeDemoFacecam(commande(cran), motsDe(duree), duree, ratio, lire(valeur))).poses;

describe("rythmeDemoFacecam — réglage éteint : la sortie d'avant la fiche, à l'identique", () => {
  for (const { ratio } of CAS) {
    for (const duree of DUREES) {
      it(`${ratio}, ${duree} s : aucune pose`, async () => {
        expect(await rythmeDemoFacecam(commande("dynamique"), motsDe(duree), duree, ratio, lire(null))).toEqual({ poses: [] });
      });
    }
  }

  it("le réglage est lu sur le générateur « demo-facecam », jamais sur une autre clé", async () => {
    const lus: string[] = [];
    const deps: DependancesRythmeDemoFacecam = {
      lire: async (generateur) => {
        lus.push(generateur);
        return null;
      },
    };
    await rythmeDemoFacecam(commande("dynamique"), motsDe(30), 30, "9:16", deps);
    expect(lus).toEqual(["demo-facecam"]);
  });

  it("une durée illisible ou nulle ne pose rien, même réglage allumé", async () => {
    for (const duree of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect((await rythmeDemoFacecam(commande("dynamique"), motsDe(2), duree, "9:16", lire({}))).poses).toEqual([]);
    }
  });
});

describe("rythmeDemoFacecam — réglage allumé : poses hors bulle visage et hors écran filmé", () => {
  for (const { ratio } of CAS) {
    for (const duree of DUREES) {
      for (const cran of CRANS) {
        it(`${ratio}, ${duree} s, ${cran} : aucune boîte ne recouvre la bulle ni l'écran`, async () => {
          const obstacles = obstaclesDeLaDemo(ratio);
          expect(obstacles).not.toBeNull();
          for (const pose of await poses(ratio, duree, cran)) {
            if (pose.boite === null) continue;
            expect(seRecouvrent(pose.boite, obstacles!.bulle)).toBe(false);
            expect(seRecouvrent(pose.boite, obstacles!.ecran)).toBe(false);
          }
        });
      }
    }
  }

  it("standard, 30 s : les poses existent et viennent des effets permis pour la démo", async () => {
    for (const { ratio } of CAS) {
      const liste = await poses(ratio, 30, "equilibre");
      expect(liste.length).toBeGreaterThan(0);
      const permis = effetsPermis("demo-facecam", "standard");
      for (const pose of liste) {
        expect(permis).toContain(pose.effetId);
        expect(pose.debutMs).toBeGreaterThanOrEqual(0);
        expect(pose.finMs).toBeLessThanOrEqual(30000);
        expect(pose.finMs).toBeGreaterThan(pose.debutMs);
        expect(pose.motIndex).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("aucun effet de famille V, à aucun cran ni format", async () => {
    for (const { ratio } of CAS) {
      for (const cran of CRANS) {
        for (const pose of await poses(ratio, 30, cran)) expect(familleDe(pose.effetId)).not.toBe("V");
      }
    }
  });

  it("les effets de famille V ouverts par la matrice sont écartés de la liste permise", () => {
    const matrice = effetsPermis("demo-facecam", "dynamique");
    const interdits = matrice.filter((id) => familleDe(id) === "V");
    expect(interdits.length).toBeGreaterThan(0); // la matrice B.3 les ouvre : c'est bien le module qui les écarte
    const permis = effetsPermisDemoFacecam("dynamique");
    for (const id of interdits) expect(permis).not.toContain(id);
    expect(permis).toEqual(matrice.filter((id) => familleDe(id) !== "V"));
  });

  it("la liste permise suit la matrice du générateur, cran par cran", () => {
    expect(effetsPermisDemoFacecam("aucun")).toEqual([]);
    for (const niveau of ["sobre", "standard", "dynamique"] as const) {
      expect(effetsPermisDemoFacecam(niveau)).toEqual(effetsPermis("demo-facecam", niveau).filter((id) => familleDe(id) !== "V"));
    }
    expect(effetsPermisDemoFacecam("inconnu" as never)).toEqual([]);
  });

  it("le cran « aucun » ne pose rien", async () => {
    for (const { ratio } of CAS) expect(await poses(ratio, 30, "aucun")).toEqual([]);
  });

  it("deux appels identiques rendent le même plan (graine fixe, aucune horloge)", async () => {
    for (const { ratio } of CAS) {
      expect(await poses(ratio, 30, "dynamique")).toEqual(await poses(ratio, 30, "dynamique"));
    }
  });

  it("le niveau lu en base ne remplace pas le cran du dosage (même schéma que le face caméra)", async () => {
    expect(await poses("9:16", 30, "equilibre", { niveau: "dynamique" })).toEqual(await poses("9:16", 30, "equilibre", {}));
  });
});

describe("placement — les deux rectangles de la démo sont les obstacles", () => {
  it("9:16 : l'écran filmé est la moitié haute, la bulle visage la moitié basse", () => {
    const o = obstaclesDeLaDemo("9:16")!;
    expect([o.ecran, o.bulle]).toEqual([{ x: 0, y: 0, largeur: 100, hauteur: 50 }, { x: 0, y: 50, largeur: 100, hauteur: 50 }]);
    // Centre de la bande des sous-titres, pris dans la mise en page elle-même (pixels → % de la hauteur).
    const m = miseEnPageDemo("9:16");
    expect(o.sousTitresCentrePct).toBeCloseTo(((m.sousTitres.y + m.sousTitres.hauteur / 2) / m.hauteur) * 100, 9);
  });

  it("16:9 : l'écran filmé est la moitié gauche, la bulle visage la moitié droite", () => {
    const o = obstaclesDeLaDemo("16:9")!;
    expect([o.ecran, o.bulle]).toEqual([{ x: 0, y: 0, largeur: 50, hauteur: 100 }, { x: 50, y: 0, largeur: 50, hauteur: 100 }]);
  });

  it("les deux rectangles viennent bien des pixels de la mise en page, dans les deux formats", () => {
    const attendu = (r: { x: number; y: number; largeur: number; hauteur: number }, largeur: number, hauteur: number): Rectangle => ({
      x: (r.x / largeur) * 100,
      y: (r.y / hauteur) * 100,
      largeur: (r.largeur / largeur) * 100,
      hauteur: (r.hauteur / hauteur) * 100,
    });
    for (const { ratio, largeur, hauteur } of CAS) {
      const m = miseEnPageDemo(ratio as RatioDemo);
      expect([m.largeur, m.hauteur]).toEqual([largeur, hauteur]);
      const { ecran, bulle } = obstaclesDeLaDemo(ratio)!;
      expect(ecran).toEqual(attendu(m.ecran, largeur, hauteur));
      expect(bulle).toEqual(attendu(m.facecam, largeur, hauteur));
    }
  });

  it("l'écran filmé est bien un obstacle : la boîte que la fiche 04 rend le recouvre, donc elle est refusée", () => {
    for (const { ratio } of CAS) {
      const { bulle, ecran } = obstaclesDeLaDemo(ratio)!;
      const sansEcran = placer("calque", ratio, { visage: bulle });
      expect(sansEcran).not.toBeNull();
      expect(seRecouvrent(sansEcran as Rectangle, ecran)).toBe(true);
      expect(boiteDeLaPortee("calque", ratio)).toBeNull();
    }
  });

  it("les deux moitiés couvrent le cadre : aucune portée à boîte n'a de place libre, dans les deux formats", () => {
    const PORTEES: readonly PorteeEffet[] = ["coupe", "camera", "calque", "plein-cadre", "enveloppe-video"];
    for (const { ratio } of CAS) {
      const { bulle, ecran } = obstaclesDeLaDemo(ratio)!;
      expect(bulle.largeur * bulle.hauteur + ecran.largeur * ecran.hauteur).toBe(10000); // le cadre entier, sans trou
      for (const portee of PORTEES) expect(boiteDeLaPortee(portee, ratio)).toBeNull();
    }
  });

  it("« coupe » et « caméra » ne dessinent aucune boîte : elles vivent à la coupe ou dans le cadre", () => {
    for (const portee of PORTEES_SANS_RECTANGLE) expect(boiteDeLaPortee(portee, "9:16")).toBeNull();
  });

  it("un ratio ou une portée inconnus rendent null, jamais une exception", () => {
    expect(obstaclesDeLaDemo("3:4" as RatioEffet)).toBeNull();
    expect(boiteDeLaPortee("calque", "3:4" as RatioEffet)).toBeNull();
    expect(boiteDeLaPortee("inconnue" as PorteeEffet, "9:16")).toBeNull();
    expect(boiteDeLaPortee(undefined as unknown as PorteeEffet, undefined as unknown as RatioEffet)).toBeNull();
  });

  it("les quatre ratios de la démo ont leurs deux obstacles", () => {
    for (const ratio of ["4:5", "9:16", "1:1", "16:9"] as const) {
      expect(Object.hasOwn(TAILLES_DEMO, ratio)).toBe(true);
      expect(obstaclesDeLaDemo(ratio)).not.toBeNull();
    }
  });
});

describe("pureté du fichier", () => {
  const source = readFileSync(new URL("../../src/moteurs/montage-demo-facecam/rythme.ts", import.meta.url), "utf8");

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
});
