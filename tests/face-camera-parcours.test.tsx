/** D-17 : le parcours face caméra (étapes, écrans, menu, envois) et le rafraîchissement de ses écrans. */
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockNavigation } from "./helpers/next-mocks";
import { readFileSync } from "node:fs";
import { EtatFacecam } from "@/domaine/facecam";
import { ETAPES_PARCOURS, etapeCourante, etatDeLaVideo, type EtapeParcours } from "@/domaine/facecam-parcours";
import type { StatutVideo } from "@/domaine/types";

const { chemins, issue, monde } = vi.hoisted(() => ({
  chemins: [] as string[],
  /** Ce que voient les écrans : réglage, vidéo, version à envoyer. */
  monde: {
    allume: true,
    nom: "Face caméra",
    video: null as unknown,
    vue: null as unknown,
    aFilmer: [] as { varianteId: string; titre: string }[],
    prompteur: "Bonjour à tous.",
    chemin: "/",
    pousses: [] as string[],
    pretDrive: undefined as undefined | ((p: { fichierId: string; dureeSec: number }) => Promise<void>),
    clics: [] as (() => unknown)[],
    ouvrir: false,
  },
  issue: { courante: { ok: true, donnees: {} } as unknown },
}));
vi.mock("next/cache", () => ({ revalidatePath: (chemin: string) => void chemins.push(chemin) }));
// L'issue de chaque action est imposée : aucun service n'est appelé.
vi.mock("@/services/_commun", async (original) => ({ ...(await original<typeof import("@/services/_commun")>()), essayer: async () => issue.courante }));

