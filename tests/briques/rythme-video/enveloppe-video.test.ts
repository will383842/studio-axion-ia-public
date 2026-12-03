/**
 * FICHE 09 — plages à rendre pour les effets qui enveloppent la vidéo (plan des effets V4).
 *
 * Tests directs, à attente exacte : seules les poses de portée « enveloppe-video » ou « plein-cadre » sont gardées
 * (les autres vivent dans le plan) ; conversion ms → images à 25 i/s ; fusion quand l'écart est de MOINS de 3 images ;
 * bornage à la vidéo ; retrait des 0,8 premières secondes et de la dernière seconde (mêmes zones que le zoom gratuit) ;
 * bascule en « entier » au-delà de 60 % ; totalité (aucune entrée ne fait lever) et pureté du fichier.
 *
 * Les plages ne dépendent NI du ratio NI de la résolution (l'API ne reçoit que la cadence et le nombre d'images) :
 * les quatre cas 1080×1920 (9:16) / 1920×1080 (16:9) × courte (≤ 2 s) / longue vérifient que la même géométrie sort
 * des deux côtés et que les effets retenus sont bien validés sur les deux ratios.
 */
import { readFileSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  ECART_FUSION_IMAGES,
  IPS_ENVELOPPE,
  PART_MAX_ENVELOPPE,
  PORTEES_ENVELOPPANTES,
  plagesEnveloppe,
  type EntreeEnveloppe,
  type PlageEnveloppe,
  type PlagesEnveloppe,
} from "@/briques/rythme-video/enveloppe-video";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, PoseEffet } from "@/briques/rythme-video/effets/contrat";

/* --- Fabriques de test ----------------------------------------------------------------------------------------- */

/** Les trois effets enveloppants nommés par la fiche, et deux effets qui vivent DANS le plan. */
const NOIR_BLANC = "noir-blanc-tampon"; // enveloppe-video
const ETAPE = "etape-fond-flou"; // plein-cadre
const FIN_LOGO = "fin-logo-noir"; // plein-cadre
const DANS_LE_PLAN = ["coupe-franche", "mot-emphase", "zoom-impact", "cadre-vertical", "pastille-montante"];

/** Les cinq ids enveloppants du catalogue, dans son ordre. */
const IDS_ENVELOPPANTS = ["plein-ecran-icone", "revelation-logo", NOIR_BLANC, ETAPE, FIN_LOGO];

/** Vidéo de référence des attentes exactes : 10 s, 250 images, à 25 i/s. */
const DUREE_IMAGES = 250;
/** Fenêtre permise : 0,8 s = 20 images au début, 1 s = 25 images à la fin. */
const PREMIER_PERMIS = 20;
const DERNIER_PERMIS = DUREE_IMAGES - 1 - 25;

/** Une pose du distributeur, réduite à ce que la décision lit. */
function pose(effetId: string, debutMs: number, finMs: number): PoseEffet {
  return { effetId, debutMs, finMs, motIndex: 0, zone: "plein" };
}

const enveloppe = (
  poses: readonly PoseEffet[],
  dureeImages: number = DUREE_IMAGES,
  catalogue: readonly DescripteurEffet[] = CATALOGUE_EFFETS_RYTHME,
): PlagesEnveloppe => plagesEnveloppe(poses, catalogue, { ips: 25, dureeImages });

const plage = (debut: number, fin: number, effetId: string): PlageEnveloppe => ({ debut, fin, effetId });

/* --- Le catalogue : quelles portées enveloppent la vidéo ------------------------------------------------------- */

