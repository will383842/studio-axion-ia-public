/**
 * Fiche D-23 (étapes 1 à 3) : les ordres de sous-titres, purs, puis à l'image (taille, couleur, passages retirés).
 * Aucun réseau, aucun appel Claude.
 */
import { describe, expect, it } from "vitest";
import { parametresComposition } from "@/briques/composition";
import { controlerSousTitres, elementDe } from "@/briques/sous-titres";
import { MODELE_FACE_CAMERA_2027, COULEURS_FACE_CAMERA_2027 } from "@/briques/sous-titres/face-camera-2027";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { habillageFacecamRatio } from "@/moteurs/montage-facecam/declinaisons";
import { habillageFacecam, recetteFacecam, sousTitresMaisonDe, type EntreeHabillageFacecam } from "@/moteurs/montage-facecam/habillage";
import { lireReglagesMonteur, reglagesMonteurVides, type EtatMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { avancerChaine, etatChaineInitial, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { scenarioComplet, TOURS_MAX } from "./aide-chaine";
import { appliquerHabillage, ordresSimples, PHRASE_COUT, reponseDirecte, TAILLE, type ContexteHabillage } from "@/moteurs/montage-facecam/monteur/ordres-habillage";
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

describe("D-23 · la question de coût, et elle seule", () => {
  it.each(["Ajoute un texte : quel prix pour ta liberté ?", "Quel que soit le coût, enlève la dernière phrase", "Mets une carte : combien coûte une mauvaise décision"])(
    "une demande qui parle d'un coût reste une demande : %s",
    (demande) => expect(reponseDirecte(demande)).toBeNull(),
  );

  it.each([
    "Combien a coûté cette vidéo ?",
    "Combien ça coûte ?",
    "Combien ça m'a coûté ?",
    "Combien m'a coûté cette vidéo",
    "Combien coûte la vidéo ?",
    "Combien j'ai dépensé pour cette vidéo ?",
    "Ça coûte combien ?",
    "Quel est le coût de la vidéo ?",
    "C'est quoi le prix de cette vidéo ?",
    "Coût de la vidéo ?",
  ])("la question seule a sa réponse toute faite : %s", (demande) => expect(reponseDirecte(demande)).toBe(PHRASE_COUT));
});

describe("D-23 · « retire-les ici »", () => {
  it("avec l'instant courant : la phrase dite à cet instant ; sans instant : Claude décide", () => {
    expect(ordresSimples("retire-les ici", { mots, instantSec: 3 })).toEqual(simples("retire-les à 0:03"));
    expect(ordresSimples("retire les sous-titres ici", { mots, instantSec: 3 })).toEqual(simples("retire-les à 0:03"));
    expect(ordresSimples("retire-les ici", { mots })).toBeNull();
  });
});

describe("D-23 · sous-titres corrigés à la main", () => {
  it("le passage retiré reste caché, et une ancienne marque ne survit pas", async () => {
    const m = scenarioComplet();
    const commandeRetiree = { ...m.commande, entrees: { ...m.commande.entrees, facecamMonteur: { sousTitres: { retires: [{ debutSec: 5, finSec: 6 }] } } } };
    const groupe = (debutSec: number, mot: string) => ({ id: `g${debutSec}`, debutSec, finSec: debutSec + 1, mots: [{ mot, debutSec, finSec: debutSec + 1 }] });
    // Corrigés à la main : le premier garde la marque d'un ordre annulé depuis, le second a perdu la sienne.
    let etat: EtatChaine = { ...etatChaineInitial(), sousTitres: [{ ...groupe(1, "avant"), masque: true } as never, groupe(5, "retiré")] };
    for (let i = 0; i < TOURS_MAX && !etat.fini && !etat.echec; i++) etat = JSON.parse(JSON.stringify(await avancerChaine(etat, commandeRetiree, m.ctx, m.deps))) as EtatChaine;
    expect(etat.fini).toBe(true);
    const vus = etat.habillage!.base.segments as { mots: { mot: string }[]; masque?: boolean }[];
    expect(vus.map((s) => [s.mots[0].mot, s.masque ?? false])).toEqual([["avant", false], ["retiré", true]]);
  });
});

describe("D-23 · la largeur des lignes", () => {
  const LONGS = dire("Extraordinairement, l'automatisation personnalisée transformera professionnellement vos communications administratives hebdomadaires.", 0.6);
  it("à la plus grande taille, aucun groupe ne dépasse la zone libre ni ne rapetisse, dans aucun format", () => {
    const c = commande({ taillePct: TAILLE.max });
    const e = entree(c, { mots: LONGS });
    for (const h of [habillageFacecam(e), ...(["4:5", "1:1", "16:9"] as const).map((r) => habillageFacecamRatio(e, r))]) {
      const donnees = image(c, h.entree);
      expect(controlerSousTitres(donnees).map((a) => a.code), h.entree.ratio).not.toContain("debordement-sous-titres");
      // Le dessin rétrécit une ligne trop large : le groupement doit l'avoir évité. La référence est un mot court.
      const groupes = donnees.segments.filter((s) => s.mots.length > 1);
      const pleine = elementDe(donnees, { ...donnees.segments[0], mots: [{ mot: "a", debutSec: 0, finSec: 1 }] }, 1).taillePx;
      for (const s of groupes) expect(elementDe(donnees, s, s.finSec).taillePx, `${h.entree.ratio} ${s.mots.map((m) => m.mot).join(" ")}`).toBeCloseTo(pleine, 1);
    }
  });
});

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

describe("la consigne du monteur habillé", () => {
  it("décrit les opérations d'habillage au lieu d'écrire « undefined »", async () => {
    const { roleMonteurHabillage } = await import("@/moteurs/montage-facecam/monteur/role");
    for (const type of ["styleSousTitres", "niveauAnimation", "volumeBruitages"]) expect(roleMonteurHabillage.consigne).toContain(type);
    expect(roleMonteurHabillage.consigne).not.toContain("undefined");
  });
});
