/** Profil de son du face caméra : l'enveloppe du fournisseur et le niveau livré, écrit pareil des deux côtés. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DemandeFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam/client";
import { facecamAvecProfilSon, NIVEAU_LIVRE } from "@/moteurs/montage-facecam/profil-son";

const lire = (chemin: string) => readFileSync(chemin, "utf-8");

function double() {
  const soumises: { route: RouteFacecam; demande: DemandeFacecam }[] = [];
  const f: FournisseurFacecam = {
    id: "simulation",
    mode: "simulation",
    async soumettre(route, demande) {
      soumises.push({ route, demande });
      return { statut: "en_file" };
    },
    async suivre() {
      return { statut: "en_cours", progression: 12 };
    },
  };
  return { f, soumises };
}

const DEMANDE: DemandeFacecam = { idTravail: "t-1", source: "https://exemple.invalid/prise", parametres: { gardes: [] } };
const oui = async () => true;

describe("facecamAvecProfilSon", () => {
  it("sans profil : le même objet", () => {
    const { f } = double();
    expect(facecamAvecProfilSon(f, null, oui)).toBe(f);
  });

  it("ajoute le profil à la demande de son, sans toucher à la demande reçue", async () => {
    const { f, soumises } = double();
    const e = facecamAvecProfilSon(f, "clair", oui);
    expect(await e.soumettre("son", DEMANDE)).toEqual({ statut: "en_file" });
    expect(soumises[0]!.demande).toEqual({ ...DEMANDE, parametres: { gardes: [], profil: "clair" } });
    expect(DEMANDE.parametres).toEqual({ gardes: [] });
    expect(await e.suivre("son", "t-1")).toEqual({ statut: "en_cours", progression: 12 });
    expect([e.id, e.mode]).toEqual(["simulation", "simulation"]);
  });

  it("les autres routes partent intactes, sans rien demander à l'aligneur", async () => {
    const { f, soumises } = double();
    let questions = 0;
    const e = facecamAvecProfilSon(f, "clair", async () => (questions++, true));
    for (const route of ["image", "transcrire"] as const) await e.soumettre(route, DEMANDE);
    expect(soumises.map((s) => s.demande)).toEqual([DEMANDE, DEMANDE]);
    expect(soumises.every((s) => s.demande === DEMANDE)).toBe(true);
    expect(questions).toBe(0);
  });

  it.each([
    ["ne sait pas faire", async () => false],
    ["est en panne", async () => Promise.reject(new Error("injoignable"))],
  ])("un aligneur qui %s ne reçoit rien de plus", async (_nom, capable) => {
    const { f, soumises } = double();
    await facecamAvecProfilSon(f, "clair", capable).soumettre("son", DEMANDE);
    expect(soumises[0]!.demande).toBe(DEMANDE);
  });
});

describe("niveau livré", () => {
  it("est le même ici et dans l'aligneur", () => {
    const son = lire("studio-aligneur/aligneur/son.py");
    expect(Number(/^CIBLE_LUFS = (-?[\d.]+)$/m.exec(son)?.[1])).toBe(NIVEAU_LIVRE.lufs);
    expect(Number(/^CRETE_DBTP = (-?[\d.]+)$/m.exec(son)?.[1])).toBe(NIVEAU_LIVRE.creteMaxDbtp);
  });

  it("les autres écritures du site valent encore 14", () => {
    expect(lire("src/moteurs/montage-facecam/chaine.ts")).toContain("ctrl.niveauLufs + 14)");
    for (const fichier of ["etapes-chaine", "declinaisons"]) expect(lire(`src/moteurs/montage-facecam/${fichier}.ts`)).toContain("niveauLufs ?? -14)");
  });
});
