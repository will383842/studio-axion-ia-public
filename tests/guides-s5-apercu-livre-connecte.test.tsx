/** Guide livre S5 : ApercuLivreConnecte — rien sans livre, phrase d'erreur, aperçu monté avec key = empreinte. Sans DOM ni réseau. */
import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { vi } from "vitest";
import { ApercuLivre } from "@/components/guides/apercu-livre";

// useState simulé : valeurs imposées dans l'ordre des appels du composant (vue, erreur, rechargement).
const sim = vi.hoisted(() => ({ valeurs: [] as unknown[], i: 0 }));
vi.mock("react", async (o) => {
  const vrai = await o<typeof import("react")>();
  return { ...vrai, useState: () => [sim.valeurs[sim.i++], () => {}], useEffect: () => undefined, useCallback: <T,>(f: T) => f };
});
const { ApercuLivreConnecte } = await import("@/components/guides/apercu-livre-connecte");
const rendre = (valeurs: unknown[]) => ((sim.valeurs = valeurs), (sim.i = 0), ApercuLivreConnecte({ mot: "facture" }) as ReactElement<Record<string, unknown>> | null);

describe("ApercuLivreConnecte", () => {
  it("sans livre chargé : rien n'est affiché", () => {
    expect(rendre([null, null, 0])).toBeNull();
    expect(rendre([{ derniere: null, livre: null, nbVersions: 0, fabrique: null }, null, 0])).toBeNull();
  });
  it("erreur : la phrase est affichée dans une alerte", () => {
    const e = rendre([null, "Le Studio n'a pas pu lire le livre. Réessayez.", 0])!;
    expect(e.type).toBe("p");
    expect(e.props.role).toBe("alert");
  });
  it("livre chargé : aperçu monté avec key = empreinte (la case « tout lu » repart à zéro à chaque version)", () => {
    const livre = { version: 2, empreinte: "abc123", contenu: {} };
    const vue = { derniere: { version: 2, statut: "À valider", contenu: {} }, livre, nbVersions: 2, fabrique: { version: 2, cheminPdf: "a.pdf", pages: 14, rattache: false } };
    const e = rendre([vue, null, 0])!;
    expect(e.type).toBe(ApercuLivre);
    expect(e.key).toBe("abc123");
    expect(e.props).toMatchObject({ statut: "À valider", pages: 14 });
    const autre = rendre([{ ...vue, fabrique: { ...vue.fabrique, version: 1 } }, null, 0])!;
    expect(autre.props.pages).toBeNull();
  });
});
