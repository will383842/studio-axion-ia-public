/**
 * FICHE 37 — brancher le rythme du TUTORIEL D'OUTIL (`rythmeVideo.tutoriel-outil`, ÉTEINT par défaut).
 *
 * ÉTEINT : aucune pose, aucun logo — la sortie d'avant la fiche, à l'identique. ALLUMÉ : les poses de la table
 * (`etape-fond-flou`, `surlignage-groupe`, `capture-fond-flou`, `liste-construite`, `liste-cascade`) bornées par la
 * matrice B.3, les logos d'outils (`src/briques/motion/logos-outils/`) avec repli en texte seul, et RIEN sur la zone de
 * l'écran filmé (l'outil occupe tout le cadre, donc aucune boîte). MODE SANS VOIX (`modeVoix === "sans-voix"`) : aucune
 * pose calée sur des mots.
 *
 * Les quatre cas du plan sont couverts : 1080 × 1920 (9:16) et 1920 × 1080 (16:9), durée courte (2 s) et longue (30 s).
 * Aucun appel réseau, aucun appel payant.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DefinitionRole, EntreeRole } from "@/generateur/roles/types";
import { FOND_FLOU_DEFAUT } from "@/briques/motion/habillage-commun/fond-flou-carte";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";
import { ENTREE_S, SORTIE_S, TENUE_S } from "@/briques/motion/titres-couverture/etapes";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import type { MotHorodate } from "@/domaine/types";
import { roleAnalyste } from "@/moteurs/montage-tutoriel-outil/equipe/analyste";
import { roleChefDeProjet } from "@/moteurs/montage-tutoriel-outil/equipe/chef-de-projet";
import { appliquerSortie, prochainPas, type EntreesEquipe, type EtatEquipe } from "@/moteurs/montage-tutoriel-outil/equipe/orchestre";
import { roleStrategeValeur } from "@/moteurs/montage-tutoriel-outil/equipe/strategie-valeur";
import type { IdRole } from "@/moteurs/montage-tutoriel-outil/journal-roles";
import {
  DUREE_LOGO_MS,
  EFFET_LOGOS_OUTILS,
  EFFET_ETAPE_TUTORIEL_OUTIL,
  EFFETS_FERMES_PAR_MATRICE_TUTORIEL_OUTIL,
  EFFETS_POSES_TUTORIEL_OUTIL,
  EFFETS_SANS_MOT_TUTORIEL_OUTIL,
  FAMILLES_POSES_TUTORIEL_OUTIL,
  GENERATEUR_RYTHME_TUTORIEL_OUTIL,
  GRAINE_RYTHME_TUTORIEL_OUTIL,
  LOGOS_OUTILS_MAX,
  NIVEAU_RYTHME_TUTORIEL_OUTIL,
  ZONE_ECRAN_TUTORIEL,
  effetsPosablesTutorielOutil,
  effetsPosesTutorielOutil,
  fenetresEtapesTutorielOutil,
  logosOutilsTutorielOutil,
  niveauRythmeTutorielOutil,
  posesRythmeTutorielOutil,
  ratioDuFormatTutorielOutil,
  rythmeTutorielOutil,
  zoneEcranTutoriel,
  type DemandePosesTutorielOutil,
} from "@/moteurs/montage-tutoriel-outil/rythme";
import { entreesCompletes, fauxScenariste } from "../tutoriel-outil/equipe-doubles";

/** Les deux formats du plan : 1080 × 1920 (9:16) et 1920 × 1080 (16:9). */
const RATIOS: readonly { ratio: RatioEffet; format: { largeur: number; hauteur: number } }[] = [
  { ratio: "9:16", format: { largeur: 1080, hauteur: 1920 } },
  { ratio: "16:9", format: { largeur: 1920, hauteur: 1080 } },
];
const FORMAT_9_16 = RATIOS[0]!.format;
const FORMAT_16_9 = RATIOS[1]!.format;

/** Durées du plan : courte (≤ 2 s) et longue. */
const DUREES = [2, 30];

/** Les quatre niveaux de la matrice B.3, du plus calme au plus dense. */
const NIVEAUX = ["aucun", ...NIVEAUX_RYTHME] as const;

