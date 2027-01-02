/** Fiche X-25b : les actions des images d'internet. Service et rafraîchissement doublés. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const vue = [{ id: "pexels-1", etat: "en-attente" }];
const service = {
  chercherImages: vi.fn(async () => ({ etat: "controle", images: [{ id: "pexels-1", cle: "facecam/x/internet/secret.jpg" }] })),
  repondreImage: vi.fn(async () => ({ id: "pexels-1" })),
  vueImages: vi.fn(async () => vue),
};
vi.mock("@/services/images-internet", () => service);
const poser = vi.fn<() => Promise<string | undefined>>(async () => undefined);
vi.mock("@/services/pose-image-facecam", () => ({ poserImage: poser }));
const rafraichir = vi.fn();
vi.mock("@/app/(studio)/face-camera/rafraichir", () => ({ rafraichirFaceCamera: rafraichir }));
let ouverte = true;
vi.mock("@/fournisseurs/illustration/images-libres", () => ({ BANQUES_IMAGES: ["pexels"], banqueOuverte: () => ouverte }));

const actions = await import("@/app/(studio)/face-camera/actions-images");
const { ErreurStudio } = await import("@/services/_commun");

beforeEach(() => {
  vi.clearAllMocks();
  ouverte = true;
});

describe("X-25b · les actions", () => {
  it("chercher : la liste à jour, sans clé de stockage, puis l'écran rafraîchi", async () => {
    const r = await actions.chercherImagesAction("v", "bureau");
    expect(r).toEqual({ ok: true, donnees: { etat: "controle", images: vue } });
    expect(service.chercherImages).toHaveBeenCalledWith("v", "bureau");
    expect(rafraichir).toHaveBeenCalledWith("v");
    expect(JSON.stringify(r)).not.toContain("secret");
  });

  it("banques fermées : la recherche passe par le service (ses refus restent), et c'est dit", async () => {
    ouverte = false;
    expect(await actions.chercherImagesAction("v", "bureau")).toEqual({ ok: true, donnees: { etat: "ferme", images: vue } });
  });

  it("répondre et relire rendent la liste", async () => {
    expect(await actions.repondreImageAction("v", "pexels-1", "oui", 4)).toEqual({ ok: true, donnees: vue });
    expect(service.repondreImage).toHaveBeenCalledWith("v", "pexels-1", "oui");
    expect(await actions.imagesDeLaVideoAction("v")).toEqual({ ok: true, donnees: vue });
  });

  it("un oui pose l'image à l'instant du lecteur, un non ne pose rien", async () => {
    poser.mockResolvedValueOnce("Je la mets à 0:04.");
    expect(await actions.repondreImageAction("v", "pexels-1", "oui", 4)).toMatchObject({ ok: true, phrase: "Je la mets à 0:04." });
    expect(poser).toHaveBeenCalledWith("v", "pexels-1", 4);
    poser.mockClear();
    await actions.repondreImageAction("v", "pexels-1", "non", 4);
    expect(poser).not.toHaveBeenCalled();
  });

  it("une pose en panne ne perd pas le oui", async () => {
    poser.mockRejectedValueOnce(new Error("panne"));
    expect(await actions.repondreImageAction("v", "pexels-1", "oui", 4)).toMatchObject({ ok: true, donnees: vue, phrase: "Notée. Elle n'est pas encore dans la vidéo." });
  });

  it("un refus du service devient une phrase, sans rafraîchir", async () => {
    service.repondreImage.mockRejectedValueOnce(new ErreurStudio("IMAGE_INDISPONIBLE", "Cette image n'attend pas de réponse."));
    expect(await actions.repondreImageAction("v", "autre-video", "oui")).toMatchObject({ ok: false, message: "Cette image n'attend pas de réponse." });
    expect(rafraichir).not.toHaveBeenCalled();
  });
});
