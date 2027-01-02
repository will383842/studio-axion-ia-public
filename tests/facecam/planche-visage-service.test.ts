/** Fiche C-07 : le service de la planche avant / après. Dépôts en mémoire, conteneur doublé, prise inventée. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { Video } from "@/domaine/types";
import type { DemandeFacecam, EtatTravailFacecam, FournisseurFacecam } from "@/fournisseurs/facecam/client";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireStyle, lireStyleCourant } = await import("@/services/style-facecam");
const { plancheVisage, garderNiveauVisage, CALCUL_MAX_MS } = await import("@/services/planche-visage");

const MDP = "essai-planche";
const VIDEO = "v-04";
const DOSSIER = `facecam/${VIDEO}/ver-c07/`;

type Commande = Awaited<ReturnType<typeof construireCommande>>;
async function preparerVersion(x: (c: Commande) => void = () => {}, videoId = VIDEO) {
  const c = await construireCommande(VIDEO);
  c.prises = [{ partie: "version", cle: `${DOSSIER}prise.mp4`, dureeSec: 20, mime: "video/mp4" }] as never;
  x(c);
  const travail = (resultat: Record<string, unknown>) => ({ id: "t", statut: "termine", essais: 1, resultat });
  const projetMontage = {
    moteur: "montage-facecam",
    reprise: {
      version: 1,
      signature: {},
      cartes: [],
      dureeSec: 20,
      coupes: { gardes: [{ debutSec: 0, finSec: 9 }, { debutSec: 11, finSec: 20 }] },
      plans: [{ debutSec: 0, finSec: 20, priseDebutSec: 0, priseFinSec: 20, cadre: { x: 0, y: 0, largeur: 1, hauteur: 1 } }],
      travaux: {
        visages: travail({ pisteVisageCle: `${DOSSIER}piste.json.gz`, pointsCle: `${DOSSIER}points.json.gz`, largeurSource: 1920, hauteurSource: 1080 }),
        passe: travail({ fichierCle: `${DOSSIER}image-10bits.mp4`, bande: { x: 600, largeur: 700 } }),
      },
    },
  };
  await depots().versions.enregistrer({ id: "ver-c07", videoId, numero: 90, statut: "prete", choisie: true, commande: c, projetMontage, creeLe: new Date().toISOString(), majLe: new Date().toISOString() } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-c07", statut: "prete" });
}

/** Conteneur doublé : inconnu tant que rien n'est soumis, puis l'état voulu. */
function conteneur(etat: () => EtatTravailFacecam = () => ({ statut: "en_file" })) {
  const soumis: DemandeFacecam[] = [];
  const annules: string[] = [];
  const facecam = {
    id: "studio-aligneur",
    mode: "reel",
    async soumettre(_route: string, demande: DemandeFacecam) {
      soumis.push(demande);
      return etat();
    },
    async suivre(_route: string, idTravail: string) {
      return soumis.some((d) => d.idTravail === idTravail) ? etat() : { statut: "echec", erreur: { code: "inconnu", message: "", reessayable: true, travailInconnu: true } };
    },
    async annuler(_route: string, idTravail: string) {
      annules.push(idTravail);
    },
  } as unknown as FournisseurFacecam;
  const signes: [string, number][] = [];
  const dep = {
    facecam,
    signerLecture: async (cle: string, duree: number) => (signes.push([cle, duree]), `lecture:${cle}`),
    signerDepot: async (cle: string) => `depot:${cle}`,
  };
  return { soumis, annules, signes, dep };
}

function aligneurSait(capacites: string[]) {
  vi.stubEnv("STUDIO_ALIGNEUR_URL", "http://aligneur.invalid");
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ capacites })));
}

