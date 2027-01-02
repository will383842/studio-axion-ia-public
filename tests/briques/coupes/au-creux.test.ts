/** B-07 : couper au creux du son, jamais dans un mot. Son fabriqué : aucune voix, aucun média. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { calculerCoupes } from "@/briques/coupes";
import { lireMesureSon, poserAuCreux, recalerCoupesAuCreux, type MesureSon } from "@/briques/coupes/au-creux";
import type { CoupeFacecam } from "@/domaine/facecam";
import { passerCommande, scenarioNu, type Scenario } from "../../facecam/aide-chaine";

vi.mock("@/briques/coupes", async (importOriginal) => {
  const vrai = await importOriginal<typeof import("@/briques/coupes")>();
  return { ...vrai, calculerCoupes: vi.fn(vrai.calculerCoupes) };
});

/** Mesure fabriquée : `niveau` (dB) partout, puis des plages ; la parole suit les plages marquées `parole`. */
function mesure(duree: number, plages: { de: number; a: number; db: number; parole?: number; silence?: boolean }[] = [], niveau = -20): MesureSon {
  const pasSec = 0.01;
  const pasParole = 0.032;
  const dans = (t: number) => plages.find((p) => t >= p.de && t < p.a);
  return {
    pasSec,
    energieDb: Array.from({ length: Math.round(duree / pasSec) }, (_, i) => dans((i + 0.5) * pasSec)?.db ?? niveau),
    silences: plages.filter((p) => p.silence).map((p) => ({ debutSec: p.de, finSec: p.a })),
    parole: { pasSec: pasParole, probabilite: Array.from({ length: Math.ceil(duree / pasParole) }, (_, i) => dans((i + 0.5) * pasParole)?.parole ?? 0.9) },
  };
}

const coupe = (type: CoupeFacecam["type"], debutSec: number, finSec: number, libelle?: string): CoupeFacecam => ({ id: `${type}-${Math.round(debutSec * 100)}`, type, debutSec, finSec, ...(libelle ? { libelle } : {}) });
const mot = (mot: string, debutSec: number, finSec: number) => ({ mot, debutSec, finSec });
/** Deux mots gardés autour d'un blanc : « les » finit à 1,00 s, « puis » commence à 2,00 s. */
const MOTS = [mot("les", 0.5, 1.0), mot("puis", 2.0, 2.5)];
const recaler = (coupes: CoupeFacecam[], m: MesureSon | undefined, mots = MOTS, dureeSec = 3) => recalerCoupesAuCreux({ coupes, mesureSon: m, motsGardes: mots, dureeSec, imagesParSec: 25 });

const SILENCE = { db: -70, parole: 0.05, silence: true };

describe("poserAuCreux", () => {
  const m = mesure(3, [{ de: 1.1, a: 1.9, ...SILENCE }]);

  it("va au pas le plus bas dans le rayon ; à égalité, au plus proche puis au plus tôt", () => {
    expect(poserAuCreux(1.06, m, { rayonSec: 0.08, min: 1, max: 1.96 })).toEqual({ point: 1.105, sur: true });
    // 1,50 est entre deux pas de même niveau (1,495 et 1,505) : le plus tôt.
    expect(poserAuCreux(1.5, m, { rayonSec: 0.08, min: 1, max: 1.96 })).toEqual({ point: 1.495, sur: true });
  });

  it("ne sort jamais de [min, max]", () => {
    expect(poserAuCreux(1.06, m, { rayonSec: 0.08, min: 1, max: 1.09 }).point).toBeLessThanOrEqual(1.09);
    expect(poserAuCreux(1.12, m, { rayonSec: 0.08, min: 1.15, max: 1.9 }).point).toBeGreaterThanOrEqual(1.15);
  });

  it("aucun pas dans la plage : point inchangé, non sûr", () => {
    expect(poserAuCreux(1.06, m, { rayonSec: 0.08, min: 2.4, max: 2.5 })).toEqual({ point: 1.06, sur: false });
  });

  it("énergie basse mais parole probable : pas sûr", () => {
    const chuchote = mesure(3, [{ de: 1.1, a: 1.9, db: -70, parole: 0.5, silence: true }]);
    expect(poserAuCreux(1.2, chuchote, { rayonSec: 0.08, min: 1, max: 2 }).sur).toBe(false);
  });

  it("sans mesure de parole : jamais sûr", () => {
    expect(poserAuCreux(1.2, { ...m, parole: null }, { rayonSec: 0.08, min: 1, max: 2 }).sur).toBe(false);
  });
});

