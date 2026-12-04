/**
 * « Corriger à la main » : une variante écartée est visible, corrigeable, puis enregistrée (le rappel reçoit le texte).
 * Mini-moteur de crochets (le dépôt n'a ni jsdom ni testing-library). Textes d'essai neutres.
 */
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({
  ...(await o<typeof import("react")>()),
  ...(await import("../aides/crochets-factices")).crochets,
}));

import { VariantesACorriger } from "@/components/formats/tableau-anime/VariantesACorriger";
import { Bouton } from "@/components/ui/Bouton";
import type { VarianteEcartee, VarianteScript } from "@/domaine/scripts-tableau";
import { monter, texteDe, trouver } from "../aides/crochets-factices";

type El = ReactElement<Record<string, unknown>>;
type Props = { variantes: readonly VarianteScript[]; ecartees?: readonly VarianteEcartee[]; onEnregistrer: (v: VarianteScript[]) => void };

const SAINE: VarianteScript = { reseau: "youtube", changements: "Accroche posée", texteDit: "Vous gardez un ton posé. Écrivez ROUGE en commentaire." };
const ECARTEE: VarianteEcartee = {
  reseau: "linkedin",
  changements: "Fin courte",
  texteDit: "Ouvre ton fichier. Écrivez ROUGE en commentaire.",
  defauts: ["La variante LinkedIn contient le tutoiement : « Ouvre ton fichier. »."],
  phrase: "Ouvre ton fichier.",
};

function ecran(surEnregistrer = vi.fn()) {
  const m = monter(VariantesACorriger as (p: Props) => ReactNode, { variantes: [SAINE], ecartees: [ECARTEE], onEnregistrer: surEnregistrer });
  const arbre = () => m.rendre();
  const zone = (reseau: string) => trouver(arbre(), (e) => e.type === "textarea" && e.props.id === `variante-${reseau}`)[0] as El;
  const saisir = (reseau: string, v: string) => (zone(reseau).props.onChange as (e: unknown) => void)({ target: { value: v } });
  const cliquer = () => (trouver(arbre(), (e) => e.type === Bouton)[0].props.onClick as () => void)();
  return { arbre, zone, saisir, cliquer, surEnregistrer };
}

describe("variante écartée : visible, corrigée, enregistrée", () => {
  it("la variante écartée est affichée avec son défaut et sa phrase, textarea relié (aria-invalid, aria-describedby), sans alerte avant le clic", () => {
    const c = ecran();
    const arbre = c.arbre();
    expect(texteDe(arbre)).toContain("écartée");
    expect(texteDe(arbre)).toContain("« Ouvre ton fichier. »");
    const z = c.zone("linkedin");
    expect(z.props.value).toBe(ECARTEE.texteDit);
    expect(z.props["aria-invalid"]).toBe(true);
    const ids = String(z.props["aria-describedby"]).split(" ");
    expect(ids).toContain("variante-linkedin-changements");
    expect(ids).toContain("variante-linkedin-defauts");
    for (const id of ids) expect(trouver(arbre, (e) => e.props.id === id)).toHaveLength(1);
    expect(c.zone("youtube").props["aria-invalid"]).toBeUndefined();
    expect(trouver(arbre, (e) => e.props.role === "alert")).toHaveLength(0);
    expect(trouver(arbre, (e) => e.props["aria-live"] === "polite").length).toBeGreaterThan(0);
  });

  it("enregistrer sans corriger : refus en alerte, onEnregistrer jamais appelé, rien d'annoncé « enregistré »", () => {
    const c = ecran();
    c.cliquer();
    const arbre = c.arbre();
    expect(trouver(arbre, (e) => e.props.role === "alert").length).toBe(1);
    expect(c.surEnregistrer).not.toHaveBeenCalled();
    expect(texteDe(arbre)).not.toContain("Variantes enregistrées");
  });

  it("frappe puis clic : la variante corrigée est enregistrée avec son texte, et la saine aussi", () => {
    const c = ecran();
    c.saisir("linkedin", "Ouvrez votre fichier. Écrivez ROUGE en commentaire.");
    const arbre = c.arbre();
    expect(c.zone("linkedin").props["aria-invalid"]).toBeUndefined();
    expect(trouver(arbre, (e) => e.props.role === "alert")).toHaveLength(0);
    c.cliquer();
    expect(c.surEnregistrer).toHaveBeenCalledTimes(1);
    const envoyees = c.surEnregistrer.mock.calls[0][0] as VarianteScript[];
    expect(envoyees.map((v) => v.reseau)).toEqual(["youtube", "linkedin"]);
    expect(envoyees.find((v) => v.reseau === "linkedin")).toEqual({ reseau: "linkedin", changements: "Fin courte", texteDit: "Ouvrez votre fichier. Écrivez ROUGE en commentaire." });
    expect(texteDe(c.arbre())).toContain("Variantes enregistrées");
  });

  it("une frappe après l'enregistrement retire l'annonce « enregistrées »", () => {
    const c = ecran();
    c.saisir("linkedin", "Ouvrez votre fichier. Écrivez ROUGE en commentaire.");
    c.cliquer();
    c.saisir("linkedin", "Ouvrez votre fichier. Écrivez ROUGE.");
    expect(texteDe(c.arbre())).not.toContain("Variantes enregistrées");
  });
});
