/** A-13 : un seul contrôle de fin, chaque coche vient d'une mesure du fichier livré. Tout simulé. */
import { describe, expect, it } from "vitest";
import type { Travail } from "@/domaine/types";
import { ACCROCHES } from "@/moteurs/montage-facecam/accroches";
import { VERSION_CONTROLES, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import {
  bilanDeLaChaine,
  CADENCE_ATTENDUE,
  cochesDuBilan,
  controlerLivraison,
  controlesSupplementaires,
  VERSION_CONTROLE_FIN,
  type AttenduLivraison,
  type LigneControle,
} from "@/moteurs/montage-facecam/controle-fin";
import { avancerReexportFacecam, completerAvecDeclinaisons, etatRepriseFormats } from "@/moteurs/montage-facecam/declinaisons";
import { resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { commandeEssai, passerCommande, scenarioComplet, scenarioNu, type Scenario } from "./aide-chaine";

const BONNES: Record<string, number> = {
  dureeSec: 30, largeur: 1080, hauteur: 1920, fps: 25,
  bt709: 1, plageTv: 1, yuv420p: 1, faststart: 1, imageNoireTete: 0,
  audioHz: 48000, audioKbps: 240, lufs: -14.1, creteVraieDbtp: -1.6, debitKbps: 11000,
};
const attendu: AttenduLivraison = { ratio: "9:16", largeur: 1080, hauteur: 1920, dureeSec: 30, cadence: CADENCE_ATTENDUE };

const etats = (lignes: LigneControle[]) => Object.fromEntries(lignes.map((l) => [l.cle, l.etat]));
const juger = (m: Record<string, number>) => etats(controlerLivraison({ ...BONNES, ...m }, attendu));

/** Chaîne finie, habillée, avec les mesures données pour le fichier 9:16 livré. */
function etatLivre(mesures: Record<string, number> | undefined, o: Partial<EtatChaine> = {}): EtatChaine {
  return {
    version: "chaine-facecam-1",
    sauts: [],
    travaux: { cadrage: { id: "c", statut: "termine", essais: 0, resultat: { fichierCle: "m.mov", controles: { version: 2, noirs: [], niveauLufs: -14, decalageSynchroImages: 0 } } } },
    habillage: {
      cartes: [],
      base: { plans: [], segments: [{ debutSec: 0, finSec: 1, texte: "Bonjour" }], dureeSec: 30 },
      sortie: { fichierCle: "f.mp4", vignetteCle: "v.jpg", alertes: [], ...(mesures ? { mesures } : {}) },
    },
    fini: true,
    ...o,
  } as unknown as EtatChaine;
}

const avecBilan = (etat: EtatChaine, sousTitresDemandes = true): EtatChaine => ({ ...etat, controleFin: bilanDeLaChaine(etat, { sousTitresDemandes }) });
const rapport = (etat: EtatChaine) => resultatChaine(commandeEssai(), etat, false).sorties[0].rapportQualite;

describe("A-13 · mesures", () => {
  it("tout bon : réussi partout", () => {
    expect(new Set(Object.values(juger({})))).toEqual(new Set(["reussi"]));
  });

  it("mauvaise cadence, mauvaise taille, image noire : raté", () => {
    expect(juger({ fps: 30 }).cadence).toBe("rate");
    expect(juger({ largeur: 720 }).taille).toBe("rate");
    expect(juger({ imageNoireTete: 1 })["image-noire"]).toBe("rate");
  });

  it("seuils de durée, format, niveau et débits", () => {
    expect(juger({ dureeSec: 30.1 }).duree).toBe("reussi");
    expect(juger({ dureeSec: 30.4 }).duree).toBe("averti");
    expect(juger({ dureeSec: 31 }).duree).toBe("rate");
    expect(juger({ faststart: 0 }).format).toBe("averti");
    expect(juger({ lufs: -12 })["niveau-sonore"]).toBe("averti");
    expect(juger({ creteVraieDbtp: -0.5 })["niveau-sonore"]).toBe("averti");
    expect(juger({ debitKbps: 5000 }).debit).toBe("averti");
    expect(juger({ audioKbps: 128 })["debit-son"]).toBe("averti");
    expect(juger({ audioKbps: 192 })["debit-son"]).toBe("reussi");
  });

  it("son coupé : absent, non mesurable ou silence", () => {
    expect(juger({ audioHz: 0 })["son-coupe"]).toBe("rate");
    expect(juger({ lufs: -70 })["son-coupe"]).toBe("rate");
    expect(juger({ lufs: -Infinity })["son-coupe"]).toBe("rate");
    // Par HTTP, une mesure non finie arrive `null`.
    expect(juger({ lufs: null as unknown as number })["son-coupe"]).toBe("rate");
  });

  it("mesures absentes : « non fait », jamais « réussi »", () => {
    const lignes = controlerLivraison(undefined, attendu);
    expect(lignes.length).toBe(9);
    expect(new Set(lignes.map((l) => l.etat))).toEqual(new Set(["non-fait"]));
    expect(etats(controlerLivraison(BONNES, { ...attendu, dureeSec: Number.NaN })).duree).toBe("non-fait");
  });
});

describe("A-13 · coches et résultat", () => {
  it("vidéo muette : « son vérifié » n'est plus coché, et on avertit sans bloquer", () => {
    const muette = { ...BONNES, audioHz: 0, lufs: -70 };
    expect(rapport(etatLivre(muette)).verifie.son).toBe(true);
    const r = rapport(avecBilan(etatLivre(muette)));
    expect(r.verifie.son).toBe(false);
    expect(r.niveauSonoreLufs).toBe(-70);
    expect(r.alertes.filter((a) => a.code === "niveau-sonore").length).toBeGreaterThan(0);
    expect(r.alertes.some((a) => a.gravite === "bloquant")).toBe(false);
  });

  it("tout bon : coches vraies, mention et droits inchangés, bilan recopié dans le projet", () => {
    const etat = avecBilan(etatLivre(BONNES));
    expect(rapport(etat).verifie).toEqual({ image: true, son: true, sousTitres: true, mentionIA: false, droits: false });
    expect(rapport(etat).niveauSonoreLufs).toBe(-14.1);
    expect((resultatChaine(commandeEssai(), etat, false).projetMontage as { controleFin?: unknown }).controleFin).toEqual(etat.controleFin);
  });

  it("mesures absentes : coches vides", () => {
    const r = rapport(avecBilan(etatLivre(undefined)));
    expect([r.verifie.image, r.verifie.son]).toEqual([false, false]);
  });

  it("sous-titres : il faut l'habillage livré, un segment et la brique demandée", () => {
    expect(rapport(avecBilan(etatLivre(BONNES), false)).verifie.sousTitres).toBe(false);
    const sansSegment = etatLivre(BONNES);
    sansSegment.habillage!.base.segments = [];
    expect(rapport(avecBilan(sansSegment)).verifie.sousTitres).toBe(false);
  });

  it("un code d'alerte déjà présent dans la sortie n'est pas doublé", () => {
    const etat = etatLivre({ ...BONNES, lufs: -11 });
    etat.habillage!.sortie!.alertes = [{ code: "niveau-sonore", gravite: "attention", message: "déjà dit" }];
    expect(rapport(avecBilan(etat)).alertes.filter((a) => a.code === "niveau-sonore").map((a) => a.message)).toEqual(["déjà dit"]);
  });

  it("une alerte du même code n'en cache pas une autre : un défaut « raté » est toujours dit", () => {
    const etat = etatLivre({ ...BONNES, largeur: 720 });
    etat.habillage!.sortie!.alertes = [{ code: "export", gravite: "attention", message: "déjà dit" }];
    const messages = rapport(avecBilan(etat)).alertes.filter((a) => a.code === "export").map((a) => a.message);
    expect(messages).toHaveLength(2);
    expect(messages[1]).toContain("Taille de l'image");
  });

  it("une alerte « info » du même code ne cache pas un « à surveiller »", () => {
    const etat = etatLivre({ ...BONNES, lufs: -11 });
    etat.habillage!.sortie!.alertes = [{ code: "niveau-sonore", gravite: "info", message: "pour information" }];
    expect(rapport(avecBilan(etat)).alertes.filter((a) => a.code === "niveau-sonore")).toHaveLength(2);
  });

  it("image noire vue sur la piste montée seule : ratée, lue sur la piste", () => {
    const etat = etatLivre(BONNES);
    (etat.travaux.cadrage!.resultat as { controles: { noirs: unknown[] } }).controles.noirs = [{}];
    const l = avecBilan(etat).controleFin!.lignes.find((x) => x.cle === "image-noire")!;
    expect([l.etat, l.fichierLu]).toEqual(["rate", "piste-montee"]);
  });

  it("sans habillage : la piste montée est le fichier livré, ce qui n'y est pas est « non fait »", () => {
    const etat = etatLivre(undefined, { habillage: undefined, coupes: { dureeSortieSec: 30 } as EtatChaine["coupes"] });
    Object.assign(etat.travaux.cadrage!.resultat!, { largeur: 1080, hauteur: 1920, dureeSec: 30 });
    const b = avecBilan(etat).controleFin!;
    const e = etats(b.lignes);
    expect([e.duree, e.taille, e.cadence, e.format]).toEqual(["reussi", "reussi", "non-fait", "non-fait"]);
    expect(b.lignes.filter((l) => l.cle !== "synchronisation").every((l) => l.fichierLu === "piste-montee")).toBe(true);
    expect(cochesDuBilan(b, "9:16")).toEqual({ image: false, son: false, sousTitres: false });
  });

  it("synchro et animations : jamais cochées ici ; les contrôles supplémentaires s'ajoutent", () => {
    const ajout: LigneControle = { cle: "essai", ratio: "9:16", etat: "reussi", message: "ok", fichierLu: "video-livree" };
    controlesSupplementaires.push(() => [ajout]);
    const b = bilanDeLaChaine(etatLivre(BONNES), { sousTitresDemandes: true });
    controlesSupplementaires.pop();
    expect(b.version).toBe(VERSION_CONTROLE_FIN);
    expect(b.lignes).toContainEqual(ajout);
    expect(b.lignes.find((l) => l.cle === "synchronisation")).toMatchObject({ etat: "non-fait", fichierLu: "piste-montee", mesure: 0 });
    expect(b.lignes.find((l) => l.cle === "animations-hors-cadre")!.etat).toBe("non-fait");
    expect(VERSION_CONTROLES).toBe(2);
  });

  it("un format en 4:5 est contrôlé sur SA taille", () => {
    const cadrage = { id: "c45", statut: "termine", essais: 0, resultat: { fichierCle: "m45.mov", controles: { noirs: [] } } };
    const etat = etatLivre(BONNES, {
      declinaisons: {
        ratios: ["4:5"], plans: {}, cadrages: { "4:5": cadrage },
        habillages: { "4:5": { cartes: [], alertesControle: [], base: { plans: [], segments: [], dureeSec: 30 }, sortie: { fichierCle: "f45.mp4", vignetteCle: "v", alertes: [], mesures: { ...BONNES, largeur: 1080, hauteur: 1350 } } } },
      } as unknown as EtatChaine["declinaisons"],
    });
    const taille = (r: string) => avecBilan(etat).controleFin!.lignes.find((l) => l.cle === "taille" && l.ratio === r)!.etat;
    expect([taille("9:16"), taille("4:5")]).toEqual(["reussi", "reussi"]);
    const sortie45 = completerAvecDeclinaisons(resultatChaine(commandeEssai(), avecBilan(etat), false), avecBilan(etat)).sorties[1];
    expect(sortie45.rapportQualite.verifie).toMatchObject({ image: true, son: true, sousTitres: false });
  });
});

const allume = (scenario: Scenario, reglage: () => Promise<boolean> = async () => true): Scenario => () => {
  const m = scenario();
  return { ...m, deps: { ...m.deps, controleCommun: reglage } };
};

describe("A-13 · dans la chaîne", () => {
  it("la fonction est la dernière d'`avantControle`", () => {
    expect(ACCROCHES.avantControle.at(-1)!.name).toBe("controleDeFin");
  });

  it("réglage coupé ou illisible après un premier bilan : l'ancien bilan est effacé", async () => {
    for (const reglage of [async () => false, async () => Promise.reject(new Error("panne"))]) {
      const etat = avecBilan(etatLivre(BONNES));
      await ACCROCHES.avantControle.at(-1)!({ etat, commande: commandeEssai(), deps: { controleCommun: reglage } } as unknown as Parameters<(typeof ACCROCHES.avantControle)[number]>[0]);
      expect(etat).not.toHaveProperty("controleFin");
    }
  });

  for (const [nom, scenario] of [["seule", scenarioNu], ["complète", scenarioComplet]] as const) {
    it(`chaîne ${nom} : réglage éteint ou illisible, état, demandes et entrées strictement identiques`, async () => {
      const reference = await passerCommande(scenario);
      expect((await passerCommande(allume(scenario, async () => false))).sortie).toBe(reference.sortie);
      expect((await passerCommande(allume(scenario, async () => Promise.reject(new Error("panne"))))).sortie).toBe(reference.sortie);
    });

    it(`chaîne ${nom} : allumé, un bilan et aucune coche sans mesure derrière`, async () => {
      const m = scenario();
      const { etat } = await passerCommande(allume(scenario));
      expect(etat.fini).toBe(true);
      expect(etat.controleFin?.version).toBe(1);
      const r = completerAvecDeclinaisons(resultatChaine(m.commande, etat, false), etat);
      for (const s of r.sorties) {
        // Le rendu simulé ne mesure pas tout : rien n'est coché sans ligne mesurée.
        const vus = etats(etat.controleFin!.lignes.filter((l) => l.ratio === s.ratio));
        const mesure = (cles: string[]) => cles.every((c) => vus[c] === "reussi" || vus[c] === "averti");
        expect(s.rapportQualite.verifie.image).toBe(mesure(["duree", "taille", "cadence", "format", "image-noire"]));
        expect(s.rapportQualite.verifie.son).toBe(mesure(["son-coupe", "niveau-sonore"]));
      }
    });

    it(`chaîne ${nom} : commande lancée réglage éteint, relue allumé : même vidéo, avec son bilan`, async () => {
      const reference = await passerCommande(allume(scenario));
      const avant = await passerCommande(scenario);
      const { avancerChaine } = await import("@/moteurs/montage-facecam/chaine");
      for (let k = 1; k < avant.tours; k++) {
        const reprise = await passerCommande(allume(scenario), { tours: k, avancer: avancerChaine });
        expect(reprise.sortie, `arrêt après le tour ${k}`).toBe(reference.sortie);
      }
    });
  }
});

describe("A-13 · format ajouté après coup", () => {
  async function ajouter(controleCommun?: () => Promise<boolean>, ancienBilan?: EtatChaine["controleFin"]) {
    const m = scenarioComplet();
    const { etat } = await passerCommande(scenarioComplet);
    const fabrication = completerAvecDeclinaisons(resultatChaine(m.commande, etat, false), etat);
    const chaine = etatRepriseFormats(JSON.parse(JSON.stringify(fabrication.projetMontage)), ["4:5"])!;
    if (ancienBilan) chaine.controleFin = ancienBilan;
    let travail = { id: "t-2", type: "reexport", etapes: [], creeLe: new Date(0).toISOString(), parametres: { chaine } } as unknown as Travail;
    const deps = { ...m.deps, ...(controleCommun ? { controleCommun } : {}) };
    for (let i = 0; i < 80; i++) {
      const r = await avancerReexportFacecam(travail, m.commande, deps, i * 5_000);
      travail = r.travail;
      if (r.resultat) return { resultat: r.resultat, etat: travail.parametres!.chaine as EtatChaine };
    }
    throw new Error("format ajouté jamais fini");
  }

  it("éteint : aucun bilan, résultat identique", async () => {
    const a = await ajouter();
    const b = await ajouter(async () => false);
    expect(b.etat.controleFin).toBeUndefined();
    expect(b.resultat).toEqual(a.resultat);
  });

  it("réglage coupé ou illisible : un ancien bilan resté dans l'état ne fixe plus les coches", async () => {
    const reference = await ajouter();
    const ancien = bilanDeLaChaine(etatLivre(BONNES), { sousTitresDemandes: true, ratios: ["9:16"] });
    for (const reglage of [async () => false, async () => Promise.reject(new Error("panne"))]) {
      const r = await ajouter(reglage, ancien);
      expect(r.etat.controleFin).toBeUndefined();
      expect(r.resultat).toEqual(reference.resultat);
    }
  });

  it("allumé : le bilan ne juge que le format ajouté", async () => {
    const { etat, resultat } = await ajouter(async () => true);
    expect(new Set(etat.controleFin!.lignes.map((l) => l.ratio))).toEqual(new Set(["4:5"]));
    expect(resultat.sorties[0].rapportQualite.verifie.son).toBe(cochesDuBilan(etat.controleFin!, "4:5").son);
  });
});

describe("A-12 · couleurs de la prise", () => {
  const PHRASE = "Les couleurs de cette prise ne sont pas reconnues : l'image peut sortir verte ou violette. Filmez en HDR normal ou en SDR.";
  const avecSource = (source?: unknown, ratios?: readonly ("9:16" | "4:5")[]) => {
    const etat = etatLivre(BONNES);
    etat.travaux.passe = { id: "p", statut: "termine", essais: 0, resultat: { hdr: true, ...(source !== undefined ? { source } : {}) } };
    return bilanDeLaChaine(etat, { sousTitresDemandes: true, ...(ratios ? { ratios } : {}) }).lignes.filter((l) => l.cle === "couleurs-prise");
  };

  it("Dolby Vision sans conversion : averti, avec la phrase", () => {
    expect(avecSource({ conversion: "", dolbyVision: 5, rotation: 0 })).toMatchObject([{ ratio: "9:16", etat: "averti", message: PHRASE }]);
  });

  it("couleurs reconnues, Dolby Vision 8.4 compris : réussi", () => {
    for (const [conversion, dolbyVision] of [["", 0], ["hlg", 8], ["pq", 0]] as const) {
      expect(avecSource({ conversion, dolbyVision, rotation: 0 })).toMatchObject([{ ratio: "9:16", etat: "reussi" }]);
    }
  });

  it("champ absent ou mal formé : pas de ligne", () => {
    for (const source of [undefined, null, "hlg", 5]) expect(avecSource(source)).toEqual([]);
  });

  it("sur le 9:16 seul : jamais quand le bilan ne juge qu'un autre format", () => {
    const source = { conversion: "", dolbyVision: 5, rotation: 0 };
    expect(avecSource(source, ["4:5"])).toEqual([]);
    expect(avecSource(source, ["9:16", "4:5"])).toHaveLength(1);
  });
});
