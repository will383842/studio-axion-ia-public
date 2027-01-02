/** Paliers d'allumage du face caméra (fiche A-15a). Règle pure : aucune base, aucun réseau. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALLUMAGE, type EtatAllumage, estAllume, estReservee, type LigneAllumage, type Palier, raisonRefusAllumage } from "@/domaine/facecam-allumage";
import { REGLAGES_FACECAM } from "@/domaine/facecam-reglages";

const ORDRE: Palier[] = ["1-essais", "1-publiable", "2", "3", "4", "hors-palier"];
const ligne = (cle: string): LigneAllumage => ALLUMAGE.find((l) => l.cle === cle)!;
/** Une clé concrète pour un motif. */
const concrete = (cle: string) => (cle.endsWith(".*") ? `${cle.slice(0, -1)}essai` : cle);
const reglage = (cle: string) => REGLAGES_FACECAM.find((r) => r.cle === cle)!;
const valeurAllumee = (cle: string): unknown => (cle === "facecam.imagesClaude" ? "masquees" : reglage(cle).genre === "interrupteur" ? true : "choisie");
const valeurEteinte = (cle: string): unknown => (reglage(cle).genre === "interrupteur" ? false : reglage(cle).defaut);

const vide: EtatAllumage = { valeurs: {}, capacites: [], preuves: [], valides: [] };
/** Ces clés sont allumées et vérifiées ; toutes les preuves et capacités sont là. */
const apresAvoir = (...cles: string[]): EtatAllumage => ({
  valeurs: Object.fromEntries(cles.map((c) => [c, valeurAllumee(c)])),
  capacites: ALLUMAGE.flatMap((l) => (l.capacites ?? []).map((c) => `${c.conteneur}:${c.nom}`)),
  preuves: ALLUMAGE.map((l) => l.cle),
  valides: cles,
});
const demander = (cle: string, etat: EtatAllumage, valeur: unknown = valeurAllumee(cle)) => raisonRefusAllumage([{ cle, valeur }], etat);
const COUT = "facecam.coutNonBloquant";

describe("table des paliers", () => {
  it("chaque clé du registre a une ligne, et chaque ligne a sa clé", () => {
    expect(ALLUMAGE.map((l) => l.cle).sort()).toEqual(REGLAGES_FACECAM.map((r) => r.cle).sort());
  });

  it("rang unique dans son palier, clés d'avant connues, plus basses, sans cycle", () => {
    const rangs = ALLUMAGE.filter((l) => l.palier !== "hors-palier").map((l) => `${l.palier}/${l.rang}`);
    expect(new Set(rangs).size).toBe(rangs.length);
    for (const l of ALLUMAGE) {
      for (const a of l.apres) {
        const avant = ligne(a);
        expect(avant, `${l.cle} -> ${a}`).toBeDefined();
        expect(ORDRE.indexOf(avant.palier)).toBeLessThanOrEqual(ORDRE.indexOf(l.palier));
        // Un rang plus petit dans le même palier : aucun cycle possible.
        if (avant.palier === l.palier) expect(avant.rang).toBeLessThan(l.rang);
      }
    }
  });

  it("les réglages déjà en service sont hors palier, inchangés", () => {
    for (const r of REGLAGES_FACECAM.filter((r) => r.existant)) {
      expect(ligne(r.cle)).toMatchObject({ palier: "hors-palier", verification: "inchangé" });
    }
  });

  it("le rang 15 est celui des relevés, le rang 14 reste libre", () => {
    const essais = ALLUMAGE.filter((l) => l.palier === "1-essais").sort((a, b) => a.rang - b.rang);
    expect(essais.map((l) => l.rang)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15]);
    expect(essais.at(-1)!.cle).toBe("facecam.relevesExploitation");
  });

  it("dit que la clé d'exécution à part n'a aucun effet sans la variable du conteneur", () => {
    expect(ligne("facecam.executionSeparee").verification).toContain("STUDIO_ALIGNEUR_EXECUTION_SEPAREE");
    expect(ligne("facecam.controlePlace").verification).toContain("STUDIO_ALIGNEUR_COEFFICIENT_PLACE");
  });
});

