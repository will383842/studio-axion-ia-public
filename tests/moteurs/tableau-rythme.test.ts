/**
 * FICHE 35 — brancher les poses du rythme du TABLEAU ANIMÉ (`rythmeVideo.tableau-anime`).
 *
 * ÉTEINT (le défaut : `actif !== true`), `posesRythmeTableau` rend LA MÊME fiche (le même objet), aucune pose et aucun
 * plan : la sortie d'avant la fiche, à l'identique.
 * ALLUMÉ : seules les poses de `EFFETS_POSES_TABLEAU` ∩ `effetsPermis("tableau-anime", niveau)` se posent (pour ce
 * générateur, les deux listes au niveau « dynamique ») ; AUCUNE pose ne touche un intervalle de tracé (`momentsDuStylo`)
 * et AUCUNE coupe n'est ajoutée (la fiche est rendue telle quelle, le plan de poses est un calque en fondu).
 *
 * Les quatre cas du plan sont couverts : 1080 × 1920 (9:16) et 1920 × 1080 (16:9), durée courte (2 s) et longue (30 s).
 * Aucun appel réseau, aucune horloge : la fiche et les mots sont construits à la main.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGUE_BRIQUES } from "@/briques/plan-scenes/catalogue";
import { schemaPlanStrict } from "@/briques/plan-scenes/schema";
import { VERSION_FICHE_SCENES } from "@/briques/fiche-scenes";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import type { MotHorodate } from "@/domaine/types";
import { FORMAT_TABLEAU, STYLE_REFERENCE_1, type ElementTableau, type FicheTableau, type SceneTableau } from "@/moteurs/montage-tableau/fiche";
import {
  EFFETS_FERMES_PAR_MATRICE_TABLEAU,
  EFFETS_POSES_TABLEAU,
  EFFETS_SANS_MOT_TABLEAU,
  EFFETS_SANS_PIECE_TABLEAU,
  GENERATEUR_DOSAGE_TABLEAU,
  GENERATEUR_RYTHME_TABLEAU,
  GRAINE_RYTHME_TABLEAU,
  NIVEAU_RYTHME_TABLEAU,
  PIECES_POSES_TABLEAU,
  effetsDistribuablesTableau,
  effetsPosablesTableau,
  effetsPosesTableau,
  intervallesDessin,
  niveauPosesTableau,
  planDesPosesTableau,
  posesRythmeTableau,
  ratioDuFormatTableau,
  type DemandePosesTableau,
} from "@/moteurs/montage-tableau/rythme";

/** Les deux formats du plan : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const CAS: readonly { nom: string; ratio: "9:16" | "16:9"; format: { largeur: number; hauteur: number } }[] = [
  { nom: "9:16", ratio: "9:16", format: { largeur: 1080, hauteur: 1920 } },
  { nom: "16:9", ratio: "16:9", format: { largeur: 1920, hauteur: 1080 } },
];

/** Durées du plan : courte (≤ 2 s) et longue. */
const DUREES = [2, 30];

/** Les quatre niveaux de la matrice B.3, du plus calme au plus dense. */
const NIVEAUX = ["aucun", ...NIVEAUX_RYTHME] as const;

/** Mots réguliers (un toutes les 0,4 s), tous forts (« facture », « devis ») : une liste qui exige un mot fort a de quoi se poser. */
function motsHorodates(dureeSec: number): MotHorodate[] {
  const n = Number.isFinite(dureeSec) && dureeSec > 0 ? Math.floor(dureeSec / 0.4) + 1 : 2;
  return Array.from({ length: n }, (_, i) => ({ mot: i % 2 === 0 ? "facture" : "devis", debutSec: +(i * 0.4).toFixed(3), finSec: +(i * 0.4 + 0.3).toFixed(3) }));
}

/**
 * Une fiche calée minimale, au style page écrite au crayon : deux scènes, deux moitiés de la durée. Avec `dessin`, un
 * dessin à l'ancre 0 de la première scène : `momentsDuStylo` le trace de 0 à 1 000 ms.
 */
