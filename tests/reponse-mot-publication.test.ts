/** T10 PR3 · réponse privée au mot d'une publication : décision pure + porte (registre « une réponse par personne et par publication »). Données fictives. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decisionReponseMot, type EntreeDecisionReponseMot, type PublicationReponseMot } from "@/domaine/guide-reseau/reponse-mot-publication";

import { SECRET_EMPREINTE, POST, deposerCommentaire, evenement } from "./zernio/aides/conversation";
import { AUTEUR, banc, C, Com, COMPTE, depots as depotsAmorce, ENV, MS, nettoyer, passer, preparer, T0, toutLeStockage } from "./zernio/filet-guide/_amorce";
import { validerFormulationsAuParcours } from "./zernio/aides/conversation";

const site = vi.hoisted(() => ({ catalogue: null as unknown }));
vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({})) }));
vi.mock("@/services/cibles-site", async (orig) => ({ ...(await orig<Record<string, unknown>>()), lireCiblesSite: async () => site.catalogue }));
const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { porteReponseMotPublication, retirerPlacesExpireesReponseMot, PARAM_REPONSES_MOT_PUBLICATION } = await import("@/services/parcours-reponse-mot");
const { passerDossierOppose } = await import("@/services/parcours-dossier");
const { PARAM_MOTS_MULTIPLES } = await import("@/services/parcours-mots-multiples");
const { lireParametre } = await import("@/services/_commun");

const pub = (extra: Partial<PublicationReponseMot> = {}): PublicationReponseMot => ({
  id: "pub-1", reseau: "instagram", statut: "programmee", via: "zernio", motCommentaire: "GUIDE", guideId: "gde-aaaaaa",
  idPostPlateforme: "post-fictif-1", reponseAutoMot: true, ...extra,
});
const entree = (extra: Partial<EntreeDecisionReponseMot> = {}, p: PublicationReponseMot[] = [pub()]): EntreeDecisionReponseMot => ({
  interrupteurGlobal: true, reseau: "instagram", idPostPlateforme: "post-fictif-1", texteCommentaire: "GUIDE", publications: p, dejaServi: false, ...extra,
});

describe("décision pure", () => {
  it("mot exact : répond avec le guide lié", () => {
    expect(decisionReponseMot(entree())).toEqual({ action: "repondre", publicationId: "pub-1", mot: "GUIDE", guideId: "gde-aaaaaa" });
  });
  it("mot exact malgré casse, accents et ponctuation de bord", () => {
    expect(decisionReponseMot(entree({ texteCommentaire: " guide ! " })).action).toBe("repondre");
  });
  it.each(["GUIDES", "AUTRE", "", null, undefined, "STOP"])("autre mot (%s) : silence", (t) => {
    expect(decisionReponseMot(entree({ texteCommentaire: t as string | null }))).toEqual({ action: "silence", motif: "mot_different" });
  });
  it("le mot d'une AUTRE publication ne répond pas ici", () => {
    const autre = pub({ id: "pub-2", motCommentaire: "OUTIL", idPostPlateforme: "post-fictif-2" });
    expect(decisionReponseMot(entree({ texteCommentaire: "OUTIL" }, [pub(), autre]))).toEqual({ action: "silence", motif: "mot_different" });
  });
  it("interrupteur global éteint : silence", () => {
    expect(decisionReponseMot(entree({ interrupteurGlobal: false }))).toEqual({ action: "silence", motif: "interrupteur_eteint" });
  });
  it("réponse automatique éteinte ou absente : hors périmètre, le parcours historique ne change pas (décision de pilotage)", () => {
    expect(decisionReponseMot(entree({}, [pub({ reponseAutoMot: false })]))).toEqual({ action: "hors_perimetre" });
    expect(decisionReponseMot(entree({}, [pub({ reponseAutoMot: undefined })]))).toEqual({ action: "hors_perimetre" });
    expect(decisionReponseMot(entree({ interrupteurGlobal: false }, [pub({ reponseAutoMot: false })]))).toEqual({ action: "hors_perimetre" });
  });
  it.each(["linkedin", "tiktok", "youtube", "pinterest", "x"])("réseau non admis (%s) : silence", (r) => {
    expect(decisionReponseMot(entree({ reseau: r }, [pub({ reseau: r as PublicationReponseMot["reseau"] })]))).toEqual({ action: "silence", motif: "reseau_non_admis" });
  });
  it("Story : jamais de réponse", () => {
    expect(decisionReponseMot(entree({}, [pub({ story: true })]))).toEqual({ action: "silence", motif: "reseau_non_admis" });
  });
  it("réseau du commentaire différent de celui de la publication : silence", () => {
    expect(decisionReponseMot(entree({ reseau: "facebook" })).action).toBe("silence");
  });
  it("publication retirée, en échec ou simulée : silence", () => {
    expect(decisionReponseMot(entree({}, [pub({ retireeLe: "2026-12-01T10:00:00.000Z" })]))).toEqual({ action: "silence", motif: "publication_inactive" });
    expect(decisionReponseMot(entree({}, [pub({ statut: "echec" })])).action).toBe("silence");
    expect(decisionReponseMot(entree({}, [pub({ via: "simulation" })])).action).toBe("silence");
  });
  it("deux publications actives pour le même post : silence (ambigu)", () => {
    expect(decisionReponseMot(entree({}, [pub(), pub({ id: "pub-2" })]))).toEqual({ action: "silence", motif: "publication_ambigue" });
  });
  it("guide absent : silence", () => {
    expect(decisionReponseMot(entree({}, [pub({ guideId: undefined })]))).toEqual({ action: "silence", motif: "guide_absent" });
  });
  it("personne déjà servie : silence", () => {
    expect(decisionReponseMot(entree({ dejaServi: true }))).toEqual({ action: "silence", motif: "deja_servi" });
  });
  it("post inconnu, sans mot ou sans identifiant : hors périmètre (parcours existant inchangé)", () => {
    expect(decisionReponseMot(entree({ idPostPlateforme: "autre-post" }))).toEqual({ action: "hors_perimetre" });
    expect(decisionReponseMot(entree({ idPostPlateforme: null }))).toEqual({ action: "hors_perimetre" });
    expect(decisionReponseMot(entree({}, [pub({ motCommentaire: undefined })]))).toEqual({ action: "hors_perimetre" });
  });
});

describe("décision pure : la porte reçoit le mot seul (motSeul)", () => {
  it("le texte comparé est le mot isolé par le crochet : « GUIDE » répond, un mot suivi d'autre chose n'arrive jamais jusqu'ici et un texte plus long ne répond pas", () => {
    expect(decisionReponseMot(entree({ texteCommentaire: "GUIDE" })).action).toBe("repondre");
    expect(decisionReponseMot(entree({ texteCommentaire: "GUIDE merci" }))).toEqual({ action: "silence", motif: "mot_different" });
  });
});

describe("porte (registre d'idempotence)", () => {
  const charge = (extra: Record<string, unknown> = {}) => ({ reseau: "instagram", idPostPlateforme: "post-fictif-1", idCommentaire: "com-fictif-1", motSeul: "GUIDE", ...extra });
  const appel = (c: Record<string, unknown>, extra: { interrupteurGlobal?: boolean; empreinteAuteur?: string } = {}) =>
    porteReponseMotPublication({ interrupteurGlobal: true, charge: c, empreinteAuteur: "emp-personne-A", maintenantMs: Date.parse("2026-12-02T10:00:00Z"), ...extra });
  beforeEach(async () => {
    reinitialiserDepots();
    await depots().publications.enregistrer({ ...pub(), id: "pub-1" } as never);
  });
  it("mot exact : répond et réserve la place", async () => {
    expect((await appel(charge())).action).toBe("repondre");
    expect(Object.keys(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {}))).toEqual(["emp-personne-A|pub-1"]);
  });
  it("le même commentaire rejoué repasse (report, réessai)", async () => {
    await appel(charge());
    expect((await appel(charge())).action).toBe("repondre");
  });
  it("doublon : un AUTRE commentaire de la même personne sur la même publication est écarté", async () => {
    await appel(charge());
    expect(await appel(charge({ idCommentaire: "com-fictif-2" }))).toEqual({ action: "silence", motif: "deja_servi" });
  });
  it("personne déjà servie, deux commentaires simultanés : un seul passe", async () => {
    const r = await Promise.all([appel(charge({ idCommentaire: "c-a" })), appel(charge({ idCommentaire: "c-b" }))]);
    expect(r.filter((x) => x.action === "repondre")).toHaveLength(1);
  });
  it("une autre personne est servie", async () => {
    await appel(charge());
    expect((await appel(charge({ idCommentaire: "com-fictif-3" }), { empreinteAuteur: "emp-personne-B" })).action).toBe("repondre");
  });
  it("interrupteur éteint : silence et aucune écriture", async () => {
    expect(await appel(charge(), { interrupteurGlobal: false })).toEqual({ action: "silence", motif: "interrupteur_eteint" });
    expect(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {})).toEqual({});
  });
  it("autre mot ou réseau non admis : silence et aucune écriture", async () => {
    expect((await appel(charge({ motSeul: "AUTRE" }))).action).toBe("silence");
    expect((await appel(charge({ reseau: "linkedin" }))).action).toBe("silence");
    expect(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {})).toEqual({});
  });
  it("réponse automatique éteinte (défaut) : hors périmètre et aucune écriture", async () => {
    await depots().publications.enregistrer({ ...pub({ reponseAutoMot: undefined }), id: "pub-1" } as never);
    expect(await appel(charge())).toEqual({ action: "hors_perimetre" });
    expect(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {})).toEqual({});
  });
  it("identifiant de commentaire manquant : motif distinct « commentaire_sans_id », aucune écriture", async () => {
    expect(await appel(charge({ idCommentaire: undefined }))).toEqual({ action: "silence", motif: "commentaire_sans_id" });
    expect(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {})).toEqual({});
  });
  it("retrait des expirées : une entrée plus vieille que la durée d'expiration disparaît, une récente reste", async () => {
    await appel(charge());
    await appel(charge({ idCommentaire: "com-fictif-9" }), { empreinteAuteur: "emp-personne-B" });
    const t = Date.parse("2026-12-02T10:00:00Z");
    expect(await retirerPlacesExpireesReponseMot(t + 6 * 24 * 3600_000, 7 * 24 * 3600_000)).toBe(0);
    expect(await retirerPlacesExpireesReponseMot(t + 8 * 24 * 3600_000, 7 * 24 * 3600_000)).toBe(2);
    expect(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {})).toEqual({});
  });
  it("retrait à la même cadence que expirerConversations", async () => {
    await appel(charge());
    await C.expirerConversations({ env: ENV, maintenantMs: Date.parse("2026-12-02T10:00:00Z") + 8 * 24 * 3600_000 });
    expect(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {})).toEqual({});
  });
  it("dossier opposé : les places de la racine sont effacées, celles des autres restent", async () => {
    await appel(charge(), { empreinteAuteur: "racine-opposee" });
    await appel(charge({ idCommentaire: "com-fictif-8" }), { empreinteAuteur: "racine-autre" });
    await passerDossierOppose("racine-opposee");
    expect(Object.keys(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {}))).toEqual(["racine-autre|pub-1"]);
  });
  it("le registre ne contient aucun identifiant brut ni texte", async () => {
    await appel(charge());
    const brut = JSON.stringify(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {}));
    expect(brut).not.toContain("com-fictif-1");
    expect(brut).not.toContain("GUIDE");
    expect(brut).not.toContain("post-fictif-1");
  });
});

/* ---------------------------------------------------------------------------------------------------------------------------------
 * Bout en bout : le vrai parcours « plusieurs mots » (traiterCommentaireDossier) avec dépôts mémoire et transport factice.
 * Chaque cas dit si quelque chose PART ou non, et par quel code l'événement est clos ou reporté.
 * --------------------------------------------------------------------------------------------------------------------------------- */
