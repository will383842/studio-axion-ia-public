/** Guide livre S3 : rédaction et relecture au format v2 (Claude simulé, aucun réseau, aucune base). */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONSIGNE_V2, MODELE_RELECTURE_V2, PREFIXE_PARAM_REDACTION, identifiantMot, redigerBrouillonGuide, type DepsRedaction } from "@/services/guides-redaction";
import { PREFIXE_PARAM_RELECTURE, lireEtatRelecture } from "@/domaine/guides-pdf/pastille-guide";
import { empreinteGuide, estGuideV2 } from "@/domaine/guides-pdf/guide-contenu";
import type { ContenuGuideV2 } from "@/domaine/guides-pdf/guide-contenu-v2";
import { PREFIXE_PARAM_FABRIQUE } from "@/domaine/guides-pdf/guide-fabrique";
import { CONSIGNE_RELECTEUR_V2, CONSIGNE_REECRITURE_V2 } from "@/domaine/guides-pdf/relecture-guide";
import { projeterGuideV2EnV1 } from "@/domaine/guides-pdf/controles-guide-v2";
import { depsRelectureReelles, relireId, validerGuide, type DepsFabrique } from "@/services/guides-fabrique";

const appelerMock = vi.hoisted(() => vi.fn());
vi.mock("@/fournisseurs/claude/appel-redaction", async (orig) => ({ ...(await orig<typeof import("@/fournisseurs/claude/appel-redaction")>()), appelerClaudeRedaction: appelerMock }));
vi.mock("@/services/guides-redaction", async (orig) => ({ ...(await orig<typeof import("@/services/guides-redaction")>()), choisirCleClaudeRedaction: async () => "cle" }));

const LIVRE = (JSON.parse(readFileSync("tests/fixtures/guide-v2-exemple.json", "utf8")) as { contenu: ContenuGuideV2 }).contenu;
const NOTES = (n: number) => JSON.stringify({ notes: { exactitude: 5, ton: 5, clarte: n, utilite: 4, prudence: 5 }, defauts: n <= 3 ? ["La clarté du chapitre deux est insuffisante."] : [] });
const MOT = "facture";
const ID = identifiantMot(MOT)!;
const ENV_RELECTURE = { GUIDES_FABRIQUE_ECRAN: "true", GUIDES_RELECTURE_AUTO_ENABLED: "true", GUIDES_REDACTION_ENABLED: "true", GUIDES_FORMAT_LIVRE_ENABLED: "true" };

function monterRedaction(env: Record<string, string>, reponse: string) {
  const magasin = new Map<string, unknown>();
  const appels: { systeme: string; maxTokens: number; modele: string }[] = [];
  const d: DepsRedaction = {
    env,
    choisirCle: async () => "cle",
    appeler: async (r) => {
      appels.push({ systeme: r.systeme[0]!.texte, maxTokens: r.maxTokens, modele: r.modele });
      return { texte: reponse };
    },
    lireParametre: async (id) => magasin.get(id) ?? null,
    ecrireParametre: async (id, v) => void magasin.set(id, v),
    journaliser: async () => {},
    maintenant: () => "2026-12-03T10:00:00.000Z",
  };
  return { d, magasin, appels };
}

function monterRelecture(opts: { relectures: string[]; reecriture?: string }) {
  const magasin = new Map<string, unknown>();
  magasin.set(PREFIXE_PARAM_REDACTION + ID, { versions: [{ version: 1, statut: "À valider", empreinte: empreinteGuide(LIVRE), modele: "m", creeLe: "t", contenu: LIVRE }] });
  const n = { relire: 0, reecrire: 0, envoyer: 0 };
  const formats: (string | undefined)[] = [];
  const corps: unknown[] = [];
  const d: DepsFabrique = {
    env: ENV_RELECTURE,
    lireParametre: async (id) => magasin.get(id) ?? null,
    ecrireParametre: async (id, v) => void magasin.set(id, v),
    journaliser: async () => {},
    maintenant: () => "2026-12-03T10:00:00.000Z",
    rediger: async () => ({ ok: true, version: 1, statut: "À valider", empreinte: "x" }),
    envoyer: vi.fn(async (c) => {
      n.envoyer++;
      corps.push(c);
      return { issue: "fabrique", pages: 14, phrase: "" } as never;
    }),
    creerElement: async () => ({ ok: true }) as never,
    lireLiaisons: async () => [],
    lierInactif: async () => ({ ok: true }) as never,
    listerIdsRedaction: async () => [ID],
    relecture: {
      relire: async (r) => {
        formats.push(r.format);
        n.relire++;
        return opts.relectures[Math.min(n.relire - 1, opts.relectures.length - 1)]!;
      },
      reecrire: async () => {
        n.reecrire++;
        return opts.reecriture ?? JSON.stringify(LIVRE);
      },
    },
  };
  return { d, n, magasin, formats, corps };
}
const statut = (m: Map<string, unknown>) => (m.get(PREFIXE_PARAM_REDACTION + ID) as { versions: { statut: string }[] }).versions[0]!.statut;

