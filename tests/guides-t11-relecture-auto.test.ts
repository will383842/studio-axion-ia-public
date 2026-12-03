/** T11 PR3 : relecture automatique branchée après la rédaction (IA et site simulés, aucun réseau). */
import { describe, expect, it, vi } from "vitest";
import { PREFIXE_PARAM_REDACTION } from "@/services/guides-redaction";
import { PREFIXE_PARAM_RELECTURE, lireEtatRelecture } from "@/domaine/guides-pdf/pastille-guide";
import { empreinteGuide } from "@/domaine/guides-pdf/guide-contenu";
import { PREFIXE_PARAM_FABRIQUE } from "@/domaine/guides-pdf/guide-fabrique";
import { identifiantMot } from "@/services/guides-redaction";
import { depsRelectureReelles, redigerGuide, relireGuidesEnAttente, relireId, type DepsFabrique } from "@/services/guides-fabrique";
import { RefusArgentRedaction } from "@/fournisseurs/claude/appel-redaction";

const appelerMock = vi.hoisted(() => vi.fn());
vi.mock("@/fournisseurs/claude/appel-redaction", async (orig) => ({ ...(await orig<typeof import("@/fournisseurs/claude/appel-redaction")>()), appelerClaudeRedaction: appelerMock }));
vi.mock("@/services/guides-redaction", async (orig) => ({ ...(await orig<typeof import("@/services/guides-redaction")>()), choisirCleClaudeRedaction: async () => "cle" }));

const sec = (titre: string, texte: string) => ({ titre, paragraphes: [texte], puces: [] as string[] });
const SAIN = {
  titre: "Bien préparer sa facture",
  sections: [
    sec("Les mentions utiles", "Une facture claire évite surtout des relances : relisez chaque ligne."),
    sec("Le bon réflexe", "L'équipe comptable vérifie la date, le numéro et le destinataire avant l'envoi."),
    sec("Après l'envoi", "Notez la date d'envoi et prévoyez un rappel poli si besoin."),
  ],
};
const OK = JSON.stringify({ ok: true, defauts: [] });
const KO = JSON.stringify({ ok: false, defauts: ["Ton trop familier."] });
const MOT = "facture";
const ID = identifiantMot(MOT)!;

const HORLOGE = { t: Date.parse("2026-12-03T10:00:00.000Z") };
function monter(opts: { relectures?: string[] | Error; env?: Record<string, string>; contenu?: unknown; statut?: string } = {}) {
  const env = opts.env ?? { GUIDES_FABRIQUE_ECRAN: "true", GUIDES_RELECTURE_AUTO_ENABLED: "true", GUIDES_REDACTION_ENABLED: "true" };
  const magasin = new Map<string, unknown>();
  const contenu = opts.contenu ?? SAIN;
  magasin.set(PREFIXE_PARAM_REDACTION + ID, { versions: [{ version: 1, statut: opts.statut ?? "À valider", empreinte: empreinteGuide(contenu as never), modele: "m", creeLe: "t", contenu }] });
  const n = { relire: 0, reecrire: 0, envoyer: 0 };
  const rel = opts.relectures ?? [OK];
  const d: DepsFabrique = {
    env,
    lireParametre: async (id) => magasin.get(id) ?? null,
    ecrireParametre: async (id, v) => void magasin.set(id, v),
    journaliser: async () => {},
    maintenant: () => new Date(HORLOGE.t).toISOString(),
    rediger: async () => ({ ok: true, version: 1, statut: "À valider", empreinte: "x" }),
    envoyer: vi.fn(async () => {
      n.envoyer++;
      return { issue: "fabrique", pages: 4, phrase: "" } as never;
    }),
    creerElement: async () => ({ ok: true }) as never,
    lireLiaisons: async () => [],
    lierInactif: async () => ({ ok: true }) as never,
    listerIdsRedaction: async () => [ID],
    relecture: {
      relire: async () => {
        n.relire++;
        if (rel instanceof Error) throw rel;
        return rel[Math.min(n.relire - 1, rel.length - 1)];
      },
      reecrire: async () => {
        n.reecrire++;
        return JSON.stringify(SAIN);
      },
    },
  };
  return { d, n, magasin };
}
const statut = (m: Map<string, unknown>) => (m.get(PREFIXE_PARAM_REDACTION + ID) as { versions: { statut: string }[] }).versions[0]!.statut;

