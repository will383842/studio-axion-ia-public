/** Étiquettes de couleur d'un MOV ou MP4, lues par morceaux. Les fichiers sont fabriqués en mémoire. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { AVIS_DOLBY_5, AVIS_IMAGE_PLATE, AVIS_LOG, CADENCE_CONSEILLEE } from "@/domaine/avant-de-filmer";
import { avisDesEtiquettes, lireEtiquettes, type EtiquettesVideo, type LireMorceau } from "@/domaine/etiquettes-video";

const service = vi.hoisted(() => ({ taille: 0, url: "https://r2.exemple/prise" as string | null }));
vi.mock("@/services/fichiers", () => ({ urlFichier: async () => service.url }));
vi.mock("@/services/_commun", () => ({ depots: () => ({ fichiers: { obtenir: async () => ({ id: "f-1", taille: service.taille }) } }) }));
const { avisDeLaPrise } = await import("@/services/etiquettes-prise");

const octets = (...parties: (Uint8Array | number[] | string)[]): Uint8Array => {
  const tableaux = parties.map((p) => (typeof p === "string" ? new TextEncoder().encode(p) : Uint8Array.from(p)));
  const sortie = new Uint8Array(tableaux.reduce((n, t) => n + t.length, 0));
  let i = 0;
  for (const t of tableaux) {
    sortie.set(t, i);
    i += t.length;
  }
  return sortie;
};
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
const bloc = (nom: string, ...corps: (Uint8Array | number[] | string)[]) => {
  const c = octets(...corps);
  return octets(u32(c.length + 8), nom, c);
};
const zeros = (n: number) => new Array<number>(n).fill(0);

interface Piste {
  couleurs?: [number, number, number];
  codec?: string;
  genre?: "nclc" | "nclx";
  dolby?: number;
  profondeur?: number;
}

const piste = (nature: string, entree: Uint8Array) => bloc("trak", bloc("mdia", bloc("hdlr", zeros(8), nature, zeros(12)), bloc("minf", bloc("stbl", bloc("stsd", zeros(4), u32(1), entree)))));

function moov(o: Piste = {}): Uint8Array {
  const dedans = [
    ...(o.couleurs ? [bloc("colr", o.genre ?? "nclc", ...o.couleurs.map(u16))] : []),
    ...(o.dolby !== undefined ? [bloc("dvcC", [1, 0, o.dolby << 1, 0], zeros(20))] : []),
    ...(o.profondeur ? [bloc("hvcC", zeros(17), [0xf8 | (o.profondeur - 8)], zeros(5))] : []),
  ];
  return bloc("moov", bloc("mvhd", zeros(100)), piste("soun", bloc("mp4a", zeros(28))), piste("vide", bloc(o.codec ?? "hvc1", zeros(78), ...dedans)));
}

const FTYP = bloc("ftyp", "qt  ", zeros(4));
const GROS = 15 * 1024 * 1024 * 1024;
/** `mdat` déclaré de 15 Go (taille sur 8 octets), jamais écrit. */
const MDAT = octets(u32(1), "mdat", u32(Math.floor(GROS / 2 ** 32)), u32(GROS % 2 ** 32));

/** Fichier creux : des morceaux posés à des positions, des zéros ailleurs. */
function fichier(parties: [number, Uint8Array][], taille: number) {
  let lus = 0;
  const lire: LireMorceau = async (debut, longueur) => {
    const n = Math.max(0, Math.min(longueur, taille - debut));
    lus += n;
    const sortie = new Uint8Array(n);
    for (const [position, t] of parties) {
      const a = Math.max(debut, position);
      const b = Math.min(debut + n, position + t.length);
      if (b > a) sortie.set(t.subarray(a - position, b - position), a - debut);
    }
    return sortie;
  };
  return { lire, taille, lus: () => lus };
}

const moovALaFin = (m: Uint8Array) => {
  const apres = FTYP.length + GROS;
  return fichier([[0, FTYP], [FTYP.length, MDAT], [apres, m]], apres + m.length);
};
const moovAuDebut = (m: Uint8Array) => {
  const debutMdat = FTYP.length + m.length;
  return fichier([[0, FTYP], [FTYP.length, m], [debutMdat, MDAT]], debutMdat + GROS);
};
const etiquettes = async (o: Piste) => {
  const f = moovALaFin(moov(o));
  return lireEtiquettes(f.lire, f.taille);
};

