/** D-25 : dans le fil, la carte « Voici ce que j'ai compris » appelle les trois actions de la proposition. */
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { CarteProposition, type ProprietesCarteProposition } from "@/components/facecam/CarteProposition";
import { FilMonteur } from "@/components/facecam/FilMonteur";
import type { EchangeMonteur } from "@/services/monteur-facecam";
import { attendre, monter, texteDe, trouver } from "../aides/crochets-factices";

const actions = vi.hoisted(() => ({
  lancerPropositionAction: vi.fn(async () => ({ ok: true, donnees: {} })),
  retirerLigneAction: vi.fn(async () => ({ ok: true, donnees: {} })),
  oublierPropositionAction: vi.fn(async () => ({ ok: true, donnees: {} })),
}));
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/videos/actions-proposition", () => actions);
vi.mock("@/app/(studio)/videos/actions-facecam", () => ({ discuterAvecMonteurAction: vi.fn(), garderAnimationAction: vi.fn(), revenirVersionAvantAction: vi.fn() }));
vi.mock("@/components/facecam/dictee-maison", () => ({ useEtatChat: () => ({ dictee: false, confirmation: true }), DicteeMaison: () => null, ajouterTexte: (t: string) => t }));
vi.mock("@/hooks/useSaisieGardee", () => ({ cleSaisie: () => "c", useSaisieGardee: () => ({ oublier: () => undefined }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const proposition = { id: "p1", versionDepart: "v1", message: "m", etat: "prete" as const, lignes: [{ id: "l1", sorte: "fait" as const, texte: "Images plus chaudes", source: { consigneId: "c1" } }] };
const fil: EchangeMonteur[] = [{ id: "e1", de: "monteur", texte: "Voici.", le: "2027-01-01T00:00:00.000Z", proposition }];
const monte = () => monter(FilMonteur, { videoId: "v", fil, exemples: [], possible: true });
const carte = (m: ReturnType<typeof monte>) => trouver(m.rendre(), (e) => e.type === CarteProposition)[0] as unknown as ReactElement<ProprietesCarteProposition> | undefined;

describe("D-25 · la carte dans le fil", () => {
  it("« Lancer » et « Retirer » appellent les actions de la proposition", async () => {
    const m = monte();
    carte(m)!.props.onLancer();
    await attendre();
    expect(actions.lancerPropositionAction).toHaveBeenCalledWith("v", "p1");
    carte(m)!.props.onRetirer("l1");
    await attendre();
    expect(actions.retirerLigneAction).toHaveBeenCalledWith("v", "p1", "l1");
  });

  it("l'heure connue s'affiche même sans durée habituelle (moins de trois retouches)", async () => {
    actions.lancerPropositionAction.mockResolvedValueOnce({ ok: true, donnees: { pretVers: "14 h 05" } });
    const m = monte();
    carte(m)!.props.onLancer();
    await attendre();
    expect(trouver(m.rendre(), (e) => (e.props as { children?: unknown }).children === "Prête vers 14 h 05.")).toHaveLength(1);
  });

  it("« Oublier » appelle le service, sans retirer les lignes une à une, et la carte s'en va", async () => {
    actions.retirerLigneAction.mockClear();
    const m = monte();
    carte(m)!.props.onOublier();
    await attendre();
    expect(actions.oublierPropositionAction).toHaveBeenCalledWith("v", "p1");
    expect(actions.retirerLigneAction).not.toHaveBeenCalled();
    expect(carte(m)).toBeUndefined();
  });

  it("connexion coupée pendant « Retirer » ou « Oublier » : rattrapée, la carte reste", async () => {
    actions.retirerLigneAction.mockRejectedValueOnce(new Error("réseau"));
    actions.oublierPropositionAction.mockRejectedValueOnce(new Error("réseau"));
    const perdus: unknown[] = [];
    const noter = (e: unknown) => void perdus.push(e);
    process.on("unhandledRejection", noter);
    const m = monte();
    carte(m)!.props.onRetirer("l1");
    await attendre();
    carte(m)!.props.onOublier();
    await attendre();
    process.off("unhandledRejection", noter);
    expect(perdus).toEqual([]);
    expect(carte(m)).toBeDefined();
  });

  it("un refus d'oublier garde la carte", async () => {
    actions.oublierPropositionAction.mockResolvedValueOnce({ ok: false, message: "Cette proposition n'attend plus." } as never);
    const m = monte();
    carte(m)!.props.onOublier();
    await attendre();
    expect(carte(m)).toBeDefined();
  });
});

describe("D-24c · « Voir l'avant / après » dans le fil", () => {
  const avec = () => {
    const m = monter(FilMonteur, { videoId: "v", fil: [{ id: "e2", de: "monteur", texte: "Le voici, dans la page.", le: "2027-01-01T00:00:00.000Z", voir: "avant-apres" }] as EchangeMonteur[], exemples: [], possible: true });
    return trouver(m.rendre(), (e) => e.type === "button" && texteDe(e).includes("avant / après"));
  };

  it("bloc dans la page : le bouton y descend ; bloc absent : pas de bouton", () => {
    const descendu = vi.fn();
    vi.stubGlobal("document", { querySelector: () => ({ scrollIntoView: descendu }), querySelectorAll: () => [] });
    const [bouton] = avec();
    (bouton!.props as { onClick: () => void }).onClick();
    expect(descendu).toHaveBeenCalled();
    vi.stubGlobal("document", { querySelector: () => null, querySelectorAll: () => [] });
    expect(avec()).toEqual([]);
    vi.unstubAllGlobals();
  });
});
