/** X-07b, formats ajoutés : un fichier par essai, et l'attente du jeton de calcul gardée sur le travail. Aucun réseau. */
import { describe, expect, it } from "vitest";
import type { PlanFormat } from "@/briques/formats-facecam";
import { VERSION_FORMATS_FACECAM } from "@/briques/formats-facecam";
import type { CommandeFabrication } from "@/domaine/types";
import type { DemandeFacecam, EtatTravailFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam";
import type { DependancesChaine, EtatChaine, SuiviTravail } from "@/moteurs/montage-facecam/chaine";
import { avancerDeclinaisons } from "@/moteurs/montage-facecam/declinaisons";

const plan = { debutSec: 0, finSec: 4, priseDebutSec: 0, priseFinSec: 4, taille: 100, cadre: { x: 400, y: 0, largeur: 1214, hauteur: 2160 } } as unknown as PlanFormat;
const commande = { videoId: "v", ratios: ["9:16", "1:1"], entrees: {}, styles: {}, briques: {}, prises: [{ partie: "version", cle: "prise.mov", dureeSec: 4 }] } as unknown as CommandeFabrication;
const ctx = { travailId: "trav", versionId: "ver" };
const ATTENTE = { depuis: "2027-01-01T00:00:00.000Z", rang: 1, raison: "autre-calcul" };

function etatPret(o: { tour?: number; cadrage?: SuiviTravail; bande?: { x: number; largeur: number } } = {}): EtatChaine {
  return {
    ...(o.tour ? { tour: o.tour } : {}),
    plans: [plan],
    travaux: {
      son: { id: "s", statut: "termine", essais: 0, resultat: { fichierCle: "son.flac" } },
      passe: { id: "p", statut: "termine", essais: 0, resultat: { fichierCle: "image.mp4", bande: o.bande ?? { x: 0, largeur: 3840 } } },
    },
    declinaisons: { version: VERSION_FORMATS_FACECAM, ratios: ["1:1"], imposes: ["1:1"], source: { largeur: 3840, hauteur: 2160 }, plans: { "1:1": [plan] }, cadrages: o.cadrage ? { "1:1": o.cadrage } : {} },
  } as unknown as EtatChaine;
}

function aligneur(reponse: () => EtatTravailFacecam = () => ({ statut: "en_cours", progression: 0 })) {
  const soumises: DemandeFacecam[] = [];
  const facecam = {
    id: "studio-aligneur",
    mode: "simulation",
    soumettre: async (_r: RouteFacecam, d: DemandeFacecam) => (soumises.push(d), reponse()),
    suivre: async () => reponse(),
  } as unknown as FournisseurFacecam;
  return { deps: { facecam } as DependancesChaine, soumises };
}

const cles = (d: DemandeFacecam) => (d.parametres as { cles: Record<string, string> }).cles;
const ECHEC = { id: "x", statut: "echec" as const, essais: 0, erreur: { code: "inconnu", message: "m", reessayable: true } };

describe("un fichier par essai", () => {
  it("premier essai du tour 0 : les noms d'aujourd'hui", async () => {
    const { deps, soumises } = aligneur();
    await avancerDeclinaisons(etatPret(), commande, ctx, deps);
    expect(cles(soumises[0])).toEqual({ montage: "facecam/v/ver/montage-1x1.mov", vignette: "facecam/v/ver/vignette-1x1.jpg" });
  });

  it("nouvel essai après une retouche : suffixe de l'identifiant, le même dans le dépôt et dans la clé", async () => {
    const { deps, soumises } = aligneur();
    await avancerDeclinaisons(etatPret({ tour: 1, cadrage: ECHEC }), commande, ctx, deps);
    expect(soumises[0].idTravail).toBe("trav-cadrage-1x1-t1-e1");
    expect(cles(soumises[0])).toEqual({ montage: "facecam/v/ver/montage-1x1-t1-e1.mov", vignette: "facecam/v/ver/vignette-1x1-t1-e1.jpg" });
    expect(soumises[0].depots!.montage).toContain("montage-1x1-t1-e1.mov");
  });

  it("même travail renvoyé (il n'avait pas été reçu) : mêmes fichiers", async () => {
    const { deps, soumises } = aligneur();
    await avancerDeclinaisons(etatPret({ cadrage: { ...ECHEC, memeId: true } }), commande, ctx, deps);
    expect(cles(soumises[0]).montage).toBe("facecam/v/ver/montage-1x1.mov");
  });

  it("passe élargie : elle aussi a un fichier par essai", async () => {
    const { deps, soumises } = aligneur();
    const etat = etatPret({ tour: 2, bande: { x: 1500, largeur: 200 } });
    await avancerDeclinaisons(etat, commande, ctx, deps);
    expect(cles(soumises[0])).toEqual({ image: "facecam/v/ver/image-10bits-formats-t2.mp4" });
  });
});

describe("attente du jeton de calcul", () => {
  const attente = (s: unknown) => (s as { attente?: unknown } | undefined)?.attente;

  it("posée tant que le travail n'est pas parti, retirée ensuite", async () => {
    let r: EtatTravailFacecam = { statut: "en_file", attente: ATTENTE } as EtatTravailFacecam;
    const { deps } = aligneur(() => r);
    const etat = etatPret();
    await avancerDeclinaisons(etat, commande, ctx, deps);
    expect(attente(etat.declinaisons!.cadrages["1:1"])).toEqual(ATTENTE);
    await avancerDeclinaisons(etat, commande, ctx, deps);
    expect(attente(etat.declinaisons!.cadrages["1:1"])).toEqual(ATTENTE);
    r = { statut: "en_cours", progression: 10 };
    await avancerDeclinaisons(etat, commande, ctx, deps);
    expect(etat.declinaisons!.cadrages["1:1"]).not.toHaveProperty("attente");
  });

  it("sans attente : aucun champ de plus", async () => {
    const { deps } = aligneur(() => ({ statut: "en_file" }));
    const etat = etatPret();
    await avancerDeclinaisons(etat, commande, ctx, deps);
    await avancerDeclinaisons(etat, commande, ctx, deps);
    expect(etat.declinaisons!.cadrages["1:1"]).not.toHaveProperty("attente");
  });
});