const ZONES = { yeux: { x: 0, y: 0, largeur: 1, hauteur: 0.2 }, bouche: { x: 0, y: 0.5, largeur: 1, hauteur: 0.2 } };
const termine = (cle: string) => () => ({ statut: "termine", resultat: { images: [{ moment: "sourire", niveau: "aucun", cle, instantSec: 2, zones: ZONES }], grain: null } }) as unknown as EtatTravailFacecam;

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
  aligneurSait(["image.planche"]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("C-07 · la planche à la demande", () => {
  it("part avec les réglages de la passe de la version, trois niveaux, dans le dossier de la vidéo", async () => {
    await preparerVersion((c) => {
      c.styles.styleVerrouille!.visage.retoucheActive = true;
      c.styles.styleVerrouille!.visage.retouche = "naturel";
      c.styles.styleVerrouille!.visage.stabiliserLumiere = true;
    });
    const { soumis, dep } = conteneur();
    expect(await plancheVisage(VIDEO, dep)).toEqual({ etat: "preparation" });
    const p = soumis[0].parametres as Record<string, unknown>;
    expect(p).toMatchObject({ etape: "planche", bande: { x: 600, largeur: 700 }, stabiliserLumiere: true, coupes: [0, 9, 11, 20] });
    expect(p.points).toBe(`lecture:${DOSSIER}points.json.gz`);
    expect((p.niveaux as { nom: string }[]).map((n) => n.nom)).toEqual(["aucun", "naturel", "soigne"]);
    expect(p.rendu).toEqual({ niveau: "naturel", source: `lecture:${DOSSIER}image-10bits.mp4` });
    expect(Object.values(p.cles as Record<string, string>).every((c) => c.startsWith(`${DOSSIER}planche/`))).toBe(true);
    expect(Object.keys(soumis[0].depots!)).toHaveLength(11);
  });

  it("retouche par niveaux éteinte : la passe faite n'est pas prise pour un niveau", async () => {
    await preparerVersion();
    const { soumis, dep } = conteneur();
    await plancheVisage(VIDEO, dep);
    expect(soumis[0].parametres).not.toHaveProperty("rendu");
  });

  it("deux appuis ensemble, puis un troisième : une seule soumission", async () => {
    await preparerVersion();
    const { soumis, dep } = conteneur();
    await Promise.all([plancheVisage(VIDEO, dep), plancheVisage(VIDEO, dep)]);
    await plancheVisage(VIDEO, dep);
    expect(soumis).toHaveLength(1);
  });

  it("finie : adresses de 15 minutes, jamais la clé", async () => {
    await preparerVersion();
    const { signes, dep } = conteneur(termine(`${DOSSIER}planche/x/sourire-aucun.jpg`));
    const vue = await plancheVisage(VIDEO, dep);
    expect(vue).toMatchObject({ etat: "prete", images: [{ moment: "sourire", url: `lecture:${DOSSIER}planche/x/sourire-aucun.jpg` }] });
    expect(JSON.stringify(vue)).not.toContain('"cle"');
    expect(signes.at(-1)![1]).toBe(900);
  });

  it("une clé hors du dossier de la vidéo n'est jamais signée", async () => {
    await preparerVersion();
    const { signes, dep } = conteneur(termine("facecam/autre/x.jpg"));
    await expect(plancheVisage(VIDEO, dep)).rejects.toThrow("hors du dossier");
    expect(signes.map(([cle]) => cle)).not.toContain("facecam/autre/x.jpg");
  });

  it("la version d'une autre vidéo : refus", async () => {
    await preparerVersion(() => {}, "v-05");
    const { soumis, dep } = conteneur();
    await expect(plancheVisage(VIDEO, dep)).rejects.toThrow("Aucune version");
    expect(soumis).toHaveLength(0);
  });

  it("sans session : refus avant toute signature", async () => {
    await preparerVersion();
    const { signes, dep } = conteneur();
    reinitialiserRequete();
    await expect(plancheVisage(VIDEO, dep)).rejects.toThrow();
    expect(signes).toHaveLength(0);
  });

  it("ancien conteneur : une raison, aucune soumission", async () => {
    await preparerVersion();
    aligneurSait([]);
    const { soumis, dep } = conteneur();
    expect(await plancheVisage(VIDEO, dep)).toEqual({ etat: "sans-planche", raison: "ancien-conteneur" });
    expect(soumis).toHaveLength(0);
  });

  it("pas de visage : zéro image, zéro erreur", async () => {
    await preparerVersion();
    const { dep } = conteneur(() => ({ statut: "termine", resultat: { images: [], grain: null } }) as unknown as EtatTravailFacecam);
    expect(await plancheVisage(VIDEO, dep)).toEqual({ etat: "sans-planche", raison: "sans-visage" });
  });

  it("deux minutes de CALCUL : trop long, le travail est annulé ; l'attente en file ne compte pas", async () => {
    await preparerVersion();
    let statut: "en_file" | "en_cours" = "en_file";
    let heure = 0;
    const { annules, dep } = conteneur(() => (statut === "en_file" ? { statut } : { statut, progression: 10 }));
    const voir = () => plancheVisage(VIDEO, { ...dep, maintenant: () => heure });
    await voir();
    heure = 10 * CALCUL_MAX_MS;
    statut = "en_cours";
    expect(await voir()).toEqual({ etat: "preparation" });
    heure += CALCUL_MAX_MS + 1;
    expect(await voir()).toEqual({ etat: "sans-planche", raison: "trop-long" });
    expect(annules).toHaveLength(1);
  });
});

describe("C-07 · réessayer", () => {
  it("après un échec, l'appel suivant soumet un travail neuf, trois fois au plus", async () => {
    // Réglages propres à ce cas : les essais ratés sont comptés par jeu de réglages.
    await preparerVersion((c) => void (c.styles.styleVerrouille!.visage.retouche = "soigne"));
    const { soumis, dep } = conteneur(() => ({ statut: "echec", erreur: { code: "inconnu", message: "", reessayable: true } }));
    for (let i = 0; i < 6; i++) expect(await plancheVisage(VIDEO, dep)).toEqual({ etat: "sans-planche", raison: "echec" });
    expect(new Set(soumis.map((d) => d.idTravail)).size).toBe(soumis.length);
    expect(soumis).toHaveLength(4);
  });
});

describe("C-07 · garder le niveau", () => {
  it("écrit le style, pas la vidéo", async () => {
    await preparerVersion();
    const avant = await depots().versions.obtenir("ver-c07");
    const { numero } = await garderNiveauVisage(VIDEO, "soigne");
    const style = await lireStyleCourant();
    expect(style).toMatchObject({ numero, visage: { retouche: "soigne", retoucheActive: true } });
    expect(await depots().versions.obtenir("ver-c07")).toEqual(avant);
  });

  it("le style a changé depuis l'écran : refus, rien d'écrasé", async () => {
    await preparerVersion();
    const ecrit = await ecrireStyle({ ...STYLE_NEUTRE }, STYLE_NEUTRE.numero);
    await expect(garderNiveauVisage(VIDEO, "soigne", STYLE_NEUTRE.numero)).rejects.toThrow("Le style a changé");
    expect(await lireStyleCourant()).toEqual(ecrit);
  });
});
