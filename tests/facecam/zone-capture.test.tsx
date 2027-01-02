/** X-23d · dessiner ce qu'il faut regarder. Sans DOM (crochets factices). Image fabriquée, aucun appel réel. */
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Cadre01 } from "@/domaine/captures-facecam";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
const ajouter = vi.fn<(...a: unknown[]) => Promise<{ ok: boolean; donnees: never[] }>>(async () => ({ ok: true, donnees: [] }));
vi.mock("@/app/(studio)/face-camera/actions-captures", () => ({ ajouterCaptureAction: ajouter, retirerCaptureAction: vi.fn() }));
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier: async () => ({ fichierId: "f-1" }), MESSAGE_ENVOI_RATE: "raté" }));

const { attendre, monter, trouver, texteDe } = await import("../aides/crochets-factices");
const { CapturesFacecam } = await import("@/components/facecam/parcours/CapturesFacecam");
const { ZoneCapture, ZONE_MIN } = await import("@/components/facecam/parcours/ZoneCapture");

const toile = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn(), fillRect: vi.fn(), fillStyle: "" }), toBlob: (ok: (b: Blob) => void, type: string) => ok(new Blob(["px"], { type })) };
vi.stubGlobal("document", { createElement: () => toile });
vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 800, height: 600, close: () => {} })));

type Element = ReactElement<Record<string, unknown>>;
const bouton = (arbre: ReactNode, texte: string) => trouver(arbre, (e) => typeof e.type !== "string" && texteDe(e) === texte)[0] as Element | undefined;
const clic = (e: Element) => (e.props.onClick as () => unknown)();
const cadreDe = (arbre: ReactNode) => trouver(arbre, (e) => e.props.role === "group")[0] as Element | undefined;

function dessin(zone: Cadre01 | null = null) {
  const onZone = vi.fn();
  const ecran = monter(ZoneCapture as never, { adresse: "blob:copie", zone, onZone } as never);
  const surface = trouver(ecran.rendre(), (e) => typeof e.props.onPointerDown === "function")[0] as Element;
  const ev = (x: number, y: number) => ({ clientX: x * 200, clientY: y * 100, pointerId: 1, currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }), setPointerCapture: () => {} } });
  const glisser = (a: [number, number], b: [number, number]) => {
    (surface.props.onPointerDown as (e: unknown) => void)(ev(...a));
    (surface.props.onPointerUp as (e: unknown) => void)(ev(...b));
  };
  const touche = (key: string, shiftKey = false) => (cadreDe(ecran.rendre())!.props.onKeyDown as (e: unknown) => void)({ key, shiftKey, preventDefault: () => {} });
  return { ecran, onZone, glisser, touche, dernier: () => onZone.mock.lastCall![0] as Cadre01 };
}
const dansLImage = (z: Cadre01) => z.x >= 0 && z.y >= 0 && z.x + z.l <= 1 + 1e-9 && z.y + z.h <= 1 + 1e-9;

