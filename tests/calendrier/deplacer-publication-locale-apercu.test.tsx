/**
 * L'aperçu du calendrier ouvre le champ « Déplacer au » pour une publication LOCALE programmée (ligne « manuel » du Studio,
 * pas encore partie chez le diffuseur) et appelle l'action LOCALE — jamais le déplacement de créneau (CAL-23) ni le décalage
 * de L4-06. Une vidéo garde son propre chemin, un créneau garde le sien. Aucun appel réel : les actions sont des doublures.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer", () => ({ deplacerProgrammationAction: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer-publication-locale", () => ({ deplacerPublicationLocaleAction: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));

const { attendre, monter, trouver } = await import("../aides/crochets-factices");
const { decalerEntree } = await import("@/app/(studio)/calendrier/actions/decaler");
const { deplacerProgrammationAction } = await import("@/app/(studio)/calendrier/actions/deplacer");
const { deplacerPublicationLocaleAction } = await import("@/app/(studio)/calendrier/actions/deplacer-publication-locale");
const { ApercuPublication, SemaineAvecApercu } = await import("@/components/calendrier/ApercuPublication");
const { GrilleSemaine } = await import("@/components/calendrier/GrilleSemaine");
const { PHRASE_DEPLACER_LOCAL, PHRASE_DEPUIS_LA_VIDEO, apercuReseau, estPublicationLocaleDeplacable, estProgrammeeDeplacable } = await import("@/components/calendrier/apercu-reseau");

type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;
type DeplacerLocale = NonNullable<import("@/components/calendrier/ApercuPublication").ProprietesSemaineAvecApercu["deplacerLocale"]>;
type DeplacerProgramme = NonNullable<import("@/components/calendrier/ApercuPublication").ProprietesSemaineAvecApercu["deplacerProgramme"]>;

const AUJOURDHUI = "2026-11-11"; // mercredi
const CLE_PUB = "publication:pub_envoi:vis_1:linkedin:v0|linkedin";
const CLE_CRENEAU = "creneau:c1|linkedin";
const DECALER = decalerEntree as unknown as ReturnType<typeof vi.fn>;
const DEPLACER_PROGRAMME = deplacerProgrammationAction as unknown as ReturnType<typeof vi.fn>;
const DEPLACER_LOCAL = deplacerPublicationLocaleAction as unknown as ReturnType<typeof vi.fn>;

const entree = (sur: Partial<Entree> = {}): Entree => ({
  cle: CLE_PUB,
  jour: "2026-11-12",
  reseau: "linkedin",
  type: "image",
  etat: "programme",
  heure: "09:00",
  texte: "Texte fictif",
  ...sur,
});

const lisible = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const ETEINT = /<input[^>]*type="date"[^>]*\sdisabled=""/;
const panneau = (e: Entree) =>
  renderToStaticMarkup(
    <ApercuPublication entree={e} aujourdhui={AUJOURDHUI} onPrecedente={() => {}} onSuivante={() => {}} onFermer={() => {}} onChangerDate={() => {}} />,
  );

beforeEach(() => vi.clearAllMocks());

describe("publication locale · la règle pure et le champ de date", () => {
  it("s'ouvre pour une publication locale programmée, à venir, et dit que seul le Studio change", () => {
    const h = panneau(entree());
    expect(h).not.toMatch(ETEINT);
    expect(lisible(h)).toContain(PHRASE_DEPLACER_LOCAL);
    expect(apercuReseau(entree(), AUJOURDHUI).publicationLocaleDeplacable).toBe(true);
    expect(apercuReseau(entree(), AUJOURDHUI).programmeeDeplacable).toBe(false);
  });

  it("reste éteint pour une vidéo (elle garde son chemin), un créneau, un état non programmé, le passé ou une reprise", () => {
    expect(panneau(entree({ type: "video" }))).toMatch(ETEINT);
    expect(lisible(panneau(entree({ type: "video" })))).toContain(PHRASE_DEPUIS_LA_VIDEO);
    expect(panneau(entree({ etat: "a_valider" }))).toMatch(ETEINT);
    expect(panneau(entree({ jour: "2026-11-10" }))).toMatch(ETEINT);
    expect(panneau(entree({ chezDiffuseur: true }))).not.toContain('type="date"');
  });

  it("la règle pure : programmée, origine publication, à venir, pas de vidéo, pas chez le diffuseur", () => {
    const p = (sur: Partial<Entree> = {}, aujourdhui = AUJOURDHUI) => estPublicationLocaleDeplacable(entree(sur), aujourdhui);
    expect(p()).toBe(true);
    expect(p({ jour: AUJOURDHUI })).toBe(true);
    expect(p({ type: "video" })).toBe(false);
    expect(p({ etat: "a_valider" })).toBe(false);
    expect(p({ jour: "2026-11-10" })).toBe(false);
    expect(p({ chezDiffuseur: true })).toBe(false);
    expect(p({ cle: CLE_CRENEAU })).toBe(false);
    expect(p({ cle: "n'importe quoi" })).toBe(false);
    expect(p({}, "n'importe quoi")).toBe(false);
    // Un créneau programmé garde exactement son ancienne règle.
    expect(estProgrammeeDeplacable(entree({ cle: CLE_CRENEAU }), AUJOURDHUI)).toBe(true);
    expect(estPublicationLocaleDeplacable(entree({ cle: CLE_CRENEAU }), AUJOURDHUI)).toBe(false);
  });
});

describe("publication locale · changerDate appelle l'action locale", () => {
  function ecran(deplacerLocale?: DeplacerLocale, e: Entree = entree()) {
    const m = monter(SemaineAvecApercu as (p: unknown) => ReactNode, {
      entrees: [e],
      semaineDu: "2026-11-09",
      aujourdhui: AUJOURDHUI,
      ...(deplacerLocale ? { deplacerLocale } : {}),
    });
    const grille = () => trouver(m.rendre(), (x) => x.type === GrilleSemaine)[0];
    const tiroir = () => trouver(m.rendre(), (x) => x.type === ApercuPublication)[0];
    (grille().props.onOuvrirEntree as (e: Entree) => void)(e);
    return { grille, tiroir, changer: (j: string) => (tiroir().props.onChangerDate as (j: string) => void)(j) };
  }
  const jourDe = (e: ReturnType<typeof ecran>) => (e.grille().props.entrees as Entree[])[0].jour;

  it("appelle l'action locale avec la clé, le jour choisi et une clé de formulaire — jamais les autres chemins", async () => {
    const deplacerLocale = vi.fn(async () => ({ ok: true as const, donnees: { message: "Déplacée au 13/11. Rien n'est encore parti." } }));
    const e = ecran(deplacerLocale as DeplacerLocale);
    e.changer("2026-11-13");
    await attendre();
    expect(deplacerLocale).toHaveBeenCalledTimes(1);
    const [cle, jour, cleFormulaire] = deplacerLocale.mock.calls[0] as unknown as string[];
    expect(cle).toBe(CLE_PUB);
    expect(jour).toBe("2026-11-13");
    expect(cleFormulaire).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(DEPLACER_PROGRAMME).not.toHaveBeenCalled();
    expect(DECALER).not.toHaveBeenCalled();
    expect(jourDe(e)).toBe("2026-11-13");
  });

  it("sans doublure, le geste passe par l'action serveur locale (le vrai câblage)", async () => {
    DEPLACER_LOCAL.mockResolvedValueOnce({ ok: true, donnees: { publicationId: "pub_envoi:vis_1:linkedin:v0", message: "Déplacée au 13/11." } });
    const e = ecran();
    e.changer("2026-11-13");
    await attendre();
    expect(DEPLACER_LOCAL).toHaveBeenCalledTimes(1);
    expect(DEPLACER_LOCAL.mock.calls[0].slice(0, 2)).toEqual([CLE_PUB, "2026-11-13"]);
    expect(e.tiroir().props.tonMessage).toBe("info");
    expect(String(e.tiroir().props.message)).toContain("Déplacée au 13/11.");
  });

  it("échec : la phrase s'affiche en alerte et la carte revient à son jour — jamais un faux succès", async () => {
    const PHRASE = "Cette publication est déjà chez le diffuseur : elle ne se déplace pas d'ici.";
    const e = ecran(vi.fn(async () => ({ ok: false as const, message: PHRASE })) as DeplacerLocale);
    e.changer("2026-11-13");
    await attendre();
    expect(e.tiroir().props.message).toBe(PHRASE);
    expect(e.tiroir().props.tonMessage).toBe("alerte");
    expect(jourDe(e)).toBe("2026-11-12");
  });

  it("un créneau programmé garde son chemin (CAL-23), sans appeler l'action locale", async () => {
    const deplacerLocale = vi.fn();
    const deplacerProgramme = vi.fn(async () => ({ ok: true as const, donnees: { creneauId: "c1", message: "Déplacée." } }));
    const m = monter(SemaineAvecApercu as (p: unknown) => ReactNode, {
      entrees: [entree({ cle: CLE_CRENEAU })],
      semaineDu: "2026-11-09",
      aujourdhui: AUJOURDHUI,
      deplacerLocale: deplacerLocale as unknown as DeplacerLocale,
      deplacerProgramme: deplacerProgramme as unknown as DeplacerProgramme,
    });
    const grille = trouver(m.rendre(), (x) => x.type === GrilleSemaine)[0];
    (grille.props.onOuvrirEntree as (e: Entree) => void)(entree({ cle: CLE_CRENEAU }));
    const tiroir = trouver(m.rendre(), (x) => x.type === ApercuPublication)[0];
    (tiroir.props.onChangerDate as (j: string) => void)("2026-11-13");
    await attendre();
    expect(deplacerProgramme).toHaveBeenCalledTimes(1);
    expect(deplacerLocale).not.toHaveBeenCalled();
    expect(DECALER).not.toHaveBeenCalled();
  });
});
