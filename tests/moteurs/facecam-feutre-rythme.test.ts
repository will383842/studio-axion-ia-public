/**
 * FICHE br-feutre-pose-v1 — poser le feutre (entourage / soulignement du mot fort) par le rythme face cam.
 *
 * Le feutre est un effet de portée « calque » (famille T) : il ne se pose pas DANS un plan et ne lit pas la vidéo
 * source, il DÉCORE le mot fort que la pose du distributeur désigne. Cette brique convertit les poses de l'effet
 * `feutre` en demandes de rendu pour la composition `TraitFeutre-<ratio>` (les planches de Racine, X1-09), bâties avec
 * l'objet feutre INSCRIT (`objets-2027`) : c'est lui qui valide la zone du trait (jamais sur le visage, jamais sur la
 * bande des sous-titres). Le genre (entourage fermé / soulignement ouvert) vient de la graine fixe et de l'index du mot.
 *
 * ÉTEINT (aucune pose : le réglage `rythmeVideo.facecam` est éteint par défaut) : aucune demande, et
 * `preparerEffetsChaine` rend EXACTEMENT ce qu'il rendait avant la fiche. ALLUMÉ : une pose → une demande, en
 * 1080×1920 (9:16) comme en 1920×1080 (16:9), plage courte (≤ 2 s) et longue.
 *
 * Les tests sont directs (aucun dépôt, aucun service) ; les ids de composition sont confrontés au fichier de Racine,
 * le descripteur au catalogue du rythme, et le fichier du module est relu pour sa pureté.
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { aleaGraine } from "@/briques/motion/petits-objets/graine";
import { traitFeutre, type GenreTraitFeutre } from "@/briques/motion/petits-objets/trait-feutre";
import { verifierZone } from "@/briques/motion/petits-objets/zones";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { DEBUT_INTERDIT_SEC, FIN_INTERDITE_SEC } from "@/briques/zoom-gratuit/regles";
import type { PassageFacecam } from "@/domaine/facecam";
import {
  COMPOSITION_FEUTRE,
  CRF_ENVELOPPES,
  FPS_ENVELOPPES,
  GRAINE_FEUTRE,
  ID_FEUTRE,
  TAILLE_MOT_FEUTRE,
  ZONES_FEUTRE,
  effetFeutreChaine,
  feutresRythme,
  type EntreeFeutresRythme,
  type MotFeutre,
} from "@/moteurs/montage-facecam/enveloppes-rythme";
import { preparerEffetsChaine, type EntreeEffetsChaine } from "@/moteurs/montage-facecam/effets-chaine";

/* --- Fabriques de test ----------------------------------------------------------------------------------------- */

const RATIOS: readonly RatioEffet[] = ["9:16", "16:9"];
const GENRES: readonly GenreTraitFeutre[] = ["entourage", "soulignement"];

/** Vidéo de référence : 12 s, 300 images, zones interdites 20 premières images et 25 dernières. */
const DUREE_SEC = 12;
const DUREE_IMAGES = DUREE_SEC * FPS_ENVELOPPES;
const PREMIER_PERMIS = Math.round(DEBUT_INTERDIT_SEC * FPS_ENVELOPPES);
const DERNIER_PERMIS = DUREE_IMAGES - 1 - Math.round(FIN_INTERDITE_SEC * FPS_ENVELOPPES);

const PREFIXE = "facecam/v-1/ver-1/effets";

/** Mots du montage : `motIndex` les indexe, comme les poses du distributeur. */
const MOTS: readonly MotFeutre[] = Array.from({ length: 30 }, (_, i) => ({ mot: `mot-${i}` }));

/** Une pose du distributeur, réduite à ce que la conversion lit. */
function pose(effetId: string, debutMs: number, finMs: number, motIndex = 0): PoseEffet {
  return { effetId, debutMs, finMs, motIndex, zone: "bas" };
}

/** L'entrée de la conversion, surchargée au besoin. */
function entree(o: Partial<EntreeFeutresRythme> = {}): EntreeFeutresRythme {
  return { poses: [], mots: MOTS, ratio: "9:16", dureeSec: DUREE_SEC, prefixe: PREFIXE, ...o };
}

/** L'unique demande attendue (le cas le plus courant : une pose, un mot). */
const seule = (e: EntreeFeutresRythme) => {
  const r = feutresRythme(e);
  expect(r.demandes).toHaveLength(1);
  return r.demandes[0]!;
};