describe("X-23d · le geste", () => {
  it("un glissé pose le cadre ; au-delà du bord, il est borné", () => {
    const d = dessin();
    d.glisser([0.25, 0.2], [0.75, 0.6]);
    expect(d.dernier()).toEqual({ x: 0.25, y: 0.2, l: 0.5, h: expect.closeTo(0.4, 6) });
    d.glisser([0.5, 0.5], [1.8, -0.4]);
    expect(d.dernier()).toEqual({ x: 0.5, y: 0, l: 0.5, h: 0.5 });
  });
  it("un simple toucher ne crée rien", () => {
    const d = dessin();
    d.glisser([0.4, 0.4], [0.401, 0.401]);
    expect(d.onZone).not.toHaveBeenCalled();
  });
  it("un cadre minuscule est agrandi à un dixième, sans sortir", () => {
    const d = dessin();
    d.glisser([0.98, 0.98], [1, 0.95]);
    expect(d.dernier()).toMatchObject({ l: ZONE_MIN, h: ZONE_MIN });
    expect(dansLImage(d.dernier())).toBe(true);
  });
  it("clavier seul : posé, déplacé, agrandi, retiré", () => {
    const vide = dessin();
    expect(cadreDe(vide.ecran.rendre())).toBeUndefined();
    clic(bouton(vide.ecran.rendre(), "Cadre au milieu")!);
    const pose = vide.dernier();
    const d = dessin(pose);
    d.touche("ArrowRight");
    expect(d.dernier().x).toBeCloseTo(pose.x + 0.01, 6);
    d.touche("ArrowDown", true);
    expect(d.dernier().h).toBeCloseTo(pose.h + 0.01, 6);
    clic(bouton(d.ecran.rendre(), "Montrer toute la capture")!);
    expect(d.onZone).toHaveBeenLastCalledWith(null);
    const petit = dessin({ x: 0, y: 0, l: ZONE_MIN, h: ZONE_MIN });
    petit.touche("ArrowLeft", true);
    expect(petit.dernier().l).toBe(ZONE_MIN);
  });
});

describe("X-23d · dans l'ajout", () => {
  async function jusquaLaCopie() {
    ajouter.mockClear();
    const ecran = monter(CapturesFacecam, { varianteId: "v-1", actif: true });
    const champ = trouver(ecran.rendre(), (e) => e.type === "input" && e.props.type === "file")[0] as Element;
    (champ.props.onChange as (e: unknown) => void)({ target: { files: [new File(["o"], "a.png", { type: "image/png" })], value: "" } });
    await clic(bouton(ecran.rendre(), "Voir la copie")!);
    await attendre();
    clic(bouton(ecran.rendre(), "Rien à cacher sur cette image")!);
    return ecran;
  }
  const zoneDe = (arbre: ReactNode) => trouver(arbre, (e) => e.type === ZoneCapture)[0] as Element | undefined;
  const envoyer = async (ecran: Awaited<ReturnType<typeof jusquaLaCopie>>) => {
    await clic(bouton(ecran.rendre(), "C'est bon")!);
    await attendre();
    return ajouter.mock.lastCall![1] as Record<string, unknown>;
  };

  it("sans cadre : la même demande qu'avant, sans champ zone", async () => {
    expect(await envoyer(await jusquaLaCopie())).not.toHaveProperty("zone");
  });
  it("avec cadre : il part avec la capture ; l'original n'est plus à l'écran", async () => {
    const ecran = await jusquaLaCopie();
    expect(trouver(ecran.rendre(), (e) => e.props.alt === "Votre capture, avant masquage")).toHaveLength(0);
    (zoneDe(ecran.rendre())!.props.onZone as (z: Cadre01) => void)({ x: 0.1, y: 0.2, l: 0.3, h: 0.4 });
    expect((await envoyer(ecran)).zone).toEqual({ x: 0.1, y: 0.2, l: 0.3, h: 0.4 });
  });
  it("pas de dessin pendant « Agrandir » ; annuler oublie le cadre", async () => {
    const ecran = await jusquaLaCopie();
    (zoneDe(ecran.rendre())!.props.onZone as (z: Cadre01) => void)({ x: 0.1, y: 0.2, l: 0.3, h: 0.4 });
    clic(bouton(ecran.rendre(), "Agrandir")!);
    expect(zoneDe(ecran.rendre())).toBeUndefined();
    clic(bouton(ecran.rendre(), "Annuler")!);
    const champ = trouver(ecran.rendre(), (e) => e.type === "input" && e.props.type === "file")[0] as Element;
    (champ.props.onChange as (e: unknown) => void)({ target: { files: [new File(["o"], "b.png", { type: "image/png" })], value: "" } });
    await clic(bouton(ecran.rendre(), "Voir la copie")!);
    await attendre();
    expect(zoneDe(ecran.rendre())!.props.zone).toBeNull();
  });
});
