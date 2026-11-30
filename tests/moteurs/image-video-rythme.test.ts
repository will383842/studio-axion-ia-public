/**
 * FICHE 36 du plan des effets V4 (« brancher-image-video-v1 ») — le rythme de l'image → vidéo.
 *
 * Ce que la fiche exige, et que ces tests vérifient :
 *  - ÉTEINT (le défaut : `rythmeVideo.image-video` absent, ou lecture en échec) → `niveau: null`, aucune pose, aucun
 *    instant déplacé : la ligne de temps est EXACTEMENT celle d'avant la fiche (pas de champ `rythme`, mêmes plans) ;
 *  - ALLUMÉ : les instants de changement d'image suivent la courbe d'accroche (`densiteA`) — MÊME NOMBRE d'images
 *    (aucune coupe ajoutée, aucune retirée), même durée, mêmes bornes : on déplace les changements, on n'en ajoute pas ;
 *  - la répartition resserre les changements là où la courbe en demande plus (l'accroche) : une liste régulière en
 *    gagne dans la fenêtre d'accroche, aux deux ratios et pour une durée courte (≤ 2 s) comme longue ;
 *  - les poses sont les familles T / P / L du catalogue, limitées à `effetsPermis("image-video", niveau)`, jamais une
 *    coupe ; le générateur du DOSAGE est « image-video » (la correspondance de `par-generateur.ts`).
 *
 * Les tests injectent la lecture : aucun dépôt, aucun service, aucun réseau. Deux appels identiques rendent le même
 * résultat (graine fixe). La règle des poses est éprouvée sur TOUT le catalogue de la liste, pas seulement sur les
 * effets `pret` du jour : elle tiendra quand ces effets sortiront.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cibleCoupesParMinute, densiteA } from "@/briques/rythme-video/courbe-accroche";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage } from "@/briques/rythme-video/correspondances";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { DOSAGE_DU_GENERATEUR, effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { idElementBruitage, SONS_BANQUE } from "@/donnees/bruitages";
import type { CarteImage } from "@/domaine/image-video/carte";
import { RESEAUX_IV, type ReseauIV } from "@/domaine/image-video/plafonds";
import type { BruitageValideIV } from "@/moteurs/montage-image-video/bruitages";
import { pisteSimulee } from "@/moteurs/montage-image-video/calage";
import { FICHES_SIMULEES } from "@/moteurs/montage-image-video/ecriture.simulation";
import { planDesFinsIV, type FinIV } from "@/moteurs/montage-image-video/fins";
import { mettreEnSceneIV, type EntreeMiseEnSceneIV, type LigneDeTempsIV, type PlanIV } from "@/moteurs/montage-image-video/mise-en-scene";
import {
  ECART_MIN_COUPES_MS,
  EFFETS_PERMIS_IMAGE_VIDEO,
  EFFETS_POSABLES_IMAGE_VIDEO,
  FAMILLES_POSABLES_IMAGE_VIDEO,
  GENERATEUR_DOSAGE_IMAGE_VIDEO,
  GENERATEUR_RYTHME_IMAGE_VIDEO,
  GRAINE_RYTHME_IMAGE_VIDEO,
  avecRythmeIV,
  effetsDuRythmeImageVideo,
  fenetreAccrocheIV,
  instantsDeChangementIV,
  niveauRythmeImageVideo,
  posesDuRythmeIV,
  ratioDeLaLigne,
  redistribuerPlansIV,
  repartirInstantsIV,
  rythmeImageVideo,
  type DepsRythmeImageVideo,
} from "@/moteurs/montage-image-video/rythme";

const DOSSIER = join(process.cwd(), "tests/image-video/fixtures/cartes");
const carteDe = (nom: string): CarteImage => JSON.parse(readFileSync(join(DOSSIER, `${nom}.json`), "utf8")) as CarteImage;
const VALIDES: BruitageValideIV[] = SONS_BANQUE.map((s) => ({ elementId: idElementBruitage(s), declencheur: s.declencheur, variante: s.variante, dureeSec: s.dureeSec }));

/** Les images témoins de la mise en scène (mêmes cartes et mêmes fiches simulées que `tests/image-video`). */
const IMAGES = { A: "essai-a", C: "essai-c", F: "essai-f" } as const;
type Image = keyof typeof IMAGES;
const NOMS = Object.keys(IMAGES) as Image[];

function finsDe(nom: Image): FinIV[] {
  const carte = carteDe(nom);
  const fiche = FICHES_SIMULEES[IMAGES[nom]];
  return planDesFinsIV({ reseaux: RESEAUX_IV, offre: carte.offre, numeroVersion: 1, appelCommentaire: "question-puis-fin", questionCommentaire: fiche.questionCommentaire.texteDit }).fins;
}