beforeEach(() => appelerMock.mockReset());

describe("S3 · rédaction v2", () => {
  it("interrupteur allumé : consigne v2, 24000 jetons, livre enregistré « À valider » (schéma v2, chiffres du référentiel)", async () => {
    const { d, magasin, appels } = monterRedaction({ GUIDES_REDACTION_ENABLED: "true", GUIDES_FORMAT_LIVRE_ENABLED: "true" }, JSON.stringify(LIVRE));
    const r = await redigerBrouillonGuide(MOT, d);
    expect(r.ok).toBe(true);
    expect(appels).toEqual([{ systeme: CONSIGNE_V2, maxTokens: 24000, modele: "claude-sonnet-5-5" }]);
    const v = (magasin.get(PREFIXE_PARAM_REDACTION + ID) as { versions: { statut: string; contenu: never }[] }).versions[0]!;
    expect(v.statut).toBe("À valider");
    expect(estGuideV2(v.contenu)).toBe(true);
  });

  it("la consigne v2 interdit « généré par IA » et Grenoble, et réserve les pourcentages aux chiffres sourcés", () => {
    expect(CONSIGNE_V2).toMatch(/Grenoble/);
    expect(CONSIGNE_V2).toMatch(/généré par IA/);
    expect(CONSIGNE_V2).toMatch(/AUCUN signe « % » dans les paragraphes/);
    expect(CONSIGNE_V2).toMatch(/seulement dans le champ « chiffres »/);
  });

  it("le modèle ne choisit que des ref : la valeur, le libellé et la source viennent du référentiel", async () => {
    const REF = "insee-ia-10-49-salaries-2025";
    // Le modèle donne une ref réelle ET une valeur inventée : seule la ref compte.
    const reponse = { ...LIVRE, chiffres: [{ ref: REF, valeur: "99 %" }] };
    const { d, magasin } = monterRedaction({ GUIDES_REDACTION_ENABLED: "true", GUIDES_FORMAT_LIVRE_ENABLED: "true" }, JSON.stringify({ ...LIVRE, chiffres: [{ ref: REF }] }));
    const r = await redigerBrouillonGuide(MOT, d);
    expect(r.ok).toBe(true);
    const v = (magasin.get(PREFIXE_PARAM_REDACTION + ID) as { versions: { contenu: ContenuGuideV2 }[] }).versions[0]!.contenu;
    expect(v.chiffres[0]!.valeur).toBe("15 %");
    expect(v.chiffres[0]!.source).toContain("Insee");
    const m2 = monterRedaction({ GUIDES_REDACTION_ENABLED: "true", GUIDES_FORMAT_LIVRE_ENABLED: "true" }, JSON.stringify(reponse));
    expect((await redigerBrouillonGuide(MOT, m2.d)).ok).toBe(true);
    const v2 = (m2.magasin.get(PREFIXE_PARAM_REDACTION + ID) as { versions: { contenu: ContenuGuideV2 }[] }).versions[0]!.contenu;
    expect(v2.chiffres[0]!.valeur).toBe("15 %");
  });

  it("une ref inconnue : réponse illisible, rien n'est écrit", async () => {
    const { d, magasin } = monterRedaction({ GUIDES_REDACTION_ENABLED: "true", GUIDES_FORMAT_LIVRE_ENABLED: "true" }, JSON.stringify({ ...LIVRE, chiffres: [{ ref: "ref-qui-n-existe-pas" }] }));
    expect(await redigerBrouillonGuide(MOT, d)).toMatchObject({ ok: false, raison: "reponse_illisible" });
    expect(magasin.size).toBe(0);
  });

  it("un texte v1 est refusé en v2 (réponse illisible), rien n'est écrit", async () => {
    const { d, magasin } = monterRedaction({ GUIDES_REDACTION_ENABLED: "true", GUIDES_FORMAT_LIVRE_ENABLED: "true" }, JSON.stringify({ titre: "t", sections: [{ titre: "s", paragraphes: ["p"], puces: [] }] }));
    expect(await redigerBrouillonGuide(MOT, d)).toMatchObject({ ok: false, raison: "reponse_illisible" });
    expect(magasin.size).toBe(0);
  });

  it("interrupteur éteint (ou autre que « true ») : consigne et 8000 jetons du format v1, strictement inchangés", async () => {
    for (const valeur of [undefined, "", "TRUE", " true"]) {
      const env: Record<string, string> = { GUIDES_REDACTION_ENABLED: "true" };
      if (valeur !== undefined) env.GUIDES_FORMAT_LIVRE_ENABLED = valeur;
      const { d, appels } = monterRedaction(env, JSON.stringify({ titre: "Titre", sections: [{ titre: "Une", paragraphes: ["Un texte simple."], puces: [] }] }));
      const r = await redigerBrouillonGuide(MOT, d);
      expect(r.ok).toBe(true);
      expect(appels[0]!.maxTokens).toBe(8000);
      expect(appels[0]!.systeme).not.toBe(CONSIGNE_V2);
      expect(appels[0]!.systeme).toContain("3 à 8 sections");
    }
  });
});

