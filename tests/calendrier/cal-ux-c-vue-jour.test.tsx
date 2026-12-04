/**
 * CAL-UX-C · vue Jour : toutes les cartes s'ouvrent (épingle, carrousel, vidéo, reprise), ouverture à l'arrivée par clé,
 * Échap ferme le tiroir et rend le focus à la carte. Sans DOM : crochets factices, rendu serveur. Données fictives.
 */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn(async () => ({ ok: false, message: "doublure" })) }));
vi.mock("@/app/(studio)/calendrier/actions/dupliquer", () => ({ dupliquerEntree: vi.fn() }));

const { monter, trouver } = await import("../aides/crochets-factices");
const { VueJourAvecFiche } = await import("@/components/calendrier/FicheRapatriees");
const { VueJour } = await import("@/components/calendrier/VueJour");
const { ApercuPublication } = await import("@/components/calendrier/ApercuPublication");
const { CarteEntreeCalendrier } = await import("@/components/calendrier/CarteEntreeCalendrier");
const tiroir = await import("@/components/calendrier/TiroirAccessible");
type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;

const JOUR = "2026-11-25";
const AUJOURDHUI = "2026-11-20";
const epingle: Entree = { cle: "creneau:c_ep|pinterest", jour: JOUR, reseau: "pinterest", type: "image", etat: "programme", heure: "09:00", titre: "Épingle fictive", texte: "Texte épingle" };
const carrousel: Entree = { cle: "publication:pub_car|instagram", jour: JOUR, reseau: "instagram", type: "carrousel", etat: "programme", heure: "10:00", titre: "Carrousel fictif", texte: "Texte carrousel" };
const video: Entree = { cle: "publication:pub_vid|linkedin", jour: JOUR, reseau: "linkedin", type: "video", etat: "programme", heure: "11:00", titre: "Vidéo fictive", texte: "Texte vidéo" };
const TOUTES = [epingle, carrousel, video];

const cartes = (arbre: ReturnType<typeof trouver>) => arbre.filter((e) => e.type === CarteEntreeCalendrier);
const fiches = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => e.type === ApercuPublication);
const ouvrirParCarte = (m: ReturnType<typeof monter>, entree: Entree) => {
  const vue = trouver(m.rendre(), (e) => e.type === VueJour)[0];
  const rendu = VueJour(vue.props as never) as ReactElement;
  const carte = cartes(trouver(rendu, () => true)).find((c) => (c.props.entree as Entree).cle === entree.cle)!;
  expect(carte).toBeDefined();
  expect(carte.props.onOuvrir).toBeTypeOf("function");
  expect(renderToStaticMarkup(carte)).toMatch(/^<button type="button"/);
  (carte.props.onOuvrir as (e: Entree) => void)(entree);
};

describe("CAL-UX-C · vue Jour : toutes les cartes ouvrent le tiroir", () => {
  it("une carte d'épingle ouvre le tiroir", () => {
    const m = monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: {} });
    ouvrirParCarte(m, epingle);
    expect(fiches(m)).toHaveLength(1);
    expect((fiches(m)[0].props.entree as Entree).cle).toBe(epingle.cle);
  });
  it("une carte de carrousel ouvre le tiroir", () => {
    const m = monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: {} });
    ouvrirParCarte(m, carrousel);
    expect((fiches(m)[0].props.entree as Entree).cle).toBe(carrousel.cle);
  });
  it("une vidéo avec lien s'ouvre aussi dans le tiroir (c'est lui qui porte « Ouvrir la vidéo »)", () => {
    const m = monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: { [video.cle]: "/videos/vid_1" } });
    ouvrirParCarte(m, video);
    expect((fiches(m)[0].props.entree as Entree).cle).toBe(video.cle);
  });
  it("les flèches parcourent toutes les publications du jour", () => {
    const m = monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: {} });
    ouvrirParCarte(m, epingle);
    (fiches(m)[0].props.onSuivante as () => void)();
    expect((fiches(m)[0].props.entree as Entree).cle).toBe(carrousel.cle);
  });
  it("le changement de date n'est plus une fonction vide : il passe par useChangerDate", () => {
    const m = monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: {} });
    ouvrirParCarte(m, epingle);
    expect(String(fiches(m)[0].props.onChangerDate)).not.toBe("() => void 0");
    expect(fiches(m)[0].props.onChangerDateHeure).toBeTypeOf("function");
  });
});