describe("recalerCoupesAuCreux", () => {
  it("une fin en « s » ou « f » n'est plus rognée : la coupe part après le souffle de la consonne", () => {
    // La consonne s'entend jusqu'à 1,10 s alors que la transcription finit le mot à 1,00 s.
    const m = mesure(3, [{ de: 1.0, a: 1.1, db: -35, parole: 0.6 }, { de: 1.1, a: 1.9, ...SILENCE }]);
    const r = recaler([coupe("silence", 1.08, 1.88, "Blanc de 0,8 s")], m);
    expect(r.doutes).toEqual([]);
    expect(r.coupes[0].debutSec).toBeGreaterThanOrEqual(1.1);
    expect(r.coupes[0].id).toBe("silence-108");
  });

  it("bruit de rue : un fond élevé mais sans parole reste un creux sûr", () => {
    const m = mesure(3, [{ de: 1.1, a: 1.9, db: -32, parole: 0.1, silence: true }], -18);
    const r = recaler([coupe("silence", 1.08, 1.88)], m);
    expect(r.doutes).toEqual([]);
    expect(r.coupes[0].debutSec).toBe(1.12);
  });

  it("blanc ou hésitation avec parole probable : pas de coupe, un doute aux bornes d'origine", () => {
    const m = mesure(3);
    const coupes = [coupe("silence", 1.08, 1.92), coupe("hesitation", 2.6, 2.88)];
    const r = recaler(coupes, m);
    expect(r.coupes).toEqual([]);
    expect(r.doutes).toEqual(coupes);
  });

  it.each(["debut", "fin", "reprise", "consigne"] as const)("%s incertaine : coupée comme aujourd'hui", (type) => {
    const c = coupe(type, 1.08, 1.92);
    expect(recaler([c], mesure(3))).toEqual({ coupes: [c], doutes: [] });
  });

  it("sans détecteur de parole ou sans mesure : les coupes d'aujourd'hui", () => {
    const coupes = [coupe("silence", 1.08, 1.92)];
    const m = mesure(3, [{ de: 1.1, a: 1.9, ...SILENCE }]);
    expect(recaler(coupes, { ...m, parole: null })).toEqual({ coupes, doutes: [] });
    expect(recaler(coupes, undefined)).toEqual({ coupes, doutes: [] });
  });

  it("une coupe plus courte que 160 ms garde son identifiant", () => {
    const m = mesure(3, [{ de: 1.0, a: 2.0, ...SILENCE }]);
    const r = recaler([coupe("silence", 1.08, 1.2)], m);
    expect(r.coupes.map((c) => c.id)).toEqual(["silence-108"]);
  });

  it("moins de 50 % de recouvrement : la coupe d'origine est gardée, bornes et identifiant", () => {
    // Deux creux étroits, loin de la coupe de 80 ms : déplacée, elle n'aurait plus rien de commun avec elle.
    const m = mesure(3, [{ de: 1.25, a: 1.28, ...SILENCE }, { de: 1.34, a: 1.38, ...SILENCE }]);
    const c = coupe("silence", 1.2, 1.28);
    expect(recaler([c], m).coupes).toEqual([c]);
  });

  it("le bord ne rentre jamais dans un mot gardé, même après l'arrondi à l'image", () => {
    const mots = [mot("les", 0.5, 1.03), mot("puis", 1.95, 2.5)];
    const m = mesure(3, [{ de: 0.9, a: 2.1, ...SILENCE }]);
    const [c] = recaler([coupe("silence", 1.08, 1.92)], m, mots).coupes;
    expect(c.debutSec).toBeGreaterThanOrEqual(1.03);
    expect(c.finSec).toBeLessThanOrEqual(1.95);
  });

  it("les bords à 0, à la fin de la prise, ou communs à deux coupes ne bougent pas", () => {
    const m = mesure(3, [{ de: 0, a: 0.4, ...SILENCE }, { de: 1.1, a: 1.9, ...SILENCE }, { de: 2.6, a: 3, ...SILENCE }]);
    const r = recaler([coupe("debut", 0, 0.36), coupe("reprise", 1.12, 1.48), coupe("hesitation", 1.52, 1.88), coupe("fin", 2.8, 3)], m);
    expect(r.doutes).toEqual([]);
    expect(r.coupes[0].debutSec).toBe(0);
    expect(r.coupes[1].finSec).toBe(1.48);
    expect(r.coupes[2].debutSec).toBe(1.52);
    expect(r.coupes[3].finSec).toBe(3);
  });

  it("le libellé n'est recalculé que si les bornes ont bougé", () => {
    const m = mesure(3, [{ de: 1.2, a: 1.9, ...SILENCE }]);
    const [c] = recaler([coupe("silence", 1.16, 1.88, "Blanc de 9,9 s")], m).coupes;
    expect(c.debutSec).toBe(1.24);
    expect(c.libelle).toBe("Blanc de 0,6 s");
    const fixe = coupe("silence", 1.48, 1.52, "Blanc de 9,9 s");
    expect(recaler([fixe], mesure(3, [{ de: 1.4, a: 1.6, ...SILENCE }]), [mot("les", 0.5, 1.48), mot("puis", 1.52, 2.5)]).coupes).toEqual([fixe]);
  });

  it("une coupe rétablie reste rétablie : l'identifiant ne change pas quand la borne bouge", () => {
    const m = mesure(3, [{ de: 1.2, a: 1.9, ...SILENCE }]);
    const [c] = recaler([coupe("silence", 1.16, 1.88)], m).coupes;
    expect(c.debutSec).not.toBe(1.16);
    expect(c.id).toBe("silence-116");
  });

  it("ne modifie pas ses entrées", () => {
    const coupes = [coupe("silence", 1.16, 1.88, "Blanc de 0,7 s")];
    const copie = structuredClone(coupes);
    recaler(coupes, mesure(3, [{ de: 1.2, a: 1.9, ...SILENCE }]));
    expect(coupes).toEqual(copie);
  });
});

