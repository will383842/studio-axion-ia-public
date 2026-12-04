/**
 * FICHE 33 — brancher `rythmeVideo.avocat` : le niveau du rythme de l'avocat, borné à sobre|standard, l'intensité qui en
 * découle et les poses du distributeur.
 *
 * ÉTEINT (le défaut : l'interrupteur n'est pas figé dans la commande) : `niveauIntensiteRythmeAvocat` rend `null`, donc
 * `orchestrerMontage` reçoit `c.intensite.niveau` comme aujourd'hui — la sortie d'avant la fiche, à l'identique.
 * ALLUMÉ (`c.entrees.rythmeAvocat` vaut `true` ou `{ actif: true }`) : le cran du dosage est borné (aucun|sobre →
 * sobre ; standard|dynamique → standard), l'intensité vaut `versNiveauIntensite(niveau)` (jamais « tres-dynamique ») et
 * les poses sont limitées à `EFFETS_POSES_AVOCAT` ∩ la matrice B.3 — jamais `noir-blanc-tampon` ni `nuage-papiers`.
 *
 * Les quatre cas du plan sont couverts : 1080 × 1920 (9:16) et 1920 × 1080 (16:9), durée courte (2 s) et longue (30 s).
 * Le chemin réel est éprouvé aussi : vraie commande de l'avocat (`construireCommande`) et vraie maquette du moteur,
 * rendu et voix simulés (aucun appel payant, aucun réseau).
 */
import { readFileSync } from "node:fs";
import { hash } from "@node-rs/argon2";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { FOND_FLOU_DEFAUT } from "@/briques/motion/habillage-commun/fond-flou-carte";
import { ENTREE_S, SORTIE_S, TENUE_S } from "@/briques/motion/titres-couverture/etapes";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { NIVEAUX_RYTHME, NIVEAU_PAR_DEFAUT, type NiveauRythme } from "@/briques/rythme-video/constantes";
import { versNiveauIntensite } from "@/briques/rythme-video/correspondances";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import {
  EFFETS_FERMES_PAR_MATRICE_AVOCAT,
  EFFETS_JAMAIS_POSES_AVOCAT,
  EFFETS_POSES_AVOCAT,
  EFFETS_SANS_MOT_AVOCAT,
  EFFET_ETAPE_AVOCAT,
  ENTREE_RYTHME_AVOCAT,
  GENERATEUR_RYTHME_AVOCAT,
  NIVEAU_MAX_AVOCAT,
  NIVEAU_MIN_AVOCAT,
  effetsPosesAvocat,
  fenetresEtapesAvocat,
  niveauIntensiteRythmeAvocat,
  niveauRythmeAvocat,
  posesRythmeAvocat,
  rythmeAvocat,
  rythmeAvocatAllume,
  type DemandePosesAvocat,
} from "@/moteurs/montage-avocat/rythme";
import type { ResultatMaquette } from "@/moteurs/types";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const fabrication = await import("@/services/fabrication");
const { creerMoteurMontageAvocat } = await import("@/moteurs/montage-avocat");

/** Les deux formats du plan : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const RATIOS: readonly RatioEffet[] = ["9:16", "16:9"];

/** Durées du plan : courte (≤ 2 s) et longue. */
const DUREES = [2, 30];

/** Les deux niveaux atteignables : la borne basse et la borne haute. */
const NIVEAUX: readonly NiveauRythme[] = ["sobre", "standard"];

/** Les quatre crans du dosage, du plus calme au plus dense. */
const CRANS = ["aucun", "sobre", "equilibre", "dynamique"] as const;

