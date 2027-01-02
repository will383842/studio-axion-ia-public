/**
 * Empreinte par partie du style verrouillé : changer un réglage refait la partie concernée, et elle seule ; une vidéo
 * sans style garde exactement sa signature d'avant. Doubles de simulation : aucun réseau.
 */
import { describe, expect, it, vi } from "vitest";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { schemaStyleVerrouille, STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import { empreinte as empreinteCoupes } from "@/domaine/facecam-style/coupes";
import { empreinte as empreinteSon } from "@/domaine/facecam-style/son";
import { empreinte as empreinteTexte } from "@/domaine/facecam-style/texte";
import { empreinte as empreinteVisage } from "@/domaine/facecam-style/visage";
import { empreinteSortieFichier, empreinteSortieImage } from "@/domaine/facecam-style/sortie";
import type { CommandeFabrication, Travail } from "@/domaine/types";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import { etatChaineInitial, type DependancesChaine } from "@/moteurs/montage-facecam/chaine";
import { resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { cartesDesPassages } from "@/moteurs/montage-facecam/raccords";
import { appliquerRelecture } from "@/moteurs/montage-facecam/relecture";
import { partiesARefaire, signatureMontage, type PartieRefaite, type SignatureMontage } from "@/moteurs/montage-facecam/retouche";
import type { PassageMonteur } from "@/moteurs/montage-facecam/monteur";

/** Tous les champs, facultatifs compris. */
const COMPLET: StyleVerrouille = {
  ...STYLE_NEUTRE,
  visage: { ...STYLE_NEUTRE.visage, retoucheActive: true, dentsActives: true, peauCible: { L: 60, a: 12, b: 16, mesure: "apres-lut-bt709", version: 1 } },
  couleurs: { lutId: "lut-essai", intensite: 50 },
  animation: { ...STYLE_NEUTRE.animation, parMinute: false },
  plans: { ...STYLE_NEUTRE.plans, auBonMoment: false },
  texte: { police: "Manrope", graisses: [400, 700], couleurs: { accent: "orangeBrique", clair: "ivoire", sombre: "encre" } },
  sortie: { cadence: 25, formats: ["9:16"], exportSoigne: false },
};

const ENTREES = { facecam: { passages: [] } };

function avec(changer: (s: StyleVerrouille) => void): StyleVerrouille {
  const s = structuredClone(COMPLET);
  changer(s);
  return s;
}

const refait = (avant: StyleVerrouille | undefined, apres: StyleVerrouille | undefined) => [...partiesARefaire(signatureMontage(ENTREES, avant), signatureMontage(ENTREES, apres))].sort();

describe("ce qu'un réglage du style refait", () => {
  it("l'intensité des couleurs refait l'image", () => {
    expect(refait(COMPLET, avec((s) => void (s.couleurs.intensite = 60)))).toEqual(["habillage", "image"]);
  });

  const TABLE: [string, (s: StyleVerrouille) => void, PartieRefaite[]][] = [
    ["coupes", (s) => void (s.coupes.rythmeCoupes = "serre"), ["assemblage", "habillage"]],
    ["son", (s) => void (s.son.profilSon = "clair"), ["habillage", "son"]],
    ["visage", (s) => void (s.visage.retouche = "soigne"), ["habillage", "image"]],
    ["couleurs", (s) => void (s.couleurs.lutId = null), ["habillage", "image"]],
    ["plans", (s) => void (s.plans.densite = "vif"), ["habillage", "plans"]],
    ["animation", (s) => void (s.animation.niveauParDefaut = "sobre"), ["habillage", "plans"]],
    ["texte", (s) => void (s.texte!.graisses = [500]), ["habillage"]],
    ["sousTitres", (s) => void (s.sousTitres.position = "milieu"), ["habillage"]],
    ["bruitages", (s) => void (s.bruitages.volume = 3), ["habillage"]],
    ["sortieFichier", (s) => void (s.sortie.exportSoigne = true), ["habillage"]],
    ["sortieImage", (s) => void (s.sortie.cadence = 30), ["habillage", "image", "plans"]],
  ];
  it.each(TABLE)("%s", (_partie, changer, attendu) => {
    expect(refait(COMPLET, avec(changer))).toEqual(attendu);
  });

  it("même style : l'habillage seul", () => {
    expect(refait(COMPLET, structuredClone(COMPLET))).toEqual(["habillage"]);
  });

  it("signature d'avant sans style : chaque partie présente compte comme changée", () => {
    expect(refait(undefined, COMPLET)).toEqual(["assemblage", "habillage", "image", "plans", "son"]);
  });

  it("une clé par partie présente ; une partie absente n'en a pas", () => {
    const cles = (s: StyleVerrouille) => Object.keys(signatureMontage(ENTREES, s).style!).sort();
    const toutes = ["animation", "bruitages", "couleurs", "coupes", "plans", "son", "sortieFichier", "sortieImage", "sousTitres", "texte", "visage"];
    expect(cles(COMPLET)).toEqual(toutes);
    expect(cles(STYLE_NEUTRE)).toEqual(toutes.filter((c) => c !== "texte" && c !== "sortieImage"));
  });
});

describe("forme des empreintes", () => {
  it("absente ou vide : rien ; aucune valeur par défaut posée", () => {
    expect(empreinteCoupes(undefined)).toBeUndefined();
    expect(empreinteTexte(undefined)).toBeUndefined();
    expect(empreinteSortieImage({ exportSoigne: false })).toBeUndefined();
    expect(empreinteSortieImage(undefined)).toBeUndefined();
    expect(empreinteSortieFichier(undefined)).toBeUndefined();
    expect(empreinteSortieFichier({ exportSoigne: false })).toBe('{"exportSoigne":false}');
    expect(empreinteSon({ alertesSon: true } as StyleVerrouille["son"])).toBeUndefined();
  });

  it("l'ordre des clés ne compte pas, même en profondeur ; un champ indéfini est omis", () => {
    const p = COMPLET.visage.peauCible!;
    const inverse = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).reverse()) as T;
    expect(empreinteVisage(inverse({ ...COMPLET.visage, peauCible: inverse(p) }))).toBe(empreinteVisage(COMPLET.visage));
    expect(empreinteSortieFichier({ exportSoigne: false, formats: undefined })).toBe(empreinteSortieFichier({ exportSoigne: false }));
  });
});

