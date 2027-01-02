/** Fiche D-20d : les quatre derniers champs et le geste sur « mon style ». Module pur. */
import { describe, expect, it } from "vitest";
import { STYLE_NEUTRE, schemaStyleVerrouille, type StyleVerrouille } from "@/domaine/facecam-style";
import { appliquerReglages, champsOuverts, lireGesteStyle, lireReglages, phraseReglages } from "@/domaine/reglages-facecam-ecran";

const style = (x: (s: StyleVerrouille) => void = () => {}): StyleVerrouille => {
  const s = structuredClone(STYLE_NEUTRE);
  x(s);
  return s;
};

describe("D-20d · lecteurs, phrases, application", () => {
  it("les quatre champs sont lus et dits", () => {
    const r = lireReglages({ lumiereStable: true, dents: "claire", montrerVisage: true, volumeBruitages: -3 });
    expect(r).toEqual({ valeurs: { lumiereStable: true, dents: "claire", montrerVisage: true, volumeBruitages: -3 }, erreurs: {} });
    expect(phraseReglages(r.valeurs)).toBe("Lumière : stable ; dents : claires ; visage avant / après : montré ; bruitages : doux.");
    expect(phraseReglages({ lumiereStable: false })).toBe("Lumière : telle que filmée.");
  });

  it("un volume hors des cinq crans, un texte, NaN, un mot inconnu : refus par champ", () => {
    for (const volumeBruitages of [4, "3", NaN]) expect(Object.keys(lireReglages({ volumeBruitages }).erreurs)).toEqual(["volumeBruitages"]);
    expect(Object.keys(lireReglages({ lumiereStable: "oui", dents: "vert", montrerVisage: 1 }).erreurs).sort()).toEqual(["dents", "lumiereStable", "montrerVisage"]);
  });

  it("chaque champ s'ouvre avec ce qui le sert", () => {
    expect(champsOuverts({ style: style(), reglages: {} })).toEqual(["formats"]);
    const reglages = { "capacite.image.lumiere-stable": true, "capacite.image.planche": true, "facecam.bruitages": true };
    expect(champsOuverts({ style: style((s) => (s.visage.dentsActives = true)), reglages })).toEqual(["formats", "lumiereStable", "dents", "montrerVisage", "volumeBruitages"]);
  });

  it("appliquer : la lumière, les dents (avec leur interrupteur courant) et le volume ; « me montrer le visage » ne touche pas la vidéo", () => {
    const courant = style((s) => (s.visage.dentsActives = true));
    const apres = appliquerReglages({ styles: {}, valeurs: { lumiereStable: true, dents: "claire", volumeBruitages: 6 }, courant });
    const s = apres.styleVerrouille!;
    expect(schemaStyleVerrouille.safeParse(s).success).toBe(true);
    expect([s.visage.stabiliserLumiere, s.visage.dents, s.visage.dentsActives, s.bruitages.volume]).toEqual([true, "claire", true, 6]);
    expect(apres.styleOrigine).toMatchObject({ "visage.stabiliserLumiere": "video", "visage.dents": "video", "bruitages.volume": "video" });
    const styles = {};
    expect(appliquerReglages({ styles, valeurs: { montrerVisage: true }, courant })).toBe(styles);
  });
});

describe("D-20d · lireGesteStyle", () => {
  it("un geste et son numéro lu", () => {
    expect(lireGesteStyle({ garderPourMesVideos: true, numeroLu: 2, dents: "claire" })).toEqual({ geste: { garderPourMesVideos: true, numeroLu: 2 } });
    expect(lireGesteStyle({ garderCeTeint: true, numeroLu: 0 })).toEqual({ geste: { garderCeTeint: true, numeroLu: 0 } });
    expect(lireGesteStyle({ reprendreStyle: 3, numeroLu: 5 })).toEqual({ geste: { reprendreStyle: 3, numeroLu: 5 } });
    for (const brut of [null, {}, { numeroLu: 1 }, { dents: "claire" }]) expect(lireGesteStyle(brut)).toEqual({ geste: null });
  });

  it("deux gestes, un numéro absent ou faux, une valeur fausse : refus", () => {
    for (const brut of [
      { garderPourMesVideos: true, garderCeTeint: true, numeroLu: 1 },
      { garderPourMesVideos: true },
      { garderPourMesVideos: true, numeroLu: 1.5 },
      { garderPourMesVideos: false, numeroLu: 1 },
      { reprendreStyle: "2", numeroLu: 1 },
    ]) {
      const r = lireGesteStyle(brut);
      expect(r.geste).toBeNull();
      expect(r.erreur).toBeTruthy();
    }
  });
});
