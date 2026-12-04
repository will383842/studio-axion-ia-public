/**
 * Fiche 11 du plan des effets V4 : GROS MOT ITALIQUE SOULIGNÉ + FLÈCHE (#2) et SURLIGNAGE D'UN GROUPE (#18).
 * Le module pur est vérifié à ses phases (0, 0,25 s, 0,5 s, 0,7 s, fin du mot + 0,4 s), en 9:16 (1080 × 1920) et
 * 16:9 (1920 × 1080), sur une durée courte et une longue. Les composants ne sont que le dessin de l'état pur.
 */
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { COULEURS_CHARTE } from "@/briques/charte/axion-2026";
import { seChevauchent, ZONE_VISAGE, type Rectangle } from "@/briques/plan-scenes/zones";
import {
  emphaseAuTemps,
  flecheHorsVisage,
  LARGEUR_MOT_MAX_PCT,
  MOT_EMPHASE,
  MOT_EMPHASE_ACTIF,
  motEmphase,
  soulignementEmphase,
  surlingageGroupe,
  type BoiteMot,
  type FlecheEmphase,
} from "@/briques/motion/texte-effets/mot-emphase";

vi.mock("remotion", () => ({ delayRender: () => 0, continueRender: () => undefined, cancelRender: () => undefined }));

const IPS = 25;
const DEBUT = 100;
/** Mot court : 6 images (0,24 s). */
const FIN_COURTE = DEBUT + 6;
/** Mot long : 250 images (10 s). */
const FIN_LONGUE = DEBUT + 250;
/** Fenêtres des phases, en images à 25 im/s (mêmes formules que le module). */
const IMAGES_MOT = Math.round(MOT_EMPHASE.motSec * IPS);
const SOULIGNEMENT_DEBUT = Math.round(MOT_EMPHASE.soulignementDebutSec * IPS);
const SOULIGNEMENT_FIN = Math.round(MOT_EMPHASE.soulignementFinSec * IPS);
const FLECHE_DEBUT = Math.round(MOT_EMPHASE.flecheDebutSec * IPS);
const FLECHE_FIN = Math.round(MOT_EMPHASE.flecheFinSec * IPS);
const TENUE = Math.round(MOT_EMPHASE.tenueSec * IPS);

/** Les deux formats de la fiche : 9:16 (1080 × 1920) et 16:9 (1920 × 1080). */
type Format = { nom: string; largeurPx: number; hauteurPx: number };
const FORMATS: readonly Format[] = [
  { nom: "9:16", largeurPx: 1080, hauteurPx: 1920 },
  { nom: "16:9", largeurPx: 1920, hauteurPx: 1080 },
];

const centre = (r: Rectangle): { x: number; y: number } => ({ x: r.x + r.largeur / 2, y: r.y + r.hauteur / 2 });
const boiteDe = (b: BoiteMot): Rectangle => ({ x: b.xPct, y: b.yPct, largeur: b.largeurPct, hauteur: b.hauteurPct });
/** Boîte en px d'un rectangle en % de l'image (le module ne travaille qu'en %, les formats se vérifient en px). */
const enPx = (r: { xPct: number; yPct: number; largeurPct: number; hauteurPct: number }, f: Format): Rectangle => ({
  x: (r.xPct * f.largeurPx) / 100,
  y: (r.yPct * f.hauteurPx) / 100,
  largeur: (r.largeurPct * f.largeurPx) / 100,
  hauteur: (r.hauteurPct * f.hauteurPx) / 100,
});
const cadre = (f: Format): Rectangle => ({ x: 0, y: 0, largeur: f.largeurPx, hauteur: f.hauteurPx });
const dedans = (r: Rectangle, c: Rectangle): boolean =>
  r.x >= c.x - 1e-6 && r.y >= c.y - 1e-6 && r.x + r.largeur <= c.x + c.largeur + 1e-6 && r.y + r.hauteur <= c.y + c.hauteur + 1e-6;
const boiteDuTrait = (f: FlecheEmphase): Rectangle => ({
  x: Math.min(f.de.xPct, f.vers.xPct),
  y: Math.min(f.de.yPct, f.vers.yPct),
  largeur: Math.abs(f.de.xPct - f.vers.xPct),
  hauteur: Math.abs(f.de.yPct - f.vers.yPct),
});

