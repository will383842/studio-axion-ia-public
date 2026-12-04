/** Grille semaine : rangées de cadence facultatives (manque, à prévoir, compteur, dépôt refusé). Rendu serveur, aucun réseau. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrilleSemaine, MESSAGE_AUTRE_RESEAU, decisionDepot, type RangeeGrille } from "@/components/calendrier/GrilleSemaine";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const AUJ = "2026-11-11"; // mercredi ; semaine du 9 au 15
const carte = (cle: string, jour: string, o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle, jour, reseau: "linkedin", type: "video", etat: "programme", heure: "09:00", titre: cle, ...o });
const rangeeA: RangeeGrille = { id: "li-a", reseau: "linkedin", libelle: "LinkedIn principal", accepte: (e) => e.cle.startsWith("a"), cible: 4, programme: 1, manque: 2, joursAttendus: [1, 3, 5] };
const rangeeB: RangeeGrille = { id: "li-b", reseau: "linkedin", libelle: "LinkedIn second", accepte: (e) => e.cle.startsWith("b"), joursAttendus: [2] };
const rendre = (p: Partial<Parameters<typeof GrilleSemaine>[0]> = {}) => renderToStaticMarkup(<GrilleSemaine semaineDu={AUJ} aujourdhui={AUJ} entrees={[carte("a1", "2026-11-11")]} {...p} />);

describe("GrilleSemaine sans rangees", () => {
  it("rendu d'avant : couloirs par réseau, aucune rangée", () => {
    const h = rendre();
    expect(h).toContain('data-couloir="linkedin"');
    expect(h).not.toContain("data-rangee=");
    expect(h).not.toContain("data-manque");
  });
});

describe("GrilleSemaine avec rangees", () => {
  it("une rangée par entrée, en-tête accessible", () => {
    const h = rendre({ rangees: [rangeeA, rangeeB] });
    expect(h).toContain('data-rangee="li-a"');
    expect(h).toContain('data-rangee="li-b"');
    expect(h).toContain('aria-label="LinkedIn, LinkedIn principal, cible 4, programmés 1, manque 2"');
    expect(h).toContain('aria-label="LinkedIn, LinkedIn second"');
    expect(h).toContain('data-case="linkedin|2026-11-11"');
    expect(h).not.toContain("data-couloir");
  });

  it("case attendue et vide : marqueur discret ; jour passé : « manquée »", () => {
    const h = rendre({ rangees: [rangeeA], entrees: [] });
    const marqueur = (jour: string) => h.match(new RegExp(`<span\\b[^>]*data-manque="li-a\\|${jour}"[^>]*>`))?.[0] ?? "";
    expect(marqueur("2026-11-09")).toContain('aria-label="Publication attendue, manquée"');
    expect(marqueur("2026-11-11")).toContain('aria-label="Publication attendue, non programmée"');
    expect(h).toContain("--alerte-zernio");
    expect(marqueur("2026-11-11")).toMatch(/class="[^"]*\bborder-dashed\b/);
    expect(h).not.toContain("Manqué<");
    expect(h).not.toContain('data-manque="li-a|2026-11-10"');
  });

  it("case remplie : pas de manque ; la publication reste dans sa rangée seulement", () => {
    const h = rendre({ rangees: [rangeeA, rangeeB], entrees: [carte("a1", "2026-11-11")] });
    expect(h).not.toContain('data-manque="li-a|2026-11-11"');
    expect(h.split('data-carte="').length - 1).toBe(1);
  });

  it("au-delà de 6 jours : « À prévoir » en pointillé neutre", () => {
    const h = rendre({ rangees: [rangeeA], entrees: [], aujourdhui: "2026-11-05" });
    expect(h).toContain('data-a-prevoir="li-a|2026-11-13"');
    expect(h).toContain("À prévoir");
    expect(h).not.toContain('data-manque="li-a|2026-11-13"');
    expect(h).toContain('data-manque="li-a|2026-11-11"');
  });

  it("cible du jour supérieure à 1 : compteur « 1/2 »", () => {
    const h = rendre({ rangees: [rangeeA] });
    expect(h).toMatch(/data-compteur-case="li-a\|2026-11-11"[^>]*>1\/2</);
    expect(rendre({ rangees: [{ ...rangeeB, cible: 1 }] })).not.toContain("data-compteur-case");
  });
});

describe("decisionDepot avec rangees", () => {
  const e = carte("a1", "2026-11-12", { replanifiable: true });
  it("refuse une autre rangée du même réseau avec le message « Dupliquer »", () => {
    const d = decisionDepot(e, { reseau: "linkedin", jour: "2026-11-13", rangee: "li-b" }, AUJ, [rangeeA, rangeeB]);
    expect(d).toEqual({ ok: false, message: MESSAGE_AUTRE_RESEAU });
    expect(MESSAGE_AUTRE_RESEAU).toContain("Dupliquer");
  });
  it("accepte la même rangée ; sans rangées, comportement d'avant", () => {
    expect(decisionDepot(e, { reseau: "linkedin", jour: "2026-11-13", rangee: "li-a" }, AUJ, [rangeeA, rangeeB])).toEqual({ ok: true, jour: "2026-11-13" });
    expect(decisionDepot(e, { reseau: "linkedin", jour: "2026-11-13" }, AUJ)).toEqual({ ok: true, jour: "2026-11-13" });
  });
});

describe("T15 · groupes par réseau", () => {
  const rangee = (id: string, reseau: RangeeGrille["reseau"], o: Partial<RangeeGrille> = {}): RangeeGrille => ({ id, reseau, libelle: id, accepte: (e) => e.reseau === reseau, ...o });
  const rangees = [rangee("tt-v", "tiktok", { cible: 3, programme: 1, manque: 2, joursAttendus: [1, 3, 5] }), rangee("li-p", "linkedin"), rangee("ig-r", "instagram", { cible: 2, programme: 0, manque: 2, format: "reel", joursAttendus: [2, 5] }), rangee("li-c", "linkedin", { cible: 1, programme: 1, manque: 0, format: "carrousel", joursAttendus: [3] })];
  const entrees = [carte("x", "2026-11-11", { reseau: "tiktok" })];

  it("un en-tête de groupe par réseau, dans l'ordre du calendrier, avec monogramme plein et aria-colspan", () => {
    const h = rendre({ rangees, entrees, reseaux: ["tiktok", "linkedin", "instagram"] });
    const groupes = [...h.matchAll(/data-groupe-reseau="([a-z-]+)"/g)].map((m) => m[1]);
    expect(groupes).toEqual(["linkedin", "instagram", "tiktok"]);
    expect(h).toContain('aria-colspan="8"');
    expect(h).toContain("bg-[color:var(--c)]");
    expect(h).toContain("border-l-[6px]");
  });

  it("les rangées d'un réseau suivent leur en-tête de groupe (LinkedIn : li-p puis li-c)", () => {
    const h = rendre({ rangees, entrees, reseaux: ["linkedin", "instagram", "tiktok"] });
    const ordre = [...h.matchAll(/data-(groupe-reseau|rangee)="([a-z-]+)"/g)].map((m) => m[2]);
    expect(ordre).toEqual(["linkedin", "li-p", "li-c", "instagram", "ig-r", "tiktok", "tt-v"]);
  });

  it("résumé du groupe : programmés/cible et manque, seulement si une cible existe", () => {
    const h = rendre({ rangees, entrees, reseaux: ["linkedin", "instagram", "tiktok"] });
    const bilan = (reseau: string) => h.match(new RegExp(`<span data-bilan-reseau="${reseau}"[^>]*>[^]*?</span></span></span>`))?.[0] ?? "";
    expect(bilan("linkedin")).toContain("1/");
    expect(bilan("linkedin")).not.toContain("manque");
    expect(bilan("instagram")).toContain("0/2");
    expect(bilan("instagram")).toContain("manque 2");
    expect(bilan("instagram")).toContain("title=\"0 publication cette semaine ; manque 2");
    const sans = rendre({ rangees: [rangee("li-p", "linkedin")], entrees: [], reseaux: ["linkedin"] });
    // Sans cible : le nombre de publications du réseau reste dit (jamais « 0 » quand il y en a), mais aucune puce de format.
    expect(sans).toContain("data-total-reseau");
    expect(sans).not.toContain("data-puce-format");
  });

  it("l'en-tête de rangée n'a plus de monogramme ; liseré de couleur, icône du format, libellé et aria-label complet", () => {
    const h = rendre({ rangees, entrees, reseaux: ["linkedin", "instagram", "tiktok"] });
    const entete = /<div role="rowheader" aria-label="Instagram, ig-r, cible 2, programmés 0, manque 2[^"]*"[^>]*>([^]*?)<\/div>/.exec(h);
    expect(entete).not.toBeNull();
    expect(entete![0]).toContain("border-l-[3px]");
    expect(entete![0]).toContain("<svg");
    expect(entete![0]).not.toContain("data-picto");
    expect(entete![0]).not.toContain("rounded-md");
    expect(entete![1]).toContain("0/2");
  });

  it("une carte de la grille n'écrit pas le nom du réseau mais l'aria-label le dit", () => {
    const h = rendre({ rangees, entrees: [carte("x", "2026-11-11", { reseau: "tiktok", type: "video" })], reseaux: ["tiktok"] });
    const c = /<div role="group" data-carte="x"[^>]*aria-label="TikTok, Vidéo[^"]*"[^>]*>([^]*?)<\/div>/.exec(h) ?? /data-carte="x"[^>]*aria-label="TikTok, Vidéo/.exec(h);
    expect(c).not.toBeNull();
  });

  it("le format passé à la grille arrive sur la carte", () => {
    const h = rendre({ rangees, entrees: [carte("x", "2026-11-11", { reseau: "youtube-shorts", type: "video" })], reseaux: ["youtube-shorts"], formats: new Map([["x", "short" as const]]) });
    expect(h).toContain('data-format="short"');
  });

  it("mode sans rangées : même en-tête de groupe, sans résumé", () => {
    const h = rendre({ reseaux: ["tiktok", "linkedin"] });
    expect([...h.matchAll(/data-groupe-reseau="([a-z-]+)"/g)].map((m) => m[1])).toEqual(["linkedin", "tiktok"]);
    expect(h).not.toMatch(/\d+ publications? cette semaine/);
  });
});