/** Mots réguliers (un toutes les 0,4 s), tous forts (« facture », « devis »). */
function motsDe(dureeSec: number, mots: readonly string[] = ["facture", "devis"]): MotHorodate[] {
  const n = Number.isFinite(dureeSec) && dureeSec > 0 ? Math.floor(dureeSec / 0.4) + 1 : 2;
  return Array.from({ length: n }, (_, i) => ({ mot: mots[i % mots.length]!, debutSec: +(i * 0.4).toFixed(3), finSec: +(i * 0.4 + 0.3).toFixed(3) }));
}

/** Demande de poses pour un format, une durée et un niveau donnés. */
const demande = (format: { largeur: number; hauteur: number }, dureeSec: number, niveau: unknown = "standard"): DemandePosesTutorielOutil => ({ actif: true, mots: motsDe(dureeSec), dureeSec, format, niveau });

/** Descripteur d'un effet du catalogue partagé. */
const descripteur = (id: string) => CATALOGUE_EFFETS_RYTHME.find((d) => d.id === id);

describe("table des poses du tutoriel-outil — la fiche et la matrice B.3", () => {
  it("la table est celle de la fiche, dans son ordre, et ne contient que des effets du catalogue", () => {
    expect([...EFFETS_POSES_TUTORIEL_OUTIL]).toEqual(["etape-fond-flou", "surlignage-groupe", "capture-fond-flou", "liste-construite", "liste-cascade", "verre"]);
    expect([...FAMILLES_POSES_TUTORIEL_OUTIL]).toEqual(["P", "T", "V", "F"]);
    expect(GENERATEUR_RYTHME_TUTORIEL_OUTIL).toBe("tutoriel-outil");
    expect(NIVEAU_RYTHME_TUTORIEL_OUTIL).toBe("sobre");
    expect(GRAINE_RYTHME_TUTORIEL_OUTIL).toBe(2027);
    for (const id of EFFETS_POSES_TUTORIEL_OUTIL) expect(descripteur(id), id).toBeDefined();
    for (const id of EFFETS_POSES_TUTORIEL_OUTIL) expect(FAMILLES_POSES_TUTORIEL_OUTIL, id).toContain(descripteur(id)!.famille);
  });

  it("les poses ouvertes sont un sous-ensemble de la matrice, à tous les niveaux", () => {
    for (const niveau of NIVEAUX) {
      const permis = effetsPermis(GENERATEUR_RYTHME_TUTORIEL_OUTIL, niveau);
      for (const id of effetsPosesTutorielOutil(niveau)) expect(permis, `${niveau} : ${id}`).toContain(id);
    }
    expect(effetsPosesTutorielOutil("aucun")).toEqual([]);
    // « sobre » n'ouvre aucun effet de la table (la matrice n'y ouvre que coupe-franche, mot-emphase, fin-logo-noir).
    expect(effetsPosesTutorielOutil("sobre")).toEqual([]);
    expect(effetsPosesTutorielOutil("standard")).toEqual(["surlignage-groupe", "capture-fond-flou"]);
    expect(effetsPosesTutorielOutil("dynamique")).toEqual(["surlignage-groupe", "capture-fond-flou", "liste-construite", "liste-cascade", "verre"]);
  });

  it("les poses POSABLES écartent les effets sans mot (capture-fond-flou et le verre), jamais inventées", () => {
    expect([...EFFETS_SANS_MOT_TUTORIEL_OUTIL]).toEqual(["capture-fond-flou", "verre"]);
    expect(effetsPosablesTutorielOutil("standard")).toEqual(["surlignage-groupe"]);
    expect(effetsPosablesTutorielOutil("dynamique")).toEqual(["surlignage-groupe", "liste-construite", "liste-cascade"]);
    for (const id of EFFETS_SANS_MOT_TUTORIEL_OUTIL) {
      expect(descripteur(id)!.motsMax, id).toBe(0);
      expect(effetsPosablesTutorielOutil("dynamique"), id).not.toContain(id);
    }
    // etape-fond-flou exige un visage filmé : la matrice ne l'ouvre jamais au tutoriel d'outil, qui n'en a pas.
    expect([...EFFETS_FERMES_PAR_MATRICE_TUTORIEL_OUTIL]).toEqual([EFFET_ETAPE_TUTORIEL_OUTIL]);
    for (const id of EFFETS_FERMES_PAR_MATRICE_TUTORIEL_OUTIL) {
      expect(descripteur(id)).toMatchObject({ exigeVisage: true, exigeVideoFacecam: true });
      expect(effetsPosesTutorielOutil("dynamique"), id).not.toContain(id);
    }
  });

  it("les logos d'outils sont ouverts par la matrice comme `rangee-logos` (standard et dynamique, jamais sobre)", () => {
    expect(EFFET_LOGOS_OUTILS).toBe("rangee-logos");
    expect(effetsPermis(GENERATEUR_RYTHME_TUTORIEL_OUTIL, "sobre")).not.toContain(EFFET_LOGOS_OUTILS);
    expect(effetsPermis(GENERATEUR_RYTHME_TUTORIEL_OUTIL, "standard")).toContain(EFFET_LOGOS_OUTILS);
    expect(effetsPermis(GENERATEUR_RYTHME_TUTORIEL_OUTIL, "dynamique")).toContain(EFFET_LOGOS_OUTILS);
  });

  it("le catalogue partagé n'est jamais modifié : les poses de la fiche restent « a-venir »", () => {
    const avant = CATALOGUE_EFFETS_RYTHME.map((d) => `${d.id}:${d.etat}`).join("|");
    posesRythmeTutorielOutil(demande(FORMAT_9_16, 30, "dynamique"));
    logosOutilsTutorielOutil({ ...demande(FORMAT_9_16, 30, "standard"), mots: motsDe(30, ["Excel"]) });
    expect(CATALOGUE_EFFETS_RYTHME.map((d) => `${d.id}:${d.etat}`).join("|")).toBe(avant);
    for (const id of ["surlignage-groupe", "capture-fond-flou", "liste-construite", "liste-cascade"]) expect(descripteur(id)!.etat, id).toBe("a-venir");
  });
});

