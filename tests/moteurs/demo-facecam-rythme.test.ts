/**
 * FICHE 31 — brancher `rythmeVideo.demo-facecam` : les poses du distributeur, hors bulle visage et hors écran filmé.
 *
 * ÉTEINT (le défaut) : la sortie est EXACTEMENT celle d'avant la fiche — aucune pose — quel que soit le format ou la
 * durée. ALLUMÉ : le cran du dosage donne le niveau, et AUCUNE pose ne recouvre la bulle visage ni l'écran filmé, en
 * 1080×1920 (9:16) comme en 1920×1080 (16:9), durée courte (2 s) et longue (30 s).
 *
 * Les deux moitiés de la démo couvrent tout le cadre : la règle de placement est donc vérifiée sur TOUT le catalogue
 * permis (aucun effet à boîte ne peut se poser), pas seulement sur les poses du jour.
 *
 * Les tests injectent la lecture : aucun dépôt, aucun service. Deux appels identiques rendent le même résultat.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { niveauDepuisDosage } from "@/briques/rythme-video/correspondances";
import { distribuerEffets } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PorteeEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { placer, PORTEES_SANS_RECTANGLE, type Rectangle } from "@/briques/rythme-video/placement";
import { miseEnPageDemo, TAILLES_DEMO } from "@/moteurs/montage-demo-facecam/mise-en-page";
import {
  effetsPlaceablesDemo,
  obstaclesDemo,
  rythmeDemoFacecam,
  type DependancesRythmeDemoFacecam,
} from "@/moteurs/montage-demo-facecam/rythme";

const CAS: { ratio: RatioEffet; largeur: number; hauteur: number }[] = [
  { ratio: "9:16", largeur: 1080, hauteur: 1920 },
  { ratio: "16:9", largeur: 1920, hauteur: 1080 },
];

/** Durées du montage : courte (≤ 2 s) et longue. */
const DUREES = [2, 30];

/** Les quatre niveaux du dosage, du plus calme au plus dense. */
const NIVEAUX: DosageMotion[] = ["aucun", "sobre", "equilibre", "dynamique"];

/** Commande réduite à ce que le rythme consulte, avec un cran de dosage explicite. */
const commande = (cran: DosageMotion): Pick<CommandeFabrication, "dosageMotion"> => ({
  dosageMotion: { cran, choisiPar: "video" },
});

/** Mots réguliers (un toutes les 0,5 s) ; un mot sur trois est fort. */
const motsDe = (dureeSec: number): MotHorodate[] =>
  Array.from({ length: Math.ceil(dureeSec / 0.5) + 1 }, (_, i) => ({
    mot: i % 3 === 0 ? "facture" : "le",
    debutSec: i * 0.5,
    finSec: i * 0.5 + 0.4,
  }));

/** Lecture éteinte / allumée, sans dépôt. */
const lire = (valeur: { niveau?: string } | null): DependancesRythmeDemoFacecam => ({ lire: async () => valeur });

/** Recouvrement STRICT (deux rectangles qui se touchent bord à bord ne se recouvrent pas). */
const seRecouvre = (a: Rectangle, b: Rectangle): boolean =>
  a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;

/** La portée d'un effet du catalogue (le placement ne dépend que d'elle). */
const porteeDe = (effetId: string): PorteeEffet => CATALOGUE_EFFETS_RYTHME.find((d) => d.id === effetId)!.portee;

/** Boîte qu'un effet occuperait dans ce format, ou `null` quand sa portée n'a pas de boîte (coupe, camera). */
const boiteDe = (effetId: string, ratio: RatioEffet): Rectangle | null =>
  placer(porteeDe(effetId), ratio, { visage: obstaclesDemo(ratio).bulle });

/** Un effet recouvre-t-il la bulle visage ou l'écran filmé dans ce format ? */
function recouvreUnObstacle(effetId: string, ratio: RatioEffet): boolean {
  const boite = boiteDe(effetId, ratio);
  if (boite === null) return false;
  const { bulle, ecran } = obstaclesDemo(ratio);
  return seRecouvre(boite, bulle) || seRecouvre(boite, ecran);
}

