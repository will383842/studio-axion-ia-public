/**
 * FICHE 33 du plan des effets V4 (« brancher-avocat-v1 ») — `rythmeAvocat`, le rythme du montage avocat.
 *
 * Ce que la fiche exige, et que ces tests vérifient :
 *  - ÉTEINT (le défaut : `rythmeVideo.avocat` absent, ou lecture en échec) → `niveauIntensite: null` et aucune pose :
 *    la courbe d'intensité reçoit `c.intensite.niveau`, soit le comportement d'avant la fiche, à l'identique ;
 *  - ALLUMÉ : le niveau vient de `niveauDepuisDosage(c.dosageMotion?.cran, "avocat")` BORNÉ à sobre|standard — « sobre »
 *    et « equilibre » passent, « dynamique » est RAMENÉ à « standard », « aucun » remonte à « sobre », un cran absent ou
 *    inconnu retombe sur « standard » — puis traduit par `versNiveauIntensite` (« sobre » ou « equilibre ») ;
 *  - les poses sont limitées à `EFFETS_POSABLES_AVOCAT` (`surlignage-groupe`, `etape-fond-flou`, `liste-construite`,
 *    `liste-cascade`) ∩ `effetsPermis("avocat", niveau)` : jamais `noir-blanc-tampon` ni `nuage-papiers`, jamais les
 *    zooms de la prise (`zoom-impact`, `mouvement-continu` : c'est le monteur de l'avocat qui les décide) ;
 *  - les deux sorties de la fiche : 1080 × 1920 (9:16) et 1920 × 1080 (16:9), durée courte (≤ 2 s) et longue ;
 *  - le câblage : `orchestrer` (le seul point branché) reçoit `niveauIntensiteAvocat(c) ?? c.intensite.niveau`, et le
 *    chemin FIGÉ du remixage (`fige: true`) garde `c.intensite.niveau` tel quel.
 *
 * Les tests injectent la lecture : aucun dépôt, aucun service, aucun réseau. Deux appels identiques rendent le même
 * résultat (graine fixe). La règle des poses est éprouvée sur TOUT le catalogue de la liste, pas seulement sur les
 * effets `pret` du jour : elle tiendra quand `surlignage-groupe`, `liste-construite` et `liste-cascade` sortiront.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage, versNiveauIntensite } from "@/briques/rythme-video/correspondances";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import {
  EFFETS_POSABLES_AVOCAT,
  GENERATEUR_RYTHME_AVOCAT,
  GRAINE_RYTHME_AVOCAT,
  NIVEAUX_AVOCAT,
  bornerNiveauAvocat,
  effetsDuRythmeAvocat,
  niveauIntensiteAvocat,
  niveauRythmeAvocat,
  rythmeAvocat,
  type DepsRythmeAvocat,
} from "@/moteurs/montage-avocat/rythme";

/** Les deux sorties de la fiche : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const RATIOS: readonly RatioEffet[] = ["9:16", "16:9"];

/** Durées du montage : courte (≤ 2 s) et longues. */
const DUREES = [1.8, 30, 180] as const;

/** Interrupteur allumé (le réglage lu est `{}` : allumé sans niveau). */
const ALLUME: DepsRythmeAvocat = { lire: async () => ({}) };
/** Interrupteur éteint : c'est le défaut (`lireReglageRythme` rend `null` tant que rien n'est écrit en base). */
const ETEINT: DepsRythmeAvocat = { lire: async () => null };

/** Mots forts du lexique de `estMotFort` (le distributeur les exige pour les poses de la liste). */
const FORTS = ["facture", "devis", "client", "gratuit", "diagnostic", "argent", "temps"] as const;

/**
 * Parole régulière (un mot toutes les 0,5 s), un mot sur trois fort : les appuis du chef d'orchestre tombent sur des
 * mots lisibles, et les poses qui exigent un mot fort en trouvent.
 */
function parole(dureeSec: number, pas = 0.5): MotHorodate[] {
  const mots: MotHorodate[] = [];
  let i = 0;
  for (let t = 0; t + pas <= dureeSec + 1e-9; t += pas, i++) {
    mots.push({ mot: i % 3 === 0 ? FORTS[Math.floor(i / 3) % FORTS.length]! : "et", debutSec: +t.toFixed(3), finSec: +(t + pas * 0.8).toFixed(3) });
  }
  return mots;
}

