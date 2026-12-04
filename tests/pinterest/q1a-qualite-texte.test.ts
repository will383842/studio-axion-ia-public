/** Q1a · qualité du texte d'une épingle : page exacte, mot-clé dans le titre, réponse assez longue, texte alternatif utile. */
import { describe, expect, it } from "vitest";
import { contientMotCle, lienVersUnePage, motsSignificatifs, raisonsQualiteEpingle } from "@/domaine/epingles/qualite-texte";
import { lireLotEpingles, schemaEpingle } from "@/domaine/epingles/format-lot";

const DOMAINE = "exemple.fr";
const ligne = (p: Record<string, unknown> = {}) => ({ titre: "Titre", description: "Desc", url: `https://${DOMAINE}/p`, tableau: "Idées", texteAlternatif: "Alt", contenuIA: false, image: "a.png", ...p });
const lot = (...l: unknown[]) => JSON.stringify({ version: 1, epingles: l });

/** Erreurs de lecture d'UNE ligne (le fichier lui-même est bien formé). */
function erreursLigne(brute: unknown): string[] {
  const r = lireLotEpingles(lot(brute), DOMAINE);
  if (!r.ok) throw new Error(r.erreur);
  return r.lignes[0].erreurs;
}

describe("Q1a · mots significatifs et mot-clé", () => {
  it("accents, majuscules et petits mots ignorés ; « ia » gardé", () => {
    expect(motsSignificatifs("Évaluation des prompts IA : tester ses consignes")).toEqual(["evaluation", "prompts", "ia", "tester", "ses", "consignes"]);
    expect(contientMotCle("Évaluation des prompts IA : tester ses consignes avant la production", "évaluation prompts IA")).toBe(true);
  });

  it("« devis automatique » n'est pas dans « Gagner du temps sur vos devis »", () => {
    expect(contientMotCle("Gagner du temps sur vos devis", "devis automatique")).toBe(false);
  });

  it("un mot-clé sans mot significatif ne correspond à rien", () => {
    expect(contientMotCle("Gagner du temps sur vos devis", "de la")).toBe(false);
  });
});

describe("Q1a · lien vers une page précise", () => {
  it("l'accueil et la seule langue sont refusés", () => {
    for (const url of ["https://site.fr", "https://site.fr/", "https://site.fr/fr", "https://site.fr/fr/"]) expect(lienVersUnePage(url)).toBe(false);
  });

  it("une page précise est acceptée", () => {
    for (const url of ["https://site.fr/fr/blog/x", "https://site.fr/p"]) expect(lienVersUnePage(url)).toBe(true);
  });
});

describe("Q1a · lecture du lot", () => {
  it("ligne sans mot-clé, description « Desc » : acceptée comme avant", () => {
    const r = lireLotEpingles(lot(ligne({ description: "Desc", url: `https://${DOMAINE}/p` })), DOMAINE);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lignes[0].erreurs).toEqual([]);
      expect(r.lignes[0].epingle).toBeDefined();
    }
  });

  it("même ligne vers l'accueil : refusée « pas l'accueil »", () => {
    expect(erreursLigne(ligne({ description: "Desc", url: `https://${DOMAINE}/fr/` }))).toContain("lien : la page exacte est attendue, pas l'accueil du site");
  });

  it("ligne d'article bien faite : acceptée, mot-clé conservé", () => {
    const motCle = "évaluation prompts IA";
    const titre = "Évaluation des prompts IA : tester ses consignes avant la production";
    const description = "Une méthode claire pour évaluer les prompts IA sans perdre de temps : une consigne précise, trois variantes testées, les écarts notés, puis la version qui répond le mieux à la question du dirigeant. On garde la trace de chaque essai pour progresser.";
    const texteAlternatif = "Un carnet ouvert sur un bureau avec des notes";
    const r = lireLotEpingles(lot(ligne({ motCle, titre, description, texteAlternatif, url: `https://${DOMAINE}/fr/blog/evaluer-prompts` })), DOMAINE);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lignes[0].erreurs).toEqual([]);
      expect(r.lignes[0].epingle?.motCle).toBe(motCle);
    }
  });
});