describe("S3 · relecture v2", () => {
  it("v2 valide : notes toutes ≥ 4 → validé, puis fabriqué (corps schéma 2), le contrôle pur de relireId laisse passer", async () => {
    const { d, n, magasin, formats, corps } = monterRelecture({ relectures: [NOTES(5)] });
    expect(await relireId({ d, id: ID })).toBe("valide");
    expect(statut(magasin)).toBe("Validé");
    expect(n.reecrire).toBe(0);
    expect(formats).toEqual(["v2"]);
    expect(n.envoyer).toBe(1);
    expect(corps[0]).toMatchObject({ schema: 2, version: 1 });
    expect(magasin.get(PREFIXE_PARAM_FABRIQUE + ID)).toMatchObject({ version: 1 });
    expect(lireEtatRelecture(magasin.get(PREFIXE_PARAM_RELECTURE + ID))).toMatchObject({ etat: "valide" });
  });

  it("une note à 3 → réécriture, puis nouvelle relecture : validé", async () => {
    const { d, n, magasin } = monterRelecture({ relectures: [NOTES(3), NOTES(4)] });
    expect(await relireId({ d, id: ID })).toBe("valide");
    expect(n.reecrire).toBe(1);
    expect(n.relire).toBe(2);
    expect(statut(magasin)).toBe("Validé");
  });

  it("une note à 3 qui persiste → alerte après deux réécritures, rien n'est envoyé", async () => {
    const { d, n, magasin } = monterRelecture({ relectures: [NOTES(3)] });
    expect(await relireId({ d, id: ID })).toBe("alerte");
    expect(n.reecrire).toBe(2);
    expect(n.envoyer).toBe(0);
    expect(statut(magasin)).toBe("À valider");
    expect((magasin.get(PREFIXE_PARAM_RELECTURE + ID) as { raisons: string[] }).raisons.join(" ")).toContain("clarte");
  });

  it("verdict illisible (notes absentes, hors bornes ou non entières) → alerte, aucune réécriture", async () => {
    for (const brut of ["pas du json", JSON.stringify({ ok: true, defauts: [] }), JSON.stringify({ notes: { exactitude: 5, ton: 5, clarte: 5, utilite: 5 } }), JSON.stringify({ notes: { exactitude: 5, ton: 5, clarte: 5, utilite: 5, prudence: 9 } }), JSON.stringify({ notes: { exactitude: 5, ton: 5, clarte: 5, utilite: 5, prudence: 4.5 } })]) {
      const { d, n, magasin } = monterRelecture({ relectures: [brut] });
      expect(await relireId({ d, id: ID })).toBe("alerte");
      expect(n.reecrire + n.envoyer).toBe(0);
      expect(statut(magasin)).toBe("À valider");
    }
  });

  it("réécriture qui rend un texte hors schéma v2 → alerte", async () => {
    const { d, n } = monterRelecture({ relectures: [NOTES(2)], reecriture: JSON.stringify({ titre: "t", sections: [] }) });
    expect(await relireId({ d, id: ID })).toBe("alerte");
    expect(n.envoyer).toBe(0);
  });
});

describe("S3 · appels réels de relecture (Claude simulé)", () => {
  it("v2 : relecteur Opus, réécriture à 24000 jetons ; v1 : modèle et budgets inchangés", async () => {
    appelerMock.mockResolvedValue({ texte: "{}" });
    const deps = depsRelectureReelles("usine");
    await deps.relire({ consigne: CONSIGNE_RELECTEUR_V2, guide: "{}", format: "v2" });
    await deps.reecrire({ consigne: CONSIGNE_REECRITURE_V2, guide: "{}", defauts: ["x"], format: "v2" });
    await deps.relire({ consigne: "c", guide: "{}" });
    await deps.reecrire({ consigne: "c", guide: "{}", defauts: ["x"] });
    const req = appelerMock.mock.calls.map((c) => c[0] as { modele: string; maxTokens: number });
    expect(MODELE_RELECTURE_V2).toBe("claude-opus-5-5");
    expect(req[0]).toMatchObject({ modele: "claude-opus-5-5" });
    expect(req[1]).toMatchObject({ modele: "claude-sonnet-5-5", maxTokens: 24000 });
    expect(req[2]).toMatchObject({ modele: "claude-sonnet-5-5", maxTokens: 2000 });
    expect(req[3]).toMatchObject({ modele: "claude-sonnet-5-5", maxTokens: 8000 });
  });
});