describe("portées qui enveloppent la vidéo", () => {
  it("« enveloppe-video » et « plein-cadre » sont les deux portées retenues", () => {
    expect([...PORTEES_ENVELOPPANTES]).toEqual(["enveloppe-video", "plein-cadre"]);
  });

  it("le catalogue du rythme en compte cinq : plein-ecran-icone, revelation-logo, noir-blanc-tampon, etape-fond-flou, fin-logo-noir", () => {
    const ids = CATALOGUE_EFFETS_RYTHME.filter((effet) => PORTEES_ENVELOPPANTES.includes(effet.portee)).map((effet) => effet.id);
    expect(ids).toEqual(IDS_ENVELOPPANTS);
  });

  it("les cinq effets enveloppants acceptent 1080×1920 (9:16) ET 1920×1080 (16:9)", () => {
    for (const id of IDS_ENVELOPPANTS) {
      const effet = CATALOGUE_EFFETS_RYTHME.find((e) => e.id === id) as DescripteurEffet;
      expect(effet.ratios, id).toContain("9:16");
      expect(effet.ratios, id).toContain("16:9");
    }
  });
});

/* --- Aucune pose ----------------------------------------------------------------------------------------------- */

describe("aucune pose : rien à rendre", () => {
  it("liste vide", () => {
    expect(enveloppe([])).toEqual({ mode: "aucun", plages: [] });
  });

  it("poses de portées qui vivent dans le plan (coupe, calque, caméra)", () => {
    for (const id of DANS_LE_PLAN) expect(enveloppe([pose(id, 4000, 6000)]), id).toEqual({ mode: "aucun", plages: [] });
  });

  it("effet inconnu du catalogue", () => {
    expect(enveloppe([pose("n-existe-pas", 4000, 6000)])).toEqual({ mode: "aucun", plages: [] });
  });

  it("catalogue vide ou sans portée enveloppante", () => {
    expect(enveloppe([pose(NOIR_BLANC, 4000, 6000)], DUREE_IMAGES, [])).toEqual({ mode: "aucun", plages: [] });
    const dansLePlan = CATALOGUE_EFFETS_RYTHME.filter((effet) => !PORTEES_ENVELOPPANTES.includes(effet.portee));
    expect(enveloppe([pose(NOIR_BLANC, 4000, 6000)], DUREE_IMAGES, dansLePlan)).toEqual({ mode: "aucun", plages: [] });
  });

  it("durée nulle ou négative", () => {
    for (const dureeImages of [0, -1, -250]) {
      expect(enveloppe([pose(NOIR_BLANC, 0, 6000)], dureeImages), String(dureeImages)).toEqual({ mode: "aucun", plages: [] });
    }
  });

  it("pose vide ou inversée (fin ≤ début)", () => {
    expect(enveloppe([pose(NOIR_BLANC, 4000, 4000)])).toEqual({ mode: "aucun", plages: [] });
    expect(enveloppe([pose(NOIR_BLANC, 6000, 4000)])).toEqual({ mode: "aucun", plages: [] });
  });
});

/* --- Une pose -------------------------------------------------------------------------------------------------- */

describe("une pose : une plage, aux images exactes", () => {
  it("4 s → 6 s couvre les images 100 à 149", () => {
    expect(enveloppe([pose(NOIR_BLANC, 4000, 6000)])).toEqual({ mode: "plages", plages: [plage(100, 149, NOIR_BLANC)] });
  });

  it("1 s → 3 s couvre les images 25 à 74 (plein-cadre)", () => {
    expect(enveloppe([pose(ETAPE, 1000, 3000)])).toEqual({ mode: "plages", plages: [plage(25, 74, ETAPE)] });
  });

  it("une pose de 1 ms couvre une seule image", () => {
    expect(enveloppe([pose(FIN_LOGO, 4000, 4001)])).toEqual({ mode: "plages", plages: [plage(100, 100, FIN_LOGO)] });
  });

  it("une image vaut 40 ms : 4 040 ms commence à l'image 101", () => {
    expect(enveloppe([pose(NOIR_BLANC, 4040, 6040)])).toEqual({ mode: "plages", plages: [plage(101, 150, NOIR_BLANC)] });
  });

  it("le total des images couvertes est fin − début + 1", () => {
    const plages = enveloppe([pose(NOIR_BLANC, 4000, 6000)]).plages;
    const unique = plages[0] as PlageEnveloppe;
    expect(plages).toEqual([plage(100, 149, NOIR_BLANC)]);
    expect(unique.fin - unique.debut + 1).toBe(50);
  });

  it("l'effetId rendu est celui de la pose", () => {
    for (const id of [NOIR_BLANC, ETAPE, FIN_LOGO]) {
      expect(enveloppe([pose(id, 4000, 6000)]).plages[0]?.effetId, id).toBe(id);
    }
  });
});