const CODE_AUTRE = "gde-autre01";
const catalogue = (o: { liaisonGuide?: string | null; sansGuideIa?: boolean } = {}) => ({
  catalogue: [
    ...(o.sansGuideIa ? [] : [{ code: "guide-ia", type: "guide" as const, titre: "Titre guide-ia", actif: true, test: false }]),
    { code: CODE_AUTRE, type: "guide" as const, titre: "Autre guide", actif: true, test: false },
  ],
  liaisons: o.liaisonGuide === null ? [] : [{ mot: "GUIDE", reseau: "tous" as const, codeCible: o.liaisonGuide ?? "guide-ia", actif: true }],
  luLe: T0, ignores: 0, depuisCopie: false,
});
const publier = async (extra: Record<string, unknown> = {}) =>
  depotsAmorce().publications.enregistrer({ ...pub({ reseau: "facebook", guideId: "guide-ia", idPostPlateforme: POST, ...extra }), id: "pub-e2e" } as never);
const commenter = (o: Parameters<typeof deposerCommentaire>[1] = {}) => deposerCommentaire(depotsAmorce, { idAuteur: AUTEUR, motSeul: "GUIDE", reseau: "facebook", ...o });
const sorties = () => ({ pub: banc.port.pub.length, prive: banc.port.prive.length, envoyes: banc.port.envoyes.length });
const RIEN = { pub: 0, prive: 0, envoyes: 0 };
const statut = async (id: string) => {
  const e = await evenement(depotsAmorce, id);
  return `${e.charge.etat}/${e.charge.dernierCode ?? "-"}`;
};
const registre = () => lireParametre<Record<string, unknown>>(PARAM_REPONSES_MOT_PUBLICATION, {});