describe("Q1a · raisons d'une ligne d'article", () => {
  const MOT_CLE = "devis automatique";
  const TITRE = "Devis automatique : gagner du temps";
  const DESCRIPTION = "Découvrez comment un devis automatique bien réglé évite les oublis, accélère la relance et laisse au dirigeant le temps de choisir ses priorités. On vous explique la méthode pas à pas, sans jargon, avec un exemple concret à appliquer dès cette semaine.";
  const ALT = "Un devis posé sur un bureau en bois clair";
  const valide = (p: Record<string, unknown> = {}) => ligne({ motCle: MOT_CLE, titre: TITRE, description: DESCRIPTION, texteAlternatif: ALT, ...p });

  it("la base est acceptée", () => {
    expect(erreursLigne(valide())).toEqual([]);
  });

  it("titre sans le mot-clé", () => {
    expect(erreursLigne(valide({ titre: "Un titre sans le mot demandé" }))).toContain(`titre : le mot-clé « ${MOT_CLE} » doit y figurer`);
  });

  it("description de 80 signes : une vraie réponse est attendue", () => {
    const courte = "Un devis clair et rapide pour le dirigeant, avec une méthode simple et des exemples concrets à appliquer.";
    expect(courte.length).toBeLessThan(120);
    expect(erreursLigne(valide({ description: courte }))).toContain("description : 120 signes au moins (une vraie réponse à la question du dirigeant)");
  });

  it("description qui commence par le titre", () => {
    const repetee = `${TITRE} : une méthode simple pour éviter les oublis et gagner du temps chaque semaine, avec des exemples concrets et une checklist à appliquer dès aujourd'hui.`;
    expect(repetee.length).toBeGreaterThanOrEqual(120);
    expect(erreursLigne(valide({ description: repetee }))).toContain("description : elle répète le titre");
  });

  it("description qui prolonge un mot du titre : acceptée (pas « elle répète le titre »)", () => {
    const description = "Devis iaproche : une réponse claire pour le dirigeant qui veut gagner du temps. L'IA prépare les lignes, vous validez, et chaque envoi reste sous votre contrôle. La méthode est simple, sans jargon, avec un exemple concret à appliquer dès cette semaine.";
    expect(description.length).toBeGreaterThanOrEqual(120);
    expect(raisonsQualiteEpingle({ titre: "Devis IA", description, texteAlternatif: ALT, url: `https://${DOMAINE}/p`, motCle: "devis ia" })).toEqual([]);
  });

  it("texte alternatif de 10 signes", () => {
    expect(erreursLigne(valide({ texteAlternatif: "Dix signes" }))).toContain("texte alternatif : 20 signes au moins (décrire l'image)");
  });

  it("texte alternatif qui recopie le titre", () => {
    expect(erreursLigne(valide({ texteAlternatif: TITRE }))).toContain("texte alternatif : il recopie le titre");
  });

  it("mot-clé d'un seul signe : refusé par le schéma", () => {
    expect(erreursLigne(valide({ motCle: "x" }))).toContain("mot-clé trop court");
  });
});

describe("Q1a · schéma du lot", () => {
  it("mot-clé portant un prix refusé", () => {
    const signe = String.fromCharCode(0x20ac);
    const r = schemaEpingle(DOMAINE).safeParse(ligne({ motCle: `devis ${signe}` }));
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((x) => x.message)).toContain("mot-clé : prix interdit");
  });

  it("lien doublement encodé : le prix reste vu", () => {
    const signe = String.fromCharCode(0x20ac);
    const double = encodeURIComponent(encodeURIComponent(`12 ${signe}`));
    const r = schemaEpingle(DOMAINE).safeParse(ligne({ url: `https://${DOMAINE}/blog/offre-${double}` }));
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((x) => x.message)).toContain("lien : prix interdit");
  });

  it("lien au « % » isolé : le prix encodé reste vu", () => {
    const signe = String.fromCharCode(0x20ac);
    const prix = encodeURIComponent(signe);
    const r = schemaEpingle(DOMAINE).safeParse(ligne({ url: `https://${DOMAINE}/offre-12${prix}-%` }));
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((x) => x.message)).toContain("lien : prix interdit");
  });

  it("champ inconnu « motcle » toujours refusé par .strict()", () => {
    expect(erreursLigne({ ...ligne(), motcle: "devis" }).length).toBeGreaterThan(0);
  });
});

describe("Q1a · raisons directes", () => {
  it("sans mot-clé, aucune règle stricte ne s'applique (hors lien)", () => {
    expect(raisonsQualiteEpingle({ titre: "Titre", description: "Desc", texteAlternatif: "Alt", url: `https://${DOMAINE}/p` })).toEqual([]);
    expect(raisonsQualiteEpingle({ titre: "Titre", description: "Desc", texteAlternatif: "Alt", url: `https://${DOMAINE}/` })).toEqual(["lien : la page exacte est attendue, pas l'accueil du site"]);
  });
});