vi.mock("next/navigation", () => ({
  ...mockNavigation,
  usePathname: () => monde.chemin,
  useRouter: () => ({ push: (a: string) => void monde.pousses.push(a), refresh: () => undefined, replace: () => undefined }),
}));
// Seul `DejaFilme` en a besoin : son premier état (« ouvert ») est forcé pour atteindre « Continuer ».
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: (initial: unknown) => {
      if (monde.ouvrir && initial === false) {
        monde.ouvrir = false;
        return react.useState(true);
      }
      return react.useState(initial);
    },
  };
});
vi.mock("@/components/ui/Bouton", async (original) => {
  const vrai = await original<typeof import("@/components/ui/Bouton")>();
  const react = await import("react");
  return {
    ...vrai,
    Bouton: (p: Parameters<typeof vrai.Bouton>[0]) => {
      if (p.onClick) monde.clics.push(p.onClick as unknown as () => unknown);
      return react.createElement(vrai.Bouton, p);
    },
  };
});
vi.mock("@/components/google-drive/SelecteurDrive", () => ({
  SelecteurDrive: ({ onPret }: { onPret: typeof monde.pretDrive }) => {
    monde.pretDrive = onPret;
    return null;
  },
}));
vi.mock("@/services/auth", async (original) => ({ ...(await original<object>()), exigerSession: async () => ({}) }));
vi.mock("@/services/reglages-facecam", () => ({ lireReglageFacecam: async (cle: string) => (cartes.eteints.includes(cle) ? false : monde.allume) }));
vi.mock("@/services/style-facecam", () => ({ lireStyleCourant: async () => ({ nomAffiche: monde.nom }), ouvertureDesReglages: async () => ({ ouverts: ["formats"] }), stylesPrecedents: async () => ({ courant: { numero: 0 }, phrase: "", precedents: [] }) }));
vi.mock("@/services/videos", async (original) => ({ ...(await original<object>()), obtenirVideo: async () => monde.video }));
vi.mock("@/services/monteur-facecam", async (original) => ({ ...(await original<object>()), vueVotreVideo: async () => ({}), vueReglagesVideo: async () => ({ ouverts: ["formats"], valeurs: {}, derniers: {}, possible: true }) }));
vi.mock("@/services/envoi-facecam", async (original) => ({
  ...(await original<object>()),
  vueEnvoiFacecam: async () => monde.vue,
  versionsFacecamAEnvoyer: async (limite = 3) => monde.aFilmer.slice(0, limite),
  recevoirVideoFacecam: async () => undefined,
  creerVersionFacecamDepuisTexte: async () => undefined,
}));
// Les composants posés sont remplacés par leur nom et leurs propriétés : l'essai porte sur la page.
// Les cartes posées par X-19c (et les suivantes) : leurs lectures sont fabriquées, chaque réglage s'éteint seul.
const cartes = vi.hoisted(() => ({ eteints: [] as string[], lectures: [] as string[], panne: false }));
vi.mock("@/services/remarques-facecam", () => ({
  listerRemarques: async () => {
    cartes.lectures.push("remarques");
    if (cartes.panne) throw new Error("panne");
    return [];
  },
}));
vi.mock("@/services/dictee-facecam", async (original) => ({ ...(await original<object>()), dicteePossible: async () => false }));
vi.mock("@/components/facecam/retours/CarnetRetoursLie", () => ({ CarnetRetoursLie: pose("CarnetRetoursLie") }));
const pose = vi.hoisted(() => (nom: string) => (p: Record<string, unknown>) => {
  const { children, ...reste } = p;
  return { $$typeof: Symbol.for("react.transitional.element"), type: "div", key: null, props: { "data-pose": nom, "data-p": JSON.stringify(reste), children } };
});
vi.mock("@/components/facecam/DepartIpad", () => ({ DepartIpad: pose("DepartIpad") }));
vi.mock("@/components/tournage/LecturePrompteur", () => ({ LecturePrompteur: pose("LecturePrompteur") }));
vi.mock("@/components/facecam/AttenteFacecam", () => ({ AttenteFacecam: pose("AttenteFacecam") }));
vi.mock("@/components/facecam/VotreVideoFacecam", () => ({ VotreVideoFacecam: pose("VotreVideoFacecam") }));
vi.mock("@/components/facecam/parcours/AvantDeFilmer", () => ({ AvantDeFilmer: pose("AvantDeFilmer") }));
vi.mock("@/components/facecam/parcours/EtapeJeLis", () => ({ EtapeJeLis: pose("EtapeJeLis") }));
vi.mock("@/components/facecam/ListeVersions", () => ({ ListeVersions: pose("ListeVersions") }));
vi.mock("@/components/facecam/parcours/ReglagesSimples", () => ({ ReglagesSimples: pose("ReglagesSimples") }));
vi.mock("@/services/mon-materiel", () => ({ monMateriel: async () => [] }));
vi.mock("@/services/versions-facecam", () => ({ versionsDeLaVideo: async () => ({}) }));
vi.mock("@/services/relance-facecam", () => ({ attenteDeLaVideo: async () => null }));
vi.mock("@/components/videos/LecteurVersions", () => ({ LecteurVersions: pose("LecteurVersions") }));

import * as envoi from "@/app/(studio)/envoyer/actions";
import { rafraichirFaceCamera } from "@/app/(studio)/face-camera/rafraichir";
import * as facecam from "@/app/(studio)/videos/actions-facecam";
import * as formats from "@/app/(studio)/videos/actions-formats-facecam";

beforeEach(() => {
  chemins.length = 0;
});

describe("les six étapes", () => {
  it("sont dans l'ordre, avec leur libellé", () => {
    expect(ETAPES_PARCOURS.map((e) => [e.id, e.libelle])).toEqual([
      ["texte", "Texte"],
      ["avant-de-filmer", "Avant de filmer"],
      ["je-lis", "Je lis"],
      ["envoi", "J'envoie"],
      ["montage", "Montage"],
      ["ma-video", "Ma vidéo"],
    ]);
  });
});

