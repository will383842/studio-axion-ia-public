/** X-14 : les pages renvoient à l'écran unique, réglage allumé seulement, sans boucle. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ecrireParametre } from "@/services/_commun";

const monde = vi.hoisted(() => ({ statut: "en_file", variante: true }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => {
    throw new Error(`RENVOI ${u}`);
  },
  notFound: () => {
    throw new Error("INTROUVABLE");
  },
}));
vi.mock("@/services/auth", () => ({ exigerSession: async () => undefined }));
vi.mock("@/services/videos", async (o) => ({
  ...(await o<typeof import("@/services/videos")>()),
  obtenirVideo: async () => ({ video: { id: "v1", formatId: "facecam", statut: monde.statut } }),
}));
vi.mock("@/services/envoi-facecam", async (o) => ({
  ...(await o<typeof import("@/services/envoi-facecam")>()),
  vueEnvoiFacecam: async () => (monde.variante ? { varianteId: "x", titre: "T" } : null),
}));

const { default: Nouvelle } = await import("@/app/(studio)/nouvelle/[format]/page");
const { default: Envoyer } = await import("@/app/(studio)/envoyer/[varianteId]/page");
const { default: Fiche } = await import("@/app/(studio)/videos/[id]/page");

/** L'adresse du renvoi, ou « aucun » quand la page continue (quoi qu'il arrive ensuite). */
async function renvoi(page: () => Promise<unknown>): Promise<string> {
  try {
    await page();
  } catch (e) {
    const m = (e as Error).message;
    if (m.startsWith("RENVOI ")) return m.slice(7);
    if (m === "INTROUVABLE") return m;
  }
  return "aucun";
}
const nouvelle = (sp: Record<string, string>) => renvoi(() => Nouvelle({ params: Promise.resolve({ format: "facecam" }), searchParams: Promise.resolve(sp) }));
const envoyer = () => renvoi(() => Envoyer({ params: Promise.resolve({ varianteId: "x" }) }));
const fiche = (sp: Record<string, string> = {}) => renvoi(() => Fiche({ params: Promise.resolve({ id: "v1" }), searchParams: Promise.resolve(sp) }));

beforeEach(() => {
  monde.statut = "en_file";
  monde.variante = true;
});

describe("réglage allumé", () => {
  beforeEach(async () => ecrireParametre("facecam.ecranUnique", true));

  it("« Nouvelle vidéo », l'envoi et la fiche d'une vidéo pas finie mènent à l'écran unique", async () => {
    expect(await nouvelle({})).toBe("/face-camera");
    expect(await nouvelle({ variante: "x" })).toBe("/face-camera?variante=x");
    expect(await envoyer()).toBe("/face-camera?variante=x&etape=envoi");
    expect(await fiche()).toBe("/face-camera/v1");
  });

  it("variante introuvable : la page introuvable d'aujourd'hui", async () => {
    monde.variante = false;
    expect(await envoyer()).toBe("INTROUVABLE");
  });

  it("aucune boucle : une vidéo finie garde sa fiche, et `?fiche=1` la garde ouverte", async () => {
    monde.statut = "prete";
    expect(await fiche()).toBe("aucun");
    monde.statut = "echec";
    expect(await fiche({ fiche: "1" })).toBe("aucun");
  });
});

describe("réglage éteint", () => {
  beforeEach(async () => ecrireParametre("facecam.ecranUnique", false));

  it("aucun renvoi", async () => {
    expect(await nouvelle({ variante: "x" })).toBe("aucun");
    expect(await envoyer()).toBe("aucun");
    expect(await fiche()).toBe("aucun");
  });
});
