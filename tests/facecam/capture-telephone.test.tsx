/** X-23b · une capture dans un téléphone plat. Noms inventés, aucune image. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CaptureFacecam } from "@/domaine/captures-facecam";
import { miseEnPage } from "@/briques/motion";
import { preparerExpliquer, TELEPHONE, type CarteExpliquer, type ProprietesCaptureTelephone } from "@/briques/motion/expliquer";
import { lireEntreesFacecam } from "@/domaine/facecam";
import { appliquerExpliquer, ordresExpliquer } from "@/moteurs/montage-facecam/monteur/expliquer";
import { reglagesMonteurVides, type EtatMonteur, type PassageMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { cartesDesPassages } from "@/moteurs/montage-facecam/raccords";
import type { MotMonteur } from "@/moteurs/montage-facecam/monteur/temps";

const etat = { image: 12 };
const faux = () => ({
  useCurrentFrame: () => etat.image,
  AbsoluteFill: (p: { children?: unknown; style?: object }) => createElement("div", { style: p.style }, p.children as never),
  Img: (p: { src: string; style?: object }) => createElement("img", { src: p.src, style: p.style }),
});
vi.mock("remotion", () => faux());
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());
vi.mock("../../studio-rendu/compositions/commune/motion/polices", () => ({ chargerPolicesMotion: () => undefined }));
const { CaptureTelephone } = await import("../../studio-rendu/compositions/commune/motion/expliquer/CaptureTelephone");

const capture = (x: Partial<CaptureFacecam> = {}): CaptureFacecam => ({
  id: "a", fichierId: "f-a", nom: "Appli", phrase: "mon appli", largeur: 1180, hauteur: 2556, rienACacher: true, zonesCachees: 0, valideLe: "2026-01-01", ...x,
});
const mots: MotMonteur[] = "voici mon appli elle prend les rendez vous pour vous chaque jour sans effort".split(" ").map((mot, index) => ({ index, mot, debutPriseSec: index, finPriseSec: index + 0.4, monteeSec: index }));
const les = (...s: CarteExpliquer["sorte"][]) => new Set<CarteExpliquer["sorte"]>(s);
const ordres = (demande: string, x: { captures?: CaptureFacecam[]; passages?: PassageMonteur[]; possibles?: ReadonlySet<CarteExpliquer["sorte"]> } = {}) =>
  ordresExpliquer(demande, { mots, captures: x.captures ?? [capture()], passages: x.passages ?? [], possibles: x.possibles ?? les("capture-telephone", "ecran-en-grand") });
const vide = (): EtatMonteur => ({ facecam: lireEntreesFacecam({}), reglages: reglagesMonteurVides() });
let n = 0;
const jouer = (demande: string, e = vide(), x: Parameters<typeof ordres>[1] = {}) => {
  const r = ordres(demande, { ...x, passages: e.facecam.passages as PassageMonteur[] });
  if (!r || !("ordre" in r)) throw new Error(JSON.stringify(r));
  const a = appliquerExpliquer(e, r.ordre, { mots, nouvelId: (p) => `${p}-${++n}` });
  if ("refus" in a) throw new Error(a.refus);
  return a;
};
const carte = (x: Partial<Extract<CarteExpliquer, { sorte: "capture-telephone" }>> = {}): CarteExpliquer => ({ sorte: "capture-telephone", captureId: "a", largeur: 1180, hauteur: 2556, ...x });
const props = (c = carte(), ratio: "9:16" | "4:5" | "1:1" = "9:16", ligne = 72) => preparerExpliquer(c, miseEnPage(ratio, "plein-ecran", 4), { ligneSousTitresPct: ligne }).parametres!.proprietes as unknown as ProprietesCaptureTelephone;
const html = (p: Partial<ProprietesCaptureTelephone> = {}, image = 12) => {
  etat.image = image;
  return renderToStaticMarkup(createElement(CaptureTelephone, { ...props(), src: "https://exemple.invalid/a.png", ...p }));
};

describe("X-23b · les ordres", () => {
  it("« mets-la dans un téléphone » : 4 secondes, sur la phrase de la capture, sans vignette", () => {
    const a = jouer("mets-la dans un téléphone");
    const p = a.etat.facecam.passages[0] as PassageMonteur;
    expect(p).toMatchObject({ debutSec: 1, finSec: 5, operation: { description: "Téléphone : capture « Appli »" }, expliquer: { sorte: "capture-telephone" } });
    expect(a.phrase).toContain("Je montre le haut de la capture.");
    const [c] = cartesDesPassages([p]);
    expect(c.miseEnPage).toBeUndefined();
    expect(ordres("montre ma capture dans un téléphone quand je dis « rendez »")).toMatchObject({ ordre: { debutMot: 6 } });
  });
  it("une capture en grand déjà posée passe dans le téléphone, au même moment", () => {
    const grand = jouer("montre ma capture en grand");
    expect(grand.phrase).toContain("Je peux la mettre dans un téléphone");
    const p = jouer("mets-la dans un téléphone", grand.etat).etat.facecam.passages as PassageMonteur[];
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ debutSec: 1, expliquer: { sorte: "capture-telephone" } });
  });
  it("capture en largeur : refusée, avec une proposition si la capture en grand est possible", () => {
    const large = { captures: [capture({ largeur: 1920, hauteur: 1080 })] };
    expect(ordres("montre ma capture dans un téléphone", large)).toEqual({ dire: "Cette capture est en largeur : je peux la montrer en grand." });
    expect(ordres("montre ma capture dans un téléphone", { ...large, possibles: les("capture-telephone") })).toMatchObject({ dire: expect.stringMatching(/^Pas encore possible : /) });
    expect(ordres("montre ma capture dans un téléphone", { captures: [capture({ largeur: 1, hauteur: 1 })] })).toEqual({ dire: "Je ne connais pas la taille de cette image : ajoutez-la à nouveau." });
  });
  it("éteint, ou la capture en grand seule : « Pas encore possible »", () => {
    for (const possibles of [les(), les("ecran-en-grand")]) expect(ordres("mets-la dans un téléphone", { possibles })).toMatchObject({ dire: expect.stringMatching(/^Pas encore possible : /) });
  });
  it("le téléphone seul allumé marche ; « à gauche » : il reste au milieu ; « enlève-la »", () => {
    const e = jouer("mets-la dans un téléphone", vide(), { possibles: les("capture-telephone") }).etat;
    expect(() => jouer("à gauche", e)).toThrow("Le téléphone reste au milieu.");
    expect(jouer("enlève-la", e).etat.facecam.passages).toEqual([]);
  });
});

describe("X-23b · la place", () => {
  it("proportions recopiées de TelephoneVideo, qui ne bouge pas", () => {
    const source = readFileSync("studio-rendu/compositions/interface-claire/motion-v4/lot6/TelephoneVideo.tsx", "utf8");
    for (const [nom, pct] of [["cadre", TELEPHONE.cadrePct], ["rayon", TELEPHONE.rayonPct]] as const) expect(source).toContain(`const ${nom} = Math.round(largeur * ${pct});`);
    expect(source).toContain(`width: Math.round(largeur * ${TELEPHONE.encocheLargeurPct}), height: Math.round(largeur * ${TELEPHONE.encocheHauteurPct})`);
    expect(source).toContain("const hauteur = Math.round(largeur * 2);");
  });
  it("9:16 : 760 px de large, dès y = 192, écran de 714 px, rien sous la ligne des sous-titres", () => {
    const p = props();
    expect(p.telephone).toMatchObject({ x: 160, y: 192, l: 760 });
    expect(p.telephone.l - 2 * p.bord).toBe(714);
    expect(p.coupeY).toBe(1267);
    for (const ligne of [55, 62, 72]) expect(props(carte(), "9:16", ligne).coupeY).toBeLessThanOrEqual((ligne / 100) * 1920 - 100);
  });
  it("autres formats : 70 % de la largeur", () => {
    for (const ratio of ["4:5", "1:1"] as const) {
      const p = props(carte(), ratio);
      expect(p.telephone.l).toBe(Math.round(p.largeur * 0.7));
      expect(p.coupeY).toBeLessThanOrEqual(p.hauteur);
    }
  });
  it("quatre tailles : l'image garde son rapport", () => {
    for (const [largeur, hauteur] of [[1180, 2556], [1080, 1920], [750, 1334], [600, 2400]]) {
      const p = props(carte({ largeur, hauteur }));
      expect(p.image.l).toBe(714);
      expect(Math.abs(p.image.h / p.image.l - hauteur / largeur)).toBeLessThan(0.01);
    }
  });
});

describe("X-23b · le dessin", () => {
  it("sans légende : aucun texte ; rien en 3D ; sans image : il lève", () => {
    const h = html();
    expect(h.replace(/<[^>]*>/g, "")).toBe("");
    expect(h).not.toMatch(/perspective|rotateX|rotateY/);
    expect(html({}, 12)).toBe(html({}, 99));
    expect(() => html({ src: "" })).toThrow();
  });
  it("la légende donnée est affichée, au-dessus du téléphone", () => {
    const p = props(carte({ legende: "vos rendez-vous" }));
    expect(p.telephone.y).toBeGreaterThanOrEqual(p.legende!.y + p.legende!.h);
    expect(html({ legende: p.legende })).toContain("vos rendez-vous");
  });
});
