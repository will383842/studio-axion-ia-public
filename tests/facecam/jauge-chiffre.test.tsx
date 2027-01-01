/** X-23c · un chiffre dit, une source donnée. Chiffres et sources inventés. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { miseEnPage } from "@/briques/motion";
import { preparerExpliquer, type CarteExpliquer, type ProprietesJaugeChiffre } from "@/briques/motion/expliquer";
import { CHARTE_2027 } from "@/briques/charte/charte-2027";
import { lireEntreesFacecam } from "@/domaine/facecam";
import { jaugePermise, lireJauge, PHRASE_SOURCE, SOURCE_PERSONNE } from "@/moteurs/montage-facecam/monteur/jauge-chiffre";
import { appliquerExpliquer, expliquerEncorePermis, ordresExpliquer } from "@/moteurs/montage-facecam/monteur/expliquer";
import { reglagesMonteurVides, type EtatMonteur, type PassageMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { cartesDesPassages } from "@/moteurs/montage-facecam/raccords";
import type { MotMonteur } from "@/moteurs/montage-facecam/monteur/temps";
import type { MessageFil } from "@/moteurs/montage-facecam/monteur/role";

const etat = { image: 12 };
const faux = () => ({
  useCurrentFrame: () => etat.image,
  AbsoluteFill: (p: { children?: unknown; style?: object }) => createElement("div", { style: p.style }, p.children as never),
});
vi.mock("remotion", () => faux());
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());
vi.mock("../../studio-rendu/compositions/commune/motion/polices", () => ({ chargerPolicesMotion: () => undefined }));
const { JaugeChiffre } = await import("../../studio-rendu/compositions/commune/motion/expliquer/JaugeChiffre");

const suite = (texte: string): MotMonteur[] => texte.split(" ").map((mot, index) => ({ index, mot, debutPriseSec: index, finPriseSec: index + 0.4, monteeSec: index }));
const mots = suite("nous avons mesuré 40 % de temps gagné et 12,5 % ailleurs puis 3 dossiers sur 5 traités avec quarante-sept clients et 120 % ou 101 % parfois");
const juger = (demande: string, m = mots) => {
  const lue = lireJauge(demande);
  if (!lue) throw new Error("pas lue");
  return jaugePermise({ lue, mots: m });
};
const dire = (demande: string, m = mots) => {
  const r = juger(demande, m);
  return r.ok ? `ok ${r.carte.valeur}/${r.carte.maximum}` : r.dire;
};
const possibles = new Set<CarteExpliquer["sorte"]>(["jauge-chiffre"]);
const ordres = (demande: string, fil: MessageFil[] = []) => ordresExpliquer(demande, { mots, captures: [], passages: [], possibles, fil });

describe("X-23c · ce qui est permis", () => {
  it("le chiffre dit, avec sa source", () => {
    expect(juger("affiche 40 % en jauge, source : mon enquête de mars")).toMatchObject({ ok: true, debutMot: 3, carte: { sorte: "jauge-chiffre", valeur: 40, maximum: 100, unite: "%", source: "mon enquête de mars" } });
    expect(dire("affiche 12,5 % en jauge, source : test")).toBe("ok 12.5/100");
    expect(dire("affiche 47 % en jauge, source : test")).toBe("ok 47/100");
  });
  it("pas de chiffre, chiffre jamais dit", () => {
    expect(dire("mets une jauge")).toBe("Quel chiffre ?");
    expect(dire("affiche 48 % en jauge, source : test")).toBe("Vous ne dites pas 48 dans cette vidéo : je ne peux pas l'afficher.");
  });
  it("dit à deux endroits : à quel moment ?", () => {
    const deux = suite("avant 40 % et après 40 % encore");
    expect(dire("affiche 40 % en jauge, source : test", deux)).toBe("Vous le dites deux fois : à 0:01 ou à 0:05 ?");
    expect(juger("affiche 40 % en jauge à 0:05, source : test", deux)).toMatchObject({ ok: true, debutMot: 5 });
  });
  it("le maximum ne se devine jamais ; « 3 sur 5 » ne devient pas 60 %", () => {
    expect(dire("affiche 3 clients en jauge, source : test")).toBe("Sur combien ?");
    expect(juger("affiche 3 sur 5 en jauge, source : test")).toMatchObject({ ok: true, carte: { valeur: 3, maximum: 5, unite: "sur" } });
    expect(dire("affiche 3 sur 9 en jauge, source : test")).toBe("Vous ne dites pas 9 dans cette vidéo : je ne peux pas l'afficher.");
  });
  it("hors de la jauge : refus", () => {
    for (const d of ["affiche 120 % en jauge, source : test", "affiche 101 % en jauge, source : test"]) expect(dire(d)).toMatch(/ne tient pas dans une jauge\. Je peux le montrer en grand chiffre\./);
    expect(dire("affiche -1 % en jauge, source : test", suite("on a -1 % ici"))).toMatch(/ne tient pas/);
    expect(dire("affiche 0 sur 0 en jauge, source : test", suite("0 seulement ici"))).toMatch(/ne tient pas/);
  });
  it("source exigée, jamais inventée ; « c'est mon chiffre »", () => {
    expect(dire("affiche 40 % en jauge")).toBe(PHRASE_SOURCE);
    for (const d of ["affiche 40 % en jauge, c'est mon chiffre", "affiche 40 % en jauge, c'est moi"]) expect(juger(d)).toMatchObject({ carte: { source: SOURCE_PERSONNE } });
    expect((juger(`affiche 40 % en jauge, source : ${"a".repeat(90)}`) as { carte: { source: string } }).carte.source).toHaveLength(60);
  });
  it("titre : seulement entre guillemets, cinq mots au plus", () => {
    expect(juger("affiche 40 % en jauge, titre « le temps gagné chez nos clients », source : test")).toMatchObject({ carte: { titre: "le temps gagné chez nos" } });
    expect(juger("affiche 40 % en jauge, source : test")).not.toHaveProperty("carte.titre");
  });
  it("ce qui n'est pas une demande de jauge : null", () => {
    for (const d of ["affiche 40 %", "c'est l'INSEE", "qu'est-ce qu'une jauge ?", "enlève la jauge"]) expect(lireJauge(d), d).toBeNull();
  });
});

describe("X-23c · en deux messages", () => {
  const fil = (...t: string[]): MessageFil[] => t.map((texte, i) => ({ de: i % 2 ? "monteur" : "will", texte }));
  it("la source en réponse à la question", () => {
    expect(ordres("affiche 40 % en jauge")).toEqual({ dire: PHRASE_SOURCE });
    expect(ordres("c'est l'INSEE", fil("affiche 40 % en jauge", PHRASE_SOURCE))).toMatchObject({ ordre: { type: "poser", carte: { valeur: 40, source: "l'INSEE" } } });
    expect(ordres("sur 5", fil("affiche 3 dossiers en jauge, source : test", "Sur combien ?"))).toMatchObject({ ordre: { carte: { valeur: 3, maximum: 5 } } });
  });
  it("sans question de jauge juste avant, ou pour un « oui » : null", () => {
    expect(ordres("c'est l'INSEE", fil("affiche 40 % en jauge", "C'est noté."))).toBeNull();
    expect(ordres("oui", fil("affiche 40 % en jauge", PHRASE_SOURCE))).toBeNull();
    expect(ordres("enlève la musique", fil("affiche 40 % en jauge", PHRASE_SOURCE))).toBeNull();
    expect(ordres("c'est l'INSEE")).toBeNull();
  });
});

describe("X-23c · du passage à la carte", () => {
  const vide = (): EtatMonteur => ({ facecam: lireEntreesFacecam({}), reglages: reglagesMonteurVides() });
  const pose = () => {
    const r = ordres("affiche 40 % en jauge, source : test");
    if (!r || !("ordre" in r)) throw new Error(JSON.stringify(r));
    const a = appliquerExpliquer(vide(), r.ordre, { mots, nouvelId: (p) => `${p}-j` });
    if ("refus" in a) throw new Error(a.refus);
    return a;
  };
  it("4 secondes sur le mot du chiffre, moitié haute, la personne dessous", () => {
    const p = pose().etat.facecam.passages[0] as PassageMonteur;
    expect(p).toMatchObject({ type: "ecran-partage", debutSec: 3, finSec: 7, operation: { disposition: "ecran-partage", description: "Jauge : 40 %, source : test" } });
    const [c] = cartesDesPassages([p]);
    expect(c).toMatchObject({ disposition: "moitie-haute", expliquer: { sorte: "jauge-chiffre" } });
    expect(c.miseEnPage).toBeUndefined();
  });
  it("après une coupe : le chiffre n'est plus dit, la jauge part", () => {
    const carte = { expliquer: (pose().etat.facecam.passages[0] as PassageMonteur).expliquer };
    const montes = (texte: string) => texte.split(" ").map((mot, k) => ({ mot, debutSec: k, finSec: k + 0.4 }));
    expect(expliquerEncorePermis([carte], { mots: montes("nous avons 40 % ici") })).toHaveLength(1);
    expect(expliquerEncorePermis([carte], { mots: montes("nous avons beaucoup ici") })).toEqual([]);
  });
});

describe("X-23c · le dessin", () => {
  const carte = (x: Partial<Extract<CarteExpliquer, { sorte: "jauge-chiffre" }>> = {}): CarteExpliquer => ({ sorte: "jauge-chiffre", valeur: 40, maximum: 100, unite: "%", source: "test", ...x });
  const props = (c = carte(), ratio: "9:16" | "4:5" | "1:1" = "9:16") => preparerExpliquer(c, miseEnPage(ratio, "moitie-haute", 4), { ligneSousTitresPct: 72 }).parametres!.proprietes as unknown as ProprietesJaugeChiffre;
  const html = (c = carte(), image = 12) => {
    etat.image = image;
    return renderToStaticMarkup(createElement(JaugeChiffre, props(c)));
  };
  const texte = (h: string) => h.replace(/<[^>]*>/g, "|");
  it("« 40 % » avec espace fine, sa source, en orange sur ivoire", () => {
    const h = html();
    expect(texte(h)).toContain("40\u202F%");
    expect(texte(h)).toContain("Source : test");
    expect(h).toContain(CHARTE_2027.couleurs.orangeBrique);
    expect(h).toContain(CHARTE_2027.couleurs.ivoire);
    expect(h).toContain("tabular-nums");
  });
  it("le chiffre est le bon dès la première image ; seul l'arc monte, en 12 images", () => {
    for (const image of [0, 3, 6, 12]) expect(texte(html(carte(), image))).toContain("40\u202F%");
    expect(html(carte(), 0)).not.toBe(html(carte(), 6));
    expect(html(carte(), 12)).toBe(html(carte(), 99));
  });
  it("« 3 sur 5 » : des crans, aucun « % » ; au-delà de dix, une barre ; milliers et virgule gardés", () => {
    const h = texte(html(carte({ valeur: 3, maximum: 5, unite: "sur" })));
    expect(h).toContain("3 sur 5");
    expect(h).not.toContain("%");
    expect(props(carte({ valeur: 3, maximum: 5, unite: "sur" })).jauge).toMatchObject({ type: "crans", total: 5, pleins: 3 });
    expect(props(carte({ valeur: 30, maximum: 50, unite: "sur" })).jauge).toMatchObject({ type: "barre", part: 0.6 });
    expect(props(carte({ valeur: 12.5 })).nombre.texte).toBe("12,5\u202F%");
    expect(props(carte({ valeur: 1500, maximum: 2000, unite: "clients" })).nombre.texte).toBe("1\u202F500 sur 2\u202F000 clients");
  });
  it("source d'au moins 28 px, et rien ne sort de la carte, en trois formats", () => {
    for (const ratio of ["9:16", "4:5", "1:1"] as const) {
      const p = props(carte({ titre: "le temps gagné" }), ratio);
      expect(p.sourceLigne.taille).toBeGreaterThanOrEqual(28);
      expect(p.sourceLigne.y + p.sourceLigne.h).toBeLessThanOrEqual(p.hauteur);
      expect(p.titreLigne!.y).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("X-23c · après relecture", () => {
  const fil = (...t: string[]): MessageFil[] => t.map((texte, i) => ({ de: i % 2 ? "monteur" : "will", texte }));
  it("un nombre seul après « Sur combien ? » est le maximum, même suivi d'une autre question", () => {
    const debut = "affiche 3 dossiers en jauge";
    expect(ordres("5", fil(`${debut}, source : test`, "Sur combien ?"))).toMatchObject({ ordre: { carte: { valeur: 3, maximum: 5 } } });
    expect(ordres("c'est moi", fil(debut, "Sur combien ?", "5", PHRASE_SOURCE))).toMatchObject({ ordre: { carte: { valeur: 3, maximum: 5 } } });
  });
  it("« m:ss » seul répond « à quel moment ? »", () => {
    const deux = suite("avant 40 % et après 40 % encore");
    const f = fil("affiche 40 % en jauge, source : test", "Vous le dites deux fois : à 0:01 ou à 0:05 ?");
    expect(ordresExpliquer("0:05", { mots: deux, captures: [], passages: [], possibles, fil: f })).toMatchObject({ ordre: { type: "poser", debutMot: 5 } });
  });
  it("un réglage de la jauge posée n'est pas une demande de jauge", () => {
    for (const d of ["montre la jauge plus longtemps", "mets la jauge à gauche"]) expect(lireJauge(d), d).toBeNull();
    const passages = [{ id: "pas-1", debutSec: 3, finSec: 7, ancre: { debutPriseSec: 3, finPriseSec: 7 }, expliquer: { sorte: "jauge-chiffre", valeur: 40, maximum: 100, unite: "%", source: "test" } }] as never;
    expect(ordresExpliquer("montre la jauge plus longtemps", { mots, captures: [], passages, possibles })).toEqual({ ordre: { type: "regler", passageId: "pas-1", dureeSec: 1 } });
  });
});
