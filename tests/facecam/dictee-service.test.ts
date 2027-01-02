/** X-19a : dictée maison. Son de synthèse (quelques octets fabriqués), aucune vraie voix, aucun réseau. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DemandeFacecam, EtatTravailFacecam, FournisseurFacecam } from "@/fournisseurs/facecam";
import { reinitialiserDepots } from "@/donnees/memoire";
import { ecrireParametre } from "@/services/_commun";

const session = { ouverte: true };
const journal: string[] = [];
vi.mock("server-only", () => ({}));
vi.mock("@/services/auth", () => ({
  exigerSession: async () => {
    if (!session.ouverte) throw new Error("sans session");
    return { id: "s-1" };
  },
}));
vi.mock("@/services/_commun", async (original) => ({
  ...(await original<typeof import("@/services/_commun")>()),
  journaliser: async (_type: string, message: string) => void journal.push(message),
}));

const { DICTEE, dicteePossible, nettoyerDictee, transcrireRemarque } = await import("@/services/dictee-facecam");
type Deps = NonNullable<Parameters<typeof transcrireRemarque>[3]>;

const WEBM = [0x1a, 0x45, 0xdf, 0xa3];
const son = (entete: number[] = WEBM, taille = 64) => {
  const o = new Uint8Array(taille);
  o.set(entete);
  return new Blob([o], { type: "audio/webm" });
};
const mots = (texte: string) => texte.split(" ").map((mot, i) => ({ mot, debutSec: i, finSec: i + 0.5 }));
const fini = (texte: string): EtatTravailFacecam => ({ statut: "termine", resultat: { transcriptionCle: "", dureeSec: 5, mots: texte ? mots(texte) : [] } });

function monde(suivis: EtatTravailFacecam[] = [fini("plus de lumière")], plus: Partial<Deps> = {}) {
  const objets = new Set<string>();
  const appels: string[] = [];
  const demandes: DemandeFacecam[] = [];
  const annules: string[] = [];
  let horloge = 0;
  const facecam = {
    id: "studio-aligneur",
    mode: "reel",
    async soumettre(_route: string, demande: DemandeFacecam) {
      demandes.push(demande);
      appels.push("aligneur");
      return { statut: "en_file" };
    },
    async suivre() {
      appels.push("aligneur");
      return suivis.length > 1 ? suivis.shift()! : suivis[0]!;
    },
    async annuler(_route: string, id: string) {
      annules.push(id);
      return true;
    },
  } as unknown as FournisseurFacecam;
  const deps: Deps = {
    facecam,
    capacite: async () => true,
    stockage: {
      urlDepot: async (cle) => `stockage://depot/${cle}`,
      urlLecture: async (cle) => `stockage://lecture/${cle}`,
      supprimer: async (cle) => void objets.delete(cle),
    },
    deposer: async (url) => {
      appels.push("stockage");
      objets.add(url.replace("stockage://depot/", ""));
    },
    attendre: async (ms) => void (horloge += ms),
    horloge: () => horloge,
    ...plus,
  };
  return { deps, objets, appels, demandes, annules, duree: () => horloge };
}

beforeEach(async () => {
  reinitialiserDepots();
  session.ouverte = true;
  journal.length = 0;
  await ecrireParametre("facecam.retours", true);
  await ecrireParametre("facecam.ecranUnique", true);
});

describe("le texte", () => {
  it("rend les mots dits, sans les « euh » ni les mots redits", async () => {
    const m = monde([{ statut: "en_cours", progression: 10 }, fini("Euh, je je voudrais, hum, plus de lumière.")]);
    expect(await transcrireRemarque(null, son(), 6, m.deps)).toEqual({ etat: "texte", texte: "je voudrais, plus de lumière." });
    expect(m.objets.size).toBe(0);
    expect(nettoyerDictee(mots("nous nous voyons d' accord"))).toBe("nous nous voyons d'accord");
  });

  it("demande un travail éphémère, prioritaire, d'une minute au plus", async () => {
    const m = monde();
    await transcrireRemarque(null, son(), 6, m.deps);
    expect(m.demandes[0]!.parametres).toMatchObject({ ephemere: true, rang: 0, dureeMaxSec: 60 });
    expect(m.demandes[0]!.source).toMatch(/^stockage:\/\/lecture\/facecam\/dictees\/[\w-]+\.webm$/);
    expect(m.demandes[0]!.depots).toBeUndefined();
  });

  it.each([["", "vide"], ["euh hum", "que des hésitations"], ["[musique]", "un seul bruit"], ["...", "sans lettre"]])("« %s » (%s) : incompris", async (texte) => {
    expect(await transcrireRemarque(null, son(), 6, monde([fini(texte)]).deps)).toEqual({ etat: "incompris" });
  });

  it("coupe à 300 caractères à la fin d'un mot, et le dit", async () => {
    const r = await transcrireRemarque(null, son(), 50, monde([fini(Array.from({ length: 100 }, (_, i) => `mot${i}`).join(" "))]).deps);
    expect(r).toMatchObject({ etat: "texte", coupe: true });
    const { texte } = r as { texte: string };
    expect(texte.length).toBeLessThanOrEqual(300);
    expect(texte).toMatch(/ mot\d+$/);
  });
});

describe("le son ne reste nulle part", () => {
  const cas: [string, () => ReturnType<typeof monde>][] = [
    ["réussite", () => monde()],
    ["refus de l'aligneur", () => monde([{ statut: "echec", erreur: { code: "refuse", reessayable: false, message: "La dictée dépasse une minute." } }])],
    ["panne du suivi", () => {
      const m = monde();
      m.deps.facecam.suivre = async () => {
        throw new Error("panne");
      };
      return m;
    }],
    ["délai dépassé", () => monde([{ statut: "en_file" }])],
    ["arrêt pendant le dépôt", () => {
      const m = monde();
      const deposer = m.deps.deposer;
      m.deps.deposer = async (...a) => {
        await deposer(...a);
        throw new Error("arrêt");
      };
      return m;
    }],
  ];

  it.each(cas)("%s : zéro objet sous facecam/dictees/", async (_nom, fabriquer) => {
    const m = fabriquer();
    await transcrireRemarque(null, son(), 6, m.deps).catch(() => undefined);
    expect(m.appels).toContain("stockage");
    expect([...m.objets]).toEqual([]);
  });

  it("effacement raté : deux réessais, puis une ligne au journal avec la seule clé", async () => {
    const essais: string[] = [];
    const m = monde();
    m.deps.stockage!.supprimer = async (cle) => {
      essais.push(cle);
      throw new Error("refus");
    };
    await transcrireRemarque(null, son(), 6, m.deps);
    expect(essais).toHaveLength(3);
    expect(journal).toEqual([`Son de dictée non effacé : ${essais[0]}`]);
  });
});

describe("le serveur occupé", () => {
  it("après 45 s, « occupé » et le travail est annulé", async () => {
    const m = monde([{ statut: "en_file" }]);
    expect(await transcrireRemarque(null, son(), 6, m.deps)).toEqual({ etat: "occupe" });
    expect(m.duree()).toBeGreaterThanOrEqual(DICTEE.attenteMaxMs);
    expect(m.duree()).toBeLessThan(DICTEE.attenteMaxMs + 2000);
    expect(m.annules).toHaveLength(1);
  });

  it("une dictée à la fois : la seconde est « occupé », sans rien déposer", async () => {
    let liberer!: () => void;
    const porte = new Promise<void>((ok) => (liberer = ok));
    const premiere = monde();
    const deposer = premiere.deps.deposer;
    premiere.deps.deposer = async (...a) => {
      await porte;
      await deposer(...a);
    };
    const en_cours = transcrireRemarque(null, son(), 6, premiere.deps);
    await new Promise((ok) => setTimeout(ok, 10));
    const seconde = monde();
    expect(await transcrireRemarque(null, son(), 6, seconde.deps)).toEqual({ etat: "occupe" });
    expect(seconde.appels).toEqual([]);
    liberer();
    expect((await en_cours).etat).toBe("texte");
    expect((await transcrireRemarque(null, son(), 6, monde().deps)).etat).toBe("texte");
  });
});

describe("refus avant tout dépôt", () => {
  it.each<[string, Blob, number, RegExp]>([
    ["61 secondes", son(), 61, /une minute/],
    ["durée illisible", son(), Number.NaN, /une minute/],
    ["trop lourd", son(WEBM, 900_001), 30, /trop lourd/],
    ["octets d'un autre type", son([0x25, 0x50, 0x44, 0x46]), 6, /pas un enregistrement/],
  ])("%s", async (_nom, blob, duree, phrase) => {
    const m = monde();
    await expect(transcrireRemarque(null, blob, duree, m.deps)).rejects.toThrow(phrase);
    expect(m.appels).toEqual([]);
  });

  it.each([
    ["MP4", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70], "mp4"],
    ["Ogg", [0x4f, 0x67, 0x67, 0x53], "ogg"],
  ])("%s est accepté, reconnu à ses premiers octets", async (_nom, entete, extension) => {
    const m = monde();
    await transcrireRemarque(null, son(entete), 6, m.deps);
    expect(m.demandes[0]!.source.endsWith(`.${extension}`)).toBe(true);
  });

  it("sans session : refus", async () => {
    session.ouverte = false;
    const m = monde();
    await expect(transcrireRemarque(null, son(), 6, m.deps)).rejects.toThrow("sans session");
    expect(m.appels).toEqual([]);
  });

  it("une vidéo qui n'existe pas : refus", async () => {
    const m = monde();
    await expect(transcrireRemarque("inconnue", son(), 6, m.deps)).rejects.toThrow(/introuvable/);
    expect(m.appels).toEqual([]);
  });

  it.each(["facecam.retours", "facecam.ecranUnique"])("%s éteint : pas de dictée", async (cle) => {
    await ecrireParametre(cle, false);
    const m = monde();
    expect(await dicteePossible(m.deps)).toBe(false);
    await expect(transcrireRemarque(null, son(), 6, m.deps)).rejects.toThrow(/pas disponible/);
    expect(m.appels).toEqual([]);
  });

  it("capacité absente, ou aligneur simulé : pas de dictée", async () => {
    expect(await dicteePossible(monde(undefined, { capacite: async () => false }).deps)).toBe(false);
    const m = monde();
    expect(await dicteePossible({ ...m.deps, facecam: { ...m.deps.facecam, mode: "simulation" } })).toBe(false);
    expect(await dicteePossible(m.deps)).toBe(true);
  });
});