/* --- Poses chevauchantes --------------------------------------------------------------------------------------- */

describe("poses chevauchantes : une seule plage", () => {
  it("4-6 s et 5-8 s donnent 100 à 199", () => {
    expect(enveloppe([pose(NOIR_BLANC, 4000, 6000), pose(FIN_LOGO, 5000, 8000)])).toEqual({
      mode: "plages",
      plages: [plage(100, 199, NOIR_BLANC)],
    });
  });

  it("la plage porte le nom de la pose qui commence le plus tôt", () => {
    const decision = enveloppe([pose(FIN_LOGO, 5000, 8000), pose(NOIR_BLANC, 4000, 6000)]);
    expect(decision.plages).toEqual([plage(100, 199, NOIR_BLANC)]);
  });

  it("une pose contenue dans une autre ne change rien", () => {
    expect(enveloppe([pose(NOIR_BLANC, 4000, 8000), pose(ETAPE, 5000, 6000)])).toEqual({
      mode: "plages",
      plages: [plage(100, 199, NOIR_BLANC)],
    });
  });

  it("deux poses identiques ne font qu'une plage", () => {
    expect(enveloppe([pose(NOIR_BLANC, 4000, 6000), pose(NOIR_BLANC, 4000, 6000)])).toEqual({
      mode: "plages",
      plages: [plage(100, 149, NOIR_BLANC)],
    });
  });

  it("trois poses en chaîne font une plage de 100 à 224 (bornée à la dernière seconde permise)", () => {
    expect(enveloppe([pose(NOIR_BLANC, 4000, 6000), pose(ETAPE, 5500, 8000), pose(FIN_LOGO, 7500, 12000)])).toEqual({
      mode: "plages",
      plages: [plage(100, 224, NOIR_BLANC)],
    });
  });
});

/* --- Poses collées : l'écart de 3 images ----------------------------------------------------------------------- */

describe("poses collées : fusion tant que l'écart est de moins de 3 images", () => {
  it("l'écart de fusion vaut 3 images", () => {
    expect(ECART_FUSION_IMAGES).toBe(3);
  });

  /** Première pose : images 100 à 149 (4 000 ms → 6 000 ms). */
  const PREMIERE = pose(NOIR_BLANC, 4000, 6000);

  it("écart de 0 image (6 000 ms) : fusion", () => {
    expect(enveloppe([PREMIERE, pose(ETAPE, 6000, 8000)])).toEqual({ mode: "plages", plages: [plage(100, 199, NOIR_BLANC)] });
  });

  it("écart de 1 image (6 040 ms) : fusion", () => {
    expect(enveloppe([PREMIERE, pose(ETAPE, 6040, 8000)])).toEqual({ mode: "plages", plages: [plage(100, 199, NOIR_BLANC)] });
  });

  it("écart de 2 images (6 080 ms) : fusion", () => {
    expect(enveloppe([PREMIERE, pose(ETAPE, 6080, 8000)])).toEqual({ mode: "plages", plages: [plage(100, 199, NOIR_BLANC)] });
  });

  it("écart de 3 images (6 120 ms) : deux plages", () => {
    expect(enveloppe([PREMIERE, pose(ETAPE, 6120, 8000)])).toEqual({
      mode: "plages",
      plages: [plage(100, 149, NOIR_BLANC), plage(153, 199, ETAPE)],
    });
  });

  it("écart de 10 images (6 400 ms) : deux plages", () => {
    expect(enveloppe([PREMIERE, pose(ETAPE, 6400, 8000)])).toEqual({
      mode: "plages",
      plages: [plage(100, 149, NOIR_BLANC), plage(160, 199, ETAPE)],
    });
  });

  it("les plages rendues sont triées et séparées d'au moins 3 images", () => {
    const decision = enveloppe([pose(ETAPE, 6400, 8000), PREMIERE, pose(FIN_LOGO, 5000, 9000), pose(ETAPE, 400, 1000)]);
    for (let i = 1; i < decision.plages.length; i++) {
      const avant = decision.plages[i - 1] as PlageEnveloppe;
      const apres = decision.plages[i] as PlageEnveloppe;
      expect(apres.debut).toBeGreaterThan(avant.debut);
      expect(apres.debut - avant.fin - 1).toBeGreaterThanOrEqual(ECART_FUSION_IMAGES);
    }
  });
});

