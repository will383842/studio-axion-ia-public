/**
 * Lot 5 (ADR-0017) : la fiche de la publication change la date ET l'heure par l'action de replanification, jamais par
 * l'action locale quand le post est déjà chez Zernio. Le dépôt d'une carte garde l'heure d'origine ; « Annuler » remet
 * l'ancien jour. Aucun appel réel : les actions sont des doublures.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer", () => ({ deplacerProgrammationAction: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer-publication-locale", () => ({ deplacerPublicationLocaleAction: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/replanifier", () => ({ replanifierPublicationAction: vi.fn() }));

const { attendre, monter, trouver, texteDe } = await import("../aides/crochets-factices");
const { deplacerPublicationLocaleAction } = await import("@/app/(studio)/calendrier/actions/deplacer-publication-locale");
const { ApercuPublication, ChampsDateHeure, SemaineAvecApercu } = await import("@/components/calendrier/ApercuPublication");
const { GrilleSemaine } = await import("@/components/calendrier/GrilleSemaine");
const { PHRASE_REPLANIFIER_CHEZ_ZERNIO, PHRASE_REPLANIFIER_LOCAL, entreeDepuisPublication, estPublicationLocaleDeplacable } = await import("@/components/calendrier/apercu-reseau");

type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;
type Replanifier = NonNullable<import("@/components/calendrier/ApercuPublication").ProprietesSemaineAvecApercu["replanifier"]>;

const AUJOURDHUI = "2026-12-04";
const MAINTENANT = "2026-12-04T08:00:00Z";
const LOCALE = deplacerPublicationLocaleAction as unknown as ReturnType<typeof vi.fn>;
const RESEAUX = ["pinterest", "instagram", "linkedin", "facebook", "tiktok", "youtube"] as const;

const publication = (reseau: string, sur: Record<string, unknown> = {}) => ({
  id: `pub_${reseau}`,
  reseau,
  statut: "programmee",
  via: "zernio",
  etatEnvoi: "envoye",
  idExterne: "ext_fictif",
  date: "2026-12-09T08:30:00Z", // 09:30 à Paris
  texte: "Texte fictif",
  ...(reseau === "tiktok" || reseau === "youtube" ? { videoId: "vid_1" } : {}),
  ...sur,
});
const carte = (reseau: string, sur: Record<string, unknown> = {}): Entree => entreeDepuisPublication(publication(reseau, sur) as never, MAINTENANT);

function ecran(e: Entree, replanifier: Replanifier) {
  const m = monter(SemaineAvecApercu as (p: unknown) => ReactNode, { entrees: [e], semaineDu: "2026-12-07", aujourdhui: AUJOURDHUI, replanifier });
  const grille = () => trouver(m.rendre(), (x) => x.type === GrilleSemaine)[0];
  const tiroir = () => trouver(m.rendre(), (x) => x.type === ApercuPublication)[0];
  (grille().props.onOuvrirEntree as (e: Entree) => void)(e);
  const enregistrer = (j: string, h: string) => (tiroir().props.onChangerDateHeure as (j: string, h: string) => Promise<void>)(j, h);
  const entreeMontree = () => (grille().props.entrees as Entree[])[0];
  return { grille, tiroir, enregistrer, entreeMontree };
}
const ok = (message = "Déplacée.") => vi.fn(async () => ({ ok: true as const, donnees: { message } })) as unknown as Replanifier & ReturnType<typeof vi.fn>;

beforeEach(() => vi.clearAllMocks());

describe("règle pure : une carte Zernio n'est plus « locale »", () => {
  it("estPublicationLocaleDeplacable exclut une publication déjà envoyée chez Zernio", () => {
    expect(estPublicationLocaleDeplacable(carte("linkedin", { via: "manuel", etatEnvoi: undefined, idExterne: undefined }), AUJOURDHUI)).toBe(true);
    expect(estPublicationLocaleDeplacable(carte("linkedin"), AUJOURDHUI)).toBe(false);
  });
  it("entreeDepuisPublication pose replanifiable pour Zernio et le local, pas pour le passé, le publié ni la reprise", () => {
    expect(carte("linkedin").replanifiable).toBe(true);
    expect(carte("linkedin", { via: "manuel", etatEnvoi: undefined, idExterne: undefined }).replanifiable).toBe(true);
    expect(carte("linkedin", { date: "2026-12-01T08:30:00Z" }).replanifiable).toBeUndefined();
    expect(carte("linkedin", { statut: "publiee" }).replanifiable).toBeUndefined();
    expect(carte("linkedin", { rapatrieeLe: "2026-12-01T00:00:00Z" }).replanifiable).toBeUndefined();
  });
});

describe("la fiche", () => {
  const html = (e: Entree) =>
    renderToStaticMarkup(
      <ApercuPublication entree={e} aujourdhui={AUJOURDHUI} onPrecedente={() => {}} onSuivante={() => {}} onFermer={() => {}} onChangerDate={() => {}} onChangerDateHeure={() => {}} />,
    );
  it("affiche date, heure, bouton et la bonne phrase (Zernio ou Studio seul)", () => {
    const h = html(carte("pinterest"));
    expect(h).toContain('for="apercu-date"');
    expect(h).toContain('for="apercu-heure"');
    expect(h).toMatch(/type="time"[^>]*step="300"|step="300"[^>]*type="time"/);
    expect(h).toContain("Enregistrer la date");
    expect(h.replace(/&#x27;/g, "'")).toContain(PHRASE_REPLANIFIER_CHEZ_ZERNIO);
    const local = html(carte("linkedin", { via: "manuel", etatEnvoi: undefined, idExterne: undefined })).replace(/&#x27;/g, "'");
    expect(local).toContain(PHRASE_REPLANIFIER_LOCAL);
  });
});

describe("champs date et heure", () => {
  const champs = (onEnregistrer: (j: string, h: string) => void) => {
    const m = monter(ChampsDateHeure as (p: unknown) => ReactNode, { jour: "2026-12-09", heure: "09:30", aujourdhui: AUJOURDHUI, onEnregistrer });
    const arbre = () => m.rendre();
    const champ = (id: string) => trouver(arbre(), (x) => x.props.id === id)[0];
    const saisir = (id: string, v: string) => (champ(id).props.onChange as (e: unknown) => void)({ target: { value: v } });
    const bouton = () => trouver(arbre(), (x) => x.type === "button")[0];
    return { arbre, champ, saisir, enregistrer: () => (bouton().props.onClick as () => void)() };
  };
  it("rien ne part à la saisie ; l'heure modifiée est transmise au clic", () => {
    const f = champs(vi.fn());
    const cb = vi.fn();
    const g = champs(cb);
    g.saisir("apercu-heure", "14:05");
    expect(cb).not.toHaveBeenCalled();
    g.enregistrer();
    expect(cb).toHaveBeenCalledWith("2026-12-09", "14:05");
    expect(f.champ("apercu-date").props.min).toBe(AUJOURDHUI);
  });
  it("une date passée est bloquée côté écran, avec un message", () => {
    const cb = vi.fn();
    const f = champs(cb);
    f.saisir("apercu-date", "2026-12-01");
    f.enregistrer();
    expect(cb).not.toHaveBeenCalled();
    expect(texteDe(trouver(f.arbre(), (x) => x.props.role === "alert")[0])).toContain("ce jour est passé");
  });
});

describe.each(RESEAUX)("%s : carte Zernio", (reseau) => {
  it("appelle replanifier (jour, heure, clé), jamais l'action locale ; la carte suit", async () => {
    const replanifier = ok("Déplacée, aussi chez Zernio.");
    const e = ecran(carte(reseau), replanifier);
    await e.enregistrer("2026-12-10", "11:15");
    await attendre();
    expect(replanifier).toHaveBeenCalledTimes(1);
    const [cle, jour, heure, cleFormulaire] = (replanifier as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as string[];
    expect(cle).toBe(`publication:pub_${reseau}|${reseau}`);
    expect([jour, heure]).toEqual(["2026-12-10", "11:15"]);
    expect(cleFormulaire).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(LOCALE).not.toHaveBeenCalled();
    expect(e.entreeMontree()).toMatchObject({ jour: "2026-12-10", heure: "11:15" });
    expect(e.tiroir().props.tonMessage).toBe("info");
  });

  it("refus : la carte revient à son jour et à son heure, le message s'affiche en alerte", async () => {
    const PHRASE = "Zernio a refusé le changement de date. Rien n'a été changé.";
    const e = ecran(carte(reseau), vi.fn(async () => ({ ok: false as const, message: PHRASE })) as unknown as Replanifier);
    await e.enregistrer("2026-12-10", "11:15");
    await attendre();
    expect(e.tiroir().props.message).toBe(PHRASE);
    expect(e.tiroir().props.tonMessage).toBe("alerte");
    expect(e.entreeMontree()).toMatchObject({ jour: "2026-12-09", heure: "09:30" });
    expect(LOCALE).not.toHaveBeenCalled();
  });
});

describe("glisser-déposer", () => {
  it("le dépôt d'une carte appelle replanifier avec l'heure d'origine", async () => {
    const replanifier = ok();
    const e = ecran(carte("instagram"), replanifier);
    expect(typeof e.grille().props.onDeplacer).toBe("function");
    (e.grille().props.onDeplacer as (c: Entree, j: string) => void)(e.entreeMontree(), "2026-12-11");
    await attendre();
    expect((replanifier as unknown as ReturnType<typeof vi.fn>).mock.calls[0].slice(0, 3)).toEqual(["publication:pub_instagram|instagram", "2026-12-11", "09:30"]);
    expect(e.entreeMontree().jour).toBe("2026-12-11");
  });

  it("« Annuler » remet l'ancien jour par la même action, avec une nouvelle clé", async () => {
    const replanifier = ok();
    const e = ecran(carte("instagram"), replanifier);
    (e.grille().props.onDeplacer as (c: Entree, j: string) => void)(e.entreeMontree(), "2026-12-11");
    await attendre();
    (e.grille().props.onAnnulerDeplacement as (c: Entree, j: string) => void)(e.entreeMontree(), "2026-12-09");
    await attendre();
    const appels = (replanifier as unknown as ReturnType<typeof vi.fn>).mock.calls as string[][];
    expect(appels).toHaveLength(2);
    expect(appels[1].slice(0, 3)).toEqual(["publication:pub_instagram|instagram", "2026-12-09", "09:30"]);
    expect(appels[1][3]).not.toBe(appels[0][3]);
    expect(e.entreeMontree().jour).toBe("2026-12-09");
  });

  it("un dépôt refusé par le serveur remet la carte à sa place", async () => {
    const e = ecran(carte("tiktok"), vi.fn(async () => ({ ok: false as const, message: "Refusé." })) as unknown as Replanifier);
    (e.grille().props.onDeplacer as (c: Entree, j: string) => void)(e.entreeMontree(), "2026-12-11");
    await attendre();
    expect(e.entreeMontree().jour).toBe("2026-12-09");
  });
});

describe("corrections après relecture", () => {
  const reponse = () => {
    let fin!: (r: { ok: true; donnees: { message?: string } } | { ok: false; message: string }) => void;
    const attente = new Promise<{ ok: true; donnees: { message?: string } } | { ok: false; message: string }>((r) => (fin = r));
    return { attente, fin };
  };
  const appelsDe = (f: unknown) => (f as ReturnType<typeof vi.fn>).mock.calls as string[][];

  it("« Annuler » pendant la 1re demande n'est pas jeté : un second appel repart vers l'ancien jour", async () => {
    const premiere = reponse();
    const replanifier = vi.fn().mockReturnValueOnce(premiere.attente).mockResolvedValue({ ok: true, donnees: {} }) as unknown as Replanifier;
    const e = ecran(carte("instagram"), replanifier);
    const poser = (e.grille().props.onDeplacer as (c: Entree, j: string) => Promise<boolean>)(e.entreeMontree(), "2026-12-11");
    await attendre();
    expect(appelsDe(replanifier)).toHaveLength(1);
    (e.grille().props.onAnnulerDeplacement as (c: Entree, j: string) => void)(e.entreeMontree(), "2026-12-09");
    await attendre();
    expect(appelsDe(replanifier)).toHaveLength(1); // en file, pas encore partie
    premiere.fin({ ok: true, donnees: {} });
    expect(await poser).toBe(true);
    await attendre();
    const appels = appelsDe(replanifier);
    expect(appels).toHaveLength(2);
    expect(appels[1].slice(0, 3)).toEqual(["publication:pub_instagram|instagram", "2026-12-09", "09:30"]);
    expect(e.entreeMontree().jour).toBe("2026-12-09");
  });

  it("un 2e dépôt pendant l'attente n'est pas perdu", async () => {
    const premiere = reponse();
    const replanifier = vi.fn().mockReturnValueOnce(premiere.attente).mockResolvedValue({ ok: true, donnees: {} }) as unknown as Replanifier;
    const e = ecran(carte("instagram"), replanifier);
    const deposer = e.grille().props.onDeplacer as (c: Entree, j: string) => Promise<boolean>;
    void deposer(e.entreeMontree(), "2026-12-10");
    void deposer(e.entreeMontree(), "2026-12-11");
    premiere.fin({ ok: true, donnees: {} });
    await attendre();
    const appels = appelsDe(replanifier);
    expect(appels.map((a) => a[1])).toEqual(["2026-12-10", "2026-12-11"]);
    expect(e.entreeMontree().jour).toBe("2026-12-11");
  });

  it("dépôt refusé, fiche fermée : message visible sous la grille, en alerte, avec la publication", async () => {
    const e = ecran(carte("tiktok"), vi.fn(async () => ({ ok: false as const, message: "Zernio a refusé." })) as unknown as Replanifier);
    const m = monter(SemaineAvecApercu as (p: unknown) => ReactNode, { entrees: [carte("tiktok")], semaineDu: "2026-12-07", aujourdhui: AUJOURDHUI, replanifier: vi.fn(async () => ({ ok: false as const, message: "Zernio a refusé." })) });
    const g = () => trouver(m.rendre(), (x) => x.type === GrilleSemaine)[0];
    const refus = await (g().props.onDeplacer as (c: Entree, j: string) => Promise<boolean>)(carte("tiktok"), "2026-12-11");
    expect(refus).toBe(false);
    const zone = trouver(m.rendre(), (x) => x.props.role === "alert");
    expect(zone).toHaveLength(1);
    expect(texteDe(zone[0])).toContain("Zernio a refusé.");
    expect(texteDe(zone[0])).toContain("Texte fictif");
    expect(trouver(m.rendre(), (x) => x.type === ApercuPublication)).toHaveLength(0);
    expect(e.entreeMontree().jour).toBe("2026-12-09");
  });

  it("une entrée qui n'est pas une vidéo n'a pas la phrase « depuis sa vidéo »", async () => {
    const m = monter(SemaineAvecApercu as (p: unknown) => ReactNode, { entrees: [carte("instagram", { via: "manuel", etatEnvoi: "envoye", statut: "brouillon" })], semaineDu: "2026-12-07", aujourdhui: AUJOURDHUI });
    const g = () => trouver(m.rendre(), (x) => x.type === GrilleSemaine)[0];
    const entree = (g().props.entrees as Entree[])[0];
    await (g().props.onDeplacer as (c: Entree, j: string) => Promise<boolean>)(entree, "2026-12-11");
    const zone = trouver(m.rendre(), (x) => x.props.role === "alert");
    if (zone.length) expect(texteDe(zone[0])).not.toContain("depuis sa vidéo");
  });

  it("phrase « La date et l'heure changent… » seulement avec les deux champs", () => {
    const e = carte("pinterest");
    const html = (avecHeure: boolean) =>
      renderToStaticMarkup(
        <ApercuPublication entree={e} aujourdhui={AUJOURDHUI} onPrecedente={() => {}} onSuivante={() => {}} onFermer={() => {}} onChangerDate={() => {}} {...(avecHeure ? { onChangerDateHeure: () => {} } : {})} />,
      ).replace(/&#x27;/g, "'");
    expect(html(true)).toContain(PHRASE_REPLANIFIER_CHEZ_ZERNIO);
    expect(html(false)).not.toContain(PHRASE_REPLANIFIER_CHEZ_ZERNIO);
    expect(html(false)).not.toContain('for="apercu-heure"');
  });

  describe("champs date et heure : envoi et heure passée", () => {
    const champs = (onEnregistrer: (j: string, h: string) => void | Promise<unknown>, jour = "2026-12-04", heure = "20:00") => {
      const m = monter(ChampsDateHeure as (p: unknown) => ReactNode, { jour, heure, aujourdhui: AUJOURDHUI, onEnregistrer });
      const champ = (id: string) => trouver(m.rendre(), (x) => x.props.id === id)[0];
      const saisir = (id: string, v: string) => (champ(id).props.onChange as (e: unknown) => void)({ target: { value: v } });
      const bouton = () => trouver(m.rendre(), (x) => x.type === "button")[0];
      return { m, saisir, bouton };
    };
    it("aujourd'hui à une heure passée : message, aucun appel", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-04T12:00:00Z")); // 13:00 à Paris
      try {
        const cb = vi.fn();
        const f = champs(cb);
        f.saisir("apercu-heure", "09:00");
        await (f.bouton().props.onClick as () => Promise<void>)();
        expect(cb).not.toHaveBeenCalled();
        expect(texteDe(trouver(f.m.rendre(), (x) => x.props.role === "alert")[0])).toContain("passée");
        f.saisir("apercu-heure", "18:00");
        await (f.bouton().props.onClick as () => Promise<void>)();
        expect(cb).toHaveBeenCalledWith("2026-12-04", "18:00");
      } finally {
        vi.useRealTimers();
      }
    });
    it("le bouton est désactivé et aria-busy pendant l'envoi", async () => {
      let fin!: () => void;
      const f = champs(() => new Promise<void>((r) => (fin = r)), "2026-12-20", "10:00");
      f.saisir("apercu-heure", "11:00");
      const envoi = (f.bouton().props.onClick as () => Promise<void>)();
      expect(f.bouton().props.disabled).toBe(true);
      expect(f.bouton().props["aria-busy"]).toBe(true);
      fin();
      await envoi;
      expect(f.bouton().props.disabled).toBe(false);
    });
  });
});
