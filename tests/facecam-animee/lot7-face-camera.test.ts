/** D-09 · titre fixe et barre de recherche (lot 7, éteints). Aucun rendu vidéo, aucun réseau ; `remotion` est simulé. */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { CATALOGUE_V4, DESCENTE_V4, elementsV4Actifs, EMPRISE_V4, ficheV4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";
import {
  catalogueV4Ouvert, FICHES_FACE_CAMERA, ficheV4Ouverte, ID_BARRE_RECHERCHE, ID_CAPTURE, ID_ETAPES, ID_SCENE, ID_TITRE_FIXE,
} from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4-extensions";
import { controlerTitre, couperTitre, SIGNES_PAR_LIGNE, TITRE } from "@/moteurs/montage-facecam/regles-titre-fixe";

const etat = vi.hoisted(() => ({ image: 0 }));
const faux = vi.hoisted(() => () => {
  const rien = () => null;
  type F = (x: number) => number;
  const id: F = (x) => x;
  const Easing = { linear: id, quad: id, cubic: id, back: () => id, in: (f: F) => f, out: (f: F) => f, inOut: (f: F) => f };
  return {
    Easing, interpolate: () => 0, spring: () => 1, getInputProps: () => ({}), useCurrentFrame: () => etat.image,
    AbsoluteFill: rien, Audio: rien, OffthreadVideo: rien, Sequence: rien, Img: rien, Composition: rien, registerRoot: () => {},
    delayRender: () => 0, continueRender: () => {}, cancelRender: () => {}, staticFile: (c: string) => c,
  };
});
vi.mock("remotion", () => faux());
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());

const V4 = "studio-rendu/compositions/interface-claire/motion-v4";
/** Chemins CALCULÉS : le tsc racine ne suit pas `studio-rendu`. */
const chemin = (f: string) => ["..", "..", V4, f].join("/");
interface Mesure { lignes: string[]; corps: number; largeur: number; hauteur: number; haut: number }
type Composant<P> = (p: P) => ReactElement | null;
const titre = async () => (await import(/* @vite-ignore */ chemin("lot7/TitreFixe"))) as {
  TitreFixe: Composant<{ texte: string; duree: number }>; mesurerTitre(t: string): Mesure; couperTitre(t: string): string[]; SIGNES_PAR_LIGNE: number; LARGEUR_GABARIT: number;
};
const barre = async () => (await import(/* @vite-ignore */ chemin("lot7/BarreRecherche"))) as {
  BarreRecherche: Composant<{ question: string; instants: number[]; duree: number }>; mesurerBarre(q: string): Mesure; imagesDeFrappe(q: string, instants: number[], duree: number): number[];
};
const registre = async () => await import(/* @vite-ignore */ chemin("registre-v4"));

const TITRES = ["3 devis par jour", "Vos devis partent le soir même", "Axion-IA.com répond à vos clients"];
const QUESTIONS = ["qui peut m'aider ?", "comment répondre vite à un client ?", "que fait Axion-IA.com ?"];
const SEPT_LONGS = "Automatiquement simplement rapidement sûrement efficacement durablement tranquillement";
const TRENTE_DEUX = "mmmmmmm mmmmmmm mmmmmmm mmmmmmmm";

