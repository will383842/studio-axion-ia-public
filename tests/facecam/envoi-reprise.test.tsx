/**
 * D-18 : une réception qui échoue APRÈS l'envoi ne fait jamais renvoyer le fichier. La trace
 * `studio.facecam.recue:<varianteId>` permet à « Reprendre » de refaire la réception seule, même après rechargement.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { faux, monter, stockage, texte } from "./aide-envoi";

const CLE = "studio.facecam.recue:var-1";
let local = stockage();

beforeEach(() => {
  local = stockage();
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("window", new EventTarget());
  faux.envoyerFichier.mockReset().mockResolvedValue({ fichierId: "f-1" });
  faux.recevoir.mockReset().mockResolvedValue({ ok: true, donnees: { videoId: "vid-1" } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("reprise après l'envoi", () => {
  it("tout va bien : un envoi, une réception, aucune trace gardée", async () => {
    await monter().choisir();
    expect(faux.envoyerFichier).toHaveBeenCalledTimes(1);
    expect(faux.recevoir).toHaveBeenCalledWith("var-1", "f-1", 0, "");
    expect(local.m.has(CLE)).toBe(false);
  });

  it("réception coupée : « Reprendre » refait la réception seule", async () => {
    faux.recevoir.mockRejectedValueOnce(new Error("Failed to fetch"));
    const m = monter();
    await m.choisir();
    expect(JSON.parse(local.m.get(CLE)!).fichierId).toBe("f-1");
    await m.toucher("Reprendre");
    expect(faux.envoyerFichier).toHaveBeenCalledTimes(1);
    expect(faux.recevoir).toHaveBeenCalledTimes(2);
    expect(local.m.has(CLE)).toBe(false);
  });

  it("depuis le Drive, réception coupée : la même reprise", async () => {
    faux.recevoir.mockRejectedValueOnce(new Error("Failed to fetch"));
    const m = monter();
    await m.depuisDrive();
    await m.toucher("Reprendre");
    expect(faux.recevoir.mock.calls[1]![1]).toBe("f-drive");
    expect(faux.envoyerFichier).not.toHaveBeenCalled();
  });

  it("page rechargée : écran en pause à 100 %, la réception seule", async () => {
    local.setItem(CLE, JSON.stringify({ fichierId: "f-9", dureeSec: 31, demande: "un générique", le: new Date().toISOString() }));
    const m = monter();
    m.rendre();
    const arbre = await m.apres();
    expect(texte(arbre)).toContain("Envoi en pause à 100 %");
    expect(texte(arbre)).toContain("Votre vidéo est déjà arrivée. Touchez Reprendre pour lancer le montage.");
    expect(texte(arbre)).not.toContain("reprendra où il s'est arrêté");
    await m.toucher("Reprendre");
    expect(faux.recevoir).toHaveBeenCalledWith("var-1", "f-9", 31, "un générique");
    expect(faux.envoyerFichier).not.toHaveBeenCalled();
  });

  it("trace de plus de 7 jours : effacée, écran habituel", async () => {
    local.setItem(CLE, JSON.stringify({ fichierId: "f-9", dureeSec: 31, demande: "", le: new Date(Date.now() - 8 * 86_400_000).toISOString() }));
    const m = monter();
    m.rendre();
    expect(texte(await m.apres())).toContain("Choisir ma vidéo");
    expect(local.m.has(CLE)).toBe(false);
  });

  it("un autre fichier choisi efface la trace : la nouvelle vidéo part", async () => {
    faux.recevoir.mockResolvedValueOnce({ ok: false, message: "Refusé." });
    const m = monter();
    await m.choisir();
    expect(local.m.has(CLE)).toBe(true);
    faux.envoyerFichier.mockResolvedValue({ fichierId: "f-2" });
    await m.choisir();
    expect(faux.envoyerFichier).toHaveBeenCalledTimes(2);
    expect(faux.recevoir.mock.calls[1]![1]).toBe("f-2");
  });

  it("session expirée : un lien « Me reconnecter » dans un nouvel onglet", async () => {
    vi.stubGlobal("location", { pathname: "/envoyer/var-1", search: "" });
    faux.envoyerFichier.mockRejectedValueOnce(new Error("Votre session a expiré : reconnectez-vous, puis « Reprendre l'envoi »."));
    const arbre = await monter().choisir();
    expect(texte(arbre)).toContain("Me reconnecter");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const page = renderToStaticMarkup(arbre as never);
    expect(page).toContain('href="/connexion?suite=%2Fenvoyer%2Fvar-1"');
    expect(page).toContain('target="_blank"');
  });
});

describe("choix faits avant l'envoi (D-20a)", () => {
  it("fournis par l'écran : ils partent avec la réception", async () => {
    await monter({}, { reglages: () => ({ retouche: "soigne" }) }).choisir();
    expect(faux.recevoir).toHaveBeenCalledWith("var-1", "f-1", 0, "", { retouche: "soigne" });
  });
  it("aucun choix : le même appel qu'avant", async () => {
    await monter({}, { reglages: () => undefined }).choisir();
    expect(faux.recevoir.mock.calls[0]).toHaveLength(4);
  });
});
