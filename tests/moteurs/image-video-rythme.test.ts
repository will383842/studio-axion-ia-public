/**
 * FICHE 36 — brancher le rythme de l'IMAGE → VIDÉO (`rythmeVideo.image-video`).
 *
 * ÉTEINT (le défaut : `actif !== true`), les changements d'image et les plans sont rendus TELS QUELS (mêmes valeurs,
 * même tableau de plans), et aucune pose n'est posée : la sortie d'avant la fiche, à l'identique.
 *
 * ALLUMÉ : les instants de changement d'image suivent `densiteA` (courbe d'accroche) SANS changer le nombre d'images —
 * on déplace les changements, on n'en ajoute pas —, et les poses des familles T/P/L ouvertes par la matrice B.3 se
 * posent. Les quatre cas du plan sont couverts : 1080 × 1920 (9:16) et 1920 × 1080 (16:9), durée courte (2 s) et
 * longue (30 s, 90 s).
 *
 * PUR : aucun appel réseau, aucune horloge ; les mots et les plans sont construits à la main.
 */
import { describe, expect, it } from "vitest";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { FamilleEffet } from "@/briques/rythme-video/effets/contrat";
import { EFFETS_PAR_GENERATEUR, effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import type { MotHorodate } from "@/domaine/types";
import {
  EFFETS_POSES_IMAGE_VIDEO,
  EFFETS_SANS_PIECE_IMAGE_VIDEO,
  FAMILLES_POSES_IMAGE_VIDEO,
  GENERATEUR_RYTHME_IMAGE_VIDEO,
  GRAINE_RYTHME_IMAGE_VIDEO,
  NIVEAU_RYTHME_IMAGE_VIDEO,
  PIECES_POSES_IMAGE_VIDEO,
  changementsImageVideo,
  effetsPosablesImageVideo,
  effetsPosesImageVideo,
  niveauRythmeImageVideo,
  plansImageVideo,
  posesRythmeImageVideo,
  ratioDuFormatImageVideo,
  type PlanChangeable,
} from "@/moteurs/montage-image-video/rythme";

/** Les deux formats du plan : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const CAS: readonly { nom: string; format: { largeur: number; hauteur: number } }[] = [
  { nom: "9:16", format: { largeur: 1080, hauteur: 1920 } },
  { nom: "16:9", format: { largeur: 1920, hauteur: 1080 } },
];

/** Durée courte (≤ 2 s) et durées longues. */
const DUREES = [2, 30, 90] as const;

/** Instants internes d'une répartition uniforme en `images` images (donc `images - 1` changements). */
function instantsUniform(dureeSec: number, images: number): number[] {
  return Array.from({ length: Math.max(0, images - 1) }, (_, i) => +((dureeSec * (i + 1)) / images).toFixed(3));
}

/** Plans contigus d'une répartition uniforme en `images` images. */
function plansUniform(dureeSec: number, images: number): (PlanChangeable & { id: string })[] {
  const bornes = [0, ...instantsUniform(dureeSec, images), dureeSec];
  return Array.from({ length: images }, (_, i) => ({ id: `p${i + 1}`, debut: bornes[i], fin: bornes[i + 1] }));
}

/** Nombre de valeurs strictement dans [debut, fin[. */
const dans = (valeurs: readonly number[], debut: number, fin: number): number => valeurs.filter((t) => t >= debut && t < fin).length;

/** Mots réguliers, tous forts (« facture » / « devis ») : le distributeur a de quoi poser les poses. */
function motsHorodates(dureeSec: number): MotHorodate[] {
  const n = Number.isFinite(dureeSec) && dureeSec > 0 ? Math.floor(dureeSec / 0.4) + 1 : 2;
  return Array.from({ length: n }, (_, i) => ({ mot: i % 2 === 0 ? "facture" : "devis", debutSec: +(i * 0.4).toFixed(3), finSec: +(i * 0.4 + 0.3).toFixed(3) }));
}

describe("rythme de l'image → vidéo — la porte est ÉTEINTE par défaut", () => {
  it("éteint : les changements reçus sont rendus identiques (mêmes valeurs, même nombre)", () => {
    for (const { format } of CAS) {
      for (const duree of DUREES) {
        const changements = instantsUniform(duree, 7);
        const rendus = changementsImageVideo({ actif: false, changementsSec: changements, dureeSec: duree, niveau: "dynamique", format });
        expect(rendus).toEqual(changements);
        expect(rendus).toHaveLength(changements.length);
      }
    }
  });

  it("éteint : `plansImageVideo` rend LE MÊME tableau de plans (même référence)", () => {
    const plans = plansUniform(30, 8);
    for (const actif of [undefined, null, false, 0, 1, "true", "oui", {}, []] as unknown[]) {
      const rendus = plansImageVideo({ actif: actif as boolean, plans, dureeSec: 30, niveau: "dynamique" });
      expect(rendus).toBe(plans);
    }
  });

  it("éteint : aucune pose, aucun appel de distribution", () => {
    for (const { format } of CAS) {
      for (const duree of DUREES) {
        expect(posesRythmeImageVideo({ actif: false, mots: motsHorodates(duree), dureeSec: duree, format, niveau: "dynamique" })).toEqual([]);
      }
    }
  });
});

describe("allumé — même nombre d'images, changements déplacés", () => {
  it("le nombre d'images ne change pas, les changements restent ordonnés dans la vidéo", () => {
    for (const { format } of CAS) {
      for (const duree of DUREES) {
        const changements = instantsUniform(duree, 13);
        const rendus = changementsImageVideo({ actif: true, changementsSec: changements, dureeSec: duree, niveau: "standard", format });
        expect(rendus).toHaveLength(changements.length);
        expect(new Set(rendus).size).toBe(rendus.length);
        expect(rendus.every((t) => t > 0 && t < duree)).toBe(true);
        for (let k = 1; k < rendus.length; k += 1) expect(rendus[k]).toBeGreaterThan(rendus[k - 1]);
      }
    }
  });

  it("la courbe ne dépend pas du cadre : 9:16 et 16:9 rendent les mêmes instants", () => {
    for (const duree of DUREES) {
      const changements = instantsUniform(duree, 11);
      const [vertical, horizontal] = CAS.map(({ format }) => changementsImageVideo({ actif: true, changementsSec: changements, dureeSec: duree, niveau: "dynamique", format }));
      expect(vertical).toEqual(horizontal);
    }
  });

  it("vidéo longue : plus de changements dans l'accroche qu'à l'éteint", () => {
    const duree = 30;
    const changements = instantsUniform(duree, 13);
    const accrocheSec = duree * 0.25;
    for (const { format } of CAS) {
      const eteint = changementsImageVideo({ actif: false, changementsSec: changements, dureeSec: duree, niveau: "standard", format });
      const allume = changementsImageVideo({ actif: true, changementsSec: changements, dureeSec: duree, niveau: "standard", format });
      expect(dans(allume, 0, accrocheSec)).toBeGreaterThan(dans(eteint, 0, accrocheSec));
      // Même nombre d'images, et le reste de la vidéo est plus étalé (aucun changement ajouté).
      expect(allume).toHaveLength(eteint.length);
      expect(dans(allume, accrocheSec, duree)).toBeLessThanOrEqual(dans(eteint, accrocheSec, duree) + 1);
    }
  });

  it("vidéo courte (2 s) : même nombre, aucun changement hors de la vidéo", () => {
    const changements = instantsUniform(2, 5);
    const rendus = changementsImageVideo({ actif: true, changementsSec: changements, dureeSec: 2, niveau: "dynamique" });
    expect(rendus).toHaveLength(changements.length);
    expect(rendus.every((t) => t > 0 && t < 2)).toBe(true);
  });

  it("niveaux : « aucun » laisse tout en place ; les autres suivent la MÊME forme de courbe", () => {
    const changements = instantsUniform(30, 13);
    const aucun = changementsImageVideo({ actif: true, changementsSec: changements, dureeSec: 30, niveau: "aucun" });
    expect(aucun).toEqual(changements);
    // `densiteA` ne change que d'échelle entre deux niveaux non nuls : les quantiles (donc les instants) sont les mêmes.
    const sobre = changementsImageVideo({ actif: true, changementsSec: changements, dureeSec: 30, niveau: "sobre" });
    const standard = changementsImageVideo({ actif: true, changementsSec: changements, dureeSec: 30, niveau: "standard" });
    const dynamique = changementsImageVideo({ actif: true, changementsSec: changements, dureeSec: 30, niveau: "dynamique" });
    expect(sobre).toEqual(standard);
    expect(dynamique).toEqual(standard);
    expect(standard).toHaveLength(changements.length);
  });
});

describe("plans de la ligne de temps", () => {
  it("allumé : même nombre de plans, première borne et fin conservées, plans contigus", () => {
    const plans = plansUniform(30, 10);
    const rendus = plansImageVideo({ actif: true, plans, dureeSec: 30, niveau: "standard" });
    expect(rendus).toHaveLength(plans.length);
    expect(rendus[0].debut).toBe(plans[0].debut);
    expect(rendus[rendus.length - 1].fin).toBe(plans[plans.length - 1].fin);
    for (let k = 1; k < rendus.length; k += 1) {
      expect(rendus[k].debut).toBe(rendus[k - 1].fin);
      expect(rendus[k].debut).toBeGreaterThan(rendus[k - 1].debut);
    }
    expect(rendus.every((p) => p.fin > p.debut)).toBe(true);
  });

  it("allumé : les changements de plans suivent la même courbe que ceux des images", () => {
    const plans = plansUniform(30, 10);
    const attendus = changementsImageVideo({ actif: true, changementsSec: plans.slice(1).map((p) => p.debut), dureeSec: 30, niveau: "dynamique" });
    const rendus = plansImageVideo({ actif: true, plans, dureeSec: 30, niveau: "dynamique" });
    expect(rendus.slice(1).map((p) => p.debut)).toEqual(attendus);
  });
});

describe("poses T / P / L", () => {
  it("la table est bien celle des familles T, P et L ouvertes par la matrice B.3", () => {
    expect(GENERATEUR_RYTHME_IMAGE_VIDEO).toBe("image-video");
    expect(FAMILLES_POSES_IMAGE_VIDEO).toEqual(["T", "P", "L"]);
    const parId = new Map(CATALOGUE_EFFETS_RYTHME.map((d) => [d.id, d]));
    for (const id of EFFETS_POSES_IMAGE_VIDEO) {
      const descripteur = parId.get(id);
      expect(descripteur).toBeDefined();
      expect(FAMILLES_POSES_IMAGE_VIDEO).toContain(descripteur!.famille as FamilleEffet);
    }
    // La table est exactement l'union, sur les niveaux, des effets T/P/L que la matrice ouvre au générateur.
    const ouverts = new Set(["sobre", "standard", "dynamique"].flatMap((niveau) => [...effetsPermis(GENERATEUR_RYTHME_IMAGE_VIDEO, niveau)]));
    const attendus = CATALOGUE_EFFETS_RYTHME.filter((d) => ouverts.has(d.id) && (FAMILLES_POSES_IMAGE_VIDEO as readonly string[]).includes(d.famille)).map((d) => d.id);
    expect(EFFETS_POSES_IMAGE_VIDEO).toEqual(attendus);
    // Aucun effet d'une autre famille n'entre dans la table.
    for (const id of EFFETS_POSES_IMAGE_VIDEO) expect(["T", "P", "L"]).toContain(parId.get(id)!.famille);
  });

  it("les poses posables sont la table ∩ matrice ∩ pièces", () => {
    expect(effetsPosablesImageVideo("aucun")).toEqual([]);
    for (const niveau of ["sobre", "standard", "dynamique"] as const) {
      const permis = new Set(effetsPermis(GENERATEUR_RYTHME_IMAGE_VIDEO, niveau));
      const attendus = EFFETS_POSES_IMAGE_VIDEO.filter((id) => permis.has(id) && Object.hasOwn(PIECES_POSES_IMAGE_VIDEO, id));
      expect(effetsPosablesImageVideo(niveau)).toEqual(attendus);
      expect(effetsPosablesImageVideo(niveau)).toEqual(effetsPosesImageVideo(niveau).filter((id) => Object.hasOwn(PIECES_POSES_IMAGE_VIDEO, id)));
    }
    // Les effets sans pièce ne sont jamais posables.
    for (const id of EFFETS_SANS_PIECE_IMAGE_VIDEO) expect(effetsPosablesImageVideo("dynamique")).not.toContain(id);
    // La matrice B.3 ouvre exactement ces familles au générateur ; aucune pose inventée.
    for (const id of EFFETS_POSES_IMAGE_VIDEO) expect(EFFETS_PAR_GENERATEUR["image-video"].dynamique).toContain(id);
  });

  it("allumé : des poses T/P/L se posent, toutes dans la table posable ; éteint, aucune", () => {
    const duree = 30;
    for (const { format } of CAS) {
      const actives = posesRythmeImageVideo({ actif: true, mots: motsHorodates(duree), dureeSec: duree, format, niveau: "dynamique" });
      expect(actives.length).toBeGreaterThan(0);
      const posables = new Set(effetsPosablesImageVideo("dynamique"));
      for (const pose of actives) {
        expect(posables.has(pose.effetId)).toBe(true);
        expect(pose.debutMs).toBeGreaterThanOrEqual(0);
        expect(pose.finMs).toBeGreaterThan(pose.debutMs);
        expect(pose.finMs).toBeLessThanOrEqual(duree * 1000);
      }
      expect(posesRythmeImageVideo({ actif: false, mots: motsHorodates(duree), dureeSec: duree, format, niveau: "dynamique" })).toEqual([]);
    }
  });

  it("déterministe : deux appels identiques rendent exactement les mêmes poses", () => {
    const demande = { actif: true, mots: motsHorodates(30), dureeSec: 30, format: CAS[0].format, niveau: "dynamique" } as const;
    expect(posesRythmeImageVideo(demande)).toEqual(posesRythmeImageVideo(demande));
    expect(GRAINE_RYTHME_IMAGE_VIDEO).toBe(2027);
  });
});

describe("niveaux et cadre", () => {
  it("niveau explicite prioritaire, cran traduit, défaut du générateur", () => {
    expect(NIVEAU_RYTHME_IMAGE_VIDEO).toBe("standard");
    expect(niveauRythmeImageVideo("dynamique", "sobre")).toBe("dynamique");
    expect(niveauRythmeImageVideo(undefined, "dynamique")).toBe("dynamique");
    expect(niveauRythmeImageVideo(undefined, "equilibre")).toBe("standard");
    expect(niveauRythmeImageVideo("inconnu", "inconnu")).toBe("standard");
    expect(niveauRythmeImageVideo()).toBe("standard");
  });

  it("ratio du cadre et totalité des entrées absurdes", () => {
    expect(ratioDuFormatImageVideo(CAS[0].format)).toBe("9:16");
    expect(ratioDuFormatImageVideo(CAS[1].format)).toBe("16:9");
    expect(ratioDuFormatImageVideo(undefined)).toBe("9:16");
    expect(changementsImageVideo({ actif: true, changementsSec: [], dureeSec: 30, niveau: "dynamique" })).toEqual([]);
    expect(changementsImageVideo({ actif: true, changementsSec: [3, 4], dureeSec: Number.NaN, niveau: "dynamique" })).toEqual([3, 4]);
    expect(plansImageVideo({ actif: true, plans: [] as PlanChangeable[], dureeSec: 30, niveau: "dynamique" })).toEqual([]);
    expect(posesRythmeImageVideo({ actif: true, mots: [], dureeSec: 0, niveau: "dynamique" })).toEqual([]);
  });
});
