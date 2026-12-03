/**
 * FICHE 30 — effets qui enveloppent la vidéo : des poses du rythme aux demandes de rendu par plages.
 *
 * ÉTEINT (aucune pose : le réglage `rythmeVideo.facecam` est éteint par défaut) : aucune demande, et
 * `preparerEffetsChaine` rend EXACTEMENT ce qu'il rendait avant la fiche. ALLUMÉ : une pose → une demande, une
 * composition par effet (`<Nom>-9x16` / `<Nom>-16x9`), la vidéo source MUETTE passée en `src`, jamais deux effets sur
 * la même plage (l'effet spécial du monteur gagne). Chaque effet est vérifié en 1080×1920 (9:16) ET 1920×1080 (16:9),
 * sur une plage courte (≤ 2 s) et longue.
 *
 * Les tests sont directs (aucun dépôt, aucun service) ; les ids de composition sont confrontés au fichier de Racine,
 * et le fichier du module est relu pour sa pureté.
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Intervalle } from "@/briques/coupes";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { PORTEES_ENVELOPPANTES } from "@/briques/rythme-video/enveloppe-video";
import { DEBUT_INTERDIT_SEC, FIN_INTERDITE_SEC } from "@/briques/zoom-gratuit/regles";
import type { PassageFacecam } from "@/domaine/facecam";
import {
  CARTES_EVENTAIL,
  CRF_ENVELOPPES,
  EFFETS_ENVELOPPANTS,
  ENTREE_SOURCE,
  FPS_ENVELOPPES,
  HAUTEURS_ENVELOPPES,
  LARGEURS_ENVELOPPES,
  effetEnveloppant,
  effetEnveloppeChaine,
  enveloppesRythme,
  type EntreeEnveloppesRythme,
} from "@/moteurs/montage-facecam/enveloppes-rythme";
import { preparerEffetsChaine, type EntreeEffetsChaine } from "@/moteurs/montage-facecam/effets-chaine";

/* --- Fabriques de test ----------------------------------------------------------------------------------------- */

/** Les quatre effets de la fiche : l'éventail, le téléphone, le cadre (la source en `src`) et le plein cadre. */
const ENVELOPPANTS = ["eventail-cartes", "telephone-3d", "cadre-vertical", "fin-logo-noir"] as const;
/** Des effets qui vivent DANS le plan : aucune demande d'enveloppe. */
const DANS_LE_PLAN = ["coupe-franche", "mot-emphase", "zoom-impact", "pastille-montante"];

const RATIOS: readonly RatioEffet[] = ["9:16", "16:9"];

/** Vidéo de référence : 12 s, 300 images, zones interdites 20 premières images et 25 dernières. */
const DUREE_SEC = 12;
const DUREE_IMAGES = DUREE_SEC * FPS_ENVELOPPES;
const PREMIER_PERMIS = Math.round(DEBUT_INTERDIT_SEC * FPS_ENVELOPPES);
const DERNIER_PERMIS = DUREE_IMAGES - 1 - Math.round(FIN_INTERDITE_SEC * FPS_ENVELOPPES);

const PREFIXE = "facecam/v-1/ver-1/effets";
const SOURCE_CLE = "facecam/v-1/ver-1/montage.mov";

/** Une pose du distributeur, réduite à ce que la conversion lit. */
function pose(effetId: string, debutMs: number, finMs: number): PoseEffet {
  return { effetId, debutMs, finMs, motIndex: 0, zone: "plein" };
}

/** L'entrée de la conversion, surchargée au besoin. */
function entree(o: Partial<EntreeEnveloppesRythme> = {}): EntreeEnveloppesRythme {
  return { poses: [], ratio: "9:16", dureeSec: DUREE_SEC, prefixe: PREFIXE, sourceCle: SOURCE_CLE, occupees: [], ...o };
}

/** L'unique demande attendue (le cas le plus courant : une pose, une plage). */
const seule = (e: EntreeEnveloppesRythme) => {
  const r = enveloppesRythme(e);
  expect(r.demandes).toHaveLength(1);
  return r.demandes[0]!;
};

/* --- Éteint : rien n'est demandé ------------------------------------------------------------------------------- */

