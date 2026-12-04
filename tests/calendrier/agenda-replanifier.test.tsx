/**
 * Lot 6 · Agenda (téléphone) : une publication replanifiable se déplace depuis la fiche, par l'action injectée
 * (doublure : aucun appel réseau). Refus : retour arrière + message. Entrée non replanifiable : aucun appel à replanifier, une phrase claire (CAL-UX-E : plus de renvoi vers la vue Semaine).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/replanifier", () => ({ replanifierPublicationAction: vi.fn() }));

const { attendre, monter, trouver } = await import("../aides/crochets-factices");
const { VueAgenda } = await import("@/components/calendrier/VueAgenda");
const { ApercuPublication } = await import("@/components/calendrier/ApercuPublication");
const { CarteEntreeCalendrier } = await import("@/components/calendrier/CarteEntreeCalendrier");
type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;

const AUJOURDHUI = "2026-11-11";
const CLE = "publication:pub_1|linkedin";
const entree = (sur: Partial<Entree> = {}): Entree => ({ cle: CLE, jour: "2026-11-12", reseau: "linkedin", type: "image", etat: "programme", heure: "09:30", texte: "Texte fictif", envoyeChezZernio: true, replanifiable: true, ...sur });

function ouvrirFiche(e: Entree, replanifier: ReturnType<typeof vi.fn>) {
  const m = monter(VueAgenda, { entrees: [e], semaineDu: AUJOURDHUI, aujourdhui: AUJOURDHUI, actions: { replanifier } } as never);
  const carte = trouver(m.rendre(), (x) => x.type === CarteEntreeCalendrier)[0];
  (carte.props.onOuvrir as (c: Entree) => void)(e);
  const fiche = () => trouver(m.rendre(), (x) => x.type === ApercuPublication)[0];
  return { fiche, m };
}

beforeEach(() => vi.clearAllMocks());

describe("VueAgenda · replanifier depuis le téléphone", () => {
  it("publication Zernio programmée : appelle replanifier avec le jour, l'heure d'origine et une clé neuve à chaque appel", async () => {
    const replanifier = vi.fn(async (..._a: string[]) => ({ ok: true as const, donnees: { message: "Déplacée." } }));
    const { fiche } = ouvrirFiche(entree(), replanifier);
    const changer = fiche().props.onChangerDate as (j: string) => void;
    changer("2026-11-13");
    await attendre();
    changer("2026-11-14");
    await attendre();
    expect(replanifier).toHaveBeenCalledTimes(2);
    expect(replanifier.mock.calls[0]).toEqual([CLE, "2026-11-13", "09:30", expect.any(String)]);
    expect(replanifier.mock.calls[1][1]).toBe("2026-11-14");
    expect(replanifier.mock.calls[0][3]).not.toBe(replanifier.mock.calls[1][3]);
  });

  it("affiche le nouveau jour aussitôt (optimiste)", async () => {
    let fin!: (v: { ok: true; donnees: { message?: string } }) => void;
    const replanifier = vi.fn(() => new Promise<{ ok: true; donnees: { message?: string } }>((r) => (fin = r)));
    const { fiche } = ouvrirFiche(entree(), replanifier);
    (fiche().props.onChangerDate as (j: string) => void)("2026-11-13");
    await Promise.resolve(); // la demande passe par la file partagée (useChangerDate) : un tour de promesse
    expect((fiche().props.entree as Entree).jour).toBe("2026-11-13");
    fin({ ok: true, donnees: {} });
    await attendre();
    expect((fiche().props.entree as Entree).jour).toBe("2026-11-13");
  });

  it("refus : l'entrée revient à son jour et le message du serveur est dit", async () => {
    const replanifier = vi.fn(async () => ({ ok: false as const, message: "Zernio a refusé le changement de date. Rien n'a été changé." }));
    const { fiche } = ouvrirFiche(entree(), replanifier);
    (fiche().props.onChangerDate as (j: string) => void)("2026-11-13");
    await attendre();
    expect((fiche().props.entree as Entree).jour).toBe("2026-11-12");
    expect(fiche().props.message).toBe("Zernio a refusé le changement de date. Rien n'a été changé.");
    expect(fiche().props.tonMessage).toBe("alerte");
  });

  it("entrée non replanifiable (créneau, vidéo locale, rapatriée) : aucun appel à replanifier, une phrase claire", async () => {
    for (const sur of [{ cle: "creneau:c1|linkedin", envoyeChezZernio: undefined, replanifiable: undefined }, { type: "video" as const, envoyeChezZernio: undefined, replanifiable: undefined }, { chezDiffuseur: true, replanifiable: undefined }, { etat: "a_valider" as const, replanifiable: undefined }]) {
      const replanifier = vi.fn();
      const { fiche } = ouvrirFiche(entree(sur), replanifier);
      (fiche().props.onChangerDate as (j: string) => void)("2026-11-13");
      await attendre();
      expect(replanifier).not.toHaveBeenCalled();
      expect(String(fiche().props.message)).not.toContain("vue Semaine");
      expect(String(fiche().props.message).length).toBeGreaterThan(10);
    }
  });
});
