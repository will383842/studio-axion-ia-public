/** D-20d, étape 6 : l'écran « Mon style » et sa vue. */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => ({ ...mockNavigation, useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireStyle, lireStyleCourant } = await import("@/services/style-facecam");
const { ajouterHabitude, refuserRegle } = await import("@/services/monteur-facecam");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");
const { vueMonStyle } = await import("@/services/mon-style-facecam");
const { EcranMonStyle } = await import("@/components/facecam/parcours/MonStyle");

const VIDEO = "v-04";
const MDP = "essai-style-ecran";
const rien = () => {};

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
  const c = await construireCommande(VIDEO);
  await depots().versions.enregistrer({ id: "ver-s", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande: c, creeLe: new Date().toISOString(), majLe: new Date().toISOString() } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-s", statut: "prete" });
  await ecrireParametre("facecam.ecranUnique", true);
});

afterEach(() => vi.unstubAllEnvs());

type Vue = NonNullable<Awaited<ReturnType<typeof vueMonStyle>>>;
const rendre = (vue: Vue, plus: { confirme?: number } = {}) =>
  renderToStaticMarkup(<EcranMonStyle vue={vue} occupe={false} onGarder={rien} onTeint={rien} onDemanderRetour={rien} onRevenir={rien} onRetirer={rien} {...plus} />);

describe("D-20d · Mon style", () => {
  it("écran unique éteint : pas de vue", async () => {
    await ecrireParametre("facecam.ecranUnique", false);
    expect(await vueMonStyle(VIDEO)).toBeNull();
  });

  it("vidéo non réglable : pas de vue", async () => {
    const v = (await depots().versions.obtenir("ver-s"))!;
    await depots().versions.enregistrer({ ...v, statut: "echec" });
    expect(await vueMonStyle(VIDEO)).toBeNull();
  });

  it("le numéro, une ligne par choix, les styles d'avant, replié", async () => {
    await ecrireStyle({ ...STYLE_NEUTRE }, STYLE_NEUTRE.numero);
    const vue = (await vueMonStyle(VIDEO))!;
    expect(vue.numero).toBe((await lireStyleCourant()).numero);
    expect(vue.lignes.length).toBeGreaterThan(3);
    expect(vue.precedents.map((p) => p.numero)).toContain(STYLE_NEUTRE.numero);
    const html = rendre(vue);
    expect(html).toMatch(/^<details/);
    expect(html).not.toMatch(/<details[^>]*open/);
    for (const t of [`Mon style, n° ${vue.numero}`, "Garder les choix de cette vidéo", "Revenir à un style d’avant"]) expect(html).toContain(t);
    expect(html).not.toContain("Garder ce teint");
  });

  it("images chez Claude : la phrase suit le réglage", async () => {
    expect(rendre((await vueMonStyle(VIDEO))!)).toContain("Aucune image de vous ne part chez Claude.");
    await ecrireParametre("facecam.imagesClaude", "masquees");
    expect(rendre((await vueMonStyle(VIDEO))!)).toContain("12 images au plus partent chez Claude, visage masqué.");
  });

  it("revenir demande une confirmation", async () => {
    await ecrireStyle({ ...STYLE_NEUTRE }, STYLE_NEUTRE.numero);
    const html = rendre((await vueMonStyle(VIDEO))!, { confirme: STYLE_NEUTRE.numero });
    expect(html).toContain("Vos prochaines vidéos prendront le style n° 0. Celles déjà faites ne changent pas.");
  });

  it("X-34 : ce que j'ai retenu, et ce que j'ai refusé, seulement style qui apprend allumé", async () => {
    await ajouterHabitude("moins de cartes");
    await refuserRegle('reglage:rythmeCoupes:"serre"');
    expect((await vueMonStyle(VIDEO))!).toMatchObject({ retenu: [], refuses: [] });
    await ecrireParametre("facecam.styleApprend", true);
    const html = rendre((await vueMonStyle(VIDEO))!);
    for (const t of ["Ce que j’ai retenu", "moins de cartes", "Retirer", "coupes : ", "Me le reproposer"]) expect(html.toLowerCase()).toContain(t.toLowerCase());
    expect(html).not.toContain("reglage:");
  });
});

describe("D-20d · polices, couleurs et dates", () => {
  it("les noms de la charte, en lecture : aucune valeur de couleur", async () => {
    const vue = (await vueMonStyle(VIDEO))!;
    expect(vue.charte).toEqual(["Police : Manrope", "Couleurs : ivoire, noir, orange, terracotta"]);
    await ecrireStyle({ ...STYLE_NEUTRE, texte: { police: "Fraunces", graisses: [600], couleurs: { accent: "orangeBrique", clair: "ivoire", sombre: "encre" } } }, STYLE_NEUTRE.numero);
    const apres = (await vueMonStyle(VIDEO))!;
    expect(apres.charte).toEqual(["Police : Fraunces", "Couleurs : orange brique, ivoire, encre"]);
    const html = rendre(apres);
    for (const t of apres.charte) expect(html).toContain(t);
    expect(html).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("un style d'avant porte sa date quand elle a été gardée, et rien sinon", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-05T10:00:00Z") });
    await ecrireStyle({ ...STYLE_NEUTRE }, STYLE_NEUTRE.numero);
    const premier = (await lireStyleCourant()).numero;
    await ecrireStyle({ ...STYLE_NEUTRE }, premier);
    vi.useRealTimers();
    const vue = (await vueMonStyle(VIDEO))!;
    expect(vue.precedents.map((p) => [p.numero, p.date])).toEqual([[premier, "5 mars 2026"], [STYLE_NEUTRE.numero, undefined]]);
    expect(rendre(vue)).toContain(`n° ${premier}, du 5 mars 2026 : `);
  });

  it("écran unique éteint : la valeur enregistrée n'a pas de champ neuf", async () => {
    await ecrireParametre("facecam.ecranUnique", false);
    await ecrireStyle({ ...STYLE_NEUTRE }, STYLE_NEUTRE.numero);
    expect(Object.keys((await lireParametre<Record<string, unknown>>("facecam.styleVerrouille", {}))).sort()).toEqual(["courant", "historique"]);
  });
});