/** Champs qui ne changent pas la vidéo. */
const EXCEPTIONS = ["version", "numero", "nomAffiche", "marqueEcrite", "visage.demanderValidation", "son.alertesSon"];

function feuilles(valeur: unknown, chemin: string[] = []): string[][] {
  if (!valeur || typeof valeur !== "object" || Array.isArray(valeur)) return [chemin];
  return Object.entries(valeur).flatMap(([cle, v]) => feuilles(v, [...chemin, cle]));
}

function autre(v: unknown): unknown {
  if (typeof v === "boolean") return !v;
  if (typeof v === "number") return v + 1;
  if (typeof v === "string") return `${v}-autre`;
  return Array.isArray(v) ? [...v, "autre"] : "autre";
}

describe("aucun champ oublié", () => {
  type Schema = { shape?: Record<string, Schema>; unwrap?: () => Schema };
  const champs = (schema: Schema): Record<string, Schema> | undefined => schema.shape ?? (schema.unwrap ? champs(schema.unwrap()) : undefined);

  it("le style complet porte tous les champs du schéma", () => {
    const duSchema = Object.entries(champs(schemaStyleVerrouille as unknown as Schema)!).flatMap(([p, s]) => (champs(s) ? Object.keys(champs(s)!).map((c) => `${p}.${c}`) : [p]));
    const duStyle = Object.entries(COMPLET).flatMap(([p, v]) => (typeof v === "object" ? Object.keys(v as object).map((c) => `${p}.${c}`) : [p]));
    expect(duStyle.sort()).toEqual(duSchema.sort());
  });

  it("chaque champ change une empreinte, sauf les exceptions motivées, qui n'en changent aucune", () => {
    const reference = signatureMontage(ENTREES, COMPLET).style;
    const muets = feuilles(COMPLET).filter((chemin) => {
      const s = structuredClone(COMPLET);
      const parent = chemin.slice(0, -1).reduce((o, c) => o[c] as Record<string, unknown>, s as unknown as Record<string, unknown>);
      const cle = chemin[chemin.length - 1];
      parent[cle] = autre(parent[cle]);
      return JSON.stringify(signatureMontage(ENTREES, s).style) === JSON.stringify(reference);
    });
    expect(muets.map((c) => c.join(".")).sort()).toEqual([...EXCEPTIONS].sort());
  });
});

describe("vidéos sans style : rien ne change", () => {
  it("la signature est exactement celle d'avant, sans clé « style »", () => {
    const attendu: SignatureMontage = {
      coupes: [],
      image: { lumiere: "juste", couleurs: "juste", mine: "juste", dents: "juste" },
      teinte: "neutre",
      son: { nettoyer: true, musique: null, volume: "normal" },
      habillage: "b9d01d46d6350728-30",
    };
    for (const s of [signatureMontage(ENTREES), signatureMontage(ENTREES, undefined)]) {
      expect(s).toStrictEqual(attendu);
      expect(s).not.toHaveProperty("style");
    }
  });
});

/* ------------------------------------------------------------------ */
/* Les appelants passent le style de la commande                       */
/* ------------------------------------------------------------------ */

const TEXTE = "Bonjour à tous. Aujourd'hui je vous parle de la formation. Beaucoup de dirigeants pensent qu'elle est réservée aux grands groupes. C'est faux.";
const CARTE = { id: "pas-1", type: "ecran-partage", debutSec: 4, finSec: 9, origine: "demande", ancre: { debutPriseSec: 4, finPriseSec: 9 }, operation: { type: "ajouterCarte", debutMot: 8, finMot: 18, modele: "liste", textes: ["Trois raisons", "Un", "Deux", "Trois"], html: null, disposition: "ecran-partage", description: "Les trois raisons", animationGardeeId: null } };

