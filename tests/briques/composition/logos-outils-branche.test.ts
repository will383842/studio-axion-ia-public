/**
 * C8-L12 pièce B : porte « logo d'outil » (éteinte) et logos posés dans les données du calque.
 * Modèle : selectif-branche.test.ts et porte-mode-carte.test.ts. Rien n'est allumé : aucun profil réel ne permet
 * texte.logo-outil, et la composition éteinte est identique à celle d'avant (aucune clé logosOutils).
 */
import { describe, expect, it } from "vitest";
import type { CommandeFabrication, SegmentSousTitres } from "@/domaine/types";
import { decorsCatalogue } from "@/donnees/decors-catalogue";
import { ACCESSOIRE_MICRO, HABILLAGE_AVOCAT, PROFIL_SON_AVOCAT, STYLE_SOUS_TITRES_AVOCAT } from "@/donnees/elements-avocat";
import { formatAvocat, RECETTE_MONTAGE_AVOCAT } from "@/formats/avocat";
import { parametresComposition } from "@/moteurs/montage-avocat/composition";
import { logosOutilsPermis as porte } from "@/briques/composition/porte-texte";
import { tableLogosOutils } from "@/briques/sous-titres/logos-des-outils";
import { pastilleLogoAuTemps, type DonneesCalque } from "@/briques/sous-titres/scene";
import { ID } from "@/briques/bibliotheque-video/noms";
import { PROFILS_DU_CODE as PROFILS } from "@/briques/bibliotheque-video/profils";
import { VERSION_BIBLIOTHEQUE as VERSION } from "@/briques/bibliotheque-video/version";

const CAPACITE = ID.texteLogoOutil;
const ETIQUETTE = ID.texteNomOutilAutonome;
const MAINTENANT = "2026-12-04T08:00:00.000Z";
const n1 = decorsCatalogue(MAINTENANT).find((d) => d.id === "decor-n1-halo-orange")!;
type Profil = (typeof PROFILS)[string];

/** Entrée figée réelle, telle que `commande.entrees` la porte. */
function entree(profil: Profil): Record<string, unknown> {
  return { bibliothequeVideo: { version: VERSION, profil, recents: [], graine: "G", figeeLe: MAINTENANT } };
}

/** Copie non figée du profil, capacités posées à la main : aucun profil réel ne porte celles du logo d'outil. */
function avecCapacites(profil: Profil, ...ids: string[]): Profil {
  const p = structuredClone(profil);
  const capacites = p.capacites as unknown as Record<string, { permis: boolean }>;
  for (const id of ids) capacites[id] = { permis: true };
  return p;
}

const mot = (m: string, d: number) => ({ mot: m, debutSec: d, finSec: d + 0.3 });
const segmentsAvec = (outil: string): SegmentSousTitres[] => [
  { id: "g1", debutSec: 0.5, finSec: 2.5, mots: [mot("Avec", 0.5), mot(outil, 1), mot("vos", 1.7), mot("devis", 2)] },
  { id: "g2", debutSec: 3, finSec: 5, mots: [mot("Jamais", 3), mot("payer", 3.4), mot("30", 4), mot("euros", 4.5)] },
  { id: "g3", debutSec: 5.5, finSec: 7, mots: [mot("Bonjour", 5.6), mot("à", 6.2), mot("tous", 6.5)] },
];
const PLANS = [{ ordre: 1, debutSec: 0, finSec: 12, texte: "t", segmentId: "s1", sourceImage: "double" as const, motsEnValeur: [], cadrage: { pointInteret: { x: 0.5, y: 0.38 }, zoom: 1, valeur: "large" as const }, transition: "coupe" as const, angle: "trois-quarts" as const }];

function commande(entrees: Record<string, unknown>, outil: string): CommandeFabrication {
  const texte = `Avec ${outil} vos devis Jamais payer 30 euros Bonjour à tous`;
  return {
    versionContrat: 2, moteurId: "montage-avocat", videoId: "v-test", formatId: "avocat", versionFormat: 2, profilRenduVersion: 1,
    dureeCibleSec: 12, ratios: ["9:16"],
    script: { blocs: [{ id: "b", blocRecette: "accroche", segments: [{ id: "s1", texte }] }], texteComplet: texte },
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
    medias: { "decor-n1-halo-orange": { cle: "/demo/decors/fond-1-halo-orange.jpg", mime: "image/jpeg" } },
  } as CommandeFabrication;
}

