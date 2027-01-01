/**
 * Fiche A-02 : le « style verrouillé » (type, schéma, style neutre, lecture et écriture) et la règle « toute demande
 * comprise et différente fait une version ». Dépôts en mémoire, aucun réseau.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { entreesFacecamVides } from "@/domaine/facecam";
import { schemaStyleVerrouille, STYLE_NEUTRE, styleDeLaCommande, type StyleVerrouille } from "@/domaine/facecam-style";
import type { MotHorodate } from "@/domaine/types";
import { appliquerOperations, reglagesMonteurVides, TYPES_OPERATION_FACECAM, type EtatMonteur, type OperationFacecam, type TypeOperationFacecam } from "@/moteurs/montage-facecam/monteur";

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");
const { ecrireStyle, lireStyleCourant } = await import("@/services/style-facecam");
const { changementDeMontage } = await import("@/services/monteur-facecam");

const CLE = "facecam.styleVerrouille";
const style = (x: Partial<StyleVerrouille> = {}): StyleVerrouille => ({ ...structuredClone(STYLE_NEUTRE), ...x });
const TEXTE_2027 = { police: "Manrope", graisses: [600, 800], couleurs: { accent: "orangeBrique", clair: "ivoire", sombre: "encre" } } as const;

beforeEach(() => reinitialiserDepots());

describe("A-02 · style neutre et schéma", () => {
  it("le neutre est valable, porte le numéro 0 et ne dit rien du texte, de la cadence ni des formats", () => {
    expect(schemaStyleVerrouille.safeParse(STYLE_NEUTRE).success).toBe(true);
    expect(STYLE_NEUTRE.numero).toBe(0);
    expect(STYLE_NEUTRE.texte).toBeUndefined();
    expect(STYLE_NEUTRE.sortie.cadence).toBeUndefined();
    expect(STYLE_NEUTRE.sortie.formats).toBeUndefined();
    expect(STYLE_NEUTRE.sousTitres).toEqual({ modeleId: "karaoke", motsParGroupe: 4, position: "bas" });
    expect(STYLE_NEUTRE.animation.niveauParDefaut).toBe("equilibre");
    expect(STYLE_NEUTRE.bruitages.volume).toBe(0);
  });

  it("une commande sans style donne le neutre (copie : le modifier ne change rien)", () => {
    const lu = styleDeLaCommande({ styles: {} });
    expect(lu).toEqual(STYLE_NEUTRE);
    lu.sousTitres.motsParGroupe = 1;
    expect(STYLE_NEUTRE.sousTitres.motsParGroupe).toBe(4);
  });

  it("seuls les noms de la charte passent : vert, rouge, un code couleur et Arial sont refusés", () => {
    expect(schemaStyleVerrouille.safeParse(style({ texte: { ...TEXTE_2027, graisses: [800] } })).success).toBe(true);
    for (const accent of ["vert", "rouge", "#00FF00"]) {
      expect(schemaStyleVerrouille.safeParse({ ...style(), texte: { ...TEXTE_2027, couleurs: { ...TEXTE_2027.couleurs, accent } } }).success).toBe(false);
    }
    expect(schemaStyleVerrouille.safeParse({ ...style(), texte: { ...TEXTE_2027, police: "Arial" } }).success).toBe(false);
  });

  it("une valeur hors liste est refusée", () => {
    expect(schemaStyleVerrouille.safeParse({ ...style(), bruitages: { niveau: "discrets", volume: 7 } }).success).toBe(false);
    expect(schemaStyleVerrouille.safeParse({ ...style(), sousTitres: { ...STYLE_NEUTRE.sousTitres, modeleId: "inconnu" } }).success).toBe(false);
    expect(schemaStyleVerrouille.safeParse({ ...style(), numero: -1 }).success).toBe(false);
  });
});

describe("A-02 · lecture et écriture du réglage", () => {
  it("absent ou illisible : le neutre", async () => {
    expect(await lireStyleCourant()).toEqual(STYLE_NEUTRE);
    for (const valeur of ["n'importe quoi", { courant: { version: 2 } }, 12]) {
      await ecrireParametre(CLE, valeur);
      expect(await lireStyleCourant()).toEqual(STYLE_NEUTRE);
    }
  });

  it("le premier style enregistré porte le n° 1, l'ancien va à l'historique, le plus récent d'abord", async () => {
    const un = await ecrireStyle(style({ nomAffiche: "Un" }), 0);
    expect(un.numero).toBe(1);
    const deux = await ecrireStyle(style({ nomAffiche: "Deux" }), 1);
    expect(deux.numero).toBe(2);
    expect(await lireStyleCourant()).toEqual(deux);
    const enBase = await lireParametre<{ historique: StyleVerrouille[] }>(CLE, { historique: [] });
    expect(enBase.historique.map((s) => s.numero)).toEqual([1, 0]);
  });

  it("style courant illisible : l'historique et la valeur brute sont gardés, le numéro continue", async () => {
    await ecrireStyle(style({ nomAffiche: "Un" }), 0);
    await ecrireStyle(style({ nomAffiche: "Deux" }), 1);
    const avant = await lireParametre<{ courant: StyleVerrouille; historique: StyleVerrouille[] }>(CLE, null as never);
    const brut = { ...avant.courant, version: 99 };
    await ecrireParametre(CLE, { ...avant, courant: brut });
    expect(await lireStyleCourant()).toEqual(STYLE_NEUTRE);
    const suivant = await ecrireStyle(style({ nomAffiche: "Trois" }), 0);
    expect(suivant.numero).toBe(3);
    const apres = await lireParametre<{ historique: unknown[] }>(CLE, { historique: [] });
    expect(apres.historique).toEqual([brut, ...avant.historique]);
  });

  it("l'historique garde 50 versions au plus", async () => {
    for (let i = 0; i < 55; i++) await ecrireStyle(style(), i);
    const enBase = await lireParametre<{ historique: StyleVerrouille[] }>(CLE, { historique: [] });
    expect(enBase.historique).toHaveLength(50);
    expect(enBase.historique[0].numero).toBe(54);
  });

  it("deux écritures avec le même numéro lu : la seconde est refusée", async () => {
    const [a, b] = await Promise.allSettled([ecrireStyle(style({ nomAffiche: "A" }), 0), ecrireStyle(style({ nomAffiche: "B" }), 0)]);
    expect(a.status).toBe("fulfilled");
    expect(b).toMatchObject({ status: "rejected", reason: { message: "Le style a changé, rechargez" } });
    expect((await lireStyleCourant()).nomAffiche).toBe("A");
  });

  it("un style invalide n'est pas enregistré, avec un message qui nomme le champ", async () => {
    await expect(ecrireStyle({ ...style(), couleurs: { lutId: null, intensite: 101 } }, 0)).rejects.toMatchObject({ code: "STYLE_INVALIDE", message: expect.stringContaining("couleurs.intensite") });
    expect(await lireStyleCourant()).toEqual(STYLE_NEUTRE);
  });
});

/* ------------------------------------------------------------------ */
/* Une demande comprise et différente = une version                    */
/* ------------------------------------------------------------------ */

