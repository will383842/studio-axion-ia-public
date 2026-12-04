/**
 * FICHE 29 — brancher `rythmeVideo.facecam` : rythme de réalisation, zooms d'impact et poses du distributeur.
 *
 * ÉTEINT (défaut) : la sortie est EXACTEMENT celle d'avant la fiche — rythme « equilibre », aucun zoom, aucune pose —
 * quel que soit le format ou la durée. ALLUMÉ : le cran du dosage pilote le rythme ; en dynamique les zooms d'impact
 * restent sous le plafond de 115 %, en 1080×1920 (9:16) comme en 1920×1080 (16:9), durée courte (2 s) et longue (30 s).
 *
 * Les tests injectent la lecture : aucun dépôt, aucun service. Deux appels identiques rendent le même résultat.
 */
import { describe, expect, it } from "vitest";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import type { PlanCamera } from "@/briques/realisation";
import { appliquerZooms } from "@/briques/realisation";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import type { RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { rythmeFacecam, type DependancesRythmeFacecam } from "@/moteurs/montage-facecam/rythme";

const CAS: { ratio: RatioEffet; source: { largeur: number; hauteur: number } }[] = [
  { ratio: "9:16", source: { largeur: 1080, hauteur: 1920 } },
  { ratio: "16:9", source: { largeur: 1920, hauteur: 1080 } },
];

/** Durées du plan : courte (≤ 2 s) et longue. */
const DUREES = [2, 30];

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
const lire = (valeur: { niveau?: string } | null): DependancesRythmeFacecam => ({ lire: async () => valeur });

/** Plan unique couvrant toute la vidéo, à 100 %. */
const planBase = (dureeSec: number, source: { largeur: number; hauteur: number }): PlanCamera => ({
  debutSec: 0,
  finSec: dureeSec,
  priseDebutSec: 0,
  priseFinSec: dureeSec,
  taille: 100,
  cadre: { x: 0, y: 0, largeur: source.largeur, hauteur: source.hauteur },
  ouverture: "debut",
  yeuxHauteur: 0.34,
});

describe("rythmeFacecam — réglage éteint : la sortie d'avant la fiche, à l'identique", () => {
  for (const { ratio } of CAS) {
    for (const duree of DUREES) {
      it(`${ratio}, ${duree} s : equilibre, aucun zoom, aucune pose`, async () => {
        const r = await rythmeFacecam(commande("dynamique"), motsDe(duree), duree, ratio, lire(null));
        expect(r).toEqual({ rythmeRealisation: "equilibre", zoomsImpact: [], poses: [] });
      });
    }
  }

  it("le réglage est lu sur le générateur « facecam », jamais sur une autre clé", async () => {
    const lus: string[] = [];
    const deps: DependancesRythmeFacecam = {
      lire: async (generateur) => {
        lus.push(generateur);
        return null;
      },
    };
    await rythmeFacecam(commande("dynamique"), motsDe(2), 2, "9:16", deps);
    expect(lus).toEqual(["facecam"]);
  });
});

describe("rythmeFacecam — réglage allumé : le cran du dosage pilote le rythme", () => {
  for (const { ratio, source } of CAS) {
    for (const duree of DUREES) {
      it(`${ratio}, ${duree} s, dynamique : rythme dynamique et zooms ≤ 115 %`, async () => {
        const r = await rythmeFacecam(commande("dynamique"), motsDe(duree), duree, ratio, lire({}));
        expect(r.rythmeRealisation).toBe("dynamique");
        for (const z of r.zoomsImpact) {
          expect(z.debutSec).toBeGreaterThanOrEqual(0);
          expect(z.finSec).toBeLessThanOrEqual(duree);
          expect(z.finSec).toBeGreaterThan(z.debutSec);
        }
        const rendus = appliquerZooms([planBase(duree, source)], r.zoomsImpact, source, ratio === "16:9" ? 16 / 9 : 9 / 16);
        for (const p of rendus) expect(p.taille).toBeLessThanOrEqual(115);
      });
    }
  }

  it("dynamique, 30 s : les zooms d'impact existent (mots forts) et restent posés sur les plans", async () => {
    const { ratio, source } = CAS[0]!;
    const r = await rythmeFacecam(commande("dynamique"), motsDe(30), 30, ratio, lire({}));
    expect(r.zoomsImpact.length).toBeGreaterThan(0);
    const rendus = appliquerZooms([planBase(30, source)], r.zoomsImpact, source, 9 / 16);
    expect(rendus.filter((p) => p.taille === 115).length).toBeGreaterThan(0);
    for (const p of rendus) expect(p.taille).toBeLessThanOrEqual(115);
  });

  it("équilibre : le cran intermédiaire garde le rythme equilibre", async () => {
    const r = await rythmeFacecam(commande("equilibre"), motsDe(30), 30, "9:16", lire({}));
    expect(r.rythmeRealisation).toBe("equilibre");
  });

  it("les poses ne retiennent que les ids permis pour facecam au niveau courant", async () => {
    const r = await rythmeFacecam(commande("dynamique"), motsDe(30), 30, "9:16", lire({}));
    const permis = effetsPermis("facecam", "dynamique");
    for (const pose of r.poses) {
      expect(permis).toContain(pose.effetId);
      expect(pose.debutMs).toBeGreaterThanOrEqual(0);
      expect(pose.finMs).toBeLessThanOrEqual(30000);
    }
  });

  it("deux appels identiques rendent le même plan (graine fixe, aucune horloge)", async () => {
    const premier = await rythmeFacecam(commande("dynamique"), motsDe(30), 30, "9:16", lire({}));
    const second = await rythmeFacecam(commande("dynamique"), motsDe(30), 30, "9:16", lire({}));
    expect(second).toEqual(premier);
  });
});
