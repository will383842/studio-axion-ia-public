/** Fiche D-20a : le schéma partagé des réglages simples du face caméra. Module pur. */
import { describe, expect, it } from "vitest";
import { STYLE_NEUTRE, schemaStyleVerrouille, type StyleVerrouille } from "@/domaine/facecam-style";
import { appliquerReglages, champsOuverts, CHAMPS, lireReglages, phraseReglages } from "@/domaine/reglages-facecam-ecran";
import type { CommandeFabrication } from "@/domaine/types";

const style = (x: (s: StyleVerrouille) => void = () => {}): StyleVerrouille => {
  const s = structuredClone(STYLE_NEUTRE);
  x(s);
  return s;
};

describe("D-20a · schéma des réglages", () => {
  it("treize champs, tous ouverts par un interrupteur", () => {
    expect(CHAMPS).toHaveLength(13);
    expect(CHAMPS.filter((c) => c.visible === "pas-encore")).toHaveLength(0);
    expect(CHAMPS.filter((c) => c.visible === "toujours")).toHaveLength(3);
  });

  it("chaque champ est jugé seul ; une valeur inventée est refusée", () => {
    const r = lireReglages({ niveauAnimation: "sobre", retouche: "max", formats: ["2:1"], placeSousTitres: "milieu" });
    expect(r.valeurs).toEqual({ niveauAnimation: "sobre", placeSousTitres: "milieu" });
    expect(Object.keys(r.erreurs).sort()).toEqual(["formats", "retouche"]);
  });

  it("les quatre derniers champs sont lus ; fermés, c'est le service qui les refuse", () => {
    expect(lireReglages({ dents: "claire" })).toEqual({ valeurs: { dents: "claire" }, erreurs: {} });
  });

  it("les formats contiennent toujours le 9:16 ; une valeur illisible ne lève rien", () => {
    expect(lireReglages({ formats: ["1:1"] }).valeurs.formats).toEqual(["9:16", "1:1"]);
    for (const brut of [null, undefined, 3, "x", []]) expect(lireReglages(brut)).toEqual({ valeurs: {}, erreurs: {} });
  });

  it("champs ouverts : seulement ceux dont l'interrupteur est allumé", () => {
    expect(champsOuverts({ style: style(), reglages: {} })).toEqual(["formats"]);
    expect(champsOuverts({ style: style((s) => (s.visage.retoucheActive = true)), reglages: { "dosageMotion.actif": true, "facecam.sousTitresMaison": true } })).toEqual(["niveauAnimation", "retouche", "placeSousTitres", "formats"]);
  });

  it("appliquer recopie l'interrupteur avec la valeur, et ne change pas l'objet reçu", () => {
    const courant = style((s) => {
      s.visage.retoucheActive = true;
      s.animation.parMinute = true;
    });
    const styles = { lut: null, styleVerrouille: style((s) => (s.numero = 3)) } as CommandeFabrication["styles"];
    const avant = structuredClone(styles);
    const apres = appliquerReglages({ styles, valeurs: { niveauAnimation: "sobre", retouche: "soigne", placeSousTitres: "milieu" }, courant });
    expect(styles).toEqual(avant);
    const s = apres.styleVerrouille!;
    expect(schemaStyleVerrouille.safeParse(s).success).toBe(true);
    expect([s.numero, s.animation.niveauParDefaut, s.animation.parMinute, s.visage.retouche, s.visage.retoucheActive, s.sousTitres.position, s.sousTitres.modeleId]).toEqual([3, "sobre", true, "soigne", true, "milieu", "face-camera-2027"]);
    expect(apres.dosageMotion).toBe("sobre");
    expect(apres.styleOrigine).toMatchObject({ "animation.niveauParDefaut": "video", "visage.retouche": "video", "sousTitres.position": "video" });
  });

  it("interrupteur absent du style courant : rien n'est allumé", () => {
    const s = appliquerReglages({ styles: {}, valeurs: { niveauAnimation: "sobre", retouche: "soigne" }, courant: style() }).styleVerrouille!;
    expect([s.animation.parMinute, s.visage.retoucheActive]).toEqual([undefined, undefined]);
  });

  it("aucune valeur : les mêmes styles", () => {
    const styles = { lut: null } as CommandeFabrication["styles"];
    expect(appliquerReglages({ styles, valeurs: {}, courant: style() })).toBe(styles);
  });

  it("la phrase dit les valeurs", () => {
    expect(phraseReglages({ niveauAnimation: "sobre", retouche: "soigne" })).toBe("Animations : posé ; visage : soigné.");
    expect(phraseReglages({ placeSousTitres: "milieu", formats: ["9:16", "1:1"] })).toBe("Sous-titres : au milieu ; formats : 9:16, 1:1.");
  });
});