describe("éteint : aucune demande", () => {
  it("sans pose (le défaut du réglage), sans durée ou sur un ratio sans composition", () => {
    expect(enveloppesRythme(entree())).toEqual({ mode: "aucun", demandes: [] });
    expect(enveloppesRythme(entree({ poses: [pose("eventail-cartes", 2000, 3000)], ratio: "4:5" }))).toEqual({ mode: "aucun", demandes: [] });
    expect(enveloppesRythme(entree({ poses: [pose("eventail-cartes", 2000, 3000)], dureeSec: 0 }))).toEqual({ mode: "aucun", demandes: [] });
  });

  it("les poses d'effets qui vivent dans le plan ne demandent rien", () => {
    for (const id of DANS_LE_PLAN) expect(enveloppesRythme(entree({ poses: [pose(id, 2000, 3000)] })), id).toEqual({ mode: "aucun", demandes: [] });
  });

  it("une entrée illisible ne fait jamais lever (poses absentes, nulles, horaires en texte)", () => {
    expect(enveloppesRythme({ poses: undefined, ratio: undefined, dureeSec: Number.NaN, prefixe: "", sourceCle: "" })).toEqual({ mode: "aucun", demandes: [] });
    const bancal = [null, {}, { effetId: "eventail-cartes" }, { effetId: "eventail-cartes", debutMs: "2", finMs: "3" }, pose("eventail-cartes", 3000, 2000)] as unknown as PoseEffet[];
    expect(enveloppesRythme(entree({ poses: bancal }))).toEqual({ mode: "aucun", demandes: [] });
  });

  it("les poses reçues ne sont jamais modifiées", () => {
    const poses = [pose("cadre-vertical", 2000, 3000)];
    const copie = JSON.parse(JSON.stringify(poses)) as PoseEffet[];
    enveloppesRythme(entree({ poses }));
    expect(poses).toEqual(copie);
  });
});

/* --- Une pose → une demande ------------------------------------------------------------------------------------ */

describe("une pose → une demande", () => {
  it("l'éventail : composition 9:16, trois cartes sur la vidéo source muette, la plage en images", () => {
    const d = seule(entree({ poses: [pose("eventail-cartes", 2000, 3000)] }));
    expect(d).toEqual({
      effetId: "eventail-cartes",
      composition: "EventailCartes-9x16",
      cle: `${PREFIXE}/enveloppe-eventail-cartes-50.mp4`,
      debutSec: 2,
      finSec: 3,
      entrees: { [ENTREE_SOURCE]: SOURCE_CLE },
      parametres: {
        composition: "EventailCartes-9x16",
        proprietes: {
          sources: [
            { src: `entree:${ENTREE_SOURCE}`, debutImage: 50 },
            { src: `entree:${ENTREE_SOURCE}`, debutImage: 50 },
            { src: `entree:${ENTREE_SOURCE}`, debutImage: 50 },
          ],
          debut: 0,
          fond: "noir",
        },
      },
    });
  });

  it("le téléphone et le cadre : une seule adresse, l'image de la plage en début de lecture", () => {
    expect(seule(entree({ poses: [pose("telephone-3d", 2000, 3000)] })).parametres.proprietes).toEqual({ src: `entree:${ENTREE_SOURCE}`, debutImage: 50, mode: "incline", n: 1, debut: 0 });
    expect(seule(entree({ poses: [pose("cadre-vertical", 2000, 3000)] })).parametres.proprietes).toEqual({ src: `entree:${ENTREE_SOURCE}`, debutImage: 50 });
  });

  it("le plein cadre (fin-logo-noir) : aucune source lue, la durée de la plage en millisecondes", () => {
    const d = seule(entree({ poses: [pose("fin-logo-noir", 2000, 3000)] }));
    expect(d.composition).toBe("FinLogoNoir-9x16");
    expect(d.entrees).toEqual({});
    expect(d.parametres.proprietes).toEqual({ largeur: 1080, hauteur: 1920, dureeMs: 1000, fps: FPS_ENVELOPPES });
  });

  it("deux poses du même effet : deux demandes, deux clés distinctes (une composition par effet)", () => {
    const r = enveloppesRythme(entree({ poses: [pose("cadre-vertical", 2000, 3000), pose("cadre-vertical", 6000, 7000)] }));
    expect(r.demandes.map((d) => [d.cle, d.debutSec, d.finSec])).toEqual([
      [`${PREFIXE}/enveloppe-cadre-vertical-50.mp4`, 2, 3],
      [`${PREFIXE}/enveloppe-cadre-vertical-150.mp4`, 6, 7],
    ]);
  });

  it("la clé d'un effet suivi par la chaîne : composition sans mode, file longue, CRF des effets, source en lecture", () => {
    const d = seule(entree({ poses: [pose("telephone-3d", 2000, 3000)] }));
    const x = effetEnveloppeChaine(d, "https://r2.exemple/deposer/cle");
    expect(x).toEqual({
      id: "enveloppe-telephone-3d-50",
      statut: "attente",
      essais: 0,
      debutSec: 2,
      finSec: 3,
      lectures: { [ENTREE_SOURCE]: SOURCE_CLE },
      demande: {
        idRendu: "facecam-v-1-ver-1-effets-enveloppe-telephone-3d-50-mp4",
        operation: "composition",
        file: "longue",
        entrees: {},
        sortie: { urlDepot: "https://r2.exemple/deposer/cle", cle: `${PREFIXE}/enveloppe-telephone-3d-50.mp4` },
        parametres: { composition: "TelephoneTroisD-9x16", proprietes: { src: `entree:${ENTREE_SOURCE}`, debutImage: 50, mode: "incline", n: 1, debut: 0 }, crf: CRF_ENVELOPPES },
      },
    });
  });
});

