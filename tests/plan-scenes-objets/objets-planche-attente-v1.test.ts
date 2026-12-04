/**
 * BR-C9-42-OBJETS-v1 : les 4 petits objets ANIMÉS de la planche d'attente (l'appel à l'action, l'anneau de données, le
 * compteur à rouleau, le bouton « Prendre rendez-vous ») sont liés au plan de scènes, PORTE FERMÉE — rien n'est allumé,
 * aucune clé de réglage.
 * (a) la planche les montre, le registre les inscrit, le catalogue du plan les porte : mêmes définitions des deux côtés ;
 * (b) le plan de scènes les dessine : registre de rendu, scène GARDÉE quand la porte les ouvre, RETIRÉE sans permis ;
 * (c) éteint par défaut : aucun profil ne les ouvre pour le cas concret, aucune règle fixe ne les pose, consigne figée ;
 * (d) la porte pure du registre (`objetsPlancheAttente`) : éteinte sans permis, dans l'ordre du registre, jamais d'exception ;
 * (e) rendu pur de chacun : SVG déterministe, aucun `<img`, textes et valeurs de la planche.
 * Aucun appel réel, aucune horloge, aucun réseau.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { EntreeBibliotheque } from "@/briques/bibliotheque-video/types";
import { PROFILS_DU_CODE } from "@/briques/bibliotheque-video/profils";
import { VERSION_BIBLIOTHEQUE } from "@/briques/bibliotheque-video/version";
import { LIBELLE_APPEL_RDV } from "@/briques/motion/habillage-commun/sequence-appel";
import { DEF_APPEL_ACTION, EXEMPLES_APPEL_ACTION } from "@/briques/motion/petits-objets/appel-action";
import { DEF_APPEL_RDV, EXEMPLES_APPEL_RDV } from "@/briques/motion/petits-objets/appel-rdv";
import { OBJET_ANNEAU_DONNEES, EXEMPLES_ANNEAU } from "@/briques/motion/petits-objets/anneau-donnees";
import { OBJET_COMPTEUR_ROULEAU, EXEMPLES_ROULEAU } from "@/briques/motion/petits-objets/compteur-rouleau";
import type { DefinitionObjet, IdPetitObjet } from "@/briques/motion/petits-objets/contrat";
import { verifierDefinition } from "@/briques/motion/petits-objets/contrat";
import { RENDUS_BRIQUES } from "@/briques/plan-scenes/briques";
import { BRIQUES_OBJETS, OBJETS_PLAN_SCENES, RENDUS_OBJETS } from "@/briques/plan-scenes/briques/objets-inscrits";
import { CATALOGUE_BRIQUES, IDS_PIECES } from "@/briques/plan-scenes/catalogue";
import { PLAN_DEMO } from "@/briques/plan-scenes/demo";
import { consignePlan } from "@/briques/plan-scenes/generateur";
import type { MotMinute } from "@/briques/plan-scenes/schema";
import { TOILES } from "@/briques/plan-scenes/toiles";
import { validerPlan } from "@/briques/plan-scenes/validateur";
import { piecesPermisesDesEntrees } from "@/briques/plan-scenes-objets/pieces-permises";
import { OBJETS_PLANCHE_ATTENTE, definitionObjet, idsObjets, objetsPlancheAttente } from "@/briques/plan-scenes-objets/registre";
import { objetsDepuisMots } from "@/briques/plan-scenes-objets/regles";
import { ENTREES_ATTENTE } from "../../outils/planche-objets/PlancheObjetsAttente";

/** Les 4 objets de la planche d'attente, dans l'ordre de la planche. */
const QUATRE: readonly IdPetitObjet[] = ["objet-appel-action", "objet-anneau-donnees", "objet-compteur-rouleau", "objet-appel-rdv"];
/** La définition de chaque module, telle qu'elle doit arriver au registre et au catalogue. */
const DEFINITIONS: Readonly<Record<string, DefinitionObjet<unknown>>> = {
  "objet-appel-action": DEF_APPEL_ACTION as unknown as DefinitionObjet<unknown>,
  "objet-anneau-donnees": OBJET_ANNEAU_DONNEES as unknown as DefinitionObjet<unknown>,
  "objet-compteur-rouleau": OBJET_COMPTEUR_ROULEAU as unknown as DefinitionObjet<unknown>,
  "objet-appel-rdv": DEF_APPEL_RDV as unknown as DefinitionObjet<unknown>,
};
const EXEMPLES: Readonly<Record<string, unknown>> = {
  "objet-appel-action": EXEMPLES_APPEL_ACTION[0],
  "objet-anneau-donnees": EXEMPLES_ANNEAU[0],
  "objet-compteur-rouleau": EXEMPLES_ROULEAU[0],
  "objet-appel-rdv": EXEMPLES_APPEL_RDV[0],
};

