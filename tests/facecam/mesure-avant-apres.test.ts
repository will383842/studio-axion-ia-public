/**
 * Fiche « mesure prise parfaite » : le script outils/mesures-facecam/avant-apres.mjs est un OUTIL DE MESURE, il ne
 * touche à aucun code de production. Ici on ne lance ni FFmpeg ni réseau : on vérifie les fonctions pures avec des
 * valeurs connues (CIEDE2000 de Sharma, seuils LUFS/dBTP, six instants) et un rapport complet en mode simulation.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  comparerBruit,
  comparerNiveaux,
  deltaE00,
  ecartCouleurMoyen,
  formaterRapport,
  instantsComparaison,
  lireOptions,
  mesurerPrise,
  principal,
} from "../../outils/mesures-facecam/avant-apres.mjs";

const dossiers: string[] = [];
afterEach(() => {
  for (const dossier of dossiers.splice(0)) rmSync(dossier, { recursive: true, force: true });
});

describe("écart de couleur CIEDE2000", () => {
  // Couples de référence de Sharma, Wu & Dalal (2005), table 1.
  it("retrouve les valeurs connues de la littérature", () => {
    expect(deltaE00([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(deltaE00([50, 3.1571, -77.2803], [50, 0, -82.7485])).toBeCloseTo(2.8615, 4);
    expect(deltaE00([50, 2.8361, -74.02], [50, 0, -82.7485])).toBeCloseTo(3.4412, 4);
    expect(deltaE00([50, -1.3802, -84.2814], [50, 0, -82.7485])).toBeCloseTo(1, 4);
  });

  it("vaut zéro pour la même couleur et reste symétrique", () => {
    const a = [62.4, 14.2, 18.9];
    const b = [58.1, 12.7, 22.3];
    expect(deltaE00(a, a)).toBe(0);
    expect(deltaE00(a, b)).toBeCloseTo(deltaE00(b, a), 10);
  });

  it("moyenne un triplet unique ou une liste d'instants", () => {
    const a = [50, 2.6772, -79.7751];
    const b = [50, 0, -82.7485];
    expect(ecartCouleurMoyen(a, b)).toBeCloseTo(2.0425, 4);
    // Deux couples connus de Sharma (2,0425 et 3,4412) : la moyenne doit être exactement leur moyenne.
    const d = [50, 2.8361, -74.02];
    const moyenne = ecartCouleurMoyen([a, d], [b, b]);
    expect(moyenne).toBeCloseTo((2.0425 + 3.4412) / 2, 4);
    expect(ecartCouleurMoyen(null, b)).toBeNull();
  });
});

describe("comparaison des niveaux sonores", () => {
  it("juge la sonie à −14 LUFS ± 1 et la crête sous −1 dBTP", () => {
    const conforme = comparerNiveaux({ lufs: -20, creteDbtp: -4 }, { lufs: -14, creteDbtp: -1.5 });
    expect(conforme).toEqual({ ecartLufs: 6, ecartCreteDbtp: 2.5, verdictLufs: "conforme", verdictCrete: "conforme", conforme: true });
    const fort = comparerNiveaux({ lufs: -20, creteDbtp: -4 }, { lufs: -12.5, creteDbtp: -0.5 });
    expect(fort.ecartLufs).toBe(7.5);
    expect(fort.verdictLufs).toBe("trop fort");
    expect(fort.verdictCrete).toBe("trop haute");
    expect(fort.conforme).toBe(false);
    expect(comparerNiveaux({ lufs: -20 }, { lufs: -15.1 }).verdictLufs).toBe("trop faible");
    // Bornes incluses : −13 et −15 restent conformes.
    expect(comparerNiveaux({ lufs: -20 }, { lufs: -13 }).verdictLufs).toBe("conforme");
    expect(comparerNiveaux({ lufs: -20 }, { lufs: -15 }).verdictLufs).toBe("conforme");
  });

  it("dit « non mesuré » plutôt que d'inventer une valeur", () => {
    expect(comparerNiveaux({}, {})).toMatchObject({ ecartLufs: null, ecartCreteDbtp: null, verdictLufs: "non mesuré" });
    expect(comparerNiveaux({ lufs: -20 }, { lufs: null }).conforme).toBe(false);
  });
});

describe("comparaison du bruit du visage", () => {
  it("accepte un visage aussi propre ou plus propre, refuse un visage plus granuleux", () => {
    expect(comparerBruit(7.1, 5.8)).toEqual({ ratio: 0.817, ecart: -1.3, verdict: "conforme", conforme: true });
    expect(comparerBruit(5, 6)).toMatchObject({ ratio: 1.2, verdict: "plus bruité", conforme: false });
    expect(comparerBruit(5, null)).toMatchObject({ ratio: null, verdict: "non mesuré", conforme: null });
  });
});

describe("six instants à comparer", () => {
  it("répartit six instants au centre de tranches égales", () => {
    expect(instantsComparaison(12)).toEqual([
      { nom: "instant-1", instantSec: 1 },
      { nom: "instant-2", instantSec: 3 },
      { nom: "instant-3", instantSec: 5 },
      { nom: "instant-4", instantSec: 7 },
      { nom: "instant-5", instantSec: 9 },
      { nom: "instant-6", instantSec: 11 },
    ]);
    expect(instantsComparaison(0)).toEqual([]);
    expect(instantsComparaison(null)).toEqual([]);
  });
});

describe("mise en forme du rapport", () => {
  it("affiche chaque mesure et son verdict en français simple", () => {
    const rapport = {
      nom: "prise-hdr.mp4",
      mode: "simulation",
      deltaE00PeauMoyen: 3.42,
      bruitVisageAvant: 7.1,
      bruitVisageApres: 5.8,
      sonieLufsAvant: -19.2,
      sonieLufsApres: -14,
      creteDbtpAvant: -3.4,
      creteDbtpApres: -1.5,
      dureeSecAvant: 24,
      dureeSecApres: 24,
      imagesAvant: 600,
      imagesApres: 600,
      instants: instantsComparaison(24),
      comparaison: {
        bruit: comparerBruit(7.1, 5.8),
        niveaux: comparerNiveaux({ lufs: -19.2, creteDbtp: -3.4 }, { lufs: -14, creteDbtp: -1.5 }),
      },
      alertes: [],
    };
    const texte = formaterRapport(rapport);
    expect(texte).toContain("Prise : prise-hdr.mp4 (simulation)");
    expect(texte).toContain("ΔE00 moyen 3.42");
    expect(texte).toContain("bruit du visage 7.10 → 5.80 (conforme)");
    expect(texte).toContain("sonie : -19.2 → -14.0 LUFS (conforme)");
    expect(texte).toContain("crête : -3.4 → -1.5 dBTP (conforme)");
    expect(texte).toContain("Durée : 24.00 s → 24.00 s · images : 600 → 600");
    expect(texte).toContain("instant-1 à 2.00 s");
    expect(texte).toContain("instant-6 à 22.00 s");
    expect(texte).toContain("Aucune alerte.");
  });

  it("n'invente rien pour les mesures absentes", () => {
    const texte = formaterRapport({ nom: "x.mp4", mode: "reel", instants: [], alertes: ["Image indisponible."] });
    expect(texte).toContain("ΔE00 moyen non mesuré");
    expect(texte).toContain("sonie : non mesuré → non mesuré LUFS");
    expect(texte).toContain("Alertes : Image indisponible.");
  });
});

describe("arguments de la ligne de commande", () => {
  it("accepte des vidéos, --sortie, --reel et --adresses", () => {
    expect(lireOptions(["a.mp4", "b.mov", "--sortie", "/tmp/out", "--reel", "--adresses", "map.json"])).toEqual({
      videos: ["a.mp4", "b.mov"],
      sortie: "/tmp/out",
      reel: true,
      adressesFichier: "map.json",
    });
  });

  it("refuse l'absence de vidéo, de sortie, ou un argument inconnu", () => {
    expect(() => lireOptions(["--sortie", "/tmp/out"])).toThrow(/au moins un fichier vidéo/);
    expect(() => lireOptions(["a.mp4"])).toThrow(/--sortie/);
    expect(() => lireOptions(["a.mp4", "--sortie", "/tmp/out", "--autre"])).toThrow(/Argument inconnu/);
    expect(() => lireOptions(["a.mp4", "--sortie"])).toThrow(/Il manque la valeur/);
  });
});

describe("mode simulation de bout en bout", () => {
  it("utilise le client simulé et écrit un rapport complet, sans réseau", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "mesure-facecam-"));
    dossiers.push(dossier);
    const prise = join(dossier, "prise-hdr-iphone.mp4");
    writeFileSync(prise, "contenu factice");
    const sortie = join(dossier, "rapport");

    const code = await principal([prise, "--sortie", sortie], {});
    expect(code).toBe(0);

    const fichier = join(sortie, "prise-hdr-iphone.json");
    expect(existsSync(fichier)).toBe(true);
    const rapport = JSON.parse(readFileSync(fichier, "utf8"));
    expect(rapport.mode).toBe("simulation");
    expect(rapport.hdr).toBe(true);
    expect(rapport.deltaE00PeauMoyen).toEqual(expect.any(Number));
    expect(rapport.bruitVisageAvant).toEqual(expect.any(Number));
    expect(rapport.bruitVisageApres).toEqual(expect.any(Number));
    expect(rapport.sonieLufsAvant).toEqual(expect.any(Number));
    expect(rapport.sonieLufsApres).toBe(-14);
    expect(rapport.creteDbtpAvant).toEqual(expect.any(Number));
    expect(rapport.creteDbtpApres).toEqual(expect.any(Number));
    expect(rapport.dureeSecAvant).toEqual(expect.any(Number));
    expect(rapport.dureeSecApres).toEqual(expect.any(Number));
    expect(rapport.imagesAvant).toEqual(expect.any(Number));
    expect(rapport.imagesApres).toEqual(expect.any(Number));
    expect(rapport.instants).toHaveLength(6);
    for (const instant of rapport.instants) {
      expect(instant.nom).toMatch(/^instant-[1-6]$/);
      expect(instant.instantSec).toBeGreaterThan(0);
      expect(instant.imageApres).toMatch(/^simulation\/facecam\//);
    }
    expect(rapport.comparaison.bruit.conforme).toBe(true);
    expect(rapport.comparaison.niveaux.conforme).toBe(true);

    const synthese = JSON.parse(readFileSync(join(sortie, "rapport.json"), "utf8"));
    expect(synthese.mode).toBe("simulation");
    expect(synthese.prises).toHaveLength(1);
    expect(existsSync(join(sortie, "rapport.txt"))).toBe(true);
  });
});

/**
 * Client face caméra factice pour le mode réel : `executerRoute` distingue les travaux par leur identifiant
 * (`…-passe`, `…-images`, `…-son`). Aucun réseau, aucune attente.
 */