/* --- Jamais deux effets sur la même plage ---------------------------------------------------------------------- */

describe("conflit avec un effet spécial du monteur : l'effet spécial gagne", () => {
  const POSE = pose("eventail-cartes", 2000, 3000); // plage [50 ; 74], soit 2 s → 3 s

  it("sans plage occupée, la demande couvre toute la plage", () => {
    expect(seule(entree({ poses: [POSE] }))).toMatchObject({ debutSec: 2, finSec: 3 });
  });

  it("une plage occupée au milieu : la plus longue partie libre est gardée", () => {
    const occupees: Intervalle[] = [{ debutSec: 2.4, finSec: 3 }];
    expect(seule(entree({ poses: [POSE], occupees }))).toMatchObject({ debutSec: 2, finSec: 2.4, cle: `${PREFIXE}/enveloppe-eventail-cartes-50.mp4` });
  });

  it("deux plages occupées : la plus longue partie libre, à l'image près", () => {
    const occupees: Intervalle[] = [
      { debutSec: 2.1, finSec: 2.2 },
      { debutSec: 2.6, finSec: 2.7 },
    ];
    expect(seule(entree({ poses: [POSE], occupees }))).toMatchObject({ debutSec: 2.2, finSec: 2.6 });
  });

  it("une plage entièrement occupée ne donne aucune demande", () => {
    expect(enveloppesRythme(entree({ poses: [POSE], occupees: [{ debutSec: 1, finSec: 5 }] }))).toEqual({ mode: "aucun", demandes: [] });
  });

  it("une plage occupée qui touche juste la plage ne la rogne pas", () => {
    expect(seule(entree({ poses: [POSE], occupees: [{ debutSec: 1, finSec: 2 }] }))).toMatchObject({ debutSec: 2, finSec: 3 });
  });
});

/* --- Les quatre cas : 9:16 / 16:9 × courte (≤ 2 s) / longue ---------------------------------------------------- */

