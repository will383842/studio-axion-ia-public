/** S4 : rédaction automatique d'un guide pour chaque nouveau mot (tout simulé, aucun réseau). */
import { describe, expect, it, vi } from "vitest";
import { motVersSite } from "@/domaine/guide-reseau/cibles-contrat";
import { PREFIXE_PARAM_REDACTION, identifiantMot } from "@/services/guides-redaction";
import { PARAM_AUTO_COMPTEUR, PARAM_AUTO_VERROU, PREFIXE_PARAM_AUTO, plafondAutoParJour, redigerGuidesManquants, type DepsFabrique } from "@/services/guides-fabrique";

const ENV_ALLUME = { GUIDES_FABRIQUE_ECRAN: "true", GUIDES_REDACTION_ENABLED: "true", GUIDES_REDACTION_AUTO_ENABLED: "true" };
const T0 = Date.parse("2026-12-03T10:00:00.000Z");

function monter(opts: { env?: Record<string, string>; mots?: string[]; refus?: string; initial?: Record<string, unknown>; liaisons?: { mot: string; reseau: string; actif: boolean; codeCible: string }[]; horloge?: { t: number } } = {}) {
  const magasin = new Map<string, unknown>(Object.entries(opts.initial ?? {}));
  const horloge = opts.horloge ?? { t: T0 };
  const n = { rediger: 0, alertes: 0 };
  const d: DepsFabrique = {
    env: opts.env ?? ENV_ALLUME,
    lireParametre: async (id) => magasin.get(id) ?? null,
    ecrireParametre: async (id, v) => void magasin.set(id, v),
    journaliser: async () => {},
    maintenant: () => new Date(horloge.t).toISOString(),
    rediger: vi.fn(async (mot: string) => {
      n.rediger++;
      if (opts.refus) return { ok: false, raison: opts.refus } as never;
      magasin.set(PREFIXE_PARAM_REDACTION + identifiantMot(mot)!, { versions: [{ version: 1, statut: "À valider" }] });
      return { ok: true, version: 1, statut: "À valider", empreinte: "x" } as never;
    }),
    envoyer: async () => ({ issue: "fabrique", pages: 1, phrase: "" }) as never,
    creerElement: async () => ({ ok: true }) as never,
    lireLiaisons: async () => (opts.liaisons ?? []) as never,
    lierInactif: async () => ({ ok: true }) as never,
    listerMots: async () => opts.mots ?? ["facture"],
    alerter: async () => void n.alertes++,
  };
  return { d, n, magasin, horloge };
}

describe("S4 · rédaction automatique des guides", () => {
  it("interrupteur éteint (ou autre que « true ») → 0 appel", async () => {
    for (const env of [{}, { ...ENV_ALLUME, GUIDES_REDACTION_AUTO_ENABLED: "TRUE" }, { ...ENV_ALLUME, GUIDES_REDACTION_ENABLED: "" }, { ...ENV_ALLUME, GUIDES_FABRIQUE_ECRAN: "" }]) {
      const { d, n } = monter({ env });
      expect(await redigerGuidesManquants(d)).toEqual({ appels: 0 });
      expect(n.rediger).toBe(0);
    }
  });

  it("deux passages de suite → 1 seul appel (le mot a alors un guide)", async () => {
    const { d, n } = monter();
    await redigerGuidesManquants(d);
    await redigerGuidesManquants(d);
    expect(n.rediger).toBe(1);
  });

  it("plafond du jour atteint → 0 appel ; le jour suivant (Paris) repart", async () => {
    const { d, n, horloge } = monter({ initial: { [PARAM_AUTO_COMPTEUR]: { jour: "2026-12-03", n: 3 } } });
    await redigerGuidesManquants(d);
    expect(n.rediger).toBe(0);
    horloge.t = T0 + 24 * 3600 * 1000;
    await redigerGuidesManquants(d);
    expect(n.rediger).toBe(1);
  });

  it("plafond réglable : 0 éteint, valeur invalide = 3", () => {
    expect(plafondAutoParJour({ GUIDES_AUTO_PLAFOND_JOUR: "0" })).toBe(0);
    expect(plafondAutoParJour({ GUIDES_AUTO_PLAFOND_JOUR: "10" })).toBe(10);
    for (const v of ["11", "-1", "2.5", "abc", "", " 4"]) expect(plafondAutoParJour({ GUIDES_AUTO_PLAFOND_JOUR: v })).toBe(3);
    expect(plafondAutoParJour({})).toBe(3);
  });

  it("mot déjà doté d'un guide, mot « GUIDE » et mot déjà lié sur le site → sautés", async () => {
    const { d, n } = monter({
      mots: ["GUIDE", "facture", "devis", "contrat"],
      initial: { [PREFIXE_PARAM_REDACTION + identifiantMot("facture")!]: { versions: [{ version: 1 }] } },
      liaisons: [{ mot: motVersSite("devis")!, reseau: "tous", actif: true, codeCible: "c" }],
    });
    await redigerGuidesManquants(d);
    expect(n.rediger).toBe(1);
    expect(d.rediger).toHaveBeenCalledWith("contrat");
  });

  it("verrou de moins de 15 min → rien ; plus ancien → le passage a lieu", async () => {
    const recent = monter({ initial: { [PARAM_AUTO_VERROU]: { id: "x", depuis: new Date(T0 - 5 * 60000).toISOString() } } });
    await redigerGuidesManquants(recent.d);
    expect(recent.n.rediger).toBe(0);
    const vieux = monter({ initial: { [PARAM_AUTO_VERROU]: { id: "x", depuis: new Date(T0 - 16 * 60000).toISOString() } } });
    await redigerGuidesManquants(vieux.d);
    expect(vieux.n.rediger).toBe(1);
    expect((vieux.magasin.get(PARAM_AUTO_VERROU) as { id: string }).id).toBe("");
  });

  it("refus de la garde d'argent → pas de tentative comptée, pas de compteur, passage arrêté", async () => {
    const { d, n, magasin } = monter({ refus: "plafond_atteint", mots: ["facture", "devis"] });
    expect(await redigerGuidesManquants(d)).toEqual({ appels: 0 });
    expect(n.rediger).toBe(1);
    expect(magasin.get(PREFIXE_PARAM_AUTO + identifiantMot("facture")!)).toMatchObject({ tentatives: 0 });
    expect(magasin.get(PARAM_AUTO_COMPTEUR)).toMatchObject({ n: 0 });
  });

  it("panne : tentative comptée, 24 h d'écart, 3 essais au plus, alerte au dernier", async () => {
    const { d, n, horloge } = monter({ refus: "panne_claude" });
    for (let i = 0; i < 6; i++) {
      await redigerGuidesManquants(d);
      horloge.t += 25 * 3600 * 1000;
    }
    expect(n.rediger).toBe(3);
    expect(n.alertes).toBe(1);
  });

  it("deux passages dans les 24 h après une panne → un seul appel", async () => {
    const { d, n, horloge } = monter({ refus: "panne_claude" });
    await redigerGuidesManquants(d);
    horloge.t += 3600 * 1000;
    await redigerGuidesManquants(d);
    expect(n.rediger).toBe(1);
  });
});
