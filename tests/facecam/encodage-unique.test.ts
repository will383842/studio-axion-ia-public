/** Fiche A-09b : l'image et le son compressés une seule fois. Fonctions pures : des listes d'arguments. */
import { describe, expect, it } from "vitest";
import { argumentsCopieSansPerte, argumentsPoserSon, argumentsVmafPiste, DEBIT_SON, plagesComparables, QUALITE_IMAGES_JPEG } from "../../studio-rendu/src/operations/encodage-unique";

const apres = (a: string[], drapeau: string) => a[a.indexOf(drapeau) + 1];

describe("A-09b · encodage unique", () => {
  it("copie de travail sans perte, étiquetée BT.709, son recopié", () => {
    const a = argumentsCopieSansPerte("p.mov", "c.mov");
    expect(apres(a, "-qp")).toBe("0");
    expect(a).not.toContain("-crf");
    expect(apres(a, "-c:v")).toBe("libx264");
    expect(apres(a, "-c:a")).toBe("copy");
    expect(apres(a, "-colorspace")).toBe("bt709");
    expect(apres(a, "-g")).toBe("30");
    expect(a.at(-1)).toBe("c.mov");
  });

  it("le son vient de la piste, un seul passage AAC, l'image recopiée, aucune image rognée", () => {
    const a = argumentsPoserSon({ image: "i.mp4", piste: "p.mov", dureeSec: 12.4, sortie: "s.mp4" });
    expect(a.filter((x) => x === "-i").length).toBe(2);
    expect(a.join(" ")).toContain("-map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 320k -ar 48000");
    expect(apres(a, "-t")).toBe("12.4");
    expect(a).not.toContain("-shortest");
    expect(DEBIT_SON).toBe("320k");
    expect(QUALITE_IMAGES_JPEG).toBe(95);
  });

  it("plages comparées : à 0,6 s de toute plaquette, 1 s au moins, trois et 10 s au plus", () => {
    const plages = plagesComparables({ elementsV4: [{ debut: 5, fin: 7 }, { debut: 8, fin: 9 }, { debut: 20, fin: 22 }] }, 60);
    expect(plages.length).toBeLessThanOrEqual(3);
    expect(plages.length).toBeGreaterThan(0);
    expect(plages.reduce((s, p) => s + p.finSec - p.debutSec, 0)).toBeLessThanOrEqual(10.001);
    for (const p of plages) {
      expect(p.finSec - p.debutSec).toBeGreaterThanOrEqual(1);
      for (const [d, f] of [[5, 7], [8, 9], [20, 22]]) expect(p.finSec <= d - 0.6 + 1e-9 || p.debutSec >= f + 0.6 - 1e-9).toBe(true);
    }
  });

  it("plan plein de plaquettes, ou instants inconnus : aucune plage", () => {
    expect(plagesComparables({ elementsV4: [{ debut: 0.5, fin: 11.5 }] }, 12)).toEqual([]);
    expect(plagesComparables({ elementsV4: [{ debut: 1 }] }, 12)).toEqual([]);
  });

  it("la note compare la même plage des deux côtés", () => {
    const a = argumentsVmafPiste({ video: "v.mp4", piste: "p.mov", plage: { debutSec: 2, finSec: 5 }, journal: "j.json" });
    expect(a.filter((x) => x === "-ss")).toHaveLength(2);
    expect(a.join(" ")).toContain("-ss 2 -t 3 -i v.mp4 -ss 2 -t 3 -i p.mov");
    expect(a.join(" ")).toContain("libvmaf=model=version=vmaf_v0.6.1:log_fmt=json:log_path=j.json");
  });
});
