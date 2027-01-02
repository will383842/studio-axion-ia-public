/** D-25b : joindre une image au message. Images fabriquées, toile simulée, aucun appel réel. */
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { placerCaptures, type CaptureFacecam } from "@/domaine/captures-facecam";
import { ordresExpliquer } from "@/moteurs/montage-facecam/monteur/expliquer";
import type { MotMonteur } from "@/moteurs/montage-facecam/monteur/temps";

const faux = vi.hoisted(() => ({ actif: false }));
vi.mock("react", async (o) => {
  const vrai = await o<typeof import("react")>();
  const { crochets } = await import("../aides/crochets-factices");
  const choisir = <K extends keyof typeof crochets>(nom: K) => ((...a: unknown[]) => ((faux.actif ? crochets[nom] : vrai[nom]) as (...x: unknown[]) => unknown)(...a)) as never;
  return { ...vrai, useState: choisir("useState"), useRef: choisir("useRef"), useEffect: choisir("useEffect"), useTransition: choisir("useTransition"), useSyncExternalStore: choisir("useSyncExternalStore") };
});
const ajouter = vi.fn(async (_v: string, x: { fichierId: string; nom: string; phrase: string }) => ({ ok: true, donnees: [{ id: "cap-n", fichierId: x.fichierId, nom: x.nom, phrase: x.phrase }] }));
vi.mock("@/app/(studio)/face-camera/actions-captures", () => ({ ajouterCaptureAction: ajouter, retirerCaptureAction: vi.fn() }));
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier: vi.fn(async () => ({ fichierId: "f-1" })), MESSAGE_ENVOI_RATE: "raté" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/hooks/useSaisieGardee", () => ({ useSaisieGardee: () => undefined, cleSaisie: (c: string) => c }));
vi.mock("@/app/(studio)/videos/actions-proposition", () => ({ lancerPropositionAction: vi.fn(async () => ({ ok: true, donnees: { pretVers: "14 h 05" } })), retirerLigneAction: vi.fn(), oublierPropositionAction: vi.fn() }));
const etat = vi.hoisted(() => ({ valeur: {} as object }));
vi.mock("@/components/facecam/dictee-maison", () => ({ useEtatChat: () => etat.valeur, DicteeMaison: () => null, ajouterTexte: (a: string) => a }));

const { attendre, monter, texteDe, trouver } = await import("../aides/crochets-factices");
const { CapturesFacecam } = await import("@/components/facecam/parcours/CapturesFacecam");
const { JoindreImage, ajouterPhrase, avecInstant, phraseImage } = await import("@/components/facecam/JoindreImage");
const { FilMonteur } = await import("@/components/facecam/FilMonteur");
const { CarteProposition } = await import("@/components/facecam/CarteProposition");
const { publierTemps } = await import("@/components/videos/tempsLecture");

const dessin = { drawImage: vi.fn(), fillRect: vi.fn(), fillStyle: "" };
vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => dessin, toBlob: (ok: (b: Blob) => void, type: string) => ok(new Blob(["neuf"], { type })) }) });
vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 800, height: 600, close: () => {} })));

type Element = ReactElement<Record<string, unknown>>;
const capture = (nom: string): CaptureFacecam => ({ id: "cap-1", fichierId: "f", nom, phrase: "", largeur: 800, hauteur: 600, rienACacher: true, zonesCachees: 0, valideLe: "2026-01-01" });
const bouton = (a: ReactNode, t: string): Element | undefined => trouver(a, (e) => (e.type as unknown) !== Symbol.for("react.fragment") && typeof e.props.onClick === "function" && texteDe(e) === t)[0];
const clic = async (e: Element) => {
  (e.props.onClick as () => unknown)();
  await attendre();
};
const mots: MotMonteur[] = Array.from({ length: 30 }, (_, i) => ({ index: i, mot: `mot${i}`, debutPriseSec: i, finPriseSec: i + 0.8, monteeSec: i }) as MotMonteur);

beforeEach(() => {
  faux.actif = true;
  ajouter.mockClear();
  etat.valeur = { dictee: false, confirmation: false };
});