function ficheDe(dureeSec: number, avecDessin = true): FicheTableau {
  const total = Math.round(dureeSec * 1000);
  const milieu = Math.round(total / 2);
  const texte = motsHorodates(dureeSec).map((m) => m.mot).join(" ");
  const elements: ElementTableau[] = avecDessin ? [{ id: "e01", type: "dessin", dessinId: "calendrier", cote: "droite", ancre: 0 }] : [];
  const scenes: SceneTableau[] = [
    { id: "s01", role: "accroche", page: 1, texteDit: texte, debutMs: 0, finMs: milieu, elements },
    { id: "s02", role: "etape", page: 2, texteDit: texte, debutMs: milieu, finMs: total, elements: [] },
  ];
  return {
    version: VERSION_FICHE_SCENES,
    formatId: FORMAT_TABLEAU,
    videoId: "video-essai",
    versionId: "v1",
    habillage: STYLE_REFERENCE_1,
    stylo: "crayon",
    ratio: "9:16",
    structure: "erreur-corrigee",
    serie: { code: "ESSAI", nom: "Essai" },
    douleur: "",
    gesteMinute: "",
    appelId: null,
    scenes,
  };
}

/** Demande complète, allumée au cran « dynamique » par défaut. */
function demande(o: Partial<DemandePosesTableau> & { format: { largeur: number; hauteur: number }; dureeSec: number }): DemandePosesTableau {
  return { actif: true, fiche: ficheDe(o.dureeSec), mots: motsHorodates(o.dureeSec), cran: "dynamique", ...o } as DemandePosesTableau;
}

const descripteur = (id: string) => CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id);

/** Identité d'une scène de la fiche : rien de ce que les poses pourraient toucher. */
const identiteScene = (s: SceneTableau) => ({ id: s.id, role: s.role, page: s.page, texteDit: s.texteDit, elements: s.elements, debutMs: s.debutMs, finMs: s.finMs });

const copie = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe("poses du rythme du tableau — la porte est ÉTEINTE par défaut", () => {
  it("éteint : la MÊME fiche est rendue (mêmes scènes, aucun plan, aucune pose)", () => {
    for (const { format } of CAS) {
      for (const duree of DUREES) {
        const fiche = ficheDe(duree);
        const avant = copie(fiche);
        const r = posesRythmeTableau(demande({ format, dureeSec: duree, fiche, actif: false }));
        expect(r.fiche).toBe(fiche);
        expect(r.poses).toEqual([]);
        expect(r.plan).toBeNull();
        expect(copie(fiche)).toEqual(avant);
      }
    }
  });

  it("seul `true` exact allume : toute autre valeur éteint", () => {
    const fiche = ficheDe(30);
    for (const actif of [undefined, null, false, 0, 1, "true", "oui", {}, [], { actif: true }] as unknown[]) {
      const r = posesRythmeTableau(demande({ format: CAS[0]!.format, dureeSec: 30, fiche, actif: actif as boolean }));
      expect(r.fiche, JSON.stringify(actif) ?? "undefined").toBe(fiche);
      expect(r.poses, JSON.stringify(actif) ?? "undefined").toEqual([]);
      expect(r.plan, JSON.stringify(actif) ?? "undefined").toBeNull();
    }
  });

  it("allumé mais AUCUN niveau ouvert : la fiche reçue, aucune pose", () => {
    const fiche = ficheDe(30);
    // Niveau « aucun », puis un niveau illisible : le repli sur le cran du dosage vaut aussi « aucun ».
    for (const o of [{ niveau: "aucun" }, { niveau: 42, cran: "aucun" }, { niveau: "toString", cran: "aucun" }]) {
      const r = posesRythmeTableau(demande({ format: CAS[0]!.format, dureeSec: 30, fiche, ...o }));
      expect(r.fiche).toBe(fiche);
      expect(r.poses).toEqual([]);
      expect(r.plan).toBeNull();
    }
    // Le cran du dosage « aucun » ferme aussi tout.
    const r = posesRythmeTableau(demande({ format: CAS[0]!.format, dureeSec: 30, fiche, cran: "aucun" }));
    expect(r.fiche).toBe(fiche);
    expect(r.poses).toEqual([]);
    expect(r.plan).toBeNull();
  });
});

