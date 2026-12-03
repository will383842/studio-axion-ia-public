import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BORNES_GUIDE_V2, schemaContenuGuideV2, type ContenuGuideV2 } from "@/domaine/guides-pdf/guide-contenu-v2";
import { CONSIGNE_V2, LIMITES_CARACTERES_V2, messageIllisible, normaliserBrutV2, redigerBrouillonGuide, type DepsRedaction } from "@/services/guides-redaction";

const LIVRE = (JSON.parse(readFileSync("tests/fixtures/guide-v2-exemple.json", "utf8")) as { contenu: ContenuGuideV2 }).contenu;
const ENV = { GUIDES_REDACTION_ENABLED: "true", GUIDES_FORMAT_LIVRE_ENABLED: "true" };
type Brut = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const SECRET = "PHRASE-SECRETE-DU-GUIDE";

function monter(reponse: { texte: string; marqueur?: string }) {
  const magasin = new Map<string, unknown>();
  const journal: string[] = [];
  const d: DepsRedaction = {
    env: ENV,
    choisirCle: async () => "cle",
    appeler: async () => reponse,
    lireParametre: async (id) => magasin.get(id) ?? null,
    ecrireParametre: async (id, v) => void magasin.set(id, v),
    journaliser: async (type, message) => void journal.push(`${type}|${message}`),
    maintenant: () => "2026-12-03T10:00:00.000Z",
  };
  return { d, magasin, journal };
}
const clone = () => JSON.parse(JSON.stringify(LIVRE)) as Brut;

describe("diagnostic « réponse illisible » : l'étape est journalisée, sans texte du guide", () => {
  it("étape json : objet coupé → etape=json, longueur, fin=ouverte, marqueur, aucun texte", async () => {
    const brut = JSON.stringify(LIVRE).slice(0, 5000).replace("{", `{"x":"${SECRET}",`);
    const { d, journal, magasin } = monter({ texte: brut, marqueur: "PREUVE_MANQUANTE" });
    const r = await redigerBrouillonGuide("facture", d);
    expect(r).toMatchObject({ ok: false, raison: "reponse_illisible" });
    expect(magasin.size).toBe(0);
    expect(journal).toEqual([`guide_redaction_illisible|etape=json longueur=${brut.length} fin=ouverte marqueur=PREUVE_MANQUANTE`]);
    expect(journal.join()).not.toContain(SECRET);
  });

  it("étape schema : jusqu'à 6 problèmes chemin:code, sans valeur", async () => {
    const c = clone();
    c.chapitres[3].paragraphes = [];
    c.titre = SECRET.repeat(10); // trop long
    c.faq = [];
    c.glossaire = [];
    c.checklist = [];
    c.conclusion = "";
    c.resume = [];
    c.extra = SECRET;
    const brut = JSON.stringify(c);
    const { d, journal } = monter({ texte: brut });
    await redigerBrouillonGuide("facture", d);
    expect(journal).toHaveLength(1);
    const m = journal[0]!;
    expect(m).toMatch(/^guide_redaction_illisible\|etape=schema problemes=\d+ liste=/);
    expect(m).toContain("chapitres.3.paragraphes:too_small");
    expect(m).toContain(`longueur=${brut.length} fin=fermee`);
    const liste = /liste=(\S+)/.exec(m)![1]!.split(",");
    expect(liste.length).toBeLessThanOrEqual(6);
    for (const p of liste) expect(p).toMatch(/^[A-Za-z0-9_.]+:[a-z_]+$/);
    expect(m).not.toContain(SECRET);
  });

  it("messageIllisible : plafonne à 6 problèmes et nomme la racine", () => {
    const pb = Array.from({ length: 9 }, (_, i) => ({ path: i === 0 ? [] : ["a", i], code: "too_small" }));
    const m = messageIllisible("schema", "{}", undefined, pb);
    expect(m).toBe("etape=schema problemes=9 liste=racine:too_small,a.1:too_small,a.2:too_small,a.3:too_small,a.4:too_small,a.5:too_small longueur=2 fin=fermee");
  });

  it("clôture ```json et texte autour : lus par extraireJson, donc succès", async () => {
    const { d } = monter({ texte: "Voici :\n```json\n" + JSON.stringify(LIVRE) + "\n```\nBonne lecture." });
    expect(await redigerBrouillonGuide("facture", d)).toMatchObject({ ok: true });
  });
});