/** Commande minimale : ce que le rythme lit (le dosage de l'animation). */
function commande(cran?: unknown): Pick<CommandeFabrication, "dosageMotion"> {
  return { dosageMotion: { cran: cran as never, choisiPar: "video" } };
}

/** Le niveau d'intensité que `orchestrer` passe à la courbe : `niveauIntensiteAvocat(c) ?? c.intensite.niveau`. */
async function niveauDeLaCourbe(c: Pick<CommandeFabrication, "dosageMotion" | "intensite">, deps: DepsRythmeAvocat) {
  return (await niveauIntensiteAvocat(c, deps)) ?? c.intensite!.niveau;
}

/* ------------------------------------------------------------------ */
/* 1. Éteint : la sortie d'avant la fiche                              */
/* ------------------------------------------------------------------ */

describe("rythmeAvocat — réglage éteint : la sortie d'avant la fiche, à l'identique", () => {
  for (const ratio of RATIOS) {
    for (const duree of DUREES) {
      it(`${ratio}, ${duree} s : aucune pose, aucun niveau imposé`, async () => {
        const r = await rythmeAvocat(commande("dynamique"), { mots: parole(duree), dureeSec: duree, ratio }, ETEINT);
        expect(r).toEqual({ niveauIntensite: null, poses: [] });
      });
    }
  }

  it("éteint, la courbe reçoit EXACTEMENT `c.intensite.niveau` (le comportement d'aujourd'hui)", async () => {
    for (const niveau of ["sobre", "equilibre", "tres-dynamique"] as const) {
      for (const cran of ["aucun", "sobre", "equilibre", "dynamique", undefined, "inconnu"]) {
        const c = { ...commande(cran), intensite: { niveau, bruitages: {} as never } };
        expect(await niveauDeLaCourbe(c, ETEINT), `${niveau} / ${String(cran)}`).toBe(niveau);
      }
    }
  });

  it("une lecture en échec éteint (jamais allumé sur une panne)", async () => {
    const enPanne: DepsRythmeAvocat = {
      lire: async () => {
        throw new Error("panne");
      },
    };
    expect(await niveauIntensiteAvocat(commande("dynamique"), enPanne)).toBeNull();
    await expect(rythmeAvocat(commande("dynamique"), { mots: parole(30), dureeSec: 30, ratio: "9:16" }, enPanne)).resolves.toEqual({ niveauIntensite: null, poses: [] });
  });

  it("le réglage est lu sur le générateur « avocat », jamais sur une autre clé", async () => {
    const lus: string[] = [];
    const deps: DepsRythmeAvocat = {
      lire: async (generateur) => {
        lus.push(generateur);
        return null;
      },
    };
    await rythmeAvocat(commande("equilibre"), { mots: parole(30), dureeSec: 30, ratio: "9:16" }, deps);
    expect(lus).toEqual(["avocat"]);
    expect(GENERATEUR_RYTHME_AVOCAT).toBe("avocat");
  });
});

/* ------------------------------------------------------------------ */
/* 2. Allumé : le niveau, borné à sobre|standard                        */
/* ------------------------------------------------------------------ */