describe("rythmeDemoFacecam — réglage éteint : la sortie d'avant la fiche, à l'identique", () => {
  for (const { ratio } of CAS) {
    for (const duree of DUREES) {
      for (const cran of NIVEAUX) {
        it(`${ratio}, ${duree} s, ${cran} : aucune pose`, async () => {
          const r = await rythmeDemoFacecam(commande(cran), motsDe(duree), duree, ratio, lire(null));
          expect(r).toEqual({ poses: [] });
        });
      }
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
    await rythmeDemoFacecam(commande("dynamique"), motsDe(2), 2, "9:16", deps);
    expect(lus).toEqual(["demo-facecam"]);
  });
});

describe("rythmeDemoFacecam — réglage allumé : jamais sur la bulle visage ni sur l'écran filmé", () => {
  for (const { ratio } of CAS) {
    for (const duree of DUREES) {
      it(`${ratio}, ${duree} s, standard : chaque pose est hors bulle et hors écran`, async () => {
        const { poses } = await rythmeDemoFacecam(commande("equilibre"), motsDe(duree), duree, ratio, lire({}));
        const { bulle, ecran } = obstaclesDemo(ratio);
        for (const pose of poses) {
          expect(pose.debutMs).toBeGreaterThanOrEqual(0);
          expect(pose.finMs).toBeLessThanOrEqual(duree * 1000);
          expect(pose.finMs).toBeGreaterThan(pose.debutMs);
          const boite = boiteDe(pose.effetId, ratio);
          // Sans boîte (« coupe », « camera ») : la pose vit à la coupe ou dans le cadre, elle ne recouvre rien.
          if (boite === null) continue;
          expect(seRecouvre(boite, bulle), `${pose.effetId} sur la bulle`).toBe(false);
          expect(seRecouvre(boite, ecran), `${pose.effetId} sur l'écran`).toBe(false);
        }
      });
    }
  }

  it("les poses ne retiennent que les ids posables pour demo-facecam au niveau courant", async () => {
    const { poses } = await rythmeDemoFacecam(commande("dynamique"), motsDe(30), 30, "9:16", lire({}));
    const posables = effetsPlaceablesDemo("9:16", "dynamique");
    for (const pose of poses) expect(posables).toContain(pose.effetId);
  });

  it("les poses sont les mêmes à chaque appel (graine fixe, aucune horloge)", async () => {
    const premier = await rythmeDemoFacecam(commande("dynamique"), motsDe(30), 30, "9:16", lire({}));
    const second = await rythmeDemoFacecam(commande("dynamique"), motsDe(30), 30, "9:16", lire({}));
    expect(second).toEqual(premier);
  });

  it("le cran « aucun » ne pose rien, même allumé", async () => {
    const r = await rythmeDemoFacecam(commande("aucun"), motsDe(30), 30, "9:16", lire({}));
    expect(r).toEqual({ poses: [] });
  });

  it("une durée illisible ou nulle ne pose rien", async () => {
    for (const duree of [0, Number.NaN, Number.POSITIVE_INFINITY]) {
      const r = await rythmeDemoFacecam(commande("dynamique"), motsDe(2), duree, "9:16", lire({}));
      expect(r, String(duree)).toEqual({ poses: [] });
    }
  });
});

