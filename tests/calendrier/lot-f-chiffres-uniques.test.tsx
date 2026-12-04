/**
 * CAL-LOT-HF : un seul compte de « publication » pour tout le calendrier, publications du diffuseur (Zernio) comprises ;
 * Pinterest : une puce par format, jamais « 31/29 » ; bouton Pinterest masqué à 0 ; lien « Mois » daté.
 */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GrilleMois } from "@/components/calendrier/GrilleMois";
import { GrilleSemaine, texteManqueReseau, type RangeeGrille } from "@/components/calendrier/GrilleSemaine";
import { regrouperBilan } from "@/components/calendrier/bilan-par-reseau";
import { BoutonValiderBrouillonsPinterest, libelleValidation } from "@/components/calendrier/BoutonValiderBrouillonsPinterest";
import { compterAujourdhui } from "@/components/calendrier/BandeauAujourdhui";
import { nombreDePublications } from "@/components/calendrier/compteurs-publications";
import type { IdReseau } from "@/domaine/types";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import type { LigneBilanFormat } from "@/domaine/calendrier/format-editorial";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));
const listerCalendrier = vi.fn(async () => [] as unknown[]);
vi.mock("@/services/publications", () => ({ listerCalendrier: () => listerCalendrier(), listerAProgrammer: async () => [] }));
const { monter } = await import("../aides/crochets-factices");
const { cleJour } = await import("@/lib/dates");

const maintenant = new Date().toISOString();
/** Quatre publications venues du diffuseur (reprises ou envoyées par lui) : 2 LinkedIn, 1 Instagram, 1 Facebook. */
const ZERNIO = [
  { id: "z1", statut: "publiee", via: "zernio", rapatrieeLe: maintenant, reseau: "linkedin" },
  { id: "z2", statut: "programmee", via: "zernio", rapatrieeLe: maintenant, reseau: "linkedin" },
  { id: "z3", statut: "programmee", via: "zernio", etatEnvoi: "envoye", idExterne: "x3", reseau: "instagram" },
  { id: "z4", statut: "publiee", via: "zernio", rapatrieeLe: maintenant, reseau: "facebook" },
];

async function page(pubs: Record<string, unknown>[], params: Record<string, string> = {}): Promise<string> {
  monter(() => null, {}).rendre();
  listerCalendrier.mockResolvedValueOnce([{ jour: cleJour(new Date()), publications: pubs.map((p) => ({ date: maintenant, texte: "Un texte", reseauNom: "Réseau", video: null, ...p })) }]);
  const { default: Page } = await import("../../src/app/(studio)/calendrier/page");
  return renderToStaticMarkup((await Page({ searchParams: Promise.resolve(params) })) as ReactElement);
}
const texte = (h: string) => h.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("un seul compte, Zernio compris (page, même semaine)", () => {
  beforeEach(() => listerCalendrier.mockReset());

  it("en-têtes de réseau, ligne de période, bandeau Aujourd'hui et bilan disent le même nombre", async () => {
    const h = await page(ZERNIO);
    const grille = h.slice(h.lastIndexOf("hidden min-[861px]:block"));
    const parReseau = Object.fromEntries([...grille.matchAll(/data-total-reseau="([\w-]+)"[^>]*>\s*([^<]*)</g)].map((m) => [m[1], m[2].trim()]));
    expect(parReseau).toMatchObject({ linkedin: "2 publications", instagram: "1 publication", facebook: "1 publication" });
    const sommeEntetes = Object.values(parReseau).reduce((n, t) => n + Number.parseInt(t, 10), 0);
    expect(sommeEntetes).toBe(4);
    const t = texte(h);
    expect(t).toContain("4 publications cette semaine");
    expect(t).toMatch(/: 4 publications, dont 0 à valider/);
    expect(h).toMatch(/data-total-semaine[^>]*>\s*<strong[^>]*>4<\/strong>/);
  });

  it("le lien « Mois » garde la semaine regardée (date du lundi)", async () => {
    const h = await page(ZERNIO, { semaine: "3" });
    expect(h).toMatch(/href="\/calendrier\?vue=mois&amp;date=\d{4}-\d{2}-\d{2}"/);
  });

  it("une semaine sans rien : un seul message vide côté page, celui de la grille est masqué", async () => {
    const h = await page([]);
    expect(h).toContain("Semaine libre");
    expect(h).toContain("[&amp;_[data-message-vide-grille]]:hidden");
  });
});

