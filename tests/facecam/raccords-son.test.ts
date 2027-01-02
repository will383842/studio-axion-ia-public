/** B-17 : les défauts de son aux raccords, notés sur la coupe voisine et dits dans le bilan (pas encore branché). */
import { describe, expect, it } from "vitest";
import type { CoupeFacecam } from "@/domaine/facecam";
import type { ContexteAccroche } from "@/moteurs/montage-facecam/accroches";
import { etatChaineInitial, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { jugerRaccords, noterRaccords } from "@/moteurs/montage-facecam/synchro-livree";

const coupe = (id: string, debutSec: number, finSec: number, plus: Partial<CoupeFacecam> = {}): CoupeFacecam => ({ id, type: "silence", debutSec, finSec, ...plus });

// Montage : [1 ; 5] puis [7 ; 10] puis [12 ; 20] : raccords montés à 4 s et 7 s (prise : 5 s et 10 s).
function etat(raccords: unknown): EtatChaine {
  return {
    ...etatChaineInitial(),
    travaux: { son: { id: "s", statut: "termine", essais: 1, resultat: raccords === undefined ? {} : { raccords } } },
    coupes: {
      mode: "libre",
      texteNonRetrouve: false,
      liste: [coupe("debut", 0, 1, { type: "debut" }), coupe("a", 5, 7), coupe("retablie", 8, 8.5), coupe("b", 10, 12, { raisons: ["deja"] })],
      gardes: [{ debutSec: 1, finSec: 5 }, { debutSec: 7, finSec: 10 }, { debutSec: 12, finSec: 20 }],
      consignes: [],
      dureeSourceSec: 20,
      dureeSortieSec: 15,
      resume: "",
      phrasesManquantes: [],
    },
  };
}
const noter = (e: EtatChaine) => noterRaccords({ etat: e } as unknown as ContexteAccroche);

describe("B-17 · raccords notés sur les coupes", () => {
  it("la coupe appliquée la plus proche devient « probable », une seule fois, sans bouger", async () => {
    const e = etat([
      { instantSec: 4, defauts: ["clic", "colle"] },
      { instantSec: 7, defauts: ["saut"] },
    ]);
    const gardes = structuredClone(e.coupes!.gardes);
    expect(await noter(e)).toBe("continuer");
    await noter(e);
    const [debut, a, retablie, b] = e.coupes!.liste;
    expect(a).toEqual(coupe("a", 5, 7, { niveau: "probable", raisons: ["raccord-clic", "raccord-colle"] }));
    expect(b).toEqual(coupe("b", 10, 12, { niveau: "probable", raisons: ["deja", "raccord-saut"] }));
    expect(debut.niveau).toBeUndefined();
    expect(retablie.niveau).toBeUndefined();
    expect(e.coupes!.gardes).toEqual(gardes);
  });

  it("une coupe à plus de 0,5 s du raccord n'est pas marquée", async () => {
    // Raccord monté à 4 s : 5 s dans la prise.
    for (const [debutSec, finSec, niveau] of [[5.4, 6, "probable"], [5.6, 6, undefined], [10, 12, undefined]] as const) {
      const e = etat([{ instantSec: 4, defauts: ["clic"] }]);
      e.coupes!.liste = [coupe("c", debutSec, finSec)];
      e.coupes!.gardes = [{ debutSec: 1, finSec: 5 }, { debutSec: 20, finSec: 30 }];
      await noter(e);
      expect(e.coupes!.liste[0].niveau, `${debutSec} à ${finSec}`).toBe(niveau);
    }
  });

  it("sans contrôle (réglage éteint) ou sans défaut : rien ne change", async () => {
    for (const r of [undefined, [], "illisible"]) {
      const e = etat(r);
      const avant = structuredClone(e);
      await noter(e);
      expect(e).toEqual(avant);
    }
  });
});

describe("B-17 · la ligne du bilan", () => {
  it("éteint : aucune ligne", () => {
    expect(jugerRaccords(undefined)).toBeNull();
  });

  it("aucun défaut : vérifiés", () => {
    expect(jugerRaccords([])).toEqual({ etat: "reussi", message: "Raccords du son : vérifiés." });
  });

  it("défauts : leur nombre et trois instants au plus", () => {
    const r = (instantSec: number) => ({ instantSec, defauts: ["saut"] });
    expect(jugerRaccords([r(12.4), r(65)])).toEqual({ etat: "averti", message: "2 raccords du son à écouter : vers 0 min 12 et 1 min 05." });
    expect(jugerRaccords([r(3)])!.message).toBe("1 raccord du son à écouter : vers 0 min 03.");
    expect(jugerRaccords([r(1), r(2), r(3), r(4)])!.message).toBe("4 raccords du son à écouter : vers 0 min 01, 0 min 02 et 0 min 03.");
  });
});
