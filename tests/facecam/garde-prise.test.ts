/** X-18b : le domaine PUR de la garde des prises, et la table de ce qui est effacé ou gardé. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { clePriseValide, demandePrise, echeance, INVENTAIRE_PRISE, lireJoursGarde, modeReel } from "@/domaine/garde-prise";
import { cleDeDepot } from "@/fournisseurs/r2/stockage";
import { cleResultat } from "@/moteurs/montage-facecam/chaine";

const sortDe = (cle: string) => INVENTAIRE_PRISE.filter((l) => l.motif.test(cle)).map((l) => l.sort);

describe("la clé d'une prise", () => {
  it("accepte la seule forme d'une prise", () => {
    expect(clePriseValide("studio/prod/rush/var-1/fic-1.mov")).toBe(true);
    expect(clePriseValide("studio/dev/rush/var_1/fic_1.mp4")).toBe(true);
  });

  it.each([
    "",
    "studio/prod/rush/",
    "studio/prod/rush/a",
    "studio/prod/rush/a/",
    "studio/prod/rush/a/../b.mov",
    "studio/prod/rush/a/b/c.mov",
    "facecam/v-01/x.mp4",
    "studio/prod/elements/a/b.mov",
    "studio/prod/element/a/b.mov",
    "studio/sauvegardes/base.sql",
    "studio/test/rush/a/b.mov",
    "/studio/prod/rush/a/b.mov",
    "studio/prod/rush/a/b.mov\n",
    "studio/prod/rush/a/b",
    "studio/prod/rush//b.mov",
    "studio/prod/rush/a/b.MOV",
    "studio/prod/rush/a/b.mov?x=1",
  ])("refuse %j", (cle) => {
    expect(clePriseValide(cle)).toBe(false);
  });
});

describe("les réglages lus", () => {
  it("les jours : entier de 7 à 365, sinon rien", () => {
    expect([7, 30, 365].map(lireJoursGarde)).toEqual([7, 30, 365]);
    for (const v of [null, undefined, 0, 6, 366, 30.5, "30", true, NaN]) expect(lireJoursGarde(v)).toBeNull();
  });

  it("le mode : seul « reel » exact est réel", () => {
    expect(modeReel("reel")).toBe(true);
    for (const v of [undefined, null, "Reel", "REEL", "reel ", "réel", true, 1, "a-blanc"]) expect(modeReel(v)).toBe(false);
  });
});

describe("l'échéance et le chat", () => {
  it("l'avis précède la question de 7 jours", () => {
    expect(echeance("2027-01-01T10:00:00.000Z", 30)).toEqual({ avis: "2027-01-24T10:00:00.000Z", question: "2027-01-31T10:00:00.000Z" });
  });

  it("comprend « garde ma prise » et « efface ma prise », rien de plus large", () => {
    for (const t of ["garde ma prise", "Garde la prise.", "conserve ma prise !", "n'efface pas ma prise", "N’efface pas la prise"]) expect(demandePrise(t)).toBe("garder");
    for (const t of ["efface ma prise", "Supprime la prise.", "effacez ma prise brute"]) expect(demandePrise(t)).toBe("effacer");
    for (const t of ["", "efface les hésitations de ma prise", "garde ma prise et change la musique", "ne garde pas ma prise", "efface la carte"]) expect(demandePrise(t)).toBeNull();
  });
});

describe("la table de ce qui est effacé", () => {
  it("seule la prise brute est effacée", () => {
    expect(INVENTAIRE_PRISE.filter((l) => l.sort === "efface")).toHaveLength(1);
    expect(sortDe("studio/prod/rush/var-1/fic-1.mov")).toEqual(["efface"]);
  });

  /** Noms écrits par les modules face caméra, relevés DANS LE CODE : un nom neuf absent de la table fait rougir. */
  function nomsEcrits(): string[] {
    const racine = join(__dirname, "../../src");
    const sources = [
      ...readdirSync(join(racine, "moteurs/montage-facecam"), { recursive: true }).map((f) => join("moteurs/montage-facecam", String(f))),
      ...readdirSync(join(racine, "fournisseurs/facecam")).map((f) => join("fournisseurs/facecam", f)),
      "services/monteur-facecam.ts",
      "services/decor-passages.ts",
      "services/effet-realiste-ia.ts",
      "services/video-longue-montage.ts",
      "services/retouche-chat/rendu-commun.ts",
    ].filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    const cles = new Set<string>();
    const gabarit = (s: string) => s.replace(/\$\{[^}]*\}/g, "1");
    for (const f of sources) {
      const texte = readFileSync(join(racine, f), "utf8");
      for (const m of texte.matchAll(/\bcle\((?:commande, )?([`"])((?:\$\{[^}]*\}|(?!\1).)+)\1\)/g)) cles.add(cleResultat({ videoId: "v-01" }, "ver-1", gabarit(m[2])));
      for (const m of texte.matchAll(/`(facecam\/(?:\$\{[^}]*\}|[^`$])+)`/g)) if (!m[1].includes("<")) cles.add(gabarit(m[1]));
    }
    return [...cles];
  }

  it("chaque nom de fichier écrit par un module face caméra est inscrit, et gardé", () => {
    const cles = nomsEcrits();
    expect(cles.length).toBeGreaterThan(15);
    // `cartes` et `effets` sont des préfixes de dossier ; `facecam/1/1` est la forme générale, sans nom propre ;
    // `1.jpg` (gabarit `${i.nom}.jpg`) est le nom d'une image de contrôle rendue par la simulation.
    const absentes = cles.filter((c) => !c.endsWith("/1") && !c.endsWith("/1.jpg") && !/\/(cartes|effets)$/.test(c) && sortDe(c).join() !== "garde");
    expect(absentes).toEqual([]);
  });

  it("les noms d'un nouvel essai ou d'un second tour sont reconnus aussi", () => {
    for (const nom of [
      "montage-t1.mov",
      "montage-1x1-t1-e1.mov",
      "vignette-1x1-e1.jpg",
      "image-10bits-e1.mp4",
      "image-10bits-formats-t2.mp4",
      "son-t1-e2.flac",
      "transcription-e1.json.gz",
      "piste-t1.json.gz",
      "points-t1.json.gz",
    ])
      expect(sortDe(cleResultat({ videoId: "v-01" }, "ver-1", nom)), nom).toEqual(["garde"]);
  });

  it("les noms composés ailleurs sont inscrits aussi", () => {
    for (const nom of [
      "image-10bits.mp4",
      "image-10bits-formats.mp4",
      "son.flac",
      "son.wav",
      "son-leger.m4a",
      "montage.mov",
      "montage-1x1.mov",
      "vignette.jpg",
      "vignette-16x9.jpg",
      "9x16.mp4",
      "9x16-master-sans-texte.mov",
      "transcription.json.gz",
      "transcription-recalee.json.gz",
      "points.json.gz",
      "piste.json.gz",
      "visage.json.gz",
      "masques.json.gz",
      "mots-montes.json.gz",
      "controle/visage-1.jpg",
      "effets/enveloppe-a-12.mp4",
      "effets/feutre-3-40.mp4",
      "video-longue-trav-1-16x9.mp4",
      "video-longue-plages/p1.mp4",
      "idr-plage0.mp4",
      "idr-recolle.mp4",
      "cartes/p1.json.gz",
    ])
      expect(sortDe(cleResultat({ videoId: "v-01" }, "ver-1", nom)), nom).toEqual(["garde"]);
    for (const c of ["facecam/v-01/apercus/effet-0.jpg", "facecam/v-01/cartes/p1.json.gz", "facecam/cartes/p1.json", "facecam/v-01/decor/trav-1"]) expect(sortDe(c), c).toEqual(["garde"]);
  });

  it("chaque type de dépôt du studio est inscrit", () => {
    const racine = join(__dirname, "../../src");
    const types = new Set<string>();
    for (const f of readdirSync(racine, { recursive: true }).map(String)) {
      if (!/\.tsx?$/.test(f) || f.endsWith(".test.ts")) continue;
      for (const m of readFileSync(join(racine, f), "utf8").matchAll(/(?:typeEntite:|TYPE_ENVOI =) *"([a-z-]+)"/g)) types.add(m[1]);
    }
    expect(types.size).toBeGreaterThan(5);
    for (const typeEntite of types) {
      const cle = cleDeDepot("prod", { fichierId: "fic-1", nom: "a.mp4", mime: "video/mp4", typeEntite, entiteId: "ent-1" });
      expect(sortDe(cle), typeEntite).toEqual([typeEntite === "rush" ? "efface" : "garde"]);
    }
  });

  it("un objet hors inventaire ne correspond à rien", () => {
    for (const c of ["facecam/v-01/ver-1/neuf.bin", "facecam/v-01/ver-1/autre.mov", "studio/prod/inconnu/a/b.mp4", "studio/sauvegardes/base.sql"]) expect(sortDe(c), c).toEqual([]);
  });
});
