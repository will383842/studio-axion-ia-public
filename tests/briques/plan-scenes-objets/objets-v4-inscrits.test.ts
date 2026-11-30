/**
 * EFFETS-V4 (fiche 25) — nuage de papiers, liste en cascade et tampon d'échec sont inscrits au plan de scènes,
 * PORTE FERMÉE : sans `objetsPermis`, la consigne envoyée à Claude reste identique au caractère près.
 * (a) les 3 définitions sont dans `OBJETS_PLAN_SCENES` et passent l'enveloppe (`PIECES_OBJETS`) ;
 * (b) `verifierDefinition` vaut « ok » et l'exemple est accepté ;
 * (c) porte fermée : consigne et requête du Claude simulé identiques aux empreintes relevées sur master AVANT la fiche ;
 * (d) rendu déterministe, court et long, sur les deux fonds. Aucun appel réel, aucun réseau.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { verifierDefinition, type DefinitionObjet, type IdPetitObjet } from "@/briques/motion/petits-objets/contrat";
import { EXEMPLES_LISTE_CASCADE, OBJET_LISTE_CASCADE } from "@/briques/motion/petits-objets/liste-cascade";
import { EXEMPLES_NUAGE_PAPIERS, OBJET_NUAGE_PAPIERS } from "@/briques/motion/petits-objets/nuage-papiers";
import { EXEMPLES_TAMPON_ECHEC, OBJET_TAMPON_ECHEC } from "@/briques/motion/petits-objets/tampon-echec";
import { adapterPlan, type EntreeAdaptateur } from "@/briques/plan-scenes-generateurs/adaptateur";
import { enMillisecondes, segmenterEnPhrases, type MotEnSecondes } from "@/briques/plan-scenes-generateurs/video";
import { OBJETS_PLAN_SCENES, PIECES_OBJETS } from "@/briques/plan-scenes/briques/objets-inscrits";
import { PLAN_DEMO } from "@/briques/plan-scenes/demo";
import { consignePlan } from "@/briques/plan-scenes/generateur";
import type { ReponseClaude, RequeteClaude } from "@/fournisseurs/claude/client";

const CAS = [
  { id: "objet-nuage-papiers", def: OBJET_NUAGE_PAPIERS, exemple: EXEMPLES_NUAGE_PAPIERS[0] },
  { id: "objet-liste-cascade", def: OBJET_LISTE_CASCADE, exemple: EXEMPLES_LISTE_CASCADE[0] },
  { id: "objet-tampon-echec", def: OBJET_TAMPON_ECHEC, exemple: EXEMPLES_TAMPON_ECHEC[0] },
] as const;
const IDS = CAS.map((c) => c.id);

/** Empreintes relevées sur master AVANT la fiche : consigne figée (`consignePlan()`) et requêtes du Claude simulé sans objetsPermis. */
const SHA_CONSIGNE = "96db206bff5f2b27ab156f965d9080060ab8481e32d0282ca7634cf502e17716";
const SHA_PLAN_DEMO = "33d3dc027e0bfeef677acbabfc90467156c0b102db1aefc60797dbc4d2645f58";
const EMPREINTE_REQUETES = "f076a4248790c6baa3fa772c26d979be55bb1327d415173d3900dda0c95461e2";

const SCRIPT = "Ce n'est pas douze heures mais deux heures de travail par semaine pour chaque dossier ouvert ici";
const mots = (s: string): MotEnSecondes[] => s.split(" ").map((texte, i) => ({ texte, debutSec: (i * 350) / 1000, finSec: (i * 350 + 300) / 1000 }));
const entree = (): EntreeAdaptateur => ({ generateur: "cas-concret", script: SCRIPT, segments: segmenterEnPhrases(enMillisecondes(mots(SCRIPT))), format: { largeur: 1080, hauteur: 1920, fps: 25 }, facecam: false });
const PLAN_REPONSE = {
  version: "plan-scenes-1",
  scenes: [{ id: "a", piece: "legende", parametres: { texte: "Essai", sousTexte: "", style: "bandeau" }, mots: { premier: 2, dernier: 5 }, debutMs: 700, finMs: 1900, version: 1, niveau: 1, position: "centre", transition: { entree: "fondu", sortie: "fondu", dureeMs: 300 } }],
};