describe("S3 · réécriture v2 et validation humaine", () => {
  it("réécriture qui rend des chiffres en {ref} seuls : hydratée depuis le référentiel, pas d'alerte", async () => {
    const reecrit = { ...LIVRE, chiffres: [{ ref: "insee-ia-10-49-salaries-2025" }] };
    const { d, n, magasin } = monterRelecture({ relectures: [NOTES(3), NOTES(5)], reecriture: JSON.stringify(reecrit) });
    expect(await relireId({ d, id: ID })).toBe("valide");
    expect(n.reecrire).toBe(1);
    const v = (magasin.get(PREFIXE_PARAM_REDACTION + ID) as { versions: { contenu: ContenuGuideV2 }[] }).versions[0]!.contenu;
    expect(v.chiffres[0]!.valeur).toBe("15 %");
  });

  it("verdict du relecteur tronqué (illisible) : alerte, rien n'est envoyé", async () => {
    const { d, n } = monterRelecture({ relectures: ['{"notes":{"exactitude":5,"ton"'] });
    expect(await relireId({ d, id: ID })).toBe("alerte");
    expect(n.envoyer).toBe(0);
  });

  const envEcran = { ...ENV_RELECTURE, GUIDES_RELECTURE_AUTO_ENABLED: "" };

  it("une personne valide le livre v2 complet depuis l'aperçu (empreinte), relecture auto éteinte", async () => {
    const { d, magasin } = monterRelecture({ relectures: [NOTES(5)] });
    d.env = envEcran;
    const r = await validerGuide({ mot: MOT, version: 1, empreinte: empreinteGuide(LIVRE), toutLu: true }, d);
    expect(r.ok).toBe(true);
    expect(statut(magasin)).toBe("Validé");
    expect(estGuideV2((magasin.get(PREFIXE_PARAM_REDACTION + ID) as { versions: { contenu: never }[] }).versions[0]!.contenu)).toBe(true);
  });

  it("un livre v2 envoyé par le navigateur sans empreinte est refusé, rien n'est écrit", async () => {
    const { d, magasin } = monterRelecture({ relectures: [NOTES(5)] });
    d.env = envEcran;
    const modifie = { ...LIVRE, conclusion: LIVRE.conclusion + " Texte choisi par le navigateur." };
    for (const contenu of [LIVRE, modifie]) {
      const r = await validerGuide({ mot: MOT, version: 1, contenu, toutLu: true }, d);
      expect(r).toMatchObject({ ok: false, raison: "format_livre_requis" });
      expect(r.phrase).toContain("depuis son aperçu");
    }
    expect(statut(magasin)).toBe("À valider");
  });

  it("une projection v1 ne remplace jamais un livre v2 : refus explicite, rien n'est écrit", async () => {
    const { d, magasin } = monterRelecture({ relectures: [NOTES(5)] });
    d.env = envEcran;
    const projection = projeterGuideV2EnV1(LIVRE);
    const r = await validerGuide({ mot: MOT, version: 1, contenu: projection, toutLu: true }, d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(["format_livre_requis", "texte_invalide"]).toContain(r.raison);
    expect(statut(magasin)).toBe("À valider");
    // Cas où la projection passe le schéma v1 : refus explicite du remplacement.
    const petit = { titre: "Titre du guide", sections: [{ titre: "Une", paragraphes: ["Un texte simple."], puces: [] }] };
    const r2 = await validerGuide({ mot: MOT, version: 1, contenu: petit, toutLu: true }, d);
    expect(r2).toMatchObject({ ok: false, raison: "format_livre_requis" });
    expect(statut(magasin)).toBe("À valider");
  });

  it("un livre v2 défectueux (contrôles complets) est refusé", async () => {
    const { d, magasin } = monterRelecture({ relectures: [NOTES(5)] });
    d.env = envEcran;
    const casse = { ...LIVRE, chiffres: [{ ref: "x", valeur: "1 %", libelle: "l", source: "s", url: "https://insee.fr/x", datePublication: "2026-01-01" }] };
    const r = await validerGuide({ mot: MOT, version: 1, contenu: casse, toutLu: true }, d);
    expect(r.ok).toBe(false);
    expect(statut(magasin)).toBe("À valider");
  });
});