describe("estAllume", () => {
  it("un interrupteur ne s'allume que par le booléen", () => {
    expect(estAllume("facecam.ecranUnique", true)).toBe(true);
    for (const v of ["true", 1, {}, false, null, undefined]) expect(estAllume("facecam.ecranUnique", v)).toBe(false);
  });

  it("une donnée est allumée quand elle s'écarte de son défaut", () => {
    expect(estAllume("facecam.monMateriel", [])).toBe(false);
    expect(estAllume("facecam.monMateriel", ["trepied"])).toBe(true);
    expect(estAllume("facecam.seuilAlerteCentimes", 10)).toBe(false);
    expect(estAllume("facecam.styleVerrouille", null)).toBe(false);
    expect(estAllume("facecam.imagesClaude", "masquees")).toBe(true);
    expect(estAllume("facecam.imagesClaude", "aucune")).toBe(false);
    expect(estAllume("facecam.imagesClaude", "toutes")).toBe(false);
  });
});

describe("refus d'allumage", () => {
  it("clé inconnue", () => {
    expect(raisonRefusAllumage([{ cle: "facecam.inventee", valeur: true }], apresAvoir(COUT))).toBe("Ce réglage n'existe pas : facecam.inventee");
  });

  it("deux d'un coup", () => {
    const etat = apresAvoir(COUT);
    expect(demander("facecam.executionSeparee", etat)).toBeNull();
    expect(demander("facecam.controleCommun", etat)).toBeNull();
    const deux = ["facecam.executionSeparee", "facecam.controleCommun"].map((cle) => ({ cle, valeur: true }));
    expect(raisonRefusAllumage(deux, etat)).toBe("Un seul réglage à la fois.");
  });

  it("tant que le coût peut bloquer, seul ce réglage s'allume", () => {
    expect(demander(COUT, vide)).toBeNull();
    expect(demander("facecam.controleCommun", vide)).toBe("Allumez d'abord “ne jamais bloquer une vidéo pour son coût”.");
  });

  it("il manque le précédent : le refus le nomme", () => {
    expect(demander("facecam.arretClair", apresAvoir(COUT, "facecam.controleCommun"))).toBe("Il faut d'abord allumer : facecam.ecranUnique");
  });

  it("allumé mais pas vérifié : on attend, même pour l'écriture de la même clé suivante", () => {
    const etat = { ...apresAvoir(COUT, "facecam.controleCommun"), valides: [COUT] };
    expect(demander("facecam.ecranUnique", etat)).toBe("Le réglage précédent n'a pas fini sa vérification : facecam.controleCommun");
    expect(demander("facecam.controleCommun", etat)).toBeNull();
  });

  it("les réglages déjà en service ne comptent pas comme non vérifiés", () => {
    const etat = apresAvoir(COUT);
    etat.valeurs["facecam.aligneur.reel"] = true;
    etat.valeurs["facecam.gardeJours.prises"] = 30;
    expect(demander("facecam.controleCommun", etat)).toBeNull();
  });

  it("preuve absente : les images ne partent pas", () => {
    const etat = { ...apresAvoir(COUT, "facecam.controleCommun"), preuves: [] };
    expect(demander("facecam.imagesClaude", etat)).toBe(`Preuve manquante : ${ligne("facecam.imagesClaude").preuve}`);
    expect(demander("facecam.imagesClaude", etat, "aucune")).toBeNull();
  });

  it("capacité absente", () => {
    const etat = { ...apresAvoir(COUT, "facecam.executionSeparee", "rendu.jetonCommun"), capacites: ["rendu:image.gardes-visage"] };
    expect(demander("facecam.gardesVisage", etat)).toBe("Le serveur ne sait pas encore faire : image.gardes-visage");
    expect(demander("facecam.gardesVisage", { ...etat, capacites: ["aligneur:image.gardes-visage"] })).toBeNull();
  });

  it("éteindre n'est jamais refusé", () => {
    for (const l of ALLUMAGE) {
      const cle = concrete(l.cle);
      expect(raisonRefusAllumage([{ cle, valeur: valeurEteinte(l.cle) }], vide), cle).toBeNull();
    }
    const deux = [COUT, "facecam.unifie"].map((cle) => ({ cle, valeur: false }));
    expect(raisonRefusAllumage(deux, vide)).toBeNull();
    expect(raisonRefusAllumage([{ cle: "facecam.inventee", valeur: false }], vide)).toBeNull();
  });
});

