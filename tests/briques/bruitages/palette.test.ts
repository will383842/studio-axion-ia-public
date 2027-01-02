import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PALETTE, sonValide } from "@/briques/bruitages/palette";

const INTERFACE = "studio-rendu/compositions/interface-claire/sons";
/** Identifiant du son → fichier du dépôt dont il porte l'empreinte. */
const FICHIERS: Record<string, string> = {
  "clic-1": `${INTERFACE}/click_001.wav`,
  "clic-2": `${INTERFACE}/click_002.wav`,
  "coche-1": `${INTERFACE}/tick_002.wav`,
  "ding-1": `${INTERFACE}/ding-2.wav`,
  "feutre-1": `${INTERFACE}/feutre.wav`,
  "goutte-1": `${INTERFACE}/drop_003.wav`,
  "souffle-1": "public/bruitages/illustration-forte-1.wav",
  "souffle-2": "public/bruitages/illustration-forte-3.wav",
  "frappe-1": "public/bruitages/chiffre-1.wav",
  "grave-1": "public/bruitages/impact-1.wav",
};

/** Durée d'un WAV PCM lue dans ses blocs « fmt » et « data ». */
function dureeWav(b: Buffer): number {
  let debit = 0;
  for (let i = 12; i + 8 <= b.length; i += 8 + b.readUInt32LE(i + 4) + (b.readUInt32LE(i + 4) % 2)) {
    const nom = b.toString("ascii", i, i + 4);
    if (nom === "fmt ") debit = b.readUInt32LE(i + 16);
    if (nom === "data") return b.readUInt32LE(i + 4) / debit;
  }
  throw new Error("pas un WAV");
}

describe("palette des dix bruitages (D-11)", () => {
  it("dix sons, dans l'ordre, tous valides et sans doublon", () => {
    expect(PALETTE.map((s) => s.id)).toEqual(Object.keys(FICHIERS));
    expect(PALETTE.map((s) => s.role)).toEqual(["clic", "clic", "coche", "ding", "feutre", "goutte", "souffle", "souffle", "frappe", "grave"]);
    expect(PALETTE.filter((s) => !sonValide(s))).toEqual([]);
    expect(new Set(PALETTE.map((s) => s.sha256)).size).toBe(10);
  });

  it("chaque empreinte et chaque durée sont relues sur le disque", () => {
    for (const s of PALETTE) {
      const octets = readFileSync(join(process.cwd(), FICHIERS[s.id]!));
      expect(createHash("sha256").update(octets).digest("hex"), s.id).toBe(s.sha256);
      expect(Math.abs(dureeWav(octets) - s.dureeSec), s.id).toBeLessThan(0.002);
    }
  });

  it("clé vide : rôle absent ; une clé donnée désigne un fichier servi", () => {
    for (const s of PALETTE) {
      if (!s.cle) continue;
      expect(s.cle).toBe(`/${FICHIERS[s.id]!.replace("public/", "")}`);
      expect(existsSync(join(process.cwd(), "public", s.cle))).toBe(true);
    }
    expect(PALETTE.filter((s) => !s.cle).map((s) => s.role)).toEqual(["clic", "clic", "coche", "ding", "feutre", "goutte"]);
  });

  it("sans source, sans licence, sans empreinte ou trop long : écarté", () => {
    const s = PALETTE[0]!;
    expect(sonValide({ ...s, source: " " })).toBe(false);
    expect(sonValide({ ...s, licence: "" as never })).toBe(false);
    expect(sonValide({ ...s, sha256: "" })).toBe(false);
    expect(sonValide({ ...s, dureeSec: 0.41 })).toBe(false);
    expect(sonValide({ ...s, dureeSec: Number.NaN })).toBe(false);
  });
});
