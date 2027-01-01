/**
 * Fiche X-05 : essai permanent des refus. Un effet refusé ne revient ni d'office, ni par un ancien réglage, ni par le
 * chat (`refus-chat.test.ts`). Si quelqu'un en remet un, cet essai rougit avant la fusion.
 *
 * À REJOUER AVANT CHAQUE PALIER, sur la copie réelle du serveur (les fichiers lus peuvent y différer du dépôt) :
 *   pnpm exec vitest run tests/facecam/refus-chat.test.ts tests/facecam/refus-permanents.test.ts
 * Attendu : tout vert. Aucun appel réseau, aucune dépense.
 *
 * Fiches qui doivent ajouter leurs lignes à la table : D-05, D-08, D-23, X-24b (`mot-derriere` allumé).
 * Pas encore écrit (`it.todo` plus bas) : la chaîne aux quatre niveaux (après X-16, A-03 et X-02) et l'image de
 * l'aligneur (après C-02a).
 */
import { describe, expect, it } from "vitest";
import { LIGNES_COULISSE_V4 } from "@/briques/bibliotheque-video/catalogue/coulisse-v4";
import { DOSAGES, type DosageMotion } from "@/briques/dosage-motion/types";
import { MOUVEMENTS_CONTINUS_ACTIF } from "@/briques/realisation/mouvements-continus";
import { niveauDepuisDosage } from "@/briques/rythme-video/correspondances";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { CATALOGUE_V4, COULISSE_V4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";
import { INTERDITS_FACECAM, interditOperation } from "@/moteurs/montage-facecam/monteur/interdits";
import type { OperationFacecam } from "@/moteurs/montage-facecam/monteur/operations";

/** Ce que les contrôles regardent. Un contre-essai en abîme une copie et doit voir son contrôle rougir. */
interface Monde {
  effets: Record<DosageMotion, readonly string[]>;
  mouvementsContinus: boolean;
  interdits: readonly string[];
  refuse: (op: OperationFacecam) => string | null;
  coulisse: readonly { id: string; actif: boolean }[];
  bibliotheque: readonly { id: string; etat: string }[];
  actifs: readonly string[];
}

const reel = (): Monde => ({
  effets: Object.fromEntries(DOSAGES.map((d) => [d, effetsPermis("facecam", niveauDepuisDosage(d))])) as Monde["effets"],
  mouvementsContinus: MOUVEMENTS_CONTINUS_ACTIF,
  interdits: INTERDITS_FACECAM.map((i) => i.id),
  refuse: (op) => interditOperation(op)?.id ?? null,
  coulisse: COULISSE_V4,
  bibliotheque: LIGNES_COULISSE_V4,
  actifs: CATALOGUE_V4.map((f) => f.id),
});

const IDENTIFIANTS = [
  "zoom-progressif", "bandeau-nom", "fond-modifie", "decor-ia", "ecran-vert", "musique", "avatar", "image-inventee",
  "effet-realiste", "logo-recolore", "couleurs-film", "suivi-visage", "calques-exploses", "orbite", "modele-absent",
];

const MODELES = [
  "LogoOutil", "Equation", "FriseEtapes", "FilEtape", "AvisEtoiles", "PageWebDefile", "FenetrePleinCadre", "BandeVideo",
  "CercleEpaule", "element-barre-pictos", "appel-final-pile", "panneau-fin",
];

/** Chaque effet refusé encore présent dans la liste face caméra, avec son niveau. */
const presents = (m: Monde, ids: readonly string[]) => DOSAGES.flatMap((d) => ids.filter((id) => m.effets[d].includes(id)).map((id) => `${id} (${d})`));

const avecEffet = (id: string) => (m: Monde): Monde => ({ ...m, effets: { ...m.effets, dynamique: [...m.effets.dynamique, id] } });

const musique = { type: "son", action: "musique", precision: null, debutMot: null, finMot: null } as OperationFacecam;
const effetPayant = { type: "effetRealisteIA" } as OperationFacecam;
const carteAbsente = (modele: string) => ({ type: "modifierCarte", passageId: "p1", modele }) as unknown as OperationFacecam;

interface Ligne {
  refus: string;
  /** L'endroit réel où le refus reviendrait. */
  ou: string;
  /** Ce qui ne va pas ; vide : le refus tient. */
  controle: (m: Monde) => string[];
  /** Doublures : chacune remet l'effet, et doit faire rougir le contrôle. */
  remettre: ((m: Monde) => Monde)[];
}

const LIGNES: Ligne[] = [
  {
    refus: "aucun interdit ne sort de la liste",
    ou: "INTERDITS_FACECAM (interdits.ts)",
    controle: (m) => IDENTIFIANTS.filter((id) => !m.interdits.includes(id)),
    remettre: [(m) => ({ ...m, interdits: m.interdits.filter((id) => id !== "orbite") })],
  },
  {
    refus: "zoom progressif",
    ou: "effet mouvement-continu ; MOUVEMENTS_CONTINUS_ACTIF",
    controle: (m) => [...presents(m, ["mouvement-continu"]), ...(m.mouvementsContinus ? ["MOUVEMENTS_CONTINUS_ACTIF"] : [])],
    remettre: [avecEffet("mouvement-continu"), (m) => ({ ...m, mouvementsContinus: true })],
  },
  {
    refus: "fond modifié ou flouté",
    ou: "liste des effets face caméra",
    controle: (m) => presents(m, ["etape-fond-flou", "fin-logo-noir", "capture-fond-flou", "noir-blanc-tampon"]),
    remettre: ["etape-fond-flou", "fin-logo-noir", "capture-fond-flou", "noir-blanc-tampon"].map(avecEffet),
  },
  {
    refus: "suivi qui glisse, orbite, calques explosés",
    ou: "liste des effets face caméra",
    controle: (m) => presents(m, ["telephone-3d", "eventail-cartes"]),
    remettre: ["telephone-3d", "eventail-cartes"].map(avecEffet),
  },
  {
    refus: "musique",
    ou: "opération son + musique",
    controle: (m) => (m.refuse(musique) === "musique" ? [] : ["la musique n'est plus refusée à la pose"]),
    remettre: [(m) => ({ ...m, refuse: () => null })],
  },
  {
    refus: "image fabriquée par IA, effet réaliste",
    ou: "opération effetRealisteIA",
    controle: (m) => (m.refuse(effetPayant) === "effet-realiste" ? [] : ["l'effet payant n'est plus refusé à la pose"]),
    remettre: [(m) => ({ ...m, refuse: () => null })],
  },
  {
    refus: "12 modèles",
    ou: "COULISSE_V4 et sa copie LIGNES_COULISSE_V4",
    controle: (m) => [
      ...MODELES.filter((id) => !m.coulisse.some((f) => f.id === id && !f.actif)).map((id) => `${id} : hors de la coulisse`),
      ...MODELES.filter((id) => !m.bibliotheque.some((l) => l.id === `motion.v4-coulisse.${id}` && l.etat === "coulisse")).map((id) => `${id} : hors de la bibliothèque en coulisse`),
      ...MODELES.filter((id) => m.actifs.includes(id)).map((id) => `${id} : actif`),
      ...MODELES.filter((id) => m.refuse(carteAbsente(id)) !== "modele-absent").map((id) => `${id} : posable`),
      // Exactement ces 12 modèles, plus `mot-derriere`.
      ...(m.coulisse.length === MODELES.length + 1 && m.bibliotheque.length === MODELES.length + 1 ? [] : ["la coulisse a changé de taille"]),
    ],
    remettre: [
      (m) => ({ ...m, coulisse: m.coulisse.map((f) => (f.id === "Equation" ? { ...f, actif: true } : f)) }),
      (m) => ({ ...m, bibliotheque: m.bibliotheque.filter((l) => !l.id.endsWith(".Equation")) }),
      (m) => ({ ...m, actifs: [...m.actifs, "Equation"] }),
      (m) => ({ ...m, refuse: () => null }),
    ],
  },
  {
    refus: "mot-derriere (éteint)",
    ou: "réglage facecam.texteDerriere (X-24)",
    controle: (m) => [
      ...(m.coulisse.some((f) => f.id === "mot-derriere" && !f.actif) ? [] : ["mot-derriere n'est plus en coulisse"]),
      ...(m.actifs.includes("mot-derriere") ? ["mot-derriere actif"] : []),
    ],
    remettre: [(m) => ({ ...m, actifs: [...m.actifs, "mot-derriere"] }), (m) => ({ ...m, coulisse: m.coulisse.filter((f) => f.id !== "mot-derriere") })],
  },
];

describe("X-05 : les refus, dans les catalogues, aux quatre niveaux", () => {
  it("les quatre niveaux sont lus, et la liste n'est pas vide", () => {
    expect(DOSAGES).toEqual(["aucun", "sobre", "equilibre", "dynamique"]);
    const { effets } = reel();
    expect(effets.aucun).toEqual([]);
    for (const d of ["sobre", "equilibre", "dynamique"] as const) expect(effets[d], d).toContain("coupe-franche");
  });

  for (const l of LIGNES) {
    it(`${l.refus} : absent (${l.ou})`, () => {
      expect(l.controle(reel())).toEqual([]);
    });
  }
});

/** Le réel, listes d'effets remises au propre : un contre-essai ne dépend pas de l'état des listes. */
const sain = (): Monde => ({ ...reel(), effets: Object.fromEntries(DOSAGES.map((d) => [d, ["coupe-franche"]])) as unknown as Monde["effets"] });

describe("X-05 : contre-essai, chaque contrôle rougit si on remet l'effet", () => {
  for (const l of LIGNES) {
    it(l.refus, () => {
      expect(l.controle(sain())).toEqual([]);
      for (const [n, doublure] of l.remettre.entries()) expect(l.controle(doublure(sain())), `doublure ${n + 1}`).not.toEqual([]);
    });
  }
});

describe("X-05 : à écrire quand les fiches attendues sont fusionnées", () => {
  it.todo("décor par IA : deps.decor jamais appelé, réglage facecam.decorIa allumé (après X-16, A-03, X-02)");
  it.todo("effet réaliste : deps.effetsRealistes jamais appelé, 0 carte, 0 accord (après X-16, A-03, X-02)");
  it.todo("bandeau de nom : ni la commande ni la composition n'en portent, avocat.bandeauNom allumé (après X-02)");
  it.todo("musique : une ancienne entrée avec musique ne part dans aucune demande (après X-02)");
  it.todo("avatar : aucune demande ne parle d'une autre source que le rush (après X-02)");
  it.todo("zoom : le cadre est le même du début à la fin de chaque plan, style lent ou flou compris (après X-02)");
  it.todo("couleurs de film : aucune LUT ajoutée d'office (après X-02)");
  it.todo("image : ASSOMBRI_FOND vaut 0 dans studio-aligneur/aligneur/teint.py (après C-02a)");
  it.todo("mot-derriere allumé : un au plus (X-24b)");
});