describe("etapeCourante", () => {
  const PAR_ETAT: Record<EtatFacecam, EtapeParcours> = {
    [EtatFacecam.EnvoiEnCours]: "envoi",
    [EtatFacecam.EnvoiCoupe]: "envoi",
    [EtatFacecam.FichierReduitIos]: "envoi",
    [EtatFacecam.HdrOuLog]: "envoi",
    [EtatFacecam.Montage]: "montage",
    [EtatFacecam.TexteNonRetrouve]: "montage",
    [EtatFacecam.VisageIntrouvable]: "montage",
    [EtatFacecam.PlafondAtteint]: "montage",
    [EtatFacecam.EffetRate]: "ma-video",
    [EtatFacecam.ConsigneNonComprise]: "ma-video",
    [EtatFacecam.Prete]: "ma-video",
    [EtatFacecam.Publiee]: "ma-video",
    [EtatFacecam.MiseEnTexteRatee]: "montage",
    [EtatFacecam.AucuneVoix]: "montage",
    [EtatFacecam.PriseIllisible]: "montage",
    [EtatFacecam.SousTitresManquants]: "ma-video",
    [EtatFacecam.EnFile]: "montage",
    [EtatFacecam.Annulee]: "montage",
    [EtatFacecam.EnvoiRefuse]: "envoi",
    [EtatFacecam.ControleNonFait]: "ma-video",
    [EtatFacecam.PriseSignalee]: "ma-video",
    [EtatFacecam.AVerifier]: "ma-video",
    [EtatFacecam.LogConverti]: "ma-video",
    [EtatFacecam.ReecouteEnCours]: "montage",
    [EtatFacecam.AnimationsEnCours]: "montage",
    [EtatFacecam.AnimationRepliee]: "ma-video",
    [EtatFacecam.ApercuPret]: "ma-video",
  };

  it.each(Object.entries(PAR_ETAT))("%s mène à %s, texte validé ou non", (etat, etape) => {
    for (const texteValide of [true, false]) expect(etapeCourante({ etat: etat as EtatFacecam, texteValide })).toBe(etape);
  });

  it.each([null, "inconnu" as EtatFacecam, "toString" as EtatFacecam])("sans état reconnu (%s), le texte décide", (etat) => {
    expect(etapeCourante({ etat, texteValide: false })).toBe("texte");
    expect(etapeCourante({ etat, texteValide: true })).toBe("avant-de-filmer");
  });
});

describe("etatDeLaVideo", () => {
  const PAR_STATUT: Record<StatutVideo, EtatFacecam | null> = {
    brouillon: null,
    maquette: null,
    en_file: EtatFacecam.Montage,
    en_fabrication: EtatFacecam.Montage,
    echec: EtatFacecam.Montage,
    annulee: EtatFacecam.Montage,
    prete: EtatFacecam.Prete,
    archivee: EtatFacecam.Prete,
  };

  it.each(Object.entries(PAR_STATUT))("%s", (statut, etat) => {
    expect(etatDeLaVideo({ statut: statut as StatutVideo })).toBe(etat);
  });

  it("publiée ne compte que pour une vidéo prête ou archivée", () => {
    expect(etatDeLaVideo({ statut: "prete", etapeEditoriale: "publiee" })).toBe(EtatFacecam.Publiee);
    expect(etatDeLaVideo({ statut: "archivee", etapeEditoriale: "publiee" })).toBe(EtatFacecam.Publiee);
    expect(etatDeLaVideo({ statut: "prete", etapeEditoriale: "programmee" })).toBe(EtatFacecam.Prete);
    expect(etatDeLaVideo({ statut: "en_file", etapeEditoriale: "publiee" })).toBe(EtatFacecam.Montage);
    expect(etatDeLaVideo({ statut: "brouillon", etapeEditoriale: "publiee" })).toBeNull();
  });
});

describe("rafraichirFaceCamera", () => {
  it("rafraîchit les listes et les deux pages de la vidéo", () => {
    rafraichirFaceCamera("v1");
    expect(chemins).toEqual(["/videos", "/videos/v1", "/face-camera", "/face-camera/v1"]);
  });

  it("sans vidéo, rafraîchit les deux listes", () => {
    rafraichirFaceCamera();
    expect(chemins).toEqual(["/videos", "/face-camera"]);
  });
});