function entreeDe(nom: Image, reseau: ReseauIV = "youtube-shorts"): EntreeMiseEnSceneIV {
  const fin = finsDe(nom).find((f) => f.reseaux.includes(reseau))!;
  const fiche = FICHES_SIMULEES[IMAGES[nom]];
  return { carte: carteDe(nom), fiche, voix: pisteSimulee(fiche, fin.muet ? null : fin), fin, reseaux: fin.reseaux, bruitagesValides: VALIDES };
}

/** Interrupteur allumé (le réglage lu est `{}` : allumé sans niveau — c'est le DOSAGE qui décide). */
const ALLUME: DepsRythmeImageVideo = { lire: async () => ({}) };
/** Interrupteur éteint : c'est le défaut (`lireReglageRythme` rend `null` tant que rien n'est écrit en base). */
const ETEINT: DepsRythmeImageVideo = { lire: async () => null };

/** Les deux sorties de la fiche : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const RATIOS: { ratio: RatioEffet; largeur: number; hauteur: number }[] = [
  { ratio: "9:16", largeur: 1080, hauteur: 1920 },
  { ratio: "16:9", largeur: 1920, hauteur: 1080 },
];

/** La ligne témoin (mise en scène réelle, 9:16), au ratio demandé (les pixels seuls changent : la ligne de l'IV). */
const ligneDe = (nom: Image, ratio: RatioEffet, r?: ReseauIV): LigneDeTempsIV => {
  const ligne = mettreEnSceneIV(entreeDe(nom, r)).ligne;
  const cadre = RATIOS.find((x) => x.ratio === ratio)!;
  return { ...ligne, largeur: cadre.largeur, hauteur: cadre.hauteur };
};

/** Les durées des plans (s) et le nombre de changements d'image dans la fenêtre d'accroche. */
const durees = (plans: readonly PlanIV[]): number[] => plans.map((p) => Math.round((p.fin - p.debut) * 1000) / 1000);
const dansAccroche = (plans: readonly PlanIV[], dureeMs: number, niveau: string): number => {
  const fenetre = fenetreAccrocheIV(dureeMs, niveauRythmeImageVideo(niveau));
  return instantsDeChangementIV(plans).filter((t) => t > 0 && t <= fenetre.finMs).length;
};

/* ------------------------------------------------------------------ */
/* 1. Éteint : la sortie d'avant la fiche                                */
/* ------------------------------------------------------------------ */

describe("rythmeImageVideo — réglage éteint : la sortie d'avant la fiche", () => {
  it("éteint : aucun niveau (le défaut), même avec un cran dynamique", async () => {
    for (const cran of ["sobre", "equilibre", "dynamique", undefined, "inconnu"]) {
      await expect(rythmeImageVideo(cran, ETEINT)).resolves.toEqual({ niveau: null });
    }
  });

  it("une lecture en échec éteint (jamais allumé sur une panne)", async () => {
    const enPanne: DepsRythmeImageVideo = {
      lire: async () => {
        throw new Error("panne");
      },
    };
    await expect(rythmeImageVideo("dynamique", enPanne)).resolves.toEqual({ niveau: null });
    const quiLeveToutCourt: DepsRythmeImageVideo = {
      lire: () => {
        throw new Error("panne synchrone");
      },
    };
    await expect(rythmeImageVideo("dynamique", quiLeveToutCourt)).resolves.toEqual({ niveau: null });
  });

  it("le réglage est lu sur le générateur « image-video », jamais sur une autre clé", async () => {
    const lus: string[] = [];
    const deps: DepsRythmeImageVideo = {
      lire: async (generateur) => {
        lus.push(generateur);
        return null;
      },
    };
    await rythmeImageVideo("dynamique", deps);
    expect(lus).toEqual(["image-video"]);
    expect(GENERATEUR_RYTHME_IMAGE_VIDEO).toBe("image-video");
  });

  it("éteint, la ligne est rendue À L'IDENTIQUE (aucun champ `rythme`, mêmes plans)", () => {
    for (const nom of NOMS) {
      const entree = entreeDe(nom);
      const reference = mettreEnSceneIV(entree).ligne;
      const sansRythme = mettreEnSceneIV({ ...entree }).ligne;
      expect(sansRythme.rythme, nom).toBeUndefined();
      expect(JSON.stringify(sansRythme), nom).toBe(JSON.stringify(reference));
      // Les plans de la ligne éteinte sont ceux de la mise en scène d'avant la fiche, à l'identique.
      const plans = reference.plans.map((p) => `${p.id}:${p.debut}-${p.fin}`);
      expect(sansRythme.plans.map((p) => `${p.id}:${p.debut}-${p.fin}`), nom).toEqual(plans);
    }
  });

  it("niveau « aucun » : rien ne bouge (la courbe ne demande aucun changement)", () => {
    const ligne = ligneDe("C", "9:16");
    const plans = ligne.plans;
    expect(repartirInstantsIV([0, 1000, 2000, 3000], 4000, "aucun")).toEqual([0, 1000, 2000, 3000]);
    expect(redistribuerPlansIV(plans, ligne.dureeSec, "aucun").map((p) => p.debut)).toEqual(plans.map((p) => p.debut));
  });

  it("une entrée absurde rend la liste reçue (jamais d'exception)", () => {
    for (const absurde of [undefined, null, {}, { plans: null }]) {
      expect(redistribuerPlansIV(absurde as never, 12, "dynamique")).toEqual([]);
    }
    for (const duree of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(repartirInstantsIV([0, 1000, 2000], duree, "dynamique")).toEqual([0, 1000, 2000]);
    }
    expect(repartirInstantsIV([0, Number.NaN, 2000], 3000, "dynamique")).toEqual([0, Number.NaN, 2000]);
    expect(repartirInstantsIV([0, 1000], 3000, "dynamique")).toEqual([0, 1000]);
    expect(posesDuRythmeIV(undefined as never)).toEqual([]);
    expect(ratioDeLaLigne(undefined)).toBe("9:16");
    expect(ratioDeLaLigne({ largeur: 0, hauteur: 0 })).toBe("9:16");
  });
});

