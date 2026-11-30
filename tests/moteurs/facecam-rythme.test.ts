/**
 * FICHE 29 du plan des effets V4 (« brancher-facecam-v1 ») — `rythmeFacecam`, le rythme de la chaîne face caméra.
 *
 * Ce que la fiche exige, et que ces tests vérifient :
 *  - ÉTEINT (le défaut : `rythmeVideo.facecam` absent ou lecture en échec) → `{ rythmeRealisation: "equilibre",
 *    zoomsImpact: [], poses: [] }`, soit l'appel d'aujourd'hui (`rythme: "equilibre"`, zooms du monteur inchangés) ;
 *  - ALLUMÉ en dynamique → rythme « dynamique » et zooms appliqués à 115 % au plus (`ZOOM_TAILLE`) ;
 *  - un zoom d'impact qui chevauche un zoom du monteur est écarté (le monteur gagne) ;
 *  - les deux ratios (1080×1920 en 9/16, 1920×1080 en 16/9), en durée courte (≤ 2 s) et longue ;
 *  - les poses ne sortent jamais du permis `effetsPermis("facecam", niveau)` ni de la vidéo ;
 *  - les déclinaisons gardent les mêmes instants que la vidéo maître ;
 *  - pureté du fichier : aucune horloge, aucun `Math.random`, aucun réseau.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { MotHorodate } from "@/domaine/types";
import type { PassageFacecam } from "@/domaine/facecam";
import { CLE_ENTREE_BIBLIOTHEQUE } from "@/briques/bibliotheque-video/schema";
import { PROFIL_FACECAM } from "@/briques/bibliotheque-video/profils/facecam";
import { VERSION_BIBLIOTHEQUE } from "@/briques/bibliotheque-video/version";
import { plansDuFormat } from "@/briques/formats-facecam/cadrage";
import { appliquerZooms, realiser, ZOOM_MIN_SEC, ZOOM_TAILLE, type PlanCamera } from "@/briques/realisation";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { zoomsDesPassages } from "@/moteurs/montage-facecam/chaine";
import { rythmeFacecam, type CommandeRythme, type DepsRythmeFacecam } from "@/moteurs/montage-facecam/rythme";

/** Source 4K horizontale : les deux sorties de la fiche en sont recadrées. */
const SOURCE = { largeur: 3840, hauteur: 2160 };
/** 1080×1920 (9/16) et 1920×1080 (16/9), comme tous les effets du plan. */
const RATIOS = { "9:16": 1080 / 1920, "16:9": 1920 / 1080 } as const;
/** Durée courte (≤ 2 s) et durée longue de la fiche. */
const DUREES = [1.8, 180] as const;

/** Interrupteur allumé (le réglage lu est `{}` : allumé sans niveau). */
const ALLUME: DepsRythmeFacecam = { lire: async () => ({}) };
/** Interrupteur éteint : c'est le défaut (`lireReglageRythme` rend `null` tant que rien n'est écrit en base). */
const ETEINT: DepsRythmeFacecam = { lire: async () => null };

/** Mots forts du lexique de `estMotFort` (le distributeur les exige pour `etape-fond-flou`). */
const FORTS = ["argent", "gratuit", "diagnostic", "facture", "devis"] as const;

/**
 * Parole régulière (2,5 mots/s) : un mot sur cinq est fort ET marqué `enValeur` (mot important de la réalisation,
 * donc candidat au zoom d'impact) ; les autres sont des mots outils.
 */
function parole(dureeSec: number, pas = 0.4): MotHorodate[] {
  const mots: MotHorodate[] = [];
  let i = 0;
  for (let t = 0; t + pas <= dureeSec + 1e-9; t += pas, i++) {
    const fort = i % 5 === 2;
    mots.push({ mot: fort ? FORTS[Math.floor(i / 5) % FORTS.length]! : "et", debutSec: +t.toFixed(3), finSec: +(t + pas * 0.8).toFixed(3), ...(fort ? { enValeur: true } : {}) });
  }
  return mots;
}

