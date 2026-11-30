/**
 * FICHE 30 DU PLAN DES EFFETS V4 — EFFETS QUI ENVELOPPENT LA VIDÉO (éventail, téléphone, cadre, plein cadre).
 *
 * Ce que ces tests tiennent :
 *  - l'interrupteur de la fiche est ÉTEINT, et la chaîne rend EXACTEMENT ce qu'elle rendait avant (`effets-chaine.ts`) :
 *    même objet avec ou sans poses, aucune demande d'enveloppe signée ; les autres tests forcent `actif: true` pour
 *    éprouver la conversion elle-même (comme `plagesNoirBlancDesFaits` reçoit `actif: true` de son lecteur) ;
 *  - une pose retenue → une demande : composition de Racine (`<Nom>-<ratio>`), plage d'images, vidéo source MUETTE en
 *    `src` (`entree:piste`), clé R2 et demande de l'opération `composition` sans mode ;
 *  - jamais deux effets sur la même plage : une plage qui touche un effet spécial du monteur est abandonnée, et deux
 *    poses proches ne font qu'une plage (une seule composition) ;
 *  - 9:16 (1080 × 1920) ET 16:9 (1920 × 1080), durée courte (≤ 2 s) et longue (4 s), pour les quatre effets ;
 *  - zones interdites du montage rognées, vidéo couverte à plus de 60 % → rien, entrées illisibles → rien, sans lever.
 */
import { describe, expect, it } from "vitest";
import type { OutilsMontage } from "@/briques/composition/montage";
import type { PassageFacecam } from "@/domaine/facecam";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { preparerEffetsChaine, type EntreeEffetsChaine } from "@/moteurs/montage-facecam/effets-chaine";
import {
  COMPOSITIONS_ENVELOPPES,
  ENVELOPPES_RYTHME_ACTIVES,
  compositionEnveloppe,
  demandesEnveloppes,
  type EntreeEnveloppes,
  type ProprietesEnveloppe,
  type RenduEnveloppe,
} from "@/moteurs/montage-facecam/enveloppes-rythme";

const PREFIXE = "studio/prod/videos/v-fx/ver-1/effets";
const SOURCE = "studio/prod/videos/v-fx/ver-1/montage.mov";
const DUREE = 30;
/** Les quatre effets de la fiche, dans l'ordre du catalogue du rythme. */
const EFFETS = ["eventail-cartes", "telephone-3d", "cadre-vertical", "plein-ecran-icone"] as const;

/** Une pose du distributeur, en secondes (le contrat les porte en millisecondes). */
const pose = (effetId: string, debutSec: number, finSec: number): PoseEffet => ({
  effetId,
  debutMs: Math.round(debutSec * 1000),
  finMs: Math.round(finSec * 1000),
  motIndex: 0,
  zone: "centre",
});

/** Entrée de la conversion : une vidéo de 30 s, un préfixe R2, des poses. `actif` est forcé : la fiche est ÉTEINTE. */
const entree = (o: { poses?: PoseEffet[]; ratio?: RatioEffet; dureeSec?: number; occupe?: { debutSec: number; finSec: number }[] } = {}): EntreeEnveloppes => ({
  poses: o.poses ?? [],
  actif: true,
  ...(o.ratio ? { ratio: o.ratio } : {}),
  dureeSec: o.dureeSec ?? DUREE,
  sourceCle: SOURCE,
  prefixe: PREFIXE,
  ...(o.occupe ? { occupe: o.occupe } : {}),
});

const proprietes = (d: RenduEnveloppe): ProprietesEnveloppe => d.parametres.proprietes as unknown as ProprietesEnveloppe;

