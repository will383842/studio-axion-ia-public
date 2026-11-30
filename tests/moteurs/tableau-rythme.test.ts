/**
 * FICHE 35 du plan des effets V4 (« brancher-tableau-anime-v1 ») — le rythme du tableau animé.
 *
 * Ce que la fiche exige, et que ces tests vérifient :
 *  - ÉTEINT (le défaut : `rythmeVideo.tableau-anime` absent, ou lecture en échec) → `niveau: null` et aucune pose : la
 *    fiche du tableau est rendue TELLE QUELLE (même objet), la chaîne fait ce qu'elle faisait avant la fiche ;
 *  - ALLUMÉ : le niveau vient de `niveauDepuisDosage(cran, "tableau-anime")` et les poses sont limitées à la liste de
 *    la fiche (`liste-construite`, `liste-cascade`, `etape-fond-flou`, `fin-logo-noir`) ∩
 *    `effetsPermis("tableau-anime", niveau)` — un PLAFOND : `etape-fond-flou` n'est jamais permis (il exige un visage
 *    filmé), et la matrice n'ouvre `liste-construite` et `liste-cascade` qu'à « dynamique » ;
 *  - le générateur du DOSAGE est « tableau » (la correspondance de `par-generateur.ts`), celui du rythme
 *    « tableau-anime » ;
 *  - JAMAIS PENDANT QU'UN DESSIN SE TRACE : une pose qui recouvre un intervalle de tracé de dessin (marge comprise)
 *    est écartée, à l'allumage comme à l'écriture sur la fiche ;
 *  - AUCUNE COUPE AJOUTÉE : aucun effet de portée « coupe » n'est posé, et la fiche ne reçoit jamais de scène de plus ;
 *  - une pose que la fiche REFUSE est abandonnée : la fiche rendue n'a jamais plus de manquements qu'avant ;
 *  - les deux sorties de la fiche : 1080 × 1920 (9:16) et 1920 × 1080 (16:9), durée courte (≤ 2 s) et longue.
 *
 * Les tests injectent la lecture : aucun dépôt, aucun service, aucun réseau. Deux appels identiques rendent le même
 * résultat (graine fixe). La règle des poses est éprouvée sur TOUT le catalogue de la liste, pas seulement sur les
 * effets `pret` du jour : elle tiendra quand ces effets sortiront.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { DOSAGE_DU_GENERATEUR, effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { validerFicheTableau, type FicheTableau } from "@/moteurs/montage-tableau/fiche";
import { DUREES_TRACE_MS, instantAncre, tempsScenes, type ContexteTableau } from "@/moteurs/montage-tableau/regles";
import { reparerRythme } from "@/moteurs/montage-tableau/rythme";
import {
  EFFETS_POSABLES_TABLEAU,
  GENERATEUR_DOSAGE_TABLEAU,
  GENERATEUR_RYTHME_TABLEAU,
  GRAINE_RYTHME_TABLEAU,
  MARGE_DESSIN_MS,
  NIVEAU_POSE_TABLEAU,
  ROLE_POSE_TABLEAU,
  TEXTE_POSE_MAX,
  effetsDuRythmeTableau,
  intervallesDeDessin,
  niveauRythmeTableau,
  posesHorsDessin,
  poserRythmeSurFiche,
  ratioDeLaFiche,
  rythmeTableau,
  seRecouvre,
  type DepsRythmeTableau,
} from "@/moteurs/montage-tableau/rythme-effets";
import { a } from "../tableau/style-v2/temoin-formation";
import { contexteHabitude, ficheHabitude } from "../tableau/rythme/temoin-habitude";

/** Les deux sorties de la fiche : 1080 × 1920 (9:16) et 1920 × 1080 (16:9) — le ratio de la fiche du tableau. */
const RATIOS: { ratio: RatioEffet; largeur: number; hauteur: number }[] = [
  { ratio: "9:16", largeur: 1080, hauteur: 1920 },
  { ratio: "16:9", largeur: 1920, hauteur: 1080 },
];

/** Interrupteur allumé (le réglage lu est `{}` : allumé sans niveau — c'est le DOSAGE qui décide). */
const ALLUME: DepsRythmeTableau = { lire: async () => ({}) };
/** Interrupteur éteint : c'est le défaut (`lireReglageRythme` rend `null` tant que rien n'est écrit en base). */
const ETEINT: DepsRythmeTableau = { lire: async () => null };

/** La fiche LONGUE des tests : le témoin de l'essai réel n° 3, réparé (toutes les règles passent), au ratio demandé. */
function ficheLongue(ratio: RatioEffet): FicheTableau {
  return { ...reparerRythme(ficheHabitude()), ratio };
}

/** Le texte de la fiche COURTE : 1,9 s au débit du tableau (16,9 caractères par seconde). */
const TEXTE_COURT = "Facture payée en trois minutes.";

/** Une fiche COURTE (une scène, une ligne écrite, un dessin) : sa durée dite tient sous les 2 s. */
function ficheCourte(ratio: RatioEffet): FicheTableau {
  return {
    version: "fiche-scenes/1",
    formatId: "tableau-anime",
    videoId: "temoin-court",
    versionId: "b1",
    habillage: "blocs/2",
    stylo: "crayon/1",
    ratio,
    structure: "demonstration",
    serie: { code: "formation", nom: "Formation" },
    douleur: "La facture part trop tard.",
    gesteMinute: "Dictez la facture à l'IA.",
    appelId: null,
    scenes: [
      {
        id: "s01",
        role: "accroche",
        page: 1,
        texteDit: TEXTE_COURT,
        elements: [
          { id: "e01", type: "ligne", texte: "Facture payée en 3 minutes", niveau: "titre", role: "titre", ancre: 0 },
          { id: "e02", type: "dessin", dessinId: "chrono", cote: "droite", ancre: a(TEXTE_COURT, "trois") },
        ],
        ecrans: [{ moment: "accroche", gabarit: "accroche-cases", etiquette: "Le constat" }],
      },
    ],
  } as FicheTableau;
}