describe("br-verre-etape-v1 — le verre et la prise floutée de l'étape (C11-C2)", () => {
  /** Une pose du distributeur, réduite à ce que la prise floutée lit. */
  const pose = (effetId: string, debutMs: number, finMs = debutMs + 2000): PoseEffet => ({ effetId, debutMs, finMs, motIndex: 0, zone: "plein" });

  it("la table ouvre le verre en FIN de liste, sans bouger l'ordre de la fiche", () => {
    expect(EFFETS_POSES_TUTORIEL_OUTIL[EFFETS_POSES_TUTORIEL_OUTIL.length - 1]).toBe("verre");
    expect([...EFFETS_POSES_TUTORIEL_OUTIL].slice(0, 5)).toEqual(["etape-fond-flou", "surlignage-groupe", "capture-fond-flou", "liste-construite", "liste-cascade"]);
    expect(descripteur("verre")).toMatchObject({ famille: "F", portee: "calque", etat: "pret", motsMax: 0 });
  });

  it("la matrice B.3 ouvre le verre au tutoriel d'outil au seul niveau « dynamique »", () => {
    for (const niveau of ["aucun", "sobre", "standard"]) expect(effetsPosesTutorielOutil(niveau), niveau).not.toContain("verre");
    expect(effetsPosesTutorielOutil("dynamique")).toContain("verre");
    // Mais le distributeur ne l'ose pas (`motsMax: 0`) : il ne sort donc jamais d'une pose.
    expect(EFFETS_SANS_MOT_TUTORIEL_OUTIL).toContain("verre");
    for (const { ratio, format } of RATIOS) for (const duree of DUREES) for (const p of posesRythmeTutorielOutil(demande(format, duree, "dynamique"))) expect(p.effetId, ratio).not.toBe("verre");
  });

  it("une fenêtre par pose d'étape, celle de la pièce : 2,5 s, décor seulement, valeurs par défaut", () => {
    expect(ENTREE_S + TENUE_S + SORTIE_S).toBeCloseTo(2.5, 10);
    const fenetres = fenetresEtapesTutorielOutil([pose(EFFET_ETAPE_TUTORIEL_OUTIL, 4000), pose(EFFET_ETAPE_TUTORIEL_OUTIL, 1000)]);
    expect(fenetres.map((f) => f.debutSec)).toEqual([1, 4]);
    for (const f of fenetres) {
      expect(f.finSec - f.debutSec).toBeCloseTo(ENTREE_S + TENUE_S + SORTIE_S, 10);
      expect([f.flouPx, f.assombrir, f.fonduSec]).toEqual([FOND_FLOU_DEFAUT.flouPx, FOND_FLOU_DEFAUT.assombrir, FOND_FLOU_DEFAUT.fonduSec]);
      // Le flou vise le DÉCOR : jamais la personne.
      expect(f.cible).toBe("decor");
    }
  });

  it("aucune autre pose ne donne de fenêtre ; une entrée illisible est ignorée, jamais une exception", () => {
    expect(fenetresEtapesTutorielOutil([])).toEqual([]);
    expect(fenetresEtapesTutorielOutil([pose("surlignage-groupe", 0)])).toEqual([]);
    expect(fenetresEtapesTutorielOutil(null as unknown as PoseEffet[])).toEqual([]);
    expect(fenetresEtapesTutorielOutil(undefined as unknown as PoseEffet[])).toEqual([]);
    const absurdes = [null, { effetId: EFFET_ETAPE_TUTORIEL_OUTIL, debutMs: Number.NaN }, { effetId: EFFET_ETAPE_TUTORIEL_OUTIL, debutMs: -1 }] as unknown as PoseEffet[];
    expect(fenetresEtapesTutorielOutil(absurdes)).toEqual([]);
    expect(fenetresEtapesTutorielOutil([pose(EFFET_ETAPE_TUTORIEL_OUTIL, 0)], { decorSepare: false })).toEqual([]);
    expect(fenetresEtapesTutorielOutil([pose(EFFET_ETAPE_TUTORIEL_OUTIL, 0)], null as never)[0].flouPx).toBe(FOND_FLOU_DEFAUT.flouPx);
  });

  it("la matrice ferme l'étape au tutoriel d'outil : la liste est vide, même allumé et au dynamique", () => {
    for (const { ratio, format } of RATIOS) {
      for (const duree of DUREES) {
        const r = rythmeTutorielOutil(demande(format, duree, "dynamique"));
        expect(r.fenetresEtapes, ratio).toEqual([]);
        // La mécanique est branchée : elle rendrait la prise floutée de chaque pose d'étape, s'il y en avait.
        expect(r.fenetresEtapes).toEqual(fenetresEtapesTutorielOutil(r.poses));
        expect(r.poses.some((p) => p.effetId === EFFET_ETAPE_TUTORIEL_OUTIL)).toBe(false);
      }
    }
  });

  it("le module importe la pièce (jamais une copie) et n'écrit aucun flou à la main", () => {
    const src = readFileSync(new URL("../../src/moteurs/montage-tutoriel-outil/rythme.ts", import.meta.url), "utf8");
    expect(src).toContain('from "@/briques/motion/titres-couverture/fond-etape"');
    expect(src).toContain("fondFlouSousEtape(");
    expect(src).not.toMatch(/flouPx:\s*\d/); // aucune valeur de flou recopiée : elles viennent de la pièce
  });
});