describe("compteurs purs", () => {
  const e = (etat: string, reseau = "linkedin", jour = "2026-12-03") => ({ etat, reseau: reseau as IdReseau, jour });
  it("même fonction : jour, mois, réseaux", () => {
    const toutes = [e("publie"), e("programme_diffuseur"), e("a_valider"), e("idee"), e("essai"), e("manquee"), e("programme", "pinterest", "2026-12-04"), e("publie", "tiktok", "2026-11-30")];
    expect(nombreDePublications(toutes)).toBe(5);
    expect(nombreDePublications(toutes, { jour: "2026-12-03" })).toBe(3);
    expect(nombreDePublications(toutes, { mois: "2026-12" })).toBe(4);
    expect(nombreDePublications(toutes, { mois: "2026-12", reseaux: ["linkedin"] })).toBe(3);
    expect(compterAujourdhui(toutes, "2026-12-03")).toEqual({ total: 3, aValider: 1 });
  });
  it("vue Mois : le repère d'un jour compte comme la semaine (idée, essai et manquée exclus)", () => {
    const entrees = [e("publie"), e("programme_diffuseur"), e("idee"), e("manquee")].map((x, i) => ({ ...x, cle: `c${i}`, type: "image" as const })) as EntreeCarte[];
    const h = renderToStaticMarkup(<GrilleMois mois="2026-12" aujourdhui="2026-12-03" entrees={entrees} reseaux={["linkedin"]} />);
    expect(h).toContain("2 publications");
    expect(h).not.toContain("4 publications");
  });
});

describe("Pinterest : une puce par format", () => {
  const epingles = { id: "pinterest-epingles", reseau: "pinterest", libelle: "Épingles", format: "epingle", accepte: () => true, cible: 28, programme: 31, manque: 0 } as RangeeGrille;
  const infographies = { id: "pinterest-infographies", reseau: "pinterest", libelle: "Infographies", format: "infographie", accepte: () => false, cible: 1, programme: 0, manque: 1 } as RangeeGrille;
  const rendu = renderToStaticMarkup(<GrilleSemaine semaineDu="2026-12-03" aujourdhui="2026-12-03" entrees={[]} reseaux={["pinterest"]} rangees={[epingles, infographies]} />);

  it("31 épingles pour 28 et 0 infographie pour 1 : jamais « 31/29 », manque « 1 infographie »", () => {
    expect(rendu).not.toContain("31/29");
    expect(rendu).not.toContain("31 sur 29");
    expect(rendu).toMatch(/data-puce-format="pinterest-epingles"[^>]*>[^]*?31\/28/);
    expect(rendu).toMatch(/data-puce-format="pinterest-infographies"[^>]*>[^]*?0\/1[^]*?manque 1 infographie/);
    expect(rendu).not.toMatch(/manque 1 publication/);
  });
  it("le texte de manque nomme le format, jamais « publication »", () => {
    expect(texteManqueReseau([epingles, infographies])).toBe("1 infographie");
    expect(texteManqueReseau([{ manque: 2, format: "carrousel" }])).toBe("2 carrousels");
  });
  it("le bilan ne compte pas les épingles en trop dans les infographies manquantes", () => {
    const ligne = (format: LigneBilanFormat["format"], cible: number, programme: number): LigneBilanFormat => ({ format, reseau: "pinterest", cible, programme, manque: Math.max(0, cible - programme), autorise: true, joursManques: [] }) as LigneBilanFormat;
    const [g] = regrouperBilan({ lignes: [ligne("epingle", 28, 31), ligne("infographie", 1, 0)], inconnus: 0 } as never);
    expect(g.cible).toBe(29);
    expect(g.programme).toBe(28);
    expect(g.manque).toBe(1);
  });
});

describe("bouton Pinterest", () => {
  const valider = async () => ({ validees: 0, laissees: [] });
  it("masqué à 0 brouillon, nombre dans le libellé sinon", () => {
    expect(renderToStaticMarkup(<BoutonValiderBrouillonsPinterest valider={valider} nombre={0} />)).toBe("");
    expect(renderToStaticMarkup(<BoutonValiderBrouillonsPinterest valider={valider} nombre={12} />)).toContain("Valider 12 épingles en brouillon");
    expect(libelleValidation(1)).toBe("Valider 1 épingle en brouillon");
    expect(renderToStaticMarkup(<BoutonValiderBrouillonsPinterest valider={valider} />)).toContain("(7 prochains jours)");
  });
});
