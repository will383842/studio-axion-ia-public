/** X-33b · le calcul du temps quand une phrase passe au début (pur). Mots inventés. */
import { describe, expect, it } from "vitest";
import { lireEntreesFacecam, type EntreesFacecam } from "@/domaine/facecam";
import { decider } from "@/moteurs/montage-facecam/reecoute";
import { deplacer, reordonner, replacer } from "@/moteurs/montage-facecam/monteur/deplacement";
import { coupesActives, dureeMontee, estCoupe, finPriseDepuisMontee, finVersMontee, monteeVersPrise, motsPourMonteur, priseVersMontee } from "@/moteurs/montage-facecam/monteur/temps";
import { priseVersMonteeGardes } from "@/moteurs/montage-facecam/cartes-video";
import { gardesDepuisCoupes, partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { finDeLObjet } from "@/briques/effets-speciaux/demande";
import { motsDuMontage, texteSousTitresGardes, versMontage } from "@/briques/coupes";

const DUREE = 100;
const AUTO = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, type: "silence" as const, debutSec: i * 10 + 8, finSec: i * 10 + 9 }));
const facecam = (ouverture?: { debutSec: number; finSec: number }, auto = AUTO): EntreesFacecam =>
  lireEntreesFacecam({ facecam: { coupes: { auto, retablies: [], ...(ouverture ? { ouverture: { ...ouverture, titre: "Un titre" } } : {}) } } });
const MOTS = Array.from({ length: 100 }, (_, i) => ({ mot: `mot${i}`, debutSec: i + 0.1, finSec: i + 0.6 })).filter((m) => m.debutSec % 10 < 8 || m.debutSec % 10 > 9);
const PHRASES = { debut: { debutSec: 10.1, finSec: 13.6 }, milieu: { debutSec: 47.1, finSec: 52.6 }, fin: { debutSec: 95.1, finSec: 97.6 } };

describe("X-33b · la formule", () => {
  const bloc = { debutSec: 20, finSec: 25 };
  it("aller, retour, et les bornes", () => {
    expect([deplacer(3, bloc, "debut"), deplacer(22, bloc, "debut"), deplacer(30, bloc, "debut")]).toEqual([8, 2, 30]);
    expect([deplacer(20, bloc, "debut"), deplacer(25, bloc, "debut")]).toEqual([0, 25]);
    expect([deplacer(20, bloc, "fin"), deplacer(25, bloc, "fin")]).toEqual([25, 5]);
    for (const t of [0, 3, 20, 22, 25, 30]) expect(replacer(deplacer(t, bloc, "debut"), bloc)).toBeCloseTo(t, 6);
  });
  it("les passages gardés : la phrase devant, deux fois ne change rien", () => {
    const r = reordonner([{ debutSec: 0, finSec: 30 }, { debutSec: 31, finSec: 40 }], { debutSec: 25, finSec: 33 });
    expect(r).toEqual([{ debutSec: 25, finSec: 30 }, { debutSec: 31, finSec: 33 }, { debutSec: 0, finSec: 25 }, { debutSec: 33, finSec: 40 }]);
    expect(reordonner(r, { debutSec: 25, finSec: 33 })).toEqual(r);
  });
});

describe.each(Object.entries(PHRASES))("X-33b · phrase au %s", (_nom, phrase) => {
  const coupes = coupesActives(facecam(phrase));
  const ordinaires = coupesActives(facecam());
  const gardes = gardesDepuisCoupes(coupes, DUREE);

  it("1 000 instants aller puis retour : 0,001 s au plus", () => {
    let vus = 0;
    for (let i = 0; i < 1000; i++) {
      const t = (i * DUREE) / 1000 + 0.0137;
      if (t >= DUREE || estCoupe(t, coupes)) continue;
      expect(Math.abs(monteeVersPrise(priseVersMontee(t, coupes), coupes) - t)).toBeLessThanOrEqual(0.001);
      vus++;
    }
    expect(vus).toBeGreaterThan(800);
  });
  it("le premier mot monté est celui de la phrase ; la durée ne change pas", () => {
    expect(motsDuMontage(MOTS, gardes)[0].mot).toBe(MOTS.find((m) => m.debutSec >= phrase.debutSec)!.mot);
    expect(dureeMontee(DUREE, coupes)).toBeCloseTo(dureeMontee(DUREE, ordinaires), 6);
  });
  it("les deux familles disent la même chose, mot par mot et dans les coupes", () => {
    for (const m of MOTS) {
      expect(priseVersMontee(m.debutSec, coupes)).toBeCloseTo(priseVersMonteeGardes(m.debutSec, gardes), 2);
      expect(versMontage(m.debutSec, gardes)).toBeCloseTo(priseVersMontee(m.debutSec, coupes), 2);
    }
    for (const c of coupes) {
      expect(priseVersMontee(c.debutSec + 0.5, coupes)).toBeCloseTo(priseVersMonteeGardes(c.debutSec + 0.5, gardes), 2);
      expect(versMontage(c.debutSec + 0.5, gardes)).toBeNull();
    }
  });
  it("aucun mot perdu ni doublé, dans l'ordre de la vidéo", () => {
    const montes = motsDuMontage(MOTS, gardes);
    expect(montes.map((m) => m.mot).sort()).toEqual(MOTS.map((m) => m.mot).sort());
    expect(montes.map((m) => m.debutSec)).toEqual(montes.map((m) => m.debutSec).sort((a, b) => a - b));
  });
  it("une carte, avant, dans ou après : le même mot sous elle ; à cheval : jamais de durée négative", () => {
    const montes = motsPourMonteur(MOTS, coupes);
    for (const m of montes) {
      const d = priseVersMontee(m.debutPriseSec, coupes);
      const sous = montes.filter((x) => x.monteeSec! <= d + 1e-6).sort((a, b) => b.monteeSec! - a.monteeSec!)[0];
      expect(sous.index).toBe(m.index);
      for (const long of [0.5, 4, 30]) {
        const f = finVersMontee(m.debutPriseSec, m.debutPriseSec + long, coupes);
        expect(f).toBeGreaterThanOrEqual(d);
        expect(f - d).toBeLessThanOrEqual(long + 1e-6);
      }
    }
  });
});