describe("rythme du tutoriel-outil — la porte est ÉTEINTE par défaut", () => {
  it("éteint : aucune pose, aucun logo, dans les deux formats et les deux durées", () => {
    for (const { format } of RATIOS) {
      for (const duree of DUREES) {
        const d = { actif: false, mots: motsDe(duree), dureeSec: duree, format, niveau: "dynamique" } as DemandePosesTutorielOutil;
        expect(posesRythmeTutorielOutil(d)).toEqual([]);
        expect(logosOutilsTutorielOutil(d)).toEqual([]);
        expect(rythmeTutorielOutil(d)).toEqual({ poses: [], logos: [], fenetresEtapes: [] });
      }
    }
  });

  it("seul `true` exact allume : toute autre valeur éteint", () => {
    for (const actif of [undefined, null, false, 0, 1, "true", "oui", {}, [], { actif: true }] as unknown[]) {
      const d = { actif: actif as boolean, mots: motsDe(30), dureeSec: 30, format: FORMAT_9_16, niveau: "dynamique" };
      expect(posesRythmeTutorielOutil(d), JSON.stringify(actif) ?? "undefined").toEqual([]);
    }
  });

  it("niveau « aucun » : le planificateur ne pose rien, même allumé", () => {
    for (const { format } of RATIOS) expect(posesRythmeTutorielOutil(demande(format, 30, "aucun"))).toEqual([]);
    expect(posesRythmeTutorielOutil(demande(FORMAT_9_16, 30, "inconnu"))).toEqual([]);
  });
});

