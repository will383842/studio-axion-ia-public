/**
 * A-15b, étape 5 : plus aucun fichier « à brancher », et les quatre écrans qui distinguent l'ancien format, chacun avec
 * une vidéo ancienne et une vidéo neuve. Aucun réseau.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import { cleInterrupteurMentionIA, mentionIAAAfficher } from "@/briques/mentions-legales/etiquetage-ia";
import { chatsDeLaFiche } from "@/domaine/un-seul-chat-facecam";
import type { VersionVideo, Video } from "@/domaine/types";
import { donneesChangerExtraitV4 } from "@/services/changer-extrait-v4-ecran";
import { listerAnimations } from "@/services/monteur-facecam";
import { ecrireParametre } from "@/services/_commun";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const ANCIEN = { formatId: "facecam-animee", moteurId: "montage-facecam-animee" };
const NEUF = { formatId: "facecam", moteurId: "montage-facecam" };

const extraitsDe = (v: typeof ANCIEN) =>
  donneesChangerExtraitV4("v", {
    actif: async () => true,
    lireVideo: async () => ({ id: "v", versionChoisieId: "ver" }) as unknown as Video,
    lireVersion: async () => ({ commande: v, projetMontage: { plan: { elementsV4: [] } } }) as unknown as VersionVideo,
    sources: async () => [],
  });

describe("A-15b · les sorts", () => {
  it("plus aucune ligne « à brancher »", () => {
    const tableau = JSON.parse(readFileSync("docs/facecam/SORTS-ANIMEE.json", "utf8")) as Record<string, { sort: string }>;
    expect(Object.entries(tableau).filter(([, l]) => l.sort === "a-brancher").map(([f]) => f)).toEqual([]);
  });
});

describe("A-15b · les quatre écrans, vidéo ancienne et vidéo neuve", () => {
  it("changer un extrait : proposé à l'ancienne, absent de la neuve", async () => {
    expect(await extraitsDe(ANCIEN)).toEqual({ telephones: [], sources: [] });
    expect(await extraitsDe(NEUF)).toBeNull();
  });

  it("retouche : l'ancienne garde son formulaire, la neuve a le monteur, réglages allumés ou non", () => {
    for (const unSeul of [false, true]) {
      expect(chatsDeLaFiche({ formatId: ANCIEN.formatId, unSeul })).toMatchObject({ demander: "formulaire", monteur: false });
      expect(chatsDeLaFiche({ formatId: NEUF.formatId, unSeul }).monteur).toBe(true);
    }
  });

  it("mentions légales : rien par défaut, et l'interrupteur de l'un n'allume pas l'autre", async () => {
    const lire = (allumee?: string) => async (cle: string, defaut: unknown) => (cle === allumee ? true : defaut);
    for (const g of ["facecam-animee", "facecam"] as const) expect(await mentionIAAAfficher(g, lire())).toBeNull();
    const ancienne = lire(cleInterrupteurMentionIA("facecam-animee"));
    expect(await mentionIAAAfficher("facecam-animee", ancienne)).toBeTruthy();
    expect(await mentionIAAAfficher("facecam", ancienne)).toBeNull();
  });

  it("mes animations : les modèles gardés se listent, quelle que soit la vidéo d'origine", async () => {
    const gardee = (id: string, videoId: string) => ({ id, nom: id, description: id, contenuCle: id, le: "2027-01-01T00:00:00.000Z", videoId });
    const deux = [gardee("a1", "video-ancienne"), gardee("a2", "video-neuve")];
    await ecrireParametre("motion.animations-gardees", deux);
    expect(await listerAnimations()).toEqual(deux);
  });
});
