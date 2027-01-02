/**
 * X-42 · Chaque fichier de code qui cite l'ancienne face caméra animée a un sort écrit (`docs/facecam/SORTS-ANIMEE.json`).
 * La garde refuse un fichier sans sort, une ligne périmée et un « à brancher » sans fiche.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Ligne = { sort?: string; pourquoi?: string; fiche?: string };
// A-15b : « a-brancher » n'est plus un sort : il est interdit depuis que le générateur unique est allumable.
const SORTS = ["ancien", "liste", "unique"];
const MOTIFS_PERMIS = ["src/moteurs/montage-facecam-animee/**", "src/components/formats/facecam-animee/**"];
const CITE = /facecam-animee|facecamAnimee|FACECAM_ANIMEE/;

function verifierSorts(citent: string[], tableau: Record<string, Ligne>): string[] {
  const defauts: string[] = [];
  const motifs = Object.keys(tableau).filter((c) => c.includes("*"));
  const couvert = (f: string) => f in tableau || motifs.some((m) => MOTIFS_PERMIS.includes(m) && f.startsWith(m.slice(0, -2)));
  for (const f of citent) if (!couvert(f)) defauts.push(`sans sort : ${f}`);
  for (const [chemin, l] of Object.entries(tableau)) {
    if (chemin.includes("*")) {
      if (!MOTIFS_PERMIS.includes(chemin)) defauts.push(`motif non permis : ${chemin}`);
      else if (!citent.some((f) => f.startsWith(chemin.slice(0, -2)))) defauts.push(`ligne périmée : ${chemin}`);
    } else if (!citent.includes(chemin)) defauts.push(`ligne périmée : ${chemin}`);
    if (!SORTS.includes(l.sort ?? "")) defauts.push(`sort inconnu : ${chemin}`);
    if (!l.pourquoi?.trim()) defauts.push(`sans raison : ${chemin}`);
    if (l.sort === "unique" && !/^[A-D]-\d{2}[a-z]?$|^X-\d{2}[a-z]?$/.test(l.fiche ?? "")) defauts.push(`sans fiche : ${chemin}`);
  }
  return defauts;
}

const fichiersQuiCitent = () =>
  execFileSync("git", ["ls-files", "src", "studio-rendu/src", "studio-rendu/compositions"], { encoding: "utf8" })
    .split("\n")
    .filter((f) => f && !/\.test\.|\.snap$/.test(f) && existsSync(f) && CITE.test(readFileSync(f, "utf8")));

const bonne: Ligne = { sort: "ancien", pourquoi: "ancien format" };

describe("sorts de l'ancienne face caméra animée", () => {
  it("le dépôt : un sort par fichier, aucune ligne périmée", () => {
    const tableau = existsSync("docs/facecam/SORTS-ANIMEE.json") ? (JSON.parse(readFileSync("docs/facecam/SORTS-ANIMEE.json", "utf8")) as Record<string, Ligne>) : {};
    const citent = fichiersQuiCitent();
    expect(citent.length).toBeGreaterThan(0);
    expect(verifierSorts(citent, tableau)).toEqual([]);
  });
  it("un fichier neuf qui cite l'ancien format : rouge, avec son chemin", () => {
    expect(verifierSorts(["src/neuf.ts"], {})).toEqual(["sans sort : src/neuf.ts"]);
  });
  it("une ligne pour un fichier disparu ou un dossier vidé : rouge", () => {
    expect(verifierSorts([], { "src/parti.ts": bonne })).toEqual(["ligne périmée : src/parti.ts"]);
    expect(verifierSorts([], { [MOTIFS_PERMIS[0]]: bonne })).toEqual([`ligne périmée : ${MOTIFS_PERMIS[0]}`]);
  });
  it("« unique » sans fiche : rouge ; « à brancher » : refusé même avec une fiche", () => {
    expect(verifierSorts(["src/a.ts"], { "src/a.ts": { sort: "unique", pourquoi: "fait" } })).toEqual(["sans fiche : src/a.ts"]);
    expect(verifierSorts(["src/a.ts"], { "src/a.ts": { sort: "unique", pourquoi: "fait", fiche: "X-43" } })).toEqual([]);
    expect(verifierSorts(["src/a.ts"], { "src/a.ts": { sort: "a-brancher", pourquoi: "plus tard", fiche: "X-43" } })).toEqual(["sort inconnu : src/a.ts"]);
  });
  it("un motif de dossier n'est permis que pour les deux dossiers de l'ancien format", () => {
    expect(verifierSorts(["src/x/a.ts"], { "src/x/**": bonne })).toContain("motif non permis : src/x/**");
    expect(verifierSorts(["src/x/a.ts"], { "src/x/**": bonne })).toContain("sans sort : src/x/a.ts");
  });
});