describe("lireMesureSon", () => {
  const bonne = mesure(1);

  it("rend une mesure bien formée, parole absente comprise", () => {
    expect(lireMesureSon(bonne)).toEqual(bonne);
    expect(lireMesureSon({ ...bonne, parole: null })?.parole).toBeNull();
  });

  it("champ absent ou illisible : pas de mesure", () => {
    for (const brut of [undefined, null, "x", {}, { ...bonne, pasSec: 0 }, { ...bonne, energieDb: "x" }, { ...bonne, energieDb: [null] }, { ...bonne, silences: [{}] }, { ...bonne, parole: { pasSec: 0, probabilite: [] } }]) {
      expect(lireMesureSon(brut)).toBeUndefined();
    }
  });
});

describe("la chaîne face caméra", () => {
  beforeEach(() => void vi.mocked(calculerCoupes).mockClear());
  const mesureLue = mesure(60);

  /** `allume` : le style de la commande ; `lire` : ce que rend le dépôt pour le fichier de la transcription. */
  async function passer(allume: boolean, lire: () => Promise<unknown> = async () => ({ version: 1, mesureSon: mesureLue })) {
    const lues: string[] = [];
    const scenario: Scenario = () => {
      const m = scenarioNu();
      if (allume) m.commande.styles = { ...m.commande.styles, styleVerrouille: { coupes: { coupeAuCreux: true } } } as unknown as typeof m.commande.styles;
      m.deps.lireJsonGz = async (cle) => (lues.push(cle), lire());
      return m;
    };
    vi.mocked(calculerCoupes).mockClear();
    const r = await passerCommande(scenario);
    return { ...r, lues: lues.filter((c) => c.includes("transcription")), entree: vi.mocked(calculerCoupes).mock.calls[0][0] as unknown as { mesureSon?: MesureSon; regles: Record<string, unknown> } };
  }

  it("réglage éteint : aucune lecture de plus et même résultat", async () => {
    const r = await passer(false);
    expect(r.etat.fini).toBe(true);
    expect(r.lues).toEqual([]);
    expect(r.entree).not.toHaveProperty("mesureSon");
    expect(r.entree.regles).not.toHaveProperty("coupeAuCreux");
    const sans = await passerCommande(scenarioNu);
    expect(r.etat).toEqual(sans.etat);
  });

  it("réglage allumé : la mesure du fichier de transcription arrive à calculerCoupes", async () => {
    const r = await passer(true);
    expect(r.lues).toHaveLength(1);
    expect(r.entree.mesureSon).toEqual(mesureLue);
    expect(r.entree.regles.coupeAuCreux).toBe(true);
  });

  it.each([
    ["illisible", async () => Promise.reject(new Error("fichier illisible"))],
    ["ancien, sans mesure", async () => ({ version: 1, mots: [] })],
  ] as const)("fichier %s : les coupes d'aujourd'hui", async (_cas, lire) => {
    const r = await passer(true, lire);
    expect(r.etat.fini).toBe(true);
    expect(r.entree).not.toHaveProperty("mesureSon");
    expect(r.entree.regles).not.toHaveProperty("coupeAuCreux");
    expect(r.etat.coupes).toEqual((await passer(false)).etat.coupes);
  });
});