describe("écarts consigne / schéma corrigés", () => {
  it("edition rendue en nombre : coercion sans perte → accepté, et seul ce champ change", async () => {
    const c = clone();
    c.edition = Number(LIVRE.edition);
    const { d, magasin } = monter({ texte: JSON.stringify(c) });
    expect(await redigerBrouillonGuide("facture", d)).toMatchObject({ ok: true });
    const v = [...magasin.values()][0] as { versions: { contenu: ContenuGuideV2 }[] };
    expect(v.versions[0]!.contenu).toEqual(LIVRE);
    expect(normaliserBrutV2({ edition: 12 })).toEqual({ edition: 12 });
    expect(normaliserBrutV2({ edition: 2026.5 })).toEqual({ edition: 2026.5 });
    expect(normaliserBrutV2([1])).toEqual([1]);
  });

  it("la consigne annonce chaque longueur maximale du schéma (acceptée à la limite, refusée au-delà)", () => {
    const poser = (c: Brut, n: number, nom: string) => {
      const t = "a".repeat(n);
      switch (nom) {
        case "titre": c.titre = t; break;
        case "sousTitre": c.sousTitre = t; break;
        case "promesse": c.promesse = t; break;
        case "pourQui": c.pourQui = t; break;
        case "chaque puce de resume": c.resume[0] = t; break;
        case "diagnostic.consigne": c.diagnostic.consigne = t; break;
        case "chaque question": c.diagnostic.questions[0] = t; break;
        case "seuil": c.diagnostic.lecture[0].seuil = t; break;
        case "texte de palier": c.diagnostic.lecture[0].texte = t; break;
        case "titre de chapitre": c.chapitres[0].titre = t; break;
        case "intro": c.chapitres[0].intro = t; break;
        case "chaque paragraphe": c.chapitres[0].paragraphes[0] = t; break;
        case "titre d'étape": c.chapitres[0].etapes[0] = { titre: t, texte: "x" }; break;
        case "texte d'étape": c.chapitres[0].etapes[0] = { titre: "x", texte: t }; break;
        case "titre d'encadré": c.chapitres[0].encadres[0].titre = t; break;
        case "texte d'encadré": c.chapitres[0].encadres[0].texte = t; break;
        case "chaque aRetenir": c.chapitres[0].aRetenir[0] = t; break;
        case "metier": c.exemplesMetiers[0].metier = t; break;
        case "situation, demarche, effetObserve": c.exemplesMetiers[0].situation = t; c.exemplesMetiers[0].demarche = t; c.exemplesMetiers[0].effetObserve = t; break;
        case "titre de modèle": c.modeles[0].titre = t; break;
        case "usage": c.modeles[0].usage = t; break;
        case "texte de modèle": c.modeles[0].texte = t; break;
        case "chaque point de checklist": c.checklist[0] = t; break;
        case "erreur": c.erreurs[0].erreur = t; break;
        case "correction": c.erreurs[0].correction = t; break;
        case "objectif": c.plan30[0].objectif = t; break;
        case "chaque action": c.plan30[0].actions[0] = t; break;
        case "question de faq": c.faq[0].question = t; break;
        case "reponse": c.faq[0].reponse = t; break;
        case "terme": c.glossaire[0].terme = t; break;
        case "definition": c.glossaire[0].definition = t; break;
        case "conclusion": c.conclusion = t; break;
        default: throw new Error(`champ non couvert : ${nom}`);
      }
    };
    // Isole l'effet de la longueur : on regarde seulement les problèmes de type « too_big » (le total est un autre contrôle).
    const trop = (nom: string, n: number) => {
      const c = clone();
      poser(c, n, nom);
      const r = schemaContenuGuideV2.safeParse(c);
      return r.success ? 0 : r.error.issues.filter((i) => i.code === "too_big" && i.path.length > 0).length;
    };
    expect(LIMITES_CARACTERES_V2.length).toBe(32);
    for (const [nom, max] of LIMITES_CARACTERES_V2) {
      expect(trop(nom, max), `${nom} à ${max}`).toBe(0);
      expect(trop(nom, max + 1), `${nom} à ${max + 1}`).toBeGreaterThan(0);
      expect(CONSIGNE_V2, nom).toContain(`${nom} ${max}`);
    }
  });

  it("la consigne annonce edition en texte et les listes vides obligatoires", () => {
    expect(CONSIGNE_V2).toContain("« etapes » vaut []");
    expect(CONSIGNE_V2).toContain("« edition » est un texte");
    expect(CONSIGNE_V2).toContain(`de ${BORNES_GUIDE_V2.totalMin} à ${BORNES_GUIDE_V2.totalMax} caractères`);
  });
});
