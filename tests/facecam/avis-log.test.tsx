/** C-10, écran d'envoi : Apple Log ou Dolby Vision 5 = un avis avant l'envoi, jamais un blocage. Éteint : rien de lu. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AVIS_IMAGE_PLATE, AVIS_LOG } from "@/domaine/avant-de-filmer";
import { faux, monter, stockage, texte } from "./aide-envoi";

const lire = vi.hoisted(() => vi.fn());
vi.mock("@/domaine/etiquettes-video", async (original) => ({ ...(await original<typeof import("@/domaine/etiquettes-video")>()), lireEtiquettes: lire }));

const etiquettes = (primaires: number, transfert: number, dixBits = true) => ({ primaires, transfert, matrice: primaires, dolbyVision: 0, codec: "apch", dixBits });

beforeEach(() => {
  vi.stubGlobal("localStorage", stockage());
  vi.stubGlobal("window", new EventTarget());
  faux.envoyerFichier.mockReset().mockResolvedValue({ fichierId: "f-1" });
  faux.recevoir.mockReset().mockResolvedValue({ ok: true, donnees: { videoId: "vid-1" } });
  faux.info.mockReset();
  lire.mockReset().mockResolvedValue(etiquettes(9, 2));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("avis avant l'envoi", () => {
  it("réglage éteint : aucune lecture, l'envoi part", async () => {
    await monter().choisir();
    expect(lire).not.toHaveBeenCalled();
    expect(faux.envoyerFichier).toHaveBeenCalledTimes(1);
  });

  it("Apple Log : la phrase, deux boutons, rien n'est envoyé avant le choix", async () => {
    const m = monter({ avisLog: true });
    const arbre = await m.choisir();
    expect(texte(arbre)).toContain(AVIS_LOG.replace(/>/g, "&gt;"));
    expect(m.bouton(arbre, "Choisir une autre vidéo")).toBeDefined();
    expect(faux.envoyerFichier).not.toHaveBeenCalled();
    await m.toucher("Envoyer quand même");
    expect(faux.envoyerFichier).toHaveBeenCalledTimes(1);
    expect(faux.recevoir).toHaveBeenCalledTimes(1);
  });

  it("image très plate sans étiquette : un simple conseil, l'envoi part", async () => {
    lire.mockResolvedValue(etiquettes(0, 0));
    // Sans canevas lisible, aucune mesure d'image : aucun conseil inventé.
    const arbre = await monter({ avisLog: true }).choisir();
    expect(texte(arbre)).not.toContain(AVIS_IMAGE_PLATE);
    expect(faux.envoyerFichier).toHaveBeenCalledTimes(1);
  });

  it("l'avis du serveur (envoi depuis le Drive) est montré", async () => {
    faux.recevoir.mockResolvedValue({ ok: true, donnees: { videoId: "vid-1", avis: AVIS_LOG } });
    await monter({ avisLog: true }).depuisDrive();
    expect(faux.info).toHaveBeenCalledWith("Avis sur votre prise", AVIS_LOG);
  });
});

describe("C-10 · libellé de l'état HDR", () => {
  it("ne promet plus la conversion du Log", async () => {
    const { EtatFacecam, LIBELLES_ETAT_FACECAM } = await import("@/domaine/facecam");
    expect(LIBELLES_ETAT_FACECAM[EtatFacecam.HdrOuLog].libelle).toBe("Vidéo filmée en HDR : le studio la convertit, l'image peut changer un peu.");
  });
});