/** Une fiche « reference/3 » d'une page, avec le VISUEL tracé au crayon de la fiche 34 des maquettes (PEPS). */
function ficheReference3(): FicheTableau {
  const texte = "Un visuel se dessine sur la page, puis le bloc arrive.";
  return {
    ...ficheCourte("9:16"),
    habillage: "reference/3",
    scenes: [
      {
        id: "s01",
        role: "accroche",
        page: 1,
        texteDit: texte,
        elements: [{ id: "e01", type: "ligne", texte: "Le visuel de la page", niveau: "titre", role: "titre", bloc: "titre", ancre: 0 }],
        gabarit: { role: "accroche", visuel: { id: "chrono", ancre: a(texte, "dessine") } },
      },
    ],
  } as FicheTableau;
}

/** Une pose fabriquée (le catalogue ne pose rien aujourd'hui : la règle se prouve sur des poses fabriquées). */
const pose = (effetId: string, debutMs: number, finMs: number): PoseEffet => ({ effetId, debutMs, finMs, motIndex: 0, zone: "bas" });

/** Les scènes d'une fiche, réduites à ce qui doit rester INCHANGÉ (identifiants, bornes, éléments). */
const scenes = (f: FicheTableau) => f.scenes.map((s) => `${s.id}:${s.debutMs ?? "-"}-${s.finMs ?? "-"}:${s.elements.map((e) => e.id).join(",")}`);

/** Les lignes posées par le rythme (préfixe `ry-`), avec la scène qui les porte. */
const lignesPosees = (f: FicheTableau) =>
  f.scenes.flatMap((s) => s.elements.filter((e) => e.id.startsWith("ry-")).map((e) => ({ scene: s, element: e })));

/** Le nombre de manquements d'une fiche (0 quand elle passe toutes les règles). */
function manquements(f: FicheTableau, contexte: ContexteTableau): number {
  const r = validerFicheTableau(f, contexte);
  return r.ok ? 0 : r.problemes.length;
}

/** L'instant (ms) du mot n° `i` d'une scène, sur les temps estimés de la fiche. */
function instantDuMot(f: FicheTableau, sceneId: string, i: number): number {
  const t = tempsScenes(f).find((x) => x.scene.id === sceneId)!;
  return Math.round(instantAncre(t, i));
}

/** Le premier mot FORT d'une scène (le distributeur n'y pose que des effets qui l'exigent) et son instant. */
function motFortDe(f: FicheTableau, sceneId: string): { i: number; ms: number } {
  const t = tempsScenes(f).find((x) => x.scene.id === sceneId)!;
  for (let i = 0; i < t.mots.length; i++) if (/facture|devis|client|gratuit|diagnostic|argent|temps|semaine/i.test(t.mots[i]!)) return { i, ms: Math.round(instantAncre(t, i)) };
  return { i: 0, ms: Math.round(instantAncre(t, 0)) };
}

/* ------------------------------------------------------------------ */
/* 1. Éteint : la sortie d'avant la fiche                               */
/* ------------------------------------------------------------------ */

describe("rythmeTableau — réglage éteint : la sortie d'avant la fiche", () => {
  for (const { ratio } of RATIOS) {
    for (const [nom, fiche] of [
      ["courte (≤ 2 s)", ficheCourte(ratio)],
      ["longue", ficheLongue(ratio)],
    ] as const) {
      it(`${ratio}, fiche ${nom} : aucune pose, aucun niveau imposé`, async () => {
        await expect(rythmeTableau({ fiche, cran: "dynamique" }, ETEINT)).resolves.toEqual({ niveau: null, poses: [] });
      });
    }
  }

  it("une lecture en échec éteint (jamais allumé sur une panne)", async () => {
    const enPanne: DepsRythmeTableau = {
      lire: async () => {
        throw new Error("panne");
      },
    };
    await expect(rythmeTableau({ fiche: ficheLongue("9:16"), cran: "dynamique" }, enPanne)).resolves.toEqual({ niveau: null, poses: [] });
    const quiLeveToutCourt: DepsRythmeTableau = {
      lire: () => {
        throw new Error("panne synchrone");
      },
    };
    await expect(rythmeTableau({ fiche: ficheLongue("9:16"), cran: "dynamique" }, quiLeveToutCourt)).resolves.toEqual({ niveau: null, poses: [] });
  });

  it("le réglage est lu sur le générateur « tableau-anime », jamais sur une autre clé", async () => {
    const lus: string[] = [];
    const deps: DepsRythmeTableau = {
      lire: async (generateur) => {
        lus.push(generateur);
        return null;
      },
    };
    await rythmeTableau({ fiche: ficheLongue("9:16"), cran: "equilibre" }, deps);
    expect(lus).toEqual(["tableau-anime"]);
    expect(GENERATEUR_RYTHME_TABLEAU).toBe("tableau-anime");
  });

  it("éteint, la fiche est rendue À L'IDENTIQUE (même objet, scènes et éléments compris)", async () => {
    const fiche = ficheLongue("9:16");
    const avant = scenes(fiche);
    const r = await rythmeTableau({ fiche, cran: "dynamique" }, ETEINT);
    const apres = poserRythmeSurFiche(fiche, r.poses, contexteHabitude());
    expect(apres).toBe(fiche);
    expect(scenes(apres)).toEqual(avant);
    expect(JSON.stringify(apres)).toBe(JSON.stringify(fiche));
  });

  it("sans contexte, aucune pose n'est écrite : la fiche est rendue telle quelle (même objet)", () => {
    const fiche = ficheLongue("9:16");
    expect(poserRythmeSurFiche(fiche, [pose("liste-cascade", 1_000, 2_000)])).toBe(fiche);
    expect(poserRythmeSurFiche(fiche, [])).toBe(fiche);
  });

  it("une entrée absurde ne pose rien et ne lève jamais", async () => {
    await expect(rythmeTableau(undefined as never, ALLUME)).resolves.toEqual({ niveau: "standard", poses: [] });
    await expect(rythmeTableau({ fiche: undefined as never }, ALLUME)).resolves.toEqual({ niveau: "standard", poses: [] });
    const fiche = ficheLongue("16:9");
    expect(poserRythmeSurFiche(undefined as never, [pose("liste-cascade", 1_000, 2_000)], contexteHabitude())).toBeUndefined();
    expect(poserRythmeSurFiche(fiche, undefined as never, contexteHabitude())).toBe(fiche);
    expect(poserRythmeSurFiche(fiche, [undefined as never, null as never], contexteHabitude())).toBe(fiche);
  });
});