/** Mots réguliers (un toutes les 0,5 s), tous forts (« facture », « devis ») : une pose qui exige un mot fort a de quoi se poser. */
const motsDe = (dureeSec: number): MotHorodate[] => {
  const n = Number.isFinite(dureeSec) && dureeSec > 0 ? Math.ceil(dureeSec / 0.5) + 1 : 2;
  return Array.from({ length: n }, (_, i) => ({ mot: i % 2 === 0 ? "facture" : "devis", debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
};

/** Une commande réduite à ce que le module lit : l'entrée de l'interrupteur et le cran du dosage. */
const commande = (entree?: unknown, cran?: string): Pick<CommandeFabrication, "entrees" | "dosageMotion"> => {
  const base: Pick<CommandeFabrication, "entrees" | "dosageMotion"> = { entrees: entree === undefined ? {} : { [ENTREE_RYTHME_AVOCAT]: entree } };
  if (cran !== undefined) base.dosageMotion = { cran: cran as (typeof CRANS)[number], choisiPar: "video" };
  return base;
};

/** Demande de poses pour un ratio, une durée et un niveau donnés. */
const demande = (ratio: RatioEffet, dureeSec: number, niveau: NiveauRythme = "standard"): DemandePosesAvocat => ({ mots: motsDe(dureeSec), dureeSec, ratio, niveau });

/** Famille, portée et état d'un effet du catalogue partagé. */
const descripteur = (id: string) => CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id);

describe("rythmeAvocat — l'interrupteur, éteint par défaut (R-9)", () => {
  it("seuls `true` exact et `{ actif: true }` allument ; tout le reste éteint", () => {
    for (const entree of [true, { actif: true }, { actif: true, niveau: "dynamique" }]) expect(rythmeAvocatAllume(commande(entree)), JSON.stringify(entree)).toBe(true);
    for (const entree of [undefined, false, "true", 1, 0, [], null, {}, { actif: false }, { actif: "true" }, { actif: 1 }, { niveau: "dynamique" }])
      expect(rythmeAvocatAllume(commande(entree)), JSON.stringify(entree)).toBe(false);
  });

  it("éteint : aucun niveau d'intensité, aucun résultat — `orchestrerMontage` garde `c.intensite.niveau`", () => {
    for (const cran of CRANS) {
      for (const entree of [undefined, false, "true", { actif: false }]) {
        const c = commande(entree, cran);
        expect(niveauIntensiteRythmeAvocat(c)).toBeNull();
        expect(rythmeAvocat(c, motsDe(30), 30, "9:16")).toBeNull();
      }
    }
  });

  it("l'interrupteur est lu sur SON entrée, et le générateur est « avocat »", () => {
    expect(ENTREE_RYTHME_AVOCAT).toBe("rythmeAvocat");
    expect(GENERATEUR_RYTHME_AVOCAT).toBe("avocat");
    // Une entrée étrangère n'allume rien : seul le gabarit `rythmeVideo.<générateur>` allume ce module.
    expect(rythmeAvocatAllume({ entrees: { rythmeVideoAvocat: true, rythmeAvocatAutre: true } })).toBe(false);
  });
});

describe("rythmeAvocat — le niveau du dosage, borné à sobre|standard", () => {
  it("aucun et sobre rendent sobre ; standard et dynamique rendent standard", () => {
    expect(niveauRythmeAvocat("aucun")).toBe(NIVEAU_MIN_AVOCAT);
    expect(niveauRythmeAvocat("sobre")).toBe(NIVEAU_MIN_AVOCAT);
    expect(niveauRythmeAvocat("equilibre")).toBe(NIVEAU_MAX_AVOCAT);
    expect(niveauRythmeAvocat("dynamique")).toBe(NIVEAU_MAX_AVOCAT);
    expect([NIVEAU_MIN_AVOCAT, NIVEAU_MAX_AVOCAT]).toEqual(["sobre", "standard"]);
  });

  it("un cran absent ou inconnu suit le niveau par défaut ; jamais d'exception", () => {
    for (const cran of [undefined, null, 42, {}, [], "toString", "__proto__", "Dynamique", ""]) expect(niveauRythmeAvocat(cran)).toBe(NIVEAU_PAR_DEFAUT);
    expect(NIVEAU_PAR_DEFAUT).toBe("standard");
  });

  it("le niveau rendu est TOUJOURS l'une des deux bornes, pour n'importe quel cran", () => {
    for (const cran of [...CRANS, undefined, 0, "n'importe quoi"]) expect(NIVEAUX).toContain(niveauRythmeAvocat(cran));
  });

  it("allumé : l'intensité suit le niveau borné — jamais « tres-dynamique »", () => {
    const attendu: Record<(typeof CRANS)[number], string> = { aucun: "sobre", sobre: "sobre", equilibre: "equilibre", dynamique: "equilibre" };
    for (const cran of CRANS) {
      const intensite = niveauIntensiteRythmeAvocat(commande(true, cran));
      expect(intensite, cran).toBe(attendu[cran]);
      expect(intensite).toBe(versNiveauIntensite(niveauRythmeAvocat(cran)));
      // La borne fait la différence : sans elle, le cran « dynamique » donnerait « tres-dynamique ».
      expect(["sobre", "equilibre"]).toContain(intensite);
    }
    expect(versNiveauIntensite("dynamique")).toBe("tres-dynamique");
    // Le cran « dynamique » demandé est RAMENÉ à « standard » : même intensité que le cran « equilibre ».
    expect(niveauIntensiteRythmeAvocat(commande(true, "dynamique"))).toBe(niveauIntensiteRythmeAvocat(commande(true, "equilibre")));
    expect(niveauRythmeAvocat("dynamique")).toBe(niveauRythmeAvocat("equilibre"));
  });
});

describe("rythmeAvocat — les poses permises (table ∩ matrice B.3)", () => {
  it("la table des poses est celle de la fiche : cinq poses, jamais les deux interdites", () => {
    expect([...EFFETS_POSES_AVOCAT]).toEqual(["surlignage-groupe", "etape-fond-flou", "liste-construite", "liste-cascade", "verre"]);
    expect([...EFFETS_JAMAIS_POSES_AVOCAT]).toEqual(["noir-blanc-tampon", "nuage-papiers"]);
    for (const interdit of EFFETS_JAMAIS_POSES_AVOCAT) expect(EFFETS_POSES_AVOCAT).not.toContain(interdit);
  });

  it("sobre n'ouvre que l'étape en fond flou ; standard y ajoute le surlignage", () => {
    expect(effetsPosesAvocat("sobre")).toEqual(["etape-fond-flou"]);
    expect(effetsPosesAvocat("standard")).toEqual(["surlignage-groupe", "etape-fond-flou"]);
  });

  it("les poses permises sont un sous-ensemble de la matrice de l'avocat, à tous les niveaux", () => {
    for (const niveau of NIVEAUX_RYTHME) {
      const permis = effetsPermis(GENERATEUR_RYTHME_AVOCAT, niveau);
      for (const id of effetsPosesAvocat(niveau)) expect(permis, `${niveau} : ${id}`).toContain(id);
    }
  });

  it("noir-blanc-tampon et nuage-papiers ne sont ouverts par AUCUNE ligne de la matrice de l'avocat", () => {
    for (const niveau of NIVEAUX_RYTHME) {
      const permis = effetsPermis(GENERATEUR_RYTHME_AVOCAT, niveau);
      for (const interdit of EFFETS_JAMAIS_POSES_AVOCAT) {
        expect(permis, `${niveau} : ${interdit}`).not.toContain(interdit);
        expect(effetsPosesAvocat(niveau), `${niveau} : ${interdit}`).not.toContain(interdit);
      }
    }
    // La famille et la portée de ces deux effets disent pourquoi : la lumière qui enveloppe la vidéo, le nuage de formes.
    expect(descripteur("noir-blanc-tampon")).toMatchObject({ famille: "L", portee: "enveloppe-video" });
    expect(descripteur("nuage-papiers")).toMatchObject({ famille: "F", portee: "calque" });
  });

  it("un niveau inconnu ou fermé n'ouvre rien (fonction totale)", () => {
    const inconnus: unknown[] = ["aucun", "n'importe quoi", "", undefined, null, 42];
    for (const niveau of inconnus) expect(effetsPosesAvocat(niveau as NiveauRythme)).toEqual([]);
  });

  it("« dynamique » ouvrirait les quatre poses, mais la borne haute ne le demande JAMAIS", () => {
    expect(effetsPosesAvocat("dynamique")).toEqual(["surlignage-groupe", "etape-fond-flou", "liste-construite", "liste-cascade"]);
    // Les deux poses qui n'existent qu'en dynamique restent donc hors de portée de l'avocat (borné à standard).
    for (const cran of CRANS) expect(niveauRythmeAvocat(cran)).not.toBe("dynamique");
    for (const id of ["liste-construite", "liste-cascade"]) expect(effetsPosesAvocat(niveauRythmeAvocat("dynamique"))).not.toContain(id);
  });
});

describe("rythmeAvocat — les poses du distributeur (9:16 et 16:9, 2 s et 30 s)", () => {
  for (const ratio of RATIOS) {
    for (const duree of DUREES) {
      for (const niveau of NIVEAUX) {
        it(`${ratio}, ${duree} s, ${niveau} : des poses permises, bornées par la durée`, () => {
          const poses = posesRythmeAvocat(demande(ratio, duree, niveau));
          const permis = effetsPosesAvocat(niveau);
          for (const pose of poses) {
            expect(permis, pose.effetId).toContain(pose.effetId);
            expect(EFFETS_POSES_AVOCAT).toContain(pose.effetId);
            for (const interdit of EFFETS_JAMAIS_POSES_AVOCAT) expect(pose.effetId).not.toBe(interdit);
            expect(pose.debutMs).toBeGreaterThanOrEqual(0);
            expect(pose.finMs).toBeGreaterThan(pose.debutMs);
            expect(pose.finMs).toBeLessThanOrEqual(duree * 1000);
            expect(pose.motIndex).toBeGreaterThanOrEqual(0);
            expect(pose.motIndex).toBeLessThan(motsDe(duree).length);
            // La zone est celle de la portée du descripteur (le distributeur la lit dans le catalogue).
            const d = descripteur(pose.effetId)!;
            expect(["bas", "plein"]).toContain(pose.zone);
            expect(pose.zone).toBe(d.portee === "plein-cadre" ? "plein" : "bas");
          }
          // Aucun chevauchement entre deux poses de la même portée exclusive, et poses triées.
          for (let k = 1; k < poses.length; k++) {
            expect(poses[k].debutMs).toBeGreaterThanOrEqual(poses[k - 1].debutMs);
            if (descripteur(poses[k].effetId)!.portee === descripteur(poses[k - 1].effetId)!.portee) expect(poses[k].debutMs).toBeGreaterThanOrEqual(poses[k - 1].finMs);
          }
        });
      }
    }
  }

  it("30 s au niveau standard : les DEUX formats posent vraiment", () => {
    for (const ratio of RATIOS) expect(posesRythmeAvocat(demande(ratio, 30, "standard")).length, ratio).toBeGreaterThan(0);
    expect(posesRythmeAvocat(demande("9:16", 30, "sobre")).length).toBeGreaterThan(0);
  });

  it("16:9 au niveau sobre : le planificateur ne donne que des coupes, donc aucune pose hors coupe", () => {
    // Comportement du planificateur (fiche 04) : en horizontal sobre, la vidéo de 30 s n'a que des coupes, où un
    // plein-cadre ne se pose pas. Le module suit le planificateur, il n'invente aucune place.
    expect(posesRythmeAvocat(demande("16:9", 30, "sobre"))).toEqual([]);
    expect(posesRythmeAvocat(demande("9:16", 30, "sobre")).length).toBeGreaterThan(0);
  });

  it("une durée illisible ou nulle, ou aucun mot lisible : aucune pose (jamais une exception)", () => {
    for (const duree of [0, -3, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) expect(posesRythmeAvocat(demande("9:16", duree))).toEqual([]);
    expect(posesRythmeAvocat({ ...demande("9:16", 30), mots: [] })).toEqual([]);
    const absurdes = [{ mot: "", debutSec: Number.NaN, finSec: Number.NaN }, null, { mot: "devis", debutSec: Number.NEGATIVE_INFINITY, finSec: 1 }] as unknown as MotHorodate[];
    expect(posesRythmeAvocat({ ...demande("9:16", 30), mots: absurdes })).toEqual([]);
  });

  it("deux appels identiques rendent le même résultat (graine fixe, aucune horloge)", () => {
    for (const ratio of RATIOS) {
      const a = posesRythmeAvocat(demande(ratio, 30, "standard"));
      const b = posesRythmeAvocat(demande(ratio, 30, "standard"));
      expect(a).toEqual(b);
      expect(a.length).toBeGreaterThan(0);
    }
  });

  it("les poses « a-venir » du catalogue partagé ne sortent jamais (le catalogue n'est pas modifié)", () => {
    const aVenir = effetsPosesAvocat("standard").filter((id) => descripteur(id)!.etat === "a-venir");
    expect(aVenir).toContain("surlignage-groupe"); // la table l'ouvre, le catalogue ne l'a pas encore prêt
    for (const ratio of RATIOS) for (const duree of DUREES) for (const pose of posesRythmeAvocat(demande(ratio, duree, "standard"))) expect(aVenir).not.toContain(pose.effetId);
    // Les deux poses déjà « pret » au catalogue partagé : l'étape numérotée et le verre (br-verre-etape-v1).
    const prets = EFFETS_POSES_AVOCAT.filter((id) => descripteur(id)!.etat === "pret");
    expect(prets).toEqual([EFFET_ETAPE_AVOCAT, "verre"]);
    for (const id of EFFETS_POSES_AVOCAT) if (!prets.includes(id)) expect(descripteur(id)!.etat, id).toBe("a-venir");
  });
});

describe("br-verre-etape-v1 — le verre entre dans la table, la matrice le ferme encore", () => {
  it("la table ouvre le verre en FIN de liste, sans bouger l'ordre de la fiche", () => {
    expect(EFFETS_POSES_AVOCAT[EFFETS_POSES_AVOCAT.length - 1]).toBe("verre");
    expect([...EFFETS_POSES_AVOCAT].slice(0, 4)).toEqual(["surlignage-groupe", "etape-fond-flou", "liste-construite", "liste-cascade"]);
    expect(descripteur("verre")).toMatchObject({ famille: "F", portee: "calque", etat: "pret", motsMax: 0 });
  });

  it("la matrice B.3 ferme le verre à l'avocat : rien de neuf ne sort, à aucun niveau", () => {
    expect([...EFFETS_FERMES_PAR_MATRICE_AVOCAT]).toEqual(["verre"]);
    for (const id of EFFETS_FERMES_PAR_MATRICE_AVOCAT) {
      expect(EFFETS_POSES_AVOCAT).toContain(id); // dans la table (borne haute)…
      for (const niveau of NIVEAUX_RYTHME) {
        expect(effetsPermis(GENERATEUR_RYTHME_AVOCAT, niveau), niveau).not.toContain(id); // …fermé par la matrice
        expect(effetsPosesAvocat(niveau), niveau).not.toContain(id);
      }
    }
    // Le verre est fermé comme le nuage de papiers : l'avocat n'a ni nuage ni éventail.
    for (const niveau of NIVEAUX_RYTHME) expect(effetsPermis(GENERATEUR_RYTHME_AVOCAT, niveau)).not.toContain("nuage-papiers");
  });

  it("le distributeur ne poserait pas le verre : `motsMax: 0`, il ne couvre aucun mot", () => {
    expect([...EFFETS_SANS_MOT_AVOCAT]).toEqual(["verre"]);
    for (const id of EFFETS_SANS_MOT_AVOCAT) expect(descripteur(id)!.motsMax, id).toBe(0);
    for (const ratio of RATIOS) for (const duree of DUREES) for (const pose of posesRythmeAvocat(demande(ratio, duree, "standard"))) expect(pose.effetId).not.toBe("verre");
  });
});

describe("br-verre-etape-v1 — la prise floutée de l'étape numérotée (C11-C2)", () => {
  /** Une pose du distributeur, réduite à ce que la prise floutée lit. */
  const pose = (effetId: string, debutMs: number, finMs = debutMs + 2000): PoseEffet => ({ effetId, debutMs, finMs, motIndex: 0, zone: "plein" });

  it("une fenêtre par pose d'étape, celle de la pièce : 2,5 s, décor seulement, valeurs par défaut", () => {
    expect(ENTREE_S + TENUE_S + SORTIE_S).toBeCloseTo(2.5, 10);
    const fenetres = fenetresEtapesAvocat([pose(EFFET_ETAPE_AVOCAT, 2000), pose(EFFET_ETAPE_AVOCAT, 12000)]);
    expect(fenetres).toHaveLength(2);
    expect(fenetres.map((f) => f.debutSec)).toEqual([2, 12]);
    for (const f of fenetres) {
      expect(f.finSec - f.debutSec).toBeCloseTo(ENTREE_S + TENUE_S + SORTIE_S, 10);
      expect(f.flouPx).toBe(FOND_FLOU_DEFAUT.flouPx);
      expect(f.assombrir).toBe(FOND_FLOU_DEFAUT.assombrir);
      expect(f.fonduSec).toBe(FOND_FLOU_DEFAUT.fonduSec);
      // Le flou vise le DÉCOR : jamais la personne.
      expect(f.cible).toBe("decor");
    }
  });

  it("les fenêtres sortent dans l'ordre du temps, quelle que soit l'ordre des poses", () => {
    const desordre = [pose(EFFET_ETAPE_AVOCAT, 9000), pose("surlignage-groupe", 100), pose(EFFET_ETAPE_AVOCAT, 3000)];
    expect(fenetresEtapesAvocat(desordre).map((f) => f.debutSec)).toEqual([3, 9]);
  });

  it("aucune autre pose ne donne de fenêtre ; aucune pose : aucune fenêtre", () => {
    expect(fenetresEtapesAvocat([])).toEqual([]);
    expect(fenetresEtapesAvocat([pose("surlignage-groupe", 0), pose("liste-construite", 4000)])).toEqual([]);
    // Une pose illisible est ignorée, jamais une exception.
    const absurdes = [null, { effetId: EFFET_ETAPE_AVOCAT, debutMs: Number.NaN }, { effetId: EFFET_ETAPE_AVOCAT, debutMs: -1 }, { effetId: EFFET_ETAPE_AVOCAT }] as unknown as PoseEffet[];
    expect(fenetresEtapesAvocat(absurdes)).toEqual([]);
    expect(fenetresEtapesAvocat(null as unknown as PoseEffet[])).toEqual([]);
    expect(fenetresEtapesAvocat(undefined as unknown as PoseEffet[])).toEqual([]);
  });

  it("les options de la pièce sont respectées et bornées ; une option absurde rend les défauts", () => {
    const f = fenetresEtapesAvocat([pose(EFFET_ETAPE_AVOCAT, 0)], { flouPx: 99, assombrir: 5, fonduSec: 9 })[0];
    expect([f.flouPx, f.assombrir, f.fonduSec]).toEqual([24, 0.6, 0.4]);
    expect(fenetresEtapesAvocat([pose(EFFET_ETAPE_AVOCAT, 0)], null as never)[0].flouPx).toBe(FOND_FLOU_DEFAUT.flouPx);
    // `decorSepare: false` : le décor n'est pas séparé de la personne, donc aucune fenêtre (garde de la pièce).
    expect(fenetresEtapesAvocat([pose(EFFET_ETAPE_AVOCAT, 0)], { decorSepare: false })).toEqual([]);
  });

  it("la pièce est appelée telle quelle : deux appels identiques rendent le même résultat", () => {
    const poses = [pose(EFFET_ETAPE_AVOCAT, 2500)];
    expect(fenetresEtapesAvocat(poses)).toEqual(fenetresEtapesAvocat(poses));
    expect(fenetresEtapesAvocat(poses)[0].debutSec).toBe(2.5);
  });

  it("allumé : `rythmeAvocat` rend la prise floutée de ses propres poses d'étape", () => {
    for (const ratio of RATIOS) {
      const r = rythmeAvocat(commande(true, "equilibre"), motsDe(30), 30, ratio)!;
      expect(r.fenetresEtapes).toEqual(fenetresEtapesAvocat(r.poses));
      for (const f of r.fenetresEtapes) {
        expect(f.cible).toBe("decor");
        expect(r.poses.some((p) => p.effetId === EFFET_ETAPE_AVOCAT && p.debutMs === Math.round(f.debutSec * 1000))).toBe(true);
      }
    }
  });

  it("le module importe la pièce (jamais une copie) et n'écrit aucun flou à la main", () => {
    const src = readFileSync(new URL("../../src/moteurs/montage-avocat/rythme.ts", import.meta.url), "utf8");
    expect(src).toContain('from "@/briques/motion/titres-couverture/fond-etape"');
    expect(src).toContain("fondFlouSousEtape(");
    expect(src).not.toMatch(/flouPx:\s*\d/); // aucune valeur de flou recopiée : elles viennent de la pièce
  });
});

describe("rythmeAvocat — la porte unique du module", () => {
  it("éteint : `null` (la sortie d'avant la fiche) ; allumé : niveau, intensité et poses", () => {
    expect(rythmeAvocat(commande(), motsDe(30), 30, "9:16")).toBeNull();
    const r = rythmeAvocat(commande(true, "equilibre"), motsDe(30), 30, "9:16")!;
    expect(Object.keys(r).sort()).toEqual(["fenetresEtapes", "niveau", "niveauIntensite", "poses"]);
    expect(r.niveau).toBe(NIVEAU_MAX_AVOCAT);
    expect(r.niveauIntensite).toBe(versNiveauIntensite(NIVEAU_MAX_AVOCAT));
    expect(r.poses).toEqual(posesRythmeAvocat(demande("9:16", 30, NIVEAU_MAX_AVOCAT)));
  });

  for (const ratio of RATIOS) {
    for (const duree of DUREES) {
      it(`${ratio}, ${duree} s : allumé, le résultat suit le cran du dosage (borné)`, () => {
        const attendu: Record<(typeof CRANS)[number], { niveau: NiveauRythme; intensite: string }> = {
          aucun: { niveau: "sobre", intensite: "sobre" },
          sobre: { niveau: "sobre", intensite: "sobre" },
          equilibre: { niveau: "standard", intensite: "equilibre" },
          dynamique: { niveau: "standard", intensite: "equilibre" },
        };
        for (const cran of CRANS) {
          const r = rythmeAvocat(commande(true, cran), motsDe(duree), duree, ratio)!;
          expect(r.niveau, cran).toBe(attendu[cran].niveau);
          expect(r.niveauIntensite, cran).toBe(attendu[cran].intensite);
          expect(r.poses).toEqual(posesRythmeAvocat(demande(ratio, duree, attendu[cran].niveau)));
        }
        // Le cran « dynamique » est ramené à « standard » : EXACTEMENT le résultat du cran « equilibre ».
        expect(rythmeAvocat(commande(true, "dynamique"), motsDe(duree), duree, ratio)).toEqual(rythmeAvocat(commande(true, "equilibre"), motsDe(duree), duree, ratio));
      });
    }
  }

  it("allumé par `{ actif: true }` comme par `true` : même résultat", () => {
    for (const ratio of RATIOS) {
      expect(rythmeAvocat(commande({ actif: true }, "sobre"), motsDe(30), 30, ratio)).toEqual(rythmeAvocat(commande(true, "sobre"), motsDe(30), 30, ratio));
    }
  });

  it("les poses rendues ne portent que des champs de pose (aucun champ inventé)", () => {
    const poses: PoseEffet[] = rythmeAvocat(commande(true, "equilibre"), motsDe(30), 30, "9:16")!.poses;
    expect(poses.length).toBeGreaterThan(0);
    for (const pose of poses) expect(Object.keys(pose).sort()).toEqual(["debutMs", "effetId", "finMs", "motIndex", "zone"]);
  });
});

describe("rythmeAvocat — pureté et branchement", () => {
  const source = readFileSync(new URL("../../src/moteurs/montage-avocat/rythme.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun Math.random, aucun import de service", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:|["']@\/services\//);
    expect(source).not.toMatch(/\bthrow\b/);
  });

  it("le module lit SON entrée de commande et ne touche pas au catalogue partagé", () => {
    expect(source).toContain(ENTREE_RYTHME_AVOCAT);
    expect(source).toContain("CATALOGUE_EFFETS_RYTHME");
    expect(source).not.toMatch(/etat:\s*"pret"/); // aucune copie locale ne se déclare prête à la place du catalogue
    expect(source).not.toMatch(/\bVideoAnimeeV4\b|briques-v4|reglages\.ts|travaux\.ts/);
  });

  it("index.ts : `orchestrer` branche le rythme, la ligne du chemin figé ne bouge pas", () => {
    const index = readFileSync(new URL("../../src/moteurs/montage-avocat/index.ts", import.meta.url), "utf8");
    expect(index).toContain('import { niveauIntensiteRythmeAvocat } from "./rythme";');
    // Éteint, `niveauIntensiteRythmeAvocat` rend `null` : la valeur d'avant la fiche passe telle quelle.
    expect(index).toContain("niveau: intensiteRythme ?? c.intensite.niveau,");
    // Le remixage (chemin figé `fige: true`) garde le niveau de la commande : cette fiche n'y touche pas.
    expect(index).toMatch(/orchestrerMontage\(\{ niveau: c\.intensite\.niveau,[^\n]*fige: true/);
    // Le repère « EFFETS-V4 » de la fiche reste une retouche courte.
    expect((index.match(/^.*EFFETS-V4.*$/gm) ?? []).length).toBeLessThanOrEqual(8);
  });
});

/* ------------------------------------------------------------------------------------------------------------ */
/* Chemin réel : la vraie commande de l'avocat et la vraie maquette du moteur (rendu et voix simulés)             */
/* ------------------------------------------------------------------------------------------------------------ */

const MDP = "avocat-rythme-fiche33";

beforeAll(async () => {
  process.env.SESSION_SECRET = "r".repeat(48);
  const e = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(e).toString("base64");
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
});

/** Ce que la maquette montre à l'image : les plans arbitrés et les sous-titres (accents compris). */
const image = (r: ResultatMaquette) => JSON.stringify({ plans: r.plans, sousTitres: r.sousTitres });

/** La commande réelle de l'avocat, relue UNE fois par test : les variantes sont des copies (cran, entrée, intensité). */
const commandeReelle = async (): Promise<CommandeFabrication> => {
  const c = await fabrication.construireCommande("v-03");
  expect(c.formatId).toBe("avocat");
  return c;
};

/** La même commande, avec le cran du dosage imposé. */
const avecCran = (c: CommandeFabrication, cran: (typeof CRANS)[number]): CommandeFabrication => ({ ...c, dosageMotion: { cran, choisiPar: "video" } });

/** La même commande, avec l'interrupteur du rythme figé (`undefined` : entrée absente, comme aujourd'hui). */
const avecEntree = (c: CommandeFabrication, entree: unknown): CommandeFabrication => ({ ...c, entrees: { ...c.entrees, [ENTREE_RYTHME_AVOCAT]: entree } });

/** La même commande, avec l'intensité imposée : la référence de ce que `orchestrerMontage` doit recevoir. */
const avecIntensite = (c: CommandeFabrication, niveau: string): CommandeFabrication => ({ ...c, intensite: { ...c.intensite!, niveau: niveau as NonNullable<CommandeFabrication["intensite"]>["niveau"] } });

describe("moteur avocat — éteint : rien ne change ; allumé : le niveau du rythme", () => {
  const m = creerMoteurMontageAvocat({ pauseMs: 0 });

  it("éteint (entrée absente, `false` ou `{ actif: false }`) : la maquette suit l'intensité de la commande", async () => {
    const c = avecCran(await commandeReelle(), "equilibre");
    const reference = image(await m.maquette(c));
    for (const entree of [undefined, false, { actif: false }]) {
      const off = avecEntree(c, entree);
      expect(image(await m.maquette(off)), JSON.stringify(entree)).toBe(reference);
      expect(niveauIntensiteRythmeAvocat(off)).toBeNull();
    }
    // La référence est bien celle de l'intensité portée par la commande : rien d'autre n'est décidé.
    expect(image(await m.maquette(avecIntensite(c, c.intensite!.niveau)))).toBe(reference);
  });

  it("allumé : la maquette est EXACTEMENT celle de l'intensité que le module décide", async () => {
    const base = await commandeReelle();
    for (const cran of CRANS) {
      const on = avecEntree(avecCran(base, cran), true);
      const attendu = avecIntensite(on, versNiveauIntensite(niveauRythmeAvocat(cran)));
      expect(niveauIntensiteRythmeAvocat(on), cran).toBe(versNiveauIntensite(niveauRythmeAvocat(cran)));
      expect(image(await m.maquette(on)), cran).toBe(image(await m.maquette(attendu)));
    }
  });

  it("le cran « dynamique » est ramené à « standard » et « aucun » remonte à « sobre » (les deux bornes)", () => {
    // Mêmes intensités, donc mêmes maquettes : la borne haute comme la borne basse sont celles de la fiche.
    expect(niveauIntensiteRythmeAvocat(commande(true, "dynamique"))).toBe(niveauIntensiteRythmeAvocat(commande(true, "equilibre")));
    expect(niveauIntensiteRythmeAvocat(commande(true, "dynamique"))).toBe("equilibre");
    expect(niveauIntensiteRythmeAvocat(commande(true, "aucun"))).toBe(niveauIntensiteRythmeAvocat(commande(true, "sobre")));
    expect(niveauIntensiteRythmeAvocat(commande(true, "aucun"))).toBe("sobre");
    // Sans le rythme, le même cran « dynamique » donnerait « tres-dynamique » : la borne fait la différence.
    expect(versNiveauIntensite("dynamique")).toBe("tres-dynamique");
  });

  it("les deux formats de la commande suivent le même niveau (le rythme ne dépend pas du ratio)", async () => {
    const c = avecEntree(avecCran(await commandeReelle(), "equilibre"), true);
    expect(c.ratios.length).toBeGreaterThan(0);
    for (const ratio of c.ratios) {
      // Les poses, elles, sont rendues par ratio : les deux formats du plan sont couverts.
      expect(rythmeAvocat(c, motsDe(30), 30, ratio as RatioEffet)!.niveauIntensite).toBe(niveauIntensiteRythmeAvocat(c));
    }
  });
});