describe("rythme du tutoriel-outil — mode sans voix : aucun effet calé sur des mots", () => {
  for (const { ratio, format } of RATIOS) {
    for (const duree of DUREES) {
      for (const niveau of ["sobre", "standard", "dynamique"] as const) {
        it(`${ratio}, ${duree} s, ${niveau} : poses et logos vides`, () => {
          const d: DemandePosesTutorielOutil = { actif: true, mots: motsDe(duree, ["Excel", "facture", "Notion", "devis"]), dureeSec: duree, format, niveau, modeVoix: "sans-voix" };
          expect(posesRythmeTutorielOutil(d)).toEqual([]);
          expect(logosOutilsTutorielOutil(d)).toEqual([]);
          expect(rythmeTutorielOutil(d)).toEqual({ poses: [], logos: [], fenetresEtapes: [] });
        });
      }
    }
  }

  it("seul « sans-voix » exact coupe : une autre valeur laisse le rythme se décider", () => {
    const avec = posesRythmeTutorielOutil(demande(FORMAT_9_16, 30, "standard"));
    for (const modeVoix of ["SANS-VOIX", "sans voix", "avec-voix", ""]) {
      expect(posesRythmeTutorielOutil({ ...demande(FORMAT_9_16, 30, "standard"), modeVoix }), modeVoix).toEqual(avec);
    }
  });
});

describe("rythme du tutoriel-outil — allumé, les poses viennent de la table ∩ matrice", () => {
  for (const { ratio, format } of RATIOS) {
    for (const duree of DUREES) {
      for (const niveau of ["standard", "dynamique"] as const) {
        it(`${ratio}, ${duree} s, ${niveau} : tout se pose sur un mot, jamais sur l'écran filmé`, () => {
          const poses = posesRythmeTutorielOutil(demande(format, duree, niveau));
          const permis = effetsPosablesTutorielOutil(niveau);
          for (const pose of poses) {
            expect(permis, pose.effetId).toContain(pose.effetId);
            expect(pose.debutMs).toBeGreaterThanOrEqual(0);
            expect(pose.finMs).toBeGreaterThan(pose.debutMs);
            expect(pose.finMs).toBeLessThanOrEqual(duree * 1000);
            expect(pose.motIndex).toBeGreaterThanOrEqual(0);
            // L'outil occupe tout le cadre : aucune boîte n'est libre, donc rien par-dessus l'écran.
            expect(pose.boite).toBeNull();
          }
        });
      }
    }
  }

  it("standard et dynamique, 30 s : les poses existent dans les deux formats", () => {
    for (const { ratio, format } of RATIOS) {
      expect(posesRythmeTutorielOutil(demande(format, 30, "standard")).length, ratio).toBeGreaterThan(0);
      const dynamique = posesRythmeTutorielOutil(demande(format, 30, "dynamique"));
      expect(dynamique.length, ratio).toBeGreaterThan(0);
      // Le dynamique ouvre les listes en plus du surlignage (le distributeur en choisit une, jamais les deux).
      expect(dynamique.some((p) => p.effetId === "liste-construite" || p.effetId === "liste-cascade"), ratio).toBe(true);
    }
  });

  it("sobre : la matrice n'ouvre aucune pose de la table (allumé, mais rien à poser)", () => {
    for (const { format } of RATIOS) {
      expect(posesRythmeTutorielOutil(demande(format, 30, "sobre"))).toEqual([]);
    }
  });

  it("deux appels identiques rendent le même résultat (graine fixe, aucune horloge)", () => {
    for (const { format } of RATIOS) {
      const d = demande(format, 30, "dynamique");
      expect(posesRythmeTutorielOutil(d)).toEqual(posesRythmeTutorielOutil(d));
      expect(posesRythmeTutorielOutil({ ...d, graine: GRAINE_RYTHME_TUTORIEL_OUTIL })).toEqual(posesRythmeTutorielOutil(d));
    }
  });

  it("ratio et zone de l'écran filmé : 16:9 quand la toile est large, 9:16 sinon, plein cadre connu seulement", () => {
    expect(ratioDuFormatTutorielOutil(FORMAT_9_16)).toBe("9:16");
    expect(ratioDuFormatTutorielOutil(FORMAT_16_9)).toBe("16:9");
    expect(ratioDuFormatTutorielOutil(undefined)).toBe("9:16");
    expect(ratioDuFormatTutorielOutil({ largeur: "1080", hauteur: 1920 })).toBe("9:16");
    expect(ZONE_ECRAN_TUTORIEL).toEqual({ x: 0, y: 0, largeur: 100, hauteur: 100 });
    for (const { ratio } of RATIOS) expect(zoneEcranTutoriel(ratio)).toEqual(ZONE_ECRAN_TUTORIEL);
    expect(zoneEcranTutoriel("inconnu")).toBeNull();
  });
});

