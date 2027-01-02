/**
 * D-13 : l'écran des captures. Sans DOM (crochets factices) : on lit l'arbre rendu et on appelle nous-mêmes les gestes.
 * La toile est simulée (elle n'existe pas sans navigateur). Images fabriquées, aucun appel réel.
 */
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
const ajouter = vi.fn(async () => ({ ok: true, donnees: [] }));
vi.mock("@/app/(studio)/face-camera/actions-captures", () => ({ ajouterCaptureAction: ajouter, retirerCaptureAction: vi.fn() }));
const envoyer = vi.fn(async (_f: File, _c: unknown) => ({ fichierId: "f-1", simulation: true }));
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier: envoyer, MESSAGE_ENVOI_RATE: "raté" }));

const { attendre, monter, trouver, texteDe } = await import("../aides/crochets-factices");
const { CapturesFacecam, zoneAuClavier } = await import("@/components/facecam/parcours/CapturesFacecam");
const { masquerCapture, MESSAGE_ILLISIBLE } = await import("@/components/facecam/parcours/masquer-capture");

const remplis: number[][] = [];
const dessin = { drawImage: vi.fn(), fillRect: (...a: number[]) => remplis.push(a), fillStyle: "" };
const toile = { width: 0, height: 0, getContext: () => dessin, toBlob: (ok: (b: Blob) => void, type: string) => ok(new Blob(["pixels neufs"], { type })) };
vi.stubGlobal("document", { createElement: () => toile });
vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4000, height: 1000, close: () => {} })));

const original = new File(["ORIGINAL lieu-de-prise-de-vue client-secret"], "IMG_2034.png", { type: "image/png" });
type Element = ReactElement<Record<string, unknown>>;
const bouton = (arbre: ReactNode, texte: string): Element | undefined => trouver(arbre, (e) => typeof e.type !== "string" && texteDe(e) === texte)[0];
const clic = (e: Element) => (e.props.onClick as () => unknown)();

beforeEach(() => { remplis.length = 0; envoyer.mockClear(); ajouter.mockClear(); });

async function jusquaLaCopie(zone: boolean) {
  const ecran = monter(CapturesFacecam, { varianteId: "v-1", actif: true });
  const champ = trouver(ecran.rendre(), (e) => e.type === "input" && e.props.type === "file")[0];
  (champ.props.onChange as (e: unknown) => void)({ target: { files: [original], value: "" } });
  if (zone) clic(bouton(ecran.rendre(), "Ajouter une zone")!);
  await clic(bouton(ecran.rendre(), "Voir la copie")!);
  await attendre();
  return ecran;
}

describe("D-13 · l'écran", () => {
  it("éteint : rien n'apparaît", () => {
    expect(monter(CapturesFacecam, { varianteId: "v-1", actif: false }).rendre()).toBeNull();
  });

  it("un seul envoi, celui de la copie masquée, jamais l'original", async () => {
    const ecran = await jusquaLaCopie(true);
    expect(envoyer).not.toHaveBeenCalled(); // rien ne part avant « C'est bon »
    await clic(bouton(ecran.rendre(), "C'est bon")!);
    await attendre();
    expect(envoyer).toHaveBeenCalledTimes(1);
    const [parti, cible] = envoyer.mock.calls[0];
    expect(cible).toEqual({ typeEntite: "element", entiteId: "v-1" });
    expect(parti).not.toBe(original);
    expect(parti.name).toBe("capture-1.png");
    expect(await parti.text()).toBe("pixels neufs"); // aucun octet de l'original : ni lieu ni métadonnées
    expect(remplis).toHaveLength(1);
    expect(ajouter).toHaveBeenCalledWith("v-1", expect.objectContaining({ zonesCachees: 1, rienACacher: false, nom: "Capture 1" }));
  });

  it("sans zone ni « Rien à cacher » : « C'est bon » est inactif et n'envoie rien", async () => {
    const ecran = await jusquaLaCopie(false);
    const ok = bouton(ecran.rendre(), "C'est bon")!;
    expect(ok.props.disabled).toBe(true);
    await clic(ok);
    expect(envoyer).not.toHaveBeenCalled();
    clic(bouton(ecran.rendre(), "Rien à cacher sur cette image")!);
    expect(bouton(ecran.rendre(), "C'est bon")!.props.disabled).toBe(false);
  });

  it("au clavier : les flèches déplacent, avec Majuscule elles redimensionnent, sans sortir de l'image", () => {
    const z = { x: 0, y: 0.5, l: 0.2, h: 0.5 };
    expect(zoneAuClavier(z, "ArrowLeft", false).x).toBe(0);
    expect(zoneAuClavier(z, "ArrowRight", false).x).toBeCloseTo(0.01);
    expect(zoneAuClavier(z, "ArrowDown", true).h).toBe(0.5);
    expect(zoneAuClavier(z, "ArrowLeft", true).l).toBeCloseTo(0.19);
  });
});

describe("D-13 · la copie masquée", () => {
  it("2 160 px au plus de côté, zones remplies", async () => {
    const r = await masquerCapture(original, [{ x: 0, y: 0, l: 0.5, h: 0.5 }]);
    expect([r.largeur, r.hauteur]).toEqual([2160, 540]);
    expect(remplis).toEqual([[0, 0, 1084, 274]]);
    expect(dessin.fillStyle).toMatch(/^#[0-9A-Fa-f]{6}$/); // aplat opaque
  });

  it("image illisible : la phrase prévue", async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error("format"));
    await expect(masquerCapture(original, [])).rejects.toThrow(MESSAGE_ILLISIBLE);
  });
});
