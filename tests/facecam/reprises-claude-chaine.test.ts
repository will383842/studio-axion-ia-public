/**
 * B-12 et C-13 dans la chaîne, et leurs lignes du bilan. Tout est simulé : aucun réseau, aucun appel Claude.
 */
import { describe, expect, it, vi } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { CommandeFabrication } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { bilanDeLaChaine } from "@/moteurs/montage-facecam/controle-fin";
import { commandeEssai } from "./aide-chaine";

function commande(o: { reprises?: boolean; doutes?: boolean } = {}): CommandeFabrication {
  const c = commandeEssai();
  if (!o.reprises) return c;
  const s = structuredClone(STYLE_NEUTRE);
  s.coupes.reprisesClaude = true;
  s.coupes.niveauxDeConfiance = o.doutes !== false;
  // Sans texte validé : mode libre, l'appel a lieu même sans doute.
  return { ...c, script: { blocs: [], texteComplet: "" }, styles: { ...c.styles, styleVerrouille: s } };
}

/** Mots inventés : la transcription simulée est un fichier, relu par `lireJsonGz`. */
const MOTS = "Beaucoup de patrons perdent du temps. La plupart des dirigeants gaspillent des heures. Voilà tout.".split(" ").map((mot, i) => ({ mot, debutSec: 1 + i * 0.5, finSec: 1.4 + i * 0.5 }));
const lireMots = async (cle: string) => (cle.includes("transcri") ? { mots: MOTS } : null);

async function passer(c: CommandeFabrication, plus: Partial<DependancesChaine> = {}): Promise<EtatChaine> {
  // Sans texte, la transcription simulée est vide : elle rend ici les mots inventés.
  const simule = creerFacecamSimule();
  const facecam = {
    ...simule,
    suivre: (async (route: Parameters<typeof simule.suivre>[0], id: string) => {
      const r = await simule.suivre(route, id);
      return route === "transcrire" && r.statut === "termine" ? { ...r, resultat: { ...(r.resultat as object), mots: MOTS, dureeSec: 20 } } : r;
    }) as typeof simule.suivre,
  };
  const deps: DependancesChaine = { facecam, maintenant: () => 0, lireJsonGz: lireMots, ...plus };
  let etat = etatChaineInitial();
  for (let i = 0; i < 40 && !etat.fini && !etat.echec; i++) etat = JSON.parse(JSON.stringify(await avancerChaine(etat, c, { travailId: "t-1", versionId: "ver-1" }, deps))) as EtatChaine;
  expect(etat.fini).toBe(true);
  return etat;
}

const reponse = () => vi.fn(async () => ({ propositions: { reprises: [] } }));
const ligne = (etat: EtatChaine, cle: string, o: { lumiereStable?: boolean } = {}) => bilanDeLaChaine(etat, { sousTitresDemandes: true, ...o }).lignes.find((l) => l.cle === cle);

describe("B-12 · relecture des reprises", () => {
  it("réglages éteints : aucun appel, état identique", async () => {
    const appel = reponse();
    const sans = await passer(commande());
    const avec = await passer(commande(), { relireReprises: appel });
    expect(appel).not.toHaveBeenCalled();
    expect(avec).toStrictEqual(sans);
    expect(ligne(avec, "reprises-claude")).toBeUndefined();
  });

  it("sans les niveaux de confiance : aucun appel", async () => {
    const appel = reponse();
    await passer(commande({ reprises: true, doutes: false }), { relireReprises: appel });
    expect(appel).not.toHaveBeenCalled();
  });

  it("allumé : un seul appel, des phrases seulement, la vidéo montée pareil", async () => {
    const appel = reponse();
    const sans = await passer(commande({ reprises: true }));
    const avec = await passer(commande({ reprises: true }), { relireReprises: appel });
    expect(appel).toHaveBeenCalledTimes(1);
    expect(avec.avisReprises).toEqual({ statut: "fait", ajoutes: 0, confirmes: 0 });
    expect(avec.coupes!.gardes).toStrictEqual(sans.coupes!.gardes);
  });

  it("panne : indisponible, la vidéo continue, le bilan le dit", async () => {
    const appel = vi.fn(async () => Promise.reject(new Error("panne")));
    const etat = await passer(commande({ reprises: true }), { relireReprises: appel });
    expect(appel).toHaveBeenCalledTimes(1);
    expect(etat.avisReprises?.statut).toBe("indisponible");
    expect(ligne(etat, "reprises-claude")).toMatchObject({ etat: "non-fait", message: "La relecture du texte n'a pas pu être faite." });
  });
});

describe("C-13 · avis sur la prise", () => {
  it("éteint (absent ou null) : état identique", async () => {
    const sans = await passer(commande());
    expect(await passer(commande(), { avisPrise: async () => null })).toStrictEqual(sans);
    expect(sans).not.toHaveProperty("constatsPrise");
  });

  it("allumé : les constats sont écrits une fois, le bilan les compte", async () => {
    const appel = vi.fn(async () => ({ tailleOctets: 1_000 }));
    const piste = { largeurSource: 3840, hauteurSource: 2160, echantillons: [{ t: 1, yeuxX: 0.5, yeuxY: 0.4, boite: [0.4, 0.3, 0.2, 0.3], confiance: 1 }], mains: [] };
    const etat = await passer(commande(), { avisPrise: appel, lireJsonGz: async (cle) => (cle.includes("visage") ? piste : lireMots(cle)) });
    expect(etat.avisPrise).toEqual({ fait: true });
    expect(etat.constatsPrise!.map((c) => c.id)).toContain("image-fichier-reduit");
    expect(appel).toHaveBeenCalledTimes(1);
    expect(ligne(etat, "prise")).toMatchObject({ etat: "averti" });
  });
});

describe("le bilan : cadence (C-15b) et lumière (C-04)", () => {
  const etat = (o: Partial<EtatChaine>, passe?: Record<string, unknown>): EtatChaine => ({
    ...etatChaineInitial(),
    travaux: { cadrage: { id: "x", statut: "termine", essais: 0, resultat: {} }, ...(passe ? { passe: { id: "p", statut: "termine", essais: 0, resultat: passe } } : {}) },
    coupes: { gardes: [{ debutSec: 10, finSec: 100 }], dureeSortieSec: 90 } as NonNullable<EtatChaine["coupes"]>,
    habillage: { cartes: [], base: { dureeSec: 90, segments: [] }, sortie: { mesures: { fps: 30 } } } as unknown as NonNullable<EtatChaine["habillage"]>,
    ...o,
  });

  it("une vidéo à 30 est attendue à 30, sans cadence à 25", () => {
    expect(ligne(etat({ cadence: 30 }), "cadence")).toMatchObject({ etat: "reussi", attendu: 30 });
    expect(ligne(etat({}), "cadence")).toMatchObject({ etat: "rate", attendu: 25 });
  });

  it("lumière : ligne seulement si le réglage est allumé", () => {
    expect(ligne(etat({}), "lumiere")).toBeUndefined();
    expect(ligne(etat({}), "lumiere", { lumiereStable: true })).toMatchObject({ etat: "non-fait", message: "La lumière n'a pas été vérifiée." });
    const saut = etat({}, { lumiereStable: { appliquee: false, raison: "saut", sauts: [82] } });
    expect(ligne(saut, "lumiere", { lumiereStable: true })).toMatchObject({ etat: "averti", message: "La lumière change d'un coup à 1:12." });
    const coupe = etat({}, { lumiereStable: { appliquee: true, raison: null, sauts: [5] } });
    expect(ligne(coupe, "lumiere", { lumiereStable: true })).toMatchObject({ etat: "reussi" });
  });
});