describe("bout en bout : réponse au mot d'une publication dans le parcours « plusieurs mots »", () => {
  beforeEach(async () => {
    await preparer();
    await validerFormulationsAuParcours();
    site.catalogue = catalogue();
    await Com.ecrireParametre(PARAM_MOTS_MULTIPLES, true);
    await Com.ecrireParametre(MS.PARAM_REGISTRE_MOTS, {
      [`GUIDE|${COMPTE}`]: { mot: "GUIDE", compte: COMPTE, etat: "actif", idWorkflow: null, raison: null, modifieLe: "x" },
      [`CHATGPT|${COMPTE}`]: { mot: "CHATGPT", compte: COMPTE, etat: "actif", idWorkflow: null, raison: null, modifieLe: "x" },
    });
  });
  afterEach(nettoyer);

  it("(a) mot exact, liaison = guide de la publication : un envoi avec ce guide ; la place est gardée", async () => {
    await publier();
    const id = await commenter();
    await passer(T0);
    expect(sorties()).toEqual({ pub: 1, prive: 1, envoyes: 0 });
    expect((await statut(id)).startsWith("ecarte/")).toBe(false);
    const conv = Object.values(await Com.lireParametre<Record<string, { guide?: string }>>(C.PARAM_CONVERSATIONS, {}));
    expect(conv.map((x) => x.guide)).toEqual(["guide-ia"]);
    expect(Object.keys(await registre())).toHaveLength(1);
  });

  it("(b) la liaison pointe un AUTRE guide : zéro envoi, événement clos cible_inconnue, place rendue", async () => {
    site.catalogue = catalogue({ liaisonGuide: CODE_AUTRE });
    await publier();
    const id = await commenter();
    await passer(T0);
    expect(sorties()).toEqual(RIEN);
    expect(await statut(id)).toBe("ecarte/cible_inconnue");
    expect(await registre()).toEqual({});
  });

  it("(c) guide introuvable (ni catalogue ni liaison pour lui) : zéro envoi, cible_inconnue", async () => {
    site.catalogue = catalogue({ sansGuideIa: true, liaisonGuide: null });
    await publier();
    const id = await commenter();
    await passer(T0);
    expect(sorties()).toEqual(RIEN);
    expect(await statut(id)).toBe("ecarte/cible_inconnue");
    expect(await registre()).toEqual({});
  });

  it("(d) catalogue illisible alors qu'un guide est attendu : événement reporté, zéro envoi, place gardée pour la reprise", async () => {
    site.catalogue = null;
    await publier();
    const id = await commenter();
    const r = await passer(T0);
    expect(sorties()).toEqual(RIEN);
    expect(await statut(id)).toBe("a_reessayer/catalogue_illisible");
    expect(r.enAttente).toBe(1);
    // Le catalogue revient : le MÊME commentaire repasse la porte et part.
    site.catalogue = catalogue();
    await passer(T0 + 120_000);
    expect(sorties()).toEqual({ pub: 1, prive: 1, envoyes: 0 });
  });

  it.each([["faux", false], ["absent", undefined]])("(e) réponse automatique %s : RIEN ne change, le parcours historique envoie le guide historique", async (_n, auto) => {
    await publier({ reponseAutoMot: auto });
    const id = await commenter();
    await passer(T0);
    expect(sorties()).toEqual({ pub: 1, prive: 1, envoyes: 0 });
    expect((await statut(id)).startsWith("ecarte/mot_publication_")).toBe(false);
    expect(await registre()).toEqual({});
    const conv = Object.values(await Com.lireParametre<Record<string, { guide?: string }>>(C.PARAM_CONVERSATIONS, {}));
    expect(conv.map((x) => x.guide)).toEqual(["guide-ia"]);
  });

  it("(e bis) réponse automatique éteinte et liaison vers un autre guide : le comportement historique s'applique tel quel (aucune garde de la publication)", async () => {
    site.catalogue = catalogue({ liaisonGuide: CODE_AUTRE });
    await publier({ reponseAutoMot: false });
    const id = await commenter();
    await passer(T0);
    expect(sorties()).toEqual(RIEN);
    expect(await statut(id)).not.toBe("ecarte/cible_inconnue"); // le refus historique (guide non validé), pas la garde de la publication
    expect(await registre()).toEqual({});
  });

  it("(f) publication sans mot : parcours historique inchangé, un envoi GUIDE", async () => {
    await publier({ motCommentaire: undefined, reponseAutoMot: undefined });
    await commenter();
    await passer(T0);
    expect(sorties()).toEqual({ pub: 1, prive: 1, envoyes: 0 });
    expect(await registre()).toEqual({});
  });

  it("(g) un autre mot actif du compte sur un post qui porte GUIDE : zéro envoi, clos mot_publication_mot_different", async () => {
    await publier();
    const id = await commenter({ motSeul: "CHATGPT" });
    await passer(T0);
    expect(sorties()).toEqual(RIEN);
    expect(await statut(id)).toBe("ecarte/mot_publication_mot_different");
  });

  it("(h) le registre est en panne : événement reporté « mot_publication_indisponible », zéro envoi, jamais clos « écarté »", async () => {
    await publier();
    const id = await commenter();
    const espion = vi.spyOn(depotsAmorce().publications, "lister").mockRejectedValue(new Error("panne"));
    const r = await passer(T0);
    espion.mockRestore();
    expect(sorties()).toEqual(RIEN);
    expect(await statut(id)).toBe("a_reessayer/mot_publication_indisponible");
    expect(r.enAttente).toBe(1);
    expect((await evenement(depotsAmorce, id)).traite).toBe(false);
  });

  it("(i) la place est rendue quand l'événement est clos sans envoi (cible refusée), puis la personne est servie quand la liaison est corrigée", async () => {
    site.catalogue = catalogue({ liaisonGuide: CODE_AUTRE });
    await publier();
    const premier = await commenter({ idCommentaire: "com-fictif-i1" });
    await passer(T0);
    expect(await statut(premier)).toBe("ecarte/cible_inconnue");
    expect(await registre()).toEqual({});
    site.catalogue = catalogue();
    await commenter({ idCommentaire: "com-fictif-i2" });
    await passer(T0 + 60_000);
    expect(sorties()).toEqual({ pub: 1, prive: 1, envoyes: 0 });
  });

  it("(j) rotation des clés : même auteur, clé courante changée, 2e commentaire refusé « deja_servi »", async () => {
    await publier();
    await commenter({ idCommentaire: "com-fictif-j1" });
    await passer(T0);
    expect(sorties()).toEqual({ pub: 1, prive: 1, envoyes: 0 });
    const apres = sorties();
    const ENV_B = { ...ENV, STUDIO_EMPREINTE_SECRET: "secret-fictif-rotation-0123456789-abcdefghij", STUDIO_EMPREINTE_SECRET_ANCIEN: SECRET_EMPREINTE };
    const second = await commenter({ idCommentaire: "com-fictif-j2" });
    await passer(T0 + 60_000, { env: ENV_B });
    expect(await statut(second)).toBe("ecarte/mot_publication_deja_servi");
    expect(sorties()).toEqual(apres);
  });

  it("aucune donnée de personne ni de commentaire dans le stockage du registre", async () => {
    await publier();
    await commenter({ idCommentaire: "com-fictif-k1" });
    await passer(T0);
    const brut = JSON.stringify(await registre());
    for (const interdit of [AUTEUR, "com-fictif-k1", POST]) expect(brut).not.toContain(interdit);
    expect((await toutLeStockage()).length).toBeGreaterThan(0);
  });
});