describe("X-33b · les bornes", () => {
  const coupes = coupesActives(facecam(PHRASES.milieu));
  const L = priseVersMontee(52.6, coupes);
  it("une carte qui finit pile avant la phrase garde sa durée ; à cheval, elle finit avec son bloc", () => {
    const avant = finVersMontee(45.1, 47.1, coupes);
    expect(avant - priseVersMontee(45.1, coupes)).toBeCloseTo(2, 6);
    expect(finVersMontee(45.1, 55, coupes)).toBeCloseTo(avant, 6);
    expect(finVersMontee(50.1, 55, coupes)).toBeCloseTo(priseVersMontee(50.1, coupes) + 2.5, 6);
  });
  it("une durée demandée au-delà de la phrase s'arrête à la fin de la phrase", () => {
    const debut = priseVersMontee(50.1, coupes);
    const prise = finPriseDepuisMontee(debut, debut + 6, coupes);
    expect(prise).toBeGreaterThan(50.1);
    expect(finVersMontee(50.1, prise, coupes)).toBeCloseTo(debut + 2.5, 3);
    expect(L).toBeGreaterThan(debut);
  });
  it("une borne tombée dans une coupe revient au mot gardé ; phrase entièrement coupée : ignorée", () => {
    expect(coupesActives(facecam({ debutSec: 48.5, finSec: 58.4 })).ouverture).toEqual({ debutSec: 49, finSec: 58 });
    expect(coupesActives(facecam({ debutSec: 48.2, finSec: 48.8 })).ouverture).toBeUndefined();
    expect(coupesActives(facecam({ debutSec: 47.1, finSec: 52.6 }), [{ id: "x", debutSec: 46, finSec: 54 }]).ouverture).toBeUndefined();
  });
  it("une ouverture illisible est ignorée", () => {
    for (const o of [null, "x", { debutSec: 5, finSec: 2, titre: "t" }, { debutSec: 1, finSec: 2 }])
      expect(lireEntreesFacecam({ facecam: { coupes: { auto: [], retablies: [], ouverture: o } } }).coupes).not.toHaveProperty("ouverture");
  });
  it("l'objet dans la main s'arrête avec son bloc ; sans saut, la conversion d'aujourd'hui", () => {
    const vers = (s: number) => priseVersMontee(s, coupes);
    expect(finDeLObjet(50.1, 55, vers)).toBeCloseTo(vers(50.1) + 2.5, 2);
    expect(finDeLObjet(45.1, 47.1, vers)).toBeCloseTo(vers(45.1) + 2, 2);
    const plat = (s: number) => priseVersMontee(s, coupesActives(facecam()));
    expect(finDeLObjet(45.1, 55, plat)).toBe(plat(55));
  });
  it("aux sauts, la réécoute ne rétablit aucune coupe ; ailleurs, comme avant", () => {
    const liste = AUTO;
    const gardes = gardesDepuisCoupes(coupes, DUREE);
    const faute = (instantSec: number) => ({ type: "manquant" as const, mot: "x", instantSec, sure: true });
    const apresPhrase = decider({ fautes: [faute(L)], liste, retablies: [], gardes, tour: 0, tempsTropLong: false });
    expect(apresPhrase.retablir).toEqual([]);
    const ailleurs = decider({ fautes: [faute(priseVersMontee(19, coupes))], liste, retablies: [], gardes, tour: 0, tempsTropLong: false });
    expect(ailleurs.retablir).toEqual(["c1"]);
  });
  it("le texte des sous-titres suit les passages", () => {
    const motsPrise = [{ mot: "un", debutSec: 0, finSec: 0.5 }, { mot: "deux", debutSec: 5, finSec: 5.5 }];
    const phrases = [{ index: 0, texte: "Un.", debutSec: 0, finSec: 0.5 }, { index: 1, texte: "Deux.", debutSec: 5, finSec: 5.5 }];
    const gardes = reordonner([{ debutSec: 0, finSec: 6 }], { debutSec: 5, finSec: 5.5 });
    expect(texteSousTitresGardes({ phrases, gardes }, motsPrise, gardes)).toBe("Deux. Un.");
  });
});

describe("X-33b · la signature", () => {
  const entrees = (o?: { debutSec: number; finSec: number }) => ({ facecam: facecam(o) });
  it("sans ouverture, rien de neuf ; avec, l'assemblage est refait", () => {
    const sans = signatureMontage(entrees());
    expect(sans).not.toHaveProperty("ouverture");
    const avec = signatureMontage(entrees(PHRASES.milieu));
    expect(avec.ouverture).toEqual(PHRASES.milieu);
    expect(partiesARefaire(sans, avec).has("assemblage")).toBe(true);
    expect(partiesARefaire(avec, avec).has("assemblage")).toBe(false);
  });
});
