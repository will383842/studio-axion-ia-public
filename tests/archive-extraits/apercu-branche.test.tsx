/** « Voir l'aperçu » des extraits : l'écran branché reçoit les adresses signées et les passe à l'écran. */
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/bibliotheque/source-extraits/actions", () => ({ cocherVideoAction: vi.fn(), ecarterPlageAction: vi.fn(), rangerSourceAction: vi.fn(), retablirPlageAction: vi.fn(), validerPlageAction: vi.fn() }));
vi.mock("@/app/(studio)/bibliotheque/source-extraits/actions-note", () => ({ changerSujetAction: vi.fn(), garderQuandMemeAction: vi.fn(), marquerChiffresReelsAction: vi.fn() }));

import { monter, trouver } from "../aides/crochets-factices";
import { EcranSourcesExtraitsBranche } from "@/components/bibliotheque/EcranSourcesExtraitsBranche";
import { EcranSourcesExtraits } from "@/components/bibliotheque/EcranSourcesExtraits";
import { readFileSync } from "node:fs";

const base = { fiches: [], titres: {}, inscriptionActive: true, politique: "pretes" as const, cochees: [] };

describe("aperçu des extraits branché", () => {
  it("adresseApercu rend l'adresse signée de la vidéo avec le passage demandé (#t=début,fin)", () => {
    const arbre = monter(EcranSourcesExtraitsBranche, { ...base, fiches: [{ videoId: "v1", plages: [{ id: "p1", debutSec: 12, finSec: 30 }] }], apercus: { v1: "https://stockage.exemple/v1.mp4?sig=abc" } } as never).rendre() as ReactNode;
    const ecran = trouver(arbre, (e) => e.type === EcranSourcesExtraits)[0] as ReactElement<{ adresseApercu?: (v: string, p: string) => string | null }>;
    expect(ecran.props.adresseApercu?.("v1", "p1")).toBe("https://stockage.exemple/v1.mp4?sig=abc#t=12,30");
    expect(ecran.props.adresseApercu?.("v2", "p1")).toBeNull();
  });
  it("sans adresse signée, l'écran garde son comportement d'avant (pas de bouton mort)", () => {
    const arbre = monter(EcranSourcesExtraitsBranche, base as never).rendre() as ReactNode;
    const ecran = trouver(arbre, (e) => e.type === EcranSourcesExtraits)[0] as ReactElement<{ adresseApercu?: unknown }>;
    expect(ecran.props.adresseApercu).toBeUndefined();
  });
  it("la page signe les adresses côté serveur", () => {
    const page = readFileSync("src/app/(studio)/bibliotheque/source-extraits/page.tsx", "utf8");
    expect(page).toMatch(/apercus=/);
    expect(page).toMatch(/urlLectureDuree|urlLecture/);
  });
});