/* --- Début et fin interdits ------------------------------------------------------------------------------------ */

describe("les 0,8 premières secondes et la dernière seconde sont retirées", () => {
  it("la fenêtre permise va de l'image 20 à l'image 74 sur une vidéo de 100 images", () => {
    expect(enveloppe([pose(NOIR_BLANC, 800, 3000)], 100)).toEqual({ mode: "plages", plages: [plage(20, 74, NOIR_BLANC)] });
    expect(PREMIER_PERMIS).toBe(20);
    expect(DERNIER_PERMIS).toBe(224);
  });

  it("0 → 4 s est rogné à 20 → 99", () => {
    expect(enveloppe([pose(NOIR_BLANC, 0, 4000)])).toEqual({ mode: "plages", plages: [plage(20, 99, NOIR_BLANC)] });
  });

  it("0 → 2 s est rogné à 20 → 49", () => {
    expect(enveloppe([pose(ETAPE, 0, 2000)])).toEqual({ mode: "plages", plages: [plage(20, 49, ETAPE)] });
  });

  it("une pose qui commence exactement à 800 ms est gardée telle quelle", () => {
    expect(enveloppe([pose(NOIR_BLANC, 800, 1200)])).toEqual({ mode: "plages", plages: [plage(20, 29, NOIR_BLANC)] });
  });

  it("une pose entièrement dans le début interdit (0 → 600 ms) disparaît", () => {
    expect(enveloppe([pose(NOIR_BLANC, 0, 600)])).toEqual({ mode: "aucun", plages: [] });
    expect(enveloppe([pose(NOIR_BLANC, 0, 800)])).toEqual({ mode: "aucun", plages: [] });
  });

  it("8 → 10 s est rogné à 200 → 224 (dernière seconde retirée)", () => {
    expect(enveloppe([pose(NOIR_BLANC, 8000, 10000)])).toEqual({ mode: "plages", plages: [plage(200, 224, NOIR_BLANC)] });
  });

  it("une pose entièrement dans la dernière seconde (9 → 10 s) disparaît", () => {
    expect(enveloppe([pose(NOIR_BLANC, 9000, 10000)])).toEqual({ mode: "aucun", plages: [] });
  });

  it("vidéo trop courte : moins de 1,8 s, tout est interdit", () => {
    for (const dureeImages of [1, 25, 44, 45]) {
      expect(enveloppe([pose(NOIR_BLANC, 0, 2000)], dureeImages), String(dureeImages)).toEqual({ mode: "aucun", plages: [] });
    }
    // 46 images = 1,84 s : la fenêtre permise fait une image (20 → 20).
    expect(enveloppe([pose(NOIR_BLANC, 0, 2000)], 46)).toEqual({ mode: "plages", plages: [plage(20, 20, NOIR_BLANC)] });
  });

  it("la fusion précède le rognage : la plage rognée garde le nom de la pose la plus tôt", () => {
    // 0 → 720 ms = images 0 à 17 ; 800 → 1 200 ms = images 20 à 29 : écart de 2 images, donc fusion, puis rognage.
    expect(enveloppe([pose(FIN_LOGO, 0, 720), pose(NOIR_BLANC, 800, 1200)])).toEqual({
      mode: "plages",
      plages: [plage(20, 29, FIN_LOGO)],
    });
  });
});

/* --- Bornage à la vidéo ---------------------------------------------------------------------------------------- */