describe("les actions face caméra", () => {
  type Action = (...args: unknown[]) => Promise<unknown>;
  const VIDEO = ["/videos", "/videos/v1"];
  const NOUVEAU = ["/videos", "/videos/v1", "/face-camera", "/face-camera/v1"];
  const SANS_VIDEO = ["/videos", "/face-camera"];
  /** Par action : rafraîchissements d'avant, ceux faits même après un échec, et le nouveau (après réussite seulement). */
  const ATTENDUS: Record<string, { toujours: string[]; reussite?: string[]; nouveau: string[] }> = {
    discuterAvecMonteurAction: { toujours: VIDEO, nouveau: NOUVEAU },
    annulerConsigneAction: { toujours: VIDEO, nouveau: NOUVEAU },
    basculerCoupeAction: { toujours: VIDEO, nouveau: NOUVEAU },
    retoucherImageAction: { toujours: VIDEO, nouveau: NOUVEAU },
    validerMonLookAction: { toujours: VIDEO, nouveau: NOUVEAU },
    revenirVersionAvantAction: { toujours: VIDEO, nouveau: NOUVEAU },
    garderAnimationAction: { toujours: ["/bibliotheque"], nouveau: SANS_VIDEO },
    renommerAnimationAction: { toujours: ["/bibliotheque"], nouveau: SANS_VIDEO },
    retirerAnimationAction: { toujours: ["/bibliotheque"], nouveau: SANS_VIDEO },
    ajouterHabitudeAction: { toujours: ["/reglages"], nouveau: SANS_VIDEO },
    retirerHabitudeAction: { toujours: ["/reglages"], nouveau: SANS_VIDEO },
    retirerPassageAction: { toujours: VIDEO, nouveau: NOUVEAU },
    trierPassagesAction: { toujours: VIDEO, nouveau: NOUVEAU },
    retirerCarteAutoAction: { toujours: VIDEO, nouveau: NOUVEAU },
    remettreCarteAutoAction: { toujours: VIDEO, nouveau: NOUVEAU },
    deplacerCarteAction: { toujours: VIDEO, nouveau: NOUVEAU },
    changerTexteCarteAction: { toujours: VIDEO, nouveau: NOUVEAU },
    changerAnimationCarteAction: { toujours: VIDEO, nouveau: NOUVEAU },
    reessayerEffetAction: { toujours: VIDEO, nouveau: NOUVEAU },
    reessayerMiseEnTexteAction: { toujours: VIDEO, nouveau: NOUVEAU },
    livrerSansMontageAction: { toujours: VIDEO, nouveau: NOUVEAU },
    relancerHabillageAction: { toujours: VIDEO, nouveau: NOUVEAU },
    transcrireRemarqueAction: { toujours: [], nouveau: [] },
    validerLogoOutilAction: { toujours: [], nouveau: SANS_VIDEO },
    repondreAvisPriseAction: { toujours: VIDEO, nouveau: NOUVEAU },
    lancerVersionCompleteAction: { toujours: VIDEO, nouveau: NOUVEAU },
    repondreEffacementPriseAction: { toujours: VIDEO, nouveau: NOUVEAU },
    // X-21 : lire la liste ou regarder une version ne change rien, donc rien n'est rafraîchi.
    versionsDeLaVideoAction: { toujours: [], nouveau: [] },
    lectureDeLaVersionAction: { toujours: [], nouveau: [] },
    revenirAVersionAction: { toujours: VIDEO, nouveau: NOUVEAU },
    // X-22d : l'aperçu ne change pas la fiche de la vidéo ; seul l'écran face caméra est rafraîchi.
    lancerApercuAction: { toujours: [], nouveau: NOUVEAU },
    annulerApercuAction: { toujours: [], nouveau: NOUVEAU },
    // X-37 : le témoin et « un autre style » sont des aperçus.
    lancerTemoinAction: { toujours: [], nouveau: NOUVEAU },
    autreStyleAction: { toujours: [], nouveau: NOUVEAU },
    // Le second argument est la vidéo.
    reglerSeuilAlerteAction: { toujours: ["/reglages"], nouveau: ["/videos", "/videos/x", "/face-camera", "/face-camera/x"] },
    changerFormatsFacecamAction: { toujours: VIDEO, nouveau: NOUVEAU },
    recevoirVideoFacecamAction: { toujours: ["/videos", "/"], nouveau: NOUVEAU },
    creerVersionDejaFilmeeAction: { toujours: [], reussite: ["/"], nouveau: SANS_VIDEO },
  };
  const ACTIONS = { ...facecam, ...formats, ...envoi } as unknown as Record<string, Action>;

  it("sont toutes couvertes par cet essai", () => {
    expect(Object.keys(ACTIONS).sort()).toEqual(Object.keys(ATTENDUS).sort());
  });

  it.each(Object.entries(ATTENDUS))("%s : après une réussite", async (nom, a) => {
    issue.courante = { ok: true, donnees: { videoId: "v1" } };
    await expect(ACTIONS[nom]("v1", "x")).resolves.toBe(issue.courante);
    expect(chemins).toEqual([...a.toujours, ...(a.reussite ?? []), ...a.nouveau]);
  });

  it.each(Object.entries(ATTENDUS))("%s : après un échec", async (nom, a) => {
    issue.courante = { ok: false, code: "ERREUR", message: "Échec." };
    await expect(ACTIONS[nom]("v1", "x")).resolves.toBe(issue.courante);
    expect(chemins).toEqual(a.toujours);
  });
});

