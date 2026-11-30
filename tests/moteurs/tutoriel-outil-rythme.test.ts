/**
 * FICHE 37 du plan des effets V4 (« brancher-tutoriel-outil-v1 ») — le rythme du tutoriel d'outil.
 *
 * Ce que la fiche exige, et que ces tests vérifient :
 *  - ÉTEINT (le défaut : `rythmeVideo.tutoriel-outil` absent, ou lecture en échec) → `niveau: null` et AUCUN champ
 *    `rythme` sur le parcours : le parcours est EXACTEMENT celui d'avant la fiche ;
 *  - ALLUMÉ : le niveau vient du cran du dosage, et les effets posables sont la liste de la fiche (`etape-fond-flou`,
 *    `surlignage-groupe`, `capture-fond-flou`, `liste-*`, logos d'outils) ∩ ce que la matrice B.3 ouvre au générateur :
 *    « sobre » n'ouvre rien de cette liste, « standard » ouvre le surlignage, la capture et les logos, « dynamique »
 *    ouvre en plus les deux listes ; `etape-fond-flou` n'est JAMAIS ouvert (il exige un visage filmé) ;
 *  - RIEN SUR LA ZONE DE L'ÉCRAN FILMÉ : un effet dont la boîte recouvrirait la zone que l'étape montre est écarté ;
 *    les portées sans boîte (« coupe », « camera ») restent permises ;
 *  - MODE SANS VOIX (`modeVoix === "sans-voix"`) → AUCUN effet calé sur des mots : `posesDuRythmeTutorielOutil` rend [] ;
 *  - les logos d'outils viennent de `briques/motion/logos-outils` et le REPLI EN TEXTE SEUL est la règle quand le
 *    dessin manque (manifeste vide, logo inconnu, droit absent) ;
 *  - tout est éprouvé en 1080 × 1920 (9:16) ET 1920 × 1080 (16:9), durée courte (≤ 2 s) et longue.
 *
 * Les tests injectent la lecture : aucun dépôt, aucun service, aucun réseau. Deux appels identiques rendent le même
 * résultat (graine fixe). La règle des poses est éprouvée sur TOUT le catalogue de la liste, pas seulement sur les
 * effets `pret` du jour : elle tiendra quand ces effets sortiront.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MANIFESTE_LOGOS } from "@/briques/motion/logos-outils";
import type { EntreeLogoOutil } from "@/briques/motion/logos-outils/manifeste";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";
import { DROITS } from "@/briques/droits";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage } from "@/briques/rythme-video/correspondances";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { DOSAGE_DU_GENERATEUR, effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import type { MotAppui } from "@/briques/rythme-video/distributeur";
import type { ParcoursTutoriel } from "@/moteurs/montage-tutoriel-outil/equipe/realisateur";
import {
  avecRythmeTutoriel,
  EFFETS_PERMIS_TUTORIEL_OUTIL,
  EFFETS_POSABLES_TUTORIEL_OUTIL,
  effetsDuRythmeTutorielOutil,
  effetsPlaceablesTutorielOutil,
  GENERATEUR_DOSAGE_TUTORIEL_OUTIL,
  GENERATEUR_RYTHME_TUTORIEL_OUTIL,
  GRAINE_RYTHME_TUTORIEL_OUTIL,
  horsZoneEcranFilme,
  logosOutilsPoses,
  niveauRythmeTutorielOutil,
  posesDuRythmeTutorielOutil,
  ratioDuCadre,
  rythmeTutorielOutil,
  zoneEcranFilme,
  type DepsRythmeTutorielOutil,
} from "@/moteurs/montage-tutoriel-outil/rythme";
import { MODE_SANS_VOIX } from "@/formats/tutoriel-outil/mode-sans-voix";

/** Interrupteur allumé (le réglage lu est `{}` : allumé sans niveau — c'est le DOSAGE qui décide). */
const ALLUME: DepsRythmeTutorielOutil = { lire: async () => ({}) };
/** Interrupteur éteint : c'est le défaut (`lireReglageRythme` rend `null` tant que rien n'est écrit en base). */
const ETEINT: DepsRythmeTutorielOutil = { lire: async () => null };

/** Les deux sorties de la fiche : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const RATIOS: { ratio: RatioEffet; largeur: number; hauteur: number }[] = [
  { ratio: "9:16", largeur: 1080, hauteur: 1920 },
  { ratio: "16:9", largeur: 1920, hauteur: 1080 },
];

/** Mots DITS témoins : un mot fort toutes les deux entrées (les effets de la liste exigent un mot fort). */
const motsTemoins = (dureeMs: number): MotAppui[] =>
  Array.from({ length: Math.max(1, Math.floor(dureeMs / 500)) }, (_x, i) => ({ mot: i % 2 === 0 ? "outil" : "et", debutMs: i * 500 }));