/** Le ton du trait par genre, tel que la fiche le fixe. */
const tonDe = (genre: GenreTraitFeutre) => (genre === "entourage" ? "accent" : "neutre");

/* --- Éteint : rien n'est demandé ------------------------------------------------------------------------------- */

describe("éteint : aucune demande", () => {
  it("sans pose (le défaut du réglage), sans durée ou sur un ratio sans composition", () => {
    expect(feutresRythme(entree())).toEqual({ mode: "aucun", demandes: [] });
    expect(feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000)], ratio: "4:5" }))).toEqual({ mode: "aucun", demandes: [] });
    expect(feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000)], dureeSec: 0 }))).toEqual({ mode: "aucun", demandes: [] });
  });

  it("sans mot, le feutre ne marque rien : aucune demande (mots absents, index hors liste, mot vide)", () => {
    expect(feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000)], mots: undefined }))).toEqual({ mode: "aucun", demandes: [] });
    expect(feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 99)] }))).toEqual({ mode: "aucun", demandes: [] });
    expect(feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, -1)] }))).toEqual({ mode: "aucun", demandes: [] });
    expect(feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 2)], mots: [{ mot: "" }] }))).toEqual({ mode: "aucun", demandes: [] });
  });

  it("les poses des autres effets ne demandent rien (le feutre ne convertit que `feutre`)", () => {
    for (const id of ["surlignage-groupe", "mot-emphase", "eventail-cartes", "barre-temps", "coupe-franche"]) {
      expect(feutresRythme(entree({ poses: [pose(id, 2000, 3000)] })), id).toEqual({ mode: "aucun", demandes: [] });
    }
  });

  it("une entrée illisible ne fait jamais lever (poses absentes, nulles, horaires en texte, index en texte)", () => {
    expect(feutresRythme({ poses: undefined, mots: undefined, ratio: undefined, dureeSec: Number.NaN, prefixe: "" })).toEqual({ mode: "aucun", demandes: [] });
    const bancal = [null, {}, { effetId: ID_FEUTRE }, { effetId: ID_FEUTRE, debutMs: "2", finMs: "3" }, pose(ID_FEUTRE, 3000, 2000), { ...pose(ID_FEUTRE, 2000, 3000), motIndex: "3" }] as unknown as PoseEffet[];
    expect(feutresRythme(entree({ poses: bancal }))).toEqual({ mode: "aucun", demandes: [] });
  });

  it("une pose entièrement dans les zones interdites ne donne aucune demande", () => {
    expect(feutresRythme(entree({ poses: [pose(ID_FEUTRE, 0, 400)] }))).toEqual({ mode: "aucun", demandes: [] });
    expect(feutresRythme(entree({ poses: [pose(ID_FEUTRE, 11800, 12000)] }))).toEqual({ mode: "aucun", demandes: [] });
  });

  it("les poses et les mots reçus ne sont jamais modifiés", () => {
    const poses = [pose(ID_FEUTRE, 2000, 3000, 1)];
    const mots = [{ mot: "devis" }];
    const copie = JSON.parse(JSON.stringify({ poses, mots })) as { poses: PoseEffet[]; mots: MotFeutre[] };
    feutresRythme(entree({ poses, mots }));
    expect({ poses, mots }).toEqual(copie);
  });
});

/* --- Une pose → une demande ------------------------------------------------------------------------------------ */

