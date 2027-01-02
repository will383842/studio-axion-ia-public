/** D-20a et D-20b : réglages simples. Un champ fermé n'est pas montré ; « Appliquer » n'envoie que ce qui change. */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ReglagesSimples, changements } from "@/components/facecam/parcours/ReglagesSimples";
import { attendre, monter, texteDe, trouver } from "../aides/crochets-factices";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
const appliquer = vi.hoisted(() => vi.fn());
vi.mock("@/app/(studio)/face-camera/actions-reglages", () => ({ reglerVideoAction: appliquer }));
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
