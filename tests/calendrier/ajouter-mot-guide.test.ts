/** TC2 : le mot à commenter et son guide se choisissent à l'ajout et se gardent sur le créneau (champ en plus). Aucun appel réel. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
vi.mock("@/app/(studio)/calendrier/charger-comptes", () => ({ comptesParReseau: async () => ({}) }));
const site = vi.hoisted(() => ({ catalogue: null as unknown }));
vi.mock("@/services/cibles-site", () => ({ lireCiblesSite: async () => (site.catalogue ? { catalogue: site.catalogue, liaisons: [], luLe: 0, ignores: 0, depuisCopie: false } : null) }));
import { reinitialiserDepots } from "@/donnees/memoire";
import { ajouterEntree, type SaisieEntree } from "@/app/(studio)/calendrier/actions/ajouter";

let d: ReturnType<typeof reinitialiserDepots>;
beforeEach(() => {
  d = reinitialiserDepots();
  vi.useFakeTimers({ now: new Date("2026-11-20T10:00:00Z") });
  site.catalogue = [
    { code: "guide-a", type: "guide", titre: "Guide A", actif: true, test: false },
    { code: "guide-off", type: "guide", titre: "Guide éteint", actif: false, test: false },
  ];
});
const texte = (t: string, premierCommentaire = "") => ({ texte: t, premierCommentaire });
const saisie = (cle: string, p: Partial<SaisieEntree> & { reseau?: SaisieEntree["reseau"] } = {}): SaisieEntree => {
  const reseau = p.reseau ?? "facebook";
  return { jour: "2026-12-03", compteCible: "compte-studio", reseau, videoId: "v1", cle, textes: { [reseau]: texte("Écrivez GUIDE pour le recevoir") }, mot: { mot: "GUIDE", guideId: "guide-a" }, ...p } as SaisieEntree;
};
const aucun = async () => expect(await d.creneauxEditoriaux.lister()).toHaveLength(0);

describe("ajouterEntree : mot + guide", () => {
  it("mot présent dans la légende + guide actif : motsParReseau écrit sur le créneau", async () => {
    const r = await ajouterEntree(saisie("m1"));
    expect(r.ok).toBe(true);
    const [c] = await d.creneauxEditoriaux.lister();
    expect((c as { motsParReseau?: unknown }).motsParReseau).toEqual({ facebook: { mot: "GUIDE", guideId: "guide-a" } });
  });
  it("Instagram accepté aussi", async () => {
    expect((await ajouterEntree(saisie("m2", { reseau: "instagram" }))).ok).toBe(true);
  });
  it("mot absent de la légende : refus exact, 0 écriture", async () => {
    const r = await ajouterEntree(saisie("m3", { textes: { facebook: texte("Un texte sans le mot") } }));
    expect(r).toEqual({ ok: false, message: "Le mot doit apparaître dans la légende de la publication. Ajoutez-le au texte, puis enregistrez le mot." });
    await aucun();
  });
  it("« commentez » dans la légende ou le premier commentaire : refus, 0 écriture", async () => {
    const a = await ajouterEntree(saisie("m4", { textes: { facebook: texte("Commentez GUIDE pour le recevoir") } }));
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.message).toMatch(/comment/);
    const b = await ajouterEntree(saisie("m5", { textes: { facebook: texte("Écrivez GUIDE", "Commentez maintenant") } }));
    expect(b.ok).toBe(false);
    await aucun();
  });
  it("guide inconnu, guide inactif, catalogue illisible : refus, 0 écriture", async () => {
    expect((await ajouterEntree(saisie("m6", { mot: { mot: "GUIDE", guideId: "guide-zzz" } }))).ok).toBe(false);
    expect((await ajouterEntree(saisie("m7", { mot: { mot: "GUIDE", guideId: "guide-off" } }))).ok).toBe(false);
    site.catalogue = null;
    expect((await ajouterEntree(saisie("m8"))).ok).toBe(false);
    await aucun();
  });
  it("LinkedIn / TikTok : refus « Facebook ou Instagram », 0 écriture", async () => {
    for (const [i, reseau] of (["linkedin", "tiktok"] as const).entries()) {
      const r = await ajouterEntree(saisie(`m9${i}`, { reseau }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/Facebook ou Instagram/);
    }
    await aucun();
  });
  it("une story ne porte pas de mot : refus, 0 écriture", async () => {
    const r = await ajouterEntree(saisie("m10", { format: "story", fichierIds: ["f1"] }));
    expect(r.ok).toBe(false);
    await aucun();
  });
  it("sans mot : rien ne change (aucun motsParReseau)", async () => {
    const sans: SaisieEntree = { ...saisie("m11"), mot: undefined };
    expect((await ajouterEntree(sans)).ok).toBe(true);
    expect((await d.creneauxEditoriaux.lister())[0]).not.toHaveProperty("motsParReseau");
  });
  it("« Programmer » avec un mot : refus serveur tant que la réponse automatique n'existe pas, 0 écriture", async () => {
    const r = await ajouterEntree(saisie("m12", { programmer: true }));
    expect(r).toEqual({ ok: false, message: "Le mot à commenter n'est pas encore relié à la réponse automatique : choisissez « Garder en proposé », ou retirez le mot pour programmer." });
    await aucun();
  });
});
