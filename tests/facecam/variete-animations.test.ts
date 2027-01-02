/**
 * X-42b : la mémoire des animations déjà vues. L'empreinte d'une version qui porte un bloc d'animation (A-07) dit ses
 * plaquettes ET ses cartes ; sans bloc lisible, rien ne change. Lecture seule : dépôts simulés, aucun réseau.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Ligne = Record<string, unknown>;
const etat = vi.hoisted(() => ({ publications: [] as Ligne[], versions: [] as Ligne[] }));
vi.mock("@/services/_commun", () => {
  const depot = (nom: "publications" | "versions") => ({ lister: async (f?: (x: Ligne) => boolean) => etat[nom].filter((x) => (f ? f(x) : true)) });
  return {
    depots: () => ({ publications: depot("publications"), versions: depot("versions"), videos: { lister: async () => [] }, travaux: { lister: async () => [] } }),
    lireParametre: async (_cle: string, defaut: unknown) => defaut,
  };
});

import { empreinteAnimation, empreinteCartes, empreinteV4 } from "@/services/variete-commune/empreintes-b";
import { voisinesDuReseau } from "@/services/variete-commune/voisines";

const plaquette = (modele: string, motDebut: number) => ({ id: `p${motDebut}`, modele, motDebut, motFin: motDebut + 2, decalageDebutSec: 0, decalageFinSec: 0, ancres: [], contenu: {} });
const bloc = (...plaquettes: unknown[]) => ({ version: 1, moteur: "plaquettes-v4", niveau: "normal", numeroStyle: 1, plaquettes });
const CARTES = [{ modele: "chiffre", debutSec: 4, statut: "ok" }, { modele: "liste", debutSec: 1, statut: "ok" }];
const version = (videoId: string, projet: Ligne) => ({ id: `ver-${videoId}`, videoId, statut: "prete", numero: 1, creeLe: "2026-11-10T00:00:00Z", commande: { moteurId: "montage-facecam", formatId: "facecam" }, projetMontage: projet });
const projet = (b: unknown, cartes: unknown[] = CARTES) => ({ motionCommune: { cartes }, ...(b === undefined ? {} : { reprise: { animation: { bloc: b } } }) });

beforeEach(() => {
  etat.publications = [{ id: "p", videoId: "a", reseau: "instagram", statut: "publiee", via: "buffer", date: "2026-11-05" }];
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
const voisine = async (p: Ligne) => {
  etat.versions = [version("a", p)];
  return (await voisinesDuReseau({ reseau: "instagram" }))[0];
};

describe("X-42b · empreinte des animations", () => {
  it("le bloc d'une vidéo est lu par la suivante : ouverture = 1re plaquette par mot, objets = plaquettes et cartes", async () => {
    const e = await voisine(projet(bloc(plaquette("GraphiqueBarres", 30), plaquette("BadgeCompteur", 5))));
    const ancien = empreinteV4("a", "2026-11-05", { types: [], entrees: [], plaquettesV4: ["BadgeCompteur", "GraphiqueBarres"], ouvertureV4: "BadgeCompteur" });
    const cartes = empreinteCartes("a", "2026-11-05", "facecam", CARTES);
    expect(e.formatId).toBe("facecam");
    expect(e.axes.ouverture).toEqual(ancien.axes.ouverture);
    expect(e.axes.objets).toEqual([...new Set([...ancien.axes.objets!, ...cartes.axes.objets!])].sort());
    expect(e.axes.palette).toEqual(ancien.axes.palette);
    expect(e.axes.typo).toBeUndefined();
  });

  it("une plaquette au nom inconnu est gardée telle quelle, comme l'ancien format", () => {
    const e = empreinteAnimation("a", "l", "facecam", bloc(plaquette("PlaquetteNeuve", 1)), [])!;
    expect(e.axes.ouverture).toEqual(empreinteV4("a", "l", { types: [], entrees: [], plaquettesV4: ["PlaquetteNeuve"], ouvertureV4: "PlaquetteNeuve" }).axes.ouverture);
  });

  it.each([["absent", undefined], ["vide", bloc()], ["texte", "abîmé"], ["nombre", 12], ["liste vide", []], ["plaquettes illisibles", bloc(null, "x", { modele: "BadgeCompteur" }, { motDebut: 2 })]])(
    "bloc %s : empreinte d'aujourd'hui (les cartes), au caractère près, sans exception",
    async (_nom, b) => {
      expect(empreinteAnimation("a", "2026-11-05", "facecam", b, CARTES)).toBeNull();
      expect(JSON.stringify(await voisine(projet(b)))).toBe(JSON.stringify(empreinteCartes("a", "2026-11-05", "facecam", CARTES)));
    },
  );

  it("des plaquettes sans aucune carte suffisent", async () => {
    expect((await voisine(projet(bloc(plaquette("BadgeCompteur", 0)), []))).axes.objets).toHaveLength(1);
  });

  it("un autre générateur ne change pas", async () => {
    etat.versions = [{ ...version("a", projet(bloc(plaquette("BadgeCompteur", 0)))), commande: { moteurId: "montage-avocat", formatId: "avocat" } }];
    expect((await voisinesDuReseau({ reseau: "instagram" }))[0]).toEqual(empreinteCartes("a", "2026-11-05", "avocat", CARTES));
  });
});
