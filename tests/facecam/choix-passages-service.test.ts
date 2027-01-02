/**
 * B-11b : le service qui règle plusieurs passages en UN montage, « remets ce passage » par le chat, et son action.
 * Dépôts en mémoire, moteur simulé, aucun réseau, texte inventé.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { basculerPassage, deposerJsonGz, trierPassages, vuePassagesAVerifier } = await import("@/services/monteur-facecam");
const { trierPassagesAction } = await import("@/app/(studio)/videos/actions-facecam");
const { appliquerOperations, lireReglagesMonteur } = await import("@/moteurs/montage-facecam/monteur/appliquer");
const { coupesActives } = await import("@/moteurs/montage-facecam/monteur/temps");
const { lireEntreesFacecam } = await import("@/domaine/facecam");

const MDP = "essai-choix-passages";
const VIDEO = "v-04";
const CLE_MOTS = "facecam/v-04/essai/mots.json.gz";
const MOTS = Array.from({ length: 20 }, (_, i) => ({ mot: `mot${i}`, debutSec: i, finSec: i + 0.5 }));

const coupe = (id: string, debutSec: number, niveau: "sur" | "doute" = "sur") => ({ id, type: "silence" as const, debutSec, finSec: debutSec + 0.4, ...(niveau === "doute" ? { niveau } : {}) });
const AUTO = [coupe("c1", 1.55), coupe("c2", 3.55)];
const DOUTES = [coupe("d1", 5.55, "doute"), coupe("d2", 7.55, "doute")];

const version = async (id: string) => (await depots().versions.obtenir(id))!;
const versions = async () => depots().versions.lister((v) => v.videoId === VIDEO);
const travaux = async () => depots().travaux.lister((t) => t.cibleId === VIDEO);
const etatDe = (entrees: Record<string, unknown>) => ({ facecam: lireEntreesFacecam(entrees), reglages: lireReglagesMonteur(entrees) });
const actives = async (versionId: string) => {
  const e = etatDe((await version(versionId)).commande.entrees ?? {});
  return coupesActives(e.facecam, e.reglages.coupesDemandees);
};

async function preparer(doutes = DOUTES) {
  const c = await construireCommande(VIDEO);
  const facecam = lireEntreesFacecam(c.entrees ?? {});
  c.entrees = { ...c.entrees, facecam: { ...facecam, transcriptionCle: CLE_MOTS, coupes: { auto: AUTO, retablies: [], doutes } } };
  const base = { id: "ver-b11b", videoId: VIDEO, numero: 90, statut: "prete" as const, choisie: true, commande: c, creeLe: new Date().toISOString(), majLe: new Date().toISOString() };
  await depots().versions.enregistrer(base as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: base.id, statut: "prete" });
  await deposerJsonGz(CLE_MOTS, MOTS);
  return base.id;
}

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

describe("B-11b · trierPassages", () => {
  it("cinq choix : une version, un travail ; un inconnu est refusé sans annuler les autres", async () => {
    await preparer();
    const n = [(await versions()).length, (await travaux()).length];
    const r = await trierPassages(VIDEO, [
      { id: "c1", choix: "garder" },
      { id: "c2", choix: "decaler", debutSec: 3.6, finSec: 3.9 },
      { id: "d1", choix: "couper" },
      { id: "d2", choix: "garder" },
      { id: "x", choix: "couper" },
    ]);
    expect([(await versions()).length, (await travaux()).length]).toEqual([n[0] + 1, n[1] + 1]);
    expect(r.refus).toEqual([{ id: "x", message: "Ce passage n'existe plus." }]);
    expect(await actives(r.versionId!)).toEqual([
      { debutSec: 3.6, finSec: 3.9 },
      { debutSec: 5.55, finSec: 5.95 },
    ]);
    expect(r.passages.find((p) => p.id === "c2")?.etat).toBe("decale");
    const consignes = (await depots().retouches.lister((x) => x.videoId === VIDEO)).map((x) => JSON.stringify(x)).join(" ");
    expect(consignes).toContain("4 passages réglés : 1 coupé, 2 gardés, 1 décalé (");
  });

  it("le même lot deux fois : un travail ; deux lots de même compte : deux", async () => {
    await preparer();
    const a = await trierPassages(VIDEO, [{ id: "c1", choix: "garder" }]);
    const b = await trierPassages(VIDEO, [{ id: "c1", choix: "garder" }]);
    expect(b.travailId === a.travailId || b.travailId === null).toBe(true);
    const c = await trierPassages(VIDEO, [{ id: "c2", choix: "garder" }]);
    expect(c.travailId).not.toBe(a.travailId);
  });

  it("un doute seulement gardé : aucune version, le choix est écrit", async () => {
    const id = await preparer();
    const n = (await versions()).length;
    const r = await trierPassages(VIDEO, [{ id: "d1", choix: "garder" }]);
    expect(r.travailId).toBeNull();
    expect((await versions()).length).toBe(n);
    expect(lireEntreesFacecam((await version(id)).commande.entrees ?? {}).coupes.retablies).toEqual(["d1"]);
    expect(r.passages.find((p) => p.id === "d1")?.etat).toBe("garde");
  });

  it("liste vide, trop longue, version d'une autre vidéo, vidéo absente, session absente : rien n'est écrit", async () => {
    const id = await preparer();
    const avant = JSON.stringify([await versions(), await travaux()]);
    await expect(trierPassages(VIDEO, [])).rejects.toThrow();
    await expect(trierPassages(VIDEO, Array.from({ length: 61 }, () => ({ id: "c1", choix: "garder" as const })))).rejects.toThrow();
    await expect(trierPassages(VIDEO, [{ id: "c1", choix: "garder" }], { versionId: "ailleurs" })).rejects.toThrow("La vidéo a changé");
    await expect(trierPassages("v-absente", [{ id: "c1", choix: "garder" }])).rejects.toThrow();
    reinitialiserRequete();
    await expect(trierPassages(VIDEO, [{ id: "c1", choix: "garder" }], { versionId: id })).rejects.toThrow();
    expect(JSON.stringify([await versions(), await travaux()])).toBe(avant);
  });

  it("l'action refuse n'importe quoi, et sinon rend le même objet", async () => {
    await preparer();
    const n = (await versions()).length;
    for (const faux of [null, "x", [{ id: "c1" }], [{ id: "c1", choix: "decaler", debutSec: "1", finSec: 2 }]]) {
      expect((await trierPassagesAction(VIDEO, faux as never)).ok).toBe(false);
    }
    expect((await versions()).length).toBe(n);
    const r = await trierPassagesAction(VIDEO, [{ id: "c1", choix: "garder" }]);
    expect(r).toMatchObject({ ok: true, donnees: { refus: [] } });
  });
});

describe("B-11b · remettre un passage décalé", () => {
  async function decale() {
    await preparer();
    const r = await trierPassages(VIDEO, [{ id: "c2", choix: "decaler", debutSec: 3.6, finSec: 3.9 }]);
    return { versionId: r.versionId!, travailId: r.travailId! };
  }

  it("par le chat (`retablir`) : plus aucune coupe à cet endroit", async () => {
    const { versionId } = await decale();
    const etat = etatDe((await version(versionId)).commande.entrees ?? {});
    const r = appliquerOperations(etat, [{ type: "retablir", coupeId: "c2" }] as never, { mots: MOTS, dureePriseSec: 20, consigneId: "k", nouvelId: (p: string) => `${p}-1` } as never);
    expect(coupesActives(r.etat.facecam, r.etat.reglages.coupesDemandees)).toEqual([{ debutSec: AUTO[0].debutSec, finSec: AUTO[0].finSec }]);
  });

  it("par la feuille « Coupes » : la demande liée s'en va ; « retirer » la recoupe", async () => {
    await decale();
    const r = await basculerPassage(VIDEO, "c2", true);
    const t = (await depots().travaux.obtenir(r.travailId))!;
    expect(await actives(t.versionId!)).toEqual([{ debutSec: AUTO[0].debutSec, finSec: AUTO[0].finSec }]);
  });

  const MAIN = [{ debutSec: AUTO[0].debutSec, finSec: AUTO[0].finSec }, { debutSec: 3.6, finSec: 3.9 }];
  const apres = async (travailId: string) => actives((await depots().travaux.obtenir(travailId))!.versionId!);

  /** La version d'un travail devient la version choisie, comme une fois fabriquée. */
  const choisir = (versionId: string) => depots().videos.modifier(VIDEO, { versionChoisieId: versionId });

  it("« Rétablir » puis « Retirer » : les bornes faites à la main reviennent", async () => {
    await choisir((await decale()).versionId);
    const retabli = await basculerPassage(VIDEO, "c2", true);
    await choisir((await depots().travaux.obtenir(retabli.travailId))!.versionId!);
    const r = await basculerPassage(VIDEO, "c2", false);
    expect(await apres(r.travailId)).toEqual(MAIN);
  });

  it("rétabli par le chat puis « Retirer » : de même", async () => {
    const { versionId } = await decale();
    const v = await version(versionId);
    const op = appliquerOperations(etatDe(v.commande.entrees ?? {}), [{ type: "retablir", coupeId: "c2" }] as never, { mots: MOTS, dureePriseSec: 20, consigneId: "k", nouvelId: (p: string) => `${p}-1` } as never);
    await depots().versions.modifier(versionId, { commande: { ...v.commande, entrees: { ...v.commande.entrees, facecam: op.etat.facecam, facecamMonteur: op.etat.reglages } } });
    await depots().videos.modifier(VIDEO, { versionChoisieId: versionId });
    const r = await basculerPassage(VIDEO, "c2", false);
    expect(await apres(r.travailId)).toEqual(MAIN);
  });

  it("par la liste « À vérifier », un doute décalé : garder puis couper rend les bornes faites à la main", async () => {
    await preparer();
    await trierPassages(VIDEO, [{ id: "d1", choix: "decaler", debutSec: 5.6, finSec: 5.9 }]);
    await trierPassages(VIDEO, [{ id: "d1", choix: "garder" }]);
    const r = await trierPassages(VIDEO, [{ id: "d1", choix: "couper" }]);
    expect(await actives(r.versionId!)).toEqual([AUTO[0], AUTO[1], { debutSec: 5.6, finSec: 5.9 }].map(({ debutSec, finSec }) => ({ debutSec, finSec })));
  });

  it("jamais touché à la main : les réglages rangés restent ceux d'avant", async () => {
    await preparer([]);
    await basculerPassage(VIDEO, "c2", true);
    const v = (await versions()).at(-1)!;
    expect(v.commande.entrees?.facecamMonteur).not.toHaveProperty("demandesMisesDeCote");
  });

  it("la liste à vérifier : absente sans doute, présente avec ; la coupe décalée est dite non rétablie", async () => {
    await preparer([]);
    expect(await vuePassagesAVerifier(VIDEO)).toBeNull();
    reinitialiserDepots();
    await auth.seConnecter(MDP, false);
    await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
    const { versionId } = await decale();
    await depots().videos.modifier(VIDEO, { versionChoisieId: versionId });
    const v = (await vuePassagesAVerifier(VIDEO))!;
    expect(v.versionId).toBe(versionId);
    expect(v.decalees).toEqual(["c2"]);
    expect(v.passages.map((p) => p.id)).toContain("d1");
  });
});

describe("RELECTURE-92 · la durée de la prise", () => {
  it("la coupe « fin » qui dépasse le dernier mot se décale : la prise va jusqu'au bout des coupes", async () => {
    await preparer();
    const v = await version("ver-b11b");
    const e = etatDe(v.commande.entrees ?? {}).facecam;
    await depots().versions.modifier(v.id, { commande: { ...v.commande, entrees: { ...v.commande.entrees, facecam: { ...e, coupes: { ...e.coupes, auto: [...AUTO, { id: "fin", type: "silence", debutSec: 19.8, finSec: 25 }] } } } } });
    const r = await trierPassages(VIDEO, [{ id: "fin", choix: "decaler", debutSec: 20, finSec: 25 }]);
    expect(r.refus).toEqual([]);
  });
});
