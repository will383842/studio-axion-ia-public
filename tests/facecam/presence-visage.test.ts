/** X-46 : la marque « personne suivie » a le même nom des deux côtés, et un seul endroit demande deux visages. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const lire = (f: string) => readFileSync(f, "utf8");
const sources = (dossier: string): string[] =>
  readdirSync(dossier).flatMap((n) => {
    const f = join(dossier, n);
    return statSync(f).isDirectory() ? sources(f) : /\.tsx?$/.test(n) ? [f] : [];
  });

describe("présence du visage", () => {
  const visages = lire("studio-aligneur/aligneur/visages.py");
  const image = lire("studio-aligneur/aligneur/image.py");

  it("la marque écrite par /visages est celle que la passe image lit", () => {
    expect(visages).toContain('points["personneSuivie"] = True');
    expect(image).toContain('donnees.get("personneSuivie") is True');
    expect(visages).toContain("suivie: bool = False");
  });

  it("la marque suit la demande de deux visages", () => {
    expect(visages).toContain('deux = parametre(demande, "deuxVisages") is True');
    expect(visages).toMatch(/construire_piste\([^)]*suivie=deux\)/);
  });

  it("les mesures de la passe lisent la présence aux deux endroits", () => {
    expect(image.match(/P\.presence\(t\) >= 1/g)).toHaveLength(2);
  });

  it("seul cas-limites demande deux visages", () => {
    expect(sources("src").filter((f) => lire(f).includes("deuxVisages: true"))).toEqual([join("src", "moteurs", "montage-facecam", "cas-limites.ts")]);
  });
});
