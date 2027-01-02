/** D-13 : le service des captures, sur les dépôts en mémoire et le stockage simulé observé. Aucune vraie capture. */
import { hash } from "@node-rs/argon2";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");
const service = await import("@/services/captures-facecam");
const { planifierSuppression } = await import("@/services/suppression-video");
const { stockageSimulation } = await import("@/fournisseurs/simulation/autres");
import type { Fichier, VarianteReseau, Video } from "@/domaine/types";

const MDP = "essai-captures-123";
const H = { creeLe: "2026-10-01T00:00:00.000Z", modifieLe: "2026-10-01T00:00:00.000Z" };
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const Mo = 1024 * 1024;
const stockage = stockageSimulation as typeof stockageSimulation & { lireDebut?: (cle: string, n: number) => Promise<Uint8Array>; supprimer?: (cle: string) => Promise<void> };
let debut: number[] = PNG;
let effaces: string[] = [];

beforeAll(async () => {
  process.env.SESSION_SECRET = "s".repeat(48);
  const empreinte = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(empreinte).toString("base64");
});

const variante = (id: string, x: Partial<VarianteReseau> = {}) => depots().variantes.enregistrer({ id, formatId: "facecam", ...H, ...x } as unknown as VarianteReseau);
const fichier = async (id: string, x: Partial<Fichier> = {}, sous = "var-1") =>
  depots().fichiers.enregistrer({ id, cleStockage: `studio/dev/element/${sous}/${id}.png`, nom: "capture-1.png", mime: "image/png", taille: 1000, origine: "depot", statut: "pret", ...H, ...x });
const demande = (fichierId: string, x: object = {}) => ({ fichierId, nom: "Capture 1", phrase: "mon tableau de bord", rienACacher: false, zonesCachees: 2, ...x });
const ajouter = async (id: string, x: object = {}) => {
  await fichier(id);
  return service.ajouterCapture("var-1", demande(id, x));
};
const video = async (id = "vid-1") => depots().videos.enregistrer({ id, formatId: "facecam", entrees: { origine: "tournage" }, ...H } as unknown as Video);

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  vi.restoreAllMocks();
  await auth.seConnecter(MDP, false);
  await ecrireParametre("facecam.captures", true);
  await variante("var-1");
  debut = PNG;
  effaces = [];
  stockage.lireDebut = async () => Uint8Array.from(debut);
  stockage.supprimer = async (cle) => void effaces.push(cle);
});

describe("D-13 · ajouter", () => {
  it("la capture validée attend sous la version, et n'entre pas dans la bibliothèque", async () => {
    const avant = (await depots().elements.lister()).length;
    const r = await ajouter("f1");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ fichierId: "f1", zonesCachees: 2, phrase: "mon tableau de bord" });
    expect(await service.listerCaptures("var-1")).toEqual(r);
    expect((await depots().elements.lister()).length).toBe(avant);
    expect(effaces).toEqual([]);
  });

  it("ni zone ni « Rien à cacher » : refusée et effacée", async () => {
    await expect(ajouter("f1", { zonesCachees: 0 })).rejects.toThrow(/Rien à cacher/);
    expect(effaces).toEqual(["studio/dev/element/var-1/f1.png"]);
    expect(await service.listerCaptures("var-1")).toEqual([]);
  });

  it.each([["un texte renommé", "bonjour!"], ["un SVG", "<svg xml"], ["un PDF", "%PDF-1.7"]])("%s : refusé et effacé", async (_n, contenu) => {
    debut = [...Buffer.from(contenu)];
    await expect(ajouter("f1")).rejects.toThrow(/PNG ou JPEG/);
    expect(effaces).toHaveLength(1);
    // Redemandé : le fichier refusé n'est plus accepté.
    debut = PNG;
    await expect(service.ajouterCapture("var-1", demande("f1"))).rejects.toThrow(/pas été reçue/);
  });

  it("11 Mo : refusée ; septième capture : refusée ; demande rejouée : sans doublon", async () => {
    await fichier("lourd", { taille: 11 * Mo });
    await expect(service.ajouterCapture("var-1", demande("lourd"))).rejects.toThrow("10 Mo");
    for (let i = 1; i <= 6; i++) await ajouter(`f${i}`);
    expect(await service.ajouterCapture("var-1", demande("f1"))).toHaveLength(6);
    await expect(ajouter("f7")).rejects.toThrow("6 captures au plus");
    expect(effaces).toHaveLength(2);
  });

  it("fichier rangé sous une autre version : refus, et il n'est PAS effacé", async () => {
    await fichier("autre", {}, "var-2");
    await expect(service.ajouterCapture("var-1", demande("autre"))).rejects.toThrow(/pas été reçue/);
    expect(effaces).toEqual([]);
  });

  it("le journal ne dit ni le nom ni la phrase", async () => {
    await ajouter("f1", { nom: "NomPrive", phrase: "phrase privée" });
    const journal = JSON.stringify(await depots().evenements.lister());
    expect(journal).toContain("Capture ajoutée");
    expect(journal).not.toMatch(/NomPrive|phrase privée/);
  });
});

