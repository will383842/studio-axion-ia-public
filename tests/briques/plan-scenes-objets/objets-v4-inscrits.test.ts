/**
 * Fiche 25 du plan des effets V4 : le nuage de papiers, la liste en cascade et le tampon d'échec sont inscrits au
 * plan de scènes, PORTE FERMÉE.
 *
 * (a) les 3 définitions sont dans `OBJETS_PLAN_SCENES`, une seule fois, et passent `verifierDefinition` ;
 * (b) avec `objetsPermis` vide (défaut), la consigne envoyée à Claude et le plan d'exemple restent identiques
 *     (empreintes sha256 relevées sur la base AVANT la modification) ;
 * (c) rendu pur de chaque définition, 9:16 et 16:9, durée courte et longue : SVG déterministe, sans image.
 *
 * Aucun appel réel, aucun réseau, aucune horloge. Imports RELATIFS interdits côté source, et le test ne passe
 * jamais par `plan-scenes-objets/registre.ts` (AM-18).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { DefinitionObjet } from "@/briques/motion/petits-objets/contrat";
import { verifierDefinition } from "@/briques/motion/petits-objets/contrat";
import { EXEMPLES_LISTE_CASCADE, OBJET_LISTE_CASCADE } from "@/briques/motion/petits-objets/liste-cascade";
import { EXEMPLES_NUAGE_PAPIERS, OBJET_NUAGE_PAPIERS } from "@/briques/motion/petits-objets/nuage-papiers";
import { EXEMPLES_TAMPON_ECHEC, OBJET_TAMPON_ECHEC } from "@/briques/motion/petits-objets/tampon-echec";
import { graineObjet, OBJETS_PLAN_SCENES } from "@/briques/plan-scenes/briques/objets-inscrits";
import { MOTS_DEMO, PLAN_DEMO } from "@/briques/plan-scenes/demo";
import { consignePlan } from "@/briques/plan-scenes/generateur";
import { validerPlan } from "@/briques/plan-scenes/validateur";

const IDS = ["objet-nuage-papiers", "objet-liste-cascade", "objet-tampon-echec"] as const;
type Id = (typeof IDS)[number];

const EXEMPLES: Record<Id, unknown> = {
  "objet-nuage-papiers": EXEMPLES_NUAGE_PAPIERS[0],
  "objet-liste-cascade": EXEMPLES_LISTE_CASCADE[0],
  "objet-tampon-echec": EXEMPLES_TAMPON_ECHEC[0],
};
/** Les définitions des modules d'effet, telles qu'elles doivent arriver dans `OBJETS_PLAN_SCENES`. */
const DEFINITIONS: Record<Id, DefinitionObjet<unknown>> = {
  "objet-nuage-papiers": OBJET_NUAGE_PAPIERS as unknown as DefinitionObjet<unknown>,
  "objet-liste-cascade": OBJET_LISTE_CASCADE as unknown as DefinitionObjet<unknown>,
  "objet-tampon-echec": OBJET_TAMPON_ECHEC as unknown as DefinitionObjet<unknown>,
};

/** Retrouve la définition par l'inscription elle-même (jamais par `plan-scenes-objets/registre.ts`). */
function definitionInscrite(id: Id): DefinitionObjet<unknown> {
  const def = OBJETS_PLAN_SCENES.find((d) => d.id === id);
  if (!def) throw new Error(`${id} absent de OBJETS_PLAN_SCENES`);
  return def as unknown as DefinitionObjet<unknown>;
}

/** Empreintes (sha256) relevées sur la base AVANT l'inscription : consigne figée, plan et scènes d'exemple. */
const CONSIGNE_AVANT = "96db206bff5f2b27ab156f965d9080060ab8481e32d0282ca7634cf502e17716";
const PLAN_AVANT = "ee6e6937e4d7b8a9da87327112db0c97f3aad9b40fd7217d0d1413a7a0256685";
const SCENES_AVANT = "b3ca5d9d127a408f516d7751b266cc241575c81f26a45f6c024de5a10716da52";
const sha = (texte: string) => createHash("sha256").update(texte).digest("hex");

