/** X-38 : les contrôles des extraits. PUR, textes inventés. */
import { describe, expect, it } from "vitest";
import { phrasesDe } from "@/briques/effet-realiste/moment";
import { controlerExtraits, coupesPourExtrait, EXTRAITS, roleExtraits, type ContexteExtraits } from "@/moteurs/montage-facecam/extraits";
import { coupesActives, dureeMontee, motsPourMonteur } from "@/moteurs/montage-facecam/monteur/temps";

/** Phrases de 10 mots, une seconde par mot : la phrase n couvre les mots 10n à 10n+9. */
function contexte(textes: Record<number, string> = {}, coupes: { debutSec: number; finSec: number }[] = [], nombre = 30): ContexteExtraits {
  const mots = Array.from({ length: nombre }, (_, n) => (textes[n] ?? `Voici la phrase numéro ${["un", "deux", "trois"][n % 3]} que nous disons ici même.`).split(" ")).flatMap((p, n) =>
    p.map((mot, i) => ({ mot, debutSec: n * 10 + i, finSec: n * 10 + i + 0.9 })),
  );
  const montes = motsPourMonteur(mots, coupes);
  return { mots: montes, phrases: phrasesDe(montes), nomsInterdits: ["Zorblex"] };
}
const p = (premier: number, dernier: number, raison = "Un conseil complet et clair.") => ({ premier, dernier, raison });
const juger = (liste: unknown[], x = contexte()) => controlerExtraits({ propositions: liste }, x);

describe("X-38 · les contrôles", () => {
  it("un passage sur des phrases entières est gardé, avec ses phrases écrites par le code", () => {
    const { bons, refus } = juger([p(10, 39)]);
    expect(refus).toEqual([]);
    expect(bons[0]).toMatchObject({ id: "ext-10-39", premierMot: 10, dernierMot: 39, debutPriseSec: 10, finPriseSec: 39.9, debutMonteeSec: 10, raison: "Un conseil complet et clair." });
    expect(bons[0].dureeMonteeSec).toBeCloseTo(29.9);
    expect(bons[0].debut).toMatch(/^Voici la phrase .* ici même\.$/);
    expect(bons[0].fin).toMatch(/ici même\.$/);
  });

  it.each([
    [p(12, 39), "phrase-coupee"],
    [p(10, 35), "phrase-coupee"],
    [p(10, 900), "mot-absent"],
    [p(-1, 39), "mot-absent"],
    [p(10, 19), "trop-court"],
    [p(10, 99), "trop-long"],
    [p(10, 39, ""), "raison"],
    [p(10, 39, "Une ligne.\nDeux lignes."), "raison"],
    [p(10, 39, "x".repeat(EXTRAITS.raisonSignesMax + 1)), "raison"],
    [p(10, 39, "Tu comprends tout."), "raison"],
    [p(10, 39, "Gagne 40 heures."), "raison"],
    [p(10, 39, "Trente heures gagnées."), "raison"],
    [p(10, 39, "L'histoire de Zorblex."), "interdit"],
  ])("%# : refusé", (proposition, code) => {
    expect(juger([proposition])).toEqual({ bons: [], refus: [code] });
  });

  it.each(["Donc nous allons voir cela ensemble dès aujourd'hui sans attendre.", "Et nous allons voir cela ensemble dès aujourd'hui sans attendre.", "Mais nous allons voir cela ensemble dès aujourd'hui sans attendre."])(
    "il commence par une suite : « %s »",
    (texte) => expect(juger([p(10, 39)], contexte({ 1: texte })).refus).toEqual(["suite-d-une-autre"]),
  );

  it("un mot coupé au bord, ou un doute à moins d'une seconde d'un bord", () => {
    expect(juger([p(10, 39)], contexte({}, [{ debutSec: 10, finSec: 11 }])).bons).toEqual([]);
    const doutes = [{ debutSec: 40.5, finSec: 41 }];
    expect(juger([p(10, 39)], { ...contexte(), doutes }).refus).toEqual(["phrase-coupee"]);
    expect(juger([p(10, 39)], { ...contexte(), doutes: [{ debutSec: 25, finSec: 26 }] }).bons).toHaveLength(1);
  });

  it("la durée est celle de la vidéo montée", () => {
    expect(juger([p(10, 39)], contexte({}, [{ debutSec: 20, finSec: 25 }])).bons[0].dureeMonteeSec).toBeCloseTo(24.9);
    expect(juger([p(10, 39)], contexte({}, [{ debutSec: 20, finSec: 32 }])).refus).toEqual(["trop-court"]);
  });

  it("jamais deux extraits qui se recouvrent, trois au plus", () => {
    expect(juger([p(10, 39), p(30, 59)]).refus).toEqual(["doublon"]);
    expect(juger([p(0, 29), p(30, 59), p(60, 89), p(90, 119)]).bons).toHaveLength(EXTRAITS.nombreMax);
  });

  it("une réponse mal formée ne donne rien ; en simulation, rien", () => {
    expect(controlerExtraits("oui", contexte())).toEqual({ bons: [], refus: [] });
    expect(roleExtraits.simuler({ contexte: {}, variable: "" })).toEqual({ propositions: [] });
  });
});