describe("tout est borné à la vidéo", () => {
  it("une pose qui déborde la fin de la vidéo est ramenée à la dernière image permise", () => {
    expect(enveloppe([pose(NOIR_BLANC, 7000, 12000)])).toEqual({ mode: "plages", plages: [plage(175, 224, NOIR_BLANC)] });
  });

  it("une pose qui commence avant la vidéo est ramenée à la première image permise", () => {
    expect(enveloppe([pose(NOIR_BLANC, -4000, 4000)])).toEqual({ mode: "plages", plages: [plage(20, 99, NOIR_BLANC)] });
  });

  it("une pose entièrement après la vidéo disparaît", () => {
    expect(enveloppe([pose(NOIR_BLANC, 12000, 14000)])).toEqual({ mode: "aucun", plages: [] });
  });

  it("toute plage rendue tient dans la fenêtre permise", () => {
    const poses = [pose(NOIR_BLANC, -1000, 2000), pose(ETAPE, 4000, 6000), pose(FIN_LOGO, 7000, 30000)];
    const decision = enveloppe(poses);
    expect(decision.plages.length).toBeGreaterThan(0);
    for (const p of decision.plages) {
      expect(p.debut).toBeGreaterThanOrEqual(PREMIER_PERMIS);
      expect(p.fin).toBeLessThanOrEqual(DERNIER_PERMIS);
      expect(p.fin).toBeGreaterThanOrEqual(p.debut);
    }
  });
});

/* --- 60 % ------------------------------------------------------------------------------------------------------ */

describe("plus de 60 % de la vidéo : mieux vaut tout rendre", () => {
  /** 60 % de 250 images = 150 images. */
  const SEUIL = PART_MAX_ENVELOPPE * DUREE_IMAGES;

  it("le seuil est de 60 %", () => {
    expect(PART_MAX_ENVELOPPE).toBe(0.6);
    expect(SEUIL).toBe(150);
  });

  it("exactement 60 % (images 20 à 169) reste « plages »", () => {
    const decision = enveloppe([pose(NOIR_BLANC, 800, 6800)]);
    expect(decision.mode).toBe("plages");
    expect(decision.plages).toEqual([plage(20, 169, NOIR_BLANC)]);
  });

  it("une image de plus (20 à 170) bascule en « entier »", () => {
    expect(enveloppe([pose(NOIR_BLANC, 800, 6840)])).toEqual({ mode: "entier", plages: [] });
  });

  it("deux poses dont la somme dépasse 60 % basculent en « entier »", () => {
    const poses = [pose(NOIR_BLANC, 800, 6800), pose(FIN_LOGO, 7000, 7200)];
    expect(enveloppe(poses)).toEqual({ mode: "entier", plages: [] });
  });

  it("le seuil se juge après rognage : une pose sur toute la vidéo fait 205 images, donc « entier »", () => {
    expect(enveloppe([pose(NOIR_BLANC, 0, 10000)])).toEqual({ mode: "entier", plages: [] });
  });

  it("« entier » ne rend jamais de plages", () => {
    const decision = enveloppe([pose(NOIR_BLANC, 0, 10000)]);
    expect(decision.mode).toBe("entier");
    expect(decision.plages).toEqual([]);
  });

  it("une courte plage reste « plages »", () => {
    expect(enveloppe([pose(NOIR_BLANC, 4000, 4400)])).toEqual({ mode: "plages", plages: [plage(100, 109, NOIR_BLANC)] });
  });
});

/* --- 9:16 et 16:9, courte et longue ---------------------------------------------------------------------------- */