/** Le catalogue de la liste passé à `pret` : la règle est prouvée de bout en bout, comme si les effets étaient sortis. */
const CATALOGUE_PRET = CATALOGUE_EFFETS_RYTHME.map((d) => (EFFETS_POSABLES_TUTORIEL_OUTIL.includes(d.id) ? { ...d, etat: "pret" as const } : d));

/** Un parcours témoin : la forme du réalisateur, sans passer par lui (le rythme ne lit que ce qu'il ajoute). */
const PARCOURS: ParcoursTutoriel = {
  version: "parcours-tutoriel.v1",
  gabarits: ["G-Journee"],
  scenario: { version: "scenario-maquette.v1", maquette: "essai", largeur: 1080, hauteur: 1350, etapes: [] },
  plansDessines: [],
  gestes: [],
  empreinte: "empreinte-temoin",
} as unknown as ParcoursTutoriel;

/** Une entrée de manifeste complète (les champs que `controlerEntreeLogo` exige), pour éprouver le repli texte. */
const entreeManifeste = (extra: Partial<EntreeLogoOutil> = {}): EntreeLogoOutil => ({
  id: "outil-temoin",
  nature: "outil",
  outil: "Outil témoin",
  source: "https://exemple.test/outil",
  adresse: "https://exemple.test/logo.svg",
  adresseCharte: "https://exemple.test/charte",
  dateRecuperation: "2026-01-05",
  versionSource: "v1",
  licenceFichier: "licence.txt",
  reglesCharte: "regles.txt",
  charte: { fond: "#ffffff" },
  preuve: "preuves/outil-temoin.txt",
  empreinteSha256: "a".repeat(64),
  risque: "aucun",
  statut: "valide",
  validePar: "Williams",
  dateValidation: "2026-01-06",
  droitId: "droit-inexistant-du-registre",
  ...extra,
});

/** Un dessin témoin : la forme des logos d'outils (une vue et des nœuds). */
const DESSIN: DessinLogo = { vue: [0, 0, 24, 24], noeuds: [["path", { d: "M0 0h24v24H0z" }]] };

/* ------------------------------------------------------------------ */
/* 1. Éteint : la sortie d'avant la fiche                                */
/* ------------------------------------------------------------------ */