describe("fiche 30 · interrupteur et compositions", () => {
  it("l'interrupteur de la fiche est ÉTEINT et les quatre effets ont leur composition", () => {
    expect(ENVELOPPES_RYTHME_ACTIVES).toBe(false);
    expect(Object.keys(COMPOSITIONS_ENVELOPPES).sort()).toEqual([...EFFETS].sort());
    expect(compositionEnveloppe("eventail-cartes")).toBe("EventailCartes-9x16");
    expect(compositionEnveloppe("telephone-3d", "16:9")).toBe("TelephoneTroisD-16x9");
    expect(compositionEnveloppe("cadre-vertical", "9:16")).toBe("CadreVerticalSombre-9x16");
    expect(compositionEnveloppe("plein-ecran-icone", "16:9")).toBe("PleinEcranIcone-16x9");
    // Un effet qui vit DANS le plan n'a pas de composition d'enveloppe ; un ratio non validé par le catalogue non plus.
    expect(compositionEnveloppe("zoom-impact")).toBeUndefined();
    expect(compositionEnveloppe("eventail-cartes", "4:5")).toBeUndefined();
  });

  it("interrupteur éteint : sans `actif`, aucune demande, même avec des poses", () => {
    // C'est le cas de la chaîne : elle passe le drapeau (`ENVELOPPES_RYTHME_ACTIVES`, faux) et ne demande rien.
    expect(demandesEnveloppes({ poses: [pose("eventail-cartes", 5, 6)], dureeSec: DUREE, sourceCle: SOURCE, prefixe: PREFIXE })).toEqual([]);
    expect(demandesEnveloppes({ ...entree({ poses: [pose("eventail-cartes", 5, 6)] }), actif: false })).toEqual([]);
  });
});

describe("fiche 30 · une pose → une demande", () => {
  it("une pose d'une seconde : composition, plage d'images, source muette en `src`, clé R2, demande sans mode", () => {
    const rendus = demandesEnveloppes(entree({ poses: [pose("eventail-cartes", 5, 6)] }));
    expect(rendus).toHaveLength(1);
    const [d] = rendus;
    expect(d.passageId).toBe("enveloppe-eventail-cartes-125");
    expect(d.cle).toBe(`${PREFIXE}/enveloppes/eventail-cartes-125.mp4`);
    expect(d.debutSec).toBe(5);
    expect(d.finSec).toBe(6);
    // La vidéo source est MUETTE et passée en `src` : le montage image, dont le son vit à part.
    expect(d.entrees).toEqual({ piste: SOURCE });
    expect(proprietes(d)).toEqual({ largeur: 1080, hauteur: 1920, fps: 25, images: 25, src: "entree:piste", debutImage: 125 });
    expect(d.parametres.composition).toBe("EventailCartes-9x16");
    expect(d.demande).toEqual({ idRendu: d.demande.idRendu, operation: "composition", file: "longue", entrees: {}, sortie: { urlDepot: "", cle: d.cle }, parametres: d.parametres });
    expect(d.demande.idRendu).toMatch(/enveloppes-eventail-cartes-125/);
  });

  it("deux poses proches ne font qu'une plage (une seule demande) ; deux effets font deux demandes", () => {
    const fusion = demandesEnveloppes(entree({ poses: [pose("eventail-cartes", 5, 6), pose("eventail-cartes", 6.04, 7)] }));
    expect(fusion).toHaveLength(1);
    expect(fusion[0].passageId).toBe("enveloppe-eventail-cartes-125");
    expect(proprietes(fusion[0]).images).toBe(50);

    const deux = demandesEnveloppes(entree({ poses: [pose("eventail-cartes", 5, 6), pose("telephone-3d", 10, 11)] }));
    expect(deux.map((d) => d.parametres.composition)).toEqual(["EventailCartes-9x16", "TelephoneTroisD-9x16"]);
    expect(deux.map((d) => [d.debutSec, d.finSec])).toEqual([
      [5, 6],
      [10, 11],
    ]);
  });

  it("une pose d'un effet qui vit dans le plan ne demande rien", () => {
    expect(demandesEnveloppes(entree({ poses: [pose("zoom-impact", 5, 6)] }))).toEqual([]);
    expect(demandesEnveloppes(entree({ poses: [pose("mot-emphase", 5, 6)] }))).toEqual([]);
  });
});

