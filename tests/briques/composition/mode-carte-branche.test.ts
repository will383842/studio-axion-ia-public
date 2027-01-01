/**
 * C11-C1 (K2-T7-b) pièce B : les groupes « carte plein cadre » choisis dans la composition, derrière la porte
 * texte.mode-carte (fermée pour tous les profils). Données seulement : le dessin est la pièce C2.
 * Modèle : tests/briques/composition/selectif-branche.test.ts. Éteint (réglage absent, capacité non permise) =
 * propriétés de sous-titres identiques, aucune clé `cartes`.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { CommandeFabrication, SegmentSousTitres } from "@/domaine/types";
import { decorsCatalogue } from "@/donnees/decors-catalogue";
import { ACCESSOIRE_MICRO, HABILLAGE_AVOCAT, PROFIL_SON_AVOCAT, STYLE_SOUS_TITRES_AVOCAT } from "@/donnees/elements-avocat";
import { formatAvocat, RECETTE_MONTAGE_AVOCAT } from "@/formats/avocat";
import { parametresComposition } from "@/moteurs/montage-avocat/composition";
import { modeCartePermis } from "@/briques/composition/porte-texte";
import { MAX_CARTES_DEFAUT } from "@/briques/sous-titres/choix-cartes";
import { ID } from "@/briques/bibliotheque-video/noms";
import { PROFILS_DU_CODE } from "@/briques/bibliotheque-video/profils";
import { VERSION_BIBLIOTHEQUE as VERSION } from "@/briques/bibliotheque-video/version";

const { reinitialiserDepots } = await import("@/donnees/memoire");
const commun = await import("@/services/_commun");
const { entreeBibliothequeDuLancement } = await import("@/services/bibliotheque-video");

const CLE = "bibliothequeVideo.avocat";
const CLE_ENTREE = "bibliothequeVideo";
const MAINTENANT = "2026-11-17T08:00:00.000Z";
const n1 = decorsCatalogue(MAINTENANT).find((d) => d.id === "decor-n1-halo-orange")!;

function commande(entrees: Record<string, unknown>): CommandeFabrication {
  return {
    versionContrat: 2, moteurId: "montage-avocat", videoId: "v-test", formatId: "avocat", versionFormat: 2, profilRenduVersion: 1,
    dureeCibleSec: 12, ratios: ["9:16"],
    script: { blocs: [{ id: "b", blocRecette: "accroche", segments: [{ id: "s1", texte: "30 clients 45 jours" }] }], texteComplet: "30 clients 45 jours" },
    distribution: [{ role: "Face caméra", source: "double", modeAngles: "un-angle", visagesResolus: { "trois-quarts": { visageId: "vis-1" } } }],
    styles: {
      lut: null,
      sousTitres: { id: "st-avocat-v1", nom: "Avocat", valeur: STYLE_SOUS_TITRES_AVOCAT },
      habillage: { id: "hab-avocat-v1", nom: "Avocat", valeur: HABILLAGE_AVOCAT },
      profilSon: { id: "ps-avocat-v1", nom: "Avocat", valeur: PROFIL_SON_AVOCAT },
      musique: null,
      decor: { id: n1.id, nom: n1.nom, valeur: n1.valeur as never },
    },
    briques: { "sous-titres": true, etalonnage: true, illustrations: true, son: true, habillage: true, "texte-ecran": true, "mention-ia": false },
    entrees, reglages: {}, plans: [], prononciations: [], mentionIA: { active: false } as never, budgetMax: { centimes: 15000, devise: "EUR" },
    accessoires: [{ id: "acc-micro-podcast", nom: "Micro", valeur: ACCESSOIRE_MICRO }],
    profilRealisme: formatAvocat.profilRendu?.realisme, profilRendu: formatAvocat.profilRendu, recetteMontage: RECETTE_MONTAGE_AVOCAT,
    construiteLe: MAINTENANT, sousTitres: { base: "karaoke", intensite: "equilibre" },
    medias: { "decor-n1-halo-orange": { cle: "/demo/decors/fond-1-halo-orange.jpg", mime: "image/jpeg" }, "illu-essai": { cle: "/demo/illustrations/essai.jpg", mime: "image/jpeg" } },
  } as CommandeFabrication;
}

/** Entrée figée réelle et lisible d'un profil du code (même forme que le chemin de lancement). */
function entree(profil: (typeof PROFILS_DU_CODE)[string]): Record<string, unknown> {
  return { [CLE_ENTREE]: { version: VERSION, profil, recents: [], graine: "G", figeeLe: MAINTENANT } };
}

const mot = (m: string, d: number) => ({ mot: m, debutSec: d, finSec: d + 0.3 });
const SEGMENTS_UN: SegmentSousTitres[] = [
  { id: "g", debutSec: 0.5, finSec: 2.5, style: "impact", mots: [mot("30", 0.6), mot("clients", 1.4)] },
];
const SEGMENTS_DEUX: SegmentSousTitres[] = [
  { id: "g1", debutSec: 0.5, finSec: 2.5, style: "impact", mots: [mot("30", 0.6), mot("clients", 1.4)] },
  { id: "g2", debutSec: 5, finSec: 6, style: "impact", mots: [mot("45", 5.1), mot("jours", 5.6)] },
];
const plan = (sourceImage: "double" | "illustration", finSec: number) => [
  { ordre: 1, debutSec: 0, finSec, texte: "t", segmentId: "s1", sourceImage, illustration: sourceImage === "illustration" ? { source: "bibliotheque" as const, elementId: "illu-essai", verrouille: false, candidats: [] } : undefined, motsEnValeur: [], cadrage: { pointInteret: { x: 0.5, y: 0.38 }, zoom: 1, valeur: "large" as const }, transition: "coupe" as const, angle: "trois-quarts" as const },
];
const PLAN_ILLU = plan("illustration", 6);
const PLAN_DOUBLE = plan("double", 6);
const PLAN_ILLU_LONG = plan("illustration", 12);
const PLAN_DOUBLE_DEFAUT = plan("double", 12);

