/** D-10, étape 5 : le service de rendu range les captures reçues ; une capture douteuse est retirée, jamais un rendu arrêté. */
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { phrasesBilanCaptures } from "@/moteurs/montage-facecam/captures-animation";
import { CAPTURE_MAX_OCTETS, retirerCapturesAbsentes, telechargerCapturesV4 } from "../../studio-rendu/src/operations/medias-plaquettes-v4";
import { capacitesRendu, VERSION } from "../../studio-rendu/src/capacites";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]);
const ranger = async (entrees: Record<string, string>, contenus: Record<string, Buffer>) => {
  const dossier = mkdtempSync(join(tmpdir(), "cap-"));
  const noms = await telechargerCapturesV4(entrees, dossier, async (url, fichier) => {
    if (!contenus[url]) throw new Error("introuvable");
    writeFileSync(fichier, contenus[url]);
  });
  return { noms: [...noms].sort(), fichiers: readdirSync(dossier).sort() };
};

describe("D-10 · les captures au service de rendu", () => {
  it("PNG et JPEG sont rangés sous « capture-<nom> »", async () => {
    expect(await ranger({ "capture:a.png": "u1", "capture:b.jpg": "u2", "broll:v4-0-0.mp4": "u3" }, { u1: PNG, u2: JPG })).toEqual({ noms: ["capture-a.png", "capture-b.jpg"], fichiers: ["capture-a.png", "capture-b.jpg"] });
  });

  it("nom qui sort du dossier, type faux, plus de 10 Mo, lecture en panne : rien de gardé, aucune erreur", async () => {
    const gros = Buffer.concat([PNG, Buffer.alloc(CAPTURE_MAX_OCTETS)]);
    const entrees = { "capture:../x.png": "ok", "capture:a/b.png": "ok", "capture:t.png": "jpg", "capture:g.png": "gros", "capture:p.png": "absent" };
    expect(await ranger(entrees, { ok: PNG, jpg: Buffer.from("texte"), gros })).toEqual({ noms: [], fichiers: [] });
  });

  it("la plaquette sans image est retirée et comptée ; les autres ne bougent pas", () => {
    const elements = [{ id: "Chrono" }, { id: "capture-inclinee", medias: ["capture-a.png"] }, { id: "capture-inclinee", medias: ["capture-b.png"] }];
    expect(retirerCapturesAbsentes(elements, new Set(["capture-a.png"]))).toEqual({ elements: elements.slice(0, 2), retirees: 1 });
  });

  it("la capacité suit l'opération, la version a monté", () => {
    expect(capacitesRendu(["facecam-animation"])).toContain("facecam-animation.captures");
    expect(capacitesRendu(["composition"])).not.toContain("facecam-animation.captures");
    expect(Number(VERSION)).toBeGreaterThan(6);
  });

  it("le bilan nomme la capture, nom borné à 60 caractères", () => {
    expect(phrasesBilanCaptures({ montrees: 1, absentes: [], illisibles: [], noms: {} })).toEqual(["1 capture montrée."]);
    expect(phrasesBilanCaptures({ montrees: 0, absentes: [{ id: "c", raison: "introuvable" }], illisibles: ["d"], noms: { c: "x".repeat(80), d: "Réglages" } })).toEqual([
      `Capture « ${"x".repeat(60)} » : je n'ai pas retrouvé la phrase.`,
      "Capture « Réglages » : le texte est trop petit pour être lu sur un téléphone. Recadrez-la.",
    ]);
    expect(phrasesBilanCaptures({ montrees: 0, absentes: [{ id: "e", raison: "pas-de-place" }], illisibles: [], noms: { e: "Écran" } })).toEqual(["Capture « Écran » : pas de place pour la montrer à ce moment."]);
    expect(phrasesBilanCaptures({ montrees: 0, absentes: [], illisibles: [], noms: {} })).toEqual([]);
  });
});