describe("poses du rythme du tableau — la table et la matrice B.3", () => {
  it("la table est celle de la fiche : six effets, aucun autre", () => {
    expect([...EFFETS_POSES_TABLEAU]).toEqual(["nuage-papiers", "liste-construite", "liste-cascade", "etape-fond-flou", "fin-logo-noir", "barre-temps"]);
    expect([...EFFETS_SANS_PIECE_TABLEAU]).toEqual(["fin-logo-noir", "nuage-papiers", "barre-temps"]);
    expect([...EFFETS_SANS_MOT_TABLEAU]).toEqual(["nuage-papiers", "barre-temps"]);
    expect([...EFFETS_FERMES_PAR_MATRICE_TABLEAU]).toEqual(["etape-fond-flou"]);
    for (const id of EFFETS_POSES_TABLEAU) expect(descripteur(id), id).toBeDefined();
    expect(descripteur("nuage-papiers")).toMatchObject({ famille: "F", portee: "calque", motsMax: 0 });
    expect(descripteur("barre-temps")).toMatchObject({ famille: "F", portee: "enveloppe-video", motsMax: 0 });
  });

  it("les deux noms du générateur passent par la correspondance de par-generateur.ts", () => {
    expect(GENERATEUR_RYTHME_TABLEAU).toBe("tableau-anime");
    expect(GENERATEUR_DOSAGE_TABLEAU).toBe("tableau");
    expect(NIVEAU_RYTHME_TABLEAU).toBe("standard");
  });

  it("le niveau vient du cran du dosage (« equilibre » → « standard »)", () => {
    expect(niveauPosesTableau("sobre")).toBe("sobre");
    expect(niveauPosesTableau("equilibre")).toBe("standard");
    expect(niveauPosesTableau("dynamique")).toBe("dynamique");
    expect(niveauPosesTableau("aucun")).toBe("aucun");
    for (const inconnu of [undefined, null, 42, {}, [], "n'importe quoi", "Dynamique", "toString", "__proto__"]) {
      expect(niveauPosesTableau(inconnu), JSON.stringify(inconnu) ?? "undefined").toBe("standard");
    }
  });

  it("les poses permises sont un sous-ensemble de la matrice du tableau, à tous les niveaux", () => {
    for (const niveau of NIVEAUX) {
      const permis = effetsPermis(GENERATEUR_RYTHME_TABLEAU, niveau);
      for (const id of effetsPosesTableau(niveau)) expect(permis, `${niveau} : ${id}`).toContain(id);
    }
    expect(effetsPosesTableau("aucun")).toEqual([]);
    expect(effetsPosesTableau("sobre")).toEqual(["fin-logo-noir"]);
    expect(effetsPosesTableau("standard")).toEqual(["nuage-papiers", "fin-logo-noir"]);
    expect(effetsPosesTableau("dynamique")).toEqual(["nuage-papiers", "liste-construite", "liste-cascade", "fin-logo-noir", "barre-temps"]);
    for (const niveau of NIVEAUX) expect(effetsPosesTableau(niveau), niveau).not.toContain("etape-fond-flou");
  });

  it("les poses POSABLES (scène du plan) sont celles qui ont une pièce : seule la liste reste", () => {
    expect(effetsPosablesTableau("dynamique")).toEqual(["liste-construite", "liste-cascade"]);
    expect(effetsPosablesTableau("standard")).toEqual([]);
    expect(effetsPosablesTableau("sobre")).toEqual([]);
    expect(PIECES_POSES_TABLEAU["liste-construite"]).toBe("liste-au-mot");
    expect(PIECES_POSES_TABLEAU["liste-cascade"]).toBe("liste-au-mot");
    expect(Object.hasOwn(PIECES_POSES_TABLEAU, "fin-logo-noir")).toBe(false);
    // « fin-logo-noir » ne peut pas se poser sur un mot (motsMax 0) ; « etape-fond-flou » exige un visage filmé.
    expect(descripteur("fin-logo-noir")).toMatchObject({ famille: "P", portee: "plein-cadre", motsMax: 0 });
    expect(descripteur("etape-fond-flou")).toMatchObject({ famille: "P", exigeVisage: true, exigeVideoFacecam: true });
  });

  it("les poses DISTRIBUABLES ajoutent les deux effets sans mot de la fiche br-papier-barre-v1", () => {
    // Le papier entre dès « standard », la barre de temps seulement en « dynamique » (matrice B.3).
    expect(effetsDistribuablesTableau("sobre")).toEqual([]);
    expect(effetsDistribuablesTableau("standard")).toEqual(["nuage-papiers"]);
    expect(effetsDistribuablesTableau("dynamique")).toEqual(["nuage-papiers", "liste-construite", "liste-cascade", "barre-temps"]);
    for (const id of EFFETS_SANS_MOT_TABLEAU) expect(effetsDistribuablesTableau("dynamique"), id).toContain(id);
  });

  it("le catalogue partagé n'est jamais modifié : les listes restent « a-venir »", () => {
    const avant = CATALOGUE_EFFETS_RYTHME.map((d) => `${d.id}:${d.etat}`).join("|");
    posesRythmeTableau(demande({ format: CAS[0]!.format, dureeSec: 30 }));
    expect(CATALOGUE_EFFETS_RYTHME.map((d) => `${d.id}:${d.etat}`).join("|")).toBe(avant);
    for (const id of effetsPosablesTableau("dynamique")) expect(descripteur(id)!.etat, id).toBe("a-venir");
  });

  it("ratio de la toile : 16:9 quand elle est plus large que haute, 9:16 sinon", () => {
    expect(ratioDuFormatTableau(CAS[0]!.format)).toBe("9:16");
    expect(ratioDuFormatTableau(CAS[1]!.format)).toBe("16:9");
    expect(ratioDuFormatTableau(undefined)).toBe("9:16");
    expect(ratioDuFormatTableau({ largeur: "1920", hauteur: 1080 })).toBe("9:16");
  });
});