function clientFactice(resultats: { passe: Record<string, unknown>; son: Record<string, unknown> }) {
  const termine = (resultat: Record<string, unknown>) => ({ statut: "termine" as const, resultat });
  return {
    id: "studio-aligneur",
    mode: "reel",
    async soumettre() {
      return { statut: "en_file" as const };
    },
    async suivre(_route: string, idTravail: string) {
      if (idTravail.endsWith("-son")) return termine(resultats.son);
      if (idTravail.endsWith("-images")) return termine({ fichierCle: "", hdr: false, images: [] });
      return termine(resultats.passe);
    },
  };
}

/** Mesures locales de la prise (avant retouche), injectées pour ne pas lancer FFmpeg dans les tests. */
function mesureAvantFactice(overrides: Record<string, unknown> = {}) {
  return {
    dureeSec: 12,
    fps: 30,
    images: 360,
    hdr: false,
    sonieLufs: -24,
    creteDbtp: -4,
    bruitVisage: 4,
    peauLab: [65, 15, 20],
    instants: instantsComparaison(12),
    ...overrides,
  };
}

function manifesteAdresses(prise: string) {
  return {
    [prise]: {
      source: "https://exemple.test/prise.mp4?signature=...",
      depotImage: "https://exemple.test/image.mp4?signature=...",
      depotSon: "https://exemple.test/son.flac?signature=...",
    },
  };
}