describe("T11 PR3 · relecture automatique", () => {
  it("valide → le guide passe Validé et part à la fabrication du PDF", async () => {
    const { d, n, magasin } = monter();
    expect(await relireId({ d, id: ID })).toBe("valide");
    expect(statut(magasin)).toBe("Validé");
    expect(n.envoyer).toBe(1);
    expect(magasin.get(PREFIXE_PARAM_FABRIQUE + ID)).toMatchObject({ version: 1 });
  });

  it("alerte → rien n'est envoyé, le guide reste « À valider », les raisons sont gardées", async () => {
    const { d, n, magasin } = monter({ relectures: [KO] }); // la réécriture rend un texte sain mais le relecteur refuse toujours
    expect(await relireId({ d, id: ID })).toBe("alerte");
    expect(n.envoyer).toBe(0);
    expect(statut(magasin)).toBe("À valider");
    expect(magasin.get(PREFIXE_PARAM_FABRIQUE + ID)).toBeUndefined();
    const garde = magasin.get(PREFIXE_PARAM_RELECTURE + ID) as { etat: string; raisons: string[] };
    expect(garde.etat).toBe("alerte");
    expect(garde.raisons.join(" ")).toContain("Ton trop familier");
  });

  it("interrupteur éteint → aucun appel de relecture, comportement d'avant", async () => {
    const { d, n, magasin } = monter({ env: { GUIDES_FABRIQUE_ECRAN: "true", GUIDES_REDACTION_ENABLED: "true" } });
    expect(await relireId({ d, id: ID })).toBe("interrupteur_eteint");
    expect(await relireGuidesEnAttente(d)).toEqual({ relus: 0 });
    const r = await redigerGuide(MOT, d);
    expect(r.ok && r.phrase).toContain("Relisez-le en entier");
    expect(n.relire + n.reecrire + n.envoyer).toBe(0);
    expect(statut(magasin)).toBe("À valider");
  });

  it("appel qui lève RefusArgentRedaction → aucun verdict gardé, relu au passage suivant", async () => {
    const { d, n, magasin } = monter({ relectures: new RefusArgentRedaction("claude-indisponible") });
    await expect(relireId({ d, id: ID })).resolves.toBe("indisponible");
    expect(n.envoyer).toBe(0);
    expect(statut(magasin)).toBe("À valider");
    expect(lireEtatRelecture(magasin.get(PREFIXE_PARAM_RELECTURE + ID))).toBeNull(); // attente seulement, aucun verdict
    // l'attente écoulée (15 min), le guide est repris : non figé
    HORLOGE.t += 16 * 60_000;
    expect(await relireGuidesEnAttente(d)).toEqual({ relus: 0 });
    expect(n.relire).toBe(2);
    // l'appel revient (après le délai doublé) : le guide est enfin relu et validé
    HORLOGE.t += 31 * 60_000;
    n.relire = 0;
    d.relecture = { relire: async () => OK, reecrire: async () => JSON.stringify(SAIN) };
    expect(await relireGuidesEnAttente(d)).toEqual({ relus: 1 });
    expect(statut(magasin)).toBe("Validé");
  });

  it("5 guides indisponibles : le passage s'arrête au premier, une seule tentative", async () => {
    HORLOGE.t = Date.parse("2026-12-03T10:00:00.000Z");
    const { d, n, magasin } = monter({ relectures: new RefusArgentRedaction("claude-indisponible") });
    const modele = magasin.get(PREFIXE_PARAM_REDACTION + ID);
    const ids = ["a", "b", "c", "d", "e"].map((x) => identifiantMot(`mot${x}`)!);
    for (const i of ids) magasin.set(PREFIXE_PARAM_REDACTION + i, modele);
    d.listerIdsRedaction = async () => ids;
    expect(await relireGuidesEnAttente(d)).toEqual({ relus: 0 });
    expect(n.relire).toBe(1);
  });

  it("deux passages rapprochés : pas de nouvel appel avant le délai, délai doublé, jamais lu comme un verdict", async () => {
    HORLOGE.t = Date.parse("2026-12-03T10:00:00.000Z");
    const { d, n, magasin } = monter({ relectures: new RefusArgentRedaction("claude-indisponible") });
    await relireGuidesEnAttente(d);
    expect(n.relire).toBe(1);
    expect(magasin.get(PREFIXE_PARAM_RELECTURE + ID)).toMatchObject({ essais: 1 });
    expect(lireEtatRelecture(magasin.get(PREFIXE_PARAM_RELECTURE + ID))).toBeNull();
    HORLOGE.t += 5_000;
    await relireGuidesEnAttente(d);
    expect(await relireId({ d, id: ID })).toBe("en_attente");
    expect(n.relire).toBe(1);
    HORLOGE.t += 16 * 60_000;
    await relireGuidesEnAttente(d);
    expect(n.relire).toBe(2);
    HORLOGE.t += 16 * 60_000; // délai doublé (30 min) : pas encore
    await relireGuidesEnAttente(d);
    expect(n.relire).toBe(2);
  });

  it("relecture KO puis réécriture qui lève : pas d'appel au passage immédiatement suivant", async () => {
    HORLOGE.t = Date.parse("2026-12-03T10:00:00.000Z");
    const { d, n } = monter({ relectures: [KO] });
    d.relecture!.reecrire = async () => {
      n.reecrire++;
      throw new RefusArgentRedaction("claude-indisponible");
    };
    expect(await relireId({ d, id: ID })).toBe("indisponible");
    const appels = n.relire + n.reecrire;
    expect(appels).toBe(2);
    await relireGuidesEnAttente(d);
    expect(n.relire + n.reecrire).toBe(appels);
  });

  it("au-delà de 5 essais : alerte lisible « Relecture impossible pour l'instant », plus aucun appel", async () => {
    HORLOGE.t = Date.parse("2026-12-03T10:00:00.000Z");
    const { d, n, magasin } = monter({ relectures: new RefusArgentRedaction("claude-indisponible") });
    for (let i = 0; i < 6; i++) {
      await relireId({ d, id: ID });
      HORLOGE.t += 13 * 3_600_000;
    }
    expect(n.relire).toBe(6);
    expect(magasin.get(PREFIXE_PARAM_RELECTURE + ID)).toMatchObject({ etat: "alerte", raisons: ["Relecture impossible pour l'instant"] });
    expect(await relireId({ d, id: ID })).toBe("deja_relu");
    expect(n.relire).toBe(6);
  });

  it("GUIDES_REDACTION_ENABLED vide : 0 appel, même avec écran et relecture allumés", async () => {
    const { d, n } = monter({ env: { GUIDES_FABRIQUE_ECRAN: "true", GUIDES_RELECTURE_AUTO_ENABLED: "true" } });
    expect(await relireId({ d, id: ID })).toBe("interrupteur_eteint");
    expect(await relireGuidesEnAttente(d)).toEqual({ relus: 0 });
    expect(n.relire + n.reecrire + n.envoyer).toBe(0);
  });

  it("reprise de fabrication d'un guide validé dont le PDF n'est pas parti : attente entre deux essais", async () => {
    HORLOGE.t = Date.parse("2026-12-03T10:00:00.000Z");
    const { d, n, magasin } = monter();
    d.envoyer = vi.fn(async () => {
      n.envoyer++;
      return { issue: "refus", phrase: "non" } as never;
    });
    await relireId({ d, id: ID });
    const avant = n.envoyer;
    await relireGuidesEnAttente(d);
    const apres = n.envoyer;
    HORLOGE.t += 5_000;
    await relireGuidesEnAttente(d);
    expect(n.envoyer).toBe(apres);
    expect(apres).toBeGreaterThanOrEqual(avant);
    expect(magasin.get(PREFIXE_PARAM_RELECTURE + ID)).toMatchObject({ etat: "valide" });
  });

  it("origine des appels : la boucle de fond passe « usine », l'enchaînement après rédaction « studio »", async () => {
    const origines: string[] = [];
    appelerMock.mockImplementation(async (_r: unknown, _c: string, o: string) => {
      origines.push(o);
      return { texte: OK };
    });
    await depsRelectureReelles("usine").relire({ consigne: "c", guide: "g" });
    await depsRelectureReelles("studio").relire({ consigne: "c", guide: "g" });
    expect(origines).toEqual(["usine", "studio"]);
  });

  it("idempotence : deux passages = une seule relecture", async () => {
    const { d, n } = monter({ relectures: [KO] });
    await relireGuidesEnAttente(d);
    const apres1 = n.relire;
    await relireGuidesEnAttente(d);
    expect(n.relire).toBe(apres1);
    expect(await relireId({ d, id: ID })).toBe("deja_relu");
  });

  it("jamais deux relectures simultanées du même guide", async () => {
    const { d, n } = monter();
    const [a, b] = await Promise.all([relireId({ d, id: ID }), relireId({ d, id: ID })]);
    expect([a, b].sort()).toEqual(["en_cours", "valide"]);
    expect(n.relire).toBe(1);
  });

  it("la rédaction enchaîne la relecture : alerte → phrase claire, aucun envoi", async () => {
    const { d, n } = monter({ relectures: [KO] });
    const r = await redigerGuide(MOT, d);
    expect(r.ok && r.phrase).toContain("n'est pas envoyé");
    expect(n.envoyer).toBe(0);
  });

  it("boucle : au plus 3 guides par passage, sans exception même si la base échoue", async () => {
    const { d } = monter();
    const casse = { ...d, listerIdsRedaction: async () => { throw new Error("base"); } };
    await expect(relireGuidesEnAttente(casse)).resolves.toEqual({ relus: 0 });
    const ids = ["a", "b", "c", "d", "e"].map((x) => identifiantMot(x)!);
    const magasin = new Map<string, unknown>();
    for (const id of ids) magasin.set(PREFIXE_PARAM_REDACTION + id, { versions: [{ version: 1, statut: "À valider", empreinte: empreinteGuide(SAIN as never), modele: "m", creeLe: "t", contenu: SAIN }] });
    const lot = { ...d, lireParametre: async (id: string) => magasin.get(id) ?? null, ecrireParametre: async (id: string, v: unknown) => void magasin.set(id, v), listerIdsRedaction: async () => ids };
    expect((await relireGuidesEnAttente(lot)).relus).toBe(3);
  });
});