const MOTS: MotHorodate[] = Array.from({ length: 100 }, (_, i) => ({ mot: `mot${i}`, debutSec: 1 + i * 0.5, finSec: 1.4 + i * 0.5 }));
let n = 0;
const appliquer = (ops: OperationFacecam[], etat: EtatMonteur) =>
  appliquerOperations(etat, ops, { mots: MOTS.map((m, i) => ({ index: i, mot: m.mot, debutPriseSec: m.debutSec, finPriseSec: m.finSec, monteeSec: m.debutSec, retire: false })), dureePriseSec: 60, origine: "demande", consigneId: `k${++n}`, nouvelId: (p) => `${p}-${++n}` }).etat;

const CARTE: OperationFacecam = { type: "ajouterCarte", debutMot: 2, finMot: 10, modele: "liste", textes: ["Trois raisons", "Gagner du temps", "Former l'équipe", "Financement"], html: null, disposition: "plein-ecran", description: "Les trois raisons", animationGardeeId: null };

function depart(): EtatMonteur {
  const facecam = entreesFacecamVides();
  facecam.coupes.auto = [{ id: "c-debut", type: "debut", debutSec: 0, finSec: 1 }];
  facecam.cartesAuto = [{ id: "auto-1", debutSec: 20, finSec: 24, modele: "titre", texte: "Un titre" }];
  return { facecam, reglages: reglagesMonteurVides() };
}