describe("B-07 · branchement dans calculerCoupes", () => {
  const mots = [mot("bonjour", 0.5, 1.0), mot("puis", 2.0, 2.5)];
  const entree = { mots, dureeSec: 2.9 };
  /** Parole probable partout dans le blanc : aucun bord n'est sûr. */
  const incertaine = mesure(2.9);

  it("réglage absent : la mesure ne change rien", async () => {
    const { calculerCoupes: vrai } = await vi.importActual<typeof import("@/briques/coupes")>("@/briques/coupes");
    expect(vrai({ ...entree, mesureSon: incertaine })).toEqual(vrai(entree));
    expect(vrai({ ...entree, regles: { coupeAuCreux: true } })).toEqual(vrai(entree));
  });

  it("bord incertain : le blanc reste dans la vidéo et devient un doute", () => {
    const sans = calculerCoupes(entree);
    const blanc = sans.coupes.find((c) => c.type === "silence")!;
    const avec = calculerCoupes({ ...entree, mesureSon: incertaine, regles: { coupeAuCreux: true } });
    expect(avec.coupes.map((c) => c.id)).not.toContain(blanc.id);
    expect(avec.doutes).toEqual([{ ...blanc, niveau: "doute", raisons: ["parole-probable"] }]);
    expect(avec.gardes.some((g) => g.debutSec <= blanc.debutSec && g.finSec >= blanc.finSec)).toBe(true);
    expect(avec.dureeSortieSec).toBeGreaterThan(sans.dureeSortieSec);
  });

  it("bords sûrs : la coupe bouge avant le calcul des passages gardés, identifiant gardé", () => {
    const sans = calculerCoupes(entree).coupes.find((c) => c.type === "silence")!;
    const calme = mesure(2.9, [{ de: sans.debutSec + 0.06, a: sans.debutSec + 0.07, ...SILENCE, db: -90 }, { de: 0, a: 2.9, ...SILENCE }]);
    const avec = calculerCoupes({ ...entree, mesureSon: calme, regles: { coupeAuCreux: true } });
    const c = avec.coupes.find((x) => x.id === sans.id)!;
    expect(c.debutSec).toBeGreaterThan(sans.debutSec);
    expect(avec.gardes).toContainEqual(expect.objectContaining({ finSec: c.debutSec }));
  });
});
