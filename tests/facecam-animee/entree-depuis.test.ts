/** Fiche A-07 : l'entrée du réalisateur pour une vidéo classique, et la marque écrite en entier. */
import { describe, expect, it } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { MotHorodate } from "@/domaine/types";
import { entreeRealisateurV4, etatInitialV4, type EtatChaineV4 } from "@/moteurs/montage-facecam-animee/chaine-v4";
import { entreeRealisateurDepuis, MARQUE_ECRITE } from "@/moteurs/montage-facecam-animee/realisateur/entree-depuis";

const MOTS: MotHorodate[] = [
  { mot: "Bonjour", debutSec: 0.2, finSec: 0.6 },
  { mot: "à", debutSec: 0.7, finSec: 0.8 },
];
const X = { dureeSec: 12, piste: { src: "piste-montee.mov", yeux: 0.4, centreX: 0.55, largeurVisage: 0.3 } };

describe("A-07 · entrée du réalisateur pour une vidéo classique", () => {
  it("mots convertis, prise jusqu'à la durée, écran de fin comme la v4", () => {
    const e = entreeRealisateurDepuis({ videoId: "v-essai" }, MOTS, STYLE_NEUTRE, { ...X, titre: "Essai" });
    expect(e).toEqual({
      mots: [
        { w: "Bonjour", a: 0.2, f: 0.6 },
        { w: "à", a: 0.7, f: 0.8 },
      ],
      dureeSec: 12,
      titre: "Essai",
      videoId: "v-essai",
      prise: { src: "piste-montee.mov", finSec: 12, yeux: 0.4, centreX: 0.55, largeurVisage: 0.3 },
      fin: { debut: 12, marque: "Axion-IA.com", adresse: "axion-ia.com", motCle: "DIAGNOSTIC", tuiles: [] },
    });
  });

  it("position du visage absente : aucune clé inventée", () => {
    const e = entreeRealisateurDepuis({ videoId: "v" }, MOTS, STYLE_NEUTRE, { dureeSec: 5, piste: { src: "p.mov" }, historique: [] });
    expect(e.prise).toEqual({ src: "p.mov", finSec: 5 });
    expect("historique" in e).toBe(false);
    expect("titre" in e).toBe(false);
  });

  it("marque : « Axion-IA.com » avec le style neutre et avec un style enregistré ; celle du style si elle est écrite", () => {
    expect(MARQUE_ECRITE).toBe("Axion-IA.com");
    const marque = (marqueEcrite: string) => entreeRealisateurDepuis({ videoId: "v" }, MOTS, { ...STYLE_NEUTRE, numero: 1, marqueEcrite }, X).fin.marque;
    expect(marque("")).toBe("Axion-IA.com");
    expect(marque("   ")).toBe("Axion-IA.com");
    expect(marque("Axion-IA.com")).toBe("Axion-IA.com");
    expect(marque(" Autre marque ")).toBe("Autre marque");
  });

  it("l'ancienne v4 ne change que par la marque", () => {
    const etat: EtatChaineV4 = { ...etatInitialV4({ videoId: "v-essai", versionId: "ver", priseCle: "prise", titre: "Essai" }), coupes: { mots: [{ w: "Bonjour", a: 0.2, f: 0.6 }], dureeSec: 9 } as unknown as EtatChaineV4["coupes"] };
    expect(entreeRealisateurV4(etat)).toEqual({
      mots: [{ w: "Bonjour", a: 0.2, f: 0.6 }],
      dureeSec: 9,
      titre: "Essai",
      videoId: "v-essai",
      prise: { src: "prise-montee.mp4", finSec: 9 },
      fin: { debut: 9, marque: "Axion-IA.com", adresse: "axion-ia.com", motCle: "DIAGNOSTIC", tuiles: [] },
    });
  });
});
