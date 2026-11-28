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
  construireRapport,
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

/** Ce qu'on vérifie dans un rapport construit : les alertes et les verdicts de conformité durée / images. */
interface RapportMinimal {
  alertes: string[];
  comparaison: { duree: { conforme: boolean | null }; images: { conforme: boolean | null } };
}

/** Rapport de base sans alerte ; surcharger `avant`, `apres` ou `deltaE` pour déclencher une alerte précise. */
function rapportAvec(surcharges: { avant?: Record<string, unknown>; apres?: Record<string, unknown>; deltaE?: number } = {}): RapportMinimal {
  return construireRapport({
    prise: "/tmp/prise.mp4",
    reel: false,
    hdr: false,
    avant: { dureeSec: 10, images: 250, sonieLufs: -20, creteDbtp: -3, bruitVisage: 5, peauLab: [60, 14, 18], ...(surcharges.avant ?? {}) },
    apres: { dureeSec: 10, images: 250, sonieLufs: -14, creteDbtp: -1.5, bruitVisage: 5, peauLab: [61, 13, 19], ...(surcharges.apres ?? {}) },
    deltaE: surcharges.deltaE ?? 2,
    instants: [],
    fichiers: {},
    alertes: [],
  }) as RapportMinimal;
}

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

  it("juge la crête exactement à −1 dBTP conforme (plafond inclus), et trop haute juste au-delà", () => {
    expect(comparerNiveaux({ lufs: -20 }, { lufs: -14, creteDbtp: -1 })).toMatchObject({ verdictCrete: "conforme", conforme: true });
    expect(comparerNiveaux({ lufs: -20 }, { lufs: -14, creteDbtp: -0.99 }).verdictCrete).toBe("trop haute");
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

  it("juge conforme l'égalité exacte du bruit avant/après", () => {
    expect(comparerBruit(5, 5)).toEqual({ ratio: 1, ecart: 0, verdict: "conforme", conforme: true });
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

describe("alertes du rapport", () => {
  it("alerte de durée seulement au-delà de 0,1 s d'écart", () => {
    const auSeuil = rapportAvec({ avant: { dureeSec: 10 }, apres: { dureeSec: 10.1 } });
    expect(auSeuil.alertes).not.toContain("La durée change après la retouche.");
    expect(auSeuil.comparaison.duree.conforme).toBe(true);
    const auDela = rapportAvec({ avant: { dureeSec: 10 }, apres: { dureeSec: 10.11 } });
    expect(auDela.alertes).toContain("La durée change après la retouche.");
    expect(auDela.comparaison.duree.conforme).toBe(false);
  });

  it("alerte d'images dès une image d'écart, pas à égalité", () => {
    const auSeuil = rapportAvec({ apres: { images: 250 } });
    expect(auSeuil.alertes).not.toContain("Le nombre d'images change après la retouche.");
    expect(auSeuil.comparaison.images.conforme).toBe(true);
    const auDela = rapportAvec({ apres: { images: 251 } });
    expect(auDela.alertes).toContain("Le nombre d'images change après la retouche.");
    expect(auDela.comparaison.images.conforme).toBe(false);
  });

  it("alerte ΔE00 seulement au-delà de 10, pas à 10 exactement", () => {
    expect(rapportAvec({ deltaE: 10 }).alertes.some((a) => a.includes("Écart de peau très grand"))).toBe(false);
    const auDela = rapportAvec({ deltaE: 10.1 });
    expect(auDela.alertes).toContain("Écart de peau très grand (ΔE00 10.1).");
  });

  it("alerte de bruit seulement quand l'après est plus bruité que l'avant", () => {
    expect(rapportAvec({ avant: { bruitVisage: 5 }, apres: { bruitVisage: 5 } }).alertes).not.toContain("Le visage est plus bruité après la retouche.");
    const auDela = rapportAvec({ avant: { bruitVisage: 5 }, apres: { bruitVisage: 5.1 } });
    expect(auDela.alertes).toContain("Le visage est plus bruité après la retouche.");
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

    const code = await principal([prise, "--sortie", sortie], {} as NodeJS.ProcessEnv);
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

  it("renomme une prise nommée « rapport » au lieu d'écraser la synthèse", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "mesure-facecam-"));
    dossiers.push(dossier);
    const prise = join(dossier, "rapport.mp4");
    writeFileSync(prise, "contenu factice");
    const sortie = join(dossier, "rapport");
    const code = await principal([prise, "--sortie", sortie], {} as NodeJS.ProcessEnv);
    expect(code).toBe(0);
    expect(existsSync(join(sortie, "rapport-2.json"))).toBe(true);
    const synthese = JSON.parse(readFileSync(join(sortie, "rapport.json"), "utf8"));
    expect(synthese.prises).toHaveLength(1);
    expect(synthese.prises[0].nom).toBe("rapport.mp4");
  });
});

describe("gardes de la ligne de commande et codes de sortie", () => {
  it("retourne 0 quand tout va bien (aucune alerte)", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "mesure-facecam-"));
    dossiers.push(dossier);
    const prise = join(dossier, "prise.mp4");
    writeFileSync(prise, "contenu factice");
    const sortie = join(dossier, "rapport");
    expect(await principal([prise, "--sortie", sortie], {} as NodeJS.ProcessEnv)).toBe(0);
  });

  it("retourne un code non nul quand le rapport porte une alerte", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "mesure-facecam-"));
    dossiers.push(dossier);
    const prise = join(dossier, "prise.mp4");
    writeFileSync(prise, "contenu factice");
    const manifeste = join(dossier, "adresses.json");
    writeFileSync(manifeste, JSON.stringify({ [prise]: { source: "https://r2.example/prise.mov?signature=x" } }));
    const sortie = join(dossier, "rapport");
    const code = await principal([prise, "--sortie", sortie, "--reel", "--adresses", manifeste], { STUDIO_ALIGNEUR_URL: "http://studio-aligneur:4200" } as unknown as NodeJS.ProcessEnv);
    expect(code).toBe(3);
  });

  it("retourne 4 sans --sortie", async () => {
    expect(await principal(["a.mp4"], {} as NodeJS.ProcessEnv)).toBe(4);
  });

  it("retourne 5 quand --reel est demandé sans STUDIO_ALIGNEUR_URL", async () => {
    expect(await principal(["a.mp4", "--sortie", "/tmp/out", "--reel"], {} as NodeJS.ProcessEnv)).toBe(5);
  });

  it("retourne 5 quand l'adresse du conteneur n'est pas une URL http(s)", async () => {
    expect(await principal(["a.mp4", "--sortie", "/tmp/out", "--reel"], { STUDIO_ALIGNEUR_URL: "pas-une-url" } as unknown as NodeJS.ProcessEnv)).toBe(5);
  });

  it("retourne 5 quand le fichier vidéo est absent", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "mesure-facecam-"));
    dossiers.push(dossier);
    const sortie = join(dossier, "rapport");
    const manquante = join(dossier, "introuvable.mp4");
    expect(await principal([manquante, "--sortie", sortie], {} as NodeJS.ProcessEnv)).toBe(5);
  });
});

