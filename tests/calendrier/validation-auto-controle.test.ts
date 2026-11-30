/**
 * Contrôle PUR avant validation automatique : une règle, un test. Aucune base, aucun appel.
 */
import { describe, expect, it } from "vitest";
import { controlerValidationAuto, type CreneauAControlerAuto } from "@/domaine/plan-editorial/validation-auto";

const base = (p: Partial<CreneauAControlerAuto> = {}): CreneauAControlerAuto => ({
  statut: "a_valider",
  visuelId: "vis_1",
  heuresParReseau: { pinterest: "2099-01-05T08:30:00.000Z" },
  textes: { pinterest: { texte: "Une description complète et conforme.", premierCommentaire: "" } },
  lien: "https://axion-ia.fr/blog/ia-pour-les-pme",
  ...p,
});

const raisons = (c: CreneauAControlerAuto): string[] => {
  const r = controlerValidationAuto(c);
  return r.ok ? [] : r.raisons;
};

describe("controlerValidationAuto", () => {
  it("complet et conforme : ok", () => {
    expect(controlerValidationAuto(base())).toEqual({ ok: true });
  });

  it("texte du réseau absent", () => {
    expect(raisons(base({ textes: {} }))).toContain("Texte du réseau Pinterest absent.");
  });

  it("texte du réseau vide", () => {
    expect(raisons(base({ textes: { pinterest: { texte: "   ", premierCommentaire: "" } } }))).toContain(
      "Texte du réseau Pinterest absent.",
    );
  });

  it("texte encore un texte d'exemple", () => {
    expect(raisons(base({ textes: { pinterest: { texte: "Texte d'exemple", premierCommentaire: "" } } }))).toContain(
      "Texte du réseau Pinterest : c'est encore un texte d'exemple.",
    );
  });

  it("visuel absent", () => {
    expect(raisons(base({ visuelId: undefined }))).toContain("Visuel absent.");
  });

  it("lien de destination absent pour Pinterest", () => {
    expect(raisons(base({ lien: undefined }))).toContain("Lien de destination absent pour Pinterest.");
  });

  it("lien facultatif hors Pinterest", () => {
    expect(
      controlerValidationAuto(
        base({
          lien: undefined,
          heuresParReseau: { linkedin: "2099-01-05T08:30:00.000Z" },
          textes: { linkedin: { texte: "Une description complète et conforme.", premierCommentaire: "" } },
        }),
      ),
    ).toEqual({ ok: true });
  });

  it.each([
    ["symbole €", "Notre offre à 1490 €"],
    ["mot euros", "Notre offre à 1490 euros"],
    ["mention HT", "Notre offre à 1490 HT"],
    ["mention TTC", "Notre offre à 1490 TTC"],
  ])("prix refusé : %s", (_nom, texte) => {
    expect(raisons(base({ textes: { pinterest: { texte, premierCommentaire: "" } } }))).toContain(
      "Un prix ne doit pas figurer dans la publication.",
    );
  });

  it.each([
    ["Grenoble", "Nous intervenons à Grenoble."],
    ["Grenoble en majuscules", "Nous intervenons à GRENOBLE."],
    ["Aucun gain garanti", "Aucun gain garanti, jamais."],
    ["OÜ", "Une société OÜ."],
    ["oü en minuscules", "Une société oü."],
    ["Estonie", "Une adresse en Estonie."],
    ["Estonie en majuscules", "Une adresse en ESTONIE."],
  ])("mot interdit refusé : %s", (_nom, texte) => {
    const trouvees = raisons(base({ textes: { pinterest: { texte, premierCommentaire: "" } } }));
    expect(trouvees.some((r) => r.startsWith("Mot interdit :"))).toBe(true);
  });

  it("le mot français « ou » n'est pas pris pour « OÜ »", () => {
    expect(controlerValidationAuto(base({ textes: { pinterest: { texte: "Vous ou votre équipe.", premierCommentaire: "" } } }))).toEqual({
      ok: true,
    });
  });

  it("déjà validé", () => {
    expect(raisons(base({ statut: "valide", valideeLe: "2099-01-01T10:00:00.000Z" }))).toContain(
      "Déjà validé : la validation automatique ne le refait pas.",
    );
  });

  it("refusé", () => {
    expect(raisons(base({ statut: "archive", refuseLe: "2099-01-01T10:00:00.000Z" }))).toContain(
      "Refusé : il ne se valide pas seul.",
    );
  });

  it("retiré", () => {
    expect(raisons(base({ statut: "archive", retireLe: "2099-01-01T10:00:00.000Z" }))).toContain(
      "Retiré du calendrier : il ne se valide pas seul.",
    );
  });

  it("archivé sans refus ni retrait", () => {
    expect(raisons(base({ statut: "archive" }))).toContain("Archivé : il ne se valide pas seul.");
  });
});
