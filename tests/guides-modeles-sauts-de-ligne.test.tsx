/** Guide livre : les « modèles » (prompt, courriel, trame) acceptent les sauts de ligne ; tous les autres champs et interdits restent inchangés. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApercuLivre } from "@/components/guides/apercu-livre";
import { jsonCanoniqueGuideV2, schemaContenuGuideV2, type ContenuGuideV2 } from "@/domaine/guides-pdf/guide-contenu-v2";
import { CONSIGNE_V2 } from "@/services/guides-redaction";
import { IA_AUTRICE } from "@/domaine/guides-pdf/controles-guide-v2";
import { normaliserPourControle } from "@/domaine/guides-pdf/guide-contenu";

const FIXTURE = (JSON.parse(readFileSync("tests/fixtures/guide-v2-exemple.json", "utf8")) as { contenu: ContenuGuideV2 }).contenu;
const avec = (texte: string): unknown => {
  const c = structuredClone(FIXTURE);
  c.modeles[0]!.texte = texte;
  return c;
};
const lire = (texte: string) => schemaContenuGuideV2.safeParse(avec(texte));
const BASE = "Bonjour,\nVoici la demande à traiter.\n\nMerci d'avance.";

describe("modeles[].texte : sauts de ligne", () => {
  it("un modèle avec des \\n est accepté et conservé", () => {
    const r = lire(BASE);
    expect(r.success).toBe(true);
    expect(r.success && r.data.modeles[0]!.texte).toBe(BASE);
  });
  it("\\r\\n et \\r deviennent \\n, les tabulations des espaces", () => {
    const r = lire("Ligne un\r\nLigne deux\rLigne trois\tfin");
    expect(r.success && r.data.modeles[0]!.texte).toBe("Ligne un\nLigne deux\nLigne trois fin");
  });
  it("au plus deux sauts de ligne consécutifs", () => {
    const r = lire("Un\n\n\n\n\nDeux\r\n\r\n\r\nTrois");
    expect(r.success && r.data.modeles[0]!.texte).toBe("Un\n\nDeux\n\nTrois");
  });
  it("les autres caractères de contrôle restent refusés dans un modèle", () => {
    for (const c of ["\u0000", "\u0007", "\u001B", "\u007F", "\u0085", " ", " ", "​", "‮"]) expect(lire(`Avant${c}après`).success, JSON.stringify(c)).toBe(false);
  });
  it("un modèle fait seulement de sauts de ligne est refusé", () => {
    expect(lire("\n\n \n").success).toBe(false);
  });
  it("la borne de longueur s'applique toujours", () => {
    expect(lire("a\n".repeat(800)).success).toBe(false);
  });
  it("les autres champs refusent toujours le saut de ligne", () => {
    for (const modif of [
      (c: ContenuGuideV2) => (c.conclusion = "Fin\nde guide."),
      (c: ContenuGuideV2) => (c.modeles[0]!.usage = "Usage\nsur deux lignes"),
      (c: ContenuGuideV2) => (c.modeles[0]!.titre = "Titre\nsur deux lignes"),
      (c: ContenuGuideV2) => (c.chapitres[0]!.paragraphes[0] = "Para\ngraphe"),
      (c: ContenuGuideV2) => (c.chapitres[0]!.encadres[0]!.texte = "Encadré\nmodèle"),
    ]) {
      const c = structuredClone(FIXTURE);
      modif(c);
      expect(schemaContenuGuideV2.safeParse(c).success).toBe(false);
    }
  });
  it("le JSON canonique garde les \\n (empreinte stable)", () => {
    const r = lire(BASE);
    expect(r.success && jsonCanoniqueGuideV2(r.data)).toContain("Bonjour,\\nVoici");
  });
});

describe("rendu du livre et consigne", () => {
  it("le bloc modèle garde les retours à la ligne (pre-wrap) et échappe le HTML", () => {
    const r = lire("Ligne <b>un</b>\nLigne deux\n\nLigne & trois");
    expect(r.success).toBe(true);
    if (!r.success) return;
    const html = renderToStaticMarkup(<ApercuLivre livre={{ version: 1, empreinte: "e", contenu: r.data }} statut="À valider" valider={async () => { throw new Error("non appelé"); }} />);
    expect(html).toMatch(/<pre class="[^"]*whitespace-pre-wrap[^"]*">Ligne &lt;b&gt;un&lt;\/b&gt;\nLigne deux\n\nLigne &amp; trois<\/pre>/);
  });
  it("la consigne autorise les retours à la ligne dans les modèles seulement", () => {
    expect(CONSIGNE_V2).toMatch(/retours? à la ligne/);
    expect(CONSIGNE_V2).toMatch(/texte de modèle|champ « texte » des modèles/);
  });
});

describe("phrases interdites coupées par un saut de ligne", () => {
  it("« ce guide a été généré » reste refusé même coupé par des sauts de ligne", () => {
    for (const s of ["Ce guide\na été généré par…", "Le présent\ndocument\n\na été rédigé", "ce texte a été écrit"]) {
      expect(IA_AUTRICE.test(normaliserPourControle(s))).toBe(true);
    }
    expect(IA_AUTRICE.test(normaliserPourControle("Ce guide vous aide\nà démarrer"))).toBe(false);
  });
});