/** Rend une page serveur, composants serveur internes compris (`renderToStaticMarkup` n'attend pas les promesses). */
async function resoudre(noeud: ReactNode): Promise<ReactNode> {
  if (Array.isArray(noeud)) return Promise.all(noeud.map(resoudre));
  if (!isValidElement(noeud)) return noeud;
  const e = noeud as ReactElement<{ children?: ReactNode }>;
  if (typeof e.type === "function" && e.type.constructor.name === "AsyncFunction") {
    return resoudre(await (e.type as (p: unknown) => Promise<ReactNode>)(e.props));
  }
  return e.props.children === undefined ? e : { ...e, props: { ...e.props, children: await resoudre(e.props.children) } };
}

const pageListe = async (recherche: Record<string, string> = {}) => {
  const { default: Page } = await import("@/app/(studio)/face-camera/page");
  return renderToStaticMarkup((await resoudre(await Page({ searchParams: Promise.resolve(recherche) }))) as ReactElement);
};
const pageVideo = async () => {
  const { default: Page } = await import("@/app/(studio)/face-camera/[videoId]/page");
  return renderToStaticMarkup((await resoudre(await Page({ params: Promise.resolve({ videoId: "v1" }) }))) as ReactElement);
};
const video = (v: Record<string, unknown> = {}, travail?: unknown) => ({
  video: { id: "v1", formatId: "facecam", titre: "Essai", statut: "prete", ...v },
  sorties: [{ id: "s1", ratio: "9:16", url: "/f/s1.mp4", vignette: "" }],
  versions: [],
  travail,
});
const etapeMarquee = (html: string) => html.match(/aria-current="step">(?:<span[^>]*>[^<]*<\/span>)?([^<]+)/)?.[1];
const poses = (html: string) => [...html.matchAll(/data-pose="(\w+)"/g)].map((m) => m[1]);

