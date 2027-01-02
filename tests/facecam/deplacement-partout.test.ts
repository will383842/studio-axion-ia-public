/** X-33b · le déplacement ne s'oublie pas : lecture du source, et rien ne change sans ouverture. Mots inventés. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lireEntreesFacecam } from "@/domaine/facecam";
import { appliquerExpliquer } from "@/moteurs/montage-facecam/monteur/expliquer";
import { reglagesMonteurVides, type EtatMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { coupesActives, motsPourMonteur } from "@/moteurs/montage-facecam/monteur/temps";
import { gardesDepuisCoupes } from "@/moteurs/montage-facecam/retouche";
import { realiser } from "@/briques/realisation";

const sources = (dossier: string): string[] =>
  readdirSync(dossier, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dossier, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dossier, e.name)] : [],
  );

describe("X-33b · aucun appel n'oublie le déplacement", () => {
  it("les conversions ne reçoivent jamais une liste passée par .map ou .filter", () => {
    const fautes = sources("src")
      .filter((f) => !f.endsWith("deplacement.ts"))
      .flatMap((f) => readFileSync(f, "utf8").split("\n").flatMap((l, i) => (/(priseVersMontee|monteeVersPrise|finVersMontee)\((?:[^()]|\([^()]*\))*\.(map|filter)\(/.test(l) ? [`${f}:${i + 1}`] : [])));
    expect(fautes).toEqual([]);
  });
});

const MOTS = Array.from({ length: 30 }, (_, i) => ({ mot: i % 6 === 5 ? `mot${i}.` : `mot${i}`, debutSec: i, finSec: i + 0.5 }));
const facecam = (ouvrir: boolean) =>
  lireEntreesFacecam({ facecam: { coupes: { auto: [{ id: "c", type: "silence", debutSec: 8.6, finSec: 8.9 }], retablies: [], ...(ouvrir ? { ouverture: { debutSec: 18, finSec: 23.5, titre: "t" } } : {}) } } });

describe("X-33b · les plans et les captures", () => {
  it("aucun plan dont la fin de prise précède le début, et aucun ne mélange deux moments", () => {
    const gardes = gardesDepuisCoupes(coupesActives(facecam(true)), 30);
    const plans = realiser({ gardes, mots: MOTS, source: { largeur: 2160, hauteur: 3840 }, piste: { echantillons: Array.from({ length: 60 }, (_, i) => ({ t: i / 2, yeuxX: 0.5, yeuxY: 0.4 })) } as never }).plans;
    expect(plans.length).toBeGreaterThan(1);
    for (const p of plans) {
      expect(p.priseFinSec).toBeGreaterThan(p.priseDebutSec);
      expect(p.priseFinSec - p.priseDebutSec).toBeCloseTo(p.finSec - p.debutSec, 1);
    }
  });
  it("une capture posée dans la phrase garde une durée positive et reste dans la phrase", () => {
    const etat: EtatMonteur = { facecam: facecam(true), reglages: reglagesMonteurVides() };
    const mots = motsPourMonteur(MOTS, coupesActives(etat.facecam));
    const r = appliquerExpliquer(etat, { type: "poser", carte: { sorte: "ecran-en-grand", captureId: "a", largeur: 1920, hauteur: 1080, cote: "droite" }, debutMot: 20, finMot: 22, nom: "a" }, { mots, nouvelId: () => "p" });
    if ("refus" in r) throw new Error(r.refus);
    expect(r.etat.facecam.passages[0]).toMatchObject({ debutSec: 2, finSec: 5.5 });
  });
});
