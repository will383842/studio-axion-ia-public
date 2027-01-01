/**
 * TC5 · Premier commentaire d'un carrousel / d'une infographie : saisi sur la fiche, gardé avec la légende, reporté sur le créneau
 * créé par « Programmer ». Facebook / Instagram / LinkedIn seulement ; TikTok / Pinterest : vide. Dépôts en mémoire, données fictives.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { reinitialiserDepots } from "@/donnees/memoire";
import type { Visuel } from "@/domaine/visuels/visuel";
import type { DepotsPasserelle } from "@/services/plan-vers-publication";
import { programmerEnUnClic } from "@/components/visuels/BoutonProgrammerVisuel";
import { LegendeReseaux } from "@/components/visuels/LegendeReseaux";
import { legendesEnregistrees } from "@/services/legende-vers-creneau";

const T0 = "2026-12-04T10:00:00.000Z";
let d: ReturnType<typeof reinitialiserDepots>;
const passerelle = (): DepotsPasserelle => ({ creneaux: d.creneauxEditoriaux as unknown as DepotsPasserelle["creneaux"], journal: d.journalDecalages, publications: d.publications, visuels: d.visuels, envoisPlanifies: d.envoisPlanifies });
const stock: Record<string, unknown> = {
  facebook: { texte: "Texte Facebook fictif", le: T0, premierCommentaire: "Le lien est en commentaire" },
  linkedin: { texte: "Texte LinkedIn fictif", le: T0 },
  tiktok: { texte: "Texte TikTok fictif", le: T0, premierCommentaire: "ne doit pas partir" },
  pinterest: { texte: "Texte Pinterest fictif", le: T0, premierCommentaire: "ne doit pas partir" },
};
const lire = async (r: string) => stock[r] ?? null;

beforeEach(() => { d = reinitialiserDepots(); });

describe("TC5 · legendesEnregistrees", () => {
  it("reprend le premier commentaire enregistré (FB / IG / LI), vide sinon", async () => {
    const t = await legendesEnregistrees(["facebook", "linkedin"], lire);
    expect(t.facebook).toEqual({ texte: "Texte Facebook fictif", premierCommentaire: "Le lien est en commentaire" });
    expect(t.linkedin?.premierCommentaire).toBe("");
  });
  it("TikTok et Pinterest : premier commentaire toujours vide", async () => {
    const t = await legendesEnregistrees(["tiktok", "pinterest"] as never, lire);
    expect(t.tiktok?.premierCommentaire).toBe("");
    expect(t.pinterest?.premierCommentaire).toBe("");
  });
  it("texte automatique (simulation) : rien n'est copié, commentaire compris", async () => {
    const t = await legendesEnregistrees(["facebook"], async () => ({ texte: "auto", simulation: true, premierCommentaire: "x" }));
    expect(t.facebook).toBeUndefined();
  });
});

describe("TC5 · « Programmer » garde le premier commentaire", () => {
  it("créneau créé : textes.facebook.premierCommentaire = le texte saisi", async () => {
    await d.visuels.enregistrer({ id: "vis_1", titre: "Visuel fictif", statut: "valide", reseaux: ["facebook", "linkedin"] } as unknown as Visuel);
    const textes = await legendesEnregistrees(["facebook", "linkedin"], lire);
    const { creneauId } = await programmerEnUnClic(passerelle(), "vis_1", "2026-12-10", T0, textes);
    const c = await d.creneauxEditoriaux.obtenir(creneauId);
    expect(c?.textes?.facebook?.premierCommentaire).toBe("Le lien est en commentaire");
    expect(c?.textes?.linkedin?.premierCommentaire).toBe("");
  });
});

describe("TC5 · champ de la fiche", () => {
  const rendu = (avec: boolean) => renderToStaticMarkup(createElement(LegendeReseaux, { id: "vis_1", reseaux: ["facebook"], legendes: { facebook: { texte: "T", premierCommentaire: "PC fictif" } }, statut: "valide", enregistrer: async () => {}, ...(avec ? { avecPremierCommentaire: true } : {}) } as never));
  it("champ « Premier commentaire » présent et prérempli quand la page l'active", () => {
    const h = rendu(true);
    expect(h).toContain('name="premierCommentaire"');
    expect(h).toContain("PC fictif");
  });
  it("sans activation : aucun champ (rien ne change pour l'existant)", () => {
    expect(rendu(false)).not.toContain("premierCommentaire");
  });
});
