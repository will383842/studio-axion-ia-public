/** C-17 : les lignes « peau », « netteté du visage », « visage présent » du bilan. */
import { describe, expect, it } from "vitest";
import { lignesBilanImage, type MesuresBilanImage } from "@/moteurs/montage-facecam/bilan-image";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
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