const composer = (entrees: Record<string, unknown>, outil = "Notion") =>
  parametresComposition(commande(entrees, outil), { ratio: "9:16", plans: PLANS, segments: segmentsAvec(outil), dureeSec: 12 });

describe("(a) porte fermée", () => {
  it("(a) false pour les entrées absentes ou illisibles", () => {
    for (const e of [undefined, null, {}, "x", 3, [], { bibliothequeVideo: 1 }, { bibliothequeVideo: null }]) expect(porte(e)).toBe(false);
  });

  it("(a) false pour chaque profil réel figé, et aucun profil réel ne porte la capacité", () => {
    for (const [formatId, profil] of Object.entries(PROFILS)) {
      expect(profil.capacites[CAPACITE]?.permis ?? false, formatId).toBe(false);
      expect(porte(entree(profil)), formatId).toBe(false);
    }
  });

  it("(a) porte fermée : les sous-titres de la composition sont ceux d'avant, sans clé logosOutils", () => {
    const ref = composer({});
    for (const entrees of [{}, entree(PROFILS["avocat"]!)]) {
      expect(porte(entrees)).toBe(false);
      const p = composer(entrees);
      expect(p.texte.sousTitres).toEqual(ref.texte.sousTitres);
      expect("logosOutils" in p.texte.sousTitres!).toBe(false);
    }
  });
});

describe("(b) porte ouverte à la main", () => {
  it("(b) étiquette « notion » : logosOutils = { notion: dessin } seulement", () => {
    const entrees = entree(avecCapacites(PROFILS["avocat"]!, CAPACITE, ETIQUETTE));
    expect(porte(entrees)).toBe(true);
    const sousTitres = composer(entrees, "Notion").texte.sousTitres!;
    expect(sousTitres.etiquettesOutils).toEqual([{ id: "notion", texte: "NOTION", debutSec: 1, finSec: 2.2 }]);
    expect(sousTitres.logosOutils).toEqual({ notion: tableLogosOutils().notion });
  });

  it("(b) outil sans logo validé (ChatGPT) : aucune clé logosOutils", () => {
    const entrees = entree(avecCapacites(PROFILS["avocat"]!, CAPACITE, ETIQUETTE));
    const sousTitres = composer(entrees, "ChatGPT").texte.sousTitres!;
    expect(sousTitres.etiquettesOutils?.map((x) => x.id)).toEqual(["chatgpt"]);
    expect("logosOutils" in sousTitres).toBe(false);
  });
});

describe("(c) pastilleLogoAuTemps", () => {
  const donnees = (logosOutils?: DonneesCalque["logosOutils"]): DonneesCalque => ({
    largeur: 1080,
    hauteur: 1920,
    segments: segmentsAvec("Notion"),
    base: "karaoke",
    couleurs: { texte: "#F5EFE6", accent: "#FF6A00", contour: "#0B0B0B" },
    largeurMaxPx: 900,
    positions: { milieuPct: 48, hautPct: 12, basPct: 88 },
    etiquettesOutils: [{ id: "notion", texte: "NOTION", debutSec: 1, finSec: 2.2 }],
    ...(logosOutils ? { logosOutils } : {}),
  });

  it("(c) null sans le champ logosOutils", () => {
    expect(pastilleLogoAuTemps(donnees(), 1.5)).toBeNull();
  });

  it("(c) géométrie avec logo pendant l'étiquette, null hors de sa tenue", () => {
    const table = tableLogosOutils();
    const d = donnees({ notion: table.notion! });
    const pendant = pastilleLogoAuTemps(d, 1.5);
    expect(pendant).not.toBeNull();
    expect(pendant!.geometrie.avecLogo).toBe(true);
    expect(pendant!.geometrie.outilId).toBe("notion");
    expect(pendant!.etat.visible).toBe(true);
    expect(pastilleLogoAuTemps(d, 0.5)).toBeNull();
    expect(pastilleLogoAuTemps(d, 3)).toBeNull();
  });
});
