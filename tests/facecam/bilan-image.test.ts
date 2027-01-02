/** C-17 : les lignes « peau », « netteté du visage », « visage présent » du bilan. */
import { describe, expect, it } from "vitest";
import { passerAccroches } from "@/moteurs/montage-facecam/accroches";
import { lignesBilanImage, type MesuresBilanImage } from "@/moteurs/montage-facecam/bilan-image";
import { avancerChaine, etatChaineInitial, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import type { OutilsMontage } from "@/briques/composition/montage";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import type { DemandeRendu, ServiceRendu } from "@/fournisseurs/types";
import type { CommandeFabrication } from "@/domaine/types";
import type { PassageFacecam } from "@/domaine/facecam";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { alertesAvecBilan, bilanDeLaChaine } from "@/moteurs/montage-facecam/controle-fin";

const instants = (pertes: number[]) => pertes.map((pertePct, i) => ({ sec: i * 10 + 2, pertePct }));
const nettete = (pertePct: number, pireSec = 42) => ({ pertePct, pireSec, images: 12 });
const presence = (pct: number, pireSec = 70) => ({ pct, pireSec });
const CIBLE = { L: 60, a: 15, b: 20 };

function etat(bilanImage: MesuresBilanImage | undefined, o: { peauLab?: number[]; passe?: Record<string, unknown>; habillage?: unknown; carre?: MesuresBilanImage } = {}): EtatChaine {
  const controles = { ...(o.peauLab ? { visage: { luminance: 120, teinteDeg: 50, peauLab: o.peauLab } } : {}), ...(bilanImage ? { bilanImage } : {}) };
  const t = (c: unknown) => ({ idTravail: "t", essais: 0, statut: "termine", resultat: { controles: c } });
  return {
    travaux: { cadrage: t(controles), ...(o.passe ? { passe: { idTravail: "p", essais: 0, statut: "termine", resultat: o.passe } } : {}) },
    sauts: [],
    version: "x",
    ...(o.habillage ? { habillage: o.habillage } : {}),
    ...(o.carre ? { declinaisons: { ratios: ["1:1"], cadrages: { "1:1": t({ bilanImage: o.carre }) } } } : {}),
  } as unknown as EtatChaine;
}
const de = (e: EtatChaine, cle: string, ratio = "9:16") => lignesBilanImage(e).find((l) => l.cle === cle && l.ratio === ratio);

describe("bilan de l'image", () => {
  it("éteint ou aligneur ancien : aucune ligne", () => {
    expect(lignesBilanImage(etat(undefined, { peauLab: [60, 15, 20], passe: { retoucheSautee: {} } }))).toEqual([]);
  });

  it("net, présent, au teint visé : trois coches", () => {
    const e = etat({ nettete: nettete(0.4), presence: presence(100), peauCible: CIBLE }, { peauLab: [60, 15, 20] });
    expect(lignesBilanImage(e).map((l) => [l.cle, l.etat])).toEqual([["peau", "reussi"], ["nettete-visage", "reussi"], ["visage-present", "reussi"]]);
    expect(de(e, "nettete-visage")!.message).toBe("Visage net.");
    expect(lignesBilanImage(e).every((l) => l.fichierLu === "piste-montee")).toBe(true);
  });

  it("un visage flou est dit avec son moment, au temps du montage", () => {
    const l = de(etat({ nettete: nettete(30) }), "nettete-visage")!;
    expect([l.etat, l.instantSec, l.message]).toEqual(["rate", 42, "Visage un peu flou à 0:42. Dites au monteur : reste en plan large ici."]);
    expect(de(etat({ nettete: nettete(15) }), "nettete-visage")!.etat).toBe("averti");
  });

  it("un visage trop blanc : rouge, jamais bloquant", () => {
    const e = etat({ peauCible: CIBLE, nettete: nettete(30), presence: presence(50) }, { peauLab: [69, 12, 14] });
    expect(de(e, "peau")).toMatchObject({ etat: "rate", message: "Visage plus clair que d'habitude." });
    const alertes = alertesAvecBilan(bilanDeLaChaine(e, { sousTitresDemandes: false }), "9:16", []);
    expect(alertes.filter((a) => a.gravite === "bloquant")).toEqual([]);
    expect(alertes.map((a) => a.message)).toEqual(expect.arrayContaining(["Visage plus clair que d'habitude."]));
  });

  it("un « à surveiller » n'est pas caché par une autre alerte d'image", () => {
    const bilan = bilanDeLaChaine(etat({ nettete: nettete(15) }), { sousTitresDemandes: false });
    const alertes = alertesAvecBilan(bilan, "9:16", [{ code: "defaut-visuel", gravite: "attention", message: "autre" }]);
    expect(alertes.some((a) => a.message.startsWith("Visage un peu flou"))).toBe(true);
  });

  it("sans teint visé : pas de ligne « peau »", () => {
    expect(de(etat({ nettete: nettete(1) }, { peauLab: [90, 0, 0] }), "peau")).toBeUndefined();
  });

  it("une mesure absente reste « non vérifiée », jamais un succès", () => {
    const e = etat({ nettete: null, presence: null, peauCible: CIBLE });
    expect(lignesBilanImage(e).map((l) => l.etat)).toEqual(["non-fait", "non-fait", "non-fait"]);
    expect(de(e, "nettete-visage")!.message).toBe("Netteté du visage : non vérifiée.");
  });

  it("le moment d'une absence est dit", () => {
    expect(de(etat({ presence: presence(80, 70) }), "visage-present")!.message).toBe("On ne voit pas votre visage à 1:10.");
  });

  it("une carte plein écran ne fait ni « visage absent » ni « flou »", () => {
    const habillage = { base: { supplements: { cartesPleinEcran: [{ debutSec: 40, finSec: 50, carteCle: "c" }] }, segments: [] } };
    const mesures: MesuresBilanImage = {
      presence: { pct: 90, pireSec: 41, dureeSec: 100, absences: [{ debutSec: 41, finSec: 49 }] },
      nettete: { pertePct: 5, pireSec: 42, images: 5, instants: instants([1, 1, 1, 1, 60]) },
    };
    const e = etat(mesures, { habillage });
    expect(de(e, "visage-present")!.etat).toBe("reussi");
    expect(de(e, "nettete-visage")).toMatchObject({ etat: "reussi" });
    expect(de(etat(mesures), "visage-present")!.etat).toBe("averti");
  });

  it("chaque format a son propre avis", () => {
    const e = etat({ nettete: nettete(1) }, { carre: { nettete: nettete(30) } });
    expect([de(e, "nettete-visage")!.etat, de(e, "nettete-visage", "1:1")!.etat]).toEqual(["reussi", "rate"]);
  });

  it("retouche du visage sautée : une seule ligne", () => {
    const e = etat({}, { passe: { retoucheSautee: { raison: "trop-long" } } });
    expect(lignesBilanImage(e).filter((l) => l.cle === "retouche-visage").map((l) => [l.etat, l.message])).toEqual([["averti", "Retouche du visage non appliquée."]]);
  });
});

/* Chaîne simulée avec deux effets spéciaux du monteur. */
const TEXTE = "Bonjour, je suis Will. Aujourd'hui je vous parle de la formation. Beaucoup de dirigeants pensent que l'intelligence artificielle est réservée aux grands groupes. C'est faux. Avec un financement OPCO, la formation peut être prise en charge.";

function commande(o: { lut?: boolean } = {}): CommandeFabrication {
  return {
    videoId: "v-fx",
    formatId: "facecam",
    moteurId: "montage-facecam",
    ratios: ["9:16"],
    dureeCibleSec: 60,
    script: { blocs: [], texteComplet: TEXTE },
    distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: "studio/prod/rush/v-fx/prise-1.mov", mime: "video/quicktime", dureeSec: 60, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false },
    styles: o.lut ? { lut: { id: "lut-will", intensite: 60 } } : { lut: null },
    medias: o.lut ? { "lut-will": { cle: "studio/prod/luts/will.cube", mime: "application/octet-stream" } } : {},
    entrees: {},
    reglages: {},
    plans: [],
    prononciations: [],
    sousTitres: { base: "simple", intensite: "equilibre" },
  } as unknown as CommandeFabrication;
}