describe("1080×1920 (9:16) et 1920×1080 (16:9), durée courte (≤ 2 s) et longue", () => {
  const CAS = [
    { nom: "1080×1920 (9:16) · courte (2 s)", ratio: "9:16", largeur: 1080, hauteur: 1920, dureeImages: 50, attendu: [plage(20, 24, NOIR_BLANC)] },
    { nom: "1920×1080 (16:9) · courte (2 s)", ratio: "16:9", largeur: 1920, hauteur: 1080, dureeImages: 50, attendu: [plage(20, 24, NOIR_BLANC)] },
    { nom: "1080×1920 (9:16) · longue (60 s)", ratio: "9:16", largeur: 1080, hauteur: 1920, dureeImages: 1500, attendu: [plage(20, 29, NOIR_BLANC)] },
    { nom: "1920×1080 (16:9) · longue (60 s)", ratio: "16:9", largeur: 1920, hauteur: 1080, dureeImages: 1500, attendu: [plage(20, 29, NOIR_BLANC)] },
  ] as const;

  for (const cas of CAS) {
    it(`${cas.nom} : même géométrie de plages`, () => {
      expect(cas.largeur / cas.hauteur).toBeCloseTo(cas.ratio === "9:16" ? 9 / 16 : 16 / 9, 3);
      const decision = enveloppe([pose(NOIR_BLANC, 800, 1200)], cas.dureeImages);
      expect(decision.mode).toBe("plages");
      expect(decision.plages).toEqual([...cas.attendu]);
      for (const p of decision.plages) {
        expect(p.debut).toBeGreaterThanOrEqual(PREMIER_PERMIS);
        expect(p.fin).toBeLessThanOrEqual(cas.dureeImages - 1 - 25);
      }
    });
  }

  it("à durée égale, 9:16 et 16:9 rendent la même décision (aucun paramètre de ratio ni de résolution)", () => {
    const parDuree = new Map<number, PlageEnveloppe[][]>();
    for (const cas of CAS) {
      const plages = enveloppe([pose(NOIR_BLANC, 800, 1200), pose(ETAPE, 4000, 5000)], cas.dureeImages).plages;
      parDuree.set(cas.dureeImages, [...(parDuree.get(cas.dureeImages) ?? []), plages]);
    }
    for (const [dureeImages, vues] of parDuree) {
      expect(vues, String(dureeImages)).toHaveLength(2);
      expect(vues[0], String(dureeImages)).toEqual(vues[1]);
    }
  });

  it("les trois effets enveloppants nommés par la fiche sortent dans les quatre cas", () => {
    for (const cas of CAS) {
      for (const id of [NOIR_BLANC, ETAPE, FIN_LOGO]) {
        const decision = enveloppe([pose(id, 800, 1200)], cas.dureeImages);
        expect(decision.mode, `${cas.nom} · ${id}`).toBe("plages");
        expect(decision.plages[0]?.effetId, `${cas.nom} · ${id}`).toBe(id);
      }
    }
  });
});

/* --- Totalité et pureté ---------------------------------------------------------------------------------------- */