type EntreeCompositionTest = Parameters<typeof parametresComposition>[1];
const composer = (c: CommandeFabrication, plans = PLAN_DOUBLE_DEFAUT, segments = SEGMENTS_UN, extra: Partial<EntreeCompositionTest> = {}) =>
  parametresComposition(c, { ratio: "9:16", plans, segments, dureeSec: 12, ...extra });

async function entreesDuLancement(reglage?: unknown) {
  if (reglage !== undefined) await commun.ecrireParametre(CLE, reglage);
  return entreeBibliothequeDuLancement({ id: "v-test", formatId: "avocat" });
}

/** Entrée figée réelle dont le profil a, en plus, la capacité donnée ouverte à la main : aucun profil réel ne permet texte.mode-carte. */
async function entreesOuvertes(...ids: string[]) {
  const entrees = (await entreesDuLancement(true)) as Record<string, { profil: { capacites: Record<string, unknown> } }>;
  const e = structuredClone(entrees[CLE_ENTREE]);
  for (const id of ids) e.profil.capacites[id] = { permis: true };
  return { [CLE_ENTREE]: e };
}

beforeEach(() => { reinitialiserDepots(); });

describe("(a) porte fermée = identique", () => {
  it("(a) modeCartePermis est faux pour chaque profil réel, et aucun profil réel ne porte la capacité", () => {
    for (const [formatId, profil] of Object.entries(PROFILS_DU_CODE)) {
      expect(profil.capacites[ID.texteModeCarte]?.permis ?? false, formatId).toBe(false);
      expect(modeCartePermis(entree(profil)), formatId).toBe(false);
    }
  });

  it("(a) sans capacité (entrées absentes, réelles, ou chaque profil réel) : sous-titres égaux, aucune clé cartes", async () => {
    const ref = composer(commande({}));
    expect(ref.texte.sousTitres).toBeDefined();
    expect("cartes" in ref.texte.sousTitres!).toBe(false);
    const cas = [commande({}), commande(await entreesDuLancement(true)), ...Object.values(PROFILS_DU_CODE).map((profil) => commande(entree(profil)))];
    for (const c of cas) {
      const p = composer(c);
      expect(modeCartePermis(c.entrees)).toBe(false);
      expect(p.texte.sousTitres).toEqual(ref.texte.sousTitres);
      expect("cartes" in p.texte.sousTitres!).toBe(false);
    }
  });
});

describe("(b) porte ouverte à la main", () => {
  it("(b) plan illustration 0-6 s + groupe impact avec un nombre : cartes = { id: terracotta }, sous-titres par ailleurs intacts", async () => {
    const entrees = await entreesOuvertes(ID.texteModeCarte);
    expect(modeCartePermis(entrees)).toBe(true);
    const p = composer(commande(entrees), PLAN_ILLU, SEGMENTS_UN);
    expect(p.texte.sousTitres!.cartes).toEqual({ g: "terracotta" });
    expect(p.texte.sousTitres!.segments).toEqual(SEGMENTS_UN);
  });

  it("(b) même groupe dans un plan double : aucune clé cartes", async () => {
    const entrees = await entreesOuvertes(ID.texteModeCarte);
    const p = composer(commande(entrees), PLAN_DOUBLE, SEGMENTS_UN);
    expect("cartes" in p.texte.sousTitres!).toBe(false);
  });

  it("(b) illustration sans fichier (le double la remplace) : aucune clé cartes", async () => {
    const entrees = await entreesOuvertes(ID.texteModeCarte);
    const c = commande(entrees);
    delete c.medias!["illu-essai"];
    const p = composer(c, PLAN_ILLU, SEGMENTS_UN);
    expect(p.image.plans.map((x) => x.type)).toEqual(["double"]);
    expect("cartes" in p.texte.sousTitres!).toBe(false);
  });

  it("(b) plan « motion » sans carte posée (le double reste à l'écran) : aucune clé cartes", async () => {
    const entrees = await entreesOuvertes(ID.texteModeCarte);
    const plans = PLAN_DOUBLE.map((x) => ({ ...x, sourceImage: "motion" as const }));
    const p = composer(commande(entrees), plans as unknown as typeof PLAN_DOUBLE, SEGMENTS_UN);
    expect(p.image.plans.map((x) => x.type)).toEqual(["double"]);
    expect("cartes" in p.texte.sousTitres!).toBe(false);
  });

  it("(b) avec multicamera : aucune clé cartes", async () => {
    const entrees = await entreesOuvertes(ID.texteModeCarte);
    const p = composer(commande(entrees), PLAN_ILLU, SEGMENTS_UN, { multicamera: { plans: [], sources: {} } });
    expect("cartes" in p.texte.sousTitres!).toBe(false);
  });

  it("(b) au plus MAX_CARTES_DEFAUT carte par vidéo", async () => {
    const entrees = await entreesOuvertes(ID.texteModeCarte);
    const p = composer(commande(entrees), PLAN_ILLU_LONG, SEGMENTS_DEUX);
    expect(MAX_CARTES_DEFAUT).toBe(1);
    expect(Object.keys(p.texte.sousTitres!.cartes ?? {})).toHaveLength(1);
    expect(p.texte.sousTitres!.cartes).toEqual({ g1: "terracotta" });
  });
});