describe("D-25b · la phrase écrite", () => {
  it.each(["Devis", "Page à remplir", "L'agenda de l'été", "Écran à 9:99"])("« %s » : comprise, bon instant, bonne image, sans Claude", (nom) => {
    const autre = { ...capture("Autre chose"), id: "cap-2" };
    const lu = ordresExpliquer(phraseImage(nom, 12.4), { mots, captures: [autre, capture(nom)], passages: [], possibles: new Set(["ecran-en-grand"]) });
    expect(lu).toMatchObject({ ordre: { type: "poser", debutMot: 12, carte: { sorte: "ecran-en-grand", captureId: "cap-1" } } });
  });

  it("phrase vide à l'enregistrement : le studio ne la place pas de son côté", () => {
    expect(placerCaptures([capture("Devis")], [{ mot: "devis", debutSec: 0, finSec: 1 }]).introuvables).toEqual(["cap-1"]);
  });

  it("texte déjà écrit : gardé après la phrase ; un instant seul est remplacé", () => {
    expect(ajouterPhrase("plus chaud", "P")).toEqual({ texte: "P\nplus chaud", seule: true });
    expect(ajouterPhrase("à 0:03, ", "P")).toEqual({ texte: "P", seule: false });
    expect(ajouterPhrase("", "P")).toEqual({ texte: "P", seule: false });
  });

  it("« À cet instant » : l'instant déjà en tête est remplacé, pas ajouté", () => {
    expect(avecInstant("à 0:03, plus chaud", 75)).toBe("à 1:15, plus chaud");
    expect(avecInstant("plus chaud", 75.9)).toBe("à 1:15, plus chaud");
  });
});

describe("D-25b · le bloc du fil", () => {
  it("le bouton ouvre le bloc ; toucher une image écrit la phrase et referme", async () => {
    const onChoisie = vi.fn();
    const ecran = monter(JoindreImage, { varianteId: "var-1", captures: [capture("Devis")], onChoisie });
    expect(trouver(ecran.rendre(), (e) => e.type === CapturesFacecam)).toHaveLength(0);
    await clic(bouton(ecran.rendre(), "Joindre une image")!);
    await clic(bouton(ecran.rendre(), "Devis")!);
    expect(onChoisie).toHaveBeenCalledWith("Devis");
    expect(trouver(ecran.rendre(), (e) => e.type === CapturesFacecam)).toHaveLength(0);
  });

  it("une image ajoutée est choisie aussitôt", async () => {
    const onChoisie = vi.fn();
    const ecran = monter(JoindreImage, { varianteId: "var-1", captures: [], onChoisie });
    await clic(bouton(ecran.rendre(), "Joindre une image")!);
    const bloc = trouver(ecran.rendre(), (e) => e.type === CapturesFacecam)[0];
    (bloc.props.pourLeChat as { onAjoutee: (c: CaptureFacecam) => void }).onAjoutee(capture("Tarifs"));
    expect(onChoisie).toHaveBeenCalledWith("Tarifs");
  });
});

describe("D-25b · les captures en mode chat", () => {
  async function jusquaLaCopie(x: object) {
    const ecran = monter(CapturesFacecam, { varianteId: "var-1", actif: true, ...x });
    const champ = trouver(ecran.rendre(), (e) => e.type === "input" && e.props.type === "file")[0];
    (champ.props.onChange as (e: unknown) => void)({ target: { files: [new File(["o"], "a.png", { type: "image/png" })], value: "" } });
    await clic(bouton(ecran.rendre(), "Voir la copie")!);
    await clic(bouton(ecran.rendre(), "Rien à cacher sur cette image")!);
    return ecran;
  }
  const champs = (a: ReactNode) => trouver(a, (e) => typeof e.props.libelle === "string");
  const nommer = (a: ReactNode, nom: string) => (champs(a).find((e) => e.props.libelle === "Nom")!.props.onChange as (e: unknown) => void)({ target: { value: nom } });

  it("ni « phrase » ni grand titre ; nom obligatoire ; guillemets retirés ; phrase envoyée vide", async () => {
    const onAjoutee = vi.fn();
    const ecran = await jusquaLaCopie({ pourLeChat: { onAjoutee } });
    expect(champs(ecran.rendre()).map((e) => e.props.libelle)).toEqual(["Nom"]);
    expect(trouver(ecran.rendre(), (e) => e.type === "h2")).toHaveLength(0);
    expect(bouton(ecran.rendre(), "C'est bon")!.props.disabled).toBe(true);
    nommer(ecran.rendre(), "Le « Devis »");
    await clic(bouton(ecran.rendre(), "C'est bon")!);
    expect(ajouter.mock.calls[0][1]).toMatchObject({ nom: "Le Devis", phrase: "" });
    expect(onAjoutee).toHaveBeenCalledWith(expect.objectContaining({ fichierId: "f-1" }));
  });

  it("un nom déjà porté : refus, rien d'envoyé", async () => {
    const ecran = await jusquaLaCopie({ pourLeChat: { onAjoutee: vi.fn() }, initiales: [capture("Devis")] });
    nommer(ecran.rendre(), "devis");
    await clic(bouton(ecran.rendre(), "C'est bon")!);
    expect(texteDe(ecran.rendre())).toContain("Une image porte déjà ce nom.");
    expect(ajouter).not.toHaveBeenCalled();
  });

  it("sans `pourLeChat` : le titre, la phrase et le nom facultatif restent", async () => {
    const ecran = await jusquaLaCopie({});
    expect(champs(ecran.rendre()).map((e) => e.props.libelle)).toEqual(["À montrer quand je dis…", "Nom"]);
    expect(trouver(ecran.rendre(), (e) => e.type === "h2")).toHaveLength(1);
    expect(bouton(ecran.rendre(), "C'est bon")!.props.disabled).toBe(false);
  });
});

