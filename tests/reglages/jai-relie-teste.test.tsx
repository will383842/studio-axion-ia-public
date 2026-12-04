/**
 * « J'ai relié mes comptes » interroge vraiment le diffuseur (onTester), pas seulement la base ; le nombre de comptes est le vrai ;
 * l'essai d'un brouillon montre son erreur.
 */
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
const poser = vi.fn(async () => ({ ok: false as const, message: "Le diffuseur refuse ce créneau." }));
vi.mock("@/app/(studio)/reglages/actions-zernio", () => ({
  lireEssaiZernioAction: async () => ({ ok: true, donnees: { essai: null, eligibles: [{ id: "c1", jour: "2026-12-10", reseau: "linkedin", titre: "T" }] } }),
  poserEssaiZernioAction: poser,
  retirerEssaiZernioAction: async () => ({ ok: true, donnees: undefined }),
}));

import { attendre, monter, texteDe, trouver } from "../aides/crochets-factices";
import { VueConnexionsZernio } from "@/components/reglages/Connexions";
import { BandeauVide } from "@/components/reglages/BlocZernio";

type El = ReactElement<Record<string, unknown>>;
// VueConnexionsZernio est une fonction simple : on lit son arbre sans le rendre en HTML.
const services = {} as never;

describe("« J'ai relié mes comptes »", () => {
  it("appelle onTester (interroge le diffuseur), jamais seulement onReessayer", () => {
    const onTester = vi.fn();
    const onReessayer = vi.fn();
    const arbre = VueConnexionsZernio({ vue: { etat: "vide", donnees: { comptes: [], arretActif: false, envoiCalendrierOuvert: true, cleAbsente: false, budget: {} } as never }, services, arretActif: false, onTester, onReessayer }) as ReactNode;
    const bandeau = trouver(arbre, (e) => e.type === BandeauVide)[0] as El;
    (bandeau.props.onRelie as () => void)();
    expect(onTester).toHaveBeenCalledTimes(1);
    expect(onReessayer).not.toHaveBeenCalled();
  });
});

describe("nombre de comptes", () => {
  it("l'en-tête dit le vrai nombre de comptes, pas « 6 » en dur", () => {
    const comptes = [{ code: "a" }, { code: "b" }, { code: "c" }] as never[];
    const donnees = { comptes, arretActif: false, envoiCalendrierOuvert: true, cleAbsente: false, budget: {} } as never;
    const arbre = VueConnexionsZernio({ vue: { etat: "normal", donnees }, services, arretActif: false }) as ReactNode;
    const entete = trouver(arbre, (e) => e.type === "header")[0] as El;
    const texte = texteDe(entete);
    expect(texte).toContain("Vos 3 comptes");
    expect(texte).toContain("Tester les 3 comptes");
    expect(texte).not.toContain("6");
  });
});

describe("EssaiBrouillon : l'erreur reste affichée", () => {
  it("un refus du diffuseur s'écrit dans la page", async () => {
    const { EssaiBrouillon } = await import("@/components/reglages/EssaiBrouillon");
    const m = monter(EssaiBrouillon, {});
    let arbre = m.rendre() as ReactNode;
    const select = trouver(arbre, (e) => e.type === "select")[0] as El;
    (select.props.onChange as (e: unknown) => void)({ target: { value: "c1" } });
    arbre = m.rendre() as ReactNode;
    const poserBtn = trouver(arbre, (e) => texteDe(e).includes("Poser l") && typeof e.props.onClick === "function").at(-1) as El;
    (poserBtn.props.onClick as () => void)();
    await attendre();
    arbre = m.rendre() as ReactNode;
    const alertes = trouver(arbre, (e) => e.props.role === "alert");
    expect(alertes.map((a) => texteDe(a)).join(" ")).toContain("Le diffuseur refuse ce créneau.");
  });
});