describe("(a) les 3 objets sont inscrits au plan de scènes", () => {
  it.each(CAS)("$id : dans OBJETS_PLAN_SCENES et enveloppé dans PIECES_OBJETS", ({ id, def }) => {
    expect(OBJETS_PLAN_SCENES.some((d) => d.id === id)).toBe(true);
    const piece = PIECES_OBJETS[id as IdPetitObjet];
    expect(piece, id).toBeDefined();
    expect(piece.toile).toEqual(def.toile);
    expect(piece.dureeSec).toEqual(def.dureeSec);
    expect(piece.Rendu).toBeTypeOf("function");
  });
});

describe("(b) verifierDefinition et exemple", () => {
  it.each(CAS)("$id : définition « ok », exemple accepté, entrées absurdes refusées sans exception", ({ def, exemple }) => {
    const d = def as unknown as DefinitionObjet<unknown>;
    expect(verifierDefinition(d)).toBe("ok");
    expect(d.valider(exemple)).not.toBeNull();
    for (const mauvais of [null, undefined, 42, "texte", []]) {
      expect(() => d.valider(mauvais)).not.toThrow();
      expect(d.valider(mauvais)).toBeNull();
    }
  });
});

describe("(c) porte fermée : consigne et requête identiques à master", () => {
  it("consignePlan() sans permis : identique au fichier figé et à son empreinte ; aucun des 3 objets", () => {
    const consigne = consignePlan();
    expect(consigne).toBe(readFileSync(new URL("../plan-scenes/__fixtures__/consigne-avant-porte.txt", import.meta.url), "utf8"));
    expect(consignePlan([])).toBe(consigne);
    expect(createHash("sha256").update(consigne).digest("hex")).toBe(SHA_CONSIGNE);
    for (const id of IDS) expect(consigne).not.toContain(id);
  });

  it("plan d'exemple figé (PLAN_DEMO) : empreinte identique et aucun des 3 objets", () => {
    const plan = JSON.stringify(PLAN_DEMO);
    expect(createHash("sha256").update(plan).digest("hex")).toBe(SHA_PLAN_DEMO);
    for (const id of IDS) expect(plan).not.toContain(id);
  });

  it("requête envoyée au Claude simulé sans objetsPermis : empreinte identique et aucun des 3 objets", async () => {
    const requetes: RequeteClaude[] = [];
    const appeler = async (req: RequeteClaude): Promise<ReponseClaude> => (requetes.push(req), { texte: JSON.stringify(PLAN_REPONSE), stopReason: "end_turn" } as ReponseClaude);
    await adapterPlan(entree(), { appeler });
    expect(requetes.length).toBe(1);
    expect(createHash("sha256").update(JSON.stringify(requetes)).digest("hex")).toBe(EMPREINTE_REQUETES);
    for (const id of IDS) expect(JSON.stringify(requetes)).not.toContain(id);
  });
});

describe("(d) rendu déterministe, court et long", () => {
  it.each(CAS)("$id : même image = même SVG, sur ivoire et noir, durée courte (25 images) et longue (100)", ({ def, exemple }) => {
    const d = def as unknown as DefinitionObjet<unknown>;
    const rendre = (fond: "ivoire" | "noir", dureeImages: number) => renderToStaticMarkup(createElement(d.Rendu as never, { image: 10, fps: 25, dureeImages, fond, parametres: exemple, ton: "neutre", graine: 7 } as never));
    for (const fond of ["ivoire", "noir"] as const) for (const dureeImages of [25, 100]) {
      const a = rendre(fond, dureeImages);
      expect(a).toBe(rendre(fond, dureeImages));
      expect(a).not.toContain("<img");
    }
  });
});
