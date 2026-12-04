/**
 * C2b2 : le calendrier affiche les avertissements de cadence (créneaux de la semaine et objectifs de contenu),
 * JAMAIS de blocage. Fonctions pures et rendu serveur seulement, données fictives, aucun appel réel.
 */
import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AlerteCadence, avertissementsCadence, avertissementsSemaine, creneauDe, produitsParType } from "@/components/calendrier/AlerteCadence";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { REGLAGES_CADENCE_DEFAUT, normaliserReglagesCadence } from "@/domaine/cadence/reglages";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn(async () => ({ ok: false, message: "doublure" })) }));
const listerCalendrier = vi.fn(async () => [] as unknown[]);
vi.mock("@/services/publications", () => ({ listerCalendrier: () => listerCalendrier(), listerAProgrammer: async () => [] }));

const carte = (p: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle: "a", jour: "2026-12-01", reseau: "linkedin", type: "video", etat: "programme", ...p });
const rendre = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const messages = (a: readonly { message: string }[]) => a.map((x) => x.message).join(" | ");

/** Réglages sans aucun objectif : les tests de créneau ne parlent que des créneaux. */
const SANS_OBJECTIF = normaliserReglagesCadence({ objectifs: { video: { quantite: 0 }, carrousel: { quantite: 0 }, infographie: { quantite: 0 } } });

describe("C2b2 — avertissements de créneau", () => {
  it("deux publications du même réseau le même jour : un seul avertissement, le deuxième créneau", () => {
    const a = avertissementsSemaine([carte({ cle: "a", heure: "08:00" }), carte({ cle: "b", heure: "18:00" })], REGLAGES_CADENCE_DEFAUT);
    expect(a).toHaveLength(1);
    expect(a[0].message).toBe("LinkedIn : 2e créneau le même jour (conseillé : 1 par jour).");
  });

  it("deux créneaux trop rapprochés : l'écart minimum est rappelé", () => {
    const reglages = normaliserReglagesCadence({ reseaux: { instagram: { heures: ["12:30", "13:30"], quotaParJour: 5, ecartMinMinutes: 120 } } });
    const a = avertissementsSemaine([carte({ cle: "a", reseau: "instagram", heure: "12:30" }), carte({ cle: "b", reseau: "instagram", heure: "13:30" })], reglages);
    expect(messages(a)).toContain("Instagram : moins de 120 minutes d'écart avec un autre créneau.");
    expect(a).toHaveLength(1);
  });

  it("une heure hors des heures proposées est signalée, avec l'heure en clair", () => {
    const a = avertissementsSemaine([carte({ heure: "03:00" })], REGLAGES_CADENCE_DEFAUT);
    expect(messages(a)).toBe("LinkedIn : 03:00 n'est pas une des heures proposées (08:00, 18:00).");
  });

  it("un seul créneau à une heure proposée, ou une carte sans heure lisible : rien à signaler", () => {
    expect(avertissementsSemaine([carte({ heure: "08:00" })], REGLAGES_CADENCE_DEFAUT)).toEqual([]);
    expect(avertissementsSemaine([carte({ heure: undefined })], REGLAGES_CADENCE_DEFAUT)).toEqual([]);
    expect(avertissementsSemaine([carte({ heure: "huit heures" })], REGLAGES_CADENCE_DEFAUT)).toEqual([]);
    expect(creneauDe(carte({ jour: "2026-12-01", heure: "08:00" }))).toBe("2026-12-01T08:00");
    expect(creneauDe(carte({ heure: undefined }))).toBeNull();
  });

  it("deux réseaux différents le même jour ne se gênent pas", () => {
    expect(avertissementsSemaine([carte({ cle: "a", heure: "08:00" }), carte({ cle: "b", reseau: "facebook", heure: "09:00" })], REGLAGES_CADENCE_DEFAUT)).toEqual([]);
  });
});

