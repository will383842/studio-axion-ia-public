/** B-11c : la partie pure de la liste « À vérifier » (données inventées). */
import { describe, expect, it } from "vitest";
import {
  choixAEnvoyer,
  decaler,
  ECOUTE_SEC,
  PAS_DECALAGE_SEC,
  PHRASES_RAISON,
  raisonEnClair,
  trancheAvant,
  tranchesApres,
} from "@/domaine/passages-a-verifier";
import type { PassageAVerifier } from "@/moteurs/montage-facecam/monteur/choix-passages";

const p = (id: string, extra: Partial<PassageAVerifier> = {}): PassageAVerifier => ({
  id, type: "silence", niveau: "doute", raisons: [], debutSec: 10, finSec: 12, etat: "a-verifier", ...extra,
});

describe("raison en clair", () => {
  it("dit la phrase de la première raison connue", () => {
    expect(raisonEnClair(p("a", { raisons: ["xyz", "repetition", "long-euh"] }))).toBe("Un mot répété : voulu ou non ?");
    expect(raisonEnClair(p("a", { raisons: ["relecture-claude"] }))).toBe("Cette phrase semble recommencée avec d'autres mots.");
    expect(raisonEnClair(p("a", { raisons: ["raccord-trou"] }))).toBe("La coupe s'entend un peu.");
  });

  it("une raison inconnue ou absente donne une phrase, jamais l'identifiant", () => {
    for (const raisons of [["xyz"], [], ["toString"]]) expect(raisonEnClair(p("a", { raisons }))).toBe("Un passage à écouter.");
  });

  it("couvre toutes les raisons du tableau", () => {
    expect(Object.keys(PHRASES_RAISON).sort()).toEqual(
      [
        "dite-autrement", "euh-colle", "long-euh", "marqueur", "mot-mal-entendu", "parole-probable", "raccord-clic",
        "raccord-colle", "raccord-saut", "raccord-trou", "relecture-claude", "repetition", "reprise-partielle", "sans-preuve",
      ],
    );
  });
});

describe("décaler", () => {
  it("dix petits pas font exactement un demi", () => {
    let b = { debutSec: 10.1, finSec: 12.2 };
    for (let i = 0; i < 10; i++) b = decaler(b, "fin", 1);
    expect(b).toEqual({ debutSec: 10.1, finSec: 12.7 });
    expect(PAS_DECALAGE_SEC).toBe(0.05);
  });

  it("jamais de bornes négatives ni inversées", () => {
    expect(decaler({ debutSec: 0.02, finSec: 1 }, "debut", -1)).toEqual({ debutSec: 0, finSec: 1 });
    expect(decaler({ debutSec: 1, finSec: 1.05 }, "debut", 1)).toEqual({ debutSec: 1, finSec: 1.05 });
    expect(decaler({ debutSec: 1, finSec: 1.05 }, "fin", -1)).toEqual({ debutSec: 1, finSec: 1.05 });
  });
});

describe("tranches à écouter", () => {
  it("avant : le passage entouré ; après : sans jamais le passage", () => {
    expect(ECOUTE_SEC).toBe(1.5);
    expect(trancheAvant(p("a"), 60)).toEqual({ debutSec: 8.5, finSec: 13.5 });
    expect(tranchesApres(p("a"), 60)).toEqual([{ debutSec: 8.5, finSec: 10 }, { debutSec: 12, finSec: 13.5 }]);
  });

  it("reste dans la prise ; une durée inconnue ne coupe rien", () => {
    expect(trancheAvant(p("a", { debutSec: 0.5, finSec: 59.5 }), 60)).toEqual({ debutSec: 0, finSec: 60 });
    expect(trancheAvant(p("a"), 0)).toEqual({ debutSec: 8.5, finSec: 13.5 });
  });
});

describe("choix à envoyer : seulement ce qui change", () => {
  const liste = [
    p("coupe", { etat: "coupe", niveau: "sur" }),
    p("doute"),
    p("garde", { etat: "garde" }),
    p("decale", { etat: "decale", debutSec: 10.123, finSec: 12.456 }),
  ];

  it("un choix identique à l'état ne part pas", () => {
    expect(
      choixAEnvoyer(liste, {
        coupe: { id: "coupe", choix: "couper" },
        garde: { id: "garde", choix: "garder" },
        decale: { id: "decale", choix: "decaler", debutSec: 10.12, finSec: 12.46 },
        disparu: { id: "disparu", choix: "couper" },
      }),
    ).toEqual([]);
  });

  it("ce qui change part, dans l'ordre de la liste", () => {
    const choix = choixAEnvoyer(liste, {
      decale: { id: "decale", choix: "couper" },
      doute: { id: "doute", choix: "garder" },
      coupe: { id: "coupe", choix: "decaler", debutSec: 10, finSec: 12.1 },
    });
    expect(choix.map((c) => `${c.id}:${c.choix}`)).toEqual(["coupe:decaler", "doute:garder", "decale:couper"]);
  });
});
