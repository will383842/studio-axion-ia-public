/**
 * TC5 (suite) : le champ « Premier commentaire » apparaît en ligne : la page relit la valeur enregistrée, l'enregistrement la garde,
 * le report sur le créneau la reprend. Données fictives, dépôts en mémoire.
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
import { fusionnerLegende, legendeStockee, premierCommentaireAReporter, reporterLegendeSurCreneau } from "@/services/legende-vers-creneau";

const T0 = "2026-12-04T10:00:00.000Z";
const T1 = "2026-12-04T11:00:00.000Z";
let d: ReturnType<typeof reinitialiserDepots>;
const passerelle = (): DepotsPasserelle => ({ creneaux: d.creneauxEditoriaux as unknown as DepotsPasserelle["creneaux"], journal: d.journalDecalages, publications: d.publications, visuels: d.visuels, envoisPlanifies: d.envoisPlanifies });
beforeEach(() => { d = reinitialiserDepots(); });

describe("relecture par la page", () => {
  it("legendeStockee reprend le premier commentaire enregistré", () => {
    expect(legendeStockee({ texte: "T", premierCommentaire: "PC fictif" })).toEqual({ texte: "T", premierCommentaire: "PC fictif" });
  });
  it("sans premier commentaire : pas de clé ; simulation gardée ; valeur illisible : rien", () => {
    expect(legendeStockee({ texte: "T", simulation: true })).toEqual({ texte: "T", simulation: true });
    expect(legendeStockee({ texte: 3 })).toBeUndefined();
    expect(legendeStockee(null)).toBeUndefined();
  });
});

describe("enregistrement : une valeur déjà enregistrée n'est jamais effacée", () => {
  const ancien = { texte: "Ancien", premierCommentaire: "Garde-moi" };
  it("champ absent du formulaire : on garde", () => {
    expect(fusionnerLegende(ancien, "Nouveau", undefined, T1)).toEqual({ texte: "Nouveau", le: T1, premierCommentaire: "Garde-moi" });
  });
  it("champ présent : nouvelle valeur ; vide volontaire : effacé seulement quand la personne le vide", () => {
    expect(fusionnerLegende(ancien, "Nouveau", "Autre", T1)?.premierCommentaire).toBe("Autre");
    expect(fusionnerLegende(ancien, "Nouveau", "", T1)).toEqual({ texte: "Nouveau", le: T1 });
  });
  it("même texte et même commentaire : rien à écrire", () => {
    expect(fusionnerLegende(ancien, "Ancien", undefined, T1)).toBeNull();
  });
  it("enregistrement après « Réécrire » (simulation) : le commentaire survit", () => {
    expect(fusionnerLegende({ texte: "Auto", simulation: true, premierCommentaire: "Garde-moi" }, "Texte relu", undefined, T1)?.premierCommentaire).toBe("Garde-moi");
  });
});

describe("report sur le créneau", () => {
  async function programme() {
    await d.visuels.enregistrer({ id: "vis_1", titre: "Visuel fictif", statut: "valide", reseaux: ["facebook"] } as unknown as Visuel);
    const { creneauId } = await programmerEnUnClic(passerelle(), "vis_1", "2026-12-10", T0, { facebook: { texte: "Texte", premierCommentaire: "" } });
    return creneauId;
  }
  it("même texte, premier commentaire changé : reporté sur le créneau", async () => {
    const id = await programme();
    const modifierTexte = vi.fn(async (dem: { creneauId: string; reseau: string; texte: string; premierCommentaire?: string }) => {
      const c = (await d.creneauxEditoriaux.obtenir(dem.creneauId))!;
      await d.creneauxEditoriaux.enregistrer({ ...c, textes: { ...(c.textes ?? {}), [dem.reseau]: { texte: dem.texte, premierCommentaire: dem.premierCommentaire ?? "" } } } as never);
      return { ok: true as const };
    });
    const r = await reporterLegendeSurCreneau({ passerelle: passerelle(), modifierTexte }, "vis_1", "facebook", "Texte", T1, "Lien en commentaire");
    expect(r.ok).toBe(true);
    expect(modifierTexte).toHaveBeenCalledWith(expect.objectContaining({ creneauId: id, premierCommentaire: "Lien en commentaire" }));
    expect((await d.creneauxEditoriaux.obtenir(id))?.textes?.facebook?.premierCommentaire).toBe("Lien en commentaire");
  });
  it("premier commentaire inconnu (undefined) : jamais envoyé, donc jamais effacé", async () => {
    await programme();
    const modifierTexte = vi.fn(async (_d: unknown) => ({ ok: true as const }));
    await reporterLegendeSurCreneau({ passerelle: passerelle(), modifierTexte }, "vis_1", "facebook", "Nouveau texte", T1);
    expect(modifierTexte.mock.calls[0]![0]).not.toHaveProperty("premierCommentaire");
  });
});

describe("champ sur la fiche", () => {
  const rendu = (reseau: string) => renderToStaticMarkup(createElement(LegendeReseaux, { id: "v", reseaux: [reseau], legendes: {}, statut: "valide", enregistrer: async () => {}, avecPremierCommentaire: true } as never));
  it("FB / IG / LI : champ ; TikTok : aucun", () => {
    for (const r of ["facebook", "instagram", "linkedin"]) expect(rendu(r)).toContain('name="premierCommentaire"');
    for (const r of ["tiktok"]) expect(rendu(r)).not.toContain("premierCommentaire");
  });
});

describe("premier commentaire à reporter (calcul de l'action)", () => {
  it("champ absent et rien d'enregistré : undefined (jamais « » qui effacerait le créneau)", () => {
    expect(premierCommentaireAReporter(null, undefined)).toBeUndefined();
    expect(premierCommentaireAReporter({ texte: "T" }, undefined)).toBeUndefined();
    expect(premierCommentaireAReporter({ texte: "T", premierCommentaire: "" }, undefined)).toBeUndefined();
  });
  it("champ absent, valeur enregistrée : cette valeur", () => {
    expect(premierCommentaireAReporter({ texte: "T", premierCommentaire: "Garde-moi" }, undefined)).toBe("Garde-moi");
  });
  it("champ présent : sa valeur ; vide volontaire : \"\" (seul cas qui efface)", () => {
    expect(premierCommentaireAReporter({ texte: "T", premierCommentaire: "A" }, "B")).toBe("B");
    expect(premierCommentaireAReporter({ texte: "T", premierCommentaire: "A" }, "")).toBe("");
    expect(premierCommentaireAReporter(null, "")).toBe("");
  });
  it("de bout en bout : créneau avec commentaire posé ailleurs, légende sans commentaire, texte corrigé seul : le commentaire du créneau reste", async () => {
    await d.visuels.enregistrer({ id: "vis_1", titre: "Visuel fictif", statut: "valide", reseaux: ["facebook"] } as unknown as Visuel);
    const { creneauId } = await programmerEnUnClic(passerelle(), "vis_1", "2026-12-10", T0, { facebook: { texte: "Texte", premierCommentaire: "Posé au calendrier" } });
    const modifierTexte = vi.fn(async (dem: { creneauId: string; reseau: string; texte: string; premierCommentaire?: string }) => {
      const c = (await d.creneauxEditoriaux.obtenir(dem.creneauId))!;
      const avant = c.textes?.[dem.reseau as "facebook"];
      await d.creneauxEditoriaux.enregistrer({ ...c, textes: { ...(c.textes ?? {}), [dem.reseau]: { texte: dem.texte, premierCommentaire: dem.premierCommentaire ?? avant?.premierCommentaire ?? "" } } } as never);
      return { ok: true as const };
    });
    const pc = premierCommentaireAReporter({ texte: "Texte" }, undefined);
    await reporterLegendeSurCreneau({ passerelle: passerelle(), modifierTexte }, "vis_1", "facebook", "Texte corrigé", T1, pc);
    expect((await d.creneauxEditoriaux.obtenir(creneauId))?.textes?.facebook?.premierCommentaire).toBe("Posé au calendrier");
  });
});