describe("niveauRythmeAvocat — le cran du dosage, borné à sobre|standard", () => {
  it("les deux bornes de la fiche sont sobre et standard", () => {
    expect(NIVEAUX_AVOCAT).toEqual(["sobre", "standard"]);
  });

  it("chaque cran du dosage : sobre → sobre, equilibre → standard, dynamique RAMENÉ à standard", () => {
    expect(niveauRythmeAvocat("sobre")).toBe("sobre");
    expect(niveauRythmeAvocat("equilibre")).toBe("standard");
    expect(niveauRythmeAvocat("dynamique")).toBe("standard"); // le cran demandé est ramené à la borne haute
    // `niveauDepuisDosage` donne « dynamique » : c'est bien la BORNE qui le ramène, pas la traduction du dosage.
    expect(niveauDepuisDosage("dynamique", "avocat")).toBe("dynamique");
    expect(bornerNiveauAvocat("dynamique")).toBe("standard");
  });

  it("« aucun » remonte à la borne basse, un cran absent ou inconnu retombe sur « standard »", () => {
    expect(niveauRythmeAvocat("aucun")).toBe("sobre");
    expect(niveauRythmeAvocat(undefined)).toBe("standard");
    expect(niveauRythmeAvocat("")).toBe("standard");
    expect(niveauRythmeAvocat("TRES-DYNAMIQUE")).toBe("standard");
    expect(niveauRythmeAvocat(42)).toBe("standard");
  });

  it("la borne est TOTALE : jamais d'exception, jamais hors des deux niveaux", () => {
    for (const valeur of [undefined, null, 0, 1, "", "aucun", "sobre", "equilibre", "dynamique", "inconnu", [], {}, "toString", "__proto__"]) {
      expect(NIVEAUX_AVOCAT, String(valeur)).toContain(bornerNiveauAvocat(valeur));
      expect(NIVEAUX_AVOCAT, String(valeur)).toContain(niveauRythmeAvocat(valeur));
    }
  });

  it("allumé : le niveau d'intensité est « sobre » ou « equilibre », jamais « tres-dynamique »", async () => {
    for (const cran of ["aucun", "sobre", "equilibre", "dynamique", undefined, "inconnu"]) {
      const attendu = versNiveauIntensite(niveauRythmeAvocat(cran));
      const lu = await niveauIntensiteAvocat(commande(cran), ALLUME);
      expect(lu, String(cran)).toBe(attendu);
      expect(["sobre", "equilibre"], String(cran)).toContain(lu);
    }
    expect(await niveauIntensiteAvocat(commande("sobre"), ALLUME)).toBe("sobre");
    expect(await niveauIntensiteAvocat(commande("equilibre"), ALLUME)).toBe("equilibre");
    expect(await niveauIntensiteAvocat(commande("dynamique"), ALLUME)).toBe("equilibre");
    expect(await niveauIntensiteAvocat(commande("aucun"), ALLUME)).toBe("sobre");
  });

  it("le réglage lu ne change pas le niveau : c'est le DOSAGE qui décide (fiche 33)", async () => {
    const avecNiveau: DepsRythmeAvocat = { lire: async () => ({ niveau: "dynamique" }) };
    for (const cran of ["sobre", "equilibre", "dynamique"]) {
      expect(await niveauIntensiteAvocat(commande(cran), avecNiveau)).toBe(await niveauIntensiteAvocat(commande(cran), ALLUME));
    }
  });
});

/* ------------------------------------------------------------------ */
/* 3. Les poses : la liste de la fiche, et rien d'autre                 */
/* ------------------------------------------------------------------ */

describe("effetsDuRythmeAvocat — la liste de la fiche, bornée par la matrice", () => {
  it("la liste est celle de la fiche : surlignage-groupe, etape-fond-flou, liste-construite, liste-cascade", () => {
    expect(EFFETS_POSABLES_AVOCAT).toEqual(["surlignage-groupe", "etape-fond-flou", "liste-construite", "liste-cascade"]);
  });

  it("au niveau borné « standard » : surlignage-groupe et etape-fond-flou ; en « sobre » : etape-fond-flou seul", () => {
    expect(effetsDuRythmeAvocat("sobre")).toEqual(["etape-fond-flou"]);
    expect(effetsDuRythmeAvocat("standard")).toEqual(["surlignage-groupe", "etape-fond-flou"]);
    // « dynamique » n'est jamais atteint (la borne le ramène à standard) : la liste entière y est pourtant prouvée.
    expect([...effetsDuRythmeAvocat("dynamique")].sort()).toEqual([...EFFETS_POSABLES_AVOCAT].sort());
    expect(effetsDuRythmeAvocat("aucun")).toEqual([]);
    expect(effetsDuRythmeAvocat("inconnu")).toEqual([]);
  });

  it("tout id rendu est dans la liste ET permis au générateur, à chaque niveau", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      const permis = new Set(effetsPermis(GENERATEUR_RYTHME_AVOCAT, niveau));
      for (const id of effetsDuRythmeAvocat(niveau)) {
        expect(EFFETS_POSABLES_AVOCAT, `${niveau} / ${id}`).toContain(id);
        expect(permis.has(id), `${niveau} / ${id}`).toBe(true);
      }
    }
  });

  it("jamais `noir-blanc-tampon` ni `nuage-papiers`, à AUCUN niveau", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      expect(effetsDuRythmeAvocat(niveau), niveau).not.toContain("noir-blanc-tampon");
      expect(effetsDuRythmeAvocat(niveau), niveau).not.toContain("nuage-papiers");
    }
  });

  it("jamais les zooms de la prise : ni `zoom-impact` ni `mouvement-continu` (c'est le monteur de l'avocat)", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      expect(effetsDuRythmeAvocat(niveau), niveau).not.toContain("zoom-impact");
      expect(effetsDuRythmeAvocat(niveau), niveau).not.toContain("mouvement-continu");
      for (const id of effetsDuRythmeAvocat(niveau)) {
        const d = CATALOGUE_EFFETS_RYTHME.find((x) => x.id === id)!;
        expect(d.portee, id).not.toBe("camera");
        expect(d.famille, id).not.toBe("L");
      }
    }
  });

  it("la règle tient pour TOUT le catalogue de la liste, pas seulement pour les effets `pret` du jour", () => {
    const tous = CATALOGUE_EFFETS_RYTHME.filter((d) => EFFETS_POSABLES_AVOCAT.includes(d.id));
    expect(tous.map((d) => d.id).sort()).toEqual([...EFFETS_POSABLES_AVOCAT].sort());
    // Aujourd'hui : seul `etape-fond-flou` est `pret` ; les trois autres attendent leur fiche (la liste les garde).
    expect(tous.filter((d) => d.etat === "pret").map((d) => d.id)).toEqual(["etape-fond-flou"]);
    for (const d of tous) expect(["9:16", "16:9"], d.id).toEqual(expect.arrayContaining(d.ratios));
  });
});