describe("fiche 30 · conflit avec un effet spécial du monteur", () => {
  it("l'effet spécial gagne : la plage qu'il touche est abandonnée, les autres sont gardées", () => {
    const poses = [pose("cadre-vertical", 5, 7)];
    expect(demandesEnveloppes(entree({ poses, occupe: [{ debutSec: 6.5, finSec: 8 }] }))).toEqual([]);
    expect(demandesEnveloppes(entree({ poses, occupe: [{ debutSec: 5.5, finSec: 5.6 }] }))).toEqual([]);
    expect(demandesEnveloppes(entree({ poses, occupe: [{ debutSec: 20, finSec: 21 }] }))).toHaveLength(1);
    // Bord à bord : la plage [5 ; 7[ ne touche pas un effet spécial qui finit à 5 ou qui commence à 7.
    expect(demandesEnveloppes(entree({ poses, occupe: [{ debutSec: 3, finSec: 5 }] }))).toHaveLength(1);
    expect(demandesEnveloppes(entree({ poses, occupe: [{ debutSec: 7, finSec: 9 }] }))).toHaveLength(1);
    // Intervalle illisible : il n'occupe rien.
    expect(demandesEnveloppes(entree({ poses, occupe: [{ debutSec: Number.NaN, finSec: Number.NaN }] }))).toHaveLength(1);
  });

  it("deux plages d'effets différents, dont une seule est libre", () => {
    const rendus = demandesEnveloppes(entree({ poses: [pose("eventail-cartes", 5, 6), pose("plein-ecran-icone", 12, 13)], occupe: [{ debutSec: 5.2, finSec: 5.8 }] }));
    expect(rendus.map((d) => d.parametres.composition)).toEqual(["PleinEcranIcone-9x16"]);
  });
});

describe("fiche 30 · 9:16 et 16:9, durée courte et longue", () => {
  it("chaque effet : 1080 × 1920 en 9:16, 1920 × 1080 en 16:9, 1,2 s puis 4 s", () => {
    for (const effet of EFFETS) {
      for (const ratio of ["9:16", "16:9"] as const) {
        const suffixe = ratio === "9:16" ? "9x16" : "16x9";
        const court = demandesEnveloppes(entree({ poses: [pose(effet, 5, 6.2)], ratio }))[0];
        expect(court.parametres.composition).toBe(`${COMPOSITIONS_ENVELOPPES[effet]}-${suffixe}`);
        expect(proprietes(court)).toEqual({
          largeur: ratio === "9:16" ? 1080 : 1920,
          hauteur: ratio === "9:16" ? 1920 : 1080,
          fps: 25,
          images: 30,
          src: "entree:piste",
          debutImage: 125,
        });
        expect(court.finSec - court.debutSec).toBeLessThanOrEqual(2);

        const long = demandesEnveloppes(entree({ poses: [pose(effet, 5, 9)], ratio }))[0];
        expect(long.parametres.composition).toBe(`${COMPOSITIONS_ENVELOPPES[effet]}-${suffixe}`);
        expect(proprietes(long).images).toBe(100);
        expect(long.finSec - long.debutSec).toBe(4);
      }
    }
  });

  it("un ratio que le catalogue ne valide pas (4:5, 1:1) ne demande rien", () => {
    expect(demandesEnveloppes(entree({ poses: [pose("eventail-cartes", 5, 6)], ratio: "4:5" }))).toEqual([]);
    expect(demandesEnveloppes(entree({ poses: [pose("eventail-cartes", 5, 6)], ratio: "1:1" }))).toEqual([]);
  });
});

describe("fiche 30 · bornes de la vidéo", () => {
  it("les zones interdites du montage sont rognées (0,8 s au début, 1 s à la fin)", () => {
    const debut = demandesEnveloppes(entree({ poses: [pose("eventail-cartes", 0, 3)] }))[0];
    expect([debut.debutSec, debut.finSec]).toEqual([0.8, 3]);
    expect(proprietes(debut)).toMatchObject({ debutImage: 20, images: 55 });
    // Entièrement dans la dernière seconde : rien.
    expect(demandesEnveloppes(entree({ poses: [pose("eventail-cartes", 29.5, 30)] }))).toEqual([]);
  });

  it("plus de 60 % de la vidéo couverte : la fiche ne rend que des plages, elle ne demande rien", () => {
    expect(demandesEnveloppes(entree({ poses: [pose("eventail-cartes", 1, 25)] }))).toEqual([]);
  });

  it("ne lève jamais : durée nulle, poses absentes ou illisibles → aucune demande ; à entrée égale, résultat égal", () => {
    expect(demandesEnveloppes(entree({ dureeSec: 0, poses: [pose("eventail-cartes", 5, 6)] }))).toEqual([]);
    expect(demandesEnveloppes({ ...entree(), poses: undefined as unknown as PoseEffet[] })).toEqual([]);
    expect(demandesEnveloppes({ ...entree(), poses: [{ effetId: "eventail-cartes", debutMs: Number.NaN, finMs: 1000, motIndex: 0, zone: "x" }] })).toEqual([]);
    expect(demandesEnveloppes({ ...entree(), poses: [{ effetId: "eventail-cartes", debutMs: 5000, finMs: 5000, motIndex: 0, zone: "x" }] })).toEqual([]);
    const une = entree({ poses: [pose("telephone-3d", 5, 6)] });
    expect(demandesEnveloppes(une)).toEqual(demandesEnveloppes(entree({ poses: [pose("telephone-3d", 5, 6)] })));
  });
});

