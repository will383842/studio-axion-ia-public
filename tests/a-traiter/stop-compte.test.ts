/** V1-E (audit L8, point 1) : STOP reçoit le compte de la carte ; un STOP simulé ne classe pas la carte ; sans compte connu, STOP est caché. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({})) }));
const { reinitialiserDepots } = await import("@/donnees/memoire");
const A = await import("@/services/a-traiter");
const { EcranATraiter } = await import("@/components/a-traiter/EcranATraiter");

const ALLUME = { A_TRAITER_ENABLED: "1" };
let depot = A.creerDepotMemoire();
beforeEach(() => {
  reinitialiserDepots();
  depot = A.creerDepotMemoire();
});
const entree = (o: object = {}) => ({ idEvenement: "ev-1", reseau: "linkedin", post: "post-1", mot: "GUIDE", motif: "mot_manuel", commentaire: "GUIDE", reponse: "Bonjour !", ...o });
const carte = (o: object = {}) => ({ idEvenement: "ev-1", reseau: "linkedin" as const, post: "p", lienPost: null, mot: "GUIDE", motif: "mot_manuel" as const, extrait: "GUIDE", creeLe: "2026-12-01T10:00:00.000Z", statut: "a_traiter" as const, kit: "Bonjour", ...o });
const vue = (cartes: object[]) => ({ etat: "normal" as const, cartes: cartes as never, compteur: cartes.length });

describe("V1-E · STOP", () => {
  it("un STOP simulé ne classe PAS la carte (elle reste à traiter)", async () => {
    await A.enregistrerATraiter(entree(), { env: ALLUME, depot });
    const r = await A.arreterSansClasser("ev-1", "compte-1", { env: ALLUME, depot });
    expect(r).toEqual({ issue: "simule", raison: "stop_simule" });
    expect((await depot.lire())[0].statut).toBe("a_traiter");
  });

  it("sans compte connu : refus, rien n'est posé", async () => {
    await A.enregistrerATraiter(entree(), { env: ALLUME, depot });
    const r = await A.arreterSansClasser("ev-1", "", { env: ALLUME, depot });
    expect(r.issue).toBe("refuse");
    expect((await depot.lire())[0].statut).toBe("a_traiter");
  });

  it("éteint : simulé, rien n'est écrit", async () => {
    expect((await A.arreterSansClasser("ev-1", "c", { env: {}, depot })).issue).toBe("simule");
  });

  it("l'écran grise STOP (et le dit) quand le compte de la carte est inconnu", () => {
    const avec = renderToStaticMarkup(createElement(EcranATraiter, { vue: vue([carte({ idCompte: "compte-1" })]), services: {} as never, compte: "" }));
    const sans = renderToStaticMarkup(createElement(EcranATraiter, { vue: vue([carte()]), services: {} as never, compte: "" }));
    expect(avec).toContain("STOP");
    expect(avec).not.toContain("data-stop-sans-compte");
    expect(sans).toContain("data-stop-sans-compte");
  });

  it("l'écran donne le compte de la carte à STOP ; la page passe par le STOP qui ne classe pas", () => {
    const e = readFileSync("src/components/a-traiter/EcranATraiter.tsx", "utf8");
    expect(e).toMatch(/services\.stop\(carte\.idEvenement, carte\.idCompte/);
    const p = readFileSync("src/app/(studio)/a-traiter/page.tsx", "utf8");
    expect(p).toContain("arreterSansClasser");
  });
});