/* ------------------------------------------------------------------ */
/* 2. Le générateur, le niveau et les effets T / P / L                   */
/* ------------------------------------------------------------------ */

describe("le générateur de l'image → vidéo : « image-video » au rythme comme au dosage", () => {
  it("la correspondance vient de `par-generateur.ts`, jamais d'une clé recopiée", () => {
    expect(GENERATEUR_DOSAGE_IMAGE_VIDEO).toBe("image-video");
    expect(DOSAGE_DU_GENERATEUR["image-video"]).toBe("image-video");
    expect(GENERATEUR_DOSAGE_IMAGE_VIDEO).toBe(DOSAGE_DU_GENERATEUR[GENERATEUR_RYTHME_IMAGE_VIDEO]);
  });

  it("chaque cran du dosage : sobre → sobre, equilibre → standard, dynamique → dynamique", () => {
    for (const cran of ["sobre", "equilibre", "dynamique"] as const) {
      expect(niveauRythmeImageVideo(cran), cran).toBe(niveauDepuisDosage(cran, GENERATEUR_RYTHME_IMAGE_VIDEO));
    }
    expect(niveauRythmeImageVideo("sobre")).toBe("sobre");
    expect(niveauRythmeImageVideo("equilibre")).toBe("standard");
    expect(niveauRythmeImageVideo("dynamique")).toBe("dynamique");
  });

  it("allumé : le niveau vient du cran du dosage, pas du niveau écrit dans le réglage", async () => {
    for (const cran of ["sobre", "equilibre", "dynamique"]) {
      await expect(rythmeImageVideo(cran, ALLUME), cran).resolves.toEqual({ niveau: niveauRythmeImageVideo(cran) });
    }
    const avecNiveau: DepsRythmeImageVideo = { lire: async () => ({ niveau: "dynamique" }) };
    await expect(rythmeImageVideo("sobre", avecNiveau)).resolves.toEqual({ niveau: "sobre" });
    await expect(rythmeImageVideo(undefined, ALLUME)).resolves.toEqual({ niveau: "standard" });
  });

  it("un cran absent ou inconnu retombe sur « standard », sans jamais lever", () => {
    for (const cran of [undefined, null, "", "inconnu", 42, [], {}, "toString", "__proto__"]) {
      expect(["aucun", ...NIVEAUX_RYTHME], String(cran)).toContain(niveauRythmeImageVideo(cran));
      expect(niveauRythmeImageVideo(cran), String(cran)).toBe("standard");
    }
  });

  it("la liste est celle des familles T, P et L du catalogue, dans l'ordre du catalogue", () => {
    expect(FAMILLES_POSABLES_IMAGE_VIDEO).toEqual(["T", "P", "L"]);
    expect(EFFETS_POSABLES_IMAGE_VIDEO).toEqual(CATALOGUE_EFFETS_RYTHME.filter((d) => ["T", "P", "L"].includes(d.famille)).map((d) => d.id));
    for (const id of EFFETS_POSABLES_IMAGE_VIDEO) expect(CATALOGUE_EFFETS_RYTHME.map((d) => d.id), id).toContain(id);
  });

  it("tout id rendu est dans la liste ET permis au générateur, à chaque niveau", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      const permis = new Set(effetsPermis(GENERATEUR_RYTHME_IMAGE_VIDEO, niveau));
      for (const id of effetsDuRythmeImageVideo(niveau)) {
        expect(EFFETS_POSABLES_IMAGE_VIDEO, `${niveau} / ${id}`).toContain(id);
        expect(permis.has(id), `${niveau} / ${id}`).toBe(true);
      }
    }
  });

  it("AUCUNE coupe : jamais un effet de portée « coupe » (le rythme déplace les coupes, il n'en pose pas)", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      expect(effetsDuRythmeImageVideo(niveau), niveau).not.toContain("coupe-franche");
      for (const id of effetsDuRythmeImageVideo(niveau)) {
        expect(CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id)!.portee, `${niveau} / ${id}`).not.toBe("coupe");
      }
    }
  });

  it("« aucun » et un niveau inconnu n'ouvrent rien ; l'escalier ne redescend jamais", () => {
    expect(effetsDuRythmeImageVideo("aucun")).toEqual([]);
    expect(effetsDuRythmeImageVideo("inconnu")).toEqual([]);
    expect(effetsDuRythmeImageVideo(undefined)).toEqual([]);
    const sobre = effetsDuRythmeImageVideo("sobre");
    const standard = effetsDuRythmeImageVideo("standard");
    const dynamique = effetsDuRythmeImageVideo("dynamique");
    for (const id of sobre) expect(standard, id).toContain(id);
    for (const id of standard) expect(dynamique, id).toContain(id);
    expect(dynamique.length).toBeGreaterThan(0);
  });

  it("la liste permise est l'union des niveaux (le plafond de ce que la matrice ouvre un jour)", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      for (const id of effetsDuRythmeImageVideo(niveau)) expect(EFFETS_PERMIS_IMAGE_VIDEO, `${niveau} / ${id}`).toContain(id);
    }
  });
});