const RACINE = join(__dirname, "..", "..");
const lire = (rel: string) => readFileSync(join(RACINE, rel), "utf8");
/** Tous les fichiers de code d'un dossier, récursivement. */
function fichiers(dossier: string): string[] {
  return readdirSync(join(RACINE, dossier)).flatMap((n) => {
    const rel = `${dossier}/${n}`;
    if (n === "node_modules" || n.startsWith(".")) return [];
    return statSync(join(RACINE, rel)).isDirectory() ? fichiers(rel) : /\.(ts|tsx|mts)$/.test(n) ? [rel] : [];
  });
}

describe("(a) la planche les montre, le registre les inscrit", () => {
  it("la liste du registre est celle de la planche, dans le même ordre, gelée", () => {
    expect([...OBJETS_PLANCHE_ATTENTE]).toEqual([...QUATRE]);
    expect(Object.isFrozen(OBJETS_PLANCHE_ATTENTE)).toBe(true);
    const deLaPlanche = [...new Set(ENTREES_ATTENTE.map((e) => e.id.replace(/#\d+$/, "")))];
    expect(deLaPlanche).toEqual([...QUATRE]);
  });

  it.each(QUATRE)("%s : au registre, au catalogue du plan et au registre de rendu, mêmes définitions", (id) => {
    const def = definitionObjet(id);
    expect(def).toBe(DEFINITIONS[id]);
    expect(verifierDefinition(def!)).toBe("ok");
    expect(def!.valider(EXEMPLES[id])).not.toBeNull();
    expect(idsObjets()).toContain(id);
    expect(OBJETS_PLAN_SCENES.find((d) => d.id === id)).toBe(DEFINITIONS[id]);
    expect(BRIQUES_OBJETS[id as keyof typeof BRIQUES_OBJETS].id).toBe(id);
    expect(RENDUS_OBJETS[id as keyof typeof RENDUS_OBJETS]).toBeTypeOf("function");
    expect(IDS_PIECES as readonly string[]).toContain(id);
    expect(CATALOGUE_BRIQUES[id as keyof typeof CATALOGUE_BRIQUES].toile).toEqual(def!.toile);
    expect(TOILES[id as keyof typeof TOILES]).toEqual(def!.toile);
  });

  it("les paramètres invalides restent refusés (null, sans exception)", () => {
    for (const id of QUATRE) {
      for (const mauvais of [null, undefined, 42, "texte", []]) {
        expect(() => definitionObjet(id)!.valider(mauvais), id).not.toThrow();
        expect(definitionObjet(id)!.valider(mauvais), id).toBeNull();
      }
    }
  });
});

describe("(b) le plan de scènes les dessine", () => {
  const MOTS: MotMinute[] = "J'ai gagné 42 heures cette semaine".split(" ").map((texte, i) => ({ texte, debutMs: i * 400, finMs: i * 400 + 350 }));
  const FORMAT = { largeur: 1080, hauteur: 1920, fps: 25 as const };
  /** Un plan d'une scène qui porte `piece`, comme le plan de scènes en reçoit un. */
  const planAvec = (piece: string, parametres: unknown) => {
    const p = structuredClone(PLAN_DEMO) as unknown as { scenes: Record<string, unknown>[] };
    p.scenes = [{ id: "o", version: 1, mots: { premier: 0, dernier: MOTS.length - 1 }, debutMs: 0, finMs: 4000, niveau: 1, position: "centre", transition: { entree: "fondu", sortie: "fondu", dureeMs: 400 }, piece, parametres }];
    return p;
  };

  it.each(QUATRE)("%s : dessiné par le registre de rendu du plan de scènes", (id) => {
    expect(RENDUS_BRIQUES[id as keyof typeof RENDUS_BRIQUES]).toBeTypeOf("function");
    expect(RENDUS_BRIQUES[id as keyof typeof RENDUS_BRIQUES]).toBe(RENDUS_OBJETS[id as keyof typeof RENDUS_OBJETS]);
  });

  it.each(QUATRE)("%s : porte ouverte, la scène qui le porte est GARDÉE", (id) => {
    const r = validerPlan(planAvec(id, EXEMPLES[id]), { mots: MOTS, format: FORMAT, facecam: false, objetsPermis: [id] });
    expect(r.plan.scenes.some((s) => s.piece === id), id).toBe(true);
    expect(r.remarques.some((x) => x.code === "OBJET_NON_PERMIS"), id).toBe(false);
  });

  it.each(QUATRE)("%s : porte fermée (aucun permis), la scène est retirée et le plan ne le cite plus", (id) => {
    const r = validerPlan(planAvec(id, EXEMPLES[id]), { mots: MOTS, format: FORMAT, facecam: false });
    expect(r.plan.scenes.some((s) => s.piece === id), id).toBe(false);
    expect(JSON.stringify(r.plan), id).not.toContain(id);
  });
});

describe("(c) éteint par défaut : aucun profil, aucune règle, aucune consigne", () => {
  const entrees = (nom: string): EntreeBibliotheque => ({ version: VERSION_BIBLIOTHEQUE, profil: PROFILS_DU_CODE[nom]!, recents: [], graine: "G", figeeLe: "2026-11-20" });
  const permisDe = (nom: string) => piecesPermisesDesEntrees({ bibliothequeVideo: entrees(nom) });

  it("aucun profil du code ne permet les deux appels (objet.appel)", () => {
    for (const nom of Object.keys(PROFILS_DU_CODE)) {
      const permises = permisDe(nom);
      for (const id of ["objet-appel-action", "objet-appel-rdv"]) expect(permises, `${nom} · ${id}`).not.toContain(id);
    }
    expect(piecesPermisesDesEntrees({})).toEqual([]);
  });

  it("le seul profil qui ouvre les deux chiffres est le tableau animé, et il ne les pose jamais", () => {
    // ALLUMER-OBJETS-TABLEAU-v21m ouvre 11 pièces au tableau animé, dont l'anneau et le compteur : jamais posées
    // (objets-allumes-v20g (f)), le moteur du tableau ne sait poser que gros chiffre, étape et coche.
    const ouverts = Object.keys(PROFILS_DU_CODE).filter((nom) => QUATRE.some((id) => permisDe(nom).includes(id)));
    expect(ouverts).toEqual(["tableau-anime"]);
    expect(QUATRE.filter((id) => permisDe("tableau-anime").includes(id))).toEqual(["objet-anneau-donnees", "objet-compteur-rouleau"]);
    // Le cas concret, lui, ne les ouvre pas du tout.
    expect(QUATRE.filter((id) => permisDe("cas-concret").includes(id))).toEqual([]);
  });

  it("aucune règle fixe ne les pose, même permis : ils n'entrent dans un plan que par une scène qui les porte", () => {
    const phrase = "Ce mois-ci, nous avons envoyé 38 devis. C'est fait.";
    const mots: MotMinute[] = phrase.split(/\s+/).map((texte, i) => ({ texte, debutMs: i * 400, finMs: i * 400 + 350 }));
    expect(objetsDepuisMots(mots, { permis: [...QUATRE] })).toEqual([]);
    expect(objetsDepuisMots(mots, { permis: [] })).toEqual([]);
  });

  it("la consigne sans permis ne cite aucun des quatre et ne bouge pas", () => {
    expect(consignePlan([])).toBe(consignePlan());
    for (const id of QUATRE) expect(consignePlan()).not.toContain(id);
  });

  it("éteint par absence d'importeur : aucun fichier de src/ hors du registre ne lit la liste", () => {
    const citeurs = fichiers("src").filter((f) => !f.endsWith("plan-scenes-objets/registre.ts") && lire(f).includes("OBJETS_PLANCHE_ATTENTE"));
    expect(citeurs).toEqual([]);
  });
});

describe("(d) la porte pure du registre : éteinte, sans exception", () => {
  it("sans permis (absent, vide, illisible) : rien, jamais d'exception", () => {
    expect(objetsPlancheAttente(undefined)).toEqual([]);
    expect(objetsPlancheAttente([])).toEqual([]);
    expect(objetsPlancheAttente(null as never)).toEqual([]);
    expect(objetsPlancheAttente("objet-appel-rdv" as never)).toEqual([]);
    expect(objetsPlancheAttente([42] as never)).toEqual([]);
  });

  it("permis : les quatre définitions, dans l'ordre du registre, sans doublon, gelées", () => {
    const tous = objetsPlancheAttente([...QUATRE, "objet-appel-rdv"]);
    expect(tous.map((d) => d.id)).toEqual(["objet-anneau-donnees", "objet-compteur-rouleau", "objet-appel-action", "objet-appel-rdv"]);
    expect(Object.isFrozen(tous)).toBe(true);
    // Un objet permis qui n'est pas de la planche n'entre jamais ; un objet de la planche non permis non plus.
    expect(objetsPlancheAttente([...QUATRE, "objet-gros-chiffre"]).map((d) => d.id)).toEqual(tous.map((d) => d.id));
    expect(objetsPlancheAttente(["objet-gros-chiffre"]).map((d) => d.id)).toEqual([]);
    for (const d of tous) expect(d).toBe(definitionObjet(d.id));
  });
});

describe("(e) rendu pur de chacun, par le registre de rendu du plan de scènes", () => {
  const rendre = (id: string, image: number): string => {
    const Rendu = RENDUS_OBJETS[id as keyof typeof RENDUS_OBJETS] as unknown as (p: unknown) => never;
    return renderToStaticMarkup(createElement(Rendu as never, { image, fps: 25, dureeImages: 50, fond: "ivoire", graine: 7, parametres: EXEMPLES[id] } as never));
  };

  it.each(QUATRE)("%s : SVG au milieu, aucun <img, aucune valeur NaN, deux instants différents", (id) => {
    const milieu = rendre(id, 25);
    expect(milieu).toContain("<svg");
    expect(milieu).not.toContain("<img");
    expect(rendre(id, 0)).not.toContain("NaN");
    expect(milieu).not.toContain("NaN");
    expect(rendre(id, 0)).not.toBe(milieu);
    expect(rendre(id, 25)).toBe(milieu);
  });

  it("les textes et la valeur affichés sont ceux de la planche", () => {
    expect(rendre("objet-appel-action", 25)).toContain(EXEMPLES_APPEL_ACTION[0].texte);
    expect(rendre("objet-appel-rdv", 25)).toContain(LIBELLE_APPEL_RDV);
    expect(rendre("objet-anneau-donnees", 25)).toContain(String(EXEMPLES_ANNEAU[0].valeur));
  });
});