describe("poses du rythme du tableau — allumé : hors tracé, aucune coupe (9:16 et 16:9)", () => {
  for (const { nom, format } of CAS) {
    for (const duree of DUREES) {
      it(`${nom}, ${duree} s : la fiche ne bouge pas, aucune pose pendant un tracé, aucune coupe`, () => {
        const fiche = ficheDe(duree);
        const avantFiche = copie(fiche);
        const avantScenes = fiche.scenes.map(identiteScene);
        const r = posesRythmeTableau(demande({ format, dureeSec: duree, fiche }));
        // 1. La fiche est LA MÊME (aucune coupe, aucun ajout, aucun retrait).
        expect(r.fiche).toBe(fiche);
        expect(copie(fiche)).toEqual(avantFiche);
        expect(fiche.scenes.map(identiteScene)).toEqual(avantScenes);
        expect(fiche.scenes).toHaveLength(2);
        // 2. Aucune pose ne touche un intervalle de tracé.
        const dessins = intervallesDessin(fiche);
        expect(dessins.length, `${nom} ${duree} s : le dessin de la fiche est bien tracé`).toBeGreaterThan(0);
        const permis = new Set(effetsDistribuablesTableau("dynamique"));
        for (const pose of r.poses) {
          expect(permis, pose.effetId).toContain(pose.effetId);
          expect(descripteur(pose.effetId)!.portee, pose.effetId).not.toBe("coupe");
          for (const d of dessins) expect(pose.debutMs < d.finMs && d.debutMs < pose.finMs, `${pose.effetId} ${pose.debutMs}-${pose.finMs} sur ${d.debutMs}-${d.finMs}`).toBe(false);
        }
        // 3. Le calque de poses : plan valide, transitions en fondu, jamais sur un tracé.
        if (r.plan) {
          const parse = schemaPlanStrict.safeParse(r.plan);
          expect(parse.success, parse.success ? "" : parse.error.message).toBe(true);
          for (const s of r.plan.scenes) {
            expect(s.transition.entree).toBe("fondu");
            expect(s.transition.sortie).toBe("fondu");
            expect(s.position).toBe("bas");
            for (const d of dessins) expect(s.debutMs < d.finMs && d.debutMs < s.finMs, `${s.id} sur ${d.debutMs}-${d.finMs}`).toBe(false);
            const params = s.parametres as { elements: { texte: string; surMot: number; aMs: number }[] };
            expect(params.elements.length).toBeGreaterThanOrEqual(2);
            const piece = CATALOGUE_BRIQUES[s.piece as keyof typeof CATALOGUE_BRIQUES];
            expect(piece.schema.safeParse(s.parametres).success, s.piece).toBe(true);
          }
        }
        // 4. Durée longue et cran dynamique : les listes se posent vraiment.
        if (duree >= 30) {
          expect(r.poses.length, `${nom} : au moins une pose`).toBeGreaterThan(0);
          expect(r.plan, `${nom} : un calque de poses`).not.toBeNull();
        }
      });
    }
  }

  it("sans aucun tracé dans la fiche, les poses du distributeur ne sont pas écartées", () => {
    const fiche = ficheDe(30, false);
    const r = posesRythmeTableau(demande({ format: CAS[0]!.format, dureeSec: 30, fiche }));
    expect(intervallesDessin(fiche).filter((d) => d.debutMs < 14000)).toEqual([]);
    expect(r.poses.length).toBeGreaterThan(0);
    expect(r.plan).not.toBeNull();
  });

  it("le texte des poses est RECOPIÉ des mots dits, jamais inventé", () => {
    const mots = motsHorodates(30);
    const dits = new Set(mots.map((m) => m.mot));
    const r = posesRythmeTableau(demande({ format: CAS[1]!.format, dureeSec: 30, mots }));
    expect(r.plan).not.toBeNull();
    for (const s of r.plan!.scenes) {
      const params = s.parametres as { elements: { texte: string }[] };
      for (const e of params.elements) for (const mot of e.texte.split(/\s+/)) expect(dits, mot).toContain(mot);
    }
  });

  it("deux appels identiques rendent le même résultat (graine fixe, aucune horloge)", () => {
    for (const { format } of CAS) {
      const fiche = ficheDe(30);
      const a = posesRythmeTableau(demande({ format, dureeSec: 30, fiche }));
      const b = posesRythmeTableau(demande({ format, dureeSec: 30, fiche }));
      expect(b).toEqual(a);
      expect(posesRythmeTableau(demande({ format, dureeSec: 30, fiche, graine: GRAINE_RYTHME_TABLEAU }))).toEqual(a);
      expect(a.fiche).toBe(fiche);
    }
  });

  it("le plan de poses seul est le même que celui de la porte, et son format suit la toile", () => {
    for (const { format } of CAS) {
      const fiche = ficheDe(30);
      const r = posesRythmeTableau(demande({ format, dureeSec: 30, fiche }));
      const mots = motsHorodates(30).map((m) => ({ texte: m.mot, debutMs: Math.round(m.debutSec * 1000), finMs: Math.round(m.finSec * 1000) }));
      expect(planDesPosesTableau(r.poses, mots, format, 30000, intervallesDessin(fiche))).toEqual(r.plan);
      expect(r.plan!.format).toEqual({ ...format, fps: 25 });
      expect(r.plan!.facecam).toBe(false);
      expect(r.plan!.mots).toHaveLength(76);
    }
  });
});