describe("CAL-UX-C · ouverte à l'arrivée", () => {
  it("ouverteAuDepart ouvre le tiroir sur la bonne carte", () => {
    const m = monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: {}, ouverteAuDepart: carrousel.cle });
    expect(fiches(m)).toHaveLength(1);
    expect((fiches(m)[0].props.entree as Entree).cle).toBe(carrousel.cle);
  });
  it("clé inconnue ou absente : aucun tiroir", () => {
    expect(fiches(monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: {}, ouverteAuDepart: "inconnue" }))).toHaveLength(0);
    expect(fiches(monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: {} }))).toHaveLength(0);
  });
});

describe("CAL-UX-C · Échap", () => {
  it("Échap dans le tiroir le ferme", () => {
    const m = monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: {}, ouverteAuDepart: epingle.cle });
    const racine = trouver(m.rendre(), (e) => e.type === ApercuPublication)[0];
    expect(racine).toBeDefined();
    (racine.props.onFermer as () => void)();
    expect(fiches(m)).toHaveLength(0);
  });
  it("la fermeture rend le focus à la carte d'origine", () => {
    const carte = { isConnected: true, focus: vi.fn(), getAttribute: () => epingle.cle } as unknown as HTMLElement;
    const dialogue = { open: true, close: vi.fn() } as unknown as HTMLDialogElement;
    tiroir.fermerTiroir(dialogue, carte, { querySelector: () => null } as unknown as Document);
    expect((carte as unknown as { focus: ReturnType<typeof vi.fn> }).focus).toHaveBeenCalledTimes(1);
  });
});

describe("CAL-UX-C · refus serveur du changement de date", () => {
  it("le message du refus s'affiche dans le tiroir et disparaît à la fermeture", async () => {
    const m = monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: {}, ouverteAuDepart: epingle.cle });
    expect(fiches(m)[0].props.message ?? null).toBeNull();
    await (fiches(m)[0].props.onChangerDate as (j: string) => Promise<void> | void)("2026-11-26");
    await new Promise((r) => setTimeout(r, 0));
    const f = fiches(m)[0];
    expect(typeof f.props.message).toBe("string");
    expect(f.props.message).toBeTruthy();
    expect(f.props.tonMessage).toBe("alerte");
    (f.props.onFermer as () => void)();
    expect(fiches(m)).toHaveLength(0);
    ouvrirParCarte(m, epingle);
    expect(fiches(m)[0].props.message ?? null).toBeNull();
  });
});

describe("CAL-UX-C · « À faire » mène à la carte", () => {
  it("le lien d'une publication sans vidéo porte ouvrir=<clé> et la vue Jour ouvre cette carte", async () => {
    const { adresseVueJourOuverte } = await import("@/lib/calendrier-plages");
    const { PanneauAFaire } = await import("@/components/calendrier/PanneauAFaire");
    const href = adresseVueJourOuverte(epingle.jour, epingle.cle);
    expect(href).toContain(`ouvrir=${encodeURIComponent(epingle.cle)}`);
    expect(href.startsWith(`/calendrier?vue=jour&date=${JOUR}`)).toBe(true);
    const html = renderToStaticMarkup(PanneauAFaire({ entrees: [{ cle: epingle.cle, etat: "brouillon", titre: "Épingle fictive", href }] }) as ReactElement);
    expect(html).toContain(`ouvrir=${encodeURIComponent(epingle.cle).replace(/&/g, "&amp;")}`);
    const cleLue = new URL(href, "http://x").searchParams.get("ouvrir");
    const m = monter(VueJourAvecFiche, { jour: JOUR, aujourdhui: AUJOURDHUI, entrees: TOUTES, liens: {}, ouverteAuDepart: cleLue });
    expect((fiches(m)[0].props.entree as Entree).cle).toBe(epingle.cle);
  });
});