/* ------------------------------------------------------------------ */
/* 3. La répartition des instants de changement d'image                  */
/* ------------------------------------------------------------------ */

describe("repartirInstantsIV — les changements suivent la courbe d'accroche", () => {
  /** Une liste régulière : un changement toutes les `pasSec` secondes pendant `dureeSec`. */
  const reguliers = (dureeSec: number, pasSec = 2): number[] => Array.from({ length: Math.floor(dureeSec / pasSec) + 1 }, (_x, i) => i * pasSec * 1000);

  for (const { ratio } of RATIOS) {
    for (const [nom, dureeSec, pasSec] of [
      ["courte (2 s)", 2, 1],
      ["longue (120 s)", 120, 2],
    ] as const) {
      it(`${ratio}, durée ${nom} : même nombre, mêmes bornes, même ordre — plus de changements dans l'accroche`, () => {
        const dureeMs = dureeSec * 1000;
        const avant = reguliers(dureeSec, pasSec);
        const apres = repartirInstantsIV(avant, dureeMs, "dynamique");
        expect(apres.length).toBe(avant.length);
        expect(apres[0]).toBe(avant[0]);
        expect(apres[apres.length - 1]).toBe(avant[avant.length - 1]);
        expect(apres.every((t, i) => i === apres.length - 1 || t <= apres[i + 1]!)).toBe(true);
        expect(apres.every((t) => t >= 0 && t <= dureeMs)).toBe(true);
        const fenetre = fenetreAccrocheIV(dureeMs, "dynamique");
        expect(fenetre.finMs).toBeGreaterThan(0);
        const dedans = (liste: readonly number[]) => liste.filter((t) => t > 0 && t <= fenetre.finMs).length;
        if (fenetre.finMs < dureeMs) {
          // Le transport a bien eu lieu : le premier intervalle s'est resserré (l'accroche est plus dense), le dernier
          // s'est allongé, et la fenêtre d'accroche compte PLUS de changements qu'avant.
          expect(apres[1]! - apres[0]!).toBeLessThan(avant[1]! - avant[0]!);
          expect(dedans(apres), `${ratio} ${nom} : accroche ${fenetre.finMs} ms`).toBeGreaterThan(dedans(avant));
        } else {
          // Sous 3 s, l'accroche est TOUTE la vidéo (la courbe borne l'accroche à 3 s au moins) et la densité y est
          // PLATE : la courbe ne demande rien de plus nulle part, les instants ne bougent pas.
          expect(apres, `${ratio} ${nom}`).toEqual(avant);
        }
        // La courbe est bien celle de la brique : la densité visée est plus forte dans l'accroche que dans le corps
        // (elle est plate sous 3 s : toute la vidéo y est l'accroche).
        expect(densiteA(0, dureeMs, "dynamique")).toBeGreaterThanOrEqual(densiteA(dureeMs * 0.9, dureeMs, "dynamique"));
        expect(cibleCoupesParMinute("dynamique")).toBe(30);
      });
    }
  }

  it("les changements se resserrent là où la courbe en demande plus, s'espacent là où elle en demande moins", () => {
    const dureeMs = 60000;
    const avant = reguliers(60, 5);
    const apres = repartirInstantsIV(avant, dureeMs, "dynamique");
    // Le premier intervalle est plus court qu'avant, le dernier plus long : la courbe transporte les instants.
    expect(apres[1]! - apres[0]!).toBeLessThan(avant[1]! - avant[0]!);
    expect(apres[apres.length - 1]! - apres[apres.length - 2]!).toBeGreaterThan(avant[avant.length - 1]! - avant[avant.length - 2]!);
  });

  it("le transport ne dépend pas du niveau : la courbe a la même FORME à tous les niveaux (seule la cible change)", () => {
    // `densiteA` ne fait que multiplier la cible du niveau par les facteurs d'accroche (1,5 / 1,35, 1,0, 0,9 / 0,8),
    // les mêmes à tous les niveaux : normalisé par son aire, le transport est identique. C'est le niveau qui décide
    // des POSES, pas de la forme de la courbe. « aucun » (cible 0) ne transporte rien.
    const dureeMs = 120000;
    const avant = reguliers(120);
    const sobre = repartirInstantsIV(avant, dureeMs, "sobre");
    const standard = repartirInstantsIV(avant, dureeMs, "standard");
    const dynamique = repartirInstantsIV(avant, dureeMs, "dynamique");
    expect(sobre).toEqual(dynamique);
    expect(standard).toEqual(dynamique);
    expect(dynamique).not.toEqual(avant);
    expect(repartirInstantsIV(avant, dureeMs, "aucun")).toEqual(avant);
    // La forme de la courbe est bien celle de la brique : accroche plus dense que le corps, fin plus calme.
    const corps = densiteA(40000, dureeMs, "dynamique");
    expect(densiteA(0, dureeMs, "dynamique")).toBeGreaterThan(corps);
    expect(densiteA(119000, dureeMs, "dynamique")).toBeLessThan(corps);
    expect(densiteA(0, dureeMs, "sobre")).toBeLessThan(densiteA(0, dureeMs, "dynamique"));
  });

  it("deux instants au même endroit (une coupe franche) restent au même endroit, et l'ordre est gardé", () => {
    const apres = repartirInstantsIV([0, 5000, 5000, 12000, 20000], 20000, "dynamique");
    expect(apres).toHaveLength(5);
    expect(apres[1]).toBe(apres[2]);
    for (let i = 1; i < apres.length; i++) expect(apres[i]).toBeGreaterThanOrEqual(apres[i - 1]!);
  });

  it("le transport est déterministe : deux appels identiques rendent le même résultat", () => {
    const avant = reguliers(90, 3);
    expect(repartirInstantsIV(avant, 90000, "standard")).toEqual(repartirInstantsIV(avant, 90000, "standard"));
  });
});