/** Mot sous le visage (la position sûre en face caméra) : la flèche doit venir du bas. */
const MOT_SOUS_LE_VISAGE: BoiteMot = { texte: "Essentiel", ligne: 0, xPct: 20, yPct: 70, largeurPct: 40, hauteurPct: 8 };
/** Mot au-dessus du visage : la flèche s'allonge de côté, jamais par-dessus la zone. */
const MOT_AU_DESSUS: BoiteMot = { texte: "Décision", ligne: 0, xPct: 30, yPct: 2, largeurPct: 20, hauteurPct: 8 };
/** Mot posé sur la zone du visage : aucune flèche. */
const MOT_SUR_LE_VISAGE: BoiteMot = { texte: "Visage", ligne: 0, xPct: 30, yPct: 30, largeurPct: 30, hauteurPct: 10 };

/** Groupe de trois mots sur deux lignes, dans l'ordre des mots. */
const GROUPE: BoiteMot[] = [
  { texte: "Le", ligne: 0, xPct: 10, yPct: 60, largeurPct: 8, hauteurPct: 7 },
  { texte: "résultat", ligne: 0, xPct: 20, yPct: 60, largeurPct: 24, hauteurPct: 7 },
  { texte: "parle", ligne: 1, xPct: 10, yPct: 68, largeurPct: 18, hauteurPct: 7 },
];
const DEBUTS_MOTS = [100, 120, 140];

describe("fiche 11 : valeurs figées et interrupteur", () => {
  it("l'interrupteur neuf est ÉTEINT et les valeurs de la fiche sont exactes", () => {
    expect(MOT_EMPHASE_ACTIF).toBe(false);
    expect(MOT_EMPHASE).toEqual({
      motSec: 0.25,
      soulignementDebutSec: 0.25,
      soulignementFinSec: 0.5,
      flecheDebutSec: 0.4,
      flecheFinSec: 0.7,
      tenueSec: 0.4,
      echelleDepart: 0.92,
      lettresMax: 14,
      partLargeurMax: 0.7,
      motsGroupeMin: 2,
      balayageMotSec: 0.25,
      longueurFlechePct: 16,
      epaisseurSoulignement: 6,
    });
    // La largeur utile (90 % du cadre, convention de `ZONES`) donne 63 % pour un mot.
    expect(LARGEUR_MOT_MAX_PCT).toBeCloseTo(63, 10);
  });

  it("un seul mot, 14 lettres au plus : 14 passe, 15 est refusé", () => {
    expect(motEmphase("Essentiel", 40)).toEqual({ texte: "Essentiel", lettres: 9, largeurPct: 40 });
    expect(motEmphase("  quatorzelettre ", 40)).toEqual({ texte: "quatorzelettre", lettres: 14, largeurPct: 40 });
    expect(motEmphase("quinzelettresxx", 40)).toBeNull();
    expect(motEmphase("anticonstitutionnel", 40)).toBeNull();
  });

  it("deux mots, mot vide ou largeur hors des 70 % de la largeur utile : refusés", () => {
    expect(motEmphase("deux mots", 40)).toBeNull();
    expect(motEmphase("   ", 40)).toBeNull();
    expect(motEmphase("Mot", LARGEUR_MOT_MAX_PCT)).not.toBeNull();
    expect(motEmphase("Mot", LARGEUR_MOT_MAX_PCT + 0.1)).toBeNull();
    expect(motEmphase("Mot", 70)).toBeNull();
    expect(motEmphase("Mot", 0)).toBeNull();
    expect(motEmphase("Mot", Number.NaN)).toBeNull();
  });
});