function outilsRendu(service?: ServiceRendu): OutilsMontage & { soumises: DemandeRendu[] } {
  let t = 0;
  const simule = creerServiceRenduSimule(() => (t += 6_000));
  const rendu = service ?? simule;
  const soumises: DemandeRendu[] = [];
  return {
    soumises,
    rendu: () => ({ soumettre: async (d) => (soumises.push(d), rendu.soumettre(d)), etat: (id) => rendu.etat(id) }),
    recette: RECETTE_COMPOSITION_FACECAM,
    signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
    cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
  };
}

const VITRE: PassageFacecam = { id: "pas-vitre", type: "autre", debutSec: 3, finSec: 4.2, origine: "demande", ancre: { debutPriseSec: 3.4, finPriseSec: 4.6 }, operation: { type: "vitreBrisee", auMot: 20, dureeSec: 1.2, revele: "carte", texteCarte: "Le temps perdu", bruitage: true } } as unknown as PassageFacecam;
const PLI: PassageFacecam = { id: "pas-pli", type: "autre", debutSec: 10, finSec: 11, origine: "demande", ancre: { debutPriseSec: 10.5, finPriseSec: 11.5 }, operation: { type: "transitionEcran", auMot: 40, style: "ecran-plie", dureeSec: null } } as unknown as PassageFacecam;

