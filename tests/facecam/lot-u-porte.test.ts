/** LOT-U · la porte par laquelle l'écran et le chat écrivent un réglage face caméra. Dépôts en mémoire. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { estReservee } from "@/domaine/facecam-allumage";
import { REGLAGES_FACECAM } from "@/domaine/facecam-reglages";

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");
const { ecrireReglageFacecam } = await import("@/services/reglages-facecam");

beforeEach(() => reinitialiserDepots());
const lu = (cle: string) => lireParametre<unknown>(cle, null);

describe("ecrireReglageFacecam", () => {
  it.each(["ecran", "chat"] as const)("%s : une clé réservée ne s'allume pas, rien n'est écrit", async (par) => {
    await expect(ecrireReglageFacecam("facecam.coutNonBloquant", true, par)).rejects.toThrow("ni à l'écran ni au chat");
    expect(await lu("facecam.coutNonBloquant")).toBeNull();
  });

  it("éteindre une clé réservée reste permis ; une liste de formats masqués peut rétrécir, pas grandir", async () => {
    await ecrireReglageFacecam("facecam.coutNonBloquant", false);
    expect(await lu("facecam.coutNonBloquant")).toBe(false);
    await ecrireParametre("formats.masques", ["podcast", "facecam-animee"]);
    await ecrireReglageFacecam("formats.masques", ["podcast"]);
    expect(await lu("formats.masques")).toEqual(["podcast"]);
    await expect(ecrireReglageFacecam("formats.masques", ["podcast", "facecam-animee"])).rejects.toThrow("ni à l'écran ni au chat");
  });

  it("une clé hors registre ne s'allume pas", async () => {
    await expect(ecrireReglageFacecam("facecam.inventee", true)).rejects.toThrow("n'existe pas");
  });

  it("clé non réservée : écrite telle quelle, comme avant, tous réglages éteints", async () => {
    for (const [cle, valeur] of [["facecam.vosMots.liste", ["Essai"]], ["facecam.decorIa", { actif: true }], ["facecam.remarques.v-1", []], ["facecam.seuilAlerteCentimes", 100], ["facecamAnimee.accordEssaiReel", true], ["logosOutils.decisions", []], ["facecamAnimee.ameliorerPrise", true], ["facecam.habitudes", []], ["facecam.look", { a: 1 }]] as const) {
      expect(estReservee(cle), cle).toBe(false);
      await ecrireReglageFacecam(cle, valeur);
      expect(await lu(cle)).toEqual(valeur);
    }
  });
});

describe("les écritures du studio passent par la porte", () => {
  /**
   * Mémoires tenues par le studio, et « Mon style » : `facecam.styleVerrouille` est réservée au registre, mais sa valeur
   * est le style que la personne enregistre à l'écran. La faire passer par la porte refuserait cet enregistrement.
   */
  const INTERNES = ["facecam.attentesMontage", "facecam.fil.", "facecam.styleVerrouille"];
  it("aucune écriture directe d'une clé du registre ailleurs", () => {
    const cles = REGLAGES_FACECAM.map((r) => (r.motif ? r.cle.slice(0, -1) : r.cle));
    const deRegistre = (v: string) => REGLAGES_FACECAM.some((r, i) => (r.motif ? v.startsWith(cles[i]!) : v === r.cle)) && !INTERNES.some((x) => v.startsWith(x));
    const fichiers = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" }).split("\n").filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."));
    const constantes = new Map<string, string>();
    const sources = fichiers.map((f) => [f, readFileSync(f, "utf8")] as const);
    const motif = /const ([A-Za-z_]\w*)(?:\s*:[^=\n]+)?\s*=\s*["`]([^"`$\n]+)["`]/g;
    for (const [, s] of sources) for (const m of s.matchAll(motif)) constantes.set(m[1]!, m[2]!);
    const directes = sources.flatMap(([f, s]) => {
      const ici = new Map([...s.matchAll(motif)].map((m) => [m[1]!, m[2]!]));
      return [...s.matchAll(/\becrireParametre\(\s*(["`][^"`$]*|\w+)/g)]
        .map((m) => (/^["`]/.test(m[1]!) ? m[1]!.slice(1) : (ici.get(m[1]!) ?? constantes.get(m[1]!) ?? "")))
        .filter(deRegistre)
        .map((cle) => `${f} : ${cle}`);
    });
    expect(directes).toEqual([]);
  });
});

describe("« Mon style », seule donnée réservée que le produit écrit", () => {
  it("le style s'enregistre, tous réglages éteints", async () => {
    const { ecrireStyle, lireStyleCourant } = await import("@/services/style-facecam");
    expect(estReservee("facecam.styleVerrouille")).toBe(true);
    const avant = await lireStyleCourant();
    const apres = await ecrireStyle({ ...avant, nomAffiche: "Essai" }, avant.numero);
    expect((await lireStyleCourant()).nomAffiche).toBe("Essai");
    expect(apres.numero).toBe(avant.numero + 1);
  });
});