describe("lireEtiquettes", () => {
  it.each([
    ["à la fin", moovALaFin],
    ["au début", moovAuDebut],
  ])("`moov` %s d'un fichier de 15 Go : moins de 40 Mo lus", async (_, poser) => {
    const f = poser(moov({ couleurs: [9, 2, 9], profondeur: 10 }));
    expect(await lireEtiquettes(f.lire, f.taille)).toEqual({ primaires: 9, transfert: 2, matrice: 9, dolbyVision: 0, codec: "hvc1", dixBits: true });
    expect(f.lus()).toBeLessThan(40 * 1024 * 1024);
    expect(f.lus()).toBeLessThan(4096);
  });

  it("`nclx`, profil Dolby, 8 bits, ProRes", async () => {
    expect(await etiquettes({ couleurs: [9, 18, 9], genre: "nclx", dolby: 8, profondeur: 10 })).toMatchObject({ transfert: 18, dolbyVision: 8 });
    expect(await etiquettes({ couleurs: [1, 1, 1], codec: "avc1" })).toMatchObject({ primaires: 1, codec: "avc1", dixBits: false });
    expect(await etiquettes({ codec: "apch" })).toMatchObject({ primaires: 0, transfert: 0, matrice: 0, dixBits: true });
  });

  it("fichier abîmé, coupé, vide ou sans image : null, rien ne lève", async () => {
    const m = moov({ couleurs: [9, 2, 9] });
    const entier = octets(FTYP, m);
    const essais: [Uint8Array, number][] = [
      [new Uint8Array(0), 0],
      [entier, entier.length - 20],
      [octets(FTYP, u32(3), "moov"), FTYP.length + 8],
      [octets(FTYP, u32(5000), "moov"), FTYP.length + 8],
      [octets("ceci n'est pas une vidéo du tout"), 32],
      [bloc("moov", piste("soun", bloc("mp4a", zeros(28)))), 0],
    ];
    for (const [t, taille] of essais) expect(await lireEtiquettes(fichier([[0, t]], taille || t.length).lire, taille)).toBeNull();
    // Un bloc intérieur qui déclare plus que son parent.
    const menteur = m.slice();
    menteur.set(u32(900_000), 8);
    expect(await lireEtiquettes(fichier([[0, menteur]], menteur.length).lire, menteur.length)).toBeNull();
    expect(await lireEtiquettes(async () => Promise.reject(new Error("panne")), 100)).toBeNull();
  });

  it("`moov` de plus de 32 Mo, ou plus de 200 blocs : abandon sans tout lire", async () => {
    const enorme = fichier([[0, octets(u32(40 * 1024 * 1024), "moov")]], 40 * 1024 * 1024);
    expect(await lireEtiquettes(enorme.lire, enorme.taille)).toBeNull();
    expect(enorme.lus()).toBeLessThan(4096);
    const libres = Array.from({ length: 300 }, () => bloc("free"));
    const t = octets(...libres, moov());
    expect(await lireEtiquettes(fichier([[0, t]], t.length).lire, t.length)).toBeNull();
  });
});

const E: EtiquettesVideo = { primaires: 9, transfert: 2, matrice: 9, dolbyVision: 0, codec: "hvc1", dixBits: true };
const PLATE = { contraste: 0.05, saturation: 0.05 };
const VIVE = { contraste: 0.25, saturation: 0.4 };

describe("avisDesEtiquettes", () => {
  it("BT.2020 sans courbe déclarée : log", () => {
    expect(avisDesEtiquettes(E)).toBe("log");
    expect(avisDesEtiquettes({ ...E, transfert: 0 })).toBe("log");
  });

  it("Dolby Vision profil 5 : son propre avis", () => {
    expect(avisDesEtiquettes({ ...E, dolbyVision: 5 })).toBe("dolby-5");
  });

  it.each([
    ["HLG", { transfert: 18 }],
    ["PQ", { transfert: 16 }],
    ["Dolby 8.4", { transfert: 18, dolbyVision: 8 }],
    ["BT.709", { primaires: 1, transfert: 1, matrice: 1 }],
    ["BT.2020 10 bits", { transfert: 14 }],
    ["BT.2020 12 bits", { transfert: 15 }],
  ])("%s : aucun avis, même image plate", (_, o) => {
    expect(avisDesEtiquettes({ ...E, ...o }, PLATE)).toBeNull();
  });

  it("aucune étiquette, 10 bits et image très plate : simple conseil", () => {
    const nu = { ...E, primaires: 0, transfert: 0, matrice: 0 };
    expect(avisDesEtiquettes(nu, PLATE)).toBe("image-plate");
    expect(avisDesEtiquettes(nu, VIVE)).toBeNull();
    expect(avisDesEtiquettes(nu)).toBeNull();
    expect(avisDesEtiquettes({ ...nu, dixBits: false }, PLATE)).toBeNull();
    expect(avisDesEtiquettes(null, PLATE)).toBeNull();
  });
});

describe("avant de filmer", () => {
  it("cadence conseillée et phrases", () => {
    expect(CADENCE_CONSEILLEE).toEqual({ normale: 30, siScintillement: 25 });
    expect(AVIS_LOG).toContain("désactivez Apple Log");
    expect(new Set([AVIS_LOG, AVIS_DOLBY_5, AVIS_IMAGE_PLATE]).size).toBe(3);
  });
});

describe("avisDeLaPrise (serveur)", () => {
  afterEach(() => vi.unstubAllGlobals());

  function servir(o: Piste, statut = 206) {
    const t = octets(FTYP, moov(o));
    service.taille = t.length;
    service.url = "https://r2.exemple/prise";
    const appel = vi.fn(async (_: string, init: RequestInit) => {
      const [, a, b] = /bytes=(\d+)-(\d+)/.exec((init.headers as Record<string, string>).range!)!;
      return new Response(t.slice(Number(a), Number(b) + 1), { status: statut });
    });
    vi.stubGlobal("fetch", appel);
    return appel;
  }

  it("lit le fichier reçu par plages et rend l'avis", async () => {
    const appel = servir({ couleurs: [9, 2, 9] });
    expect(await avisDeLaPrise("f-1")).toBe("log");
    expect(appel.mock.calls.length).toBeGreaterThan(1);
  });

  it("serveur en panne, plage ignorée, pas d'adresse : pas d'avis, jamais d'erreur", async () => {
    servir({ couleurs: [9, 2, 9] }, 200);
    expect(await avisDeLaPrise("f-1")).toBeNull();
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("panne")));
    expect(await avisDeLaPrise("f-1")).toBeNull();
    service.url = null;
    expect(await avisDeLaPrise("f-1")).toBeNull();
  });
});