/* ------------------------------------------------------------------ */
/* 4. Allumé : les poses du distributeur                                */
/* ------------------------------------------------------------------ */

describe("rythmeAvocat — réglage allumé", () => {
  for (const ratio of RATIOS) {
    for (const duree of DUREES) {
      it(`${ratio}, ${duree} s : les poses restent dans la liste et dans la vidéo`, async () => {
        const r = await rythmeAvocat(commande("equilibre"), { mots: parole(duree), dureeSec: duree, ratio }, ALLUME);
        expect(r.niveauIntensite).toBe("equilibre");
        for (const p of r.poses) {
          expect(EFFETS_POSABLES_AVOCAT, p.effetId).toContain(p.effetId);
          expect(p.debutMs).toBeGreaterThanOrEqual(0);
          expect(p.finMs).toBeGreaterThan(p.debutMs);
          expect(p.finMs).toBeLessThanOrEqual(Math.round(duree * 1000));
          expect(p.motIndex).toBeGreaterThanOrEqual(0);
        }
      });
    }
  }

  it("à « standard », la pose que l'avocat peut recevoir aujourd'hui sort : `etape-fond-flou`", async () => {
    const r = await rythmeAvocat(commande("equilibre"), { mots: parole(60), dureeSec: 60, ratio: "9:16" }, ALLUME);
    expect(r.poses.map((p) => p.effetId)).toContain("etape-fond-flou");
    for (const p of r.poses) expect(p.effetId).toBe("etape-fond-flou"); // les trois autres sont `a-venir`
  });

  it("« dynamique » demandé : les poses sont celles de « standard », jamais celles de « dynamique »", async () => {
    const e = { mots: parole(60), dureeSec: 60, ratio: "9:16" as RatioEffet };
    const demande = await rythmeAvocat(commande("dynamique"), e, ALLUME);
    const borne = await rythmeAvocat(commande("equilibre"), e, ALLUME);
    expect(demande).toEqual(borne);
    expect(demande.niveauIntensite).toBe("equilibre");
    // `liste-construite` et `liste-cascade` ne sont ouverts qu'en dynamique : la borne les écarte.
    expect(demande.poses.map((p) => p.effetId)).not.toContain("liste-cascade");
  });

  it("« aucun » remonté à « sobre » : la liste y est plus courte qu'à « standard »", async () => {
    const e = { mots: parole(60), dureeSec: 60, ratio: "9:16" as RatioEffet };
    const aucun = await rythmeAvocat(commande("aucun"), e, ALLUME);
    expect(aucun.niveauIntensite).toBe("sobre");
    for (const p of aucun.poses) expect(p.effetId).toBe("etape-fond-flou");
  });

  it("les poses sont les mêmes à chaque appel (graine fixe, aucune horloge)", async () => {
    const e = { mots: parole(60), dureeSec: 60, ratio: "9:16" as RatioEffet };
    const premier = await rythmeAvocat(commande("equilibre"), e, ALLUME);
    const second = await rythmeAvocat(commande("equilibre"), e, ALLUME);
    expect(second).toEqual(premier);
    expect(premier.poses.length).toBeGreaterThan(0);
    expect(GRAINE_RYTHME_AVOCAT).toBe(2033);
  });

  it("une durée illisible, nulle ou sans mot ne pose rien (jamais d'exception)", async () => {
    for (const duree of [0, Number.NaN, Number.POSITIVE_INFINITY, -3]) {
      const r = await rythmeAvocat(commande("equilibre"), { mots: parole(2), dureeSec: duree, ratio: "9:16" }, ALLUME);
      expect(r, String(duree)).toEqual({ niveauIntensite: "equilibre", poses: [] });
    }
    const sansMot = await rythmeAvocat(commande("equilibre"), { mots: [], dureeSec: 60, ratio: "9:16" }, ALLUME);
    expect(sansMot.poses).toEqual([]);
    const absurde = await rythmeAvocat(commande("equilibre"), undefined as never, ALLUME);
    expect(absurde).toEqual({ niveauIntensite: "equilibre", poses: [] });
  });

  it("les deux ratios : mêmes bornes, mêmes règles (seuls les appuis changent)", async () => {
    const vertical = await rythmeAvocat(commande("equilibre"), { mots: parole(60), dureeSec: 60, ratio: "9:16" }, ALLUME);
    const horizontal = await rythmeAvocat(commande("equilibre"), { mots: parole(60), dureeSec: 60, ratio: "16:9" }, ALLUME);
    expect(vertical.niveauIntensite).toBe(horizontal.niveauIntensite);
    expect(vertical.poses.length).toBeGreaterThan(0);
    expect(horizontal.poses.length).toBeGreaterThan(0);
    for (const p of [...vertical.poses, ...horizontal.poses]) expect(EFFETS_POSABLES_AVOCAT).toContain(p.effetId);
  });

  it("les autres ratios de l'avocat (4:5, 1:1) ne posent rien : les descripteurs ne les valident pas", async () => {
    for (const ratio of ["4:5", "1:1"] as const) {
      const r = await rythmeAvocat(commande("equilibre"), { mots: parole(60), dureeSec: 60, ratio }, ALLUME);
      expect(r.niveauIntensite, ratio).toBe("equilibre");
      expect(r.poses, ratio).toEqual([]);
    }
  });
});

