/** X-33 et X-34, étape 6, et X-10, étape 8 : les morceaux à poser dans « Ma vidéo ». Actions doublées. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  proposerOuverturesAction: vi.fn(),
  choisirOuvertureAction: vi.fn(),
  proposerReglesAction: vi.fn(),
  repondreRegleAction: vi.fn(),
  relancerHabillageAction: vi.fn(),
}));
vi.mock("@/app/(studio)/videos/actions-ouverture-facecam", () => actions);
vi.mock("@/app/(studio)/videos/actions-apprentissage-facecam", () => actions);
vi.mock("@/app/(studio)/videos/actions-facecam", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const { resultatDe } = await import("@/components/facecam/parcours/resultat-ecran");
const { CarteOuvertureLiee } = await import("@/components/facecam/parcours/CarteOuvertureLiee");
const { CarteReglesLiee } = await import("@/components/facecam/parcours/CarteReglesLiee");
const { BoutonMontageComplet } = await import("@/components/facecam/parcours/BoutonMontageComplet");

describe("le résultat d'une action, pour l'écran", () => {
  it("réussite, refus du service, connexion coupée", async () => {
    expect(await resultatDe(async () => ({ ok: true, donnees: 1 }))).toEqual({ donnees: 1 });
    expect(await resultatDe(async () => ({ ok: false, code: "X", message: "Non." }))).toEqual({ erreur: "Non." });
    expect(await resultatDe(async () => Promise.reject(new Error("réseau")))).toEqual({ erreur: "La connexion a coupé." });
  });
});

describe("les cartes posées", () => {
  it("ouverture : rien cherché, un bouton ; aucune action au simple affichage", () => {
    const html = renderToStaticMarkup(<CarteOuvertureLiee videoId="v" initiale={{ etat: "aucune", propositions: [], choisie: null }} />);
    expect(html).toContain("Chercher une phrase");
    expect(actions.proposerOuverturesAction).not.toHaveBeenCalled();
  });
  it("règles : rien à proposer, pas de carte", () => {
    expect(renderToStaticMarkup(<CarteReglesLiee videoId="v" initiale={{ numeroDuStyle: 0, proposees: [] }} />)).toBe("");
  });
});

describe("X-10 · le montage complet", () => {
  const rendre = (sauts?: { brique: string }[]) => renderToStaticMarkup(<BoutonMontageComplet videoId="v" sauts={sauts} />);
  it("seulement quand la version est sortie sans sous-titres", () => {
    expect(rendre()).toBe("");
    expect(rendre([{ brique: "Le décor" }])).toBe("");
    const html = rendre([{ brique: "Les sous-titres et cartes" }]);
    expect(html).toContain("Refaire le montage complet");
    expect(html).toContain("sans sous-titres");
  });
});