describe("D-25b · le fil", () => {
  const rendre = () => {
    faux.actif = false;
    return renderToStaticMarkup(createElement(FilMonteur, { videoId: "v", fil: [], exemples: [], possible: true }));
  };

  it("sans `joindre` ni `attente` : ni bouton ni durée", () => {
    const avant = rendre();
    expect(avant).not.toContain("Joindre une image");
    expect(avant).not.toContain("D&#x27;habitude");
  });

  it("avec : le bouton, et la durée au-dessus de « Envoyer au monteur »", () => {
    etat.valeur = { dictee: false, confirmation: true, joindre: { varianteId: "var-1", captures: [] }, attente: "D'habitude : environ 6 minutes." };
    const html = rendre();
    expect(html).toContain("Joindre une image");
    expect(html.indexOf("environ 6 minutes")).toBeGreaterThan(0);
    expect(html.indexOf("environ 6 minutes")).toBeLessThan(html.indexOf("Envoyer au monteur"));
  });
});

describe("D-25b · le fil, les gestes", () => {
  const props = (fil: unknown[] = []) => ({ videoId: "v", fil: fil as never, exemples: [], possible: true });
  const zone = (a: ReactNode) => trouver(a, (e) => e.props.libelle === "Votre message au monteur")[0];
  const joindre = { varianteId: "var-1", captures: [] };

  it("l'instant vient du lecteur de la page, jamais de la première vidéo trouvée", async () => {
    etat.valeur = { dictee: false, confirmation: true, joindre };
    const ecran = monter(FilMonteur, props());
    publierTemps(75.6);
    await clic(bouton(ecran.rendre(), "À cet instant")!);
    expect(zone(ecran.rendre()).props.value).toBe("à 1:15, ");
    const bloc = trouver(ecran.rendre(), (e) => e.type === JoindreImage)[0];
    (bloc.props.onChoisie as (n: string) => void)("Devis");
    expect(zone(ecran.rendre()).props.value).toBe("montre ma capture « Devis » en grand à 1:15");
    (zone(ecran.rendre()).props.onChange as (e: unknown) => void)({ target: { value: "plus chaud" } });
    (trouver(ecran.rendre(), (e) => e.type === JoindreImage)[0].props.onChoisie as (n: string) => void)("Devis");
    expect(zone(ecran.rendre()).props.value).toBe("montre ma capture « Devis » en grand à 1:15\nplus chaud");
    expect(texteDe(ecran.rendre())).toContain("Envoyez cette demande seule.");
  });

  it("au lancement, l'heure annoncée remplace la durée habituelle", async () => {
    etat.valeur = { dictee: false, confirmation: true, attente: "D'habitude : environ 6 minutes." };
    const ecran = monter(FilMonteur, props([{ id: "m", le: "2026-01-01", de: "monteur", texte: "Voici", proposition: { id: "p", etat: "prete", lignes: [] } }]));
    expect(texteDe(ecran.rendre())).toContain("environ 6 minutes");
    (trouver(ecran.rendre(), (e) => e.type === CarteProposition)[0].props.onLancer as () => void)();
    await attendre();
    expect(texteDe(ecran.rendre())).toContain("Prête vers 14 h 05.");
    expect(texteDe(ecran.rendre())).not.toContain("environ 6 minutes");
  });
});