/* ------------------------------------------------------------------ */
/* 5. Le câblage : `orchestrer`, et le chemin figé laissé tel quel      */
/* ------------------------------------------------------------------ */

describe("câblage du moteur avocat — `orchestrer` seulement, le chemin figé intact", () => {
  const source = readFileSync("src/moteurs/montage-avocat/index.ts", "utf8");

  it("`orchestrer` lit le rythme et retombe sur `c.intensite.niveau` quand l'interrupteur est éteint", () => {
    expect(source).toMatch(/import \{ niveauIntensiteAvocat \} from "\.\/rythme";/);
    expect(source).toMatch(/const niveau = \(await niveauIntensiteAvocat\(c\)\) \?\? c\.intensite\.niveau;/);
    expect(source).toMatch(/async function orchestrer\(/);
    // La courbe reçoit bien ce niveau, et plus la seule valeur de la commande.
    expect(source).toMatch(/return orchestrerMontage\(\{\n\s+niveau,/);
  });

  it("le chemin FIGÉ du remixage garde `c.intensite.niveau` : la fiche n'y touche pas", () => {
    expect(source).toMatch(/niveau: c\.intensite\.niveau, dureeSec: base\.dureeSec,[^\n]*fige: true/);
  });

  it("le budget de commentaires « EFFETS-V4 » de la fiche est tenu (≤ 8 lignes)", () => {
    const lignes = source.split("\n").filter((l) => l.includes("EFFETS-V4"));
    expect(lignes.length).toBeGreaterThan(0);
    expect(lignes.length).toBeLessThanOrEqual(8);
    for (const l of lignes) expect(l).toMatch(/EFFETS-V4 \(fiche 33\)/);
  });
});

/* ------------------------------------------------------------------ */
/* 6. Pureté du fichier                                                 */
/* ------------------------------------------------------------------ */

describe("pureté du fichier", () => {
  const source = readFileSync(new URL("../../src/moteurs/montage-avocat/rythme.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun Math.random", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:/);
  });

  it("aucun import relatif : les alias `@/` sont seuls employés", () => {
    const imports = source.match(/^import .*$/gm) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const ligne of imports) expect(ligne).not.toMatch(/from "\./);
  });

  it("ne lève jamais : aucun `throw` dans le module", () => {
    expect(source).not.toMatch(/\bthrow\b/);
  });
});
