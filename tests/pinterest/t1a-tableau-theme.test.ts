/**
 * T1a · thème d'article → nom du tableau Pinterest : règles PURES (aucun dépôt, aucun réseau, aucune horloge).
 * Données fictives ; jamais un vrai nom de tableau du compte.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CLE_TABLEAUX_PAR_THEME,
  NOM_TABLEAU_MAX,
  THEMES_MAX,
  THEME_MAX,
  cleTheme,
  correspondanceEnObjet,
  correspondanceEnTexte,
  lireCorrespondanceTableaux,
  lireCorrespondanceTexte,
  nomsTableauxPinterest,
  tableauDuTheme,
  type Correspondance,
} from "@/domaine/epingles/tableau-theme";

/** Table construite comme le fait la lecture : clé = cleTheme, libellés à espaces réduits. */
function table(paires: [string, string][]): Correspondance {
  return new Map(paires.map(([theme, tableau]) => [cleTheme(theme), { theme, tableau }]));
}

describe("T1a · cleTheme", () => {
  it("minuscules, sans accents, « & » devient « et », ponctuation en un seul « - »", () => {
    expect(cleTheme("Comptabilité & Gestion")).toBe("comptabilite-et-gestion");
    expect(cleTheme("comptabilite-et-gestion")).toBe("comptabilite-et-gestion");
    expect(cleTheme("  COMPTABILITÉ   et   gestion  ")).toBe("comptabilite-et-gestion");
    expect(cleTheme("Idées / IA !")).toBe("idees-ia");
    expect(cleTheme("Pinterest 2026")).toBe("pinterest-2026");
  });

  it("chaîne vide ou faite d'espaces : clé vide, sans « - » au début ni à la fin", () => {
    expect(cleTheme("")).toBe("");
    expect(cleTheme("   ")).toBe("");
    expect(cleTheme(" - déjà - ")).toBe("deja");
  });
});

describe("T1a · lireCorrespondanceTableaux", () => {
  it("null ou undefined : table vide, sans erreur", () => {
    for (const brut of [null, undefined]) {
      const r = lireCorrespondanceTableaux(brut);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.table.size).toBe(0);
    }
  });

  it("un tableau JS, une chaîne ou un nombre : refus avec le message de forme", () => {
    for (const brut of [["Idées IA"], "Idées IA", 12]) {
      const r = lireCorrespondanceTableaux(brut);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.erreurs).toContain("La correspondance doit être une liste « thème → tableau ».");
    }
  });

  it("valeur non chaîne : refus qui nomme le thème fautif", () => {
    const r = lireCorrespondanceTableaux({ Compta: 12 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.join(" ")).toContain("« Compta »");
  });

  it("nom de tableau vide : refus", () => {
    expect(lireCorrespondanceTableaux({ Compta: "   " }).ok).toBe(false);
  });

  it("thème vide après cleTheme : refus", () => {
    const r = lireCorrespondanceTableaux({ "   ": "Idées IA" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.join(" ")).toContain("thème vide");
  });

  it("« Compta » et « compta » : même clé, refus « en double »", () => {
    const r = lireCorrespondanceTableaux({ Compta: "Idées IA", compta: "Guides pratiques" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.join(" ")).toMatch(/thème « \w+ » en double/);
  });

  it("thème ou nom de tableau trop long : refus", () => {
    expect(lireCorrespondanceTableaux({ ["a".repeat(THEME_MAX + 1)]: "Idées IA" }).ok).toBe(false);
    expect(lireCorrespondanceTableaux({ Compta: "b".repeat(NOM_TABLEAU_MAX + 1) }).ok).toBe(false);
  });

  it("mot interdit dans le thème ou le tableau : refus qui nomme le thème", () => {
    const ville = ["Gre", "noble"].join("");
    for (const entree of [{ [ville]: "Idées IA" }, { Compta: `Tableau ${ville}` }]) {
      const r = lireCorrespondanceTableaux(entree);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.erreurs.join(" ")).toMatch(/mot interdit/);
    }
  });

  it("prix FICTIF dans le tableau : refus qui nomme le thème", () => {
    const montant = "Offre " + "12" + " " + "€";
    const r = lireCorrespondanceTableaux({ Compta: montant });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erreurs.join(" ")).toContain("« Compta »");
      expect(r.erreurs.join(" ")).toMatch(/prix interdit/);
    }
  });

  it("plus de THEMES_MAX entrées : refus", () => {
    const trop = Object.fromEntries(Array.from({ length: THEMES_MAX + 1 }, (_, i) => [`Thème ${i}`, "Idées IA"]));
    expect(lireCorrespondanceTableaux(trop).ok).toBe(false);
  });

  it("une entrée fausse parmi trois bonnes : tout ou rien, ok: false", () => {
    const r = lireCorrespondanceTableaux({ Compta: "Idées IA", Guides: "Guides pratiques", Voyage: "   " });
    expect(r.ok).toBe(false);
  });

  it("trois entrées bonnes : table complète, espaces réduits", () => {
    const r = lireCorrespondanceTableaux({ "  Compta  ": "  Idées   IA  ", Guides: "Guides pratiques", IA: "Idées IA" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.table.get("compta")).toEqual({ theme: "Compta", tableau: "Idées IA" });
      expect(r.table.get("guides")).toEqual({ theme: "Guides", tableau: "Guides pratiques" });
      expect(r.table.size).toBe(3);
    }
  });
});

