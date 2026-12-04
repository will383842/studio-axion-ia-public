/** V1-A · geste fantôme : après un lâcher, un simple survol sans bouton ne re-saisit pas la carte ; deux dépôts de suite partent avec LEUR carte. */
import { describe, expect, it, vi } from "vitest";
import { GesteDeplacement, doitSaisir, viderAttente } from "@/components/calendrier/useGlisse";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const AUJ = "2026-11-11";
const carte = (cle: string, reseau: EntreeCarte["reseau"] = "linkedin"): EntreeCarte => ({ cle, jour: "2026-11-13", reseau, type: "video", etat: "brouillon", heure: "09:00", titre: "T", replanifiable: true });
const attente = { id: 1, entree: carte("a"), x: 0, y: 0 };

describe("V1-A · doitSaisir", () => {
  it("souris sans bouton appuyé : jamais de saisie", () => expect(doitSaisir({ type: "mouse", boutons: 0, distance: 50, gesteEnCours: false, attente })).toBe(false));
  it("souris bouton gauche appuyé et assez loin : saisie", () => expect(doitSaisir({ type: "mouse", boutons: 1, distance: 50, gesteEnCours: false, attente })).toBe(true));
  it("trop près, geste déjà en cours ou rien en attente : pas de saisie", () => {
    expect(doitSaisir({ type: "mouse", boutons: 1, distance: 2, gesteEnCours: false, attente })).toBe(false);
    expect(doitSaisir({ type: "mouse", boutons: 1, distance: 50, gesteEnCours: true, attente })).toBe(false);
    expect(doitSaisir({ type: "mouse", boutons: 1, distance: 50, gesteEnCours: false, attente: null })).toBe(false);
  });
  it("doigt : la saisie passe par l'appui long, pas par ce chemin", () => expect(doitSaisir({ type: "touch", boutons: 1, distance: 50, gesteEnCours: false, attente })).toBe(false));
});

describe("V1-A · l'attente est vidée à la fin du geste", () => {
  it("viderAttente remet la référence à null et arrête le minuteur", () => {
    const minuteur = setTimeout(() => undefined, 10_000);
    const ref = { current: { ...attente, minuteur } as typeof attente & { minuteur?: ReturnType<typeof setTimeout> } | null };
    viderAttente(ref);
    expect(ref.current).toBeNull();
  });
});

describe("V1-A · deux dépôts de suite", () => {
  it("chacun part avec SA carte", () => {
    const onDeplacer = vi.fn();
    const g = new GesteDeplacement(AUJ, onDeplacer);
    const a = carte("a");
    const b = carte("b", "instagram");
    g.saisir(a);
    g.lacher({ reseau: "linkedin", jour: "2026-11-14" });
    g.saisir(b);
    g.lacher({ reseau: "instagram", jour: "2026-11-15" });
    expect(onDeplacer).toHaveBeenNthCalledWith(1, a, "2026-11-14");
    expect(onDeplacer).toHaveBeenNthCalledWith(2, b, "2026-11-15");
  });
});
