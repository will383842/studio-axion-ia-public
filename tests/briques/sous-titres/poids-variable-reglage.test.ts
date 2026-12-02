/**
 * FICHE br-poids-variable-v1 · réglage `sousTitres.poidsVariable.<générateur>` (X1-01), ÉTEINT par défaut.
 *
 * Le module est PUR : la lecture est INJECTÉE. Seul `true` exact allume ; `"true"`, `1`, un objet, une liste, `null`,
 * `undefined` et une lecture en échec restent éteints. Sans pose, le style reçu est rendu tel quel (même référence).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CommandeFabrication, StylesResolus, ValeurStyleSousTitres } from "@/domaine/types";
import { STYLE_SOUS_TITRES_AVOCAT } from "@/donnees/elements-avocat";
import { styleSousTitresDemo } from "@/moteurs/montage-demo-facecam/chaine";
import {
  clePoidsVariable,
  estPoidsVariableAllume,
  GENERATEURS_POIDS_VARIABLE,
  PREFIXE_CLE_POIDS_VARIABLE,
  poidsVariableAllume,
  styleAvecPoidsVariable,
  stylesAvecPoidsVariable,
  valeurAvecPoidsVariable,
  type LireReglage,
} from "@/services/poids-variable-reglage";

type Appel = { cle: string; defaut: unknown };

function lecteur(valeur: unknown, appels: Appel[] = []): LireReglage {
  return async (cle, defaut) => {
    appels.push({ cle, defaut });
    return valeur;
  };
}

describe("clé `sousTitres.poidsVariable.<générateur>`", () => {
  it("le préfixe est `sousTitres.poidsVariable`", () => {
    expect(PREFIXE_CLE_POIDS_VARIABLE).toBe("sousTitres.poidsVariable");
  });

  it("une clé par générateur, le générateur repris tel quel", () => {
    expect(GENERATEURS_POIDS_VARIABLE).toEqual(["facecam", "demo-facecam", "avocat", "cas-concret", "tutoriel-outil"]);
    for (const generateur of GENERATEURS_POIDS_VARIABLE) expect(clePoidsVariable(generateur)).toBe(`sousTitres.poidsVariable.${generateur}`);
    expect(clePoidsVariable("inconnu")).toBe("sousTitres.poidsVariable.inconnu");
  });
});

describe("seul `true` exact allume", () => {
  it("`true` allume et demande la clé du générateur avec le défaut `false`", async () => {
    for (const generateur of GENERATEURS_POIDS_VARIABLE) {
      const appels: Appel[] = [];
      await expect(poidsVariableAllume(generateur, lecteur(true, appels))).resolves.toBe(true);
      expect(appels).toEqual([{ cle: `sousTitres.poidsVariable.${generateur}`, defaut: false }]);
    }
  });

  it("tout le reste éteint, sans lever", async () => {
    for (const valeur of [false, "true", "false", 1, 0, {}, [], [true], { actif: true }, null, undefined]) {
      await expect(poidsVariableAllume("facecam", lecteur(valeur)), JSON.stringify(valeur)).resolves.toBe(false);
      expect(estPoidsVariableAllume(valeur)).toBe(false);
    }
    expect(estPoidsVariableAllume(true)).toBe(true);
    // Même prédicat sans lecteur : `poidsVariableAllume(true)` allume, le reste éteint.
    expect(poidsVariableAllume(true)).toBe(true);
    expect(poidsVariableAllume("true")).toBe(false);
  });

  it("une lecture en échec éteint (jamais d'exception)", async () => {
    const rejette: LireReglage = async () => {
      throw new Error("base injoignable");
    };
    const leve: LireReglage = () => {
      throw new Error("boum");
    };
    await expect(poidsVariableAllume("avocat", rejette)).resolves.toBe(false);
    await expect(poidsVariableAllume("avocat", leve)).resolves.toBe(false);
  });
});

describe("pose du drapeau dans le style", () => {
  const valeur: ValeurStyleSousTitres = { ...STYLE_SOUS_TITRES_AVOCAT };

  it("éteint : la valeur et le style reçus, à l'identique (même référence)", () => {
    expect(valeurAvecPoidsVariable(valeur, false)).toBe(valeur);
    const style = { id: "st", nom: "Avocat", valeur };
    expect(styleAvecPoidsVariable(style, false)).toBe(style);
    expect(styleAvecPoidsVariable(null, true)).toBeNull();
    expect(styleAvecPoidsVariable(undefined, true)).toBeUndefined();
  });

  it("allumé : `poidsVariable: true`, le reste du style inchangé, l'entrée jamais modifiée", () => {
    const copie = structuredClone(valeur);
    const pose = valeurAvecPoidsVariable(valeur, true)!;
    expect(pose.poidsVariable).toBe(true);
    expect(pose).toEqual({ ...valeur, poidsVariable: true });
    expect(valeur).toEqual(copie);
    expect(valeur.poidsVariable).toBeUndefined();
  });

  it("les styles d'une commande : seul `sousTitres` reçoit le drapeau", () => {
    const styles: StylesResolus = { sousTitres: { id: "st", nom: "Avocat", valeur } };
    expect(stylesAvecPoidsVariable(styles, false)).toBe(styles);
    const pose = stylesAvecPoidsVariable(styles, true);
    expect(pose.sousTitres?.valeur).toEqual({ ...valeur, poidsVariable: true });
    expect(styles.sousTitres?.valeur).toEqual(valeur);
  });
});

describe("démo facecam : le style reçu par la composition", () => {
  const commande = { styles: { sousTitres: { id: "st-avocat-v1", nom: "Avocat", valeur: { ...STYLE_SOUS_TITRES_AVOCAT } } }, prononciations: [], sousTitres: { base: "karaoke", intensite: "equilibre" } } as unknown as CommandeFabrication;

  it("éteint (défaut) : style identique, aucun `poidsVariable`", () => {
    const st = styleSousTitresDemo(commande)!;
    expect(st.style).toEqual(STYLE_SOUS_TITRES_AVOCAT);
    expect(st.style).not.toHaveProperty("poidsVariable");
    expect(styleSousTitresDemo(commande, false)).toEqual(st);
  });

  it("allumé : `poidsVariable: true`, le reste du style inchangé", () => {
    const st = styleSousTitresDemo(commande, true)!;
    expect(st.style).toEqual({ ...STYLE_SOUS_TITRES_AVOCAT, poidsVariable: true });
    expect(st.base).toBe("karaoke");
    expect(st.intensite).toBe("equilibre");
  });
});

describe("module pur", () => {
  const source = readFileSync(new URL("../../../src/services/poids-variable-reglage.ts", import.meta.url), "utf8");

  it("aucune lecture en base, aucun réseau, aucune horloge, aucun hasard", () => {
    expect(source).not.toMatch(/\blireParametre\s*\(|\bdepots\s*\(|\bfetch\s*\(|Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(/);
  });

  it("aucun import de service ni `server-only` : seuls des types", () => {
    expect(source).not.toMatch(/["']server-only["']|@\/services|@\/donnees|@\/fournisseurs/);
    for (const ligne of source.match(/^import .*$/gm) ?? []) expect(ligne).toContain('import type ');
  });
});