describe("une pose → une demande", () => {
  it("le trait marque le mot de la pose : composition du ratio, mot, taille, zone et ton du genre", () => {
    const d = seule(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 3)] }));
    expect(d.effetId).toBe(ID_FEUTRE);
    expect(d.motIndex).toBe(3);
    expect(GENRES).toContain(d.genre);
    expect(d.composition).toBe("TraitFeutre-9x16");
    expect(d.cle).toBe(`${PREFIXE}/feutre-3-50.mp4`);
    expect([d.debutSec, d.finSec]).toEqual([2, 3]);
    // Le feutre ne lit AUCUNE source : aucune entrée, aucun son.
    expect(d.entrees).toEqual({});
    expect(d.parametres).toEqual({
      composition: "TraitFeutre-9x16",
      proprietes: {
        graine: GRAINE_FEUTRE,
        fond: "noir",
        mot: "mot-3",
        tailleMotPx: TAILLE_MOT_FEUTRE["9:16"],
        traits: [{ genre: d.genre, zone: ZONES_FEUTRE["9:16"][d.genre], ton: tonDe(d.genre) }],
      },
    });
  });

  it("en 16:9 : l'autre composition, l'autre taille de mot et l'autre hauteur d'entourage", () => {
    const d = seule(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 3)], ratio: "16:9" }));
    expect(d.composition).toBe("TraitFeutre-16x9");
    expect(d.parametres.proprietes.tailleMotPx).toBe(TAILLE_MOT_FEUTRE["16:9"]);
    expect((d.parametres.proprietes.traits as { zone: unknown }[])[0]!.zone).toBe(ZONES_FEUTRE["16:9"][d.genre]);
  });

  it("la clé d'un effet suivi par la chaîne : composition sans mode, file longue, CRF des effets, rien à lire", () => {
    const d = seule(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 3)] }));
    const x = effetFeutreChaine(d, "https://r2.exemple/deposer/cle");
    expect(x).toEqual({
      id: "feutre-3-50",
      statut: "attente",
      essais: 0,
      debutSec: 2,
      finSec: 3,
      lectures: {},
      demande: {
        idRendu: "facecam-v-1-ver-1-effets-feutre-3-50-mp4",
        operation: "composition",
        file: "longue",
        entrees: {},
        sortie: { urlDepot: "https://r2.exemple/deposer/cle", cle: `${PREFIXE}/feutre-3-50.mp4` },
        parametres: { ...d.parametres, crf: CRF_ENVELOPPES },
      },
    });
  });

  it("deux poses de deux mots : deux demandes, deux clés distinctes", () => {
    const r = feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 1), pose(ID_FEUTRE, 6000, 7000, 5)] }));
    expect(r.mode).toBe("plages");
    expect(r.demandes.map((d) => [d.cle, d.motIndex, d.debutSec, d.finSec])).toEqual([
      [`${PREFIXE}/feutre-1-50.mp4`, 1, 2, 3],
      [`${PREFIXE}/feutre-5-150.mp4`, 5, 6, 7],
    ]);
  });

  it("une pose longue : la plage couvre la durée de la pose, à l'image près", () => {
    const d = seule(entree({ poses: [pose(ID_FEUTRE, 2000, 8000, 4)] }));
    expect([d.debutSec, d.finSec]).toEqual([2, 8]);
  });

  it("les plages restent dans les zones permises du montage (0,8 s au début, 1 s à la fin)", () => {
    expect(seule(entree({ poses: [pose(ID_FEUTRE, 0, 2000, 0)] }))).toMatchObject({ debutSec: PREMIER_PERMIS / FPS_ENVELOPPES });
    expect(seule(entree({ poses: [pose(ID_FEUTRE, 10000, 12000, 0)] }))).toMatchObject({ finSec: (DERNIER_PERMIS + 1) / FPS_ENVELOPPES });
  });

  it("une pose rognée qui ne garde aucune image ne donne aucune demande", () => {
    // 0 → 0,79 s : tout est dans les 0,8 premières secondes interdites.
    expect(feutresRythme(entree({ poses: [pose(ID_FEUTRE, 0, 790)] }))).toEqual({ mode: "aucun", demandes: [] });
  });

  it("la clé reste unique et stable quand deux mots sont marqués à la même image", () => {
    const r = feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 1), pose(ID_FEUTRE, 2000, 3000, 2)] }));
    expect(new Set(r.demandes.map((d) => d.cle)).size).toBe(2);
  });
});

/* --- Le genre du trait : la graine fixe, jamais un hasard libre -------------------------------------------------- */

