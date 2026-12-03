/**
 * Lot 2 · mesurer-media. jsdom n'est pas installé dans le dépôt (aucune dépendance ajoutée) :
 * `Image`, `document` et `URL.createObjectURL` sont remplacés par des doublures.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mesurer, pngVersJpeg } from "@/lib/mesurer-media";

type Scenario = "ok" | "erreur" | "jamais";
let scenario: Scenario = "ok";
let urlsCreees: string[] = [];
let urlsLiberees: string[] = [];
let blobCanvas: Blob | null = null;
let qualiteVue: number | undefined;

class ImageDouble {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 1080;
  naturalHeight = 1350;
  width = 1080;
  height = 1350;
  set src(_v: string) {
    if (scenario === "ok") queueMicrotask(() => this.onload?.());
    else if (scenario === "erreur") queueMicrotask(() => this.onerror?.());
  }
}

class VideoDouble {
  onloadedmetadata: (() => void) | null = null;
  onerror: (() => void) | null = null;
  preload = "";
  muted = false;
  videoWidth = 1080;
  videoHeight = 1920;
  duration = 12.5;
  removeAttribute() {}
  load() {}
  set src(_v: string) {
    if (scenario === "ok") queueMicrotask(() => this.onloadedmetadata?.());
    else if (scenario === "erreur") queueMicrotask(() => this.onerror?.());
  }
}

beforeEach(() => {
  scenario = "ok";
  urlsCreees = [];
  urlsLiberees = [];
  blobCanvas = new Blob(["jpeg"], { type: "image/jpeg" });
  qualiteVue = undefined;
  vi.stubGlobal("Image", ImageDouble);
  vi.stubGlobal("document", {
    createElement: (tag: string) => {
      if (tag === "video") return new VideoDouble();
      return {
        width: 0,
        height: 0,
        getContext: () => ({ fillStyle: "", fillRect() {}, drawImage() {} }),
        toBlob: (cb: (b: Blob | null) => void, _t: string, q: number) => {
          qualiteVue = q;
          cb(blobCanvas);
        },
      };
    },
  });
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
    const u = `blob:test-${urlsCreees.length}`;
    urlsCreees.push(u);
    return u;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((u) => {
    urlsLiberees.push(u);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("mesurer", () => {
  it("image : largeur et hauteur, URL libérée", async () => {
    const f = new File(["x"], "a.jpg", { type: "image/jpeg" });
    const m = await mesurer(f);
    expect(m).toEqual({ mime: "image/jpeg", taille: 1, largeur: 1080, hauteur: 1350 });
    expect(urlsLiberees).toEqual(urlsCreees);
  });

  it("vidéo : dimensions et durée, URL libérée", async () => {
    const f = new File(["xyz"], "a.mp4", { type: "video/mp4" });
    const m = await mesurer(f);
    expect(m).toEqual({
      mime: "video/mp4",
      taille: 3,
      largeur: 1080,
      hauteur: 1920,
      dureeSec: 12.5,
    });
    expect(urlsLiberees).toEqual(urlsCreees);
  });

  it("délai dépassé : mesure inconnue, sans exception", async () => {
    vi.useFakeTimers();
    scenario = "jamais";
    const p = mesurer(new File(["x"], "a.mp4", { type: "video/mp4" }));
    await vi.advanceTimersByTimeAsync(10_000);
    const m = await p;
    expect(m).toEqual({ mime: "video/mp4", taille: 1 });
    expect(urlsLiberees).toEqual(urlsCreees);
  });

  it("fichier illisible : mesure inconnue, sans exception", async () => {
    scenario = "erreur";
    const m = await mesurer(new File(["x"], "a.png", { type: "image/png" }));
    expect(m).toEqual({ mime: "image/png", taille: 1 });
    expect(urlsLiberees).toEqual(urlsCreees);
  });

  it("création d'URL qui échoue : ne lève pas", async () => {
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      throw new Error("non");
    });
    const m = await mesurer(new File(["x"], "a.jpg", { type: "image/jpeg" }));
    expect(m).toEqual({ mime: "image/jpeg", taille: 1 });
  });

  it("PDF : nombre de pages", async () => {
    const pdf = "%PDF-1.4 /Type /Pages /Type /Page /Type/Page";
    const m = await mesurer(new File([pdf], "a.pdf", { type: "application/pdf" }));
    expect(m.pages).toBe(2);
  });
});

describe("pngVersJpeg", () => {
  it("convertit en JPEG à la qualité 0,92", async () => {
    const f = await pngVersJpeg(new File(["x"], "photo.png", { type: "image/png" }));
    expect(f?.type).toBe("image/jpeg");
    expect(f?.name).toBe("photo.jpg");
    expect(qualiteVue).toBe(0.92);
    expect(urlsLiberees).toEqual(urlsCreees);
  });

  it("image illisible : null", async () => {
    scenario = "erreur";
    expect(await pngVersJpeg(new File(["x"], "p.png", { type: "image/png" }))).toBeNull();
  });
});