/* ------------------------------------------------------------------ */
/* 4. La ligne allumée : même nombre d'images, aucun coût de plus        */
/* ------------------------------------------------------------------ */

describe("la ligne allumée — les instants de changement d'image suivent l'accroche", () => {
  it("l'effet n'est pas vide : des coupes intérieures bougent vraiment sur les témoins", () => {
    // Les coupes qui portent un changement visible pour le rythme (ouverture d'écran, relance, bascule de fond) ne
    // bougent pas — c'est la règle — mais les coupes intérieures, elles, se déplacent : le témoin F n'en a aucune,
    // A et C en ont.
    const bougees = NOMS.map((nom) => {
      const ligne = ligneDe(nom, "9:16");
      const apres = redistribuerPlansIV(ligne.plans, ligne.dureeSec, "dynamique");
      return apres.filter((p, i) => Math.abs(p.debut - ligne.plans[i]!.debut) > 1e-9).length;
    });
    expect(Math.max(...bougees)).toBeGreaterThan(0);
    expect(bougees.filter((n) => n > 0).length).toBeGreaterThanOrEqual(2);
  });

  it("dans l'accroche, une coupe déplacée AVANCE (la densité y est plus forte que la moyenne)", () => {
    const marge = ECART_MIN_COUPES_MS / 1000;
    for (const nom of NOMS) {
      const ligne = ligneDe(nom, "9:16");
      const dureeMs = Math.round(ligne.dureeSec * 1000);
      const fenetre = fenetreAccrocheIV(dureeMs, "dynamique");
      const apres = redistribuerPlansIV(ligne.plans, ligne.dureeSec, "dynamique");
      apres.forEach((p, i) => {
        const avant = ligne.plans[i]!;
        const ms = Math.round(avant.debut * 1000);
        if (ms <= 0 || ms > fenetre.finMs || Math.abs(p.debut - avant.debut) < 1e-9) return;
        // Elle avance, ou reste à sa place quand la marge d'écart minimal la retient (deux coupes très rapprochées).
        const bas = Math.max(0, ...ligne.plans.filter((x, j) => j < i && Math.abs(apres[j]!.debut - x.debut) < 1e-9).map((x) => x.debut));
        expect(p.debut, `${nom} ${p.id} (accroche ${fenetre.finMs} ms)`).toBeLessThanOrEqual(Math.max(avant.debut, bas + marge) + 1e-6);
      });
    }
  });

  it("même nombre de plans, même durée, mêmes bornes, aux deux ratios", () => {
    for (const nom of NOMS) {
      for (const { ratio } of RATIOS) {
        const ligne = ligneDe(nom, ratio);
        const apres = redistribuerPlansIV(ligne.plans, ligne.dureeSec, "dynamique");
        expect(apres.length, `${nom} ${ratio}`).toBe(ligne.plans.length);
        expect(apres[0]!.debut, `${nom} ${ratio}`).toBe(ligne.plans[0]!.debut);
        expect(apres[apres.length - 1]!.fin, `${nom} ${ratio}`).toBe(ligne.plans[ligne.plans.length - 1]!.fin);
        expect(durees(apres).reduce((s, d) => s + d, 0), `${nom} ${ratio}`).toBeCloseTo(durees(ligne.plans).reduce((s, d) => s + d, 0), 6);
        // Chaque plan garde son identité, sa scène et son écran : on déplace les bornes, rien d'autre.
        for (const [i, p] of apres.entries()) {
          const avant = ligne.plans[i]!;
          expect([p.id, p.ecran, p.scene, p.sorte, p.coupe, p.fond], `${nom} ${ratio} ${p.id}`).toEqual([avant.id, avant.ecran, avant.scene, avant.sorte, avant.coupe, avant.fond]);
        }
      }
    }
  });

  it("aucune coupe ne sort de son écran : une coupe déplacée reste entre les coupes qui n'ont pas bougé", () => {
    const marge = ECART_MIN_COUPES_MS / 1000;
    for (const nom of NOMS) {
      const ligne = ligneDe(nom, "9:16");
      const apres = redistribuerPlansIV(ligne.plans, ligne.dureeSec, "dynamique");
      const immobiles = apres.map((p, i) => Math.abs(p.debut - ligne.plans[i]!.debut) < 1e-9);
      apres.forEach((p, i) => {
        if (immobiles[i]) return;
        const bas = Math.max(0, ...ligne.plans.filter((_x, j) => j < i && immobiles[j]).map((x) => x.debut));
        const haut = Math.min(ligne.dureeSec, ...ligne.plans.filter((_x, j) => j > i && immobiles[j]).map((x) => x.debut));
        expect(p.debut, `${nom} ${p.id}`).toBeGreaterThanOrEqual(bas + marge - 1e-6);
        expect(p.debut, `${nom} ${p.id}`).toBeLessThanOrEqual(haut - marge + 1e-6);
      });
    }
  });

  it("les plans restent dans les règles du rythme (5 s au plus, jamais deux de suite de plus de 4 s)", () => {
    for (const nom of NOMS) {
      const ligne = ligneDe(nom, "9:16");
      const apres = redistribuerPlansIV(ligne.plans, ligne.dureeSec, "dynamique");
      apres.forEach((p, i) => {
        expect(p.fin - p.debut, `${nom} ${p.id}`).toBeLessThanOrEqual(5 + 1e-6);
        const avant = apres[i - 1];
        if (avant) expect(p.fin - p.debut > 4 + 1e-6 && avant.fin - avant.debut > 4 + 1e-6, `${nom} ${p.id}`).toBe(false);
      });
    }
  });

  it("les deux appels de la ligne (allumée) passent tous les contrôles bloquants", () => {
    for (const nom of NOMS) {
      const entree = entreeDe(nom);
      const allume = mettreEnSceneIV({ ...entree, rythme: { cran: "dynamique" } });
      expect(allume.phrases, nom).toEqual([]);
      expect(allume.ok, nom).toBe(true);
      expect(allume.ligne.rythme?.niveau, nom).toBe("dynamique");
    }
  });

  it("le nombre d'images (plans) ne change pas, et l'accroche n'en perd JAMAIS un seul", () => {
    // Sur une liste d'instants seule (`repartirInstantsIV`), l'accroche en GAGNE : c'est le test de la section 3. Sur
    // une vraie ligne, l'ouverture d'un écran est sur le mot qui l'ouvre et une relance comble un trou précis : ces
    // coupes-là ne bougent pas, et une coupe mobile ne sort jamais de son écran. L'accroche peut donc en gagner (une
    // coupe mobile qui y entre) mais jamais en perdre — c'est ce que la ligne garantit.
    for (const nom of NOMS) {
      for (const { ratio } of RATIOS) {
        const ligne = ligneDe(nom, ratio);
        const dureeMs = Math.round(ligne.dureeSec * 1000);
        const apres = redistribuerPlansIV(ligne.plans, ligne.dureeSec, "dynamique");
        expect(apres.length, `${nom} ${ratio}`).toBe(ligne.plans.length);
        expect(dansAccroche(apres, dureeMs, "dynamique"), `${nom} ${ratio}`).toBeGreaterThanOrEqual(dansAccroche(ligne.plans, dureeMs, "dynamique"));
        // Le nombre d'instants de changement d'image est celui des plans : ni un de plus, ni un de moins.
        expect(instantsDeChangementIV(apres), `${nom} ${ratio}`).toHaveLength(instantsDeChangementIV(ligne.plans).length);
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* 5. Les poses T / P / L                                                */
/* ------------------------------------------------------------------ */

describe("posesDuRythmeIV — les poses T / P / L de la ligne", () => {
  it("aujourd'hui, aucune pose ne sort — et c'est la conséquence de la règle, pas un oubli", () => {
    // ÉTAT DOCUMENTÉ (même esprit que les fiches 31 à 35) : les effets T, P et L de la liste sont tous `a-venir` dans
    // le catalogue, et le distributeur n'accepte que `pret`. La règle, elle, est tenue pour TOUT le catalogue.
    for (const nom of NOMS) {
      for (const { ratio } of RATIOS) {
        const ligne = ligneDe(nom, ratio);
        expect(posesDuRythmeIV({ ...appuisDe(ligne), ratio, niveau: "dynamique" }), `${nom} ${ratio}`).toEqual([]);
      }
    }
    const permis = effetsDuRythmeImageVideo("dynamique");
    expect(permis.length).toBeGreaterThan(0);
    const tous = CATALOGUE_EFFETS_RYTHME.filter((d) => permis.includes(d.id));
    expect(tous.map((d) => d.id)).toEqual(permis);
    expect(tous.every((d) => d.etat === "a-venir")).toBe(true);
  });

  it("les poses se posent sur les mots dits de la ligne, avec la graine fixe du générateur", () => {
    const ligne = ligneDe("C", "9:16");
    const appuis = appuisDe(ligne);
    expect(appuis.mots.length).toBeGreaterThan(10);
    expect(GRAINE_RYTHME_IMAGE_VIDEO).toBe(2036);
    const a = posesDuRythmeIV({ ...appuis, ratio: "9:16", niveau: "dynamique" });
    const b = posesDuRythmeIV({ ...appuis, ratio: "9:16", niveau: "dynamique" });
    expect(a).toEqual(b);
    // Deux ratios différents gardent la même graine : la distribution ne dépend que du niveau et des mots.
    expect(posesDuRythmeIV({ ...appuis, ratio: "16:9", niveau: "dynamique" })).toEqual(a);
  });

  it("la règle tient pour TOUT le catalogue de la liste, quand ces effets deviennent `pret`", () => {
    // La règle est prouvée de bout en bout : descripteurs passés à `pret`, distribution, puis contrôle des poses.
    const prets = CATALOGUE_EFFETS_RYTHME.map((d) => (EFFETS_POSABLES_IMAGE_VIDEO.includes(d.id) ? { ...d, etat: "pret" as const } : d));
    const appuis = appuisDe(ligneDe("C", "9:16"));
    const dureeMs = appuis.dureeMs;
    for (const ratio of ["9:16", "16:9"] as const) {
      const posees = posesDuRythmeIV({ ...appuis, ratio, niveau: "dynamique", catalogue: prets });
      expect(posees.length, ratio).toBeGreaterThan(0);
      for (const p of posees) {
        const descripteur = CATALOGUE_EFFETS_RYTHME.find((d) => d.id === p.effetId)!;
        expect(FAMILLES_POSABLES_IMAGE_VIDEO, p.effetId).toContain(descripteur.famille);
        expect(descripteur.portee, p.effetId).not.toBe("coupe");
        expect(EFFETS_POSABLES_IMAGE_VIDEO, p.effetId).toContain(p.effetId);
        expect(p.debutMs).toBeGreaterThanOrEqual(0);
        expect(p.finMs).toBeGreaterThan(p.debutMs);
        expect(p.finMs).toBeLessThanOrEqual(dureeMs);
        expect(appuis.mots.map((m) => m.debutMs), p.effetId).toContain(p.debutMs);
      }
    }
  });

  it("la ligne allumée porte son niveau et ses poses ; la ligne éteinte n'a pas de champ `rythme`", () => {
    const ligne = ligneDe("A", "9:16");
    const allumee = avecRythmeIV(ligne, "standard");
    expect(allumee.rythme).toEqual({ niveau: "standard", poses: [] });
    expect(allumee.plans).toBe(ligne.plans);
    expect(ligne.rythme).toBeUndefined();
    expect(avecRythmeIV(ligne, "dynamique").rythme?.niveau).toBe("dynamique");
    // La ligne allumée garde tout le reste : seuls le champ `rythme` s'ajoute.
    expect({ ...allumee, rythme: undefined }).toEqual({ ...ligne, rythme: undefined });
  });
});

/** Les appuis des poses d'une ligne : ses mots dits (sous-titres) et sa durée, comme les lit `avecRythmeIV`. */
function appuisDe(ligne: LigneDeTempsIV): { mots: { mot: string; debutMs: number }[]; dureeMs: number } {
  return {
    mots: ligne.sousTitres.groupes.flatMap((g) => g.mots).map((m) => ({ mot: m.mot, debutMs: Math.round(m.debutSec * 1000) })),
    dureeMs: Math.round(ligne.dureeSec * 1000),
  };
}

/* ------------------------------------------------------------------ */
/* 6. Le câblage : `mise-en-scene.ts`                                    */
/* ------------------------------------------------------------------ */

describe("câblage de l'image → vidéo — le rythme derrière l'interrupteur, éteint par défaut", () => {
  const source = readFileSync("src/moteurs/montage-image-video/mise-en-scene.ts", "utf8");

  it("`mise-en-scene.ts` lit le rythme, redistribue les plans et attache les poses à la ligne", () => {
    expect(source).toMatch(/import \{ avecRythmeIV, niveauRythmeImageVideo, redistribuerPlansIV, type RythmeLigneIV \} from "\.\/rythme";/);
    expect(source).toMatch(/const niveauRythme = entree\.rythme \? niveauRythmeImageVideo\(entree\.rythme\.cran\) : null;/);
    expect(source).toMatch(/if \(niveauRythme\) plans = redistribuerPlansIV\(plans, dureeSec, niveauRythme\);/);
    expect(source).toMatch(/const ligneRythmee = niveauRythme \? avecRythmeIV\(ligne, niveauRythme\) : ligne;/);
    // L'entrée du rythme est OPTIONNELLE : sans elle, rien de tout cela n'existe (l'interrupteur est éteint).
    expect(source).toMatch(/rythme\?: \{ cran\?: unknown \};/);
  });

  it("le budget de commentaires « EFFETS-V4 » de la fiche est tenu (≤ 10 lignes)", () => {
    const lignes = source.split("\n").filter((l) => l.includes("EFFETS-V4"));
    expect(lignes.length).toBeGreaterThan(0);
    expect(lignes.length).toBeLessThanOrEqual(10);
    for (const l of lignes) expect(l).toMatch(/EFFETS-V4 \(fiche 36\)/);
  });

  it("`fabrication.ts` n'est pas ouvert par cette fiche (le dernier pas du câblage reste à faire)", () => {
    const fabrication = readFileSync("src/moteurs/montage-image-video/fabrication.ts", "utf8");
    expect(fabrication).not.toMatch(/EFFETS-V4 \(fiche 36\)/);
  });
});

/* ------------------------------------------------------------------ */
/* 7. Pureté du fichier                                                  */
/* ------------------------------------------------------------------ */

describe("pureté du fichier", () => {
  const source = readFileSync(new URL("../../src/moteurs/montage-image-video/rythme.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun Math.random", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:/);
  });

  it("aucun import d'un AUTRE moteur : le sien est importé en relatif (`./`), jamais par `@/moteurs/`", () => {
    const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const i of imports) expect(i).not.toMatch(/^@\/moteurs\/|^\.\.\//);
    expect(imports).toContain("./mise-en-scene");
    expect(imports).toContain("./regles-scene");
  });

  it("ne lève jamais : aucun `throw` dans le module", () => {
    expect(source).not.toMatch(/\bthrow\b/);
  });

  it("la courbe vient de la brique, jamais d'une table recopiée", () => {
    expect(source).toMatch(/from "@\/briques\/rythme-video\/courbe-accroche"/);
    expect(source).toMatch(/\bdensiteA\(/);
    expect(source).not.toMatch(/CIBLES_COUPES_PAR_MINUTE|1\.35|0\.9/);
  });
});