describe("rythmeTutorielOutil — réglage éteint : la sortie d'avant la fiche", () => {
  it("éteint : aucun niveau (le défaut), même avec un cran dynamique", async () => {
    for (const cran of ["sobre", "equilibre", "dynamique", undefined, "inconnu"]) {
      await expect(rythmeTutorielOutil(cran, ETEINT), String(cran)).resolves.toEqual({ niveau: null });
    }
  });

  it("une lecture en échec éteint (jamais allumé sur une panne)", async () => {
    const enPanne: DepsRythmeTutorielOutil = {
      lire: async () => {
        throw new Error("panne");
      },
    };
    await expect(rythmeTutorielOutil("dynamique", enPanne)).resolves.toEqual({ niveau: null });
    const quiLeveToutCourt: DepsRythmeTutorielOutil = {
      lire: () => {
        throw new Error("panne synchrone");
      },
    };
    await expect(rythmeTutorielOutil("dynamique", quiLeveToutCourt)).resolves.toEqual({ niveau: null });
  });

  it("le réglage est lu sur le générateur « tutoriel-outil », jamais sur une autre clé", async () => {
    const lus: string[] = [];
    const deps: DepsRythmeTutorielOutil = {
      lire: async (generateur) => {
        lus.push(generateur);
        return null;
      },
    };
    await rythmeTutorielOutil("dynamique", deps);
    expect(lus).toEqual(["tutoriel-outil"]);
    expect(GENERATEUR_RYTHME_TUTORIEL_OUTIL).toBe("tutoriel-outil");
  });

  it("éteint, le parcours est rendu À L'IDENTIQUE (aucun champ `rythme`)", () => {
    expect(PARCOURS.rythme).toBeUndefined();
    const allume = avecRythmeTutoriel(PARCOURS, { niveau: "standard", sansVoix: false });
    expect(allume.rythme).toEqual({ niveau: "standard", sansVoix: false });
    // La ligne allumée garde tout le reste : seuls le champ `rythme` s'ajoute, et les mêmes objets voyagent.
    expect({ ...allume, rythme: undefined }).toEqual({ ...PARCOURS, rythme: undefined });
    expect(allume.gabarits).toBe(PARCOURS.gabarits);
    expect(allume.gestes).toBe(PARCOURS.gestes);
    expect(allume.empreinte).toBe(PARCOURS.empreinte);
  });

  it("une entrée absurde ne lève jamais et n'ouvre rien", () => {
    expect(posesDuRythmeTutorielOutil(undefined as never)).toEqual([]);
    expect(posesDuRythmeTutorielOutil({} as never)).toEqual([]);
    expect(effetsDuRythmeTutorielOutil(undefined)).toEqual([]);
    expect(effetsDuRythmeTutorielOutil(null)).toEqual([]);
    expect(effetsDuRythmeTutorielOutil("inconnu")).toEqual([]);
    expect(zoneEcranFilme(undefined)).toBeNull();
    expect(zoneEcranFilme(null)).toBeNull();
    expect(zoneEcranFilme({ x: 0, y: 0, largeur: 0, hauteur: 10 })).toBeNull();
    expect(zoneEcranFilme({ x: Number.NaN, y: 0, largeur: 10, hauteur: 10 })).toBeNull();
    expect(ratioDuCadre(undefined)).toBe("9:16");
    expect(ratioDuCadre({ largeur: 0, hauteur: 0 })).toBe("9:16");
    expect(ratioDuCadre({ largeur: "1080", hauteur: 1920 })).toBe("9:16");
    expect(logosOutilsPoses(undefined as never)).toEqual([]);
    expect(logosOutilsPoses([42 as never, ""])).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* 2. Le générateur, le niveau et la liste de la fiche                   */
/* ------------------------------------------------------------------ */

describe("le générateur du tutoriel : « tutoriel-outil » au rythme comme au dosage", () => {
  it("la correspondance vient de `par-generateur.ts`, jamais d'une clé recopiée", () => {
    expect(GENERATEUR_DOSAGE_TUTORIEL_OUTIL).toBe("tutoriel-outil");
    expect(DOSAGE_DU_GENERATEUR["tutoriel-outil"]).toBe("tutoriel-outil");
    expect(GENERATEUR_DOSAGE_TUTORIEL_OUTIL).toBe(DOSAGE_DU_GENERATEUR[GENERATEUR_RYTHME_TUTORIEL_OUTIL]);
  });

  it("chaque cran du dosage : sobre → sobre, equilibre → standard, dynamique → dynamique", () => {
    for (const cran of ["sobre", "equilibre", "dynamique"] as const) {
      expect(niveauRythmeTutorielOutil(cran), cran).toBe(niveauDepuisDosage(cran, GENERATEUR_RYTHME_TUTORIEL_OUTIL));
    }
    expect(niveauRythmeTutorielOutil("sobre")).toBe("sobre");
    expect(niveauRythmeTutorielOutil("equilibre")).toBe("standard");
    expect(niveauRythmeTutorielOutil("dynamique")).toBe("dynamique");
  });

  it("allumé : le niveau vient du cran du dosage, pas du niveau écrit dans le réglage", async () => {
    for (const cran of ["sobre", "equilibre", "dynamique"]) {
      await expect(rythmeTutorielOutil(cran, ALLUME), cran).resolves.toEqual({ niveau: niveauRythmeTutorielOutil(cran) });
    }
    const avecNiveau: DepsRythmeTutorielOutil = { lire: async () => ({ niveau: "dynamique" }) };
    await expect(rythmeTutorielOutil("sobre", avecNiveau)).resolves.toEqual({ niveau: "sobre" });
    await expect(rythmeTutorielOutil(undefined, ALLUME)).resolves.toEqual({ niveau: "standard" });
  });

  it("un cran absent ou inconnu retombe sur « standard », sans jamais lever", () => {
    for (const cran of [undefined, null, "", "inconnu", 42, [], {}, "toString", "__proto__"]) {
      expect(["aucun", ...NIVEAUX_RYTHME], String(cran)).toContain(niveauRythmeTutorielOutil(cran));
      expect(niveauRythmeTutorielOutil(cran), String(cran)).toBe("standard");
    }
  });

  it("la liste de la fiche est celle du catalogue, dans l'ordre du catalogue", () => {
    // Les six familles d'effets que la fiche nomme : les fonds flous (étape, capture), le surlignage, les deux listes
    // et les logos d'outils.
    expect([...EFFETS_POSABLES_TUTORIEL_OUTIL].sort()).toEqual(["capture-fond-flou", "etape-fond-flou", "liste-cascade", "liste-construite", "rangee-logos", "surlignage-groupe"]);
    expect(EFFETS_POSABLES_TUTORIEL_OUTIL).toEqual(CATALOGUE_EFFETS_RYTHME.filter((d) => EFFETS_POSABLES_TUTORIEL_OUTIL.includes(d.id)).map((d) => d.id));
    for (const id of EFFETS_POSABLES_TUTORIEL_OUTIL) expect(CATALOGUE_EFFETS_RYTHME.map((d) => d.id), id).toContain(id);
  });

  it("tout id rendu est dans la liste ET permis au générateur, à chaque niveau", () => {
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      const permis = new Set(effetsPermis(GENERATEUR_RYTHME_TUTORIEL_OUTIL, niveau));
      for (const id of effetsDuRythmeTutorielOutil(niveau)) {
        expect(EFFETS_POSABLES_TUTORIEL_OUTIL, `${niveau} / ${id}`).toContain(id);
        expect(permis.has(id), `${niveau} / ${id}`).toBe(true);
      }
    }
  });

  it("« aucun » et un niveau inconnu n'ouvrent rien ; l'escalier ne redescend jamais", () => {
    expect(effetsDuRythmeTutorielOutil("aucun")).toEqual([]);
    expect(effetsDuRythmeTutorielOutil("inconnu")).toEqual([]);
    expect(effetsDuRythmeTutorielOutil(undefined)).toEqual([]);
    const sobre = effetsDuRythmeTutorielOutil("sobre");
    const standard = effetsDuRythmeTutorielOutil("standard");
    const dynamique = effetsDuRythmeTutorielOutil("dynamique");
    for (const id of sobre) expect(standard, id).toContain(id);
    for (const id of standard) expect(dynamique, id).toContain(id);
    expect(dynamique.length).toBeGreaterThan(standard.length);
  });

  it("allumé sobre : la matrice n'ouvre rien de la liste (aucun effet n'est posable)", () => {
    expect(effetsDuRythmeTutorielOutil("sobre")).toEqual([]);
    expect(effetsPlaceablesTutorielOutil("9:16", "sobre")).toEqual([]);
    expect(effetsPlaceablesTutorielOutil("16:9", "sobre")).toEqual([]);
  });

  it("allumé standard : le surlignage, la capture et les logos d'outils (les deux listes attendent « dynamique »)", () => {
    for (const { ratio } of RATIOS) {
      expect(effetsDuRythmeTutorielOutil("standard"), ratio).toEqual(["surlignage-groupe", "rangee-logos", "capture-fond-flou"]);
      expect(effetsPlaceablesTutorielOutil(ratio, "standard"), ratio).toEqual(["surlignage-groupe", "rangee-logos", "capture-fond-flou"]);
    }
    expect(effetsDuRythmeTutorielOutil("dynamique")).toEqual(["surlignage-groupe", "rangee-logos", "capture-fond-flou", "liste-construite", "liste-cascade"]);
  });

  it("`etape-fond-flou` n'est JAMAIS posé : il exige un visage filmé, et le tutoriel ne filme personne", () => {
    const descripteur = CATALOGUE_EFFETS_RYTHME.find((d) => d.id === "etape-fond-flou")!;
    expect(descripteur.exigeVisage).toBe(true);
    expect(descripteur.exigeVideoFacecam).toBe(true);
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      expect(effetsDuRythmeTutorielOutil(niveau), niveau).not.toContain("etape-fond-flou");
      expect(effetsPlaceablesTutorielOutil("9:16", niveau), niveau).not.toContain("etape-fond-flou");
    }
    // Il est bien dans la liste de la fiche : c'est la MATRICE qui le refuse, pas un oubli de la liste.
    expect(EFFETS_POSABLES_TUTORIEL_OUTIL).toContain("etape-fond-flou");
  });

  it("la liste permise est l'union des niveaux (le plafond de ce que la matrice ouvre un jour)", () => {
    expect(EFFETS_PERMIS_TUTORIEL_OUTIL).toEqual(["surlignage-groupe", "rangee-logos", "capture-fond-flou", "liste-construite", "liste-cascade"]);
    for (const niveau of ["aucun", ...NIVEAUX_RYTHME]) {
      for (const id of effetsDuRythmeTutorielOutil(niveau)) expect(EFFETS_PERMIS_TUTORIEL_OUTIL, `${niveau} / ${id}`).toContain(id);
    }
  });
});

/* ------------------------------------------------------------------ */
/* 3. Rien sur la zone de l'écran filmé                                  */
/* ------------------------------------------------------------------ */

describe("la zone de l'écran filmé — aucun effet posé dessus", () => {
  it("la zone est le rectangle de l'étape, borné au cadre ; une zone illisible n'interdit rien", () => {
    expect(zoneEcranFilme({ x: 10, y: 20, largeur: 30, hauteur: 15 })).toEqual({ x: 10, y: 20, largeur: 30, hauteur: 15 });
    // Bornée au cadre : une zone qui déborde ne sort pas de l'image.
    expect(zoneEcranFilme({ x: -10, y: -10, largeur: 130, hauteur: 130 })).toEqual({ x: 0, y: 0, largeur: 100, hauteur: 100 });
    expect(horsZoneEcranFilme(CATALOGUE_EFFETS_RYTHME[0]!, "9:16", null)).toBe(true);
  });

  it("une zone qui couvre le cadre écarte tous les effets de la liste (aucune portée sans boîte)", () => {
    const cadreEntier = { x: 0, y: 0, largeur: 100, hauteur: 100 };
    for (const { ratio } of RATIOS) {
      expect(effetsPlaceablesTutorielOutil(ratio, "dynamique", cadreEntier), ratio).toEqual([]);
    }
    for (const id of effetsDuRythmeTutorielOutil("dynamique")) {
      const d = CATALOGUE_EFFETS_RYTHME.find((x) => x.id === id)!;
      expect(horsZoneEcranFilme(d, "9:16", zoneEcranFilme(cadreEntier)), id).toBe(false);
    }
  });

  it("les portées SANS boîte restent permises, même sous une zone qui couvre le cadre", () => {
    const coupe = CATALOGUE_EFFETS_RYTHME.find((d) => d.id === "coupe-franche")!;
    expect(coupe.portee).toBe("coupe");
    expect(horsZoneEcranFilme(coupe, "9:16", zoneEcranFilme({ x: 0, y: 0, largeur: 100, hauteur: 100 }))).toBe(true);
  });

  it("une zone hors de l'aire des calques ne retire rien : la boîte est posée à côté", () => {
    // 9:16 : les calques vivent dans la moitié HAUTE ; une zone dans le bas ne les gêne pas.
    const bas = { x: 20, y: 70, largeur: 60, hauteur: 20 };
    expect(effetsPlaceablesTutorielOutil("9:16", "standard", bas)).toEqual(["surlignage-groupe", "rangee-logos", "capture-fond-flou"]);
    // 16:9 : les calques vivent dans la bande latérale libre ; une zone à gauche laisse la bande de droite.
    const gauche = { x: 0, y: 0, largeur: 20, hauteur: 100 };
    expect(effetsPlaceablesTutorielOutil("16:9", "standard", gauche)).toEqual(["surlignage-groupe", "rangee-logos", "capture-fond-flou"]);
  });

  it("une zone au milieu du cadre retire les calques qui n'ont plus de place", () => {
    // 9:16 : une zone qui occupe toute la moitié haute ne laisse aucun calque, à aucun niveau de la liste.
    const moitieHaute = { x: 0, y: 0, largeur: 100, hauteur: 50 };
    expect(effetsPlaceablesTutorielOutil("9:16", "dynamique", moitieHaute)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* 4. Les poses : mots dits, mode sans voix, deux ratios                  */
/* ------------------------------------------------------------------ */

describe("posesDuRythmeTutorielOutil — les poses de la liste, calées sur les mots dits", () => {
  it("MODE SANS VOIX : aucun effet calé sur des mots, à aucun niveau ni ratio", () => {
    expect(MODE_SANS_VOIX).toBe("sans-voix");
    for (const { ratio } of RATIOS) {
      for (const niveau of ["sobre", "standard", "dynamique"] as const) {
        for (const dureeMs of [2000, 60000]) {
          const entree = { mots: motsTemoins(dureeMs), dureeMs, ratio, niveau, sansVoix: true, catalogue: CATALOGUE_PRET };
          expect(posesDuRythmeTutorielOutil(entree), `${ratio} ${niveau} ${dureeMs}`).toEqual([]);
        }
      }
    }
    // Le mode sans voix ne change QUE les poses : le niveau reste celui du cran du dosage.
    expect(niveauRythmeTutorielOutil("dynamique")).toBe("dynamique");
  });

  it("sans mot, sans durée ou illisible : rien n'est posé (et rien ne lève)", () => {
    const base = { ratio: "9:16" as RatioEffet, niveau: "dynamique" as const, catalogue: CATALOGUE_PRET };
    expect(posesDuRythmeTutorielOutil({ ...base, mots: [], dureeMs: 20000 })).toEqual([]);
    expect(posesDuRythmeTutorielOutil({ ...base, mots: motsTemoins(20000), dureeMs: 0 })).toEqual([]);
    expect(posesDuRythmeTutorielOutil({ ...base, mots: motsTemoins(20000), dureeMs: Number.NaN })).toEqual([]);
    expect(posesDuRythmeTutorielOutil({ ...base, mots: undefined as never, dureeMs: 20000 })).toEqual([]);
  });

  it("aujourd'hui, aucune pose ne sort — et c'est la conséquence de la règle, pas un oubli", () => {
    // ÉTAT DOCUMENTÉ (même esprit que les fiches 31 à 36) : les effets de la liste sont tous `a-venir` dans le
    // catalogue, et le distributeur n'accepte que `pret`. La règle, elle, est tenue pour TOUT le catalogue.
    for (const { ratio } of RATIOS) {
      for (const dureeMs of [2000, 60000]) {
        expect(posesDuRythmeTutorielOutil({ mots: motsTemoins(dureeMs), dureeMs, ratio, niveau: "dynamique" }), `${ratio} ${dureeMs}`).toEqual([]);
      }
    }
    const permis = effetsDuRythmeTutorielOutil("dynamique");
    expect(permis.length).toBeGreaterThan(0);
    expect(CATALOGUE_EFFETS_RYTHME.filter((d) => permis.includes(d.id)).every((d) => d.etat === "a-venir")).toBe(true);
  });

  it("la règle tient pour TOUT le catalogue de la liste, quand ces effets deviennent `pret`", () => {
    for (const { ratio } of RATIOS) {
      // Une durée courte (2 s) peut n'avoir aucun appui hors coupe selon le format : c'est le PLANIFICATEUR qui décide
      // des appuis, pas cette fiche. Chaque ratio doit en poser au moins une sur les trois durées éprouvées.
      let total = 0;
      for (const dureeMs of [2000, 20000, 60000]) {
        const mots = motsTemoins(dureeMs);
        const zone = { x: 20, y: 70, largeur: 60, hauteur: 20 };
        const posees = posesDuRythmeTutorielOutil({ mots, dureeMs, ratio, niveau: "dynamique", catalogue: CATALOGUE_PRET, zone });
        total += posees.length;
        for (const p of posees) {
          const descripteur = CATALOGUE_EFFETS_RYTHME.find((d) => d.id === p.effetId)!;
          expect(EFFETS_POSABLES_TUTORIEL_OUTIL, p.effetId).toContain(p.effetId);
          expect(effetsPermis(GENERATEUR_RYTHME_TUTORIEL_OUTIL, "dynamique"), p.effetId).toContain(p.effetId);
          // Aucun effet calé sur des mots n'est une coupe : la liste de la fiche n'en porte aucune.
          expect(descripteur.portee, p.effetId).not.toBe("coupe");
          // La pose part d'un mot DIT et tient dans la vidéo.
          expect(mots.map((m) => m.debutMs), p.effetId).toContain(p.debutMs);
          expect(p.debutMs).toBeGreaterThanOrEqual(0);
          expect(p.finMs).toBeGreaterThan(p.debutMs);
          expect(p.finMs).toBeLessThanOrEqual(dureeMs);
        }
      }
      expect(total, ratio).toBeGreaterThan(0);
    }
  });

  it("le niveau décide des poses : « sobre » n'en pose aucune, « standard » en pose", () => {
    const mots = motsTemoins(20000);
    const commun = { mots, dureeMs: 20000, ratio: "9:16" as RatioEffet, catalogue: CATALOGUE_PRET };
    expect(posesDuRythmeTutorielOutil({ ...commun, niveau: "sobre" })).toEqual([]);
    expect(posesDuRythmeTutorielOutil({ ...commun, niveau: "standard" }).length).toBeGreaterThan(0);
    expect(posesDuRythmeTutorielOutil({ ...commun, niveau: "aucun" })).toEqual([]);
  });

  it("aucune pose ne recouvre la zone de l'écran filmé", () => {
    const zone = { x: 0, y: 0, largeur: 100, hauteur: 50 };
    const mots = motsTemoins(20000);
    for (const { ratio } of RATIOS) {
      // Une zone qui couvre la moitié haute ne laisse AUCUN calque : rien n'est posé du tout.
      expect(posesDuRythmeTutorielOutil({ mots, dureeMs: 20000, ratio, niveau: "dynamique", catalogue: CATALOGUE_PRET, zone }), ratio).toEqual([]);
    }
    // Une zone basse laisse les poses, et les effets posés restent hors d'elle.
    const basse = { x: 0, y: 80, largeur: 100, hauteur: 20 };
    const posees = posesDuRythmeTutorielOutil({ mots, dureeMs: 20000, ratio: "9:16", niveau: "dynamique", catalogue: CATALOGUE_PRET, zone: basse });
    expect(posees.length).toBeGreaterThan(0);
    const obstacle = zoneEcranFilme(basse)!;
    for (const p of posees) {
      const d = CATALOGUE_EFFETS_RYTHME.find((x) => x.id === p.effetId)!;
      expect(horsZoneEcranFilme(d, "9:16", obstacle), p.effetId).toBe(true);
    }
  });

  it("le transport est déterministe : deux appels identiques rendent le même résultat", () => {
    const mots = motsTemoins(30000);
    const entree = { mots, dureeMs: 30000, ratio: "16:9" as RatioEffet, niveau: "dynamique" as const, catalogue: CATALOGUE_PRET };
    expect(posesDuRythmeTutorielOutil(entree)).toEqual(posesDuRythmeTutorielOutil(entree));
    expect(GRAINE_RYTHME_TUTORIEL_OUTIL).toBe(2037);
  });
});

/* ------------------------------------------------------------------ */
/* 5. Les logos d'outils : le dessin, ou le texte seul                    */
/* ------------------------------------------------------------------ */

describe("logosOutilsPoses — le dessin du logo, ou le repli en texte seul", () => {
  it("manifeste vide (le cas du dépôt) : chaque outil est en repli texte, jamais un dessin", () => {
    expect(MANIFESTE_LOGOS).toEqual([]);
    const poses = logosOutilsPoses(["Outil A", "Outil B"]);
    expect(poses).toEqual([
      { id: "Outil A", texte: "Outil A", dessin: null },
      { id: "Outil B", texte: "Outil B", dessin: null },
    ]);
    for (const p of poses) expect(p.texte).not.toBe("");
  });

  it("un logo du manifeste sans droit valide reste en repli texte (le droit décide)", () => {
    const manifeste = [entreeManifeste()];
    const dessins = { "outil-temoin": DESSIN };
    // Le droit est inconnu du registre : le dessin n'est jamais posé, le texte seul porte le sens.
    expect(logosOutilsPoses(["Outil témoin"], { manifeste, dessins, dateReference: "2026-06-01" })).toEqual([{ id: "outil-temoin", texte: "Outil témoin", dessin: null }]);
    // Sans date de référence, les droits ne sont pas jugés : repli texte aussi.
    expect(logosOutilsPoses(["Outil témoin"], { manifeste, dessins })[0]!.dessin).toBeNull();
    // Un statut qui n'est pas « valide » ferme le dessin, même avec une date.
    expect(logosOutilsPoses(["Outil témoin"], { manifeste: [entreeManifeste({ statut: "texte-seul" })], dessins, dateReference: "2026-06-01" })[0]!.dessin).toBeNull();
  });

  it("un logo au droit valide rend son DESSIN ; sans dessin, le repli texte reste", () => {
    // Le registre des droits est la seule porte du dessin : on lui prête un droit « logo-outil » le temps du test.
    const droit = { id: "droit-logo-temoin", type: "logo-outil", licence: "Usage de marque", auteur: "Williams", preuve: "preuves/logo.txt", date: "2026-01-06", perimeLe: "2027-01-01" };
    (DROITS as unknown as unknown[]).push(droit);
    try {
      const manifeste = [entreeManifeste({ droitId: "droit-logo-temoin" })];
      const dessins = { "outil-temoin": DESSIN };
      expect(logosOutilsPoses(["Outil témoin"], { manifeste, dessins, dateReference: "2026-06-01" })).toEqual([{ id: "outil-temoin", texte: "Outil témoin", dessin: DESSIN }]);
      // Le droit est valide mais le dessin manque : repli en texte seul (la règle de la fiche).
      expect(logosOutilsPoses(["Outil témoin"], { manifeste, dessins: {}, dateReference: "2026-06-01" })).toEqual([{ id: "outil-temoin", texte: "Outil témoin", dessin: null }]);
      // Un droit périmé à la date de référence ferme le dessin : le texte seul porte le sens.
      expect(logosOutilsPoses(["Outil témoin"], { manifeste, dessins, dateReference: "2028-06-01" })).toEqual([{ id: "outil-temoin", texte: "Outil témoin", dessin: null }]);
    } finally {
      const i = (DROITS as unknown as { id: string }[]).findIndex((d) => d.id === "droit-logo-temoin");
      if (i >= 0) (DROITS as unknown as unknown[]).splice(i, 1);
    }
  });

  it("un outil que le manifeste ne porte pas garde son nom : repli texte, jamais un id inventé", () => {
    const poses = logosOutilsPoses(["Inconnu"], { manifeste: [entreeManifeste()], dessins: { "outil-temoin": DESSIN }, dateReference: "2026-06-01" });
    expect(poses).toEqual([{ id: "Inconnu", texte: "Inconnu", dessin: null }]);
  });

  it("l'ordre des noms est gardé, et un nom vide n'est pas un logo", () => {
    const poses = logosOutilsPoses(["B", "  ", "A"], { manifeste: [], dessins: null });
    expect(poses.map((p) => p.texte)).toEqual(["B", "A"]);
    expect(poses.map((p) => p.dessin)).toEqual([null, null]);
  });
});

/* ------------------------------------------------------------------ */
/* 6. Le câblage : `equipe/orchestre.ts`                                 */
/* ------------------------------------------------------------------ */

describe("câblage du tutoriel — le rythme derrière l'interrupteur, éteint par défaut", () => {
  const source = readFileSync("src/moteurs/montage-tutoriel-outil/equipe/orchestre.ts", "utf8");

  it("`orchestre.ts` attache le rythme au parcours, derrière l'interrupteur", () => {
    expect(source).toMatch(/import \{ avecRythmeTutoriel, niveauRythmeTutorielOutil, type RythmeTutorielParcours \} from "\.\.\/rythme";/);
    expect(source).toMatch(/const rythme: RythmeTutorielParcours \| null = demandeRythme && demandeRythme\.actif === true \? \{ niveau: niveauRythmeTutorielOutil\(demandeRythme\.cran\), sansVoix: entrees\.sansVoix === true \} : null;/);
    expect(source).toMatch(/parcours: rythme \? avecRythmeTutoriel\(r\.parcours, rythme\) : r\.parcours/);
  });

  it("l'entrée du rythme est OPTIONNELLE et ÉTEINTE par défaut (absent : rien de tout cela n'existe)", () => {
    expect(source).toMatch(/rythme\?: \{ actif\?: boolean; cran\?: unknown \};/);
    expect(source).toMatch(/sansVoix\?: boolean;/);
    // Seul `true` exact allume : ni `"true"`, ni 1, ni un objet.
    expect(source).not.toMatch(/entrees\.rythme\?\.actif\s*!==\s*false/);
  });

  it("le budget de commentaires « EFFETS-V4 » de la fiche est tenu (≤ 10 lignes)", () => {
    const lignes = source.split("\n").filter((l) => l.includes("EFFETS-V4"));
    expect(lignes.length).toBeGreaterThan(0);
    expect(lignes.length).toBeLessThanOrEqual(10);
    for (const l of lignes) expect(l).toMatch(/EFFETS-V4 \(fiche 37\)/);
  });
});

/* ------------------------------------------------------------------ */
/* 7. Pureté du fichier                                                  */
/* ------------------------------------------------------------------ */

describe("pureté du fichier", () => {
  const source = readFileSync(new URL("../../src/moteurs/montage-tutoriel-outil/rythme.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun Math.random", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:/);
  });

  it("aucun import d'un AUTRE moteur : le sien est importé en relatif (`./`), jamais par `@/moteurs/`", () => {
    const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const i of imports) expect(i).not.toMatch(/^@\/moteurs\/|^\.\.\//);
    expect(imports).toContain("./equipe/realisateur");
    expect(imports).toContain("./artefacts-retouche");
  });

  it("ne lève jamais : aucun `throw` dans le module", () => {
    expect(source).not.toMatch(/\bthrow\b/);
  });

  it("les logos viennent de la brique, jamais d'une table recopiée", () => {
    expect(source).toMatch(/from "@\/briques\/motion\/logos-outils"/);
    expect(source).toMatch(/from "@\/briques\/motion\/logos-outils\/resoudre"/);
    expect(source).toMatch(/\bresoudreLogo\(/);
    expect(source).not.toMatch(/DESSINS_LOGOS\s*=\s*\{/);
  });
});
