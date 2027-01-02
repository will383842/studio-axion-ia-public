/**
 * Fiche X-05 : essai permanent des refus, côté chat. Ce qui est refusé ne passe ni par le tri ni par Claude (aucun
 * appel, aucune carte payante, aucune version, aucune dépense) ; les phrases voisines permises passent toujours.
 * Les identifiants et les phrases sont écrits en dur : la liste n'est jamais comparée à elle-même.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";
import { CLE_ESSAI_CLAUDE } from "../helpers/g0";
import { interditDemande, reponseInterdit, trierDemande, type IdInterdit } from "@/moteurs/montage-facecam/monteur/interdits";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const gc = await import("@/services/generation-claude");
const op = await import("@/services/options-payantes");
const { discuterAvecMonteur, deposerJsonGz } = await import("@/services/monteur-facecam");

/** Les phrases du plan, puis au moins deux autres par interdit, avec fautes de frappe et sans accent. */
const REFUSEES: Record<Exclude<IdInterdit, "zoom-progressif">, string[]> = {
  "bandeau-nom": ["mets mon nom en bas", "met un bandeau avec mon nom", "ajoute une etiquette avec ma fonction", "affiche mon prenom"],
  "fond-modifie": ["floute le fond", "flout l'arriere plan stp", "remplace le fond derriere moi", "enleve le fond"],
  "decor-ia": ["change le decor", "mets moi dans un salon", "invente un autre décor"],
  "ecran-vert": ["fond vert", "met un ecran vert derriere moi", "incruste moi sur un fond"],
  musique: ["mets de la musique", "met une musique douce", "rajoute une melodie en fond", "de la musique stp"],
  avatar: ["fais un avatar", "utilise un clone numerique", "je veux un personnage virtuel"],
  "image-inventee": ["genere une image", "mets une video generee par ia", "invente une photo de mon bureau"],
  "effet-realiste": ["ajoute un effet réaliste", "un effet tres realiste stp", "fais le en realiste"],
  "logo-recolore": ["change la couleur du logo", "recolore le logo", "met le logo en bleu"],
  "couleurs-film": ["couleurs de film", "un look cinema stp", "applique une lut"],
  "suivi-visage": ["suis mon visage", "fais suivre mes yeux", "active le tracking de la tete"],
  "calques-exploses": ["vue eclatee", "separe les calques", "fais exploser les couches"],
  orbite: ["tourne autour de moi", "un effet orbite", "une camera qui tourne"],
  "modele-absent": ["mets FriseEtapes", "utilise la carte LogoOutil", "ajoute un panneau-fin"],
};

/** Zoom progressif : pas refusé mais AJUSTÉ (plan serré net à la place). */
const AJUSTEES = ["zoome doucement", "un zoom lent sur la fin", "zoom progresif non, zoom progressif sur le titre"];

const PERMISES = [
  "zoome ici",
  "enlève la musique de fond",
  "mets un téléphone en 3D dans ma main",
  "rends l'image plus chaude",
  "coupe le passage où je me trompe",
  "mets un bruitage quand je dis gratuit",
  "ajoute un titre avec le mot audit",
  "agrandis les sous-titres",
  "enlève le bruit de fond",
  "change la couleur du fond de la carte",
  "remets la carte des trois étapes",
];

describe("X-05 : le chat refuse, même mal écrit", () => {
  for (const [id, phrases] of Object.entries(REFUSEES)) {
    it(`${id} : refusé en entier, avec la phrase de l'interdit`, () => {
      expect(phrases.length).toBeGreaterThanOrEqual(3);
      for (const phrase of phrases) {
        // « mets mon nom en bas » porte un verbe ; la phrase sans verbe est l'essai marqué plus bas.
        const tri = trierDemande(phrase);
        expect(tri.permis, phrase).toBeNull();
        expect(tri.refus.map((i) => i.id), phrase).toEqual([id]);
        expect(reponseInterdit(tri.refus[0]), phrase).toBe(reponseInterdit(interditDemande(phrase)!));
      }
    });
  }

  it("le zoom progressif est ajusté, pas refusé", () => {
    for (const phrase of AJUSTEES) {
      const tri = trierDemande(phrase);
      expect(tri.ajustes.map((i) => i.id), phrase).toEqual(["zoom-progressif"]);
      expect(tri.refus, phrase).toEqual([]);
    }
  });

  it("« mon nom en bas », sans verbe, est refusé avant Claude", () => {
    for (const phrase of ["mon nom en bas", "Mon prénom en bas de l'écran", "et mon nom et ma fonction en bas stp"]) {
      const tri = trierDemande(phrase);
      expect(tri.permis, phrase).toBeNull();
      expect(tri.refus.map((i) => i.id), phrase).toEqual(["bandeau-nom"]);
    }
    for (const phrase of ["enlève mon nom en bas", "coupe quand je dis mon nom", "rends mon nom plus lisible en bas"]) expect(interditDemande(phrase), phrase).toBeNull();
  });
});

describe("X-05 : les phrases voisines passent", () => {
  it("aucune n'est refusée ni ajustée", () => {
    for (const phrase of PERMISES) {
      expect(interditDemande(phrase), phrase).toBeNull();
      expect(trierDemande(phrase), phrase).toEqual({ refus: [], ajustes: [], permis: phrase });
    }
  });
});

describe("X-05 : un refus ne coûte rien (service « discuter avec le monteur »)", () => {
  const VIDEO = "v-04";
  const appels: string[] = [];
  const reseauInterdit = (async (u: string | URL | Request) => {
    appels.push(String(u));
    throw new Error("réseau interdit");
  }) as typeof fetch;

  beforeAll(async () => {
    await preparerMotDePasse("essai-x05-refus-chat");
  });
  beforeEach(async () => {
    reinitialiserDepots();
    reinitialiserRequete();
    appels.length = 0;
    vi.stubGlobal("fetch", reseauInterdit);
    gc.injecterClaudePourEssai({ cle: CLE_ESSAI_CLAUDE, fetch: reseauInterdit, attenteMs: () => 0 });
    await auth.seConnecter("essai-x05-refus-chat", false);
    await deposerJsonGz("facecam/v-04/transcription.json.gz", { mots: [{ mot: "bonjour", debutSec: 0, finSec: 0.4 }] });
    const v = (await depots().videos.obtenir(VIDEO))!;
    await depots().videos.modifier(VIDEO, { estDemo: false, formatId: "facecam" });
    const ver = (await depots().versions.obtenir(v.versionChoisieId!))!;
    const entrees = { facecam: { transcriptionCle: "facecam/v-04/transcription.json.gz", passages: [], coupes: [] } };
    await depots().versions.modifier(ver.id, { commande: { ...ver.commande, formatId: "facecam", entrees }, estDemo: false, statut: "prete" });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    gc.injecterClaudePourEssai(null);
  });

  const compter = async () => ({ versions: (await depots().versions.lister()).length, travaux: (await depots().travaux.lister()).length, depenses: (await depots().depenses.lister()).length });

  for (const [id, [phrase]] of Object.entries(REFUSEES)) {
    it(`${id} : aucun appel, aucune carte, aucune version, aucune dépense`, async () => {
      const avant = await compter();
      const { monteur } = await discuterAvecMonteur(VIDEO, phrase);
      expect(monteur.texte).toBe(reponseInterdit(interditDemande(phrase)!));
      expect(monteur.confirmation).toBeUndefined();
      expect(monteur.versionId).toBeUndefined();
      expect(await op.demandeOuverte("effet-realiste-ia", VIDEO)).toBeNull();
      expect(await compter()).toEqual(avant);
      expect(appels).toEqual([]);
    });
  }
});