/* ------------------------------------------------------------------ */
/* La chaîne : interrupteur éteint, rien ne change                     */
/* ------------------------------------------------------------------ */

/** Un pli d'écran du monteur (effet spécial réel : la chaîne en prépare une demande `composition`). */
const PLI: PassageFacecam = { id: "pas-pli", type: "autre", debutSec: 10, finSec: 11, origine: "demande", ancre: { debutPriseSec: 10.5, finPriseSec: 11.5 }, operation: { type: "transitionEcran", auMot: 40, style: "ecran-plie", dureeSec: null } } as unknown as PassageFacecam;

const entreeChaine = (poses?: PoseEffet[]): EntreeEffetsChaine => ({
  passages: [PLI],
  gardes: [],
  dureeSourceSec: DUREE,
  source: { largeur: 3840, hauteur: 2160 },
  raccordsSec: [],
  pisteMonteeCle: SOURCE,
  prefixe: PREFIXE,
  dureeSec: DUREE,
  ...(poses ? { poses } : {}),
});

/** Outils de la chaîne : seul `signer` est lu par `preparerEffetsChaine` ; les clés signées sont gardées. */
function outilsSignes(vues: string[]): Pick<OutilsMontage, "signer"> {
  return {
    signer: async (lectures, depots) => {
      vues.push(...depots.map((d) => d.cle));
      return {
        lectures: Object.fromEntries(Object.entries(lectures).map(([nom, cle]) => [nom, `https://r2.exemple/lire/${cle}`])),
        depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])),
      };
    },
  };
}

describe("fiche 30 · la chaîne rend exactement la même chose (interrupteur éteint)", () => {
  it("avec ou sans poses : même objet, aucune demande d'enveloppe, l'effet spécial du monteur inchangé", async () => {
    const sans = await preparerEffetsChaine(entreeChaine(), outilsSignes([]));
    const vues: string[] = [];
    const avec = await preparerEffetsChaine(entreeChaine([pose("eventail-cartes", 5, 6), pose("plein-ecran-icone", 12, 13)]), outilsSignes(vues));
    expect(avec).toEqual(sans);
    // Seules les clés de l'effet spécial du monteur sont signées : aucune demande d'enveloppe.
    expect(vues).toEqual([`${PREFIXE}/pas-pli.mp4`, `${PREFIXE}/pas-pli-controle.png`]);
    expect(sans.effets.map((x) => x.id)).toEqual(["pas-pli"]);
    expect(sans.effets[0].lectures).toEqual({ piste: SOURCE });
    expect(JSON.stringify(sans)).not.toContain("/enveloppes/");
  });

  it("les poses ne sont lues que si l'interrupteur est allumé : la conversion, elle, est prête", () => {
    // Ce que la chaîne demanderait si `ENVELOPPES_RYTHME_ACTIVES` passait à `true` (l'effet spécial occupe 10 s à 11 s).
    const rendus = demandesEnveloppes({
      actif: true,
      poses: [pose("eventail-cartes", 5, 6), pose("plein-ecran-icone", 10.5, 12)],
      dureeSec: DUREE,
      sourceCle: SOURCE,
      prefixe: PREFIXE,
      occupe: [{ debutSec: 10, finSec: 11 }],
    });
    expect(rendus.map((d) => d.parametres.composition)).toEqual(["EventailCartes-9x16"]);
  });
});
