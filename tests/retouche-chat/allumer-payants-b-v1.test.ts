/**
 * ALLUMER-PAYANTS-b-v1 · deux réglages allumés par défaut, avec des doubles (aucun appel réel, aucun réseau) :
 *  - `retoucheChat.facecamAnimee` : absent = allumé ; `false` écrit = éteint (toute autre valeur écrite aussi) ; une lecture
 *    qui lève = éteint (défaut sûr). « Appliquer » reste la retouche gratuite : aucun plafond de dépense n'est touché.
 *  - `retoucheChat.coller` : absent = allumé (la zone « coller des opérations » est rendue) ; `false` écrit = éteint.
 * Les autres générateurs (`avocat`, `image-video`, `tutoriel-outil`, `video-longue`) restent éteints quand le réglage est absent ;
 * la démo reste allumée. `facecamAnimeeExtraits` et `sansGenerateur` ne bougent pas (leur propre filet les couvre).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const etat = vi.hoisted(() => ({
  coller: undefined as unknown,
  panne: false,
  plan: null as unknown,
  lecturesReglage: 0,
  lecturesPlan: 0,
}));

const fetchEspion = vi.fn(async () => {
  throw new Error("réseau interdit dans ce test");
});

vi.mock("server-only", () => ({}));
vi.mock("@/services/retouche-chat/generateurs-studio", () => ({
  retoucheChatActifServeur: async () => true,
  portsGenerateurStudio: () => ({
    lireVersionChoisie: async () => {
      etat.lecturesPlan++;
      return etat.plan ? { versionId: "v1", plan: etat.plan } : null;
    },
  }),
}));
vi.mock("@/services/_commun", () => ({
  lireParametre: async (id: string, defaut: unknown) => {
    if (id !== "retoucheChat.coller") return defaut;
    etat.lecturesReglage++;
    if (etat.panne) throw new Error("base en panne");
    // Même contrat que le vrai `lireParametre` : `null` vaut absent (`?? defaut`).
    return etat.coller ?? defaut;
  },
}));

import { PLAN_DEMO } from "@/briques/plan-scenes/demo";
import { validerPlan } from "@/briques/plan-scenes/validateur";
import { RetoucheChatGenerateur } from "@/components/retouche-chat/RetoucheChatGenerateur";
import { CLES_REGLAGE_RETOUCHE, GENERATEURS_RETOUCHE, retoucheChatActif, type LireReglage } from "@/services/retouche-chat/generateurs";

const plan = validerPlan(PLAN_DEMO, { mots: PLAN_DEMO.mots, format: PLAN_DEMO.format, facecam: false }).plan;
const absent: LireReglage = async (_cle, defaut) => defaut;
/** Double de `lireParametre` : `v ?? defaut`, comme la vraie lecture (`null` = absent). */
const stocke = (v: unknown): LireReglage => async (_cle, defaut) => (v ?? defaut) as typeof defaut;
const rendre = async () => renderToStaticMarkup((await RetoucheChatGenerateur({ videoId: "v", formatId: "facecam-animee" }))!);

beforeEach(() => {
  etat.coller = undefined;
  etat.panne = false;
  etat.plan = plan;
  etat.lecturesReglage = 0;
  etat.lecturesPlan = 0;
  fetchEspion.mockClear();
  vi.stubGlobal("fetch", fetchEspion);
});

afterEach(() => vi.unstubAllGlobals());

describe("ALLUMER-PAYANTS-b-v1 · retoucheChat.facecamAnimee", () => {
  it("la clé est celle du générateur, et elle est dans la liste des allumés par défaut", () => {
    expect(CLES_REGLAGE_RETOUCHE["facecam-animee"]).toBe("retoucheChat.facecamAnimee");
  });

  it("absent (undefined ou null) → allumé ; `false` écrit → éteint ; autre écrit ou lecture qui lève → éteint ; `true` → allumé", async () => {
    expect(await retoucheChatActif("facecam-animee", absent)).toBe(true);
    expect(await retoucheChatActif("facecam-animee", stocke(null)), "null = absent").toBe(true);
    expect(await retoucheChatActif("facecam-animee", stocke(false)), "false écrit").toBe(false);
    for (const v of ["true", "false", 1, 0, {}]) expect(await retoucheChatActif("facecam-animee", stocke(v)), JSON.stringify(v)).toBe(false);
    expect(await retoucheChatActif("facecam-animee", async () => { throw new Error("panne"); }), "lecture qui lève").toBe(false);
    expect(await retoucheChatActif("facecam-animee", stocke(true))).toBe(true);
  });

  it("les autres générateurs restent éteints à l'absence ; la démo reste allumée", async () => {
    for (const g of GENERATEURS_RETOUCHE.filter((x) => x !== "facecam-animee" && x !== "demo-facecam")) {
      expect(await retoucheChatActif(g, absent), g).toBe(false);
    }
    expect(await retoucheChatActif("demo-facecam", absent)).toBe(true);
  });

  it("aucun appel réel ni réseau : les doubles suffisent", () => {
    expect(fetchEspion).not.toHaveBeenCalled();
  });
});

describe("ALLUMER-PAYANTS-b-v1 · retoucheChat.coller", () => {
  it("absent (undefined ou null) → allumé : la zone de collage est rendue et le plan est lu", async () => {
    expect(await rendre()).toContain("Collez ici les opérations");
    expect(etat.lecturesReglage).toBe(1);
    expect(etat.lecturesPlan).toBe(1);
    expect(fetchEspion).not.toHaveBeenCalled();
  });

  it("`false` écrit → éteint : aucune zone, aucun plan lu", async () => {
    etat.coller = false;
    expect(await rendre()).not.toContain("Collez ici les opérations");
    expect(etat.lecturesReglage).toBe(1);
    expect(etat.lecturesPlan).toBe(0);
  });

  it("lecture qui lève → éteint (défaut sûr) : la page se rend sans la zone", async () => {
    etat.panne = true;
    expect(await rendre()).not.toContain("Collez ici les opérations");
    expect(etat.lecturesPlan).toBe(0);
  });
});
