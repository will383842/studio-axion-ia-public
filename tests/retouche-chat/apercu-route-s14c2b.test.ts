// S-14-c2b : la route du chat branche l'aperçu commun. Doubles seulement : aucun appel payant, aucune écriture, aucun réseau.
import { beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ porte: undefined as unknown, leve: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/services/auth", () => ({ sessionApi: async () => ({ id: "s" }) }));
vi.mock("@/services/retouche-chat/generateurs-studio", () => ({
  retoucheChatActifServeur: async () => true,
  portsGenerateurStudio: () => ports(),
}));
vi.mock("@/services/_commun", () => ({
  lireParametre: async (id: string, defaut: unknown) => {
    if (id === "retoucheChat.porteUnique") {
      if (etat.leve) throw new Error("panne");
      return etat.porte === undefined ? defaut : etat.porte;
    }
    return id === "retoucheChat.sansGenerateur" ? true : defaut;
  },
  depots: () => ({ versions: { obtenir: async () => null }, videos: { obtenir: async () => null } }),
}));
vi.mock("@/services/retouche-chat/studio", () => ({ portsStudio: () => ports() }));
vi.mock("@/services/retouche-chat/lecteur-studio", () => ({ avecLecteurStudio: async (_g: string, _v: string, p: unknown) => p }));

function ports() {
  return {
    appeler: async () => ({ texte: '{"operations":[]}' }),
    lireVersionChoisie: async () => null,
    enregistrerVersion: async () => ({ versionId: "x" }),
    choisirVersion: async () => undefined,
  };
}

import { POST } from "@/app/api/retouche-chat/route";

const poster = async (extra: Record<string, unknown>) => {
  const r = await POST(new Request("http://x/api/retouche-chat", { method: "POST", body: JSON.stringify({ action: "apercu", videoId: "v", demande: "zoom", ...extra }) }) as never);
  return { statut: r.status, json: (await r.json()) as Record<string, unknown> };
};

// « facecam-animee » passe par la branche S-05-b (clé de lecteur), les deux autres par le retour simple.
const GENERATEURS = ["avocat", "image-video", "facecam-animee"];

describe("S-14-c2b la route branche l'aperçu commun", () => {
  beforeEach(() => {
    etat.porte = undefined;
    etat.leve = false;
  });

  it("(a) porte éteinte : JSON identique à avant, avec et sans instantMs", async () => {
    for (const generateur of GENERATEURS) {
      etat.porte = undefined;
      etat.leve = false;
      const avant = await poster({ generateur });
      expect(avant.statut).toBe(200);
      expect(avant.json).not.toHaveProperty("commun");
      for (const [porte, leve] of [[undefined, false], ["true", false], [1, false], [undefined, true]] as const) {
        etat.porte = porte;
        etat.leve = leve;
        for (const extra of [{}, { instantMs: 12400 }, { instantMs: "12" }]) expect(await poster({ generateur, ...extra })).toEqual(avant);
      }
    }
  });

  it("(b) porte allumée et générateur donné : champ commun présent", async () => {
    etat.porte = true;
    for (const generateur of GENERATEURS) {
      const sortie = await poster({ generateur });
      expect(sortie.statut).toBe(200);
      expect(sortie.json.commun).toBeDefined();
    }
  });

  it("(c) instantMs invalide : 200 et instant null", async () => {
    etat.porte = true;
    for (const generateur of GENERATEURS) {
      for (const instantMs of ["12", -1]) {
        const sortie = await poster({ generateur, instantMs });
        expect(sortie.statut).toBe(200);
        expect(sortie.json.commun).toMatchObject({ instant: null });
      }
    }
  });

  it("(d) sans générateur et tutoriel-outil : pas de champ commun", async () => {
    etat.porte = true;
    for (const extra of [{}, { generateur: "tutoriel-outil" }]) {
      const sortie = await poster({ ...extra, instantMs: 0 });
      expect(sortie.statut).toBe(200);
      expect(sortie.json).not.toHaveProperty("commun");
    }
  });
});
