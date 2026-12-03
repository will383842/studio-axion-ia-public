/**
 * Z2 : légende obligatoire et texte d'exemple refusé, pour TOUS les réseaux ; signal orange lisible quand une entrée reste « à valider ».
 */
import { describe, expect, it } from "vitest";
import { controlerValidationAuto, type CreneauAControlerAuto } from "@/domaine/plan-editorial/validation-auto";
import { signalAValider } from "@/domaine/plan-editorial/signal-a-valider";

const RESEAUX = ["pinterest", "linkedin", "instagram", "facebook", "tiktok", "youtube", "youtube-shorts"] as const;

const base = (reseau: string, texte: string): CreneauAControlerAuto => ({
  statut: "a_valider",
  visuelId: "vis_1",
  heuresParReseau: { [reseau]: "2099-01-05T08:30:00.000Z" },
  textes: { [reseau]: { texte, premierCommentaire: "" } },
  lien: "https://axion-ia.fr/blog/ia-pour-les-pme",
});

const raisons = (c: CreneauAControlerAuto): string[] => {
  const r = controlerValidationAuto(c);
  return r.ok ? [] : r.raisons;
};

describe.each(RESEAUX)("réseau %s", (reseau) => {
  it("légende vide ou blanche : refus", () => {
    expect(raisons(base(reseau, "   \n "))).toEqual(expect.arrayContaining([expect.stringContaining("absent")]));
  });
  it.each([
    "[Votre légende ici]",
    "Découvrez {{titre}} dès aujourd'hui",
    "Gabarit non remplacé",
    "À compléter",
    "XXX",
    "Une belle journée à <ville> avec nous",
    "Voici un lorem ipsum dolor sit amet",
    "Texte d'exemple : remplacez-moi",
  ])("texte d'exemple « %s » : refus", (texte) => {
    expect(raisons(base(reseau, texte)).some((r) => r.includes("texte d'exemple"))).toBe(true);
  });
  it("vraie légende : acceptée", () => {
    expect(controlerValidationAuto(base(reseau, "Trois gestes simples pour gagner du temps chaque semaine."))).toEqual({ ok: true });
  });
});

describe("signalAValider", () => {
  it("contrôles réussis : aucun signal", () => {
    expect(signalAValider({ ok: true })).toBeNull();
  });
  it("refus : jetons orange et raisons en français, sans hexadécimal ni bleu", () => {
    const s = signalAValider({ ok: false, raisons: ["Visuel absent.", "Texte du réseau Pinterest absent."] });
    expect(s?.classes).toContain("bg-orange-doux");
    expect(s?.classes).toContain("text-orange-vif");
    expect(s?.classes).not.toMatch(/#|blue|bleu/);
    expect(s?.phrase).toBe("Reste à valider : Visuel absent. Texte du réseau Pinterest absent.");
  });
});