describe("mode réel avec un client factice", () => {
  it("ne signale pas de changement d'images quand la cadence réelle est respectée", async () => {
    const prise = "/videos/prise-30fps.mp4";
    const rapport = await mesurerPrise(prise, {
      reel: true,
      client: clientFactice({
        passe: { fichierCle: "apres/image.mp4", hdr: false, mesures: { peauLab: [65, 15, 20], bruitVisageAvant: 4, bruitVisageApres: 4 } },
        son: { fichierCle: "apres/son.flac", niveauLufs: -14, cretedBTP: -1.5, dureeSec: 12 },
      }),
      adresses: manifesteAdresses(prise),
      avantLocal: mesureAvantFactice(),
    });

    expect(rapport.imagesAvant).toBe(360);
    expect(rapport.imagesApres).toBe(360); // 12 s × 30 fps, pas 12 s × 25.
    expect(rapport.comparaison.images.conforme).toBe(true);
    expect(rapport.alertes).not.toContain("Le nombre d'images change après la retouche.");
  });

  it("alerte sur une sonie hors cible, un bruit en hausse, une durée différente et des méthodes de mesure distinctes", async () => {
    const prise = "/videos/prise-30fps.mp4";
    const rapport = await mesurerPrise(prise, {
      reel: true,
      client: clientFactice({
        passe: {
          fichierCle: "apres/image.mp4",
          hdr: false,
          mesures: { peauLab: [66, 16, 21], bruitVisageAvant: 4, bruitVisageApres: 6 },
        },
        son: { fichierCle: "apres/son.flac", niveauLufs: -10, cretedBTP: -0.5, dureeSec: 11 },
      }),
      adresses: manifesteAdresses(prise),
      avantLocal: mesureAvantFactice(),
    });

    const alertes = rapport.alertes as string[];
    expect(alertes).toContain("Le visage est plus bruité après la retouche.");
    expect(alertes).toContain("La durée change après la retouche.");
    expect(alertes).toContain("Le nombre d'images change après la retouche.");
    expect(alertes.some((alerte) => alerte.startsWith("Sonie trop fort"))).toBe(true);
    expect(alertes.some((alerte) => alerte.startsWith("Crête trop haute"))).toBe(true);
    expect(alertes).toContain(
      "ΔE00 peau : méthodes de mesure différentes (tons chair locaux avant, points du visage /image après), indicatif.",
    );
  });
});

describe("--reel sans adresse signée", () => {
  it("rend le code de sortie 5", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "mesure-facecam-reel-"));
    dossiers.push(dossier);
    const prise = join(dossier, "prise.mp4");
    writeFileSync(prise, "contenu factice");

    // Le conteneur est configuré, mais aucune adresse signée n'est fournie : la prise est refusée.
    const code = await principal([prise, "--sortie", join(dossier, "sortie"), "--reel"], {
      STUDIO_ALIGNEUR_URL: "http://127.0.0.1:9",
    });
    expect(code).toBe(5);
  });
});