describe("bilan de l'image et effets plein écran", () => {
  it("un visage absent pendant un effet rendu par la chaîne n'est pas dit", async () => {
    const deps = { facecam: creerFacecamSimule(), monteur: async () => ({ cartes: [], passages: [VITRE, PLI] }), habillage: outilsRendu() };
    let e = etatChaineInitial();
    for (let i = 0; i < 80 && !e.fini && !e.echec; i++) e = await avancerChaine(e, commande(), { travailId: "t-1", versionId: "ver-1" }, deps);
    const effets = e.habillage!.effets!;
    expect(effets.map((x) => x.id).sort()).toEqual(["pas-pli", "pas-vitre"]);
    for (const x of effets) {
      const absences = [{ debutSec: x.debutSec, finSec: x.finSec }];
      const mesures: MesuresBilanImage = { presence: { pct: 50, pireSec: x.debutSec, dureeSec: (x.finSec - x.debutSec) * 2, absences } };
      // Sans l'effet, la même mesure alerterait.
      expect(de(etat(mesures), "visage-present")!.etat).not.toBe("reussi");
      expect(de(etat(mesures, { habillage: e.habillage }), "visage-present")!.etat, x.id).toBe("reussi");
    }
  });
});

describe("C-17 : texte sur le visage", () => {
  const habillage = { cartes: [{ id: "c1", demande: { sortie: { cle: "k1" } } }], base: { plans: [], segments: [], dureeSec: 20, supplements: { cartesPleinEcran: [], ecransPartages: [{ carteCle: "k1", debutSec: 10, finSec: 14 }] } } };
  const avec = (e: EtatChaine, visageCache: { elementId: string }[]) => ({ ...e, visageCache }) as EtatChaine;

  it("un élément cache le visage : rouge, avec son moment, dit une seule fois", () => {
    const e = avec(etat({ nettete: nettete(0.4) }, { habillage }), [{ elementId: "c1" }]);
    expect(de(e, "texte-visage")).toMatchObject({ etat: "rate", message: "Un élément cache votre visage.", instantSec: 12 });
    const deja = { code: "defaut-visuel", gravite: "attention", message: "Un élément cache votre visage." } as const;
    const alertes = alertesAvecBilan(bilanDeLaChaine(e, { sousTitresDemandes: false }), "9:16", [deja]);
    expect(alertes.filter((a) => a.message === deja.message)).toHaveLength(1);
  });

  it("rien de relevé : aucune ligne (les sous-titres ne sont pas mesurés ici, rien n'est affirmé)", () => {
    expect(de(etat({ nettete: nettete(0.4) }, { habillage }), "texte-visage")).toBeUndefined();
  });

  it("bilan de l'image éteint : aucune ligne, même avec un élément relevé", () => {
    expect(lignesBilanImage(avec(etat(undefined, { habillage }), [{ elementId: "c1" }]))).toEqual([]);
  });
});