describe("poses du rythme du tableau — pureté et totalité", () => {
  it("ne lève JAMAIS : une entrée absurde rend la fiche reçue, aucune pose", () => {
    const fiche = ficheDe(30);
    const absurdes: unknown[] = [
      undefined,
      null,
      {},
      { actif: true },
      { actif: true, fiche: null },
      { actif: true, fiche },
      { actif: true, fiche, dureeSec: 0 },
      { actif: true, fiche, dureeSec: Number.NaN },
      { actif: true, fiche, dureeSec: 30, mots: null },
      { actif: true, fiche, dureeSec: 30, mots: [null, { mot: 42, debutSec: "x", finSec: null }] },
      { actif: true, fiche, dureeSec: 30, format: undefined },
      { actif: true, fiche, dureeSec: 30, format: { largeur: 0, hauteur: Number.NaN } },
      { actif: true, fiche, dureeSec: 30, format: { largeur: 1080, hauteur: 1920 }, graine: Number.NaN },
    ];
    for (const x of absurdes) expect(() => posesRythmeTableau(x as DemandePosesTableau), JSON.stringify(x) ?? "undefined").not.toThrow();
    expect(posesRythmeTableau(null as unknown as DemandePosesTableau)).toEqual({ fiche: undefined, poses: [], plan: null });
    expect(posesRythmeTableau({ actif: true, fiche, mots: [], dureeSec: 30, format: CAS[0]!.format })).toEqual({ fiche, poses: [], plan: null });
  });

  it("le module est PUR : aucun réseau, aucune horloge, aucun hasard, aucun import de service", () => {
    const source = readFileSync(new URL("../../src/moteurs/montage-tableau/rythme.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:|["']@\/services\//);
    expect(source).not.toMatch(/\bthrow\b/);
    expect(source).not.toMatch(/\bVideoAnimeeV4\b|briques-v4|reglages\.ts|travaux\.ts|contrat\.ts|monteur-facecam\.ts|fabrication\.ts/);
  });

  it("la fiche et ses scènes ne sont jamais modifiées par un appel allumé", () => {
    const fiche = ficheDe(30);
    const avant = copie(fiche);
    posesRythmeTableau(demande({ format: CAS[1]!.format, dureeSec: 30, fiche }));
    expect(copie(fiche)).toEqual(avant);
  });
});

describe("poses du rythme du tableau — le branchement dans fabriquer.ts", () => {
  it("fabriquer.ts : le repère EFFETS-V4 reste une retouche courte", () => {
    const source = readFileSync(new URL("../../src/moteurs/montage-tableau/fabriquer.ts", import.meta.url), "utf8");
    expect(source).toContain('import { posesRythmeTableau } from "./rythme";');
    expect(source).toContain("posesRythmeTableau({ actif: o.posesRythme?.actif === true");
    expect(source).toContain("posesTableauV4.plan ? { planScenes: posesTableauV4.plan }");
    expect(source).toContain("posesRythme?: { actif?: boolean; cran?: unknown }");
    expect((source.match(/^.*EFFETS-V4.*$/gm) ?? []).length).toBeLessThanOrEqual(10);
  });
});
