/** D-20a et D-20b : réglages simples. Un champ fermé n'est pas montré ; « Appliquer » n'envoie que ce qui change. */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BarreLancer } from "@/components/facecam/parcours/BarreLancer";
import { ReglagesSimples, changements, type ApercuEcran } from "@/components/facecam/parcours/ReglagesSimples";
import { attendre, monter, texteDe, trouver } from "../aides/crochets-factices";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
const appliquer = vi.hoisted(() => vi.fn());
vi.mock("@/app/(studio)/face-camera/actions-reglages", () => ({ reglerVideoAction: appliquer }));
const actions = vi.hoisted(() => ({ lancer: vi.fn(), annuler: vi.fn() }));
vi.mock("@/app/(studio)/videos/actions-facecam", () => ({ lancerApercuAction: actions.lancer, annulerApercuAction: actions.annuler }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const boutons = (n: ReactNode) => trouver(n, (e) => e.type === "button");
const bouton = (n: ReactNode, t: string) => boutons(n).find((b) => texteDe(b).startsWith(t))!;
const tout = ["niveauAnimation", "retouche", "placeSousTitres", "formats", "rythmeCoupes", "profilSon"] as const;

describe("changements", () => {
  it("seuls les champs différents ; des formats égaux ne comptent pas", () => {
    expect(changements({ retouche: "naturel", formats: ["9:16"] }, { retouche: "naturel", formats: ["9:16"] })).toEqual({});
    expect(changements({ retouche: "naturel" }, { retouche: "soigne", niveauAnimation: "sobre" })).toEqual({ retouche: "soigne", niveauAnimation: "sobre" });
  });
});

describe("ReglagesSimples", () => {
  it("aucun champ ouvert : rien ; un champ fermé n'est pas affiché", () => {
    expect(monter(ReglagesSimples, { videoId: "v1", ouverts: [], valeurs: {} }).rendre()).toBeNull();
    const h = renderToStaticMarkup(monter(ReglagesSimples, { videoId: "v1", ouverts: ["retouche"], valeurs: {} }).rendre() as never);
    expect(h).toContain("Soigné");
    expect(h).not.toMatch(/Animations|Sous la bouche|Plus de choix/);
  });

  it("sous « Plus de choix » : rythme, son et formats, avec la phrase sur les passages", () => {
    const h = renderToStaticMarkup(monter(ReglagesSimples, { videoId: "v1", ouverts: [...tout], valeurs: {} }).rendre() as never);
    const plus = h.slice(h.indexOf("<details"));
    for (const t of ["Plus de choix", "Rythme des coupes", "Son", "Formats", "Vos choix sur les passages sont gardés."]) expect(plus).toContain(t);
    expect(plus).not.toContain("Soigné");
  });

  it("avant l'envoi : pas de bouton « Appliquer », les choix remontent", () => {
    const onChange = vi.fn();
    const m = monter(ReglagesSimples, { ouverts: ["retouche"], valeurs: {}, onChange });
    (bouton(m.rendre(), "Soigné").props.onClick as () => void)();
    expect(onChange).toHaveBeenCalledWith({ retouche: "soigne" });
    expect(bouton(m.rendre(), "Appliquer")).toBeUndefined();
  });

  it("« Appliquer » grisé sans changement ; envoie les seuls changements et dit la suite", async () => {
    appliquer.mockReset().mockResolvedValue({ ok: true, donnees: { phrase: "Visage : soigné.", pretVers: "14 h 20" } });
    const m = monter(ReglagesSimples, { videoId: "v1", ouverts: ["retouche"], valeurs: { retouche: "naturel" } });
    expect(bouton(m.rendre(), "Appliquer").props.disabled).toBe(true);
    (bouton(m.rendre(), "Soigné").props.onClick as () => void)();
    expect(texteDe(m.rendre() as ReactNode)).toContain("1 changement à appliquer");
    (bouton(m.rendre(), "Appliquer").props.onClick as () => void)();
    await attendre();
    expect(appliquer).toHaveBeenCalledWith("v1", { retouche: "soigne" });
    const dit = texteDe(m.rendre() as ReactNode);
    expect(dit).toContain("Visage : soigné.");
    expect(dit).toContain("14 h 20");
    expect(dit).toContain("L'actuelle reste visible");
  });

  it("échec : le message, les choix gardés, « Réessayer »", async () => {
    appliquer.mockReset().mockResolvedValue({ ok: false, message: "Pas encore possible." });
    const m = monter(ReglagesSimples, { videoId: "v1", ouverts: ["retouche"], valeurs: {} });
    (bouton(m.rendre(), "Soigné").props.onClick as () => void)();
    (bouton(m.rendre(), "Appliquer").props.onClick as () => void)();
    await attendre();
    expect(texteDe(m.rendre() as ReactNode)).toContain("Pas encore possible.");
    expect(bouton(m.rendre(), "Soigné").props["aria-pressed"]).toBe(true);
    expect(bouton(m.rendre(), "Réessayer")).toBeDefined();
  });
});

describe("X-22d · la barre et le cadre de l'aperçu", () => {
  const base = { videoId: "v1", ouverts: ["retouche"] as const, valeurs: { retouche: "naturel" as const }, barre: true };
  const apercu = (x: Partial<ApercuEcran> = {}): ApercuEcran => ({ possible: true, etat: "aucun", perime: false, ...x });
  const html = (n: ReactNode) => renderToStaticMarkup(n as never);
  const choisir = (m: ReturnType<typeof monter>, nom = "Soigné") => (bouton(m.rendre(), nom).props.onClick as () => void)();
  /** Les boutons de la barre (composant à part) : on lit son geste. */
  const geste = (m: ReturnType<typeof monter>, g: string) => (trouver(m.rendre() as ReactNode, (e) => e.type === BarreLancer)[0].props.onGeste as (x: string) => void)(g);
  const reinitialiser = () => {
    appliquer.mockReset().mockResolvedValue({ ok: true, donnees: { phrase: "Visage : soigné." } });
    actions.lancer.mockReset().mockResolvedValue({ ok: true, donnees: { travailId: "t" } });
    actions.annuler.mockReset().mockResolvedValue({ ok: true, donnees: { annule: true } });
  };

  it("éteint : aucun mot « aperçu », aucune action d'aperçu", async () => {
    reinitialiser();
    const m = monter(ReglagesSimples, { ...base, apercu: null });
    choisir(m);
    expect(html(m.rendre() as ReactNode).toLowerCase()).not.toContain("aperçu");
    geste(m, "video");
    await attendre();
    expect(actions.annuler).not.toHaveBeenCalled();
    expect(appliquer).toHaveBeenCalledWith("v1", { retouche: "soigne" });
  });

  it("« Voir un aperçu » envoie les choix sans les appliquer", async () => {
    reinitialiser();
    const m = monter(ReglagesSimples, { ...base, apercu: apercu() });
    choisir(m);
    geste(m, "apercu");
    await attendre();
    expect(actions.lancer).toHaveBeenCalledWith("v1", { retouche: "soigne" });
    expect(appliquer).not.toHaveBeenCalled();
    expect(bouton(m.rendre(), "Soigné").props["aria-pressed"]).toBe(true);
  });

  it("« Faire la vidéo » annule l'aperçu d'abord ; une annulation ratée ne bloque pas", async () => {
    reinitialiser();
    const ordre: string[] = [];
    actions.annuler.mockImplementation(async () => {
      ordre.push("annuler");
      throw new Error("coupé");
    });
    appliquer.mockImplementation(async () => (ordre.push("video"), { ok: true, donnees: { phrase: "p" } }));
    const m = monter(ReglagesSimples, { ...base, apercu: apercu({ etat: "en-cours" }) });
    choisir(m);
    geste(m, "video");
    await attendre();
    expect(ordre).toEqual(["annuler", "video"]);
  });

  it("refus du serveur : la phrase, le bouton grisé pour ces choix", async () => {
    reinitialiser();
    actions.lancer.mockResolvedValue({ ok: false, message: "Cette retouche se voit seulement sur la vidéo finale." });
    const m = monter(ReglagesSimples, { ...base, apercu: apercu() });
    choisir(m);
    geste(m, "apercu");
    await attendre();
    const barreProps = () => trouver(m.rendre() as ReactNode, (e) => e.type === BarreLancer)[0].props as { etat: { apercu: unknown } };
    expect(barreProps().etat.apercu).toEqual({ possible: false, raison: "Cette retouche se voit seulement sur la vidéo finale." });
    choisir(m, "Aucun");
    expect(barreProps().etat.apercu).toEqual({ possible: true });
  });

  it("le cadre : à part, sans téléchargement, partage, publication ni lien", () => {
    const m = monter(ReglagesSimples, { ...base, apercu: apercu({ etat: "pret", adresse: "https://exemple.test/apercu.mp4" }) });
    const h = html(m.rendre() as ReactNode);
    const cadre = h.slice(h.indexOf('aria-label="Aperçu"'));
    expect(cadre).toContain("Aperçu : image réduite");
    expect(cadre).toContain('controlsList="nodownload"');
    expect(cadre).not.toMatch(/<a |Télécharger|Partager|Publier|download=/);
  });

  it("choix changés après l'aperçu : « périmé » ; « Changer autre chose » ferme le cadre", async () => {
    reinitialiser();
    const m = monter(ReglagesSimples, { ...base, apercu: apercu({ etat: "pret", adresse: "https://exemple.test/a.mp4" }) });
    const perime = () => (trouver(m.rendre() as ReactNode, (e) => e.type === BarreLancer)[0].props as { etat: { perime: boolean } }).etat.perime;
    choisir(m);
    expect(perime()).toBe(true);
    geste(m, "annuler-apercu");
    await attendre();
    expect(html(m.rendre() as ReactNode)).not.toContain("image réduite");
  });

  it("pas de cadre sans aperçu prêt ; animations absentes dites quand la piste change", async () => {
    reinitialiser();
    const vide = monter(ReglagesSimples, { ...base, apercu: apercu() });
    expect(html(vide.rendre() as ReactNode)).not.toContain("image réduite");
    const m = monter(ReglagesSimples, { ...base, ouverts: ["rythmeCoupes"] as const, valeurs: { rythmeCoupes: "actuel" as const }, apercu: apercu({ etat: "pret", adresse: "https://exemple.test/a.mp4" }) });
    const cadre = () => trouver(m.rendre() as ReactNode, (e) => typeof e.type === "function" && "adresse" in (e.props as object))[0].props as { sansAnimation: boolean };
    expect(cadre().sansAnimation).toBe(false);
    choisir(m, "Posées");
    geste(m, "apercu");
    await attendre();
    expect(cadre().sansAnimation).toBe(true);
    expect(html(m.rendre() as ReactNode)).toContain("Les animations ne sont pas dans cet aperçu.");
  });

  it("X-37 : le témoin n'est proposé que s'il est donné, et montré sous son titre", async () => {
    reinitialiser();
    const sans = monter(ReglagesSimples, { ...base, apercu: apercu() });
    choisir(sans);
    expect(trouver(sans.rendre() as ReactNode, (e) => e.type === BarreLancer)[0].props.etat).not.toHaveProperty("temoin");
    const avec = monter(ReglagesSimples, { ...base, apercu: apercu({ temoin: { etat: "pret", adresse: "https://exemple.invalid/t.mp4" } }) });
    choisir(avec);
    const rendu = html(avec.rendre() as ReactNode);
    expect(trouver(avec.rendre() as ReactNode, (e) => e.type === BarreLancer)[0].props.etat).toMatchObject({ temoin: "pret" });
    expect(rendu).toContain("Autre style");
    expect(html(avec.rendre() as ReactNode)).not.toContain("Les animations ne sont pas");
  });
});