describe("C2b2 — alertes d'objectifs", () => {
  it("objectif non atteint : l'alerte le dit, sans jamais bloquer", () => {
    const html = rendre(<AlerteCadence entrees={[carte({ heure: "08:00" })]} reglages={REGLAGES_CADENCE_DEFAUT} />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Carrousels : 0 sur 1 par semaine.");
    expect(html).toContain("Infographies : 0 sur 2 par semaine.");
    expect(html).not.toContain("Vidéos :"); // 1 vidéo sur 1 par jour : l'objectif est atteint
  });

  it("les objectifs atteints ne disent rien", () => {
    const entrees = [
      carte({ cle: "a", jour: "2026-12-01", reseau: "linkedin", type: "video", heure: "08:00" }),
      carte({ cle: "b", jour: "2026-12-02", reseau: "instagram", type: "carrousel", heure: "08:00" }),
      carte({ cle: "c", jour: "2026-12-03", reseau: "facebook", type: "infographie", heure: "09:00" }),
      carte({ cle: "d", jour: "2026-12-04", reseau: "tiktok", type: "infographie", heure: "12:00" }),
    ];
    expect(avertissementsCadence(entrees, REGLAGES_CADENCE_DEFAUT)).toEqual([]);
    expect(rendre(<AlerteCadence entrees={entrees} reglages={REGLAGES_CADENCE_DEFAUT} className="mb-3" />)).toBe("");
  });

  it("produitsParType compte les trois types à objectif ; l'épingle (image) n'en porte aucun", () => {
    const entrees = [carte({ cle: "a", type: "video" }), carte({ cle: "b", type: "carrousel" }), carte({ cle: "c", type: "infographie" }), carte({ cle: "d", type: "image" }), carte({ cle: "e", type: "video" })];
    expect(produitsParType(entrees)).toEqual({ video: 2, carrousel: 1, infographie: 1 });
    expect(produitsParType([])).toEqual({ video: 0, carrousel: 0, infographie: 0 });
  });
});

describe("C2b2 — affichage", () => {
  const cinqHorsHeures = Array.from({ length: 5 }, (_, i) => carte({ cle: `c${i}`, jour: `2026-12-0${i + 1}`, heure: "03:00" }));

  it("la pastille groupe les écarts PAR RÉSEAU au lieu d'une ligne par publication", () => {
    const html = rendre(<AlerteCadence entrees={cinqHorsHeures} reglages={SANS_OBJECTIF} />);
    expect(html).toContain("<details");
    expect(html).toContain("5 horaires hors cadence");
    expect(html).toContain("5 publications à 03:00, heures conseillées");
    expect(html.split("<li").length - 1).toBe(1); // un seul réseau, une seule ligne
    expect(html).not.toContain("et 2 autres avertissements");
  });

  it("deux réseaux : une ligne chacun, avec leurs heures conseillées", () => {
    const entrees = [carte({ cle: "f", reseau: "facebook", heure: "12:30" }), carte({ cle: "g", reseau: "facebook", jour: "2026-12-02", heure: "12:30" }), carte({ cle: "l", reseau: "linkedin", heure: "03:00" })];
    const html = rendre(<AlerteCadence entrees={entrees} reglages={SANS_OBJECTIF} />);
    expect(html).toContain("2 publications à 12:30, heures conseillées 09:00 et 18:00");
    expect(html.split("<li").length - 1).toBe(2);
  });

  it("sans aucun écart : rien n'est affiché", () => {
    const entrees = [carte({ heure: "08:00" })];
    expect(rendre(<AlerteCadence entrees={entrees} reglages={SANS_OBJECTIF} />)).toBe("");
  });

  it("jamais de blocage : aucun bouton, aucun formulaire, aucun champ désactivé, aucun refus", () => {
    const html = rendre(<AlerteCadence entrees={cinqHorsHeures} reglages={REGLAGES_CADENCE_DEFAUT} />);
    expect(html).not.toMatch(/<button|<form|<input|disabled/);
    expect(html).not.toMatch(/impossible|refus/i);
    expect(html).toContain("Rien n&#x27;est bloqué : vous restez libre de publier ainsi.");
  });
});

describe("C2b2 — branchement dans la page du calendrier", () => {
  const page = readFileSync("src/app/(studio)/calendrier/page.tsx", "utf8");

  it("la page lit les réglages de cadence et les passe au panneau, à côté de l'alerte de proximité", () => {
    expect(page).toMatch(/import \{ AlerteCadence \} from "@\/components\/calendrier\/AlerteCadence"/);
    expect(page).toMatch(/import \{ lireReglagesCadence \} from "@\/services\/reglages-cadence"/);
    expect(page).toMatch(/lireReglagesCadence\(\)/);
    expect(page).toMatch(/<AlerteCadence entrees=\{visiblesReelles\} reglages=\{reglagesCadence\}/);
  });

  it("la semaine affichée porte le panneau : deux créneaux du même jour et l'objectif manquant", async () => {
    const { monter } = await import("../aides/crochets-factices");
    const { cleJour } = await import("@/lib/dates");
    const { instantParis } = await import("@/lib/horloge-paris");
    monter(() => null, {}).rendre(); // remet les crochets factices à zéro
    const jour = cleJour(new Date());
    listerCalendrier.mockResolvedValueOnce([
      {
        jour,
        publications: ["08:00", "18:00"].map((heure, i) => ({ id: `p${i}`, reseau: "linkedin", statut: "programmee", via: "manuel", date: instantParis(jour, heure), texte: "Un texte", video: null })),
      },
    ]);
    const { default: Page } = await import("../../src/app/(studio)/calendrier/page");
    const html = renderToStaticMarkup((await Page({ searchParams: Promise.resolve({}) })) as ReactElement);
    expect(html).toContain("data-alerte-cadence");
    expect(html).toContain("LinkedIn");
    expect(html).toContain("trop nombreuses ou trop rapprochées");
    expect(html).toContain("Carrousels : 0 sur 1 par semaine.");
  });
});