function commande(style: StyleVerrouille | undefined, facecam: Record<string, unknown> = {}): CommandeFabrication {
  return {
    videoId: "v-fc",
    formatId: "facecam",
    moteurId: "montage-facecam",
    ratios: ["9:16"],
    dureeCibleSec: 60,
    script: { blocs: [], texteComplet: TEXTE },
    distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: "studio/prod/rush/v-fc/prise-1.mov", mime: "video/quicktime", dureeSec: 60, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false },
    styles: { lut: null, ...(style ? { styleVerrouille: style } : {}) },
    entrees: { facecam: { passages: [CARTE], ...facecam } },
    reglages: {},
    plans: [],
    prononciations: [],
    sousTitres: { base: "simple", intensite: "equilibre" },
  } as unknown as CommandeFabrication;
}

function dependances(relire?: DependancesChaine["relire"]) {
  const facecam = creerFacecamSimule();
  let t = 0;
  const rendu = creerServiceRenduSimule(() => (t += 6_000));
  const deps: DependancesChaine = {
    facecam: { ...facecam, mode: "reel", soumettre: (route, d) => facecam.soumettre(route, route === "transcrire" ? { ...d, parametres: { ...d.parametres, texte: TEXTE } } : d) },
    habillage: {
      rendu: () => ({ soumettre: async (d) => rendu.soumettre(d), etat: (id) => rendu.etat(id) }),
      recette: RECETTE_COMPOSITION_FACECAM,
      signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
      cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
    },
    lireJsonGz: async (cle) => (cle.includes("transcription") ? { mots: TEXTE.split(/\s+/).map((mot, i) => ({ mot, debutSec: i * 0.4, finSec: i * 0.4 + 0.35 })) } : null),
    monteur: async ({ entrees }) => ({ cartes: cartesDesPassages(((entrees.facecam as { passages: PassageMonteur[] }).passages ?? []) as PassageMonteur[]), entrees: { facecam: entrees.facecam } }),
    ...(relire ? { relire } : {}),
  };
  return { facecam, deps };
}

async function fabriquer(deps: DependancesChaine, c: CommandeFabrication) {
  const moteur = creerMoteurMontageFacecam({ chaine: () => deps });
  let travail: Travail = await moteur.lancer(c, { travailId: "t-1", versionId: "ver-1", titre: "Essai", maintenant: 0 });
  let resultat;
  for (let i = 0; i < 80 && !resultat; i++) ({ travail, resultat } = await moteur.avancer(travail, c, 1_000 * i));
  expect(resultat).toBeTruthy();
  return { moteur, projet: resultat!.projetMontage as { entrees: Record<string, unknown>; reprise: { signature: SignatureMontage } } };
}

describe("les appelants", () => {
  it("la version finie garde l'empreinte du style de sa commande, et aucune sans style", () => {
    const projet = (c: CommandeFabrication) => (resultatChaine(c, etatChaineInitial(), false).projetMontage as { reprise: { signature: SignatureMontage } }).reprise.signature;
    expect(projet(commande(COMPLET)).style).toEqual(signatureMontage(ENTREES, COMPLET).style);
    expect(projet(commande(undefined))).not.toHaveProperty("style");
  });

  it("retouche : le style de la commande traitée est comparé à celui de la version d'avant", async () => {
    const { deps } = dependances();
    const { moteur, projet } = await fabriquer(deps, commande(COMPLET));
    const refaire = async (style: StyleVerrouille) => {
      const travail = await moteur.retoucher({ commande: commande(style, projet.entrees.facecam as Record<string, unknown>), contexte: { travailId: "t-2", versionId: "ver-2", titre: "Retouche", maintenant: 0 }, planIds: [], consigne: "essai", parent: { versionId: "ver-1", projetMontage: projet as unknown as Record<string, unknown>, pistes: [] } });
      return [...(travail.parametres?.refaire as string[])].sort();
    };
    expect(await refaire(COMPLET)).toEqual(["habillage"]);
    expect(await refaire(avec((s) => void (s.couleurs.intensite = 60)))).toEqual(["habillage", "image"]);
  });

  it("relecture : avant et après portent le style de la commande, la correction ne refait que l'habillage", async () => {
    const relire = vi.fn<NonNullable<DependancesChaine["relire"]>>(async ({ entrees }) =>
      appliquerRelecture(entrees, { ok: false, defauts: [{ elementId: "pas-1", defaut: "texte-deborde", detail: "Le texte sort de la carte." }], corrections: [{ type: "retirer", passageId: "pas-1" }] }, { mots: [], dureePriseSec: 60, nouvelId: (p) => `${p}-x` }),
    );
    const { deps, facecam } = dependances(relire);
    const { projet } = await fabriquer(deps, commande(COMPLET));
    expect(relire).toHaveBeenCalledTimes(1);
    expect(facecam.soumises.map((s) => s.route)).toEqual(["transcrire", "visages", "son", "image", "image", "image"]);
    expect(projet.reprise.signature.style).toEqual(signatureMontage(ENTREES, COMPLET).style);
  });
});