/** Mots dans le temps du montage d'une prise gardée entière (aucune coupe : les deux temps coïncident). */
const motsDuMontage = (dureeSec: number): MotHorodate[] => parole(dureeSec);

/** Commande minimale : ce que `rythmeFacecam` lit (entrées, dosage, identifiant pour la graine). */
function commande(patch: Partial<CommandeRythme> = {}): CommandeRythme {
  return { videoId: "v-fiche-29", entrees: {}, dosageMotion: { cran: "dynamique", choisiPar: "video" }, ...patch };
}

/** Un zoom demandé au monteur (passage `zoom`, temps du montage) : la forme que `zoomsDesPassages` reconnaît. */
type PassageAvecOperation = PassageFacecam & { operation?: { type?: string } };
const zoomMonteur = (debutSec: number, finSec: number): PassageAvecOperation => ({ id: "p-zoom", type: "zoom", debutSec, finSec, operation: { type: "zoom" } });

/** Commande dont le monteur a demandé un zoom de `debutSec` à `finSec`. */
function commandeAvecZoomMonteur(debutSec: number, finSec: number): CommandeRythme {
  return commande({ entrees: { facecam: { passages: [zoomMonteur(debutSec, finSec)] } } });
}

/** Entrée bibliothèque figée qui porte le profil du format face caméra (aucune capacité `rythme.*` n'y est permise). */
const COMMANDE_AVEC_PROFIL: CommandeRythme = commande({
  entrees: { [CLE_ENTREE_BIBLIOTHEQUE]: { version: VERSION_BIBLIOTHEQUE, profil: PROFIL_FACECAM, recents: [], graine: "graine-de-test", figeeLe: "2026-01-01T00:00:00.000Z" } },
});

/** Montage réel de la prise gardée entière, au rythme rendu par la fiche. */
function plans(dureeSec: number, ratio: number, rythme: "sobre" | "equilibre" | "dynamique"): PlanCamera[] {
  return realiser({ gardes: [{ debutSec: 0, finSec: dureeSec }], mots: parole(dureeSec), source: SOURCE, ratioSortie: ratio, rythme }).plans;
}

/** Les tailles des plans serrés par un zoom demandé (au monteur ou d'impact). */
const taillesZoom = (p: readonly PlanCamera[]): number[] => p.filter((x) => x.zoomDemande).map((x) => x.taille);

describe("fiche 29 — interrupteur éteint : rien ne change", () => {
  it("lecture éteinte (`null`) : rythme « equilibre », aucun zoom d'impact, aucune pose", async () => {
    for (const duree of DUREES) {
      await expect(rythmeFacecam(commande(), parole(duree), duree, RATIOS["9:16"], ETEINT)).resolves.toEqual({
        rythmeRealisation: "equilibre",
        zoomsImpact: [],
        poses: [],
      });
    }
  });

  it("lecture en échec : éteint aussi (jamais d'exception)", async () => {
    const enPanne: DepsRythmeFacecam = {
      lire: async () => {
        throw new Error("base injoignable");
      },
    };
    await expect(rythmeFacecam(commande(), parole(30), 30, RATIOS["9:16"], enPanne)).resolves.toEqual({
      rythmeRealisation: "equilibre",
      zoomsImpact: [],
      poses: [],
    });
  });

  it("les plans et les zooms rendus sont EXACTEMENT ceux d'aujourd'hui (`rythme: \"equilibre\"`, zooms du monteur seuls)", async () => {
    const duree = 30;
    const c = commandeAvecZoomMonteur(8, 11);
    const rf = await rythmeFacecam(c, motsDuMontage(duree), duree, RATIOS["9:16"], ETEINT);
    const monteur = zoomsDesPassages([zoomMonteur(8, 11)]);
    const avant = appliquerZooms(plans(duree, RATIOS["9:16"], "equilibre"), monteur, SOURCE);
    const apres = appliquerZooms(plans(duree, RATIOS["9:16"], rf.rythmeRealisation), [...monteur, ...rf.zoomsImpact], SOURCE);
    expect(rf.rythmeRealisation).toBe("equilibre");
    expect(apres).toEqual(avant);
    expect(taillesZoom(apres)).toEqual([ZOOM_TAILLE]);
  });
});