describe("C-17 : les sous-titres sur le visage comptent aussi", () => {
  const plans = [{ debutSec: 0, finSec: 20, priseDebutSec: 0, priseFinSec: 20, cadre: { x: 0, y: 0, largeur: 2160, hauteur: 3840 }, yeuxHauteur: 0.34, taille: 1 }];
  const echantillons = Array.from({ length: 100 }, (_, i) => ({ t: i / 5, yeuxX: 0.5, yeuxY: 0.34, boite: [0.35, 0.27, 0.3, 0.2], confiance: 1 }));
  async function bilan(centrePct: number, o: { allume?: boolean; sousTitres?: boolean; mesures?: boolean } = {}) {
    const e = etat(o.mesures === false ? undefined : { nettete: nettete(0.4) }, { habillage: { base: { supplements: { positionSousTitresPct: centrePct } } } });
    e.plans = plans as never;
    e.travaux.visages = { idTravail: "v", essais: 0, statut: "termine", resultat: { pisteVisageCle: "piste" } } as never;
    let lectures = 0;
    const deps = { controleCommun: async () => o.allume !== false, lireJsonGz: async () => (lectures++, { largeurSource: 2160, hauteurSource: 3840, echantillons }) };
    const commande = { briques: { "sous-titres": o.sousTitres !== false }, entrees: {}, styles: {}, reglages: {} };
    await passerAccroches("avantControle", { etat: e, commande, deps, ctx: {} } as never);
    return { ligne: e.controleFin?.lignes.find((l) => l.cle === "texte-visage"), lectures };
  }

  it("la ligne des sous-titres sur la bouche : rouge, avec son moment", async () => {
    expect((await bilan(38)).ligne).toMatchObject({ etat: "rate", message: "Les sous-titres passent sur votre visage.", instantSec: 10 });
  });

  it("élément ET sous-titres sur le visage : le moment montré est celui de l'élément", () => {
    const habillage = { cartes: [{ id: "c1", demande: { sortie: { cle: "k1" } } }], base: { plans: [], segments: [], dureeSec: 20, supplements: { cartesPleinEcran: [], ecransPartages: [{ carteCle: "k1", debutSec: 10, finSec: 14 }] } } };
    const e = { ...etat({ nettete: nettete(0.4) }, { habillage }), visageCache: [{ elementId: "c1" }], sousTitresSurVisage: [3] } as EtatChaine;
    expect(de(e, "texte-visage")).toMatchObject({ message: "Un élément cache votre visage.", instantSec: 12 });
  });

  it("sous le visage, ou sous-titres non demandés : aucune ligne", async () => {
    expect((await bilan(75)).ligne).toBeUndefined();
    expect((await bilan(38, { sousTitres: false })).ligne).toBeUndefined();
  });

  it("contrôle de fin ou bilan de l'image éteint : la piste n'est pas relue", async () => {
    expect((await bilan(38, { allume: false })).lectures).toBe(0);
    expect(await bilan(38, { mesures: false })).toEqual({ ligne: undefined, lectures: 0 });
  });
});