describe("mode réel avec un faux client /son et /image", () => {
  /** Ce qu'on vérifie dans un rapport du mode réel : durée, images, verdicts et alertes. */
  interface RapportReel {
    mode: string;
    dureeSecApres: number | null;
    imagesApres: number | null;
    comparaison: { duree: { conforme: boolean | null }; images: { conforme: boolean | null } };
    alertes: string[];
  }

  /** Faux client face caméra : répond « terminé » au premier suivi, avec les résultats imposés par le test. */
  function fauxClientReel(resultats: { passe?: Record<string, unknown>; son?: Record<string, unknown> }) {
    interface DemandeFausse {
      idTravail: string;
      parametres?: { etape?: string; instants?: { nom: string; instantSec: number }[] };
    }
    const demandes = new Map<string, DemandeFausse>();
    return {
      async soumettre(route: string, demande: DemandeFausse) {
        demandes.set(`${route}:${demande.idTravail}`, demande);
        return { statut: "en_file" as const };
      },
      async suivre(route: string, idTravail: string) {
        const demande = demandes.get(`${route}:${idTravail}`);
        if (!demande) return { statut: "echec" as const, erreur: { code: "fichier-inaccessible", reessayable: true, message: "Travail inconnu." } };
        if (route === "son") return { statut: "termine" as const, resultat: { fichierCle: "r2/son.wav", ...resultats.son } };
        if (demande.parametres?.etape === "images") {
          const instants = demande.parametres.instants ?? [];
          return { statut: "termine" as const, resultat: { fichierCle: "", images: instants.map((i) => ({ nom: i.nom, cle: `r2/${i.nom}.jpg`, instantSec: i.instantSec })) } };
        }
        return { statut: "termine" as const, resultat: { fichierCle: "r2/image-10bits.mp4", ...resultats.passe } };
      },
    };
  }

  /** Mesures « avant » factices : en test, FFmpeg ne peut pas sonder un fichier bidon, on les injecte. */
  const mesurerAvantFactice = () => ({
    dureeSec: 24,
    images: 600,
    hdr: false,
    sonieLufs: -20,
    creteDbtp: -3,
    bruitVisage: null,
    peauLab: [60, 14, 18],
    instants: instantsComparaison(24),
  });

  /** Manifeste complet : source signée et dépôts image/son/images, pour qu'aucune alerte de manifeste ne parasite. */
  function preparerPrise(): { prise: string; adresses: Record<string, unknown> } {
    const dossier = mkdtempSync(join(tmpdir(), "mesure-facecam-"));
    dossiers.push(dossier);
    const prise = join(dossier, "prise.mp4");
    writeFileSync(prise, "contenu factice");
    const adresses = {
      [prise]: {
        source: "https://r2.example/prise.mov?signature=x",
        depotImage: "https://r2.example/depot/image?signature=x",
        depotSon: "https://r2.example/depot/son?signature=x",
        depotsImages: { images: "https://r2.example/depot/images?signature=x" },
      },
    };
    return { prise, adresses };
  }

  /** Passe image conforme : peau proche de l'avant (ΔE00 < 10) et visage moins bruité. */
  const passeConforme = { mesures: { peauLab: [61, 13, 19], bruitVisageAvant: 5, bruitVisageApres: 4 } };

  it("durée rendue : la durée vient de /son, le nombre d'images reste inconnu (jamais estimé)", async () => {
    const { prise, adresses } = preparerPrise();
    const client = fauxClientReel({ passe: passeConforme, son: { niveauLufs: -14, cretedBTP: -1.5, dureeSec: 24 } });
    const rapport = (await mesurerPrise(prise, { reel: true, client, adresses, mesurerAvant: mesurerAvantFactice })) as RapportReel;
    expect(rapport.mode).toBe("reel");
    expect(rapport.dureeSecApres).toBe(24);
    // 24 s × 25 i/s = 600 : cette estimation ne doit PAS apparaître.
    expect(rapport.imagesApres).toBeNull();
    expect(rapport.comparaison.duree.conforme).toBe(true);
    expect(rapport.comparaison.images.conforme).toBeNull();
    expect(rapport.alertes).not.toContain("Durée « après » non mesurée : la route /son n'a pas rendu de durée.");
    expect(rapport.alertes).toContain("Nombre d'images « après » non mesuré : valeur laissée inconnue.");
  });

  it("durée non rendue : durée et images « après » restent inconnues, avec alertes explicites", async () => {
    const { prise, adresses } = preparerPrise();
    const client = fauxClientReel({ passe: passeConforme, son: { niveauLufs: -14, cretedBTP: -1.5 } });
    const rapport = (await mesurerPrise(prise, { reel: true, client, adresses, mesurerAvant: mesurerAvantFactice })) as RapportReel;
    // Jamais de repli sur la durée « avant » (24 s) : l'inconnu reste inconnu.
    expect(rapport.dureeSecApres).toBeNull();
    expect(rapport.imagesApres).toBeNull();
    expect(rapport.comparaison.duree.conforme).toBeNull();
    expect(rapport.comparaison.images.conforme).toBeNull();
    expect(rapport.alertes).toContain("Durée « après » non mesurée : la route /son n'a pas rendu de durée.");
    expect(rapport.alertes).toContain("Nombre d'images « après » non mesuré : valeur laissée inconnue.");
  });

  it("code de sortie 3 quand la durée est mesurée mais pas le nombre d'images « après »", async () => {
    const { prise, adresses } = preparerPrise();
    const manifeste = join(prise, "..", "adresses.json");
    writeFileSync(manifeste, JSON.stringify(adresses));
    const sortie = join(prise, "..", "rapport");
    const client = fauxClientReel({ passe: passeConforme, son: { niveauLufs: -14, cretedBTP: -1.5, dureeSec: 24 } });
    const code = await principal([prise, "--sortie", sortie, "--reel", "--adresses", manifeste], {} as NodeJS.ProcessEnv, { client, mesurerAvant: mesurerAvantFactice });
    expect(code).toBe(3);
    const rapport = JSON.parse(readFileSync(join(sortie, "prise.json"), "utf8")) as RapportReel;
    expect(rapport.mode).toBe("reel");
    expect(rapport.dureeSecApres).toBe(24);
    expect(rapport.imagesApres).toBeNull();
    expect(rapport.alertes).toContain("Nombre d'images « après » non mesuré : valeur laissée inconnue.");
  });

  it("le nombre d'images après n'est jamais estimé", async () => {
    // Durée connue, mais aucune mesure d'images : null avec alerte, jamais 24 s × 25 = 600.
    const { prise, adresses } = preparerPrise();
    const clientSansMesure = fauxClientReel({ passe: passeConforme, son: { niveauLufs: -14, cretedBTP: -1.5, dureeSec: 24 } });
    const sansMesure = (await mesurerPrise(prise, { reel: true, client: clientSansMesure, adresses, mesurerAvant: mesurerAvantFactice })) as RapportReel;
    expect(sansMesure.dureeSecApres).toBe(24);
    expect(sansMesure.imagesApres).toBeNull();
    expect(sansMesure.alertes).toContain("Nombre d'images « après » non mesuré : valeur laissée inconnue.");

    // Mesure réelle d'images rendue par la passe : la valeur est reprise telle quelle (601 ≠ durée × 25).
    const seconde = preparerPrise();
    const clientMesure = fauxClientReel({ passe: { ...passeConforme, images: 601 }, son: { niveauLufs: -14, cretedBTP: -1.5, dureeSec: 24 } });
    const avecMesure = (await mesurerPrise(seconde.prise, { reel: true, client: clientMesure, adresses: seconde.adresses, mesurerAvant: mesurerAvantFactice })) as RapportReel;
    expect(avecMesure.dureeSecApres).toBe(24);
    expect(avecMesure.imagesApres).toBe(601);
    expect(avecMesure.alertes).not.toContain("Nombre d'images « après » non mesuré : valeur laissée inconnue.");
  });
});
