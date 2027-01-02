/** B-14 : la mesure du son part en premier, ne retarde rien, et « Arrêter » l'arrête. Double de simulation, aucun réseau. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { CommandeFabrication, Travail } from "@/domaine/types";
import { creerFacecamSimule, type FournisseurFacecam } from "@/fournisseurs/facecam";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import { mesurerAuDepart } from "@/moteurs/montage-facecam/alertes-prise";
import { etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";

const capacite = vi.hoisted(() => ({ etat: "disponible" as string, appels: [] as string[] }));
vi.mock("@/services/capacites-conteneurs", async (original) => ({
  ...(await original<typeof import("@/services/capacites-conteneurs")>()),
  capaciteDisponible: async (nom: string) => {
    capacite.appels.push(nom);
    return { etat: capacite.etat };
  },
}));
beforeEach(() => Object.assign(capacite, { etat: "disponible", appels: [] }));

const TEXTE = "Bonjour à tous. Aujourd'hui je vous parle de la formation. Elle peut être prise en charge.";
const MESURES = { partSaturee: 2, vent: false, sonieLufs: -20, canalMuet: 0, ecartVoixFondDb: 45, retombeeMs: 50, bruitDeFondDb: -70 };
const CTX = { travailId: "t-son", versionId: "ver-son", titre: "Essai" };

function commande(alertesSon?: boolean): CommandeFabrication {
  return {
    videoId: "v-son",
    formatId: "facecam",
    moteurId: "montage-facecam",
    ratios: ["9:16"],
    dureeCibleSec: 60,
    script: { blocs: [], texteComplet: TEXTE },
    distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: "studio/prod/rush/v-son/prise-1.mov", mime: "video/quicktime", dureeSec: 60, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false },
    styles: { lut: null, ...(alertesSon === undefined ? {} : { styleVerrouille: { ...STYLE_NEUTRE, son: { ...STYLE_NEUTRE.son, alertesSon } } }) },
    entrees: {},
    reglages: {},
    plans: [],
    prononciations: [],
  } as unknown as CommandeFabrication;
}

type Mesure = "finie" | "sans-fin" | "leve" | "echec" | "abimee";

function double(mesure: Mesure = "finie") {
  const base = creerFacecamSimule();
  const soumis: { route: string; id: string; etape?: unknown; demande: unknown }[] = [];
  const annules: string[] = [];
  const estMesure = (id: string) => id.endsWith("-alertes");
  const facecam = {
    ...base,
    soumettre: async (route: never, d: Parameters<FournisseurFacecam["soumettre"]>[1]) => {
      soumis.push({ route, id: d.idTravail, etape: d.parametres?.etape, demande: d });
      if (!estMesure(d.idTravail)) return base.soumettre(route, d);
      if (mesure === "leve") throw new Error("panne");
      if (mesure === "echec") return { statut: "echec", erreur: { code: "refuse", reessayable: false, message: "501" } };
      return { statut: "en_file" };
    },
    suivre: async (route: never, id: string) => {
      if (!estMesure(id)) return base.suivre(route, id);
      if (mesure === "sans-fin") return { statut: "en_cours", progression: 1 };
      return { statut: "termine", resultat: mesure === "abimee" ? { alertes: "?" } : { alertes: MESURES } };
    },
    annuler: async (route: string, id: string) => void annules.push(`${route}:${id}`),
  } as unknown as FournisseurFacecam;
  return { soumis, annules, deps: { facecam } as DependancesChaine };
}

async function jouer(c: CommandeFabrication, mesure: Mesure = "finie") {
  const d = double(mesure);
  const moteur = creerMoteurMontageFacecam({ chaine: () => d.deps, relire: async () => undefined });
  let travail: Travail = await moteur.lancer(c, CTX);
  let tours = 0;
  for (; tours < 40 && travail.statut !== "termine"; tours++) travail = (await moteur.avancer(travail, c, Date.now())).travail;
  return { ...d, travail, tours, etat: travail.parametres!.chaine as EtatChaine };
}

const sansHeures = (v: unknown) => JSON.stringify(v).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "");

describe("B-14 : mesure au départ", () => {
  it("la mesure est le premier travail, ses avis s'ajoutent aux autres", async () => {
    const r = await jouer(commande(true));
    expect(r.soumis[0]).toMatchObject({ route: "son", id: "t-son-alertes", etape: "mesurer" });
    expect(r.soumis[1].route).toBe("transcrire");
    expect(r.soumis.filter((s) => s.id === "t-son-alertes")).toHaveLength(1);
    expect(r.etat.alertesSon).toMatchObject({ statut: "fait" });
    expect(r.etat.constatsPrise?.map((x) => x.id)).toContain("son-sature");
    expect(capacite.appels).toContain("son.mesurer");
  });

  it("les constats d'image et de couleurs restent", async () => {
    const autres = [{ id: "image-sombre", message: "a", source: "image", gestes: [] }];
    const etat = { ...etatChaineInitial(), constatsPrise: autres, alertesSon: { statut: "soumis", id: "t-son-alertes", depuis: new Date().toISOString() } } as unknown as EtatChaine;
    const suite = await mesurerAuDepart({ etat, commande: commande(true), ctx: CTX, deps: double().deps });
    expect(suite.constatsPrise?.map((x) => x.id)).toEqual(["image-sombre", "son-sature"]);
    expect(etat.constatsPrise).toHaveLength(1);
    expect(etat.alertesSon?.statut).toBe("soumis");
  });

  it("une mesure qui ne finit jamais, ou en panne, ne retarde ni ne bloque la vidéo", async () => {
    const eteint = await jouer(commande(false));
    for (const mesure of ["sans-fin", "leve", "echec", "abimee"] as const) {
      const r = await jouer(commande(true), mesure);
      expect(r.travail.statut, mesure).toBe("termine");
      expect(r.tours, mesure).toBe(eteint.tours);
      expect(r.etat.constatsPrise, mesure).toBeUndefined();
    }
  });

  it("plus de 15 min sans résultat : non faite", async () => {
    const etat = { ...etatChaineInitial(), alertesSon: { statut: "soumis", id: "t-son-alertes", depuis: new Date(Date.now() - 16 * 60_000).toISOString() } } as EtatChaine;
    const d = double("sans-fin");
    const suite = await mesurerAuDepart({ etat, commande: commande(true), ctx: CTX, deps: d.deps });
    // Le calcul abandonné est arrêté au serveur.
    expect(d.annules).toEqual(["son:t-son-alertes"]);
    expect(suite.alertesSon?.statut).toBe("non-fait");
  });

  it("éteint, capacité absente ou vidéo déjà transcrite : état rendu tel quel, aucune demande", async () => {
    const d = double();
    const dejaLa = { ...etatChaineInitial(), travaux: { transcrire: { statut: "termine", id: "x" } } } as unknown as EtatChaine;
    for (const [etat, c] of [[etatChaineInitial(), commande()], [etatChaineInitial(), commande(false)], [dejaLa, commande(true)]] as const)
      expect(await mesurerAuDepart({ etat, commande: c, ctx: CTX, deps: d.deps })).toBe(etat);
    expect(capacite.appels).toEqual([]);
    capacite.etat = "absente";
    const neuf = etatChaineInitial();
    expect(await mesurerAuDepart({ etat: neuf, commande: commande(true), ctx: CTX, deps: d.deps })).toBe(neuf);
    expect(d.soumis).toEqual([]);
  });

  it("éteint : mêmes demandes et même état que sans le champ de style", async () => {
    const [sans, eteint] = [await jouer(commande()), await jouer(commande(false))];
    expect(sansHeures(eteint.soumis)).toBe(sansHeures(sans.soumis));
    expect(sansHeures(eteint.etat)).toBe(sansHeures(sans.etat));
    expect(eteint.etat.alertesSon).toBeUndefined();
  });

  it("« Arrêter » arrête aussi la mesure en cours, sur la route son", async () => {
    const d = double("sans-fin");
    const moteur = creerMoteurMontageFacecam({ chaine: () => d.deps, facecam: d.deps.facecam });
    const c = commande(true);
    const lance: Travail = await moteur.lancer(c, CTX);
    const { travail } = await moteur.avancer(lance, c, Date.now());
    await moteur.annuler!(travail);
    expect(d.annules).toContain("son:t-son-alertes");
  });
});