describe("placement de la démo : les deux moitiés couvrent tout le cadre", () => {
  for (const { ratio, largeur, hauteur } of CAS) {
    it(`${ratio} : le cadre de test fait bien ${largeur} × ${hauteur}`, () => {
      expect(TAILLES_DEMO[ratio]).toEqual({ largeur, hauteur });
    });
  }

  for (const { ratio } of CAS) {
    it(`${ratio} : l'écran et la bulle ne se chevauchent pas et font toute l'image`, () => {
      const m = miseEnPageDemo(ratio);
      const { bulle, ecran } = obstaclesDemo(ratio);
      expect(seRecouvre(bulle, ecran)).toBe(false);
      expect(m.ecran.largeur * m.ecran.hauteur + m.facecam.largeur * m.facecam.hauteur).toBe(TAILLES_DEMO[ratio].largeur * TAILLES_DEMO[ratio].hauteur);
      expect(bulle.largeur * bulle.hauteur + ecran.largeur * ecran.hauteur).toBeCloseTo(100 * 100, 6);
    });
  }

  for (const { ratio } of CAS) {
    it(`${ratio} : aucun effet à boîte n'est posable, quel que soit le niveau`, () => {
      for (const cran of NIVEAUX) {
        const niveau = niveauDepuisDosage(cran, "demo-facecam");
        for (const id of effetsPlaceablesDemo(ratio, niveau)) {
          const descripteur = CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id)!;
          expect(descripteur.famille, id).not.toBe("V");
          expect(effetsPermis("demo-facecam", niveau), id).toContain(id);
          expect(PORTEES_SANS_RECTANGLE, id).toContain(descripteur.portee);
          expect(boiteDe(id, ratio), id).toBeNull();
        }
      }
    });
  }

  for (const { ratio } of CAS) {
    it(`${ratio} : tout effet permis écarté par le placement recouvre vraiment un obstacle`, () => {
      const posables = new Set(effetsPlaceablesDemo(ratio, "dynamique"));
      for (const id of effetsPermis("demo-facecam", "dynamique")) {
        if (posables.has(id)) continue;
        const descripteur = CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id)!;
        if (descripteur.famille === "V") continue; // écarté par la famille, pas par le placement
        const boite = boiteDe(id, ratio);
        expect(boite === null || recouvreUnObstacle(id, ratio), id).toBe(true);
      }
    });
  }

  it("la famille V est écartée même quand la matrice la permet", () => {
    const permis = effetsPermis("demo-facecam", "standard");
    expect(permis).toContain("telephone-3d");
    expect(permis).toContain("capture-fond-flou");
    const posables = effetsPlaceablesDemo("9:16", "standard");
    expect(posables).not.toContain("telephone-3d");
    expect(posables).not.toContain("capture-fond-flou");
  });

  it("les effets sans boîte (« coupe », « camera ») sont les seuls posables", () => {
    // `coupe-franche` (coupe) est permis dès « standard » : il traverse le placement, aucun rectangle à recouvrir.
    expect(effetsPlaceablesDemo("9:16", "standard")).toContain("coupe-franche");
    expect(effetsPlaceablesDemo("16:9", "standard")).toContain("coupe-franche");
    expect(effetsPlaceablesDemo("9:16", "sobre")).toContain("coupe-franche");
  });

  it("aujourd'hui, aucune pose ne sort de la démo — et c'est la conséquence de la règle, pas un oubli", async () => {
    // ÉTAT DOCUMENTÉ (même esprit que la fiche 28) : le placement ne laisse passer que les portées sans boîte, et le
    // catalogue n'en a qu'une seule de `pret` (`coupe-franche`, portée « coupe »). Or le distributeur ne pose jamais un
    // descripteur `motsMax: 0` (la pose devrait tenir sur zéro mot) : rien ne peut donc se poser tant qu'un effet sans
    // boîte n'entre pas au catalogue. La règle, elle, est tenue pour TOUT le catalogue (tests ci-dessus) et le restera
    // quand les effets `a-venir` deviendront `pret`.
    const { poses } = await rythmeDemoFacecam(commande("dynamique"), motsDe(30), 30, "9:16", lire({}));
    expect(poses).toEqual([]);
    expect(distribuerEffets({
      instants: [{ tMs: 0, motIndex: 0, force: "coupe" }],
      mots: [{ mot: "facture", debutMs: 0 }],
      dureeMs: 30000,
      niveau: "dynamique",
      ratio: "9:16",
      permis: ["coupe-franche"],
      catalogue: CATALOGUE_EFFETS_RYTHME,
      graine: 2031,
    })).toEqual([]);
  });
});

describe("pureté du fichier", () => {
  const source = readFileSync(new URL("../../src/moteurs/montage-demo-facecam/rythme.ts", import.meta.url), "utf8");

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
});