describe("fonction totale : aucune entrée ne fait lever", () => {
  const POSES_ILLISIBLES: unknown[] = [
    undefined,
    null,
    "poses",
    42,
    true,
    {},
    [],
    [null],
    [undefined],
    [42],
    ["pose"],
    [{}],
    [{ effetId: NOIR_BLANC }],
    [{ effetId: NOIR_BLANC, debutMs: Number.NaN, finMs: 2000 }],
    [{ effetId: NOIR_BLANC, debutMs: 0, finMs: Number.POSITIVE_INFINITY }],
    [{ effetId: NOIR_BLANC, debutMs: "0", finMs: "2000" }],
    [{ effetId: 42, debutMs: 0, finMs: 2000 }],
    [{ effetId: NOIR_BLANC, debutMs: 6000, finMs: 4000 }],
  ];

  const CATALOGUES_ILLISIBLES: unknown[] = [
    undefined,
    null,
    "catalogue",
    42,
    {},
    [],
    [null],
    [{}],
    [{ id: "x" }],
    [{ id: 1, portee: "plein-cadre" }],
    [{ id: "x", portee: "calque" }],
    [{ id: "", portee: "plein-cadre" }],
    [{ id: "x", portee: "enveloppe-video!" }],
    [{ id: NOIR_BLANC }],
  ];

  const ENTREES_ILLISIBLES: unknown[] = [
    undefined,
    null,
    {},
    { ips: 25 },
    { dureeImages: 0 },
    { dureeImages: -5 },
    { dureeImages: Number.NaN },
    { dureeImages: Number.POSITIVE_INFINITY },
    { dureeImages: "250" },
    { ips: 25, dureeImages: 0 },
  ];

  it("poses illisibles : toujours « aucun », jamais d'exception", () => {
    for (const poses of POSES_ILLISIBLES) {
      const decision = plagesEnveloppe(poses as never, CATALOGUE_EFFETS_RYTHME, { ips: 25, dureeImages: DUREE_IMAGES });
      expect(["aucun", "plages", "entier"]).toContain(decision.mode);
      expect(Array.isArray(decision.plages)).toBe(true);
      expect(decision.mode).toBe("aucun");
    }
  });

  it("catalogues illisibles : aucune pose ne passe", () => {
    for (const catalogue of CATALOGUES_ILLISIBLES) {
      const decision = plagesEnveloppe([pose(NOIR_BLANC, 4000, 6000)], catalogue as never, { ips: 25, dureeImages: DUREE_IMAGES });
      expect(decision.mode).toBe("aucun");
      expect(decision.plages).toEqual([]);
    }
  });

  it("entrées illisibles : « aucun »", () => {
    for (const entree of ENTREES_ILLISIBLES) {
      const decision = plagesEnveloppe([pose(NOIR_BLANC, 4000, 6000)], CATALOGUE_EFFETS_RYTHME, entree as never);
      expect(decision.mode).toBe("aucun");
      expect(decision.plages).toEqual([]);
    }
  });

  it("cadence illisible : retour à 25 i/s", () => {
    const attendu = enveloppe([pose(NOIR_BLANC, 4000, 6000)]);
    for (const ips of [0, -25, Number.NaN, Number.POSITIVE_INFINITY, "25", undefined]) {
      const decision = plagesEnveloppe([pose(NOIR_BLANC, 4000, 6000)], CATALOGUE_EFFETS_RYTHME, { ips, dureeImages: DUREE_IMAGES } as never);
      expect(decision, String(ips)).toEqual(attendu);
    }
    expect(IPS_ENVELOPPE).toBe(25);
  });

  it("déterministe : deux appels identiques rendent la même décision", () => {
    const poses = [pose(NOIR_BLANC, 4000, 6000), pose(ETAPE, 5000, 8000)];
    expect(enveloppe(poses)).toEqual(enveloppe(poses));
  });

  it("les poses reçues ne sont jamais modifiées", () => {
    const poses = [pose(NOIR_BLANC, 0, 4000), pose(ETAPE, 5000, 8000)];
    const avant = JSON.stringify(poses);
    enveloppe(poses);
    enveloppe(poses, 50);
    expect(JSON.stringify(poses)).toBe(avant);
  });
});

describe("enveloppe-video — forme et pureté", () => {
  it("la décision a exactement la forme annoncée", () => {
    expectTypeOf<PlagesEnveloppe["mode"]>().toEqualTypeOf<"aucun" | "plages" | "entier">();
    expectTypeOf<PlageEnveloppe>().toEqualTypeOf<{ debut: number; fin: number; effetId: string }>();
    expectTypeOf(plagesEnveloppe).returns.toEqualTypeOf<PlagesEnveloppe>();
    expectTypeOf(plagesEnveloppe).toBeCallableWith([], CATALOGUE_EFFETS_RYTHME, { ips: 25, dureeImages: DUREE_IMAGES });
    expectTypeOf<EntreeEnveloppe>().toEqualTypeOf<{ ips: 25; dureeImages: number }>();
  });

  const source = readFileSync(new URL("../../../src/briques/rythme-video/enveloppe-video.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun Math.random", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:/);
  });

  it("aucun import relatif : les alias `@/` sont seuls employés", () => {
    const imports = source.match(/^import .*$/gm) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const ligne of imports) expect(ligne).not.toMatch(/from "\./);
  });

  it("les zones interdites viennent du zoom gratuit", () => {
    expect(source).toMatch(/DEBUT_INTERDIT_SEC/);
    expect(source).toMatch(/FIN_INTERDITE_SEC/);
  });
});
