/** T11 PR3 : relecture automatique branchée après la rédaction (IA et site simulés, aucun réseau). */
import { describe, expect, it, vi } from "vitest";
import { PREFIXE_PARAM_REDACTION } from "@/services/guides-redaction";
import { PREFIXE_PARAM_RELECTURE } from "@/domaine/guides-pdf/pastille-guide";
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

function monter(opts: { relectures?: string[] | Error; env?: Record<string, string>; contenu?: unknown; statut?: string } = {}) {
  const env = opts.env ?? { GUIDES_FABRIQUE_ECRAN: "true", GUIDES_RELECTURE_AUTO_ENABLED: "true" };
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
    maintenant: () => "2026-12-03T10:00:00.000Z",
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
    const { d, n, magasin } = monter({ env: { GUIDES_FABRIQUE_ECRAN: "true" } });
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
    expect(magasin.get(PREFIXE_PARAM_RELECTURE + ID)).toBeUndefined();
    expect(await relireGuidesEnAttente(d)).toEqual({ relus: 0 });
    expect(n.relire).toBe(2); // repris au passage suivant, non figé
    // l'appel revient : le guide est enfin relu et validé
    n.relire = 0;
    d.relecture = { relire: async () => OK, reecrire: async () => JSON.stringify(SAIN) };
    expect(await relireGuidesEnAttente(d)).toEqual({ relus: 1 });
    expect(statut(magasin)).toBe("Validé");
  });

  it("un passage traite chaque guide au plus une fois : « indisponible » sort du passage et attend le suivant", async () => {
    const { d, n, magasin } = monter({ relectures: new RefusArgentRedaction("claude-indisponible") });
    const modele = magasin.get(PREFIXE_PARAM_REDACTION + ID);
    const ids = ["a", "b", "c", "d", "e"].map((x) => identifiantMot(`mot${x}`)!);
    for (const i of ids) magasin.set(PREFIXE_PARAM_REDACTION + i, modele);
    d.listerIdsRedaction = async () => ids;
    expect(await relireGuidesEnAttente(d)).toEqual({ relus: 0 });
    expect(n.relire).toBe(ids.length); // une seule tentative par guide dans le passage, pas de re-sélection
    expect(await relireGuidesEnAttente(d)).toEqual({ relus: 0 });
    expect(n.relire).toBe(ids.length * 2); // le passage suivant reprend, une fois de plus chacun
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