describe("les écrans", () => {
  beforeEach(() => {
    Object.assign(monde, { allume: true, nom: "Face caméra", video: video(), vue: { varianteId: "var1", code: "C", titre: "Mon titre", dejaRecue: false }, aFilmer: [] });
  });

  it("réglage éteint : les deux pages n'existent pas", async () => {
    monde.allume = false;
    await expect(pageListe()).rejects.toThrow("NOT_FOUND");
    await expect(pageVideo()).rejects.toThrow("NOT_FOUND");
  });

  it("sans version : « Commencer », et « J'ai déjà filmé » est proposé", async () => {
    const html = await pageListe();
    expect(etapeMarquee(html)).toBe("Texte");
    expect(html).toContain("Aucune vidéo à filmer");
    expect(html).toMatch(/href="\/ecrire\/atelier\?retour=%2Fface-camera"[^>]*>Commencer/);
    expect(html).toContain("déjà filmé");
  });

  it("une version à filmer mène à son étape « Avant de filmer »", async () => {
    monde.aFilmer = [{ varianteId: "var1", titre: "À moi" }];
    expect(await pageListe()).toContain('href="/face-camera?variante=var1"');
  });

  it("quatre vidéos à filmer : les quatre sont proposées", async () => {
    monde.aFilmer = [1, 2, 3, 4].map((n) => ({ varianteId: `var${n}`, titre: `Titre ${n}` }));
    const html = await pageListe();
    for (const { varianteId } of monde.aFilmer) expect(html).toContain(`href="/face-camera?variante=${varianteId}"`);
  });

  it("avec une version : « Avant de filmer » pose le contrôle et ses deux suites", async () => {
    for (const recherche of [{ variante: "var1" }, { variante: "var1", etape: "n'importe" }] as Record<string, string>[]) {
      const html = await pageListe(recherche);
      expect(etapeMarquee(html)).toBe("Avant de filmer");
      expect(poses(html)).toEqual(["AvantDeFilmer"]);
      expect(html).toContain("/face-camera?variante=var1&amp;etape=je-lis");
      expect(html).toContain("/face-camera?variante=var1&amp;etape=envoi");
    }
  });

  it("« Je lis » pose son écran, « J'envoie » l'envoi qui reste dans le parcours", async () => {
    const lecture = await pageListeAvecPrompteur({ variante: "var1", etape: "je-lis" });
    expect(etapeMarquee(lecture)).toBe("Je lis");
    expect(poses(lecture)).toEqual(["EtapeJeLis"]);
    const envoi = await pageListe({ variante: "var1", etape: "envoi" });
    expect(etapeMarquee(envoi)).toBe("J&#x27;envoie");
    expect(envoi).toContain("Choisir ma vidéo");
    expect(envoi).toContain("Avant d&#x27;envoyer, si vous voulez");
  });

  it("variante introuvable : introuvable", async () => {
    monde.vue = null;
    await expect(pageListe({ variante: "x" })).rejects.toThrow("NOT_FOUND");
  });

  it("vidéo déjà reçue : renvoi vers sa page", async () => {
    monde.vue = { varianteId: "var1", titre: "t", dejaRecue: true, videoId: "v1" };
    await expect(pageListe({ variante: "var1" })).rejects.toThrow("REDIRECT /face-camera/v1");
  });

  it.each([
    ["absente", null],
    ["à la corbeille", video({ corbeilleLe: "2026-12-01T00:00:00.000Z" })],
    ["d'un autre format", video({ formatId: "cas-concret" })],
  ])("vidéo %s : introuvable", async (_cas, v) => {
    monde.video = v;
    await expect(pageVideo()).rejects.toThrow("NOT_FOUND");
  });

  it("en fabrication ou en échec : « Montage » pose l'attente (qui propose de reprendre)", async () => {
    for (const statut of ["en_cours", "echec"]) {
      monde.video = video({ statut: statut === "echec" ? "echec" : "en_fabrication" }, { id: "t", statut });
      const html = await pageVideo();
      expect(etapeMarquee(html)).toBe("Montage");
      expect(poses(html)).toEqual(["AttenteFacecam"]);
    }
  });

  it("montage en échec : un lien mène à la fiche", async () => {
    monde.video = video({ statut: "echec" }, { id: "t", statut: "echec" });
    expect(await pageVideo()).toContain('href="/videos/v1?fiche=1"');
  });

  it("montage en échec avec une version prête : lecteur et téléchargement, et le lien vers la fiche", async () => {
    const prete = { id: "ver1", numero: 1, choisie: true, statut: "prete" };
    monde.video = { ...video({ statut: "echec" }, { id: "t", statut: "echec" }), versions: [prete, { id: "ver2", numero: 2, statut: "echec" }], versionCourante: prete };
    const html = await pageVideo();
    expect(etapeMarquee(html)).toBe("Montage");
    expect(poses(html)).toEqual(["AttenteFacecam", "LecteurVersions"]);
    expect(html).toMatch(/href="\/f\/s1.mp4" download/);
    expect(html).toContain('href="/videos/v1?fiche=1"');
  });

  it("montage en échec sans version prête : ni lecteur ni téléchargement", async () => {
    const ratee = { id: "ver1", numero: 1, choisie: false, statut: "echec" };
    monde.video = { ...video({ statut: "echec" }, { id: "t", statut: "echec" }), versions: [ratee], versionCourante: ratee };
    const html = await pageVideo();
    expect(poses(html)).toEqual(["AttenteFacecam"]);
    expect(html).not.toContain("download");
  });

  it("montage arrêté sans travail : « Réessayer » mène à la fiche", async () => {
    monde.video = video({ statut: "annulee" });
    expect(await pageVideo()).toMatch(/href="\/videos\/v1\?fiche=1"[^>]*>Réessayer/);
  });

  it("prête : « Ma vidéo » pose le lecteur et les retouches, avec le téléchargement", async () => {
    const html = await pageVideo();
    expect(etapeMarquee(html)).toBe("Ma vidéo");
    expect(poses(html)).toEqual(["LecteurVersions", "ReglagesSimples", "ListeVersions", "VotreVideoFacecam"]);
    expect(html).toMatch(/href="\/f\/s1.mp4" download/);
    expect(html.indexOf(">Télécharger<")).toBeGreaterThan(-1);
  });

  it("le nom du réglage s'affiche en texte, jamais en HTML ; vide, le défaut", async () => {
    monde.nom = "<img src=x>";
    const html = await pageListe();
    expect(html).toContain("&lt;img src=x&gt;");
    expect(html).not.toContain("<img");
    monde.nom = "  ";
    expect(await pageListe()).toContain(">Face caméra</p>");
  });
});