/* ------------------------------------------------------------------ */
/* 2. Le générateur, le niveau, et la liste de la fiche                 */
/* ------------------------------------------------------------------ */

describe("le générateur du tableau : « tableau-anime » au rythme, « tableau » au dosage", () => {
  it("la correspondance vient de `par-generateur.ts`, jamais d'une clé recopiée", () => {
    expect(GENERATEUR_DOSAGE_TABLEAU).toBe("tableau");
    expect(DOSAGE_DU_GENERATEUR["tableau-anime"]).toBe("tableau");
    expect(GENERATEUR_DOSAGE_TABLEAU).toBe(DOSAGE_DU_GENERATEUR[GENERATEUR_RYTHME_TABLEAU]);
    // Les deux noms ne sont PAS les mêmes : le tableau animé s'appelle « tableau » côté dosage.
    expect(GENERATEUR_DOSAGE_TABLEAU).not.toBe(GENERATEUR_RYTHME_TABLEAU);
  });

  it("chaque cran du dosage : sobre → sobre, equilibre → standard, dynamique → dynamique", () => {
    for (const cran of ["sobre", "equilibre", "dynamique"] as const) {
      expect(niveauRythmeTableau(cran), cran).toBe(niveauDepuisDosage(cran, GENERATEUR_RYTHME_TABLEAU));
    }
    expect(niveauRythmeTableau("sobre")).toBe("sobre");
    expect(niveauRythmeTableau("equilibre")).toBe("standard");
    expect(niveauRythmeTableau("dynamique")).toBe("dynamique");
  });

  it("un cran absent ou inconnu retombe sur « standard », sans jamais lever", () => {
    for (const cran of [undefined, null, "", "inconnu", 42, [], {}, "toString", "__proto__"]) {
      expect(["aucun", ...NIVEAUX_RYTHME], String(cran)).toContain(niveauRythmeTableau(cran));
      expect(niveauRythmeTableau(cran), String(cran)).toBe("standard");
    }
  });
});