describe("rythme du tutoriel-outil — les logos d'outils et leur repli texte", () => {
  const MOTS_OUTILS = ["Ouvrez", "Excel", "puis", "Notion", "dans", "le", "navigateur"] as const;

  it("détecte les outils nommés, une pose par outil, avec repli texte quand le dessin manque", () => {
    for (const { ratio, format } of RATIOS) {
      for (const duree of DUREES) {
        const d: DemandePosesTutorielOutil = { actif: true, mots: motsDe(duree, MOTS_OUTILS), dureeSec: duree, format, niveau: "standard" };
        const logos = logosOutilsTutorielOutil(d);
        expect(logos.length, `${ratio}, ${duree} s`).toBe(2);
        expect(logos.map((l) => l.outilId)).toEqual(["excel", "notion"]);
        expect(logos.map((l) => l.nom)).toEqual(["Excel", "Notion"]);
        expect(new Set(logos.map((l) => l.outilId)).size).toBe(logos.length);
        for (const logo of logos) {
          expect(logo.repli).toBe("texte");
          expect(logo.dessin).toBeNull();
          expect(logo.logoId).toBe(logo.outilId);
          expect(logo.boite).toBeNull();
          expect(logo.finMs).toBeGreaterThan(logo.debutMs);
          expect(logo.finMs - logo.debutMs).toBeLessThanOrEqual(DUREE_LOGO_MS);
          expect(logo.finMs).toBeLessThanOrEqual(duree * 1000);
        }
      }
    }
  });

  it("un dessin présent est rendu tel quel (repli « logo ») ; la table est injectée", () => {
    const dessin: DessinLogo = { vue: [0, 0, 10, 10], noeuds: [] };
    const d: DemandePosesTutorielOutil = {
      actif: true,
      mots: motsDe(30, MOTS_OUTILS),
      dureeSec: 30,
      format: FORMAT_9_16,
      niveau: "standard",
      tableLogos: { excel: dessin },
    };
    const logos = logosOutilsTutorielOutil(d);
    expect(logos.find((l) => l.outilId === "excel")).toMatchObject({ repli: "logo", dessin });
    expect(logos.find((l) => l.outilId === "notion")).toMatchObject({ repli: "texte", dessin: null });
  });

  it("aucun logo : porte éteinte, sans voix, niveau sobre ou aucun, ou aucun outil nommé", () => {
    const base: DemandePosesTutorielOutil = { actif: true, mots: motsDe(30, MOTS_OUTILS), dureeSec: 30, format: FORMAT_9_16, niveau: "standard" };
    expect(logosOutilsTutorielOutil({ ...base, actif: false })).toEqual([]);
    expect(logosOutilsTutorielOutil({ ...base, modeVoix: "sans-voix" })).toEqual([]);
    expect(logosOutilsTutorielOutil({ ...base, niveau: "sobre" })).toEqual([]);
    expect(logosOutilsTutorielOutil({ ...base, niveau: "aucun" })).toEqual([]);
    expect(logosOutilsTutorielOutil({ ...base, mots: motsDe(30, ["facture", "devis"]) })).toEqual([]);
  });

  it("un nom ambigu exige sa majuscule et n'est pas pris en début de phrase", () => {
    const base: DemandePosesTutorielOutil = { actif: true, dureeSec: 30, format: FORMAT_9_16, niveau: "standard" };
    /** 76 mots réguliers ; un seul porte le mot voulu, à l'indice donné (aucune autre occurrence). */
    const motsAvec = (mot: string, index: number): MotHorodate[] =>
      Array.from({ length: 76 }, (_, i) => ({ mot: i === index ? mot : "facture", debutSec: +(i * 0.4).toFixed(3), finSec: +(i * 0.4 + 0.3).toFixed(3) }));
    // « Claude » en début de phrase : ignoré (mot courant du français).
    expect(logosOutilsTutorielOutil({ ...base, mots: motsAvec("Claude", 0) })).toEqual([]);
    // Plus loin dans la phrase, avec sa majuscule : reconnu.
    expect(logosOutilsTutorielOutil({ ...base, mots: motsAvec("Claude", 2) }).map((l) => l.outilId)).toEqual(["claude"]);
    // En minuscules : ignoré.
    expect(logosOutilsTutorielOutil({ ...base, mots: motsAvec("claude", 2) })).toEqual([]);
  });

  it("au plus trois logos par vidéo", () => {
    const logos = logosOutilsTutorielOutil({ actif: true, mots: motsDe(30, ["Excel", "Notion", "Slack", "Zapier", "Canva"]), dureeSec: 30, format: FORMAT_9_16, niveau: "standard" });
    expect(logos).toHaveLength(LOGOS_OUTILS_MAX);
  });
});

