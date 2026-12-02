/**
 * Déplacer une carte `pub_envoi:*` dont le visuel a un créneau `cre_<visuel>` : le tour d'envoi lit le CRÉNEAU, jamais la date
 * de la carte. Le déplacement est donc délégué à `deplacerProgrammation` (créneau + carte à la même date, `decalages` + 1),
 * ou refusé sans rien écrire. Aucun dépôt réel, aucun appel réseau.
 */
import { describe, expect, it } from "vitest";
import type { LotEcritures } from "@/domaine/depots";
import type { Publication } from "@/domaine/types";
import { deplacerProgrammation, type DepsDeplacement } from "@/services/deplacer-programmation";
import { deplacerPublicationLocale, PHRASES_DEPLACEMENT_LOCAL, type DepsDeplacerPublicationLocale } from "@/services/deplacer-publication-locale";
import { instantParis } from "@/lib/horloge-paris";

const MAINTENANT = new Date("2026-12-10T10:00:00.000Z");
const ID = "pub_envoi:vis_1:pinterest:v0";
const J12 = instantParis("2026-12-22", "09:30");

type Creneau = Record<string, unknown> & { heuresParReseau: Record<string, string>; decalages: number; jourVise: string };

function monde(heures: Record<string, string> = { pinterest: J12 }) {
  const creneaux = new Map<string, Creneau>([["cre_vis_1", { id: "cre_vis_1", jourVise: "2026-12-22", heuresParReseau: heures, compteCible: "c1", visuelId: "vis_1", statut: "valide", decalages: 0, textes: {} } as Creneau]]);
  const pubs = new Map<string, Publication>([[ID, { id: ID, visuelId: "vis_1", reseau: "pinterest", statut: "programmee", via: "manuel", date: J12, texte: "t", creeLe: "x", modifieLe: "x" } as Publication]]);
  const marques = new Map<string, string>();
  const appliquer = async (lot: LotEcritures) => {
    for (const { collection, entite } of lot.enregistrer) {
      if (collection === "creneauxEditoriaux") creneaux.set(entite.id, entite as never);
      if (collection === "publications") pubs.set(entite.id, entite as Publication);
    }
  };
  const depsCreneau: DepsDeplacement = {
    diffuseur: null,
    reglagesOuverts: async () => true,
    creneau: async (id) => (creneaux.get(id) as never) ?? null,
    envois: async () => [],
    visuel: async () => null,
    appliquer,
    niveau: async () => ({ niveau: "libre" }),
    publicationsDeCles: async () => [],
    etats: { lire: async (c) => marques.get(`c:${c}`), noter: async (c, v) => void marques.set(`c:${c}`, v) },
    notifier: async () => undefined,
    maintenant: () => MAINTENANT,
  };
  let ecritures = 0;
  const deps: DepsDeplacerPublicationLocale = {
    publication: async (id) => pubs.get(id) ?? null,
    publicationsDeSource: async (v, r) => [...pubs.values()].filter((p) => p.visuelId === v && p.reseau === r),
    appliquer: async (lot) => { ecritures++; await appliquer(lot); },
    etats: { lire: async (c) => marques.get(c), noter: async (c, v) => void marques.set(c, v) },
    maintenant: () => MAINTENANT,
    creneauxDuVisuel: async (v) => [...creneaux.values()].filter((c) => c.visuelId === v) as never,
    deplacerCreneau: (demande) => deplacerProgrammation(depsCreneau, demande),
  };
  return { deps, creneaux, pubs, ecritures: () => ecritures, creneau: () => creneaux.get("cre_vis_1")! };
}

const demande = (sur: Record<string, unknown> = {}) => ({ publicationId: ID, reseau: "pinterest" as const, nouveauJour: "2026-12-11", cle: "form-1", ...sur });

/** Invariant : toute carte `pub_envoi` « programmee » qui a un créneau porte la même date que lui. */
function invariantCarteCreneau(m: ReturnType<typeof monde>): void {
  for (const p of m.pubs.values()) {
    if (!p.id.startsWith("pub_envoi:") || p.statut !== "programmee") continue;
    const c = [...m.creneaux.values()].find((x) => x.visuelId === p.visuelId && typeof x.heuresParReseau[p.reseau] === "string");
    if (c) expect(p.date, p.id).toBe(c.heuresParReseau[p.reseau]);
  }
}

describe("carte pub_envoi avec créneau : la carte et le créneau bougent ensemble", () => {
  it("J+12 → J+1 : le créneau prend la date (decalages + 1) et la carte la même", async () => {
    const m = monde();
    const r = await deplacerPublicationLocale(m.deps, demande());
    expect(r).toMatchObject({ ok: true, etat: "deplace" });
    const nouvelle = instantParis("2026-12-11", "09:30");
    expect(m.creneau().heuresParReseau.pinterest).toBe(nouvelle);
    expect(m.creneau().decalages).toBe(1);
    expect(m.pubs.get(ID)!.date).toBe(nouvelle);
    invariantCarteCreneau(m);
  });

  it("créneau refusé (jour passé) : rien n'est écrit, ni créneau ni carte", async () => {
    const m = monde();
    const r = await deplacerPublicationLocale(m.deps, demande({ nouveauJour: "2026-12-10" }));
    expect(r.ok).toBe(false);
    expect(m.creneau().heuresParReseau.pinterest).toBe(J12);
    expect(m.creneau().decalages).toBe(0);
    expect(m.pubs.get(ID)!.date).toBe(J12);
    expect(m.ecritures()).toBe(0);
    invariantCarteCreneau(m);
  });

  it("créneau partagé avec un autre réseau : refus vers « Décaler », rien n'est écrit", async () => {
    const m = monde({ pinterest: J12, linkedin: J12 });
    const r = await deplacerPublicationLocale(m.deps, demande());
    expect(r).toEqual({ ok: false, etat: "refuse", message: PHRASES_DEPLACEMENT_LOCAL.creneauPartage });
    expect(PHRASES_DEPLACEMENT_LOCAL.creneauPartage).toContain("Décaler");
    expect(m.creneau().decalages).toBe(0);
    expect(m.pubs.get(ID)!.date).toBe(J12);
    expect(m.ecritures()).toBe(0);
  });

  it("sans créneau pour ce réseau : comportement inchangé (la carte seule bouge)", async () => {
    const m = monde({ linkedin: J12 });
    const r = await deplacerPublicationLocale(m.deps, demande());
    expect(r).toMatchObject({ ok: true, etat: "deplace" });
    expect(r.ok && r.message).toContain("seul le calendrier du Studio change");
    expect(m.pubs.get(ID)!.date).toBe(instantParis("2026-12-11", "09:30"));
    expect(m.creneau().decalages).toBe(0);
  });
});