describe("X-38 · les coupes d'un extrait", () => {
  const extrait = { ...juger([p(10, 39)]).bons[0] };
  const facecam = { coupes: { auto: [], retablies: [] } } as never;

  it("tout sort sauf le passage", () => {
    const coupes = coupesActives(facecam, coupesPourExtrait(extrait, 300, []));
    expect(coupes).toEqual([{ debutSec: 0, finSec: 10 }, { debutSec: 39.9, finSec: 300 }]);
    expect(dureeMontee(300, coupes)).toBeCloseTo(29.9);
  });

  it("vos coupes à l'intérieur restent, celles d'ailleurs ne sont pas recopiées", () => {
    const miennes = [{ id: "a", debutSec: 15, finSec: 17 }, { id: "b", debutSec: 100, finSec: 110 }];
    const rendues = coupesPourExtrait(extrait, 300, miennes);
    expect(rendues.map((c) => c.id)).toContain("a");
    expect(rendues.map((c) => c.id)).not.toContain("b");
    expect(dureeMontee(300, coupesActives(facecam, rendues))).toBeCloseTo(27.9);
  });
});

describe("X-38 avec X-33b · une phrase déplacée", () => {
  /** La phrase `n` (10 mots) est montée à la place de la phrase `vers` : le reste se resserre ou s'écarte. */
  const deplacer = (x: ContexteExtraits, n: number, vers: number): ContexteExtraits => {
    const ordre = [0, 1, 2, 3, 4, 5].filter((i) => i !== n);
    ordre.splice(vers, 0, n);
    return { ...x, mots: x.mots.map((m, i) => ({ ...m, monteeSec: ordre.indexOf(Math.floor(i / 10)) * 10 + (i % 10) })) };
  };

  it.each([
    ["sortie du passage vers la fin", 2, 5],
    ["sortie du passage vers le début", 3, 0],
    ["entrée dans le passage", 5, 2],
    ["la dernière du passage partie au début", 3, 0],
    ["la première du passage partie à la fin", 1, 5],
  ])("%s : la durée reste celle des mots du passage", (_, n, vers) => {
    const { bons } = juger([p(10, 39)], deplacer(contexte({}, [], 60), n, vers));
    // 30 mots d'une seconde (le dernier dure 0,9 s) ; à un raccord le silence de 0,1 s ne compte pas.
    expect(bons[0]?.dureeMonteeSec).toBeGreaterThan(29.5);
    expect(bons[0]?.dureeMonteeSec).toBeLessThanOrEqual(29.9 + 1e-6);
  });
});
