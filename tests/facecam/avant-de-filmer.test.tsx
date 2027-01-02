/** D-18 · « Avant de filmer » : le contenu, la lecture du matériel et le composant. Aucun réseau. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AvantDeFilmer, cocher, lireCoches, phraseCompteur } from "@/components/facecam/parcours/AvantDeFilmer";
import { CADENCE_CONSEILLEE, CONTROLE_10_SECONDES, EN_CAS_D_ERREUR, phraseCadence, VOLETS_AVANT } from "@/domaine/avant-de-filmer";
import { lireMateriel, monMateriel } from "@/services/mon-materiel";
import { controlerEcran, ECRANS_SUIVIS } from "./garde-contrat-ecran";

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");

const SUITE = { lire: "/face-camera?variante=v1&etape=je-lis", envoyer: "/face-camera?variante=v1&etape=envoi" };
const page = (materiel = lireMateriel([])) => renderToStaticMarkup(<AvantDeFilmer varianteId="v1" materiel={materiel} suite={SUITE} />);
const texteVisible = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const POINTS = [...VOLETS_AVANT.flatMap((v) => v.points), ...CONTROLE_10_SECONDES, ...EN_CAS_D_ERREUR];

/** Stockage de l'appareil, ouvert ou fermé. */
function appareil(ferme = false) {
  const valeurs = new Map<string, string>();
  const refuser = () => {
    if (ferme) throw new Error("fermé");
  };
  vi.stubGlobal("localStorage", { getItem: (c: string) => (refuser(), valeurs.get(c) ?? null), setItem: (c: string, v: string) => (refuser(), void valeurs.set(c, v)) });
  return valeurs;
}

beforeEach(() => {
  reinitialiserDepots();
  vi.unstubAllGlobals();
});

describe("D-18 · le contenu", () => {
  it("la phrase de cadence suit la constante, jamais le style", () => {
    expect(phraseCadence()).toBe("30 images par seconde ; 25 si les lampes scintillent.");
    expect(phraseCadence({ normale: 24, siScintillement: 20 } as unknown as typeof CADENCE_CONSEILLEE)).toBe("24 images par seconde ; 20 si les lampes scintillent.");
    expect(VOLETS_AVANT[0].points.map((p) => p.texte)).toContain(phraseCadence());
  });

  it("trois volets, le contrôle de 10 secondes, deux consignes d'erreur, des identifiants uniques", () => {
    expect(VOLETS_AVANT.map((v) => v.id)).toEqual(["iphone", "cadre", "materiel"]);
    expect(CONTROLE_10_SECONDES).toHaveLength(7);
    expect(EN_CAS_D_ERREUR).toHaveLength(2);
    expect(new Set(POINTS.map((p) => p.id)).size).toBe(POINTS.length);
    expect(CONTROLE_10_SECONDES.map((p) => p.texte).join(" ")).toContain("3 secondes sans parler");
  });

  it("aucun terme technique seul, aucune obligation, aucun avatar", () => {
    for (const p of POINTS) expect(controlerEcran(`export const E = () => <p>{${JSON.stringify(`${p.texte} ${p.pourquoi ?? ""}`)}}</p>;`, "point.tsx")).toEqual([]);
    const tout = texteVisible(page());
    expect(tout).not.toMatch(/obligatoire|avatar|sans vous/i);
  });

  it("moins de 350 mots : deux minutes de lecture", () => {
    const mots = texteVisible(page()).split(" ").filter((m) => /[\p{L}\p{N}]/u.test(m));
    expect(mots.length).toBeLessThan(350);
  });
});

describe("D-18 · le matériel privé", () => {
  it("rien d'illisible ne passe ni ne lève", () => {
    for (const brut of [null, undefined, 12, "trépied", {}, [null, 3, "x", { groupe: "conseille" }, { nom: "a" }, { nom: "a", groupe: "autre" }, { nom: "x".repeat(201), groupe: "conseille" }]]) {
      expect(lireMateriel(brut)).toEqual([]);
    }
  });

  it("12 objets, 8 réglages, 200 caractères au plus", () => {
    const brut = Array.from({ length: 500 }, (_, i) => ({ nom: `objet ${i}`, groupe: "indispensable", reglages: [...Array.from({ length: 20 }, (_, j) => `r${j}`), 4, "y".repeat(300)] }));
    const lu = lireMateriel(brut);
    expect(lu).toHaveLength(12);
    expect(lu[0].reglages).toEqual(["r0", "r1", "r2", "r3", "r4", "r5", "r6", "r7"]);
    expect(lireMateriel([{ nom: "a", groupe: "plus-tard", reglages: ["z".repeat(201), "ok"] }])).toEqual([{ nom: "a", groupe: "plus-tard", reglages: ["ok"] }]);
  });

  it("le réglage absent donne une liste vide ; posé, il est lu", async () => {
    expect(await monMateriel()).toEqual([]);
    await ecrireParametre("facecam.monMateriel", [{ nom: "Micro exemple", groupe: "indispensable", reglages: ["gain bas"] }]);
    expect(await monMateriel()).toEqual([{ nom: "Micro exemple", groupe: "indispensable", reglages: ["gain bas"] }]);
  });

  it("s'ajoute sous son groupe, en texte : une balise ne s'exécute pas", () => {
    const html = page(lireMateriel([{ nom: "<b>x</b>", groupe: "conseille", reglages: ["réglage exemple"] }]));
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>x</b>");
    expect(html.indexOf("&lt;b&gt;")).toBeGreaterThan(html.indexOf("Conseillé"));
    expect(html.indexOf("&lt;b&gt;")).toBeLessThan(html.indexOf("Plus tard"));
  });
});

describe("D-18 · le composant", () => {
  it("les deux boutons mènent à la suite sans rien cocher", () => {
    const html = page();
    expect(html).toContain(`href="${SUITE.lire.replace("&", "&amp;")}"`);
    expect(html).toContain(`href="${SUITE.envoyer.replace("&", "&amp;")}"`);
    expect(html).not.toMatch(/disabled|required/);
    expect(texteVisible(html)).toContain("0 point sur 7");
    expect(html).toContain('aria-live="polite"');
    expect(html.indexOf("Contrôle de 10 secondes")).toBeLessThan(html.indexOf("<details"));
    expect(html.split("<details")).toHaveLength(4);
  });

  it("le compteur compte le contrôle seul", () => {
    expect(phraseCompteur([CONTROLE_10_SECONDES[0].id, CONTROLE_10_SECONDES[1].id, VOLETS_AVANT[0].points[0].id])).toBe("2 points sur 7");
  });

  it("les cases restent sur l'appareil, et « Tout décocher » les vide", () => {
    const valeurs = appareil();
    cocher(["a", "b"]);
    expect(JSON.parse(valeurs.get("studio.facecam.avant-de-filmer")!)).toEqual(["a", "b"]);
    expect(lireCoches()).toEqual(["a", "b"]);
    cocher([]);
    expect(lireCoches()).toEqual([]);
    valeurs.set("studio.facecam.avant-de-filmer", "{abîmé");
    expect(lireCoches()).toEqual([]);
  });

  it("stockage fermé : les cases marchent sans mémoire, aucune erreur", () => {
    appareil(true);
    expect(() => cocher(["a"])).not.toThrow();
    expect(lireCoches()).toEqual(["a"]);
    expect(() => page()).not.toThrow();
  });

  it("l'écran est sous le contrat", () => {
    expect(ECRANS_SUIVIS).toContain("src/components/facecam/parcours/AvantDeFilmer.tsx");
  });
});