describe("D-13 · refus d'entrée", () => {
  it("éteint : actions refusées, rattachement sans effet, rien pour la vidéo", async () => {
    await ajouter("f1");
    await ecrireParametre("facecam.captures", false);
    await expect(service.listerCaptures("var-1")).rejects.toMatchObject({ code: "ETEINT" });
    await expect(service.ajouterCapture("var-1", demande("f1"))).rejects.toMatchObject({ code: "ETEINT" });
    await video();
    expect(await service.rattacherCaptures("vid-1", "var-1")).toBe(0);
    expect((await depots().videos.obtenir("vid-1"))!.entrees).toEqual({ origine: "tournage" });
    expect(await service.capturesPourVideo("vid-1")).toEqual([]);
  });

  it("sans session : refus avant toute lecture", async () => {
    reinitialiserRequete();
    const lecture = vi.spyOn(depots().variantes, "obtenir");
    await expect(service.listerCaptures("var-1")).rejects.toThrow();
    await expect(service.ajouterCapture("var-1", demande("f1"))).rejects.toThrow();
    await expect(service.retirerCapture("var-1", "cap-1")).rejects.toThrow();
    expect(lecture).not.toHaveBeenCalled();
  });

  it("autre format ou version archivée : refus", async () => {
    await variante("var-9", { formatId: "avocat" });
    await expect(service.listerCaptures("var-9")).rejects.toMatchObject({ code: "FORMAT" });
    await variante("var-1", { archiveLe: H.creeLe });
    await expect(service.listerCaptures("var-1")).rejects.toMatchObject({ code: "INTROUVABLE" });
  });
});

describe("D-13 · avec la vidéo", () => {
  it("rattachées sans toucher au reste, rejouées sans doublon, puis lues avec leur clé", async () => {
    await ajouter("f1");
    await video();
    expect(await service.rattacherCaptures("vid-1", "var-1")).toBe(1);
    expect(await service.rattacherCaptures("vid-1", "var-1")).toBe(0);
    expect((await depots().videos.obtenir("vid-1"))!.entrees).toMatchObject({ origine: "tournage" });
    expect(await lireParametre("capturesFacecam.var-1", null)).toEqual([]);
    expect(await service.capturesPourVideo("vid-1")).toEqual([expect.objectContaining({ fichierId: "f1", cle: "studio/dev/element/var-1/f1.png" })]);
  });

  it("une capture non validée ne sort pas", async () => {
    await video();
    await fichier("f1");
    await depots().videos.modifier("vid-1", { entrees: { facecamCaptures: [{ id: "c", fichierId: "f1", nom: "n", phrase: "", largeur: 1, hauteur: 1, rienACacher: false, zonesCachees: 0, valideLe: H.creeLe }] } });
    expect(await service.capturesPourVideo("vid-1")).toEqual([]);
  });

  it("vidéo supprimée : les fichiers des captures, retirée comprise, partent avec elle", async () => {
    await ajouter("fcapture-gardee");
    const deux = await ajouter("fcapture-retiree");
    expect(await service.retirerCapture("var-1", deux[1].id)).toHaveLength(1);
    const v = await video();
    await service.rattacherCaptures("vid-1", "var-1");
    expect(await service.capturesPourVideo("vid-1")).toHaveLength(1);
    const plan = await planifierSuppression((await depots().videos.obtenir(v.id))!);
    expect(plan.fichiers.map((f) => f.id).sort()).toEqual(["fcapture-gardee", "fcapture-retiree"]);
  });
});