const html = async (image: number, e: () => Promise<ReactElement>) => { etat.image = image; return renderToStaticMarkup(await e()); };
const htmlTitre = (image: number, texte: string, duree = 150) => html(image, async () => createElement((await titre()).TitreFixe, { texte, duree }));
const htmlBarre = (image: number, question: string, duree = 120, instants: number[] = []) => html(image, async () => createElement((await barre()).BarreRecherche, { question, instants, duree }));
const texteDe = (h: string) => h.replace(/<[^>]*>/g, "").replace(/&#x27;/g, "'").replace(/\s+/g, "");

beforeEach(() => { etat.image = 0; });

describe("D-09 · éteint : les modèles ne sont pas choisissables", () => {
  it("cinq fiches, inactives, absentes du catalogue même avec faceCamera", () => {
    expect(FICHES_FACE_CAMERA.map((f) => f.id)).toEqual([ID_TITRE_FIXE, ID_BARRE_RECHERCHE, ID_CAPTURE, ID_ETAPES, ID_SCENE]);
    expect([ID_TITRE_FIXE, ID_BARRE_RECHERCHE]).toEqual(["titre-fixe", "barre-recherche"]);
    for (const f of FICHES_FACE_CAMERA) {
      expect(f.actif).toBe(false);
      expect(ficheV4Ouverte(f.id, { faceCamera: true })).toBeUndefined();
    }
    expect(catalogueV4Ouvert({ faceCamera: true })).toBe(CATALOGUE_V4);
    expect(catalogueV4Ouvert({ faceCamera: true, telephoneVideo: true })).toHaveLength(27);
  });
  it("l'ancien générateur ne voit rien", () => {
    expect(catalogueV4Ouvert()).toBe(CATALOGUE_V4);
    expect(elementsV4Actifs()).toHaveLength(26);
    expect(ficheV4(ID_TITRE_FIXE)).toBeUndefined();
  });
  it("valeurs des fiches : tête, M1, descente D1, durées, textes, instants, une par vidéo, muet", () => {
    const [t, b] = FICHES_FACE_CAMERA;
    for (const f of [t, b]) {
      expect(f).toMatchObject({ lot: 7, slot: "tete", gabarit: "M1", descente: DESCENTE_V4.D1, couvreVisage: false, sousTitres: "base", textes: [1, 1], maxParVideo: 1, sons: [] });
      expect(existsSync(f.fichier)).toBe(true);
    }
    expect(t.dureeSec).toEqual(TITRE.dureeSec);
    expect(b.dureeSec).toEqual([2, 4]);
    expect(t.instants).toEqual([0, 0]);
    expect(b.instants).toEqual([0, 6]);
  });
});

describe("D-09 · allumé (fiche de test) : un seul objet en haut à la fois", () => {
  it("titre et étiquette qui se chevauchent : refusés (D0)", async () => {
    vi.resetModules();
    const ext = "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4-extensions";
    const active = { ...FICHES_FACE_CAMERA[0], actif: true };
    vi.doMock(ext, async (o) => ({ ...(await o<Record<string, unknown>>()), ficheV4Ouverte: (id: string) => (id === "titre-fixe" ? active : ficheV4(id)) }));
    const { resoudreElementsV4 } = await import("@/moteurs/montage-facecam-animee/realisateur/regles-v4");
    const r = resoudreElementsV4([{ id: "titre-fixe", debut: 0, fin: 4, mots: ["3 devis par jour"] }, { id: "EtiquetteTete", debut: 2, fin: 3.5, mots: ["DEVIS"] }] as ElementV4Plan[], 20, { faceCamera: true });
    expect(r.erreurs.join("\n")).toContain("en même temps");
    vi.doUnmock(ext);
  });
});

describe("D-09 · le titre fixe n'est pas un bandeau de nom", () => {
  const NOMS = ["Zélie Marchetin"];
  it.each([
    ["Zélie Marchetin"], ["zelie marchetin !"], ["Marchetin"], ["Zélie Marchetin, directrice"], ["Zélie Marchetin, fondatrice de Brumelot"], ["Avec Zélie Marchetin"],
  ])("refusé (nom) : %s", (t) => expect(controlerTitre(t, NOMS)).toBe("nom-de-personne"));
  it.each([
    ["Directeur commercial"], ["La fondatrice"], ["Gérante de société"], ["Président"], ["Consultant indépendant"], ["Experte en recrutement"], ["Expert en IA"], ["Co-fondateur"],
  ])("refusé (fonction) : %s", (t) => expect(controlerTitre(t, [])).toBe("fonction"));
  it("accepté : une promesse", () => {
    for (const t of [...TITRES, "Un consultant gagne 3 heures", "Suivez Zélie Marchetin pour vendre mieux"]) expect(controlerTitre(t, NOMS), t).toBeNull();
  });
  it("vide, trop court, trop long", () => {
    expect(controlerTitre("   ", [])).toBe("vide");
    expect(controlerTitre("Devis", [])).toBe("trop-court");
    expect(controlerTitre("un deux trois quatre cinq six sept huit", [])).toBe("trop-long");
    expect(controlerTitre("un deux trois quatre cinq six sept", [])).toBeNull();
    expect(controlerTitre(SEPT_LONGS, [])).toBe("trop-long");
    expect(TITRE).toEqual({ motsMax: 7, lignesMax: 2, dureeSec: [3, 6] });
  });
});

describe("D-09 · corrections après relecture", () => {
  it("plus de 40 signes : trop long, même si les deux lignes tiennent", () => {
    const t = "Gagnez des heures, répondez à vos clients";
    expect(t).toHaveLength(41);
    expect(couperTitre(t).every((l) => l.length <= SIGNES_PAR_LIGNE)).toBe(true);
    expect(controlerTitre(t, [])).toBe("trop-long");
    expect(controlerTitre("Gagnez des heures, répondez aux clients!", [])).toBeNull();
  });
  it("une fonction suivie de plus de deux mots est une promesse", () => {
    expect(controlerTitre("Consultant : trois conseils pour vendre", [])).toBeNull();
    expect(controlerTitre("Votre directrice gagne trois heures", [])).toBeNull();
    expect(controlerTitre("Gérante de société", [])).toBe("fonction");
  });
  it("un nom suivi d'une virgule est un bandeau", () => {
    expect(controlerTitre("Zélie Marchetin, voici comment vendre", ["Zélie Marchetin"])).toBe("nom-de-personne");
    expect(controlerTitre("Marchetin, voici comment vendre", ["Zélie Marchetin"])).toBe("nom-de-personne");
  });
  it("question longue, plaquette courte : un signe à la fois, rien ne surgit d'un bloc à la fin", async () => {
    const { imagesDeFrappe } = await barre();
    const images = imagesDeFrappe(TRENTE_DEUX, [], 60);
    expect(new Set(images).size).toBe(images.length);
    expect(Math.max(...images)).toBeLessThanOrEqual(60 - 6 - 15);
  });
});

describe("D-09 · coupe des lignes", () => {
  it("1 ou 2 lignes, équilibrées", () => {
    expect(couperTitre("3 devis")).toEqual(["3 devis"]);
    expect(couperTitre("Vos devis partent le soir même")).toEqual(["Vos devis partent", "le soir même"]);
  });
  it.each([["Vos clients de demain vous attendent"], ["Gagnez du temps et de l'argent"], ["Répondez à la demande le jour même"]])("jamais après de, le, la, et, à : %s", (t) => {
    const l = couperTitre(t);
    expect(l).toHaveLength(2);
    expect(l.join(" ")).toBe(t);
    expect(l[0]).not.toMatch(/(^|\s)(de|le|la|et|à)$/i);
  });
  it("le dessin coupe comme la règle (recopie)", async () => {
    const m = await titre();
    expect(m.SIGNES_PAR_LIGNE).toBe(SIGNES_PAR_LIGNE);
    for (const t of [...TITRES, ...QUESTIONS, SEPT_LONGS, "Gagnez du temps et de l'argent", "a", ""]) expect(m.couperTitre(t), t).toEqual(couperTitre(t));
  });
});

describe("D-09 · rien ne déborde, rien ne passe sous la zone haute", () => {
  it.each([[SEPT_LONGS], [TRENTE_DEUX], ...TITRES.map((t) => [t]), ...QUESTIONS.map((q) => [q])])("%s", async (t) => {
    const t7 = await titre();
    for (const m of [t7.mesurerTitre(t), (await barre()).mesurerBarre(t)]) {
      expect(m.corps).toBeGreaterThanOrEqual(44);
      expect(m.corps).toBeLessThanOrEqual(72);
      expect(m.lignes.length).toBeLessThanOrEqual(2);
      expect(t7.LARGEUR_GABARIT).toBe(Math.round((EMPRISE_V4.M1.x1 - EMPRISE_V4.M1.x0) * 1080));
      expect(m.largeur).toBeLessThanOrEqual(t7.LARGEUR_GABARIT);
      expect((m.haut + m.hauteur) / 1920).toBeLessThanOrEqual(EMPRISE_V4.M1.y1);
      expect(m.haut / 1920).toBeGreaterThanOrEqual(EMPRISE_V4.M1.y0);
    }
  });
});

describe("D-09 · le dessin du titre", () => {
  it("images 20 à 60 identiques, puis il part", async () => {
    const pose = await htmlTitre(20, TITRES[2]);
    for (let i = 21; i <= 60; i++) expect(await htmlTitre(i, TITRES[2])).toBe(pose);
    expect(await htmlTitre(149, TITRES[2])).not.toBe(pose);
    expect(texteDe(pose)).toBe(TITRES[2].replace(/\s/g, ""));
  });
  it("un seul mot en orange, sans ombre floue", async () => {
    for (const t of TITRES) {
      const h = await htmlTitre(40, t);
      expect(h.match(/data-orange/g), t).toHaveLength(1);
      expect(h).not.toContain("blur");
    }
  });
});

describe("D-09 · le dessin de la barre", () => {
  const Q = QUESTIONS[1];
  const typé = (h: string) => texteDe(h);
  it("se tape, sans autre texte que la question", async () => {
    for (let i = 0; i < 120; i += 3) expect(Q.replace(/\s/g, "").startsWith(typé(await htmlBarre(i, Q))), `image ${i}`).toBe(true);
    expect(typé(await htmlBarre(0, Q)).length).toBeLessThanOrEqual(1);
    expect(typé(await htmlBarre(100, Q))).toBe(Q.replace(/\s/g, ""));
  });
  it("même largeur et même hauteur à toutes les images", async () => {
    const boite = async (i: number) => /data-barre="true" style="([^"]*)"/.exec(await htmlBarre(i, Q))![1].replace(/(transform|opacity)[^;]*;?/g, "");
    const pose = await boite(30);
    expect(pose).toMatch(/width:\d+px/);
    for (let i = 0; i < 110; i++) expect(await boite(i)).toBe(pose);
  });
  it("chaque mot à son instant ; sans instants, 12 signes par seconde", async () => {
    const { imagesDeFrappe } = await barre();
    const sans = imagesDeFrappe("abcdefghijkl", [], 120);
    expect([sans[0], sans[11]]).toEqual([0, 28]);
    const avec = imagesDeFrappe("ab cd", [10, 40], 120);
    expect([avec[0], avec[3]]).toEqual([10, 40]);
    // Huit mots, six instants au plus : des groupes, chacun parti à son instant.
    const huit = imagesDeFrappe("a b c d e f g h", [0, 10, 20, 30, 40, 50], 120);
    expect([huit[0], huit[4], huit[8]]).toEqual([0, 10, 20]);
  });
  it("la frappe finit au moins 0,5 s avant la sortie, même courte ou tardive", async () => {
    const { imagesDeFrappe } = await barre();
    for (const f of [imagesDeFrappe(TRENTE_DEUX, [], 60), imagesDeFrappe("ab cd", [0, 90], 60)]) expect(Math.max(...f)).toBeLessThanOrEqual(60 - 6 - 15);
  });
  it("curseur sans fondu : allumé ou absent, changement toutes les 15 images", async () => {
    const vu = async (i: number) => (await htmlBarre(i, Q)).includes('data-curseur="on"');
    expect([await vu(60), await vu(74), await vu(75), await vu(89), await vu(90)]).toEqual([true, true, false, false, true]);
  });
});