describe("genre du trait", () => {
  it("le genre suit la graine fixe et l'index du mot (règle `aleaGraine`, aucun hasard libre)", () => {
    for (const motIndex of [0, 1, 2, 3, 7]) {
      const d = seule(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, motIndex)] }));
      expect(d.genre, `mot ${motIndex}`).toBe(aleaGraine(GRAINE_FEUTRE, motIndex) < 0.5 ? "entourage" : "soulignement");
    }
  });

  it("les deux genres sortent : le feutre entoure certains mots et en souligne d'autres", () => {
    const genres = new Set(
      Array.from({ length: 30 }, (_, i) => seule(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, i)] })).genre),
    );
    expect([...genres].sort()).toEqual([...GENRES].sort());
  });

  it("une graine donnée est respectée, et deux appels identiques rendent le même résultat", () => {
    const a = feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 6)], graine: 4 }));
    const b = feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 6)], graine: 4 }));
    expect(b).toEqual(a);
    expect(a.demandes[0]!.genre).toBe(aleaGraine(4, 6) < 0.5 ? "entourage" : "soulignement");
    // Une graine illisible (absente, négative, décimale, en texte) retombe sur la graine fixe.
    for (const graine of [undefined, -1, 1.5, Number.NaN, "2027"]) {
      const r = feutresRythme(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 6)], ...(graine !== undefined ? { graine: graine as number } : {}) }));
      expect(r.demandes[0]!.parametres.proprietes.graine, String(graine)).toBe(GRAINE_FEUTRE);
    }
  });
});

/* --- L'objet feutre inscrit : la zone du trait ------------------------------------------------------------------ */

describe("zone du trait : l'objet feutre inscrit la valide", () => {
  it("chaque genre, dans chaque ratio, est accepté par l'objet inscrit (ni visage, ni sous-titres)", () => {
    for (const ratio of RATIOS) {
      for (const genre of GENRES) {
        const zone = ZONES_FEUTRE[ratio][genre];
        expect(verifierZone(zone), `${ratio} · ${genre}`).toBe("ok");
        // La pièce pure de l'objet donne bien un trait : des points, une épaisseur dans les bornes, et fermé ou non.
        const trait = traitFeutre({ genre, graine: GRAINE_FEUTRE, zone });
        expect(trait, `${ratio} · ${genre}`).not.toBeNull();
        expect(trait!.ferme).toBe(genre === "entourage");
        expect(trait!.points.length).toBeGreaterThan(1);
        expect(trait!.epaisseur).toBeGreaterThanOrEqual(2);
        expect(trait!.epaisseur).toBeLessThanOrEqual(10);
      }
    }
  });

  it("la zone posée dans la demande est celle de l'objet inscrit, jamais une zone calculée au hasard", () => {
    for (const ratio of RATIOS) {
      const d = seule(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 3)], ratio }));
      const traits = d.parametres.proprietes.traits as { genre: GenreTraitFeutre; zone: unknown; ton: string }[];
      expect(traits).toHaveLength(1);
      expect(traits[0]!.zone).toEqual(ZONES_FEUTRE[ratio][traits[0]!.genre]);
      expect(traits[0]!.ton).toBe(tonDe(traits[0]!.genre));
    }
  });

  it("le trait marque UN seul mot (un seul trait par demande, comme le descripteur du catalogue)", () => {
    const d = seule(entree({ poses: [pose(ID_FEUTRE, 2000, 3000, 3)] }));
    expect(d.parametres.proprietes.traits as unknown[]).toHaveLength(1);
  });
});

/* --- La chaîne : éteint identique, allumé une demande de plus --------------------------------------------------- */