describe("D-13 · une retouche enregistrée en même temps n'est pas perdue", () => {
  /** Comme une retouche : relit la vidéo et écrit ses entrées, sous le verrou de la vidéo. */
  const retoucher = async (attendre?: Promise<void>) => {
    const { sousVerrouVideo } = await import("@/services/fabrication");
    return sousVerrouVideo("vid-1", async () => {
      const v = (await depots().videos.obtenir("vid-1"))!;
      await attendre;
      await depots().videos.modifier("vid-1", { entrees: { ...v.entrees, retouche: "faite" } });
    });
  };
  const entrees = async () => (await depots().videos.obtenir("vid-1"))!.entrees as Record<string, unknown>;

  beforeEach(async () => {
    await video();
    await variante("var-1", { videoId: "vid-1" });
  });

  it("pendant le contrôle du fichier", { timeout: 30_000 }, async () => {
    stockage.lireDebut = async () => {
      await retoucher();
      return Uint8Array.from(PNG);
    };
    await ajouter("f1");
    expect(await entrees()).toMatchObject({ retouche: "faite", facecamCaptures: [expect.objectContaining({ fichierId: "f1" })] });
  });

  it("vidéo rattachée pendant le contrôle : l'écriture prend son verrou", { timeout: 30_000 }, async () => {
    await variante("var-1");
    let liberer = () => {};
    let retouche = Promise.resolve();
    stockage.lireDebut = async () => {
      await variante("var-1", { videoId: "vid-1" });
      retouche = retoucher(new Promise<void>((r) => (liberer = r)));
      return Uint8Array.from(PNG);
    };
    const capture = ajouter("f1");
    await new Promise((r) => setTimeout(r, 50));
    liberer();
    await Promise.all([capture, retouche]);
    expect(await entrees()).toMatchObject({ retouche: "faite", facecamCaptures: [expect.objectContaining({ fichierId: "f1" })] });
  });

  it.each([
    ["ajouter", async () => void (await ajouter("f2"))],
    ["retirer", async () => void (await service.retirerCapture("var-1", (await service.listerCaptures("var-1"))[0].id))],
    ["rattacher", async () => void (await service.rattacherCaptures("vid-1", "var-1"))],
  ])("%s attend la retouche en cours : les deux écritures restent", { timeout: 30_000 }, async (geste, agir) => {
    // Une capture déjà là : dans la vidéo, ou encore en attente pour « rattacher ».
    if (geste === "rattacher") await variante("var-1");
    await ajouter("f1");
    await variante("var-1", { videoId: "vid-1" });
    let liberer = () => {};
    const retouche = retoucher(new Promise<void>((r) => (liberer = r)));
    const capture = agir();
    await new Promise((r) => setTimeout(r, 50));
    liberer();
    await Promise.all([retouche, capture]);
    const e = await entrees();
    expect(e.retouche).toBe("faite");
    const liste = e.facecamCaptures as { fichierId: string; retireLe?: string }[];
    if (geste === "ajouter") expect(liste.map((c) => c.fichierId)).toEqual(["f1", "f2"]);
    else if (geste === "retirer") expect(liste[0].retireLe).toBeTruthy();
    else expect(liste.map((c) => c.fichierId)).toEqual(["f1"]);
  });
});

describe("X-23d · la zone à regarder", () => {
  it("rangée avec la capture quand elle est juste", async () => {
    const zone = { x: 0.1, y: 0.2, l: 0.4, h: 0.3 };
    expect((await ajouter("f1", { zone }))[0].zone).toEqual(zone);
  });
  it("fausse, envoyée à la main : oubliée, la capture est gardée", async () => {
    const liste = await ajouter("f1", { zone: { x: 0.9, y: 0, l: 0.5, h: 0.1 } });
    expect(liste).toHaveLength(1);
    expect(liste[0]).not.toHaveProperty("zone");
  });
});