/** La page lit le prompteur de la version dans les dépôts : on l'y pose. */
async function pageListeAvecPrompteur(recherche: Record<string, string>) {
  const { depots } = await import("@/services/_commun");
  await depots().variantes.enregistrer({ id: "var1", prompteur: monde.prompteur } as never);
  return pageListe(recherche);
}

describe("après l'envoi", () => {
  beforeEach(() => {
    monde.pousses.length = 0;
    monde.clics.length = 0;
    issue.courante = { ok: true, donnees: { videoId: "v1", varianteId: "var1" } };
  });

  it.each([
    [undefined, "/videos/v1"],
    ["/face-camera/", "/face-camera/v1"],
  ])("EnvoiIphone (préfixe %s) mène à %s", async (prefixeVideo, attendu) => {
    const { EnvoiIphone } = await import("@/components/facecam/EnvoiIphone");
    renderToStaticMarkup(createElement(EnvoiIphone, { vue: { varianteId: "var1", code: "C", titre: "t", dejaRecue: false }, ...(prefixeVideo ? { prefixeVideo } : {}) }));
    await monde.pretDrive!({ fichierId: "f", dureeSec: 10 });
    expect(monde.pousses).toEqual([attendu]);
  });

  it.each([
    [undefined, "/envoyer/var1"],
    ["/face-camera?etape=envoi&variante=", "/face-camera?etape=envoi&variante=var1"],
  ])("DejaFilme (préfixe %s) mène à %s", async (prefixeEnvoi, attendu) => {
    const { DejaFilme } = await import("@/components/facecam/DejaFilme");
    monde.ouvrir = true;
    renderToStaticMarkup(createElement(DejaFilme as (p: { prefixeEnvoi?: string }) => ReactElement, { prefixeEnvoi }));
    await monde.clics.at(-1)!();
    expect(monde.pousses).toEqual([attendu]);
  });
});