describe("fiche 29 — interrupteur allumé : le rythme suit le dosage", () => {
  it("dosage dynamique → rythme « dynamique », zooms appliqués à 115 % au plus", async () => {
    const duree = 60;
    const rf = await rythmeFacecam(commande(), motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
    expect(rf.rythmeRealisation).toBe("dynamique");
    expect(rf.zoomsImpact.length).toBeGreaterThan(0);
    for (const z of rf.zoomsImpact) {
      expect(z.debutSec).toBeGreaterThanOrEqual(0);
      expect(z.finSec).toBeLessThanOrEqual(duree + 1e-9);
      expect(z.finSec - z.debutSec).toBeGreaterThanOrEqual(ZOOM_MIN_SEC - 1e-9);
    }
    const poses = appliquerZooms(plans(duree, RATIOS["9:16"], rf.rythmeRealisation), rf.zoomsImpact, SOURCE, RATIOS["9:16"]);
    expect(taillesZoom(poses).length).toBeGreaterThan(0);
    for (const p of poses) expect(p.taille).toBeLessThanOrEqual(ZOOM_TAILLE);
  });

  it("chaque cran du dosage donne son rythme : sobre → sobre, equilibre → equilibre, aucun → sobre (sans effet)", async () => {
    const duree = 30;
    const attendus = [
      { cran: "sobre", rythme: "sobre", zooms: true },
      { cran: "equilibre", rythme: "equilibre", zooms: true },
      { cran: "dynamique", rythme: "dynamique", zooms: true },
      { cran: "aucun", rythme: "sobre", zooms: false },
    ] as const;
    for (const a of attendus) {
      const c = commande({ dosageMotion: { cran: a.cran, choisiPar: "video" } });
      const rf = await rythmeFacecam(c, motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
      expect(rf.rythmeRealisation, a.cran).toBe(a.rythme);
      expect(rf.zoomsImpact.length > 0, `${a.cran} : zooms`).toBe(a.zooms);
      if (a.cran === "aucun") expect(rf.poses).toEqual([]);
    }
  });

  it("sans dosage dans la commande : « standard » → « equilibre » (le défaut de `niveauDepuisDosage`)", async () => {
    const c = commande({ dosageMotion: undefined });
    const rf = await rythmeFacecam(c, motsDuMontage(30), 30, RATIOS["9:16"], ALLUME);
    expect(rf.rythmeRealisation).toBe("equilibre");
  });

  it("le monteur gagne : un zoom d'impact qui chevauche un zoom du monteur est écarté", async () => {
    const duree = 60;
    const sansMonteur = await rythmeFacecam(commande(), motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
    const premier = sansMonteur.zoomsImpact[0]!;
    const avecMonteur = await rythmeFacecam(commandeAvecZoomMonteur(premier.debutSec, premier.finSec), motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
    expect(avecMonteur.zoomsImpact.some((z) => z.debutSec === premier.debutSec && z.finSec === premier.finSec)).toBe(false);
    // Les autres zooms d'impact, loin du zoom du monteur, restent.
    expect(avecMonteur.zoomsImpact.length).toBe(sansMonteur.zoomsImpact.length - 1);
  });
});

describe("fiche 29 — les deux ratios, durée courte et longue", () => {
  for (const [nom, ratio] of Object.entries(RATIOS)) {
    for (const duree of DUREES) {
      it(`${nom}, ${duree} s : rien ne sort de la vidéo, aucune exception`, async () => {
        const rf = await rythmeFacecam(commande(), motsDuMontage(duree), duree, ratio, ALLUME);
        expect(rf.rythmeRealisation).toBe("dynamique");
        for (const z of rf.zoomsImpact) {
          expect(z.debutSec).toBeGreaterThanOrEqual(0);
          expect(z.finSec).toBeLessThanOrEqual(duree + 1e-9);
        }
        // Une vidéo plus courte que le zoom minimal (2 s) n'en reçoit aucun.
        if (duree < ZOOM_MIN_SEC) expect(rf.zoomsImpact).toEqual([]);
        const dureeMs = Math.round(duree * 1000);
        for (const pose of rf.poses) {
          expect(pose.debutMs).toBeGreaterThanOrEqual(0);
          expect(pose.finMs).toBeLessThanOrEqual(dureeMs + 1e-9);
          expect(effetsPermis("facecam", "dynamique")).toContain(pose.effetId);
        }
        const plansRendus = appliquerZooms(plans(duree, ratio, rf.rythmeRealisation), rf.zoomsImpact, SOURCE, ratio);
        for (const p of plansRendus) expect(p.taille).toBeLessThanOrEqual(ZOOM_TAILLE);
      });
    }
  }
});

describe("fiche 29 — poses d'effets", () => {
  it("au niveau dynamique, les effets prêts se posent dans la vidéo (et seulement eux)", async () => {
    const duree = 60;
    const rf = await rythmeFacecam(commande(), motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
    expect(rf.poses.length).toBeGreaterThan(0);
    const prets = new Set(CATALOGUE_EFFETS_RYTHME.filter((d) => d.etat === "pret").map((d) => d.id));
    for (const pose of rf.poses) {
      expect(prets.has(pose.effetId), pose.effetId).toBe(true);
      expect(effetsPermis("facecam", "dynamique")).toContain(pose.effetId);
      expect(pose.zone).toBe("plein"); // le seul effet prêt posable est `etape-fond-flou` (plein-cadre)
    }
  });

  it("le profil figé du format ne ferme pas les effets déjà prêts : mêmes poses avec et sans entrée bibliothèque", async () => {
    const duree = 60;
    const sans = await rythmeFacecam(commande(), motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
    const avec = await rythmeFacecam(COMMANDE_AVEC_PROFIL, motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
    expect(avec.poses).toEqual(sans.poses);
  });

  it("déterministe : deux appels identiques rendent le même résultat (graine tirée de la vidéo)", async () => {
    const duree = 60;
    const un = await rythmeFacecam(commande(), motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
    const deux = await rythmeFacecam(commande(), motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
    expect(deux).toEqual(un);
    const autre = await rythmeFacecam(commande({ videoId: "v-autre" }), motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
    expect(autre.rythmeRealisation).toBe(un.rythmeRealisation);
  });
});

describe("fiche 29 — déclinaisons et pureté", () => {
  it("les déclinaisons gardent les mêmes instants que la vidéo maître (9:16)", async () => {
    const duree = 30;
    const rf = await rythmeFacecam(commande(), motsDuMontage(duree), duree, RATIOS["9:16"], ALLUME);
    const maître = plans(duree, RATIOS["9:16"], rf.rythmeRealisation);
    for (const ratio of ["4:5", "1:1", "16:9"] as const) {
      const declinaison = plansDuFormat(ratio, maître, SOURCE);
      expect(declinaison.map((p) => [p.debutSec, p.finSec])).toEqual(maître.map((p) => [p.debutSec, p.finSec]));
    }
  });

  it("pureté : aucune horloge, aucun `Math.random`, aucun réseau dans rythme.ts", () => {
    // Les commentaires sont retirés : c'est le CODE qui est jugé, pas ce qu'il raconte.
    const code = readFileSync("src/moteurs/montage-facecam/rythme.ts", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");
    expect(code).not.toMatch(/Math\.random|new Date|Date\.now|performance\.now|fetch\(|setTimeout|setInterval/);
  });
});