describe("clés réservées", () => {
  it("la liste exacte, et toute clé inconnue", () => {
    const attendues = [
      COUT, "facecam.executionSeparee", "rendu.jetonCommun", "facecam.styleVerrouille", "facecam.imagesClaude", "facecam.unifie",
      "facecam.chat.confirmation", "facecam.chat.ordresHabillage", "facecam.chat.ordresMontage", "facecam.suppressionComplete",
      "formats.masques", "facecam.modele.*", "facecam.effort.*",
    ];
    expect(ALLUMAGE.filter((l) => l.reservee).map((l) => l.cle).sort()).toEqual([...attendues].sort());
    for (const cle of attendues) expect(estReservee(concrete(cle)), cle).toBe(true);
    expect(estReservee("facecam.inventee")).toBe(true);
    expect(estReservee("facecam.ecranUnique")).toBe(false);
  });
});

describe("mode d'emploi", () => {
  it("mêmes clés et même ordre que la table", () => {
    const doc = readFileSync(join(process.cwd(), "docs/facecam/allumage.md"), "utf8");
    const dansLeDoc = [...doc.matchAll(/^\| (\d+) \| `([^`]+)` \|/gm)].map((m) => `${m[1]} ${m[2]}`);
    const dansLaTable = [...ALLUMAGE]
      .sort((a, b) => ORDRE.indexOf(a.palier) - ORDRE.indexOf(b.palier) || a.rang - b.rang)
      .map((l) => `${l.rang} ${l.cle}`);
    expect(dansLeDoc).toEqual(dansLaTable);
  });
});

describe("le dernier palier, dans l'ordre (A-15b)", () => {
  const UNIFIE = "facecam.unifie";
  const CHAT = "facecam.chat.confirmation";
  const AVANT_UNIFIE = ["facecam.controleCommun", "facecam.styleVerrouille", "facecam.renduSurPiste", "facecam.animation.etape", CHAT];
  const MASQUE = "formats.masques";
  const masquer = (formats: string[], etat: EtatAllumage) => demander(MASQUE, etat, formats);

  it("le générateur unique ne s'allume pas juste après le coût", () => {
    expect(demander(UNIFIE, apresAvoir(COUT))).toBe(`Il faut d'abord allumer : ${AVANT_UNIFIE.join(", ")}`);
  });

  it.each(AVANT_UNIFIE)("sans %s, le générateur unique est refusé et la marche est nommée", (manque) => {
    const etat = apresAvoir(COUT, ...AVANT_UNIFIE.filter((c) => c !== manque));
    expect(demander(UNIFIE, etat)).toBe(`Il faut d'abord allumer : ${manque}`);
  });

  it.each(["facecam.ecranUnique", "facecam.chat.ordresMontage"])("sans %s, la confirmation du chat est refusée", (manque) => {
    const avant = ["facecam.ecranUnique", "facecam.chat.ordresMontage"];
    const etat = apresAvoir(COUT, ...avant.filter((c) => c !== manque));
    expect(demander(CHAT, etat)).toBe(`Il faut d'abord allumer : ${manque}`);
    expect(demander(CHAT, apresAvoir(COUT, ...avant))).toBeNull();
  });

  it("le calage doit être lisible par le conteneur", () => {
    const etat = apresAvoir(COUT, ...AVANT_UNIFIE);
    expect(demander(UNIFIE, etat)).toBeNull();
    expect(demander(UNIFIE, { ...etat, capacites: [] })).toBe("Le serveur ne sait pas encore faire : aligner.modele");
    expect(demander(UNIFIE, { ...etat, capacites: ["rendu:aligner.modele"] })).toBe("Le serveur ne sait pas encore faire : aligner.modele");
  });

  it("l'ancien format ne se masque pas avant le générateur unique", () => {
    expect(masquer(["facecam-animee"], apresAvoir(COUT))).toBe("Il faut d'abord allumer : facecam.unifie");
    expect(masquer(["autre", "facecam-animee"], apresAvoir(COUT))).toBe("Il faut d'abord allumer : facecam.unifie");
    expect(masquer(["autre"], apresAvoir(COUT))).toBeNull();
    expect(masquer(["facecam-animee"], apresAvoir(COUT, UNIFIE))).toBeNull();
  });

  it("retirer un format de la liste n'est jamais refusé, même avec une marche non vérifiée", () => {
    const etat: EtatAllumage = { ...vide, valeurs: { [MASQUE]: ["facecam-animee", "autre"], "facecam.controleCommun": true } };
    expect(masquer(["facecam-animee"], etat)).toBeNull();
    expect(masquer(["autre"], etat)).toBeNull();
    expect(masquer([], etat)).toBeNull();
  });

  it("un format déjà masqué n'est pas rejugé quand la liste s'allonge d'un autre", () => {
    const etat = apresAvoir(COUT);
    etat.valeurs[MASQUE] = ["facecam-animee"];
    etat.valides = [COUT, MASQUE];
    expect(masquer(["facecam-animee", "autre"], etat)).toBeNull();
  });

  it("le mode d'emploi dit les mêmes marches d'avant", () => {
    const doc = readFileSync(join(process.cwd(), "docs/facecam/allumage.md"), "utf8");
    for (const cle of [UNIFIE, CHAT]) {
      const rangee = doc.split("\n").find((l) => l.startsWith(`| ${ligne(cle).rang} | \`${cle}\``))!;
      const avant = rangee.split("|")[4];
      expect([...avant.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((n) => n.startsWith("facecam."))).toEqual([...ligne(cle).apres]);
      for (const c of ligne(cle).capacites ?? []) expect(avant).toContain(`\`${c.nom}\``);
    }
    expect(doc).toContain("## Le dernier palier, pas à pas");
  });
});

describe("RELECTURE-87 · estReservee est appelée à l'allumage", () => {
  const tout: EtatAllumage = { valeurs: { "facecam.coutNonBloquant": true }, capacites: [], preuves: [], valides: [] };
  it("l'écran et le chat n'allument jamais une clé réservée ; la session déployeuse garde la règle d'avant", () => {
    const demande = [{ cle: "facecam.coutNonBloquant", valeur: true }];
    for (const par of ["ecran", "chat"] as const) expect(raisonRefusAllumage(demande, tout, par)).toBe("Ce réglage ne se change ni à l'écran ni au chat : facecam.coutNonBloquant");
    expect(raisonRefusAllumage(demande, { ...tout, valeurs: {} })).toBeNull();
    expect(raisonRefusAllumage([{ cle: "facecam.coutNonBloquant", valeur: false }], tout, "chat")).toBeNull();
  });
});

describe("D-16c · la scène inventée exige ses marches", () => {
  it("animations à part, rendu sur piste, capacité du rendu, oui exprès", () => {
    const l = ALLUMAGE.find((x) => x.cle === "facecam.animation.sceneOriginale")!;
    expect(l.apres).toEqual(["facecam.animation.etape", "facecam.renduSurPiste"]);
    expect(l.capacites).toEqual([{ nom: "facecam-animation.scene", conteneur: "rendu" }]);
    expect(JSON.stringify(l)).toContain("oui exprès du propriétaire");
  });
});