describe("le menu", () => {
  it("éteint : identique ; allumé : « Face caméra » juste après « Vidéos », partout", async () => {
    const n = await import("@/components/coquille/navigation");
    expect(n.rubriquesLaterales(false, false, false, false)).toEqual(n.rubriquesLaterales());
    expect(n.navigationLaterale([])).toBe(n.NAV_LATERALE);
    const apres = (l: { href: string }[]) => l[l.findIndex((e) => e.href === "/videos") + 1]?.href;
    expect(apres(n.navigationLaterale([], false, false, false, true))).toBe("/face-camera");
    expect(apres(n.navigationLaterale([]))).not.toBe("/face-camera");
    expect(n.tuilesPlusMobile(false, false, false, true).map((e) => e.href)).toContain("/face-camera");
    expect(n.tuilesPlusMobile().map((e) => e.href)).not.toContain("/face-camera");
    expect(n.sectionsPlusMobile(false, false, false, true).find((s) => s.titre === "Mes contenus")?.entrees[0]).toEqual(n.ENTREE_FACE_CAMERA);
  });

  it("allume la bonne entrée", async () => {
    const n = await import("@/components/coquille/navigation");
    expect(n.hrefCourant("/face-camera/x", false, false, false, true)).toBe("/face-camera");
    expect(n.hrefCourant("/face-camera-animee", false, false, false, true)).toBe("/videos");
    expect(n.rubriqueDeLaPage("/face-camera/x", false, false, false, true)).toBe("contenus");
  });

  it("la barre latérale et les onglets du bas reçoivent le réglage", async () => {
    const { BarreLaterale } = await import("@/components/coquille/BarreLaterale");
    monde.chemin = "/face-camera/x";
    const rendre = (faceCamera: boolean) => renderToStaticMarkup(createElement(BarreLaterale, { actionDeconnexion: async () => undefined, faceCamera }));
    expect(rendre(true)).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/face-camera"|<a[^>]*href="\/face-camera"[^>]*aria-current="page"/);
    expect(rendre(false)).not.toContain('href="/face-camera"');
    const { OngletsBas } = await import("@/components/coquille/OngletsBas");
    const bas = renderToStaticMarkup(createElement(OngletsBas, { actionDeconnexion: async () => undefined, faceCamera: true }));
    expect(bas).toContain("contient la page en cours");
    for (const f of ["src/app/(studio)/layout.tsx", "src/components/coquille/Coquille.tsx"]) expect(readFileSync(f, "utf8")).toContain("faceCamera={faceCamera}");
  });
});

describe("le carnet posé dans « Ma vidéo » (X-19c, étape 6)", () => {
  const prete = () => ({ ...video({ versionChoisieId: "ver1" }), versionCourante: { id: "ver1", statut: "prete", commande: {}, projetMontage: {} } });
  beforeEach(() => {
    Object.assign(monde, { allume: true, video: prete() });
    Object.assign(cartes, { eteints: [], lectures: [], panne: false });
  });

  it("les trois réglages allumés : sous le lecteur", async () => {
    const p = poses(await pageVideo());
    expect(p.indexOf("CarnetRetoursLie")).toBe(p.indexOf("LecteurVersions") + 1);
  });

  it.each(["facecam.retours", "facecam.chat.confirmation"])("%s éteint : pas de carnet, aucune lecture", async (cle) => {
    cartes.eteints = [cle];
    expect(poses(await pageVideo())).not.toContain("CarnetRetoursLie");
    expect(cartes.lectures).toEqual([]);
  });

  it("une panne de lecture n'empêche ni de regarder ni de télécharger", async () => {
    cartes.panne = true;
    const html = await pageVideo();
    expect(poses(html)).toContain("LecteurVersions");
    expect(poses(html)).not.toContain("CarnetRetoursLie");
    expect(html).toContain("Télécharger");
  });
});