/** Une demande de chaque type du vocabulaire, avec l'état où elle change quelque chose ; `version` attendue. */
const CAS: Record<TypeOperationFacecam, { op: (etat: EtatMonteur) => OperationFacecam; avant?: () => EtatMonteur; version: boolean }> = {
  ajouterCarte: { op: () => CARTE, version: true },
  zoom: { op: () => ({ type: "zoom", debutMot: 14, finMot: 16, style: "punch-in", cible: "visage" }), version: true },
  ecranPartage: { op: () => ({ type: "ecranPartage", debutMot: 4, finMot: 12, description: "Les deux offres", textes: ["Deux offres", "Une", "Deux"] }), version: true },
  miseEnPage: { op: () => ({ type: "miseEnPage", debutMot: 6, finMot: 14, mode: "cote", cote: "droite", description: "Explication" }), version: true },
  couleurs: { op: () => ({ type: "couleurs", reglage: "lumiere", cran: "plus", teinte: null }), version: true },
  son: { op: () => ({ type: "son", action: "plus-fort", precision: null, debutMot: null, finMot: null }), version: true },
  titre: { op: () => ({ type: "titre", texte: "3 erreurs à éviter", debutMot: 2, finMot: 8, pleinEcran: false }), version: true },
  generique: { op: () => ({ type: "generique", position: "fin", texte: "Merci", dureeSec: 4 }), version: true },
  couper: { op: () => ({ type: "couper", debutMot: 16, finMot: 19 }), version: true },
  retablir: { op: () => ({ type: "retablir", coupeId: "c-debut" }), version: true },
  retirer: { avant: () => appliquer([CARTE], depart()), op: (e) => ({ type: "retirer", passageId: e.facecam.passages[0].id }), version: true },
  remettre: { avant: () => ({ ...depart(), reglages: { ...reglagesMonteurVides(), cartesAutoRetirees: ["auto-1"] } }), op: () => ({ type: "remettre", passageId: "auto-1" }), version: true },
  modifierCarte: { avant: () => appliquer([CARTE], depart()), op: (e) => ({ type: "modifierCarte", passageId: e.facecam.passages[0].id, modele: "check-list" }), version: true },
  objetMain: { op: () => ({ type: "objetMain", debutMot: 30, finMot: 36, objet: "logo-axion", description: "Le logo dans ma main" }), version: true },
  vitreBrisee: { op: () => ({ type: "vitreBrisee", auMot: 46, dureeSec: null, revele: "plan-suivant", texteCarte: null, bruitage: true }), version: true },
  transitionEcran: { op: () => ({ type: "transitionEcran", auMot: 56, style: "ecran-plie", dureeSec: null }), version: true },
  // Pas encore branchées : refusées clairement, donc rien ne change.
  masquerPersonne: { op: () => ({ type: "masquerPersonne", debutMot: 20, finMot: 30 }), version: false },
  texteDerriere: { op: () => ({ type: "texteDerriere", debutMot: 2, finMot: 8, texte: "2027" }), version: false },
  vitesse: { op: () => ({ type: "vitesse", debutMot: 70, finMot: 80, facteur: 1.5 }), version: false },
  arretImage: { op: () => ({ type: "arretImage", auMot: 90, dureeSec: 2, texte: null }), version: false },
  // Payant (attend « Confirmer ») et couverture (image refaite sans montage) : pas de version par ce chemin.
  effetRealisteIA: { op: () => ({ type: "effetRealisteIA", consigne: "un logo flotte", ancre: "mot", debutMot: 30, instantSec: null, dureeSec: 4, consigneVideo: "a logo floats above the hand", objet: "logo-axion" }) as unknown as OperationFacecam, version: false },
  changerTitreCouverture: { op: () => ({ type: "changerTitreCouverture", texte: "Le diagnostic" }), version: false },
};

describe("A-02 · une demande comprise et différente fait une version", () => {
  it("chaque opération du vocabulaire a son essai", () => {
    expect(Object.keys(CAS).sort()).toEqual([...TYPES_OPERATION_FACECAM].sort());
  });

  it.each(Object.entries(CAS))("%s", (_type, cas) => {
    const avant = (cas.avant ?? depart)();
    const apres = appliquer([cas.op(avant)], structuredClone(avant));
    expect(changementDeMontage(avant, apres)).toBe(cas.version);
  });

  it("la même demande faite deux fois ne fait pas de seconde version", () => {
    const une = appliquer([CAS.couleurs.op(depart())], depart());
    const deux = appliquer([CAS.couleurs.op(une)], structuredClone(une));
    expect(deux.reglages.traces).toHaveLength(une.reglages.traces.length + 1);
    expect(changementDeMontage(une, deux)).toBe(false);
  });

  it("une consigne seule ne fait pas de version ; un champ de l'état rangé ailleurs en fait une", () => {
    const avant = depart();
    const consigne = { ...avant, facecam: { ...avant.facecam, consignes: [{ id: "k", origine: "ecrite" as const, texte: "x", etat: "comprise" as const }] } };
    expect(changementDeMontage(avant, consigne)).toBe(false);
    expect(changementDeMontage(avant, { ...avant, niveau: "sobre" } as unknown as EtatMonteur)).toBe(true);
  });
});