describe("chaîne des effets : éteint, rien ne change", () => {
  const outils = {
    signer: async (lectures: Record<string, string>, depots: { cle: string; mime: string }[]) => ({
      lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])),
      depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])),
    }),
  };

  /** L'effet spécial du monteur : l'écran se plie à 10 s, 1,1 s (durée type du style), sans raccord à moins de 0,6 s. */
  const PLI = {
    id: "pas-pli",
    type: "autre",
    debutSec: 10,
    finSec: 11,
    origine: "demande",
    ancre: { debutPriseSec: 10, finPriseSec: 11 },
    operation: { type: "transitionEcran", auMot: 40, style: "ecran-plie", dureeSec: null },
  } as unknown as PassageFacecam;

  const motsHorodates = MOTS.map((m, i) => ({ mot: m.mot, debutSec: i * 0.4, finSec: i * 0.4 + 0.3 }));

  const entreeChaine = (o: { poses?: PoseEffet[]; mots?: typeof motsHorodates } = {}): EntreeEffetsChaine => ({
    passages: [PLI],
    gardes: [{ debutSec: 0, finSec: DUREE_SEC }],
    dureeSourceSec: DUREE_SEC,
    source: { largeur: 3840, hauteur: 2160 },
    raccordsSec: [],
    pisteMonteeCle: "facecam/v-1/ver-1/montage.mov",
    prefixe: PREFIXE,
    dureeSec: DUREE_SEC,
    ...(o.poses ? { poses: o.poses } : {}),
    ...(o.mots ? { mots: o.mots } : {}),
  });

  it("sans poses, ou avec une liste vide : la préparation rend exactement la même chose", async () => {
    const sans = await preparerEffetsChaine(entreeChaine(), outils);
    const vide = await preparerEffetsChaine(entreeChaine({ poses: [] }), outils);
    expect(vide).toEqual(sans);
    expect(sans.effets.map((x) => x.id)).toEqual(["pas-pli"]);
  });

  it("des poses sans mot : la préparation rend exactement la même chose (le feutre ne marque rien)", async () => {
    const sans = await preparerEffetsChaine(entreeChaine(), outils);
    const sansMots = await preparerEffetsChaine(entreeChaine({ poses: [pose(ID_FEUTRE, 3000, 4000, 3)] }), outils);
    expect(sansMots).toEqual(sans);
  });

  it("avec une pose et ses mots : une demande de plus, posée en carte plein écran, sans toucher aux effets spéciaux", async () => {
    const sans = await preparerEffetsChaine(entreeChaine(), outils);
    const avec = await preparerEffetsChaine(entreeChaine({ poses: [pose(ID_FEUTRE, 3000, 4000, 3)], mots: motsHorodates }), outils);
    expect(avec.effets.map((x) => x.id)).toEqual(["pas-pli", "feutre-3-75"]);
    const ajoute = avec.effets[1]!;
    expect(ajoute).toMatchObject({ statut: "attente", essais: 0, debutSec: 3, finSec: 4, lectures: {} });
    expect(ajoute.demande).toMatchObject({ operation: "composition", file: "longue", parametres: { composition: "TraitFeutre-9x16", crf: CRF_ENVELOPPES } });
    // L'effet spécial rendu AVANT la fiche ne bouge pas, et la demande neuve se pose comme une carte plein écran.
    expect(avec.effets[0]).toEqual(sans.effets[0]);
    expect(avec.cartesPleinEcran).toEqual([...sans.cartesPleinEcran, { debutSec: 3, finSec: 4, carteCle: `${PREFIXE}/feutre-3-75.mp4` }]);
  });

  it("le ratio demandé change la composition (16:9)", async () => {
    const avec = await preparerEffetsChaine({ ...entreeChaine({ poses: [pose(ID_FEUTRE, 3000, 4000, 3)], mots: motsHorodates }), ratio: "16:9" }, outils);
    expect(avec.effets[1]!.demande.parametres).toMatchObject({ composition: "TraitFeutre-16x9" });
  });
});

/* --- Catalogue, ids de Racine et pureté ------------------------------------------------------------------------ */

describe("descripteur du catalogue et ids de Racine", () => {
  const racine = readFileSync(join(resolve(__dirname, "..", ".."), "studio-rendu", "compositions", "commune", "effets-v4", "Compositions.tsx"), "utf8");

  it("le descripteur `feutre` du catalogue du rythme est un effet de texte en calque, sur un seul mot fort", () => {
    const d = CATALOGUE_EFFETS_RYTHME.find((x) => x.id === ID_FEUTRE);
    expect(d).toBeDefined();
    expect(d).toMatchObject({ famille: "T", portee: "calque", exigeMotFort: true, motsMax: 1 });
    // La brique ne convertit QUE cet id : elle est le pendant du descripteur, pas du catalogue entier.
    expect(COMPOSITION_FEUTRE).toBe("TraitFeutre");
  });

  it("les deux compositions de la fiche existent dans Racine", () => {
    for (const ratio of ["9x16", "16x9"]) expect(racine, `TraitFeutre-${ratio}`).toContain(`id="TraitFeutre-${ratio}"`);
  });

  it("le fichier du module est pur (aucune horloge, aucun hasard, aucun réseau, aucun service)", () => {
    const src = readFileSync(join(resolve(__dirname, "..", ".."), "src", "moteurs", "montage-facecam", "enveloppes-rythme.ts"), "utf8");
    for (const interdit of ["Math.random(", "Date.now(", "new Date(", "fetch(", '"server-only"', '"node:', '"@/services', '"@/fournisseurs/rendu', 'from "./effets-chaine"']) {
      expect(src.includes(interdit), interdit).toBe(false);
    }
  });
});
