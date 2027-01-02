/** A-11c : la demande « recalculer les coupes » (service). Dépôts mémoire, aucun réseau. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { depots } from "@/services/_commun";
import { recalculerCoupes } from "@/services/recalcul-coupes-facecam";

const allume = vi.hoisted(() => ({ valeur: false }));
vi.mock("@/services/auth", async (importOriginal) => ({ ...(await importOriginal<object>()), exigerSession: async () => {} }));
vi.mock("@/services/reglages-facecam", () => ({ lireReglageFacecam: async () => allume.valeur }));

const HORODATAGE = { creeLe: "2027-01-01T00:00:00.000Z", modifieLe: "2027-01-01T00:00:00.000Z" };
let n = 0;

async function video(plus: Record<string, unknown> = {}, styles: Record<string, unknown> = { lut: null }) {
  const id = `vid-a11c-${++n}`;
  await depots().videos.enregistrer({ id, titre: "Essai", formatId: "facecam", estDemo: true, statut: "prete", ratios: ["9:16"], versionChoisieId: `${id}-v1`, ...HORODATAGE, ...plus } as never);
  await depots().versions.enregistrer({ id: `${id}-v1`, videoId: id, numero: 1, statut: "prete", choisie: true, commande: { videoId: id, formatId: "facecam", moteurId: "montage-facecam", ratios: ["9:16"], dureeCibleSec: 60, plans: [], entrees: {}, styles, briques: {}, reglages: {} }, ...HORODATAGE } as never);
  return id;
}

const nouvelleCommande = async (videoId: string) => (await depots().versions.lister((v) => v.videoId === videoId && v.id !== `${videoId}-v1`)).map((v) => v.commande!);

beforeEach(() => void (allume.valeur = true));

describe("A-11c · recalculerCoupes", () => {
  it("réglage éteint : refus clair, rien n'est créé", async () => {
    allume.valeur = false;
    const id = await video();
    await expect(recalculerCoupes(id, "serre")).rejects.toMatchObject({ message: "Cette vidéo garde ses coupes pour le moment." });
    expect(await nouvelleCommande(id)).toEqual([]);
  });

  it("vidéo absente, à la corbeille ou d'un autre format : introuvable", async () => {
    for (const id of ["vid-absente", await video({ corbeilleLe: HORODATAGE.creeLe }), await video({ formatId: "avocat" })]) {
      await expect(recalculerCoupes(id, "serre")).rejects.toMatchObject({ code: "INTROUVABLE" });
    }
  });

  it("la nouvelle version ne change que le rythme de son style figé", async () => {
    const figé = { ...structuredClone(STYLE_NEUTRE), numero: 3 };
    const id = await video({}, { lut: null, styleVerrouille: figé, styleOrigine: { "coupes.aligneur": "style" } });
    const r = await recalculerCoupes(id, "pose");
    expect(r.travailId).toBeTruthy();
    const [commande] = await nouvelleCommande(id);
    expect(commande.styles.styleVerrouille).toEqual({ ...figé, coupes: { ...figé.coupes, rythmeCoupes: "pose" } });
    expect(commande.styles.styleOrigine).toEqual({ "coupes.aligneur": "style", "coupes.rythmeCoupes": "video" });
    expect((await depots().versions.obtenir(`${id}-v1`))!.commande!.styles.styleVerrouille!.coupes.rythmeCoupes).toBe("actuel");
  });

  it("ancienne vidéo sans style : le style neutre avec le rythme demandé", async () => {
    const id = await video();
    await recalculerCoupes(id, "serre");
    expect((await nouvelleCommande(id))[0].styles.styleVerrouille).toEqual({ ...STYLE_NEUTRE, coupes: { ...STYLE_NEUTRE.coupes, rythmeCoupes: "serre" } });
  });

  it("deux clics : un travail ; deux rythmes : deux travaux", async () => {
    const id = await video();
    const a = await recalculerCoupes(id, "serre");
    expect(await recalculerCoupes(id, "serre")).toEqual(a);
    expect((await recalculerCoupes(id, "naturel")).travailId).not.toBe(a.travailId);
  });
});
