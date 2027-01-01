/** Fiche A-14a, côté écrans : onglets de « Mes vidéos », carnet d'idées, « Repartir d'un modèle ». */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { retourAssistant, lienEcrireTexte } from "@/domaine/retour-video";
import type { Idee } from "@/domaine/types";

const m = vi.hoisted(() => ({ masques: [] as string[], poussees: [] as string[], elements: [] as { libelle?: string; onSelect?: () => void }[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: (a: string) => void m.poussees.push(a) }), usePathname: () => "/ecrire", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/(studio)/ecrire/actions", () => ({ ajouterIdeeEcrireAction: vi.fn(), archiverIdeeAction: vi.fn(), restaurerIdeeAction: vi.fn() }));
vi.mock("@/components/ui/Menu", () => ({
  Menu: ({ elements }: { elements: unknown[] }) => {
    m.elements.push(...(elements as typeof m.elements));
    return null;
  },
}));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "essai" }) }));
vi.mock("@/services/formats-masques", () => ({ formatsMasquesParReglage: async () => m.masques }));
vi.mock("@/services/formats", () => ({ listerFormatsAvecCompteurs: async () => [] }));
const modele = (id: string, formatId: string) => ({ id, formatId, nom: `Modèle ${id}`, dureeSec: 30, ratios: ["9:16"], format: { id: formatId, nom: formatId, icone: "film" } });
vi.mock("@/services/modeles", () => ({ listerModeles: async () => [modele("m-image", "image-video"), modele("m-avocat", "avocat")] }));

const { OngletsMesVideos } = await import("@/components/videos/OngletsMesVideos");
const { OngletIdees } = await import("@/components/ecrire/OngletIdees");
const { default: PageNouvelle } = await import("@/app/(studio)/nouvelle/page");

const TROIS = ["image-video", "tutoriel-outil", "video-longue"];
const onglets = (compteParFormat: Record<string, number>, masques?: string[], actif = "toutes") =>
  renderToStaticMarkup(<OngletsMesVideos actif={actif} compteParFormat={compteParFormat} nbToutes={1} nbBrouillons={0} nbArchivees={0} masques={masques} />);

describe("A-14a · onglets de Mes vidéos", () => {
  it.each(TROIS)("« %s » masqué sans vidéo : plus d'onglet", (id) => {
    expect(onglets({})).toContain(`href="/formats/${id}"`);
    expect(onglets({}, [id])).not.toContain(`href="/formats/${id}"`);
  });
  it.each(TROIS)("« %s » masqué avec une vidéo : onglet et compteur inchangés", (id) => {
    expect(onglets({ [id]: 2 }, [id])).toBe(onglets({ [id]: 2 }));
  });
  it("masqué mais ouvert : l'onglet reste", () => {
    expect(onglets({}, TROIS, "image-video")).toContain('href="/formats/image-video"');
  });
  it("liste vide : identique à aujourd'hui", () => {
    expect(onglets({}, [])).toBe(onglets({}));
  });
});

const idee = (extra: Partial<Idee>): Idee => ({ id: "i1", texte: "Une idée", creeLe: "2026-12-01T10:00:00Z", etat: "nouvelle", formatSuggere: "avocat", ...extra }) as Idee;
const lien = (format: string) => `href="${lienEcrireTexte({ ideeId: "i1", retour: retourAssistant(format) }).replaceAll("&", "&amp;")}"`;

describe("A-14a · idées (côté écran)", () => {
  it("idée « avocat », « avocat » masqué : le bouton ouvre la face caméra, comme le service", () => {
    expect(renderToStaticMarkup(<OngletIdees idees={[idee({})]} />)).toContain(lien("avocat"));
    expect(renderToStaticMarkup(<OngletIdees idees={[idee({})]} masques={["avocat"]} />)).toContain(lien("facecam"));
  });
  it("une vidéo déjà faite depuis une idée se rouvre dans SON format, même masqué", () => {
    m.elements.length = 0;
    m.poussees.length = 0;
    renderToStaticMarkup(<OngletIdees idees={[idee({ etat: "en-video", videoId: "v1" })]} masques={["avocat"]} />);
    m.elements.find((e) => e.libelle === "Voir la vidéo")!.onSelect!();
    expect(m.poussees).toEqual(["/nouvelle/avocat?brouillon=v1"]);
  });
});

describe("A-14a · « Repartir d'un modèle »", () => {
  it("le modèle d'un format masqué quitte ce carrousel ; liste vide : tout reste", async () => {
    m.masques = [];
    expect(renderToStaticMarkup(await PageNouvelle())).toContain("modele=m-image");
    m.masques = ["image-video"];
    const html = renderToStaticMarkup(await PageNouvelle());
    expect(html).not.toContain("modele=m-image");
    expect(html).toContain("modele=m-avocat");
  });
});