describe("(a) inscription au plan et définition", () => {
  it.each(IDS)("%s : une seule entrée dans OBJETS_PLAN_SCENES, verifierDefinition « ok », exemple accepté", (id) => {
    expect(OBJETS_PLAN_SCENES.filter((d) => d.id === id)).toHaveLength(1);
    const def = definitionInscrite(id);
    expect(def).toBe(DEFINITIONS[id]);
    expect(def.id).toBe(id);
    expect(verifierDefinition(def)).toBe("ok");
    expect(def.valider(EXEMPLES[id])).not.toBeNull();
    expect(def.toile.largeur).toBeGreaterThan(0);
    expect(def.toile.hauteur).toBeGreaterThan(0);
  });

  it("les paramètres invalides restent refusés (null, sans exception)", () => {
    for (const id of IDS) {
      const def = definitionInscrite(id);
      for (const mauvais of [null, undefined, 42, "texte", []]) {
        expect(() => def.valider(mauvais), id).not.toThrow();
        expect(def.valider(mauvais), id).toBeNull();
      }
    }
  });
});

describe("(b) porte fermée : la consigne et le plan d'exemple restent identiques", () => {
  it("consigne envoyée à Claude : même texte et même empreinte qu'avant, avec ou sans liste vide", () => {
    const fixture = readFileSync(new URL("../plan-scenes/__fixtures__/consigne-avant-porte.txt", import.meta.url), "utf8");
    expect(consignePlan()).toBe(fixture);
    expect(sha(consignePlan())).toBe(CONSIGNE_AVANT);
    expect(consignePlan([])).toBe(consignePlan());
    for (const id of IDS) expect(consignePlan()).not.toContain(id);
  });

  it("plan d'exemple : mêmes empreintes de plan et de scènes qu'avant, aucun objet posé", () => {
    const plan = validerPlan(PLAN_DEMO, { mots: MOTS_DEMO, format: PLAN_DEMO.format, facecam: false }).plan;
    expect(sha(JSON.stringify(plan))).toBe(PLAN_AVANT);
    expect(sha(JSON.stringify(plan.scenes.map((s) => s.empreinte)))).toBe(SCENES_AVANT);
    expect(plan.scenes.some((s) => s.piece.startsWith("objet-"))).toBe(false);
    for (const id of IDS) expect(JSON.stringify(plan)).not.toContain(id);
  });
});

const FORMATS = [
  { nom: "9:16", largeur: 1080, hauteur: 1920, fps: 25 as const },
  { nom: "16:9", largeur: 1920, hauteur: 1080, fps: 25 as const },
] as const;
const DUREES = [
  { nom: "courte", ms: 1000 },
  { nom: "longue", ms: 4000 },
] as const;

describe("(c) rendu pur, 9:16 et 16:9, durée courte et longue", () => {
  for (const id of IDS) {
    for (const format of FORMATS) {
      for (const duree of DUREES) {
        it(`${id} · ${format.nom} · ${duree.nom} : SVG déterministe, début ≠ milieu, aucun <img`, () => {
          const def = definitionInscrite(id);
          const dureeImages = Math.ceil((duree.ms * format.fps) / 1000);
          const rendre = (image: number) =>
            renderToStaticMarkup(
              createElement(def.Rendu as never, {
                image,
                fps: format.fps,
                dureeImages,
                fond: "ivoire",
                parametres: EXEMPLES[id],
                ton: "neutre",
                graine: graineObjet(id),
              } as never) as never,
            );
          const debut = rendre(0);
          const milieu = rendre(Math.floor(dureeImages / 2));
          const fin = rendre(dureeImages - 1);
          expect(debut).toContain("<svg");
          expect(debut).not.toContain("<img");
          expect(debut).not.toContain("NaN");
          expect(milieu).toContain("<svg");
          expect(milieu).not.toContain("NaN");
          expect(fin).toContain("<svg");
          expect(debut).not.toBe(milieu);
          expect(rendre(Math.floor(dureeImages / 2))).toBe(milieu);
        });
      }
    }
  }
});
