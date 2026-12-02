/**
 * Déplacer depuis le calendrier une publication DÉJÀ programmée (état « programme », entrée de créneau, pas reprise du
 * diffuseur) : le champ « Déplacer au » s'ouvre, et le geste passe par l'action de CAL-23 (retrait puis recréation chez
 * Zernio) au lieu du décalage de L4-06. Le texte, lui, reste verrouillé. Aucun appel réel : les deux actions sont des doublures.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer", () => ({ deplacerProgrammationAction: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));

const { attendre, monter, trouver } = await import("../aides/crochets-factices");
const { decalerEntree } = await import("@/app/(studio)/calendrier/actions/decaler");
const { deplacerProgrammationAction } = await import("@/app/(studio)/calendrier/actions/deplacer");
const { ApercuPublication, SemaineAvecApercu } = await import("@/components/calendrier/ApercuPublication");
const { GrilleSemaine, peutGlisser } = await import("@/components/calendrier/GrilleSemaine");
const { PHRASE_DEPLACER_CHEZ_ZERNIO, PHRASE_LECTURE_SEULE_DIFFUSEUR, apercuReseau, estProgrammeeDeplacable } = await import("@/components/calendrier/apercu-reseau");
const { PHRASES_VERROU } = await import("@/components/calendrier/FicheEntree");

type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;
type EntreeCarte = import("@/components/calendrier/CarteEntreeCalendrier").EntreeCarte;
type DeplacerProgramme = NonNullable<import("@/components/calendrier/ApercuPublication").ProprietesSemaineAvecApercu["deplacerProgramme"]>;

const AUJOURDHUI = "2026-11-11"; // mercredi
const CLE = "creneau:c1|linkedin";
const DECALER = decalerEntree as unknown as ReturnType<typeof vi.fn>;
const DEPLACER = deplacerProgrammationAction as unknown as ReturnType<typeof vi.fn>;

const entree = (sur: Partial<Entree> = {}): Entree => ({
  cle: CLE,
  jour: "2026-11-12",
  reseau: "linkedin",
  type: "video",
  etat: "programme",
  heure: "09:00",
  titre: "Titre fictif",
  texte: "Texte fictif",
  media: { genre: "video", url: "https://exemple.fr/v.mp4" },
  ...sur,
});

const lisible = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const ETEINT = /<input[^>]*type="date"[^>]*\sdisabled=""/;
const panneau = (e: Entree) =>
  renderToStaticMarkup(
    <ApercuPublication entree={e} aujourdhui={AUJOURDHUI} onPrecedente={() => {}} onSuivante={() => {}} onFermer={() => {}} onChangerDate={() => {}} />,
  );

beforeEach(() => vi.clearAllMocks());

describe("CAL-23 · le champ « Déplacer au » d'une publication programmée", () => {
  it("s'ouvre pour une entrée de créneau à venir, et dit que le déplacement est aussi fait chez Zernio", () => {
    const h = panneau(entree());
    expect(h).not.toMatch(ETEINT);
    expect(lisible(h)).toContain(PHRASE_DEPLACER_CHEZ_ZERNIO);
    expect(lisible(h)).not.toContain(PHRASES_VERROU.confiee);
    // Le texte reste verrouillé : la date bouge, pas le verrou de la fiche.
    expect(apercuReseau(entree(), AUJOURDHUI).verrou).toBe("confiee");
    expect(apercuReseau(entree(), AUJOURDHUI).programmeeDeplacable).toBe(true);
  });

  it("reste éteint pour une publication publiée, passée, ou reçue de sa vidéo", () => {
    expect(panneau(entree({ etat: "publie" }))).toMatch(ETEINT);
    expect(panneau(entree({ jour: "2026-11-10" }))).toMatch(ETEINT);
    expect(panneau(entree({ cle: "publication:p1|linkedin" }))).toMatch(ETEINT);
  });

  it("une reprise du diffuseur n'a aucun champ de date : elle se déplace chez lui, et la phrase le dit", () => {
    const h = panneau(entree({ chezDiffuseur: true }));
    expect(h).not.toContain('type="date"');
    expect(lisible(h)).toContain(PHRASE_LECTURE_SEULE_DIFFUSEUR);
    expect(lisible(h)).not.toContain(PHRASE_DEPLACER_CHEZ_ZERNIO);
  });

  it("la règle pure : programmée, créneau, à venir, pas chez le diffuseur — et rien d'autre", () => {
    const p = (sur: Partial<Entree> = {}, aujourdhui = AUJOURDHUI) => estProgrammeeDeplacable(entree(sur), aujourdhui);
    expect(p()).toBe(true);
    expect(p({ jour: AUJOURDHUI })).toBe(true); // le jour même reste déplaçable
    expect(p({ etat: "a_valider" })).toBe(false);
    expect(p({ jour: "2026-11-10" })).toBe(false);
    expect(p({ chezDiffuseur: true })).toBe(false);
    expect(p({ cle: "publication:p1|linkedin" })).toBe(false);
    expect(p({ cle: "n'importe quoi" })).toBe(false);
    expect(p({ jour: "n'importe quoi" })).toBe(false);
    expect(p({}, "n'importe quoi")).toBe(false);
    // Le champ du panneau suit exactement cette règle.
    expect(apercuReseau(entree(), AUJOURDHUI).programmeeDeplacable).toBe(true);
    expect(apercuReseau(entree({ etat: "a_valider" }), AUJOURDHUI).programmeeDeplacable).toBe(false);
  });
});

describe("CAL-23 · changerDate sur une publication programmée", () => {
  function ecran(deplacerProgramme?: DeplacerProgramme, e: Entree = entree()) {
    const m = monter(SemaineAvecApercu as (p: unknown) => ReactNode, {
      entrees: [e],
      semaineDu: "2026-11-09",
      aujourdhui: AUJOURDHUI,
      ...(deplacerProgramme ? { deplacerProgramme } : {}),
    });
    const grille = () => trouver(m.rendre(), (x) => x.type === GrilleSemaine)[0];
    const tiroir = () => trouver(m.rendre(), (x) => x.type === ApercuPublication)[0];
    (grille().props.onOuvrirEntree as (e: Entree) => void)(e);
    return { grille, tiroir, changer: (j: string) => (tiroir().props.onChangerDate as (j: string) => void)(j) };
  }
  const jourDe = (e: ReturnType<typeof ecran>) => (e.grille().props.entrees as Entree[])[0].jour;

  it("appelle l'action de CAL-23 avec la clé de la fiche, le jour choisi et une clé de formulaire — jamais le décalage", async () => {
    const deplacerProgramme = vi.fn(async () => ({ ok: true as const, donnees: { creneauId: "c1", message: "Déplacée au 13/11/2026. Elle repart une seule fois, à cette date." } }));
    const e = ecran(deplacerProgramme as DeplacerProgramme);
    e.changer("2026-11-13");
    await attendre();
    expect(deplacerProgramme).toHaveBeenCalledTimes(1);
    const [cle, jour, cleFormulaire] = deplacerProgramme.mock.calls[0] as unknown as string[];
    expect(cle).toBe(CLE);
    expect(jour).toBe("2026-11-13");
    expect(cleFormulaire).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(DECALER).not.toHaveBeenCalled();
    expect(jourDe(e)).toBe("2026-11-13");
  });

  it("sans doublure, le geste passe par l'action serveur de CAL-23 (le vrai câblage)", async () => {
    DEPLACER.mockResolvedValueOnce({ ok: true, donnees: { creneauId: "c1", message: "Déplacée au 13/11/2026." } });
    const e = ecran();
    e.changer("2026-11-13");
    await attendre();
    expect(DEPLACER).toHaveBeenCalledTimes(1);
    expect(DEPLACER.mock.calls[0].slice(0, 2)).toEqual([CLE, "2026-11-13"]);
    expect(e.tiroir().props.tonMessage).toBe("info");
    expect(String(e.tiroir().props.message)).toContain("Déplacée au 13/11/2026.");
  });

  it("échec : la phrase renvoyée s'affiche en alerte et la carte revient à son jour — jamais un faux succès", async () => {
    const PHRASE = "Le diffuseur ne répond pas pour le moment. L'ancienne date reste, rien n'a été changé : réessayez plus tard.";
    const e = ecran(vi.fn(async () => ({ ok: false as const, message: PHRASE })) as DeplacerProgramme);
    e.changer("2026-11-13");
    await attendre();
    expect(e.tiroir().props.message).toBe(PHRASE);
    expect(e.tiroir().props.tonMessage).toBe("alerte");
    expect(jourDe(e)).toBe("2026-11-12");
  });

  it("une publication publiée ou passée n'appelle rien : la phrase du verrou s'affiche", async () => {
    const e = ecran(vi.fn() as unknown as DeplacerProgramme, entree({ etat: "publie" }));
    e.changer("2026-11-13");
    await attendre();
    expect(DEPLACER).not.toHaveBeenCalled();
    expect(DECALER).not.toHaveBeenCalled();
    expect(e.tiroir().props.message).toBe(PHRASES_VERROU.publiee);
    expect(jourDe(e)).toBe("2026-11-12");
  });

  it("une entrée qui n'est pas encore programmée garde le chemin de L4-06", async () => {
    DECALER.mockResolvedValueOnce({ ok: true, donnees: {} });
    const e = ecran(vi.fn() as unknown as DeplacerProgramme, entree({ etat: "a_valider" }));
    e.changer("2026-11-13");
    await attendre();
    expect(DECALER).toHaveBeenCalledTimes(1);
    expect(DEPLACER).not.toHaveBeenCalled();
    expect(jourDe(e)).toBe("2026-11-13");
  });
});

describe("CAL-23 · le glisser d'une publication programmée", () => {
  const carte = (sur: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle: CLE, jour: "2026-11-13", reseau: "linkedin", type: "video", etat: "programme", ...sur });
  it("autorisé pour une entrée de créneau à venir", () => {
    expect(peutGlisser(carte(), AUJOURDHUI)).toBe(true);
  });
  it("refusé pour une publication publiée, passée ou reprise du diffuseur", () => {
    expect(peutGlisser(carte({ etat: "publie" }), AUJOURDHUI)).toBe(false);
    expect(peutGlisser(carte({ jour: "2026-11-10" }), AUJOURDHUI)).toBe(false);
    expect(peutGlisser(carte({ chezDiffuseur: true }), AUJOURDHUI)).toBe(false);
  });
});
