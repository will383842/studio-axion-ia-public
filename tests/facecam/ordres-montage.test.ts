/** Fiche D-24 (étapes 1 et 2) : les ordres de réglage et de version, purs. Aucun réseau, aucun appel Claude. */
import { describe, expect, it } from "vitest";
import { CHAMPS } from "@/domaine/reglages-facecam-ecran";
import { ORDRE_DU_CHAMP, ordresMontage } from "@/moteurs/montage-facecam/monteur/ordres-montage";

const dire = (demande: string) => ordresMontage(demande, { mots: [] });

describe("D-24 · ordres de montage", () => {
  it.each([
    ["visage un peu moins bronzé", { sorte: "voisin", champ: "retouche", sens: "moins" }],
    ["moins maquillé", { sorte: "voisin", champ: "retouche", sens: "moins" }],
    ["le visage plus naturel", { sorte: "voisin", champ: "retouche", sens: "moins" }],
    ["plans plus calmes", { sorte: "voisin", champ: "rythmePlans", sens: "moins" }],
    ["plus lent", { sorte: "voisin", champ: "rythmePlans", sens: "moins" }],
    ["plus rapide", { sorte: "voisin", champ: "rythmePlans", sens: "plus" }],
    ["coupes plus serrées", { sorte: "voisin", champ: "rythmeCoupes", sens: "plus" }],
    ["coupes moins serrées", { sorte: "voisin", champ: "rythmeCoupes", sens: "moins" }],
    ["voix plus nette", { sorte: "regler", valeurs: { profilSon: "clair" } }],
    ["voix plus naturelle", { sorte: "regler", valeurs: { profilSon: "naturel" } }],
    ["laisse ma voix", { sorte: "regler", valeurs: { profilSon: "aucun" } }],
    ["sous-titres au milieu", { sorte: "regler", valeurs: { placeSousTitres: "milieu" } }],
    ["visage soigné", { sorte: "regler", valeurs: { retouche: "soigne" } }],
    ["enlève le carré", { sorte: "format", retirer: ["1:1"] }],
    ["retire la version horizontale", { sorte: "format", retirer: ["16:9"] }],
    ["reviens à la version 3", { sorte: "version", numero: 3 }],
  ])("« %s »", (demande, attendu) => {
    expect(dire(demande as string)).toEqual(attendu === null ? null : [attendu]);
  });

  it("des ordres reliés par « et » sont tous lus", () => {
    expect(dire("voix plus nette et enlève le carré")).toEqual([{ sorte: "regler", valeurs: { profilSon: "clair" } }, { sorte: "format", retirer: ["1:1"] }]);
  });

  it("« moins de rythme » ne choisit pas tout seul : une question", () => {
    for (const d of ["moins de rythme", "plus de rythme"]) expect(dire(d)).toEqual([{ sorte: "demander", phrase: "Les animations, les plans ou les coupes ?" }]);
  });

  it("« garde ce teint » renvoie vers l'écran", () => {
    expect(dire("garde ce teint")).toEqual([{ sorte: "renvoi", phrase: expect.stringContaining("Mon style") }]);
  });

  it("un réglage pas encore ouvert est dit tel, jamais « fait »", () => {
    for (const d of ["30 images par seconde", "lumière stable"]) expect(dire(d)).toEqual([{ sorte: "renvoi", phrase: expect.stringMatching(/^Pas encore possible/) }]);
  });

  it.each(["teinte plus forte", "plus chaud", "plus naturel", "fais la version carrée", "zoom lent et visage moins bronzé", "visage moins bronzé et ajoute une carte", "parle plus lentement", "qu'as-tu coupé ?", ""])(
    "« %s » : Claude décide",
    (demande) => expect(dire(demande)).toBeNull(),
  );

  it.each(["coupes plus serrées ?", "voix plus nette?", "tu peux enlever le carré ?", "enlève le carré ?!", "reviens à la version 3 ? "])("« %s » est une question, jamais un ordre", (demande) => expect(dire(demande)).toBeNull());

  it("chacun des treize champs a un exemple compris ou un renvoi", () => {
    expect(CHAMPS).toHaveLength(13);
    for (const { cle } of CHAMPS) {
      const o = ORDRE_DU_CHAMP[cle];
      if ("renvoi" in o) expect(o.renvoi).not.toBe("");
      else {
        const [lu] = dire(o.exemple) ?? [];
        const champ = lu?.sorte === "regler" ? Object.keys(lu.valeurs)[0] : lu?.sorte === "voisin" ? lu.champ : lu?.sorte === "format" ? "formats" : undefined;
        expect(champ, cle).toBe(cle);
      }
    }
  });

  it("aucune phrase ne dit un prix", () => {
    expect(JSON.stringify(ORDRE_DU_CHAMP)).not.toMatch(/€|\$|euro|dollar|centime/i);
  });
});
