/**
 * I1c : « Insérer ce jour-là et pousser les suivantes » sur une épingle Pinterest du plan du jour.
 * Sans DOM : crochets factices pour les envois, rendu statique pour le branchement dans PlanDuJour.
 * L'action serveur est une doublure : aucun appel réel, données fictives.
 */
import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/inserer-epingle", () => ({ insererEpingleAction: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));
vi.mock("@/services/publications", () => ({ listerCalendrier: async () => [], listerAProgrammer: async () => [] }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { attendre, monter, trouver, texteDe } = await import("../aides/crochets-factices");
const { insererEpingleAction } = await import("@/app/(studio)/calendrier/actions/inserer-epingle");
const { InsererEpingle } = await import("@/components/calendrier/InsererEpingle");
const { PlanDuJour } = await import("@/components/calendrier/PlanDuJour");
type CreneauDuJour = import("@/app/(studio)/calendrier/charger-plan").CreneauDuJour;
type Saisie = import("@/services/epingles/inserer-epingle").SaisieInsertion;

const mock = insererEpingleAction as unknown as ReturnType<typeof vi.fn>;
const saisies = (): Saisie[] => mock.mock.calls.map((c) => c[0] as Saisie);

const creneau = (reseaux: CreneauDuJour["reseaux"]): CreneauDuJour => ({ id: "e1", jourVise: "2026-12-01", reseaux, titre: "Titre fictif" });
const rendrePlan = (reseaux: CreneauDuJour["reseaux"]) =>
  renderToStaticMarkup(createElement(PlanDuJour, { creneaux: [creneau(reseaux)], aujourdhui: "2026-11-20" }));

describe("PlanDuJour : insérer une épingle", () => {
  it("un créneau Pinterest montre le formulaire « Insérer l'épingle … »", () => {
    const html = rendrePlan(["pinterest"]);
    expect(html).toContain("Insérer l&#x27;épingle e1");
    expect(html).toContain("Insérer et pousser les suivantes");
  });

  it("un créneau sans Pinterest ne le montre pas", () => {
    const html = rendrePlan(["linkedin"]);
    expect(html).toContain("Décaler l&#x27;entrée e1");
    expect(html).not.toContain("Insérer l&#x27;épingle");
    expect(html).not.toContain("Insérer et pousser les suivantes");
  });
});

describe("InsererEpingle : envoi", () => {
  function monterFormulaire() {
    const m = monter(InsererEpingle as (p: { id: string; jourActuel: string }) => ReactNode, { id: "e1", jourActuel: "2026-12-01" });
    const soumettre = () => {
      const formulaire = trouver(m.rendre(), (e) => e.type === "form")[0];
      (formulaire.props.onSubmit as (e: unknown) => void)({ preventDefault: () => undefined });
    };
    return { m, soumettre };
  }
  const textes = (m: ReturnType<typeof monterFormulaire>["m"], role: string) =>
    trouver(m.rendre(), (e) => e.props.role === role).map((e) => texteDe(e));

  it("un succès annonce le jour et le nombre, puis le 2e envoi prend une NOUVELLE clé", async () => {
    mock.mockResolvedValueOnce({ ok: true, deplaces: 2, jour: "2026-12-10" });
    mock.mockResolvedValueOnce({ ok: true, deplaces: 0, jour: "2026-12-11" });
    const { m, soumettre } = monterFormulaire();

    soumettre();
    await attendre();
    expect(textes(m, "status")).toContain("Insérée le 2026-12-10 : 2 épingle(s) déplacée(s).");

    soumettre();
    await attendre();
    expect(mock).toHaveBeenCalledTimes(2);
    expect(saisies()[0].cle).not.toBe(saisies()[1].cle);
    expect(textes(m, "status")).toContain("Insérée le 2026-12-11 : Rien à déplacer.");
  });

  it("un refus affiche le message mot pour mot, puis le 2e envoi garde la MÊME clé", async () => {
    mock.mockResolvedValueOnce({ ok: false, message: "X" });
    mock.mockResolvedValueOnce({ ok: false, message: "X" });
    const { m, soumettre } = monterFormulaire();

    soumettre();
    await attendre();
    expect(textes(m, "alert")).toEqual(["X"]);
    expect(textes(m, "status")).toEqual([]);

    soumettre();
    await attendre();
    expect(mock).toHaveBeenCalledTimes(2);
    expect(saisies()[0].cle).toBe(saisies()[1].cle);
  });
});

describe("InsererEpingle : source", () => {
  const source = readFileSync("src/components/calendrier/InsererEpingle.tsx", "utf8");

  it("n'importe que le type du service, jamais la fonction serveur", () => {
    expect(source).toMatch(/import type \{[^}]*SaisieInsertion[^}]*\} from "@\/services\/epingles\/inserer-epingle"/);
    expect(source).not.toMatch(/import \{[^}]*\binsererEpingle\b[^}]*\} from "@\/services\/epingles\/inserer-epingle"/);
  });

  it("ne nomme ni Zernio ni une couleur en dur", () => {
    expect(source.toLowerCase()).not.toContain("zernio");
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/\brgba?\(/);
  });
});