describe("chaque effet, en 1080×1920 (9:16) et 1920×1080 (16:9), plage courte (≤ 2 s) et longue", () => {
  /** Courte : 2 s → 3,2 s (1,2 s) ; longue : 2 s → 8 s (6 s). */
  const PLAGES = [
    { nom: "courte", debutMs: 2000, finMs: 3200, debutSec: 2, finSec: 3.2, dureeImages: 30 },
    { nom: "longue", debutMs: 2000, finMs: 8000, debutSec: 2, finSec: 8, dureeImages: 150 },
  ];

  for (const effet of ENVELOPPANTS) {
    for (const ratio of RATIOS) {
      for (const plage of PLAGES) {
        it(`${effet} · ${ratio} · plage ${plage.nom}`, () => {
          const d = seule(entree({ poses: [pose(effet, plage.debutMs, plage.finMs)], ratio }));
          const nom = EFFETS_ENVELOPPANTS.find((e) => e.id === effet)!.nom;
          expect(d.effetId).toBe(effet);
          expect(d.composition).toBe(`${nom}-${ratio.replace(":", "x")}`);
          expect(d.debutSec).toBe(plage.debutSec);
          expect(d.finSec).toBe(plage.finSec);
          // La source n'est là que pour les effets qui la lisent, et toujours muette (aucune piste sonore demandée).
          const lit = EFFETS_ENVELOPPANTS.find((e) => e.id === effet)!.litSource;
          expect(d.entrees).toEqual(lit ? { [ENTREE_SOURCE]: SOURCE_CLE } : {});
          expect(JSON.stringify(d.parametres)).not.toMatch(/audio|son|volume/i);
          if (effet === "eventail-cartes") expect((d.parametres.proprietes.sources as unknown[]).length).toBe(CARTES_EVENTAIL[ratio]);
          if (effet === "telephone-3d") expect(d.parametres.proprietes.mode).toBe(ratio === "9:16" ? "incline" : "bascule");
          if (effet === "fin-logo-noir") expect(d.parametres.proprietes).toMatchObject({ largeur: LARGEURS_ENVELOPPES[ratio], hauteur: HAUTEURS_ENVELOPPES[ratio], dureeMs: Math.round((plage.dureeImages / FPS_ENVELOPPES) * 1000) });
        });
      }
    }
  }

  it("vidéo de 2 s : la plage est bornée aux zones permises (0,8 s → 1 s)", () => {
    const d = seule(entree({ poses: [pose("cadre-vertical", 800, 1000)], dureeSec: 2 }));
    expect([d.debutSec, d.finSec]).toEqual([0.8, 1]);
    expect(seule(entree({ poses: [pose("cadre-vertical", 0, 2000)], dureeSec: 2 }))).toMatchObject({ debutSec: 0.8, finSec: 1 });
  });

  it("les plages restent dans les zones permises du montage (0,8 s au début, 1 s à la fin)", () => {
    const r = enveloppesRythme(entree({ poses: [pose("eventail-cartes", 0, DUREE_SEC * 1000)] }));
    expect(r.mode).toBe("entier");
    expect(r.demandes[0]).toMatchObject({ debutSec: PREMIER_PERMIS / FPS_ENVELOPPES, finSec: (DERNIER_PERMIS + 1) / FPS_ENVELOPPES });
  });

  it("plus de 60 % de la vidéo : mode « entier », une seule demande, sous le nom de l'effet qui commence le plus tôt", () => {
    const r = enveloppesRythme(entree({ dureeSec: 10, poses: [pose("cadre-vertical", 900, 2500), pose("eventail-cartes", 3000, 6000), pose("telephone-3d", 6500, 9500)] }));
    expect(r.mode).toBe("entier");
    expect(r.demandes).toHaveLength(1);
    expect(r.demandes[0]).toMatchObject({ effetId: "cadre-vertical", composition: "CadreVerticalSombre-9x16", debutSec: 0.8, finSec: 9 });
  });

  it("deux poses séparées de moins de 3 images n'en font qu'une (règle de la fiche 09)", () => {
    const r = enveloppesRythme(entree({ poses: [pose("cadre-vertical", 2000, 3000), pose("cadre-vertical", 3080, 4000)] }));
    expect(r.demandes).toHaveLength(1);
    expect(r.demandes[0]).toMatchObject({ debutSec: 2, finSec: 4 });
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

  const entreeChaine = (o: { poses?: PoseEffet[] } = {}): EntreeEffetsChaine => ({
    passages: [PLI],
    gardes: [{ debutSec: 0, finSec: DUREE_SEC }],
    dureeSourceSec: DUREE_SEC,
    source: { largeur: 3840, hauteur: 2160 },
    raccordsSec: [],
    pisteMonteeCle: SOURCE_CLE,
    prefixe: PREFIXE,
    dureeSec: DUREE_SEC,
    ...(o.poses ? { poses: o.poses } : {}),
  });

  it("sans poses, ou avec une liste vide : la préparation rend exactement la même chose", async () => {
    const sans = await preparerEffetsChaine(entreeChaine(), outils);
    const vide = await preparerEffetsChaine(entreeChaine({ poses: [] }), outils);
    expect(vide).toEqual(sans);
    expect(sans.effets.map((x) => x.id)).toEqual(["pas-pli"]);
  });

  it("avec une pose : une demande de plus, posée en carte plein écran, sans toucher aux effets spéciaux", async () => {
    const sans = await preparerEffetsChaine(entreeChaine(), outils);
    const avec = await preparerEffetsChaine(entreeChaine({ poses: [pose("eventail-cartes", 3000, 4000)] }), outils);
    expect(avec.effets.map((x) => x.id)).toEqual(["pas-pli", "enveloppe-eventail-cartes-75"]);
    const ajoute = avec.effets[1]!;
    expect(ajoute).toMatchObject({ statut: "attente", essais: 0, debutSec: 3, finSec: 4, lectures: { [ENTREE_SOURCE]: SOURCE_CLE } });
    expect(ajoute.demande).toMatchObject({ operation: "composition", file: "longue", parametres: { composition: "EventailCartes-9x16", crf: CRF_ENVELOPPES } });
    // L'effet spécial rendu AVANT la fiche ne bouge pas, et la demande neuve se pose comme une carte plein écran.
    expect(avec.effets[0]).toEqual(sans.effets[0]);
    expect(avec.cartesPleinEcran).toEqual([...sans.cartesPleinEcran, { debutSec: 3, finSec: 4, carteCle: `${PREFIXE}/enveloppe-eventail-cartes-75.mp4` }]);
  });

  it("la plage de l'effet spécial du monteur (10 s → 11,1 s) est laissée à l'effet spécial", async () => {
    const avec = await preparerEffetsChaine(entreeChaine({ poses: [pose("cadre-vertical", 9000, 11000)] }), outils);
    // La plage demandée va de 9 s à 11 s : rognée à 10 s, la fin de l'effet spécial.
    expect(avec.effets.map((x) => x.id)).toEqual(["pas-pli", "enveloppe-cadre-vertical-225"]);
    expect(avec.effets[1]).toMatchObject({ debutSec: 9, finSec: 10 });
    const dedans = await preparerEffetsChaine(entreeChaine({ poses: [pose("cadre-vertical", 10000, 11000)] }), outils);
    expect(dedans.effets.map((x) => x.id)).toEqual(["pas-pli"]);
  });

  it("le ratio demandé change la composition (16:9)", async () => {
    const avec = await preparerEffetsChaine({ ...entreeChaine({ poses: [pose("telephone-3d", 3000, 4000)] }), ratio: "16:9" }, outils);
    expect(avec.effets[1]!.demande.parametres).toMatchObject({ composition: "TelephoneTroisD-16x9", proprietes: { mode: "bascule" } });
  });
});

/* --- Table, ids de Racine et pureté ---------------------------------------------------------------------------- */

describe("table des effets et ids de Racine", () => {
  const racine = readFileSync(join(resolve(__dirname, "..", ".."), "studio-rendu", "compositions", "commune", "effets-v4", "Compositions.tsx"), "utf8");

  it("les quatre effets de la fiche sont dans la table, avec leur composition dans Racine", () => {
    expect(EFFETS_ENVELOPPANTS.map((e) => e.id)).toEqual([...ENVELOPPANTS]);
    for (const effet of EFFETS_ENVELOPPANTS) {
      for (const ratio of ["9x16", "16x9"]) expect(racine, `${effet.nom}-${ratio}`).toContain(`id="${effet.nom}-${ratio}"`);
    }
  });

  it("chaque id de la table existe au catalogue du rythme, et enveloppe la vidéo (portée ou composition en `src`)", () => {
    const catalogue = new Map(CATALOGUE_EFFETS_RYTHME.map((d) => [d.id, d]));
    for (const effet of EFFETS_ENVELOPPANTS) {
      const d = catalogue.get(effet.id);
      expect(d, effet.id).toBeDefined();
      const envelopant = effet.litSource || PORTEES_ENVELOPPANTES.includes(d!.portee);
      expect(envelopant, effet.id).toBe(true);
    }
    expect(effetEnveloppant("mot-emphase")).toBeUndefined();
    expect(effetEnveloppant(undefined)).toBeUndefined();
  });

  it("le fichier du module est pur (aucune horloge, aucun hasard, aucun réseau, aucun service)", () => {
    const src = readFileSync(join(resolve(__dirname, "..", ".."), "src", "moteurs", "montage-facecam", "enveloppes-rythme.ts"), "utf8");
    for (const interdit of ["Math.random(", "Date.now(", "new Date(", "fetch(", '"server-only"', '"node:', '"@/services', '"@/fournisseurs/rendu', 'from "./effets-chaine"']) {
      expect(src.includes(interdit), interdit).toBe(false);
    }
  });
});
