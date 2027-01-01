/** X-01a : la porte des images de la personne filmée. Refus par défaut ; aucun autre chemin vers Claude. */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { imagesPermises, modeImagesClaude, PLAFOND_IMAGES_MASQUEES, visageCache } from "@/briques/regardeur/porte-visage";

const appels: { images?: unknown[] }[] = [];
vi.mock("@/services/depense-claude-video", () => ({
  executerRolePourVideo: async (_v: string, _r: unknown, entree: { images?: unknown[] }) => {
    appels.push(entree);
    return { ok: true, donnees: { ok: true, defauts: [], corrections: [] } };
  },
}));
const { reinitialiserDepots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");

const image = (n: number, masquee?: boolean) => ({ legende: `image ${n}`, ...(masquee === undefined ? {} : { masquee }) });

describe("modeImagesClaude", () => {
  it("absent, illisible ou inconnu : « aucune »", () => {
    for (const v of [undefined, null, "", "entieres", "MASQUEES", true, 1, { mode: "masquees" }]) expect(modeImagesClaude(v)).toBe("aucune");
    expect(modeImagesClaude("aucune")).toBe("aucune");
    expect(modeImagesClaude("masquees")).toBe("masquees");
  });
});

describe("imagesPermises", () => {
  it("« aucune » : rien ne passe, même une image masquée", () => {
    const r = imagesPermises([image(1, true), image(2)], "aucune");
    expect(r.images).toEqual([]);
    expect(r.refusees.map((x) => x.legende)).toEqual(["image 1", "image 2"]);
  });
  it("mode inconnu passé de force : rien ne passe", () => {
    expect(imagesPermises([image(1, true)], "entieres" as never).images).toEqual([]);
  });
  it("« masquees » : sans preuve de masquage, refusée", () => {
    const r = imagesPermises([image(1), image(2, false), image(3, true), { legende: "image 4", masquee: "true" as never }], "masquees");
    expect(r.images).toEqual([image(3, true)]);
    expect(r.refusees.map((x) => x.legende)).toEqual(["image 1", "image 2", "image 4"]);
    for (const x of r.refusees) expect(x.raison).toBeTruthy();
  });
  it("20 images masquées : 12", () => {
    const r = imagesPermises(Array.from({ length: 20 }, (_, n) => image(n, true)), "masquees");
    expect(PLAFOND_IMAGES_MASQUEES).toBe(12);
    expect(r.images).toHaveLength(12);
    expect(r.refusees).toHaveLength(8);
  });
});

describe("visageCache", () => {
  const visage = { x: 100, y: 100, largeur: 200, hauteur: 200 };
  it("aucun élément : faux", () => expect(visageCache(visage, [])).toBe(false));
  it("élément à côté : faux", () => expect(visageCache(visage, [{ x: 400, y: 100, largeur: 50, hauteur: 50 }])).toBe(false));
  it("élément qui touche le bord : faux", () => expect(visageCache(visage, [{ x: 300, y: 100, largeur: 50, hauteur: 50 }])).toBe(false));
  it("un élément sur deux recouvre : vrai", () =>
    expect(visageCache(visage, [{ x: 400, y: 100, largeur: 50, hauteur: 50 }, { x: 250, y: 250, largeur: 100, hauteur: 100 }])).toBe(true));
});

describe("aucun autre chemin vers Claude pour les images de la face caméra", () => {
  const racine = join(process.cwd(), "src");
  const fichiers = (dossier: string): string[] =>
    readdirSync(join(racine, dossier), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? fichiers(join(dossier, e.name)) : [join(dossier, e.name)]));
  const faceCamera = [...fichiers("moteurs/montage-facecam"), ...fichiers("services").filter((f) => /facecam[^/]*\.ts$/.test(f))].filter((f) => /\.tsx?$/.test(f));

  /** Texte des arguments de chaque appel `executerRole…(…)`, parenthèses équilibrées. */
  function appelsDeRole(texte: string): string[] {
    const appels: string[] = [];
    for (const m of texte.matchAll(/\bexecuterRole\w*\(/g)) {
      let profondeur = 1;
      let i = m.index + m[0].length;
      for (; i < texte.length && profondeur; i++) profondeur += texte[i] === "(" ? 1 : texte[i] === ")" ? -1 : 0;
      appels.push(texte.slice(m.index, i));
    }
    return appels;
  }

  /**
   * UNE exception : `services/facecam-animee.ts` contrôle une vidéo de BANQUE (planche de trois images du passage
   * retenu), jamais la personne filmée. Le réglage « aucune » ne coupe pas ce contrôle (décidé).
   */
  const EXCEPTION = { fichier: "services/facecam-animee.ts", marque: "Planche de trois images du passage retenu" };

  it("tout `images:` passé à un rôle vient de la porte", () => {
    const fautifs: string[] = [];
    let passages = 0;
    for (const f of faceCamera) {
      const nom = relative(racine, join(racine, f)).replaceAll("\\", "/");
      const texte = readFileSync(join(racine, f), "utf8");
      for (const appel of appelsDeRole(texte)) {
        if (!/\bimages\b\s*[:,}]/.test(appel)) continue;
        passages++;
        if (nom === EXCEPTION.fichier && appel.includes(EXCEPTION.marque)) continue;
        const source = appel.match(/\bimages:\s*(\w+)/)?.[1];
        if (source && new RegExp(`images:\\s*${source}\\b[^;]*\\}\\s*=\\s*imagesPermises\\(`).test(texte)) continue;
        fautifs.push(nom);
      }
      // Une entrée de rôle préparée hors de l'appel échapperait à la lecture ci-dessus.
      for (const m of texte.matchAll(/\bimages:\s*\[\s*\{\s*type\b/g)) {
        if (!appelsDeRole(texte).some((a) => a.includes(texte.slice(m.index, m.index + 40)))) fautifs.push(`${nom} (entrée préparée à part)`);
      }
    }
    expect(fautifs).toEqual([]);
    expect(passages).toBe(2); // la relecture par la porte, et l'exception
  });
});

describe("les deux points de passage", () => {
  const etat = { facecam: { passages: [] } } as never;
  const jpeg = (masquee?: boolean) => ({ elementId: null, legende: "x", type: "image/jpeg" as const, base64: "AAAA", ...(masquee ? { masquee } : {}) });
  beforeEach(() => {
    reinitialiserDepots();
    appels.length = 0;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("réglage absent, inconnu, sans preuve ou liste vide : aucun appel à Claude", async () => {
    const { relireImagesControle } = await import("@/services/monteur-facecam");
    expect(await relireImagesControle("v-1", etat, [jpeg(true)])).toBeNull();
    await ecrireParametre("facecam.imagesClaude", "entieres");
    expect(await relireImagesControle("v-1", etat, [jpeg(true)])).toBeNull();
    await ecrireParametre("facecam.imagesClaude", "masquees");
    expect(await relireImagesControle("v-1", etat, [jpeg()])).toBeNull();
    expect(await relireImagesControle("v-1", etat, [])).toBeNull();
    expect(appels).toHaveLength(0);
  }, 30_000);

  it("« masquees » : seules les images masquées partent, 12 au plus", async () => {
    const { relireImagesControle } = await import("@/services/monteur-facecam");
    await ecrireParametre("facecam.imagesClaude", "masquees");
    await relireImagesControle("v-1", etat, [jpeg(), ...Array.from({ length: 20 }, () => jpeg(true))]);
    expect(appels).toHaveLength(1);
    expect(appels[0].images).toHaveLength(12);
  }, 30_000);

  it("« aucune » : les branchements ne lisent aucune image", async () => {
    await import("@/services/facecam-branchements");
    const { servicesFacecam } = await import("@/moteurs/montage-facecam/dependances");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const commande = { videoId: "v-1", entrees: {} } as never;
    const images = [{ cle: "controle/a.jpg", legende: "x", elementId: null }];
    const relecture = servicesFacecam().relecture;
    expect(relecture && servicesFacecam().relire).toBeTruthy();
    expect(await relecture?.(commande, "t-1")?.({ images, entrees: {} })).toBeNull();
    await servicesFacecam().relire?.(commande, { vignetteCle: "vignette.jpg", travailId: "t-1" } as never);
    expect(fetch).not.toHaveBeenCalled();
    expect(appels).toHaveLength(0);
  }, 30_000);
});
