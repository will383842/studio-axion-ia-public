import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { cleVisuelCollaborateur, fabriquerVisuelCollaborateur, idFichierVisuelCollaborateur, type DepsVisuelCollaborateur } from "@/services/collaborateurs/visuel-collaborateur";
import type { Fichier } from "@/domaine/types";

const collab = { cle: "aaaaaaaaaaaaaaaa", prenom: "Prénom-test", genre: "f" as const, lieu: "en Isère", urlPage: "https://exemple.test/fr/equipe/x", urlPhoto: "https://exemple.test/p.png", secteurs: ["Test"], publieLe: "2026-12-01T09:00:00.000Z" };

/** Mini JPEG synthétique : en-tête FFD8 FFE0 … ; seule la reconnaissance de l'en-tête compte ici. */
const jpeg = (l: number, h: number) => {
  const b = new Uint8Array(32);
  b.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, l >> 8, l & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return b;
};

function faux(opts: { photo?: Uint8Array; octetsRendu?: Uint8Array } = {}) {
  const fichiers = new Map<string, Fichier>();
  const deposes = new Map<string, Uint8Array>();
  const rendus: { ratio: string; format: string; cle: string }[] = [];
  const deps: DepsVisuelCollaborateur = {
    telechargerPhoto: async () => ({ octets: opts.photo ?? new Uint8Array([1, 2, 3, 4]), mime: "image/png" }),
    stockage: {
      urlDepotDuree: async (cle) => `depot://${cle}`,
      urlLectureDuree: async (cle) => `lecture://${cle}`,
      confirmerDepot: async (cle) => ({ ok: deposes.has(cle) || rendus.some((r) => r.cle === cle), taille: 5000, sha256: "s".repeat(64) }),
      lireDebut: async (cle) => (cle.endsWith(".jpg") && rendus.some((r) => r.cle === cle) ? (opts.octetsRendu ?? jpeg(rendus.find((r) => r.cle === cle)!.ratio === "4:5" ? 1080 : 1080, rendus.find((r) => r.cle === cle)!.ratio === "4:5" ? 1350 : 1080)) : new Uint8Array()),
    },
    deposerOctets: async (url, octets) => void deposes.set(url.replace("depot://", ""), octets),
    rendreJpeg: async ({ ratio, cle }) => void rendus.push({ ratio, format: "jpeg", cle }),
    fichiers: { obtenir: async (id: string) => fichiers.get(id), enregistrer: async (f: Fichier) => (fichiers.set(f.id, f), f) } as never,
    maintenant: () => "2026-12-02T08:00:00.000Z",
    segment: "dev",
  };
  return { deps, fichiers, deposes, rendus };
}

describe("G3 · visuel du post de collaborateur", () => {
  it("photo rangée dans R2 (stockage), deux JPEG (1:1 et 4:5), id de fichier rendu selon le réseau", async () => {
    const f = faux();
    const r = await fabriquerVisuelCollaborateur(collab, "instagram", f.deps);
    expect(r?.visuelId).toBeTruthy();
    expect([...f.deposes.keys()].some((k) => k.includes("/collaborateurs/") && k.includes("photo-"))).toBe(true);
    expect(f.rendus.map((x) => x.ratio).sort()).toEqual(["1:1", "4:5"]);
    expect([...f.fichiers.values()].every((x) => x.mime === "image/jpeg" && x.statut === "pret")).toBe(true);
    const insta = f.fichiers.get(r!.visuelId)!;
    expect([insta.largeur, insta.hauteur]).toEqual([1080, 1350]);
    const lin = await fabriquerVisuelCollaborateur(collab, "linkedin", f.deps);
    expect(f.fichiers.get(lin!.visuelId)!.hauteur).toBe(1080);
  });
  it("rejeu : aucun second rendu", async () => {
    const f = faux();
    await fabriquerVisuelCollaborateur(collab, "instagram", f.deps);
    const n = f.rendus.length;
    await fabriquerVisuelCollaborateur(collab, "instagram", f.deps);
    expect(f.rendus.length).toBe(n);
  });
  it("photo changée ⇒ nouvel identifiant (visuel refait)", async () => {
    const a = faux({ photo: new Uint8Array([1, 2, 3]) });
    const b = faux({ photo: new Uint8Array([9, 9, 9]) });
    const ra = await fabriquerVisuelCollaborateur(collab, "linkedin", a.deps);
    const rb = await fabriquerVisuelCollaborateur(collab, "linkedin", b.deps);
    expect(ra!.visuelId).not.toBe(rb!.visuelId);
  });
  it("refus sans rendu : prénom vide, prix, mot interdit dans le lieu", async () => {
    for (const mauvais of [{ ...collab, prenom: " " }, { ...collab, lieu: "à 49 €" }, { ...collab, lieu: "Aucun gain garanti" }]) {
      const f = faux();
      expect(await fabriquerVisuelCollaborateur(mauvais, "linkedin", f.deps)).toBeNull();
      expect(f.rendus).toHaveLength(0);
    }
  });
  it("Grenoble s'écrit « en Isère » sur l'image (la garde d'envoi refuse le mot)", async () => {
    const f = faux();
    const propsVues: string[] = [];
    const rendre = f.deps.rendreJpeg;
    f.deps.rendreJpeg = async (a) => (propsVues.push(a.proprietes.lieu), rendre(a));
    expect(await fabriquerVisuelCollaborateur({ ...collab, lieu: "Grenoble" }, "linkedin", f.deps)).not.toBeNull();
    expect(propsVues).toEqual(["en Isère", "en Isère"]);
  });
  it("rendu qui n'est pas un JPEG ⇒ null, rien d'enregistré", async () => {
    const f = faux({ octetsRendu: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]) });
    expect(await fabriquerVisuelCollaborateur(collab, "linkedin", f.deps)).toBeNull();
    expect(f.fichiers.size).toBe(0);
  });
  it("photo illisible ⇒ null", async () => {
    const f = faux();
    f.deps.telechargerPhoto = async () => null;
    expect(await fabriquerVisuelCollaborateur(collab, "linkedin", f.deps)).toBeNull();
  });
  it("clés et ids déterministes, sous collaborateurs/", () => {
    const e = createHash("sha256").update("x").digest("hex");
    expect(cleVisuelCollaborateur("dev", collab.cle, e, "1:1")).toMatch(/^studio\/dev\/collaborateurs\/aaaaaaaaaaaaaaaa\/.+\.jpg$/);
    expect(idFichierVisuelCollaborateur(e, "4:5")).toBe(idFichierVisuelCollaborateur(e, "4:5"));
    expect(idFichierVisuelCollaborateur(e, "4:5")).not.toBe(idFichierVisuelCollaborateur(e, "1:1"));
  });
});