describe("D-09 · registre et rendus", () => {
  it("la personne descend de D1 puis remonte ; sous-titres à leur place ordinaire", async () => {
    const r = await registre();
    for (const id of [ID_TITRE_FIXE, ID_BARRE_RECHERCHE]) {
      const els = [{ id, debut: 0, fin: 4 }] as ElementV4Plan[];
      expect(r.clesDescenteV4(els), id).toEqual([{ i: 0, D: DESCENTE_V4.D1 }, { i: 121, D: 0 }]);
    }
    expect(Object.keys(r.GEOMETRIE_V4)).toHaveLength(26);
  });
  it("chaque fiche du lot 7 a un rendu et une géométrie, et l'inverse", async () => {
    vi.resetModules();
    const r = await registre();
    const l7 = (await import(/* @vite-ignore */ chemin("lot7/rendus-lot7"))) as { RENDUS_LOT7: Record<string, unknown> };
    const ids = FICHES_FACE_CAMERA.map((f) => f.id).sort();
    expect(Object.keys(l7.RENDUS_LOT7).sort()).toEqual(ids);
    expect(Object.keys(r.GEOMETRIE_LOT7).sort()).toEqual(ids);
    for (const f of FICHES_FACE_CAMERA) {
      expect(r.GEOMETRIE_LOT7[f.id]).toEqual({ slot: f.slot, descente: f.descente, sousTitres: f.sousTitres, couvre: f.couvreVisage });
      const n = r.rendreElementV4({ id: f.id, debut: 2, fin: 5, mots: ["3 devis par jour"] }, { rang: 0 }) as { key: string; props: { from: number; durationInFrames: number } };
      expect([n.key, n.props.from, n.props.durationInFrames]).toEqual([`${f.id}-2`, 60, 90]);
    }
    expect(readFileSync("studio-rendu/compositions/interface-claire/Compositions.tsx", "utf8")).toContain('import "./motion-v4/lot7/rendus-lot7";');
    const rendus = readFileSync(join(V4, "lot7/rendus-lot7.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(rendus).not.toMatch(/registerRoot|Geste slot|<Geste/);
    expect(readFileSync(join(V4, "registre-v4.tsx"), "utf8")).not.toMatch(/from "\.\/lot7/);
  });
  it("le mouvement est le commun : zéro exception pour le lot 7", () => {
    expect(readFileSync("scripts/controle-mouvement-exceptions.json", "utf8")).not.toContain("lot7");
    expect(spawnSync(process.execPath, ["scripts/controle-mouvement.mjs"]).status).toBe(0);
    expect(readFileSync(join(V4, "lot7/TitreFixe.tsx"), "utf8")).toContain("communs/mouvement");
    expect(readFileSync(join(V4, "lot7/BarreRecherche.tsx"), "utf8")).toContain("etatEntreeSortie(i, duree)");
  });
});
