/**
 * Guide au format livre (v2) : l'écran « Guides » montre l'aperçu du livre (validé par son empreinte), jamais l'éditeur v1.
 * Incident du 04/12 : le brouillon livre était affiché en formulaire v1 (projection, trop de paragraphes par partie) et
 * « Valider » était toujours refusé (« texte_invalide »). Sans DOM, sans réseau.
 */
import { describe, expect, it, vi } from "vitest";
import { attendre, monter, texteDe, trouver } from "../aides/crochets-factices";
import { EcranGuides, type ServicesGuides } from "@/components/mots/EcranGuides";
import { ApercuLivreConnecte } from "@/components/guides/apercu-livre-connecte";

vi.mock("@/components/guides/apercu-livre-connecte", () => ({ ApercuLivreConnecte: () => null }));
// Crochets factices actifs seulement quand `faux.actif` : les autres tests gardent le vrai React (rendu statique).
const faux = vi.hoisted(() => ({ actif: false }));
vi.mock("react", async (o) => {
  const vrai = await o<typeof import("react")>();
  const f = (await import("../aides/crochets-factices")).crochets;
  const choisir = <T,>(nom: keyof typeof f) => ((...a: unknown[]) => ((faux.actif ? f[nom] : vrai[nom as keyof typeof vrai]) as (...x: unknown[]) => T)(...a));
  return { ...vrai, useState: choisir("useState"), useRef: choisir("useRef"), useMemo: choisir("useMemo"), useCallback: choisir("useCallback"), useEffect: choisir("useEffect"), useTransition: choisir("useTransition"), useId: () => "id-fixe" };
});


const contenuV1 = { titre: "Titre", sections: [{ titre: "Partie", paragraphes: ["Un."], puces: [] }] };

async function afficher(livre: boolean) {
  faux.actif = true;
  try {
    const lire = vi.fn(async () => ({
      ok: true as const,
      phrase: "",
      vue: {
        derniere: { version: 1, statut: "À valider", contenu: contenuV1 },
        livre: livre ? { version: 1, empreinte: "abc", contenu: {} } : null,
        nbVersions: 1,
        fabrique: null,
      },
    }));
    const valider = vi.fn();
    const services = { lire, rediger: vi.fn(), valider, fabriquer: vi.fn(), rattacher: vi.fn() } as unknown as ServicesGuides;
    const m = monter(EcranGuides, { mots: ["facture"], services });
    (trouver(m.rendre(), (e) => e.type === "input")[0].props.onChange as (e: unknown) => void)({ target: { value: "facture" } });
    (trouver(m.rendre(), (e) => e.type === "input")[0].props.onKeyDown as (e: unknown) => void)({ key: "Enter" });
    await attendre();
    const arbre = m.rendre();
    return {
      apercu: trouver(arbre, (e) => e.type === ApercuLivreConnecte),
      boutonValider: trouver(arbre, (e) => typeof e.props.onClick === "function" && texteDe(e.props.children as never).includes("3.")),
      valider,
    };
  } finally {
    faux.actif = false;
  }
}

describe("brouillon livre (v2) : aperçu du livre, pas d'éditeur v1", () => {
  it("livre présent : aperçu monté avec le mot, aucun bouton « 3. Valider » du formulaire v1", async () => {
    const r = await afficher(true);
    expect(r.apercu).toHaveLength(1);
    expect(r.apercu[0].props.mot).toBe("facture");
    expect(r.boutonValider).toHaveLength(0);
    expect(r.valider).not.toHaveBeenCalled();
  });
  it("brouillon v1 (sans livre) : formulaire v1 gardé, pas d'aperçu livre", async () => {
    const r = await afficher(false);
    expect(r.apercu).toHaveLength(0);
    expect(r.boutonValider).toHaveLength(1);
  });
});