describe("rythme du tutoriel-outil — pureté et totalité", () => {
  it("ne lève JAMAIS (le module rattrape tout) et une entrée absurde ne pose rien", () => {
    const absurdes: unknown[] = [
      undefined,
      null,
      {},
      { actif: true },
      { actif: true, mots: null },
      { actif: true, mots: [null, { mot: 42, debutSec: "x", finSec: null }], dureeSec: 30, niveau: "dynamique" },
      { actif: true, mots: motsDe(30), dureeSec: 0 },
      { actif: true, mots: motsDe(30), dureeSec: Number.NaN },
      { actif: true, mots: motsDe(30), dureeSec: 30, format: undefined },
      { actif: true, mots: motsDe(30), dureeSec: 30, graine: Number.NaN },
    ];
    for (const d of absurdes) {
      expect(() => posesRythmeTutorielOutil(d as DemandePosesTutorielOutil), JSON.stringify(d) ?? "undefined").not.toThrow();
      expect(() => logosOutilsTutorielOutil(d as DemandePosesTutorielOutil), JSON.stringify(d) ?? "undefined").not.toThrow();
      expect(() => rythmeTutorielOutil(d as DemandePosesTutorielOutil), JSON.stringify(d) ?? "undefined").not.toThrow();
    }
    expect(posesRythmeTutorielOutil(null as unknown as DemandePosesTutorielOutil)).toEqual([]);
    expect(rythmeTutorielOutil(undefined as unknown as DemandePosesTutorielOutil)).toEqual({ poses: [], logos: [], fenetresEtapes: [] });
  });

  it("niveau : un niveau explicite valide prime, sinon le cran du dosage, sinon le profil (« sobre »)", () => {
    for (const niveau of NIVEAUX) expect(niveauRythmeTutorielOutil(niveau)).toBe(niveau);
    expect(niveauRythmeTutorielOutil(undefined, "equilibre")).toBe("standard");
    expect(niveauRythmeTutorielOutil(undefined, "dynamique")).toBe("dynamique");
    expect(niveauRythmeTutorielOutil(undefined, "aucun")).toBe("aucun");
    for (const valeur of [undefined, null, 42, {}, [], "toString", "__proto__", ""]) expect(niveauRythmeTutorielOutil(valeur)).toBe("sobre");
  });

  it("le module est PUR : aucun réseau, aucune horloge, aucun hasard, aucun import de service", () => {
    const source = readFileSync(new URL("../../src/moteurs/montage-tutoriel-outil/rythme.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:|["']@\/services\//);
    expect(source).not.toMatch(/\bthrow\b/);
    expect(source).not.toMatch(/\bVideoAnimeeV4\b|briques-v4|reglages\.ts|travaux\.ts|contrat\.ts|monteur-facecam\.ts|fabrication\.ts/);
    expect(source).not.toMatch(/from "\.\.\//); // le module n'importe que par l'alias `@/`
  });
});

/* ------------------------------------------------------------------------------------------------------------ */
/* Le branchement dans l'orchestre de l'équipe                                                                  */
/* ------------------------------------------------------------------------------------------------------------ */

const FAUX: Partial<Record<IdRole, DefinitionRole>> = {
  "chef-de-projet": roleChefDeProjet as DefinitionRole,
  analyste: roleAnalyste as DefinitionRole,
  stratege: roleStrategeValeur as DefinitionRole,
};

const demandeEquipe = { phrase: "Suivre ses stocks sans tableur" };

/** Fait tourner l'équipe jusqu'au pas du réalisateur et rend l'état d'AVANT ce pas (aucun appel réel). */
async function etatAvantRealisateur(): Promise<EtatEquipe> {
  const entrees: EntreesEquipe = entreesCompletes();
  let e: EtatEquipe = { demande: demandeEquipe, payes: {} };
  for (let i = 0; i < 40; i++) {
    const p = prochainPas(e, entrees);
    if (!("faire" in p)) throw new Error("pas inattendu avant le réalisateur");
    if (p.faire === "realisateur") return e;
    if (!p.payant) {
      e = p.etat;
      continue;
    }
    const sortie = p.faire === "scenariste" ? fauxScenariste(e.fiche as never) : (FAUX[p.faire] as DefinitionRole).simuler(p.entree as EntreeRole);
    const a = await appliquerSortie(e, p.faire, sortie, entrees);
    e = a.etat;
  }
  throw new Error("boucle de l'équipe");
}

describe("orchestre de l'équipe — le rythme du tutoriel-outil reste ÉTEINT par défaut", () => {
  it("éteint (absente, false ou sans voix) : aucune décision rangée, la sortie est identique", async () => {
    const avant = await etatAvantRealisateur();
    const entrees = entreesCompletes();
    const defaut = prochainPas(avant, entrees);
    const eteint = prochainPas(avant, entrees, { rythmeTutorielOutil: { actif: false } });
    const sansVoix = prochainPas(avant, entrees, { rythmeTutorielOutil: { actif: true, modeVoix: "sans-voix", niveau: "dynamique" } });
    expect("etat" in defaut && defaut.etat.rythmeTutoriel).toBeUndefined();
    expect("etat" in eteint && eteint.etat.rythmeTutoriel).toBeUndefined();
    expect("etat" in sansVoix && sansVoix.etat.rythmeTutoriel).toBeUndefined();
    expect(eteint).toEqual(defaut);
    expect(sansVoix).toEqual(defaut);
  });

  it("allumé : la décision est rangée dans l'état (poses et/ou logos), jamais sur l'écran filmé", async () => {
    const avant = await etatAvantRealisateur();
    const p = prochainPas(avant, entreesCompletes(), { rythmeTutorielOutil: { actif: true, niveau: "dynamique" } });
    expect("etat" in p).toBe(true);
    const rythme = "etat" in p ? p.etat.rythmeTutoriel : undefined;
    // Le script provisoire de l'équipe dure assez longtemps pour que la table pose au moins une fois.
    expect(rythme).toBeDefined();
    expect(rythme!.poses.length + rythme!.logos.length).toBeGreaterThan(0);
    for (const pose of rythme!.poses) {
      expect(effetsPosesTutorielOutil("dynamique")).toContain(pose.effetId);
      expect(pose.boite).toBeNull();
    }
    for (const logo of rythme!.logos) expect(logo.boite).toBeNull();
  });

  it("orchestre.ts : le repère EFFETS-V4 reste une retouche courte, avec l'import et l'appel", () => {
    const source = readFileSync(new URL("../../src/moteurs/montage-tutoriel-outil/equipe/orchestre.ts", import.meta.url), "utf8");
    expect(source).toContain('from "../rythme"');
    expect(source).toContain("rythmeTutorielOutil({ actif: true");
    expect(source).toContain("rythmeTutoriel?: ResultatRythmeTutorielOutil;");
    expect((source.match(/^.*EFFETS-V4.*$/gm) ?? []).length).toBeLessThanOrEqual(10);
  });
});
