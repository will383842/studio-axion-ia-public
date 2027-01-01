/**
 * Fiche D-23 (étapes 1 à 3) : les ordres de sous-titres, purs, puis à l'image (taille, couleur, passages retirés).
 * Aucun réseau, aucun appel Claude.
 */
import { describe, expect, it } from "vitest";
import { parametresComposition } from "@/briques/composition";
import { MODELE_FACE_CAMERA_2027, COULEURS_FACE_CAMERA_2027 } from "@/briques/sous-titres/face-camera-2027";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { habillageFacecamRatio } from "@/moteurs/montage-facecam/declinaisons";
import { habillageFacecam, recetteFacecam, sousTitresMaisonDe, type EntreeHabillageFacecam } from "@/moteurs/montage-facecam/habillage";
import { lireReglagesMonteur, reglagesMonteurVides, type EtatMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { appliquerHabillage, ordresSimples, TAILLE, type ContexteHabillage } from "@/moteurs/montage-facecam/monteur/ordres-habillage";
import { motsPourMonteur } from "@/moteurs/montage-facecam/monteur/temps";
import { partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { lireEntreesFacecam } from "@/domaine/facecam";

const dire = (texte: string, pas: number): MotHorodate[] => texte.split(" ").map((mot, i) => ({ mot, debutSec: +(i * pas).toFixed(3), finSec: +(i * pas + pas * 0.88).toFixed(3) }));
const MOTS = dire("Bonjour à tous. Nous automatisons vos relances chaque matin. Le matin tout repart sans perdre une minute.", 0.5);
const mots = motsPourMonteur(MOTS, []);
const ctx: ContexteHabillage = { mots, maison: true };
const etat = (sousTitres?: EtatMonteur["reglages"]["sousTitres"]): EtatMonteur => ({ facecam: lireEntreesFacecam({}), reglages: { ...reglagesMonteurVides(), ...(sousTitres ? { sousTitres } : {}) } });
const simples = (demande: string) => ordresSimples(demande, { mots });
/** La demande entière : l'état d'après et les phrases dites. */
function dites(demande: string, avant = etat(), x = ctx) {
  let courant = avant;
  const phrases: string[] = [];
  for (const op of simples(demande) ?? []) {
    const r = appliquerHabillage(courant, op, x);
    if ("refus" in r) phrases.push(r.refus);
    else {
      courant = r.etat;
      phrases.push(r.phrase);
    }
  }
  return { etat: courant, st: courant.reglages.sousTitres, phrase: phrases.join(" ") };
}

describe("D-23 · les demandes simples, sans Claude", () => {
  it("chaque demande comprise donne ses opérations", () => {
    expect(simples("Sous-titres plus gros")).toEqual([{ type: "styleSousTitres", taille: "plus" }]);
    expect(simples("plus petits et plus haut")).toEqual([{ type: "styleSousTitres", taille: "moins" }, { type: "styleSousTitres", hauteur: "plus-haut" }]);
    expect(simples("sans couleur")).toEqual([{ type: "styleSousTitres", couleur: "sans" }]);
    expect(simples("moins d'animations")).toEqual([{ type: "niveauAnimation", sens: "moins" }]);
    expect(simples("aucune animation")).toEqual([{ type: "niveauAnimation", niveau: "aucun" }]);
    expect(simples("bruitages moins forts")).toEqual([{ type: "volumeBruitages", sens: "moins" }]);
    expect(simples("coupe les bruitages")).toEqual([{ type: "volumeBruitages", sens: "couper" }]);
    expect(simples("remets-les")).toEqual([{ type: "styleSousTitres", remettre: true }]);
    expect(simples("retire-les à 0:05")?.[0]).toMatchObject({ retirer: expect.anything() });
    expect(simples("sous-titres à 300 %")).toEqual([{ type: "styleSousTitres", taille: 300 }]);
  });

  it("une phrase avec autre chose dedans : Claude décide", () => {
    for (const d of ["sous-titres plus gros et ajoute une carte", "enlève cette animation", "écris Dupont et pas Dupond", "le titre plus gros", "retire-les ici"]) expect(simples(d)).toBeNull();
  });

  it("une valeur folle est bornée, et c'est dit", () => {
    expect(dites("sous-titres à 300 %")).toMatchObject({ st: { taillePct: TAILLE.max }, phrase: "J'ai mis la taille maximale, 120 %." });
    expect(dites("sous-titres à -5 %")).toMatchObject({ st: { taillePct: TAILLE.min }, phrase: "J'ai mis la taille minimale, 85 %." });
    expect(dites("sous-titres énormes").st).toEqual({ taillePct: 110 });
  });

  it("déjà au maximum : une phrase, l'état ne change pas", () => {
    const avant = etat({ taillePct: 120 });
    const r = dites("sous-titres plus gros", avant);
    expect(r.phrase).toBe("C'est déjà la taille maximale.");
    expect(r.etat).toBe(avant);
  });

  it("revenir aux valeurs d'origine retire le réglage : la signature redevient celle d'avant", () => {
    const r = dites("sous-titres plus petits", dites("sous-titres plus gros").etat);
    expect(r.st).toBeUndefined();
    const entrees = (e: EtatMonteur) => ({ facecam: e.facecam, facecamMonteur: e.reglages });
    expect(signatureMontage(entrees(r.etat))).toEqual(signatureMontage(entrees(etat())));
  });

  it("sans les sous-titres maison : ni taille ni couleur ; retirer marche toujours", () => {
    const x = { ...ctx, maison: false };
    expect(dites("sous-titres plus gros", etat(), x).phrase).toBe("Pas encore possible : la taille se règle avec les nouveaux sous-titres.");
    expect(dites("sans couleur", etat(), x).phrase).toBe("Pas encore possible : la couleur se règle avec les nouveaux sous-titres.");
    expect(dites("retire les sous-titres", etat(), x).st?.retires).toHaveLength(1);
  });

  it("une autre couleur est refusée avec les choix", () => {
    const r = appliquerHabillage(etat(), { type: "styleSousTitres", couleur: "vert" } as never, ctx);
    expect(r).toEqual({ refus: "Les sous-titres peuvent garder le corail sur le mot dit, ou rester sans couleur." });
  });

  it("retirer à 0:05 : la phrase dite à cet instant, en secondes de la prise", () => {
    const r = dites("retire les sous-titres à 0:03");
    expect(r.st?.retires).toEqual([{ debutSec: MOTS[3].debutSec, finSec: MOTS[8].finSec }]);
    expect(dites("remets-les", r.etat).st).toBeUndefined();
  });

  it("l'ordre est relu tel quel ; une valeur folle rangée est écartée", () => {
    const st = { taillePct: 110, accent: "aucun" as const, retires: [{ debutSec: 1, finSec: 2 }] };
    expect(lireReglagesMonteur({ facecamMonteur: { sousTitres: st } }).sousTitres).toEqual(st);
    expect(lireReglagesMonteur({ facecamMonteur: { sousTitres: { taillePct: 300, accent: "vert", retires: [{ debutSec: 2, finSec: 1 }] } } }).sousTitres).toEqual({ taillePct: 120 });
    expect(lireReglagesMonteur({}).sousTitres).toBeUndefined();
  });

  it("une taille ne refait que l'habillage", () => {
    const entrees = (e: EtatMonteur) => ({ facecam: e.facecam, facecamMonteur: e.reglages });
    const avant = signatureMontage(entrees(etat()));
    for (const st of [{ taillePct: 110 }, { accent: "aucun" as const }, { retires: [{ debutSec: 1, finSec: 2 }] }]) expect([...partiesARefaire(avant, signatureMontage(entrees(etat(st))))]).toEqual(["habillage"]);
    expect(signatureMontage(entrees(etat({ taillePct: 110 })))).not.toEqual(avant);
  });
});

function commande(sousTitres?: EtatMonteur["reglages"]["sousTitres"], maison = true, facecam: Record<string, unknown> = {}): CommandeFabrication {
  const styleVerrouille = { ...STYLE_NEUTRE, sousTitres: { ...STYLE_NEUTRE.sousTitres, modeleId: maison ? MODELE_FACE_CAMERA_2027 : "karaoke" } };
  return {
    videoId: "v-fc",
    formatId: "facecam",
    ratios: ["9:16"],
    distribution: [{ role: "Face caméra", source: "rush" }],
    script: { blocs: [], texteComplet: MOTS.map((m) => m.mot).join(" ") },
    briques: { "sous-titres": true, "mention-ia": false },
    styles: { lut: null, styleVerrouille },
    entrees: { facecam, ...(sousTitres ? { facecamMonteur: { sousTitres } } : {}) },
    reglages: {},
    plans: [],
    prononciations: [],
    sousTitres: { base: "simple", intensite: "equilibre" },
  } as unknown as CommandeFabrication;
}
const entree = (c: CommandeFabrication, x: Partial<EntreeHabillageFacecam> = {}): EntreeHabillageFacecam => ({ pisteMonteeCle: "montage.mov", dureeSec: 10, mots: MOTS, prefixeCartes: "cartes", ...sousTitresMaisonDe(c), ...x });
const image = (c: CommandeFabrication, e = habillageFacecam(entree(c)).entree) => parametresComposition(c, e, recetteFacecam(c)).texte.sousTitres!;
const vus = (d: { segments: { mots: { mot: string }[] }[] }) => d.segments.flatMap((s) => s.mots.map((m) => m.mot)).join(" ");

describe("D-23 · à l'image", () => {
  it("sans ordre : rien de neuf", () => {
    const c = commande();
    const h = habillageFacecam(entree(c));
    expect(h.entree).not.toHaveProperty("echelleSousTitres");
    expect(h.entree).not.toHaveProperty("accentSousTitres");
    expect(image(c)).not.toHaveProperty("echelleTexte");
    expect(image(c).couleurs).toEqual(COULEURS_FACE_CAMERA_2027);
  });

  it("taille et couleur, y compris quand l'entrée ne les porte pas (la chaîne 9:16 ne les recopie pas)", () => {
    const c = commande({ taillePct: 120, accent: "aucun" });
    const h = habillageFacecam(entree(c));
    expect(h.entree.echelleSousTitres).toBe(1.2);
    const { echelleSousTitres: _e, accentSousTitres: _a, ...recopiee } = h.entree;
    void _e;
    void _a;
    for (const e of [h.entree, recopiee]) {
      expect(image(c, e).echelleTexte).toBeCloseTo(1.2);
      expect(image(c, e).couleurs).toEqual({ ...COULEURS_FACE_CAMERA_2027, accent: COULEURS_FACE_CAMERA_2027.texte });
    }
  });

  it("la lettre ne déborde pas : le groupement prend la même échelle", () => {
    const grand = habillageFacecam(entree(commande({ taillePct: 120 }))).segments;
    const normal = habillageFacecam(entree(commande())).segments;
    expect(grand.length).toBeGreaterThanOrEqual(normal.length);
    for (const ratio of ["4:5", "1:1", "16:9"] as const) {
      const h = habillageFacecamRatio(entree(commande({ taillePct: 120 })), ratio);
      expect(h.entree.echelleSousTitres).toBeCloseTo(1.2 * (ratio === "16:9" ? 0.9 : 1));
    }
  });

  it("sans les sous-titres maison, la taille rangée ne change rien", () => {
    const c = commande({ taillePct: 120 }, false);
    expect(habillageFacecam(entree(c)).entree).not.toHaveProperty("echelleSousTitres");
    expect(image(c)).not.toHaveProperty("echelleTexte");
  });

  it.each([true, false])("passage retiré (maison %s) : rien à l'image, le fichier de sous-titres reste complet", (maison) => {
    const c = commande({ retires: [{ debutSec: MOTS[3].debutSec, finSec: MOTS[8].finSec }] }, maison);
    const h = habillageFacecam(entree(c));
    expect(h.segments.flatMap((s) => s.mots.map((m) => m.mot))).toContain("relances");
    expect(vus(image(c, h.entree))).not.toContain("relances");
    expect(vus(image(c, h.entree))).toContain("repart");
    expect(vus(image(c, habillageFacecamRatio(entree(c), "1:1").entree))).not.toContain("relances");
  });

  it("une coupe avant le passage : les bornes restent celles de la prise, la même phrase est cachée", () => {
    const coupe = { id: "c1", type: "silence", debutSec: 0, finSec: MOTS[3].debutSec };
    const c = commande({ retires: [{ debutSec: MOTS[3].debutSec, finSec: MOTS[8].finSec }] }, true, { coupes: { auto: [coupe], retablies: [] } });
    const montes = MOTS.slice(3).map((m) => ({ ...m, debutSec: +(m.debutSec - coupe.finSec).toFixed(3), finSec: +(m.finSec - coupe.finSec).toFixed(3) }));
    const h = habillageFacecam(entree(c, { mots: montes }));
    expect(vus(image(c, h.entree))).not.toContain("relances");
    expect(vus(image(c, h.entree))).toContain("repart");
  });
});
