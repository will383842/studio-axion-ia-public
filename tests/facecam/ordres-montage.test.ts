/** Fiche D-24 (étapes 1 et 2) : les ordres de réglage et de version, purs. Aucun réseau, aucun appel Claude. */
import { describe, expect, it } from "vitest";
import { entreesFacecamVides as facecamVide } from "@/domaine/facecam";
import { CHAMPS } from "@/domaine/reglages-facecam-ecran";
import { reglagesMonteurVides } from "@/moteurs/montage-facecam/monteur/appliquer";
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

  // D-24, étape 2 : l'écran règle la cadence, la lumière et les dents ; l'appelant refuse le champ fermé.
  it.each([
    ["30 images par seconde", { cadence: 30 }],
    ["en 25 images à la seconde", { cadence: 25 }],
    ["images par seconde comme le film", { cadence: "comme-le-film" }],
    ["lumière stable", { lumiereStable: true }],
    ["enlève la lumière stable", { lumiereStable: false }],
    ["dents claires", { dents: "claire" }],
    ["mets les dents naturelles", { dents: "naturelle" }],
    ["dents sans retouche", { dents: "aucune" }],
  ])("« %s » : un réglage", (d, valeurs) => expect(dire(d)).toEqual([{ sorte: "regler", valeurs }]));

  it("une cadence que le studio ne fait pas : les choix sont dits", () => {
    expect(dire("60 images par seconde")).toEqual([{ sorte: "renvoi", phrase: expect.stringContaining("25 ou 30") }]);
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

describe("D-24b · coupes et plans dits simplement", () => {
  // Dix mots d'une seconde, aucun coupé : le mot n commence à n secondes.
  const mots = Array.from({ length: 30 }, (_, index) => ({ index, mot: "mot", debutPriseSec: index, finPriseSec: index + 0.9, monteeSec: index }));
  const facecam = facecamVide();
  const etat = { facecam: { ...facecam, coupes: { ...facecam.coupes, auto: [{ id: "s1", type: "silence" as const, debutSec: 20, finSec: 21 }] } }, reglages: reglagesMonteurVides() };
  const lire = (demande: string, instantSec?: number) => ordresMontage(demande, { mots, etat, instantSec });
  const montage = (...operations: unknown[]) => [{ sorte: "montage", operations }];

  it.each([
    ["prends l'autre prise à 0:20", { type: "autrePrise", coupeId: "s1" }],
    ["laisse respirer à 0:21", { type: "laisserRespirer", coupeId: "s1" }],
    ["décale la coupe un peu plus tard à 0:20", { type: "decalerCoupe", coupeId: "s1", bord: "debut", secondes: 0.2 }],
    ["décale la coupe un peu plus tôt à 0:20", { type: "decalerCoupe", coupeId: "s1", bord: "debut", secondes: -0.2 }],
    ["décale la coupe de 0,3 seconde plus tard à 0:20", { type: "decalerCoupe", coupeId: "s1", bord: "debut", secondes: 0.3 }],
    ["plan large à 0:05", { type: "imposerPlan", debutMot: 5, plan: "large" }],
    ["reste en plan large à 0:20", { type: "imposerPlan", debutMot: 20, plan: "large" }],
    ["plan serré à 0:05", { type: "imposerPlan", debutMot: 5, plan: "serre" }],
    ["retire ce changement de plan à 0:05", { type: "retirerChangement", debutMot: 5 }],
  ])("« %s »", (demande, operation) => {
    expect(lire(demande as string)).toEqual(montage(operation));
  });

  it("l'instant du lecteur remplace le moment", () => {
    expect(lire("laisse respirer ici", 20)).toEqual(montage({ type: "laisserRespirer", coupeId: "s1" }));
    expect(lire("plan serré", 5.4)).toEqual(montage({ type: "imposerPlan", debutMot: 5, plan: "serre" }));
  });

  it("plus d'une demi-seconde : une demi-seconde, et c'est dit", () => {
    expect(lire("décale la coupe de 2 secondes plus tard à 0:20")).toEqual([
      { sorte: "montage", operations: [{ type: "decalerCoupe", coupeId: "s1", bord: "debut", secondes: 0.5 }], remarque: "J'ai décalé d'une demi-seconde, redites-le pour aller plus loin." },
    ]);
  });

  it("sans moment ni instant : une question", () => {
    for (const d of ["prends l'autre prise", "laisse respirer ici", "plan large", "retire ce changement de plan"]) {
      expect(lire(d)).toEqual([{ sorte: "demander", phrase: "À quel moment ? Dites par exemple « à 0:20 »." }]);
    }
  });

  it("aucune coupe à 2 s près, ou moment hors de la vidéo : dit", () => {
    expect(lire("prends l'autre prise à 0:05")).toEqual([{ sorte: "renvoi", phrase: "Je ne vois pas de coupe à cet endroit." }]);
    expect(lire("plan large à 9:00")).toEqual([{ sorte: "renvoi", phrase: "Ce moment n'existe pas dans la vidéo." }]);
  });

  it.each(["plan serré quand je dis « devis »", "zoom lent et plan large à 0:20", "annule le zoom à 0:20", "fais un plan large de la ville"])("« %s » : Claude décide", (d) => {
    expect(lire(d)).toBeNull();
  });

  it("sans l'état du montage, les coupes restent à Claude", () => {
    expect(ordresMontage("prends l'autre prise à 0:20", { mots })).toBeNull();
  });
});

describe("D-25 · « annule » et « reviens à avant », sans Claude", () => {
  const dire = (d: string) => ordresMontage(d, { mots: [] });
  it.each(["annule", "Annule ça", "arrête", "Arrête !"])("« %s » : annuler", (d) => {
    expect(dire(d)).toEqual([{ sorte: "annuler" }]);
  });
  it.each(["reviens à avant", "reviens à la version d'avant", "remets comme avant"])("« %s » : la version d'avant", (d) => {
    expect(dire(d)).toEqual([{ sorte: "avant" }]);
  });
  it.each(["annule le zoom à 0:20", "annule et voix plus nette", "arrête les bruitages", "remets comme avant le générique"])("« %s » : ce n'est pas un retour", (d) => {
    expect(dire(d)).toBeNull();
  });
});

describe("X-33 · l'ouverture, dite au chat", () => {
  it.each([
    ["Commence par une phrase forte", "proposer"],
    ["remets mon début", "origine"],
    ["Change le titre du début", "titre"],
  ])("« %s »", (demande, geste) => {
    expect(ordresMontage(demande, { mots: [] } as unknown as Parameters<typeof ordresMontage>[1])).toEqual([{ sorte: "ouverture", geste }]);
  });
});

describe("X-34 · les règles, dites au chat", () => {
  const lire = (demande: string) => ordresMontage(demande, { mots: [] } as unknown as Parameters<typeof ordresMontage>[1]);
  it("retenir, oublier, et la règle qui ne se change pas par message", () => {
    expect(lire("Retiens ça pour la suite")).toEqual([{ sorte: "retenir" }]);
    expect(lire("oublie cette règle")).toEqual([{ sorte: "oublier" }]);
    expect(lire("change la règle des sous-titres")).toEqual([{ sorte: "renvoi", phrase: "Pas encore possible par message : changez-la dans Mon style." }]);
  });
});

describe("X-38 · les extraits dits au chat", () => {
  it.each([
    ["propose-moi des extraits", "proposer"],
    ["enlève cet extrait", "modifier"],
    ["commence l'extrait plus tôt", "modifier"],
  ])("%s", (demande, geste) => {
    expect(dire(demande)).toEqual([{ sorte: "extraits", geste }]);
  });
});
