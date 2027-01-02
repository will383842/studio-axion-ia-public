/** C-13, écran d'envoi : réglage allumé, un fichier réduit n'est plus un refus ; éteint, l'écran d'aujourd'hui. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { faux, monter, stockage, texte } from "./aide-envoi";

/** Une vidéo 640 × 360 de 30 s : « réduite » pour le contrôle avant envoi. */
function video() {
  const v = { videoWidth: 640, videoHeight: 360, duration: 30, onloadedmetadata: null as null | (() => void), onseeked: null as null | (() => void), onerror: null };
  Object.defineProperty(v, "src", { set: () => queueMicrotask(() => v.onloadedmetadata?.()) });
  Object.defineProperty(v, "currentTime", { set: () => queueMicrotask(() => v.onseeked?.()) });
  return v;
}

beforeEach(() => {
  vi.stubGlobal("localStorage", stockage());
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible", createElement: (nom: string) => (nom === "video" ? video() : { getContext: () => null }) }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:essai");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
  faux.envoyerFichier.mockReset().mockResolvedValue({ fichierId: "f-1" });
  faux.recevoir.mockReset().mockResolvedValue({ ok: true, donnees: { videoId: "vid-1" } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fichier réduit", () => {
  it("réglage éteint : refus, sans « Continuer quand même »", async () => {
    const m = monter();
    const arbre = await m.choisir();
    expect(texte(arbre)).toContain("Enregistrer dans Fichiers");
    expect(m.bouton(arbre, "Continuer quand même")).toBeUndefined();
    expect(faux.envoyerFichier).not.toHaveBeenCalled();
  });

  it("réglage allumé : le message reste, « Continuer quand même » envoie le fichier gardé, une fois", async () => {
    const m = monter({ avisPrise: true });
    const arbre = await m.choisir();
    expect(texte(arbre)).toContain("Enregistrer dans Fichiers");
    expect(faux.envoyerFichier).not.toHaveBeenCalled();
    await m.toucher("Continuer quand même");
    expect(faux.envoyerFichier).toHaveBeenCalledTimes(1);
    expect(faux.recevoir).toHaveBeenCalledWith("var-1", "f-1", 30, "");
  });
});
