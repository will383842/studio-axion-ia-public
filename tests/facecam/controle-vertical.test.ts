/** Fiche C-14, étape 4 : l'accroche qui contrôle le 9:16 après l'habillage. Tout simulé. */
import { describe, expect, it, vi } from "vitest";
import { ACCROCHES, type ContexteAccroche } from "@/moteurs/montage-facecam/accroches";
import { controlerVertical } from "@/moteurs/montage-facecam/controle-zone";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
import type { DependancesChaine } from "@/moteurs/montage-facecam/chaine";
import { commandeEssai, passerCommande, scenarioComplet } from "./aide-chaine";

const H = 1920;
/** Centre (%) d'une ligne de sous-titres dont le BAS est à ce pourcentage (ligne de 84 px). */
const centrePourBas = (basPct: number) => (((basPct / 100) * H - 42) / H) * 100;

const PLAN = { debutSec: 0, finSec: 4, priseDebutSec: 0, priseFinSec: 4, taille: 100, ouverture: false, yeuxHauteur: 0.34, cadre: { x: 1312, y: 88, largeur: 1116, hauteur: 1984 } };
const SEGMENT = { debutSec: 0, finSec: 4, mots: [] };

function etatAvec(supplements: Record<string, unknown>, autres: { base?: object; habillage?: object; etat?: object } = {}): EtatChaine {
  return {
    travaux: { visages: { id: "v", statut: "termine", essais: 0, resultat: { largeurSource: 3840, hauteurSource: 2160 } } },
    plans: [PLAN],
    habillage: {
      cartes: [],
      base: { plans: [], segments: [SEGMENT], dureeSec: 4, supplements, ...autres.base },
      sortie: { fichierCle: "f", vignetteCle: "v", alertes: [] },
      ...autres.habillage,
    },
    ...autres.etat,
  } as unknown as EtatChaine;
}

async function jouer(etat: EtatChaine, o: { entrees?: Record<string, unknown>; briques?: Record<string, boolean>; deps?: Partial<DependancesChaine>; fois?: number } = {}) {
  const commande = commandeEssai(o.entrees ?? { facecamZoneTexte: 1 });
  if (o.briques) commande.briques = o.briques as typeof commande.briques;
  const x = { etat, commande, deps: (o.deps ?? {}) as DependancesChaine, ctx: {} } as unknown as ContexteAccroche;
  for (let i = 0; i < (o.fois ?? 1); i++) expect(await controlerVertical(x)).toBe("continuer");
  return etat.habillage?.sortie?.alertes ?? [];
}

const BAS = { positionSousTitresPct: centrePourBas(68) };

describe("C-14 : accroche du 9:16", () => {
  it("branchée après l'habillage", () => {
    expect(ACCROCHES.apresHabillage).toContain(controlerVertical);
  });

  it("ligne dont le bas est à 68 % : zone protégée ; à 64 % : rien", async () => {
    const alertes = await jouer(etatAvec(BAS));
    expect(alertes.map((a) => a.code)).toEqual(["zone-protegee"]);
    expect(alertes[0].message).toContain("9:16");
    expect(await jouer(etatAvec({ positionSousTitresPct: centrePourBas(64) }))).toEqual([]);
  });

  it("appelée trois fois : le message n'est posé qu'une fois", async () => {
    expect(await jouer(etatAvec(BAS), { fois: 3 })).toHaveLength(1);
  });

  it("écran partagé : la ligne basse est signalée hors zone", async () => {
    const alertes = await jouer(etatAvec({ positionSousTitresPct: 62, ecransPartages: [{ debutSec: 0, finSec: 4, carteCle: "c", sourceY: 172, ligne: { centrePct: 89.7 } }] }));
    expect(alertes.map((a) => a.code)).toContain("zone-protegee");
  });

  it("plein écran ou mise en page sur tout le plan : non jugé", async () => {
    const passage = { debutSec: 0, finSec: 4, carteCle: "c" };
    expect(await jouer(etatAvec({ ...BAS, cartesPleinEcran: [passage] }))).toEqual([]);
    expect(await jouer(etatAvec(BAS, { base: { supplementsMiseEnPage: { misesEnPage: [passage] } } }))).toEqual([]);
  });

  it("sous-titres coupés ou sans segment : pas de ligne à contrôler", async () => {
    expect(await jouer(etatAvec(BAS), { briques: { "sous-titres": false } })).toEqual([]);
    expect(await jouer(etatAvec(BAS, { base: { segments: [] } }))).toEqual([]);
  });

  it("sans la clé figée (ou autre que 1), sans plans, habillage abandonné ou multicaméra : rien, rien n'est lu", async () => {
    const lireJsonGz = vi.fn(async () => null);
    const deps = { lireJsonGz };
    for (const entrees of [{}, { facecamZoneTexte: 2 }, { facecamZoneTexte: true }]) expect(await jouer(etatAvec(BAS), { entrees, deps })).toEqual([]);
    expect(await jouer(etatAvec(BAS, { etat: { plans: [] } }), { deps })).toEqual([]);
    expect(await jouer(etatAvec(BAS, { habillage: { abandonne: true } }), { deps })).toEqual([]);
    expect(await jouer(etatAvec(BAS, { etat: { multicamera: { statut: "fait", piste: {} } } }), { deps })).toEqual([]);
    expect(lireJsonGz).not.toHaveBeenCalled();
  });

  it("piste du visage illisible : pas d'erreur, aucune alerte sur le visage", async () => {
    const etat = etatAvec({ positionSousTitresPct: 62 });
    etat.travaux.visages!.resultat = { ...etat.travaux.visages!.resultat, pisteVisageCle: "piste.json.gz" };
    expect(await jouer(etat, { deps: { lireJsonGz: async () => Promise.reject(new Error("panne")) } })).toEqual([]);
  });

  it("erreur de calcul : aucune alerte, la chaîne continue", async () => {
    expect(await jouer(etatAvec({ ...BAS, ecransPartages: 12 }))).toEqual([]);
  });
});

describe("C-14 : dans la chaîne, quatre formats", () => {
  const scenario = (entrees: Record<string, unknown>) => () => {
    const m = scenarioComplet();
    return { ...m, commande: { ...m.commande, entrees: { ...(m.commande.entrees as object), facecamFormats: { version: 1, ratios: ["4:5", "1:1", "16:9"] }, ...entrees } } };
  };

  it("une seule passe image, un cadrage par format", async () => {
    const { sortie, etat } = await passerCommande(scenario({ facecamZoneTexte: 1 }));
    expect(etat.fini).toBe(true);
    const etapes = (JSON.parse(sortie).demandes as [string, string, { parametres?: { etape?: string } }][]).filter((d) => d[0] === "facecam").map((d) => d[2].parametres?.etape);
    expect(etapes.filter((e) => e === "passe")).toHaveLength(1);
    expect(etapes.filter((e) => e === "cadrage")).toHaveLength(4);
  });
});