describe("effetsDuRythmeTableau — la liste de la fiche, bornée par la matrice", () => {
  it("la liste est celle de la fiche : liste-construite, liste-cascade, etape-fond-flou, fin-logo-noir", () => {
    expect(EFFETS_POSABLES_TABLEAU).toEqual(["liste-construite", "liste-cascade", "etape-fond-flou", "fin-logo-noir"]);
    for (const id of EFFETS_POSABLES_TABLEAU) expect(CATALOGUE_EFFETS_RYTHME.map((d) => d.id), id).toContain(id);
  });

  it("à « standard » : `fin-logo-noir` seul ; à « dynamique » : les deux listes et lui", () => {
    expect(effetsDuRythmeTableau("sobre")).toEqual(["fin-logo-noir"]);
    expect(effetsDuRythmeTableau("standard")).toEqual(["fin-logo-noir"]);
    expect(effetsDuRythmeTableau("dynamique")).toEqual(["liste-construite", "liste-cascade", "fin-logo-noir"]);
  });

  it("tout id rendu est dans la liste ET permis au générateur, à chaque niveau", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      const permis = new Set(effetsPermis(GENERATEUR_RYTHME_TABLEAU, niveau));
      for (const id of effetsDuRythmeTableau(niveau)) {
        expect(EFFETS_POSABLES_TABLEAU, `${niveau} / ${id}`).toContain(id);
        expect(permis.has(id), `${niveau} / ${id}`).toBe(true);
      }
    }
  });

  it("AUCUNE coupe : jamais un effet de portée « coupe », à aucun niveau", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      expect(effetsDuRythmeTableau(niveau), niveau).not.toContain("coupe-franche");
      for (const id of effetsDuRythmeTableau(niveau)) {
        expect(CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id)!.portee, `${niveau} / ${id}`).not.toBe("coupe");
      }
    }
  });

  it("jamais `etape-fond-flou` : il exige un visage filmé, le tableau n'en a aucun", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) expect(effetsDuRythmeTableau(niveau), niveau).not.toContain("etape-fond-flou");
    const d = CATALOGUE_EFFETS_RYTHME.find((x) => x.id === "etape-fond-flou")!;
    expect([d.exigeVisage, d.exigeVideoFacecam]).toEqual([true, true]);
    // La liste le PORTE (c'est un plafond) : c'est la matrice qui le ferme au tableau animé.
    expect(EFFETS_POSABLES_TABLEAU).toContain("etape-fond-flou");
  });

  it("« aucun » et un niveau inconnu n'ouvrent rien", () => {
    expect(effetsDuRythmeTableau("aucun")).toEqual([]);
    expect(effetsDuRythmeTableau("inconnu")).toEqual([]);
    expect(effetsDuRythmeTableau(undefined)).toEqual([]);
  });

  it("l'escalier ne redescend jamais : sobre ⊆ standard ⊆ dynamique", () => {
    const sobre = effetsDuRythmeTableau("sobre");
    const standard = effetsDuRythmeTableau("standard");
    const dynamique = effetsDuRythmeTableau("dynamique");
    for (const id of sobre) expect(standard, id).toContain(id);
    for (const id of standard) expect(dynamique, id).toContain(id);
  });

  it("la règle tient pour TOUT le catalogue de la liste, pas seulement pour les effets `pret` du jour", () => {
    const tous = CATALOGUE_EFFETS_RYTHME.filter((d) => EFFETS_POSABLES_TABLEAU.includes(d.id));
    expect(tous.map((d) => d.id)).toEqual(EFFETS_POSABLES_TABLEAU);
    expect(tous.every((d) => d.portee !== "coupe")).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* 3. Jamais pendant qu'un dessin se trace                              */
/* ------------------------------------------------------------------ */

describe("intervallesDeDessin — les tracés de la fiche", () => {
  it("un intervalle par élément « dessin », à l'instant de son ancre, de la durée du tracé", () => {
    const fiche = ficheCourte("9:16");
    const dessins = fiche.scenes[0]!.elements.filter((e) => e.type === "dessin");
    const intervalles = intervallesDeDessin(fiche);
    expect(intervalles).toHaveLength(dessins.length);
    const attendu = instantDuMot(fiche, "s01", a(TEXTE_COURT, "trois"));
    expect(intervalles[0]).toEqual({ debutMs: attendu, finMs: attendu + DUREES_TRACE_MS.dessin });
    for (const i of intervalles) expect(i.finMs).toBeGreaterThan(i.debutMs);
  });

  it("la fiche longue : un intervalle par dessin de chaque scène (s01, s02, s03, s04, s05, s06, s07, s09)", () => {
    const fiche = ficheLongue("16:9");
    const nbDessins = fiche.scenes.reduce((t, s) => t + s.elements.filter((e) => e.type === "dessin").length, 0);
    expect(nbDessins).toBeGreaterThan(0);
    expect(intervallesDeDessin(fiche)).toHaveLength(nbDessins);
    // Triés par début, et tous dans la vidéo.
    const debuts = intervallesDeDessin(fiche).map((i) => i.debutMs);
    expect(debuts).toEqual([...debuts].sort((a, b) => a - b));
    expect(debuts.every((d) => d >= 0)).toBe(true);
  });

  it("« reference/3 » : le VISUEL d'une page se dessine aussi (même durée de tracé)", () => {
    const fiche = ficheReference3();
    const intervalles = intervallesDeDessin(fiche);
    expect(intervalles).toHaveLength(1);
    const attendu = instantDuMot(fiche, "s01", a("Un visuel se dessine sur la page, puis le bloc arrive.", "dessine"));
    expect(intervalles[0]).toEqual({ debutMs: attendu, finMs: attendu + DUREES_TRACE_MS.dessin });
  });

  it("sans dessin (ou fiche illisible) : aucun intervalle, et jamais d'exception", () => {
    const sansDessin = { ...ficheCourte("9:16"), scenes: ficheCourte("9:16").scenes.map((s) => ({ ...s, elements: s.elements.filter((e) => e.type !== "dessin") })) } as FicheTableau;
    expect(intervallesDeDessin(sansDessin)).toEqual([]);
    for (const absurde of [undefined, null, {}, { scenes: null }, { scenes: [] }]) {
      expect(intervallesDeDessin(absurde as never)).toEqual([]);
    }
  });
});

describe("posesHorsDessin — une pose ne tombe jamais pendant qu'un dessin se trace", () => {
  const fiche = ficheCourte("9:16");
  const dessin = intervallesDeDessin(fiche)[0]!;

  it("une pose sur un tracé de dessin est ÉCARTÉE ; une pose ailleurs est gardée", () => {
    const dessus = pose("liste-cascade", dessin.debutMs, dessin.debutMs + 600);
    const avant = pose("liste-cascade", Math.max(0, dessin.debutMs - 1_000), Math.max(1, dessin.debutMs - 400));
    expect(posesHorsDessin(fiche, [dessus])).toEqual([]);
    expect(posesHorsDessin(fiche, [avant])).toEqual([avant]);
    expect(posesHorsDessin(fiche, [avant, dessus])).toEqual([avant]);
  });

  it("la marge est de 200 ms de part et d'autre du tracé", () => {
    expect(MARGE_DESSIN_MS).toBe(200);
    // Une pose qui s'arrête juste avant la marge passe ; une pose qui la mord est écartée.
    const juste = pose("liste-cascade", dessin.debutMs - MARGE_DESSIN_MS - 400, dessin.debutMs - MARGE_DESSIN_MS);
    const mord = pose("liste-cascade", dessin.debutMs - MARGE_DESSIN_MS - 400, dessin.debutMs - MARGE_DESSIN_MS + 1);
    expect(posesHorsDessin(fiche, [juste])).toEqual([juste]);
    expect(posesHorsDessin(fiche, [mord])).toEqual([]);
    // Le recouvrement est STRICT : se toucher bord à bord n'en est pas un.
    expect(seRecouvre({ debutMs: 0, finMs: 100 }, { debutMs: 100, finMs: 200 })).toBe(false);
    expect(seRecouvre({ debutMs: 0, finMs: 101 }, { debutMs: 100, finMs: 200 })).toBe(true);
    expect(seRecouvre({ debutMs: 0, finMs: 100 }, { debutMs: 100, finMs: 200 }, 1)).toBe(true);
  });

  it("sans pose ou sans dessin : la liste reçue, telle quelle ; une pose illisible est écartée", () => {
    const sansDessin = { ...fiche, scenes: [] } as FicheTableau;
    const p = pose("liste-cascade", 0, 500);
    expect(posesHorsDessin(fiche, [])).toEqual([]);
    expect(posesHorsDessin(sansDessin, [p])).toEqual([p]);
    expect(posesHorsDessin(fiche, [pose("liste-cascade", Number.NaN, 500)])).toEqual([]);
    expect(posesHorsDessin(fiche, [pose("liste-cascade", 0, Number.POSITIVE_INFINITY)])).toEqual([]);
    expect(posesHorsDessin(fiche, undefined as never)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* 4. Allumé : les poses du distributeur                                */
/* ------------------------------------------------------------------ */

describe("rythmeTableau — réglage allumé", () => {
  for (const { ratio } of RATIOS) {
    for (const [nom, fiche] of [
      ["courte (≤ 2 s)", ficheCourte(ratio)],
      ["longue", ficheLongue(ratio)],
    ] as const) {
      it(`${ratio}, fiche ${nom} : le niveau suit le dosage, les poses restent dans la liste et dans la vidéo`, async () => {
        const r = await rythmeTableau({ fiche, cran: "dynamique" }, ALLUME);
        expect(r.niveau).toBe("dynamique");
        expect(ratioDeLaFiche(fiche)).toBe(ratio);
        const dureeMs = Math.round(tempsScenes(fiche).at(-1)!.finMs);
        for (const p of r.poses) {
          expect(EFFETS_POSABLES_TABLEAU, p.effetId).toContain(p.effetId);
          expect(p.debutMs).toBeGreaterThanOrEqual(0);
          expect(p.finMs).toBeGreaterThan(p.debutMs);
          expect(p.finMs).toBeLessThanOrEqual(dureeMs);
        }
      });
    }
  }

  it("les poses sont les mêmes à chaque appel (graine fixe, aucune horloge)", async () => {
    const fiche = ficheLongue("9:16");
    const premier = await rythmeTableau({ fiche, cran: "dynamique" }, ALLUME);
    const second = await rythmeTableau({ fiche, cran: "dynamique" }, ALLUME);
    expect(second).toEqual(premier);
    expect(GRAINE_RYTHME_TABLEAU).toBe(2035);
  });

  it("le réglage lu ne change pas le niveau : c'est le DOSAGE qui décide", async () => {
    const avecNiveau: DepsRythmeTableau = { lire: async () => ({ niveau: "dynamique" }) };
    for (const cran of ["sobre", "equilibre", "dynamique"]) {
      const a1 = await rythmeTableau({ fiche: ficheLongue("9:16"), cran }, avecNiveau);
      const b1 = await rythmeTableau({ fiche: ficheLongue("9:16"), cran }, ALLUME);
      expect(a1, cran).toEqual(b1);
    }
  });

  it("aujourd'hui, aucune pose ne sort — et c'est la conséquence de la règle, pas un oubli", async () => {
    // ÉTAT DOCUMENTÉ (même esprit que les fiches 31 à 34) : les effets de la liste sont tous `a-venir` dans le
    // catalogue, et le distributeur n'accepte que `pret`. La règle, elle, est tenue pour TOUT le catalogue (tests
    // ci-dessus) et le restera quand ces effets deviendront `pret` : la preuve est faite plus bas, de bout en bout.
    for (const ratio of ["9:16", "16:9"] as const) {
      const r = await rythmeTableau({ fiche: ficheLongue(ratio), cran: "dynamique" }, ALLUME);
      expect(r.poses, ratio).toEqual([]);
    }
    const permis = effetsDuRythmeTableau("dynamique");
    expect(permis.length).toBeGreaterThan(0);
    const tous = CATALOGUE_EFFETS_RYTHME.filter((d) => permis.includes(d.id));
    expect(tous.map((d) => d.id)).toEqual(permis);
    expect(tous.every((d) => d.etat === "a-venir")).toBe(true);
  });

  it("une fiche sans mot, sans durée ou illisible ne pose rien (jamais d'exception)", async () => {
    for (const absurde of [undefined, null, {}, { scenes: [] }, { scenes: [{ id: "s01", page: 1, texteDit: "", elements: [] }] }]) {
      await expect(rythmeTableau({ fiche: absurde as never, cran: "dynamique" }, ALLUME)).resolves.toEqual({ niveau: "dynamique", poses: [] });
    }
  });
});

/* ------------------------------------------------------------------ */
/* 5. Les poses écrites sur la fiche                                    */
/* ------------------------------------------------------------------ */

describe("poserRythmeSurFiche — une ligne par pose, au mot où elle commence", () => {
  const contexte = contexteHabitude();
  const fiche = ficheLongue("9:16");

  /** Une pose dans la scène `s03`, au mot fort, hors de tout tracé de dessin. */
  const poseEnS03 = (dureeMs = 1_200): PoseEffet => {
    const { ms } = motFortDe(fiche, "s03");
    return pose("liste-cascade", ms, ms + dureeMs);
  };

  it("la fiche longue est valide (le socle des tests d'écriture)", () => {
    expect(manquements(fiche, contexte)).toBe(0);
  });

  it("aucune pose : la MÊME fiche est rendue (éteint = identique)", () => {
    expect(poserRythmeSurFiche(fiche, [], contexte)).toBe(fiche);
    expect(poserRythmeSurFiche(fiche, [pose("inconnu", 1_000, 2_000)], contexte)).toBe(fiche);
  });

  it("une pose écrite : une LIGNE de plus, au mot de la pose, avec les mots DITS recopiés", () => {
    const p = poseEnS03();
    const apres = poserRythmeSurFiche(fiche, [p], contexte);
    expect(apres).not.toBe(fiche);
    const posees = lignesPosees(apres);
    expect(posees).toHaveLength(1);
    const { scene, element } = posees[0]!;
    expect(scene.id).toBe("s03");
    expect(element.type).toBe("ligne");
    expect(element.id).toMatch(/^ry-liste-cascade-\d+$/);
    const ligne = element as { texte: string; ancre: number; niveau: string; role: string };
    expect(ligne.niveau).toBe(NIVEAU_POSE_TABLEAU);
    expect(ligne.role).toBe(ROLE_POSE_TABLEAU);
    expect(ligne.texte.length).toBeLessThanOrEqual(TEXTE_POSE_MAX);
    // Le texte est recopié des mots DITS de la scène, à partir du mot de la pose : rien n'est inventé.
    const dits = tempsScenes(apres).find((t) => t.scene.id === "s03")!.mots;
    expect(dits.slice(ligne.ancre, ligne.ancre + ligne.texte.split(" ").length).join(" ")).toBe(ligne.texte);
    // Les scènes existantes gardent leurs identifiants et leurs éléments, dans l'ordre (la ligne s'insère à sa place).
    for (const s of apres.scenes) {
      const avant = fiche.scenes.find((x) => x.id === s.id)!;
      expect(s.elements.filter((e) => !e.id.startsWith("ry-")).map((e) => e.id), s.id).toEqual(avant.elements.map((e) => e.id));
    }
  });

  it("AUCUNE coupe ajoutée : ni scène de plus, ni scène déplacée, ni effet de portée « coupe »", () => {
    const apres = poserRythmeSurFiche(fiche, [pose("coupe-franche", 1_000, 2_000), poseEnS03()], contexte);
    expect(apres.scenes.map((s) => s.id)).toEqual(fiche.scenes.map((s) => s.id));
    expect(lignesPosees(apres).every((x) => x.element.id.startsWith("ry-liste-cascade-"))).toBe(true);
    // Les bornes des scènes ne bougent pas d'un millimètre (mêmes objets `debutMs` / `finMs`).
    for (const s of apres.scenes) {
      const avant = fiche.scenes.find((x) => x.id === s.id)!;
      expect([s.debutMs, s.finMs, s.page, s.role], s.id).toEqual([avant.debutMs, avant.finMs, avant.page, avant.role]);
    }
  });

  it("une pose pendant qu'un dessin se trace est abandonnée (règle de la fiche)", () => {
    const dessin = intervallesDeDessin(fiche)[0]!;
    const dessus = pose("liste-cascade", dessin.debutMs, dessin.debutMs + 600);
    expect(poserRythmeSurFiche(fiche, [dessus], contexte)).toBe(fiche);
    const mord = pose("liste-cascade", dessin.debutMs - 1_000, dessin.debutMs - MARGE_DESSIN_MS + 1);
    expect(poserRythmeSurFiche(fiche, [mord], contexte)).toBe(fiche);
  });

  it("un effet inconnu, hors liste ou de portée « coupe » est abandonné", () => {
    for (const id of ["", "effet-inconnu", "toString", "__proto__", "noir-blanc-tampon", "zoom-impact", "etape-fond-flou", "coupe-franche"]) {
      expect(poserRythmeSurFiche(fiche, [pose(id, 1_000, 2_200)], contexte), id).toBe(fiche);
    }
  });

  it("une pose hors de la vidéo, sans mot dit ou illisible est abandonnée", () => {
    const finMs = Math.round(tempsScenes(fiche).at(-1)!.finMs);
    expect(poserRythmeSurFiche(fiche, [pose("liste-cascade", finMs + 1_000, finMs + 2_200)], contexte)).toBe(fiche);
    expect(poserRythmeSurFiche(fiche, [pose("liste-cascade", Number.NaN, 2_200)], contexte)).toBe(fiche);
    expect(poserRythmeSurFiche(fiche, [pose("liste-cascade", -5_000, -4_000)], contexte)).toBe(fiche);
  });

  it("la fiche rendue n'a JAMAIS plus de manquements qu'avant (une pose que la fiche refuse est abandonnée)", () => {
    const avant = manquements(fiche, contexte);
    expect(avant).toBe(0);
    // Beaucoup de poses d'un coup : la page ne peut pas toutes les prendre, aucune ne doit faire refuser la fiche.
    const posees = Array.from({ length: 24 }, (_x, i) => pose(i % 2 ? "liste-cascade" : "fin-logo-noir", 2_000 + i * 3_000, 3_200 + i * 3_000));
    const apres = poserRythmeSurFiche(fiche, posees, contexte);
    expect(manquements(apres, contexte)).toBe(0);
    const poseesDansLaFiche = lignesPosees(apres);
    expect(poseesDansLaFiche.length).toBeGreaterThan(0);
    const ts = tempsScenes(apres);
    for (const { scene, element } of poseesDansLaFiche) {
      // La page ne dépasse jamais 6 éléments, le texte est écrit, et l'ancre tombe sur un mot DIT de sa scène.
      expect(scene.elements.length, scene.id).toBeLessThanOrEqual(6);
      expect((element as { texte: string }).texte.trim()).not.toBe("");
      const t = ts.find((x) => x.scene.id === scene.id)!;
      const ancre = (element as { ancre: number }).ancre;
      expect(ancre, element.id).toBeGreaterThanOrEqual(0);
      expect(ancre, element.id).toBeLessThan(t.mots.length);
    }
  });

  it("deux poses au même endroit : la PREMIÈRE est écrite, la seconde abandonnée (jamais deux lignes au même endroit)", () => {
    const p = poseEnS03();
    const seule = lignesPosees(poserRythmeSurFiche(fiche, [p], contexte));
    expect(seule).toHaveLength(1);
    const deux = lignesPosees(poserRythmeSurFiche(fiche, [p, { ...p, effetId: "liste-construite" }], contexte));
    expect(deux).toHaveLength(1);
    expect(deux[0]!.element.id).toMatch(/^ry-liste-cascade-\d+$/);
    // Deux poses qui se chevauchent à moitié : la première gardée, la seconde abandonnée.
    const chevauchantes = lignesPosees(poserRythmeSurFiche(fiche, [p, pose("liste-construite", p.debutMs + 300, p.finMs + 900)], contexte));
    expect(chevauchantes).toHaveLength(1);
  });

  it("les deux ratios : même règle, la ligne se pose de la même façon", () => {
    for (const { ratio } of RATIOS) {
      const f = ficheLongue(ratio);
      const { ms } = motFortDe(f, "s03");
      const apres = poserRythmeSurFiche(f, [pose("liste-cascade", ms, ms + 1_200)], contexte);
      expect(lignesPosees(apres).length, ratio).toBe(lignesPosees(poserRythmeSurFiche(fiche, [poseEnS03()], contexte)).length);
      expect(manquements(apres, contexte), ratio).toBe(0);
    }
  });

  it("durée courte (≤ 2 s) : la fiche courte ne reçoit rien de plus qu'avant (aucun manquement de plus)", () => {
    for (const { ratio } of RATIOS) {
      const f = ficheCourte(ratio);
      expect(tempsScenes(f).at(-1)!.finMs).toBeLessThanOrEqual(2_000);
      const avant = manquements(f, contexte);
      const apres = poserRythmeSurFiche(f, [pose("liste-cascade", 0, 600)], contexte);
      expect(manquements(apres, contexte), ratio).toBeLessThanOrEqual(avant);
      expect(apres.scenes.map((s) => s.id)).toEqual(f.scenes.map((s) => s.id));
    }
  });

  it("« reference/3 » : la ligne posée sans `bloc` est refusée par le style, donc la pose est abandonnée", () => {
    const f = ficheReference3();
    expect(poserRythmeSurFiche(f, [pose("liste-cascade", 0, 600)], contexte)).toBe(f);
  });

  it("quand les effets de la liste deviennent `pret`, leurs poses se posent hors des dessins", () => {
    // La règle est prouvée de bout en bout : distribution des poses (descripteurs passés à `pret`), filtre des tracés,
    // puis écriture sur la fiche. Aujourd'hui, le distributeur n'en pose aucune (tous `a-venir`) : la règle est prête.
    const prets = CATALOGUE_EFFETS_RYTHME.map((d) => (EFFETS_POSABLES_TABLEAU.includes(d.id) ? { ...d, etat: "pret" as const } : d));
    for (const { ratio } of RATIOS) {
      const f = ficheLongue(ratio);
      const ts = tempsScenes(f);
      const dureeMs = Math.round(ts.at(-1)!.finMs);
      const appuis = ts.flatMap((t) => t.mots.map((mot, i) => ({ mot, debutMs: Math.round(instantAncre(t, i)) })));
      const permis = effetsDuRythmeTableau("dynamique");
      const plan = planifierRythme({
        dureeMs,
        format: ratio === "16:9" ? "horizontal" : "vertical",
        generateur: GENERATEUR_RYTHME_TABLEAU,
        niveau: "dynamique",
        motsMs: appuis.map((m) => m.debutMs),
      });
      const posees = distribuerEffets({
        instants: depuisPlanificateur(plan),
        mots: appuis,
        dureeMs,
        niveau: "dynamique",
        ratio,
        permis,
        catalogue: prets,
        graine: GRAINE_RYTHME_TABLEAU,
      });
      expect(posees.length, ratio).toBeGreaterThan(0);
      // Aucune pose n'est une coupe, et aucune ne tombe pendant qu'un dessin se trace.
      for (const p of posees) expect(CATALOGUE_EFFETS_RYTHME.find((d) => d.id === p.effetId)!.portee, p.effetId).not.toBe("coupe");
      const horsDessin = posesHorsDessin(f, posees);
      const dessins = intervallesDeDessin(f);
      for (const p of horsDessin) expect(dessins.some((d) => seRecouvre(p, d, MARGE_DESSIN_MS)), `${p.effetId}@${p.debutMs}`).toBe(false);
      // L'écriture sur la fiche ne pose que des poses hors dessin, et ne fait jamais refuser la fiche.
      const apres = poserRythmeSurFiche(f, posees, contexte);
      expect(manquements(apres, contexte), ratio).toBe(0);
      expect(apres.scenes.map((s) => s.id)).toEqual(f.scenes.map((s) => s.id));
      for (const { scene, element } of lignesPosees(apres)) {
        const t = tempsScenes(apres).find((x) => x.scene.id === scene.id)!;
        const ancre = (element as { ancre: number }).ancre;
        expect(ancre).toBeGreaterThanOrEqual(0);
        expect(ancre).toBeLessThan(t.mots.length);
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* 6. Le câblage : `fabriquerTableau`                                   */
/* ------------------------------------------------------------------ */

describe("câblage du tableau — le rythme posé derrière l'interrupteur, éteint par défaut", () => {
  const source = readFileSync("src/moteurs/montage-tableau/fabriquer.ts", "utf8");

  it("`fabriquer.ts` appelle le rythme et pose les poses sur la fiche validée", () => {
    expect(source).toMatch(/import \{ poserRythmeSurFiche, rythmeTableau, type DepsRythmeTableau \} from "\.\/rythme-effets";/);
    expect(source).toMatch(/await rythmeTableau\(\{ fiche: ficheValidee, cran: o\.rythme\?\.cran \}/);
    expect(source).toMatch(/const fiche = poserRythmeSurFiche\(ficheValidee, rythme\.poses, o\.contexte\);/);
    // L'étape « fiche » garde son empreinte d'avant : le rythme ne change aucune clé de reprise.
    expect(source).toMatch(/const ficheValidee = await etape\("fiche", empreinte\("fiche", brute, o\.contexte\)/);
  });

  it("le budget de commentaires « EFFETS-V4 » de la fiche est tenu (≤ 10 lignes)", () => {
    const lignes = source.split("\n").filter((l) => l.includes("EFFETS-V4"));
    expect(lignes.length).toBeGreaterThan(0);
    expect(lignes.length).toBeLessThanOrEqual(10);
    for (const l of lignes) expect(l).toMatch(/EFFETS-V4 \(fiche 35\)/);
  });

  it("le moteur passe le cran du dosage au rythme, et rien d'autre", () => {
    const index = readFileSync("src/moteurs/montage-tableau/index.ts", "utf8");
    expect(index).toMatch(/EFFETS-V4 \(fiche 35\)/);
    expect(index).toMatch(/\.\.\.\(reste\.rythme === undefined && commande\.dosageMotion\?\.cran \? \{ rythme: \{ cran: commande\.dosageMotion\.cran \} \} : \{\}\)/);
    // Aucun autre appelant ne fixe le rythme : le défaut (interrupteur éteint) reste le défaut.
    expect(index.split("rythme:").length).toBe(2);
  });
});

/* ------------------------------------------------------------------ */
/* 7. Pureté du fichier                                                 */
/* ------------------------------------------------------------------ */

describe("pureté du fichier", () => {
  const source = readFileSync(new URL("../../src/moteurs/montage-tableau/rythme-effets.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun Math.random", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:/);
  });

  it("aucun import d'un AUTRE moteur : le sien est importé en relatif (`./`), jamais par `@/moteurs/`", () => {
    // Même règle que l'isolement du moteur (`tests/tableau/regles/fiche.test.ts`) : un fichier de `montage-tableau`
    // importe ses voisins en relatif, et n'importe AUCUN autre moteur.
    const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const i of imports) expect(i).not.toMatch(/^@\/moteurs\/|^\.\.\//);
    expect(imports).toContain("./fiche");
    expect(imports).toContain("./regles");
  });

  it("ne lève jamais : aucun `throw` dans le module", () => {
    expect(source).not.toMatch(/\bthrow\b/);
  });

  it("le ratio vient de la fiche, jamais d'une valeur en dur", () => {
    expect(ratioDeLaFiche({ ratio: "9:16" })).toBe("9:16");
    expect(ratioDeLaFiche({ ratio: "16:9" })).toBe("16:9");
    expect(ratioDeLaFiche({ ratio: "4:5" })).toBe("4:5");
    expect(ratioDeLaFiche({} as never)).toBe("9:16");
  });

  it("le fichier de la fiche est bien `rythme-effets.ts` : `rythme.ts` reste la réparation du rythme (règle 16)", () => {
    // La fiche demandait `rythme.ts` : ce chemin est déjà pris par la réparation du rythme d'une fiche, que cinq
    // modules du moteur importent. Le module de la fiche vit donc à côté, et `rythme.ts` garde son rôle.
    const reparation = readFileSync(new URL("../../src/moteurs/montage-tableau/rythme.ts", import.meta.url), "utf8");
    expect(reparation).toMatch(/RÉPARATION AUTOMATIQUE DU RYTHME \(règle 16/);
    expect(reparation).toMatch(/export function reparerRythme/);
    expect(source).toMatch(/export async function rythmeTableau/);
  });
});
