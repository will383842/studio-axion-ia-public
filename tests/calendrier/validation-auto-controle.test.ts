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

  it("prix et mots interdits aussi dans le premier commentaire", () => {
    const avec = (premierCommentaire: string) => base({ textes: { pinterest: { texte: "Une description complète et conforme.", premierCommentaire } } });
    expect(raisons(avec("Offre à 1490 € seulement"))).toContain("Un prix ne doit pas figurer dans la publication.");
    expect(raisons(avec("Partout, même à Grenoble"))).toContain("Mot interdit : Grenoble.");
    expect(raisons(avec("Société OÜ"))).toContain("Mot interdit : « OÜ ».");
  });

  it("prix et mots interdits aussi dans le lien", () => {
    expect(raisons(base({ lien: "https://axion-ia.fr/grenoble" }))).toContain("Mot interdit : Grenoble.");
    expect(raisons(base({ lien: "https://axion-ia.fr/offre-1490-euros" }))).not.toEqual([]);
  });

  it("mots interdits : le libellé exact de chaque mot", () => {
    const avec = (texte: string) => raisons(base({ textes: { pinterest: { texte, premierCommentaire: "" } } }));
    expect(avec("Nous sommes à Grenoble")).toContain("Mot interdit : Grenoble.");
    expect(avec("Aucun gain garanti ici")).toContain("Mot interdit : « Aucun gain garanti ».");
    expect(avec("Basés en Estonie")).toContain("Mot interdit : Estonie.");
  });

  it("aucun réseau prévu : refusé", () => {
    expect(raisons(base({ heuresParReseau: {}, textes: {} }))).toContain("Aucun texte de réseau.");
  });

  it("texte « Lorem ipsum » : texte d'exemple", () => {
    expect(raisons(base({ textes: { pinterest: { texte: "Lorem ipsum dolor sit amet", premierCommentaire: "" } } }))).toContain(
      "Texte du réseau Pinterest : c'est encore un texte d'exemple.",
    );
  });

  it("visuel vide ou fait d'espaces : absent", () => {
    expect(raisons(base({ visuelId: "" }))).toContain("Visuel absent.");
    expect(raisons(base({ visuelId: "   " }))).toContain("Visuel absent.");
  });

  it("déjà validé : chaque marque suffit seule", () => {
    const deja = "Déjà validé : la validation automatique ne le refait pas.";
    expect(raisons(base({ valideeLe: "2026-11-30T10:00:00Z" }))).toContain(deja);
    for (const statut of ["valide", "programme", "publie", "echec"] as const) {
      expect(raisons(base({ statut }))).toContain(deja);
    }
  });
});