describe("T1a · lireCorrespondanceTexte", () => {
  it("lignes vides et « # note » ignorées", () => {
    const r = lireCorrespondanceTexte(["# note", "", "Compta = Idées IA", "  ", "Guides = Guides pratiques"].join("\n"));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.table.size).toBe(2);
  });

  it("premier « = » seulement : « A = B = C » donne le tableau « B = C »", () => {
    const r = lireCorrespondanceTexte("A = B = C");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.table.get("a")?.tableau).toBe("B = C");
  });

  it("ligne sans « = » : erreur avec son numéro", () => {
    const r = lireCorrespondanceTexte("Compta = Idées IA\nsans egal");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.join(" ")).toContain("ligne 2 : « Thème = Tableau » attendu");
  });

  it("mêmes contrôles que la lecture objet (prix refusé)", () => {
    const montant = "Offre " + "12" + " " + "€";
    expect(lireCorrespondanceTexte(`Compta = ${montant}`).ok).toBe(false);
  });

  it("deux lignes au même thème : refus avec le numéro de ligne, pas d'écrasement silencieux", () => {
    const r = lireCorrespondanceTexte("Compta = Idées IA\nGuides = Guides pratiques\nCompta = Comptes");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erreurs).toContain("ligne 3 : thème « Compta » en double");
      expect(r.erreurs.join(" ")).not.toContain("Comptes");
    }
  });

  it("doublon de cleTheme écrit autrement : refus avec le numéro de ligne", () => {
    const r = lireCorrespondanceTexte("Compta = Idées IA\n  COMPTA  = Guides pratiques");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs).toContain("ligne 2 : thème « COMPTA » en double");
  });
});

describe("T1a · aller-retour texte et objet", () => {
  const originale = table([
    ["Comptabilité & Gestion", "Guides pratiques"],
    ["Idées IA", "Idées IA"],
  ]);

  it("texte → table redonne la même correspondance", () => {
    expect(lireCorrespondanceTexte(correspondanceEnTexte(originale))).toEqual({ ok: true, table: originale });
  });

  it("objet → table redonne la même correspondance", () => {
    expect(lireCorrespondanceTableaux(correspondanceEnObjet(originale))).toEqual({ ok: true, table: originale });
  });

  it("le texte est trié par cleTheme", () => {
    expect(correspondanceEnTexte(originale)).toBe("Comptabilité & Gestion = Guides pratiques\nIdées IA = Idées IA");
  });
});

describe("T1a · tableauDuTheme", () => {
  const correspondance = table([
    ["Comptabilité & Gestion", "Guides pratiques"],
    ["Idées IA", "Idées IA"],
  ]);

  it("thème écrit autrement : trouve le tableau", () => {
    expect(tableauDuTheme("  COMPTABILITÉ et gestion  ", correspondance)).toEqual({ ok: true, tableau: "Guides pratiques" });
  });

  it("thème inconnu : refus, jamais le premier tableau de la table", () => {
    const r = tableauDuTheme("Jardinage", correspondance);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.raison).toContain("« Jardinage »");
      expect(r.raison).toContain("aucun tableau Pinterest associé");
      expect("tableau" in r).toBe(false);
    }
  });

  it("thème absent ou vide : refus « thème de l'article manquant »", () => {
    for (const theme of [undefined, null, "", "   "]) {
      const r = tableauDuTheme(theme, correspondance);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.raison).toBe("thème de l'article manquant : aucune épingle");
    }
  });
});

describe("T1a · nomsTableauxPinterest", () => {
  it("garde les tableaux publics, enlève déconnecté, autre réseau, sans « · » et doublons", () => {
    const canaux = [
      { id: "compte:pin:1", service: "pinterest", nom: "Compte · Idées IA" },
      { id: "compte:li:1", service: "linkedin", nom: "Compte · LinkedIn" },
      { id: "compte:pin:2", service: "pinterest", nom: "Compte · Guides pratiques", deconnecte: true },
      { id: "compte:pin:3", service: "pinterest", nom: "Compte · idées ia" },
      { id: "compte:pin:4", service: "pinterest", nom: "Sans séparateur" },
      { id: "compte:pin:5", service: "pinterest", nom: "Compte · Guides pratiques" },
      { id: "compte:autre:6", service: "pinterest", nom: "Compte · Ignoré" },
    ];
    expect(nomsTableauxPinterest(canaux)).toEqual(["Guides pratiques", "Idées IA"]);
  });

  it("nom avec plusieurs « · » : tout ce qui suit le premier est gardé", () => {
    const canaux = [{ id: "compte:pin:1", service: "pinterest", nom: "Compte · Idées · IA" }];
    expect(nomsTableauxPinterest(canaux)).toEqual(["Idées · IA"]);
  });
});

describe("T1a · garde du fichier source", () => {
  it("reste PUR : ni server-only, ni alias @, ni Date.now, ni fetch(", () => {
    const source = readFileSync("src/domaine/epingles/tableau-theme.ts", "utf8");
    expect(CLE_TABLEAUX_PAR_THEME).toBe("pinterest.tableaux_par_theme");
    expect(source).not.toContain("server-only");
    expect(source).not.toContain("@/");
    expect(source).not.toContain("Date.now");
    expect(source).not.toContain("fetch(");
  });
});