describe("emphaseAuTemps : les phases de la fiche (0, 0,25 s, 0,5 s, 0,7 s, tenue)", () => {
  const etat = (image: number, fin: number = FIN_LONGUE) => emphaseAuTemps(image, IPS, { debutMotImage: DEBUT, finMotImage: fin });
  const repos = { mot: { opacite: 0, echelle: MOT_EMPHASE.echelleDepart }, soulignement: 0, fleche: 0 };

  it("les fenêtres tombent sur les secondes de la fiche (25 im/s)", () => {
    expect([IMAGES_MOT, SOULIGNEMENT_DEBUT, SOULIGNEMENT_FIN, FLECHE_DEBUT, FLECHE_FIN, TENUE]).toEqual([6, 6, 13, 10, 18, 10]);
  });

  it("image 0 : le mot est à l'échelle de départ, aucun tracé", () => {
    expect(etat(DEBUT)).toEqual(repos);
  });

  it("0,25 s : le mot est là (plein, échelle 1), le soulignement et la flèche n'ont pas commencé", () => {
    const e = etat(DEBUT + IMAGES_MOT);
    expect(e.mot).toEqual({ opacite: 1, echelle: 1 });
    expect(e.soulignement).toBe(0);
    expect(e.fleche).toBe(0);
  });

  it("le mot grossit et s'éclaircit pendant ses 0,25 s, jamais au-delà de 1", () => {
    const etats = Array.from({ length: IMAGES_MOT + 1 }, (_, i) => etat(DEBUT + i));
    expect(etats[0].mot.opacite).toBe(0);
    for (let i = 1; i <= IMAGES_MOT; i++) {
      expect(etats[i].mot.opacite).toBeGreaterThanOrEqual(etats[i - 1].mot.opacite);
      expect(etats[i].mot.echelle).toBeGreaterThanOrEqual(etats[i - 1].mot.echelle);
      expect(etats[i].mot.echelle).toBeLessThanOrEqual(1);
    }
    expect(etats[IMAGES_MOT].mot.echelle).toBe(1);
  });

  it("milieu du soulignement (0,375 s) : la moitié du tracé, la flèche pas encore", () => {
    const e = etat(DEBUT + (SOULIGNEMENT_DEBUT + SOULIGNEMENT_FIN) / 2);
    expect(e.soulignement).toBeCloseTo(0.5, 6);
    expect(e.fleche).toBe(0);
  });

  it("0,5 s : le soulignement est fini, la flèche commence", () => {
    const e = etat(DEBUT + SOULIGNEMENT_FIN);
    expect(e.soulignement).toBe(1);
    expect(e.fleche).toBeCloseTo((SOULIGNEMENT_FIN - FLECHE_DEBUT) / (FLECHE_FIN - FLECHE_DEBUT), 6);
  });

  it("0,7 s : la flèche est finie ; la tenue garde tout en place jusqu'à la fin du mot plus 0,4 s", () => {
    expect(etat(DEBUT + FLECHE_FIN).fleche).toBe(1);
    expect(etat(FIN_LONGUE + TENUE - 1)).toEqual({ mot: { opacite: 1, echelle: 1 }, soulignement: 1, fleche: 1 });
    expect(etat(FIN_LONGUE + TENUE)).toEqual(repos);
    expect(etat(FIN_LONGUE + TENUE + 40)).toEqual(repos);
  });

  it("mot très court : la tenue s'arrête à la fin du mot plus 0,4 s, même si la flèche n'a pas fini", () => {
    const dernier = etat(FIN_COURTE + TENUE - 1, FIN_COURTE);
    expect(dernier.mot).toEqual({ opacite: 1, echelle: 1 });
    expect(dernier.soulignement).toBe(1);
    expect(dernier.fleche).toBeLessThan(1);
    expect(etat(FIN_COURTE + TENUE, FIN_COURTE)).toEqual(repos);
  });

  it("durée longue (10 s) : les mêmes phases, la tenue tient jusqu'à la fin du mot", () => {
    expect(etat(DEBUT + 150)).toEqual({ mot: { opacite: 1, echelle: 1 }, soulignement: 1, fleche: 1 });
    expect(etat(FIN_LONGUE - 1)).toEqual({ mot: { opacite: 1, echelle: 1 }, soulignement: 1, fleche: 1 });
    expect(etat(FIN_LONGUE + TENUE)).toEqual(repos);
  });

  it("avant le début, fin antérieure au début, entrée illisible : repos, jamais d'exception", () => {
    expect(etat(DEBUT - 1)).toEqual(repos);
    expect(emphaseAuTemps(DEBUT + 5, IPS, { debutMotImage: DEBUT, finMotImage: DEBUT - 3 })).toEqual(repos);
    for (const image of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) expect(etat(image)).toEqual(repos);
    for (const fin of [Number.NaN, Number.POSITIVE_INFINITY]) expect(etat(DEBUT + 5, fin)).toEqual(repos);
    expect(emphaseAuTemps(Number.NaN, IPS, { debutMotImage: Number.NaN, finMotImage: Number.NaN })).toEqual(repos);
  });

  it("cadence illisible (0, négative, NaN, Infinity) : état fini, jamais NaN", () => {
    for (const ips of [0, -25, Number.NaN, Number.POSITIVE_INFINITY]) {
      const e = emphaseAuTemps(DEBUT + 1, ips, { debutMotImage: DEBUT, finMotImage: FIN_LONGUE });
      expect(e.mot.opacite).toBe(1);
      for (const v of [e.mot.opacite, e.mot.echelle, e.soulignement, e.fleche]) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("déterministe : même entrée = même état", () => {
    expect(etat(DEBUT + 9)).toEqual(etat(DEBUT + 9));
  });

  it("le soulignement du mot est juste sous sa boîte ; boîte illisible : rien", () => {
    expect(soulignementEmphase(MOT_SOUS_LE_VISAGE)).toEqual({ xPct: 20, yPct: 78, largeurPct: 40 });
    expect(soulignementEmphase({ ...MOT_SOUS_LE_VISAGE, largeurPct: 0 })).toBeNull();
    expect(soulignementEmphase({ ...MOT_SOUS_LE_VISAGE, xPct: 90 })).toBeNull();
    expect(soulignementEmphase({ ...MOT_SOUS_LE_VISAGE, hauteurPct: Number.NaN })).toBeNull();
  });
});

describe("flèche : toujours orientée hors du visage", () => {
  it("mot sous le visage : la flèche vient du bas, sa queue sous la zone du visage", () => {
    const f = flecheHorsVisage(MOT_SOUS_LE_VISAGE);
    expect(f).not.toBeNull();
    expect(f!.vers).toEqual({ xPct: 40, yPct: 78 });
    expect(f!.de).toEqual({ xPct: 40, yPct: 94 });
    expect(f!.de.yPct).toBeGreaterThan(f!.vers.yPct);
    expect(f!.de.yPct).toBeGreaterThanOrEqual(ZONE_VISAGE.y + ZONE_VISAGE.hauteur);
    expect(seChevauchent(boiteDuTrait(f!), ZONE_VISAGE)).toBe(false);
  });

  it("mot au-dessus du visage : la flèche s'allonge de côté, jamais par-dessus la zone", () => {
    const f = flecheHorsVisage(MOT_AU_DESSUS);
    expect(f).not.toBeNull();
    expect(f!.vers).toEqual({ xPct: 30, yPct: 6 });
    expect(f!.de).toEqual({ xPct: 14, yPct: 6 });
    expect(seChevauchent(boiteDuTrait(f!), ZONE_VISAGE)).toBe(false);
  });

  it("la flèche s'éloigne du visage : son allongement va du côté opposé au centre du visage", () => {
    for (const boite of [MOT_SOUS_LE_VISAGE, MOT_AU_DESSUS]) {
      const f = flecheHorsVisage(boite)!;
      const c = centre(boiteDe(boite));
      const cv = centre(ZONE_VISAGE);
      expect((f.de.xPct - f.vers.xPct) * (c.x - cv.x) + (f.de.yPct - f.vers.yPct) * (c.y - cv.y)).toBeGreaterThan(0);
    }
  });

  it("mot posé sur le visage : aucune flèche", () => {
    expect(flecheHorsVisage(MOT_SUR_LE_VISAGE)).toBeNull();
    expect(flecheHorsVisage({ ...MOT_SUR_LE_VISAGE, xPct: 40, yPct: 20 })).toBeNull();
  });

  it("boîte illisible ou longueur illisible : repli sur la longueur de la fiche, ou rien", () => {
    expect(flecheHorsVisage({ ...MOT_SOUS_LE_VISAGE, largeurPct: 0 })).toBeNull();
    expect(flecheHorsVisage({ ...MOT_SOUS_LE_VISAGE, yPct: 96 })).toBeNull();
    expect(flecheHorsVisage({ ...MOT_SOUS_LE_VISAGE, hauteurPct: Number.NaN })).toBeNull();
    expect(flecheHorsVisage(MOT_SOUS_LE_VISAGE, 0)).toEqual(flecheHorsVisage(MOT_SOUS_LE_VISAGE));
    expect(flecheHorsVisage(MOT_SOUS_LE_VISAGE, Number.NaN)).toEqual(flecheHorsVisage(MOT_SOUS_LE_VISAGE));
    expect(flecheHorsVisage(MOT_SOUS_LE_VISAGE, 4)!.de.yPct).toBe(82);
  });

  it("la pointe est sur le bord du mot et la flèche pointe vers lui (jamais à côté)", () => {
    for (const boite of [MOT_SOUS_LE_VISAGE, MOT_AU_DESSUS]) {
      const f = flecheHorsVisage(boite)!;
      const r = boiteDe(boite);
      const surLeBord =
        (f.vers.xPct === r.x || f.vers.xPct === r.x + r.largeur) && f.vers.yPct >= r.y - 1e-9 && f.vers.yPct <= r.y + r.hauteur + 1e-9;
      const surLeBordHautBas =
        (f.vers.yPct === r.y || f.vers.yPct === r.y + r.hauteur) && f.vers.xPct >= r.x - 1e-9 && f.vers.xPct <= r.x + r.largeur + 1e-9;
      expect(surLeBord || surLeBordHautBas).toBe(true);
      const c = centre(r);
      expect((f.vers.xPct - f.de.xPct) * (c.x - f.vers.xPct) + (f.vers.yPct - f.de.yPct) * (c.y - f.vers.yPct)).toBeGreaterThan(0);
    }
  });

  it("grille de mots (9:16 et 16:9) : aucune flèche ne traverse la zone du visage ni ne sort du cadre", () => {
    let dessinees = 0;
    for (let x = 0; x <= 80; x += 10) {
      for (let y = 0; y <= 92; y += 8) {
        for (const largeurPct of [10, 30]) {
          const boite: BoiteMot = { texte: "Mot", ligne: 0, xPct: x, yPct: y, largeurPct, hauteurPct: 6 };
          const f = flecheHorsVisage(boite);
          if (f === null) continue;
          dessinees += 1;
          const ou = `${x},${y},${largeurPct}`;
          expect(seChevauchent(boiteDuTrait(f), ZONE_VISAGE), ou).toBe(false);
          expect(seChevauchent({ x: f.de.xPct, y: f.de.yPct, largeur: 0, hauteur: 0 }, ZONE_VISAGE), ou).toBe(false);
          expect(seChevauchent({ x: f.vers.xPct, y: f.vers.yPct, largeur: 0, hauteur: 0 }, ZONE_VISAGE), ou).toBe(false);
          expect(Math.hypot(f.de.xPct - f.vers.xPct, f.de.yPct - f.vers.yPct), ou).toBeCloseTo(MOT_EMPHASE.longueurFlechePct, 6);
          // La flèche entière tient dans le cadre, dans les deux formats.
          const trait = { xPct: boiteDuTrait(f).x, yPct: boiteDuTrait(f).y, largeurPct: boiteDuTrait(f).largeur, hauteurPct: boiteDuTrait(f).hauteur };
          for (const format of FORMATS) expect(dedans(enPx(trait, format), cadre(format)), `${ou} ${format.nom}`).toBe(true);
        }
      }
    }
    expect(dessinees).toBeGreaterThan(50);
  });
});

describe("surlingageGroupe : une bande par ligne, balayée dans l'ordre des mots", () => {
  const bandes = (image: number, boites: BoiteMot[] = GROUPE, debuts: number[] = DEBUTS_MOTS) => surlingageGroupe(boites, image, IPS, debuts);

  it("une bande par ligne, dans l'ordre des lignes, chacune sur l'union de ses mots", () => {
    const b = bandes(200);
    expect(b).not.toBeNull();
    expect(b!.map((x) => x.ligne)).toEqual([0, 1]);
    expect(b!.map((x) => [x.premierMot, x.dernierMot])).toEqual([[0, 1], [2, 2]]);
    expect(b![0]).toMatchObject({ xPct: 10, yPct: 60, largeurPct: 34, hauteurPct: 7, debutImage: 100, avancement: 1, apparue: true });
    expect(b![1]).toMatchObject({ xPct: 10, yPct: 68, largeurPct: 18, hauteurPct: 7, debutImage: 140, avancement: 1, apparue: true });
  });

  it("le balayage suit l'ordre des mots, ligne par ligne", () => {
    expect(bandes(99)![0]).toMatchObject({ avancement: 0, apparue: false });
    expect(bandes(100)![0]).toMatchObject({ avancement: 0, apparue: true });
    expect(bandes(106)![0].avancement).toBeCloseTo(8 / 34, 4);
    expect(bandes(120)![0].avancement).toBeCloseTo(10 / 34, 4);
    expect(bandes(126)![0].avancement).toBe(1);
    // La deuxième ligne ne bouge pas tant que SON mot n'a pas commencé.
    expect(bandes(139)![1]).toMatchObject({ avancement: 0, apparue: false });
    expect(bandes(140)![1]).toMatchObject({ avancement: 0, apparue: true });
    expect(bandes(146)![1].avancement).toBe(1);
  });

  it("le balayage d'une bande ne recule jamais", () => {
    let precedent = 0;
    for (let image = 100; image <= 150; image += 1) {
      const a = bandes(image)![0].avancement;
      expect(a).toBeGreaterThanOrEqual(precedent);
      precedent = a;
    }
    expect(precedent).toBe(1);
  });

  it("9:16 et 16:9 : les bandes en px restent dans le cadre", () => {
    for (const format of FORMATS) {
      for (const b of bandes(200)!) expect(dedans(enPx(b, format), cadre(format)), format.nom).toBe(true);
    }
  });

  it("refus : un seul mot, débuts manquants ou illisibles, boîte hors cadre, mot trop long, image illisible", () => {
    expect(bandes(100, [GROUPE[0]], [100])).toBeNull();
    expect(bandes(100, GROUPE, [100, 120])).toBeNull();
    expect(bandes(100, GROUPE, [100, Number.NaN, 140])).toBeNull();
    expect(bandes(Number.NaN)).toBeNull();
    expect(bandes(100, [{ ...GROUPE[0], xPct: 95 }, GROUPE[1]], [100, 120])).toBeNull();
    expect(bandes(100, [{ ...GROUPE[0], texte: "anticonstitutionnel" }, GROUPE[1]], [100, 120])).toBeNull();
    expect(bandes(100, [{ ...GROUPE[0], texte: "deux mots" }, GROUPE[1]], [100, 120])).toBeNull();
    expect(bandes(100, [{ ...GROUPE[0], ligne: -1 }, GROUPE[1]], [100, 120])).toBeNull();
  });

  it("cadence illisible : balayage borné, jamais NaN", () => {
    for (const ips of [0, -25, Number.NaN, Number.POSITIVE_INFINITY]) {
      const b = surlingageGroupe(GROUPE, 130, ips, DEBUTS_MOTS);
      expect(b).not.toBeNull();
      for (const bande of b!) {
        expect(Number.isFinite(bande.avancement)).toBe(true);
        expect(bande.avancement).toBeGreaterThanOrEqual(0);
        expect(bande.avancement).toBeLessThanOrEqual(1);
      }
    }
  });

  it("déterministe : même entrée = mêmes bandes", () => {
    expect(bandes(120)).toEqual(bandes(120));
  });
});

type Composant = (props: Record<string, unknown>) => React.ReactElement | null;
type ModuleComposants = { MotEmphase: Composant; SurlingageGroupe: Composant; FAMILLE_MOT_EMPHASE: string };
let C: ModuleComposants;
beforeAll(async () => {
  // Chemin CALCULÉ : le tsc racine exclut studio-rendu (comme les autres tests de composants).
  const base = ["..", "..", "..", "studio-rendu", "compositions", "commune", "texte-effets"];
  C = (await import(/* @vite-ignore */ [...base, "MotEmphase"].join("/"))) as ModuleComposants;
});

const rendre = (composant: Composant, props: Record<string, unknown>): string =>
  renderToStaticMarkup(React.createElement(composant as React.FC<Record<string, unknown>>, props));
const propsMot = (image: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  boite: MOT_SOUS_LE_VISAGE,
  image,
  ips: IPS,
  debutMotImage: DEBUT,
  finMotImage: FIN_LONGUE,
  fond: "ivoire",
  ...extra,
});
const hexDe = (html: string): string[] => [...html.matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0].toUpperCase());

describe("composants : dessin de l'état pur, pièces réutilisées telles quelles", () => {
  it("MotEmphase : le mot en italique, son soulignement et sa flèche", () => {
    const html = rendre(C.MotEmphase, propsMot(DEBUT + IMAGES_MOT + 5));
    expect(html).toContain("data-mot-emphase");
    expect(html).toContain("Essentiel");
    expect(html).toContain("italic");
    expect(html).toContain(C.FAMILLE_MOT_EMPHASE);
    expect(html).toContain("data-mot-emphase-fleche");
    expect(html).toContain("stroke-dashoffset");
  });

  it("MotEmphase : rien avant le mot, rien après la tenue, rien pour un mot refusé", () => {
    expect(rendre(C.MotEmphase, propsMot(DEBUT - 1))).toBe("");
    expect(rendre(C.MotEmphase, propsMot(FIN_LONGUE + TENUE))).toBe("");
    expect(rendre(C.MotEmphase, propsMot(DEBUT + 20, { boite: { ...MOT_SOUS_LE_VISAGE, texte: "anticonstitutionnel" } }))).toBe("");
    expect(rendre(C.MotEmphase, propsMot(DEBUT + 20, { boite: MOT_SUR_LE_VISAGE }))).toContain("data-mot-emphase");
  });

  it("MotEmphase : opacité et échelle du mot suivent l'état pur", () => {
    const demi = emphaseAuTemps(DEBUT + 3, IPS, { debutMotImage: DEBUT, finMotImage: FIN_LONGUE });
    expect(rendre(C.MotEmphase, propsMot(DEBUT + 3))).toContain(`opacity:${demi.mot.opacite}`);
    expect(demi.mot.opacite).toBeCloseTo(0.5, 6);
    const plein = rendre(C.MotEmphase, propsMot(DEBUT + 30));
    expect(plein).toContain("opacity:1");
    expect(plein).toContain("scale(1)");
  });

  it("MotEmphase : toutes les couleurs du balisage sont celles de la charte", () => {
    const hex = hexDe(rendre(C.MotEmphase, propsMot(DEBUT + 30)));
    expect(hex.length).toBeGreaterThan(0);
    for (const c of hex) expect(COULEURS_CHARTE).toContain(c);
  });

  it("MotEmphase : même entrée = même balisage", () => {
    expect(rendre(C.MotEmphase, propsMot(DEBUT + 30))).toBe(rendre(C.MotEmphase, propsMot(DEBUT + 30)));
  });

  it("SurlingageGroupe : une bande par ligne, aux couleurs de la charte", () => {
    const html = rendre(C.SurlingageGroupe, { boitesMots: GROUPE, debutsMots: DEBUTS_MOTS, image: 200, ips: IPS, fond: "ivoire" });
    expect(html).toContain("data-surlingage-groupe");
    expect(html.match(/data-surlingage-ligne="/g)).toHaveLength(2);
    const hex = hexDe(html);
    expect(hex.length).toBeGreaterThan(0);
    for (const c of hex) expect(COULEURS_CHARTE).toContain(c);
  });

  it("SurlingageGroupe : groupe refusé → rien ; même entrée = même balisage", () => {
    expect(rendre(C.SurlingageGroupe, { boitesMots: [GROUPE[0]], debutsMots: [100], image: 200, ips: IPS, fond: "ivoire" })).toBe("");
    const props = { boitesMots: GROUPE, debutsMots: DEBUTS_MOTS, image: 130, ips: IPS, fond: "ivoire" };
    expect(rendre(C.SurlingageGroupe, props)).toBe(rendre(C.SurlingageGroupe, props));
  });
});

describe("gardes statiques de la fiche", () => {
  it("le module pur : aucun alias @/, ni React, ni Remotion, ni horloge, ni hasard, ni réseau, aucune couleur", () => {
    const s = readFileSync("src/briques/motion/texte-effets/mot-emphase.ts", "utf8");
    expect(s).not.toMatch(/from\s+["']@\//);
    expect(s).not.toMatch(/from\s+["'](react|remotion)/);
    expect(s).not.toMatch(/Date\.now|Math\.random|performance\.now|fetch\(/);
    expect(s).not.toMatch(/#[0-9a-fA-F]{6}/);
    // La zone du visage vient de `plan-scenes/zones.ts` par import RELATIF (jamais recopiée en valeurs).
    expect(s).toMatch(/from\s+["']\.\.\/\.\.\/plan-scenes\/zones["']/);
    expect(s).toContain("ZONE_VISAGE");
    expect(s).toContain("MOT_EMPHASE_ACTIF = false");
  });

  it("le composant : aucun alias @/, aucune horloge Remotion, aucune couleur en dur, pièces réutilisées", () => {
    const s = readFileSync("studio-rendu/compositions/commune/texte-effets/MotEmphase.tsx", "utf8");
    expect(s).not.toMatch(/from\s+["']@\//);
    expect(s).not.toMatch(/useCurrentFrame|useVideoConfig|Math\.random|Date\.now|new Date|fetch\(/);
    expect(s).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    for (const piece of ["OBJET_SURLIGNEUR", "OBJET_FLECHE_DROITE", "TraceSvg", "couleurDuTon"]) expect(s).toContain(piece);
  });
});
