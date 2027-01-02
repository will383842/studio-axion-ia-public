/** X-19b, étape 5 : l'envoi groupé. Le monteur est doublé, sauf dans l'essai du branchement. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireParametre } = await import("@/services/_commun");
const { ajouterRemarque, listerRemarques } = await import("@/services/remarques-facecam");
const { envoyerRemarques } = await import("@/services/envoi-remarques-facecam");
const actions = await import("@/app/(studio)/videos/actions-remarques-facecam");

type Discuter = Parameters<typeof envoyerRemarques>[2] & object;
const VIDEO = "v-04";
const MDP = "essai-remarques";
const reponse = { will: { id: "fil-w" }, monteur: { id: "fil-m" } } as never;

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
  const c = await construireCommande(VIDEO);
  await depots().versions.enregistrer({ id: "ver-r", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande: c, creeLe: new Date().toISOString(), majLe: new Date().toISOString() } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-r", statut: "prete" });
  for (const r of ["facecam.retours", "facecam.ecranUnique", "facecam.chat.confirmation"]) await ecrireParametre(r, true);
});

const ajouter = async (texte: string) => (await ajouterRemarque(VIDEO, { versionId: "ver-r", dansMontageSec: 3, texte })).at(-1)!.id;
const etats = async () => (await listerRemarques(VIDEO)).map((r) => r.etat);

describe("X-19b · envoyer les remarques", () => {
  it("un seul appel pour toutes, marquées envoyées avec l'échange", async () => {
    const ids = [await ajouter("une"), await ajouter("deux")];
    const discuter = vi.fn<Discuter>(async () => reponse);
    const r = await envoyerRemarques(VIDEO, ids, discuter);
    expect(discuter).toHaveBeenCalledTimes(1);
    expect(discuter.mock.calls[0][2].remarques.map((x) => x.texte)).toEqual(["une", "deux"]);
    expect(r.remarques.map((x) => [x.etat, x.echangeId])).toEqual([["envoyee", "fil-m"], ["envoyee", "fil-m"]]);
  });

  it("panne avant le fil : tout reste à envoyer", async () => {
    const id = await ajouter("une");
    await expect(
      envoyerRemarques(VIDEO, [id], async () => {
        throw new Error("panne");
      }),
    ).rejects.toThrow("panne");
    expect(await etats()).toEqual(["a_envoyer"]);
  });

  it("monteur branché : l'échange est écrit au fil, la remarque envoyée", async () => {
    const id = await ajouter("une");
    const r = await envoyerRemarques(VIDEO, [id]);
    expect(r.remarques[0]).toMatchObject({ etat: "envoyee", echangeId: r.reponse!.monteur.id });
  });

  it("double appui : un seul appel ; déjà envoyée : rien n'est appelé", async () => {
    const id = await ajouter("une");
    const discuter = vi.fn<Discuter>(async () => reponse);
    await Promise.all([envoyerRemarques(VIDEO, [id], discuter), envoyerRemarques(VIDEO, [id], discuter)]);
    await envoyerRemarques(VIDEO, [id], discuter);
    expect(discuter).toHaveBeenCalledTimes(1);
  });

  it("une remarque ajoutée pendant l'envoi n'est pas perdue", async () => {
    const id = await ajouter("une");
    await envoyerRemarques(VIDEO, [id], async () => {
      await ajouter("pendant");
      return reponse;
    });
    expect(await etats()).toEqual(["envoyee", "a_envoyer"]);
  });

  it("réglage éteint : refus, aucun appel", async () => {
    const id = await ajouter("une");
    await ecrireParametre("facecam.retours", false);
    const discuter = vi.fn<Discuter>();
    await expect(envoyerRemarques(VIDEO, [id], discuter)).rejects.toThrow("Pas encore possible");
    expect(discuter).not.toHaveBeenCalled();
  });

  it("les quatre actions rendent la liste à jour", async () => {
    const a = await actions.ajouterRemarqueAction(VIDEO, { versionId: "ver-r", dansMontageSec: 2, texte: "ici" });
    const id = a.ok ? a.donnees[0].id : "";
    expect(await actions.modifierRemarqueAction(VIDEO, id, "là")).toMatchObject({ ok: true, donnees: [{ texte: "là" }] });
    expect(await actions.retirerRemarqueAction(VIDEO, id)).toMatchObject({ ok: true, donnees: [] });
    const b = await actions.ajouterRemarqueAction(VIDEO, { versionId: "ver-r", dansMontageSec: 2, texte: "encore" });
    expect(await actions.envoyerRemarquesAction(VIDEO, [b.ok ? b.donnees[0].id : ""])).toMatchObject({ ok: true, donnees: { remarques: [{ etat: "envoyee" }] } });
  });
});
