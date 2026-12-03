/**
 * S2-16-c-v20l : la base de prononciation appliquée aussi au tableau, pour les vidéos NEUVES seulement.
 * Le drapeau `entrees.tableau.prononciations === true` est figé au lancement par `fabriquerVideoTableau` quand le réglage
 * `tableau.prononciations` vaut `true` exact (ALLUMÉ par défaut depuis ALLUMER-PRONONCIATIONS-v1 : sans réglage en base ; seul un `false` ÉCRIT en base l'éteint) ; le moteur passe alors `commande.prononciations` à la voix.
 * Doubles seulement (voix simulée, rendu « terminé »), dépôts mémoire ; aucun appel réel, 0 €.
 */
import { hash } from "@node-rs/argon2";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { repereFiche, repereTexte } from "@/domaine/relecture-tableau";
import type { CommandeFabrication, Travail } from "../../src/domaine/types";
import type { MoteurVideo, OperationMontage, ResultatFabrication } from "../../src/moteurs/types";
import type { EntreeRole } from "../../src/generateur/roles/types";
import type { FicheTableau } from "../../src/moteurs/montage-tableau/fiche";
import type { OutilsDecoupage } from "../../src/moteurs/montage-tableau/decoupage";
import { fournisseurVoixSimulation } from "../../src/fournisseurs/simulation/autres";
import { auStyleDemande, AUJOURDHUI_EXEMPLES, contexteExemple, copie, ficheErreurCorrigee, ficheQuestionAbonne, texteScriptDe } from "./regles/exemples";
import { banc } from "./moteur/doubles";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => ({ ...mockNavigation, useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }), usePathname: () => "/tableau/nouvelle" }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const commun = await import("@/services/_commun");
const { PARAM_PRONONCIATIONS_TABLEAU, decouperScriptTableau, ecranCreationTableau, fabriquerVideoTableau, lireBrouillonTableau, rouvrirFicheTableau, travaillerTachesTableau, cocherDejaVuTableau } = await import("@/services/tableau-creation");
const { prononciationsActives } = await import("@/domaine/prononciations");
const { estimerFabrication } = await import("../../src/moteurs/montage-tableau/fabriquer");
const { TARIF_VOIX_CENTIMES_PAR_CARACTERE } = await import("@/services/tableau-outils");
const { lecturesVoixMaxDuReglage } = await import("@/services/voix-ressemblance");

vi.setConfig({ testTimeout: 60_000 }); // création + fabrication complètes, plusieurs fois par test
const T0 = Date.UTC(2026, 9, 11, 9, 0, 0);
const ctx = (travailId: string) => ({ travailId, versionId: `ver-${travailId}`, titre: "Essai", maintenant: T0 });
const BASE = [{ mot: "devis", prononciation: "deu vi" }];

afterEach(() => vi.restoreAllMocks());

async function jusquAuBout(moteur: MoteurVideo, commande: CommandeFabrication, depart: Travail) {
  let t = depart;
  let resultat: ResultatFabrication | undefined;
  for (let n = 0; n < 200; n++) {
    const r = await moteur.avancer(JSON.parse(JSON.stringify(t)) as Travail, commande, T0 + n * 1000);
    t = r.travail;
    resultat = r.resultat ?? resultat;
    if (t.statut === "termine" || t.statut === "echec") return { travail: t, resultat };
  }
  throw new Error(`Bloqué (${t.statut}).`);
}

/** Une fabrication complète du tableau « question d'abonné » (il dit « devis ») : textes envoyés à la voix, compositions. */
async function fabriquer(drapeau: unknown, prononciations: { mot: string; prononciation: string }[], outils: Parameters<typeof banc>[1] = {}) {
  const textes: string[] = [];
  const vrai = fournisseurVoixSimulation.lire.bind(fournisseurVoixSimulation);
  vi.spyOn(fournisseurVoixSimulation, "lire").mockImplementation(async (d) => (textes.push(d.texte), vrai(d)));
  const b = banc(ficheQuestionAbonne, outils);
  const base = b.commande(ficheQuestionAbonne);
  const tableau = (base.entrees as { tableau: Record<string, unknown> }).tableau;
  const c: CommandeFabrication = { ...base, prononciations, entrees: { tableau: { ...tableau, ...(drapeau === undefined ? {} : { prononciations: drapeau }) } } };
  const fin = await jusquAuBout(b.moteur, c, await b.moteur.lancer(c, ctx("t-pr")));
  vi.restoreAllMocks();
  return { b, c, fin, textes, compositions: JSON.stringify(b.d.compositionsSoumises().map((d) => d.parametres)) };
}

describe("S2-16-c · moteur du tableau : base de prononciation sous drapeau figé", () => {
  it("(a) drapeau absent : texte lu et compositions identiques à une commande sans base (master), « devis » lu tel quel", async () => {
    const temoin = await fabriquer(undefined, []);
    const avecBase = await fabriquer(undefined, BASE);
    expect(temoin.fin.travail.statut).toBe("termine");
    expect(avecBase.fin.travail.statut).toBe("termine");
    expect(avecBase.textes).toEqual(temoin.textes);
    expect(avecBase.textes.join(" ")).toContain("devis");
    expect(avecBase.compositions).toBe(temoin.compositions);
  });

  it("(b) drapeau true : la voix lit « deu vi », les sous-titres gardent « devis » (graphie d'origine)", async () => {
    const r = await fabriquer(true, BASE);
    expect(r.fin.travail.statut).toBe("termine");
    const lu = r.textes.join(" ");
    expect(lu).toContain("deu vi");
    expect(lu).not.toMatch(/\bdevis\b/);
    expect(r.compositions).toContain("devis");
    expect(r.compositions).not.toContain("deu vi");
  });

  it("(c) drapeau true mais base vide : identique au témoin", async () => {
    const temoin = await fabriquer(undefined, []);
    const r = await fabriquer(true, []);
    expect(r.textes).toEqual(temoin.textes);
    expect(r.compositions).toBe(temoin.compositions);
  });

  it("(d) drapeau autre que true exact (\"true\", 1, false) : éteint, identique au témoin", async () => {
    const temoin = await fabriquer(undefined, BASE);
    for (const v of ["true", 1, false]) {
      const r = await fabriquer(v, BASE);
      expect(r.textes, String(v)).toEqual(temoin.textes);
      expect(r.compositions, String(v)).toBe(temoin.compositions);
    }
  });

  it("(i) des outils qui fournissent DÉJÀ leur liste l'emportent (la commande ne l'écrase pas), même drapeau true", async () => {
    const r = await fabriquer(true, BASE, { prononciations: [{ mot: "devis", prononciation: "dé vice" }] });
    expect(r.fin.travail.statut).toBe("termine");
    expect(r.textes.join(" ")).toContain("dé vice");
    expect(r.textes.join(" ")).not.toContain("deu vi");
  });

  it("(e) retouche d'un tableau ANCIEN (sans drapeau) qui relit la voix : la base n'est pas appliquée", async () => {
    const v1 = await fabriquer(undefined, BASE);
    const textes: string[] = [];
    const vrai = fournisseurVoixSimulation.lire.bind(fournisseurVoixSimulation);
    vi.spyOn(fournisseurVoixSimulation, "lire").mockImplementation(async (d) => (textes.push(d.texte), vrai(d)));
    const parent = { versionId: "ver-t-pr", projetMontage: v1.fin.resultat!.projetMontage, pistes: [] };
    const op = { type: "modifierTexteDit", sceneId: ficheQuestionAbonne.scenes[1].id, texte: "Vos devis restent toujours sans réponse ?" };
    const t = await v1.b.moteur.retoucher!({ commande: v1.c, contexte: ctx("t-r"), planIds: [], consigne: "", parent, operations: [op] as unknown as OperationMontage[] });
    const fin = await jusquAuBout(v1.b.moteur, v1.c, t);
    expect(fin.travail.statut).toBe("termine");
    expect(textes.length).toBeGreaterThan(0);
    expect(textes.join(" ")).toContain("devis");
    expect(textes.join(" ")).not.toContain("deu vi");
  });
});

/* ------------------------------------------------------------------ création : le drapeau figé au lancement ------------------------------------------------------------------ */

const MDP = "tableau-prononciations-v20l";
const fiche = ficheErreurCorrigee;
const donnees = { texte: texteScriptDe(fiche), serieCode: "formation", structure: fiche.structure, douleur: fiche.douleur, gesteMinute: fiche.gesteMinute, finId: "fin-if-abonnement", reseaux: ["verticaux", "linkedin"] };
const balise = (variable: string, nom: string) => variable.match(new RegExp(`<${nom}>\\n([\\s\\S]*?)\\n</${nom}>`))?.[1] ?? "";
const appeler: OutilsDecoupage["appeler"] = async (_role, entree: EntreeRole) => {
  const f = copie(fiche);
  Object.assign(f, JSON.parse(balise(entree.variable, "fiche_fixe")), { serie: JSON.parse(balise(entree.variable, "serie")) });
  auStyleDemande(f);
  return { ok: true, simule: false, donnees: JSON.stringify(f) };
};

async function brouillonPret(): Promise<string> {
  const relu = repereTexte(donnees.texte);
  const prix = await decouperScriptTableau(donnees, { relu }, { aujourdhui: AUJOURDHUI_EXEMPLES });
  if (prix.statut !== "accord-requis") throw new Error("prix attendu");
  const r = await decouperScriptTableau(donnees, { accord: prix.centimes, relu }, { aujourdhui: AUJOURDHUI_EXEMPLES });
  if (r.statut !== "en-cours") throw new Error("découpage non enregistré");
  await travaillerTachesTableau({ appeler, aujourdhui: AUJOURDHUI_EXEMPLES });
  await cocherDejaVuTableau(r.videoId, true, { aujourdhui: AUJOURDHUI_EXEMPLES });
  return r.videoId;
}

/** Lance la fabrication (lancement commun doublé) et rend les entrées du tableau écrites sur la vidéo. */
async function lancer(): Promise<Record<string, unknown>> {
  const videoId = await brouillonPret();
  const relu = repereFiche(lireBrouillonTableau(await depots().videos.obtenir(videoId))!.versions.at(-1)!.fiche as FicheTableau);
  const deps = { aujourdhui: AUJOURDHUI_EXEMPLES, deposerFiche: async () => undefined, lancer: async () => ({ travailId: "trav-pr" }) };
  const prix = await fabriquerVideoTableau(videoId, undefined, deps, relu);
  if (prix.statut !== "accord-requis") throw new Error(`prix attendu : ${JSON.stringify(prix)}`);
  expect(await fabriquerVideoTableau(videoId, prix.centimes, deps, relu)).toMatchObject({ statut: "lancee" });
  return (((await depots().videos.obtenir(videoId))!.entrees as Record<string, unknown>).tableau ?? {}) as Record<string, unknown>;
}

/* ---------------------------------------------- voix déjà payée : prononciations comprises ---------------------------------------------- */

const BASE_REPONSES = [{ mot: "réponses", prononciation: "ré-pon-seu" }];
const depsFabrication = { aujourdhui: AUJOURDHUI_EXEMPLES, deposerFiche: async () => undefined };

/** Le repère « script relu » de la fiche actuelle de la vidéo. */
async function reluDe(videoId: string): Promise<string> {
  return repereFiche(lireBrouillonTableau((await depots().videos.obtenir(videoId))!)!.versions.at(-1)!.fiche as FicheTableau);
}

/**
 * Fabrique réellement la vidéo (le lancement commun écrit la version et le travail), puis reproduit un arrêt APRÈS la
 * voix (le journal garde la voix payée) et rouvre la fiche : l'état exact où `voixDejaPayee` décide.
 */
async function payerLaVoixPuisRouvrir(base: { mot: string; prononciation: string }[], prononciationsAllumees: boolean): Promise<{ videoId: string; travailId: string }> {
  await commun.ecrireParametre(PARAM_PRONONCIATIONS_TABLEAU, prononciationsAllumees);
  const le = new Date().toISOString();
  for (const [i, p] of base.entries()) await depots().prononciations.enregistrer({ id: `pr-${i}-${p.mot}`, ...p, source: "manuel", creeLe: le, modifieLe: le } as never);
  const videoId = await brouillonPret();
  const relu = await reluDe(videoId);
  const prix = await fabriquerVideoTableau(videoId, undefined, depsFabrication, relu);
  if (prix.statut !== "accord-requis") throw new Error(`prix attendu : ${JSON.stringify(prix)}`);
  const lancee = await fabriquerVideoTableau(videoId, prix.centimes, depsFabrication, relu);
  if (lancee.statut !== "lancee") throw new Error(`lancement attendu : ${JSON.stringify(lancee)}`);
  // L'arrêt après la voix, comme une panne de calage : le journal garde la voix payée de ce lancement.
  const t = (await depots().travaux.obtenir(lancee.travailId))!;
  const statuts: Record<string, Travail["etapes"][number]["statut"]> = { voix: "terminee", calage: "echec" };
  const journal = { version: "fabrication-tableau/1", etapes: { voix: { empreinte: "voix-payee", dureeMs: 1, sortie: { coutCentimes: 34, caracteres: 900, fournisseur: "heygen" } } } };
  await depots().travaux.enregistrer({ ...t, statut: "echec", etapes: t.etapes.map((e) => ({ ...e, statut: statuts[e.cle] ?? "en_attente" })), parametres: { ...(t.parametres ?? {}), tableau: { ...((t.parametres?.tableau as Record<string, unknown> | undefined) ?? {}), journal, atteinte: 2 } } });
  await depots().videos.modifier(videoId, { statut: "echec" });
  await rouvrirFicheTableau(videoId);
  return { videoId, travailId: lancee.travailId };
}

describe("S2-16-c · création : drapeau figé au lancement, réglage ALLUMÉ par défaut (seul `false` écrit éteint)", () => {
  beforeAll(async () => {
    process.env.SESSION_SECRET = "t".repeat(48);
    const e = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(e).toString("base64");
  });
  beforeEach(async () => {
    reinitialiserDepots();
    reinitialiserRequete();
    await auth.seConnecter(MDP, false);
    const { texteScript: _s, ...regles } = contexteExemple(fiche);
    void _s;
    for (const p of regles.preuves) await depots().preuves.enregistrer(p as never);
    for (const m of regles.matieres) await depots().matieres.enregistrer(m as never);
  });

  it("(f) réglage absent (défaut) : drapeau `prononciations: true` figé (ALLUMER-PRONONCIATIONS-v1)", async () => {
    expect(PARAM_PRONONCIATIONS_TABLEAU).toBe("tableau.prononciations");
    const e = await lancer();
    expect(e.ficheScenesCle).toBeTruthy();
    expect(e.prononciations).toBe(true);
  });

  it("(g) réglage `true` exact : drapeau `prononciations: true` figé ; \"true\", 1, false : aucun drapeau", async () => {
    await commun.ecrireParametre(PARAM_PRONONCIATIONS_TABLEAU, true);
    expect((await lancer()).prononciations).toBe(true);
    for (const v of ["true", 1, false]) {
      reinitialiserDepots();
      await auth.seConnecter(MDP, false);
      const { texteScript: _s, ...regles } = contexteExemple(fiche);
      void _s;
      for (const p of regles.preuves) await depots().preuves.enregistrer(p as never);
      for (const m of regles.matieres) await depots().matieres.enregistrer(m as never);
      await commun.ecrireParametre(PARAM_PRONONCIATIONS_TABLEAU, v);
      expect(await lancer(), String(v)).not.toHaveProperty("prononciations");
    }
  });

  it("(h) lecture du réglage en échec : éteint (aucun drapeau), le lancement passe", async () => {
    const lire = commun.lireParametre;
    vi.spyOn(commun, "lireParametre").mockImplementation(((id: string, defaut: unknown) => (id === PARAM_PRONONCIATIONS_TABLEAU ? Promise.reject(new Error("base en panne")) : lire(id, defaut))) as typeof lire);
    expect(await lancer()).not.toHaveProperty("prononciations");
  });

  it("une écriture des entrées pendant le dépôt de la fiche n'est pas perdue", async () => {
    const videoId = await brouillonPret();
    const ficheLue = lireBrouillonTableau(await depots().videos.obtenir(videoId))!.versions.at(-1)!.fiche as FicheTableau;
    const relu = repereFiche(ficheLue);
    // Le dépôt de la fiche est un instant où une autre écriture peut arriver (autre onglet, tâche de fond) : le
    // double écrit une entrée dans la vidéo, comme le ferait cette écriture concurrente.
    const deps = {
      aujourdhui: AUJOURDHUI_EXEMPLES,
      deposerFiche: async () => {
        const v = (await depots().videos.obtenir(videoId))!;
        await depots().videos.modifier(videoId, { entrees: { ...v.entrees, ecriturePendantDepot: { note: "à garder" } } });
      },
      lancer: async () => ({ travailId: "trav-ecriture" }),
    };
    const prix = await fabriquerVideoTableau(videoId, undefined, deps, relu);
    if (prix.statut !== "accord-requis") throw new Error(`prix attendu : ${JSON.stringify(prix)}`);
    expect(await fabriquerVideoTableau(videoId, prix.centimes, deps, relu)).toMatchObject({ statut: "lancee" });
    const entrees = (await depots().videos.obtenir(videoId))!.entrees as Record<string, unknown>;
    // L'écriture faite pendant le dépôt est TOUJOURS là ; l'entrée du tableau aussi.
    expect(entrees.ecriturePendantDepot).toEqual({ note: "à garder" });
    expect(entrees.tableau).toMatchObject({ ficheScenesCle: expect.any(String) });
  });

  it("prix au lancement = montant réservé par le moteur, drapeau ALLUMÉ par défaut (ou `true` écrit)", async () => {
    const deps = { aujourdhui: AUJOURDHUI_EXEMPLES, deposerFiche: async () => undefined, lancer: async () => ({ travailId: "trav-pr" }) };
    /** « réponses » est dit deux fois par la fiche ; sa prononciation est BEAUCOUP plus longue : le prix monte. */
    const inscrireBase = async () => {
      const le = new Date().toISOString();
      await depots().prononciations.enregistrer({ id: "pr-prix", mot: "réponses", prononciation: "ré-pon-seu, des réponses claires, nettes et précises", source: "manuel", creeLe: le, modifieLe: le } as never);
    };
    const prixAnnonce = async () => {
      const videoId = await brouillonPret();
      const ficheLue = lireBrouillonTableau(await depots().videos.obtenir(videoId))!.versions.at(-1)!.fiche as FicheTableau;
      const prix = await fabriquerVideoTableau(videoId, undefined, deps, repereFiche(ficheLue));
      if (prix.statut !== "accord-requis") throw new Error(`prix attendu : ${JSON.stringify(prix)}`);
      return { centimes: prix.centimes, ficheLue };
    };

    // Drapeau true : le prix annoncé est celui que le moteur réserve (texte payé avec les prononciations substituées).
    await inscrireBase();
    await commun.ecrireParametre(PARAM_PRONONCIATIONS_TABLEAU, true);
    const avec = await prixAnnonce();
    const lectures = await lecturesVoixMaxDuReglage();
    const reserveMoteur = estimerFabrication(avec.ficheLue, TARIF_VOIX_CENTIMES_PAR_CARACTERE, prononciationsActives(await depots().prononciations.lister()), { lecturesVoixMax: lectures }).centimes;
    const prixSansBase = estimerFabrication(avec.ficheLue, TARIF_VOIX_CENTIMES_PAR_CARACTERE, [], { lecturesVoixMax: lectures }).centimes;
    expect(reserveMoteur).toBeGreaterThan(prixSansBase); // la substitution allonge bien le texte payé
    expect(avec.centimes).toBe(reserveMoteur);

    // Rien en base (défaut ALLUMÉ, ALLUMER-PRONONCIATIONS-v1) ou `true` écrit : même prix, celui de la voix substituée.
    // `false` ÉCRIT (le seul cas qui éteint) : la base est là mais le prix est inchangé (liste vide), comme avant.
    for (const [v, attendu] of [["absent", reserveMoteur], [false, prixSansBase]] as const) {
      reinitialiserDepots();
      await auth.seConnecter(MDP, false);
      const { texteScript: _s, ...regles } = contexteExemple(fiche);
      void _s;
      for (const p of regles.preuves) await depots().preuves.enregistrer(p as never);
      for (const m of regles.matieres) await depots().matieres.enregistrer(m as never);
      await inscrireBase();
      if (v !== "absent") await commun.ecrireParametre(PARAM_PRONONCIATIONS_TABLEAU, v);
      expect((await prixAnnonce()).centimes, String(v)).toBe(attendu);
    }
  });

  it("le prix annoncé = le montant réclamé par le moteur quand une prononciation a une portée (distribution réécrite)", async () => {
    const deps = { aujourdhui: AUJOURDHUI_EXEMPLES, deposerFiche: async () => undefined, lancer: async () => ({ travailId: "trav-pr" }) };
    // La distribution du brouillon sera RÉÉCRITE : `distributionDuTableau` y met le personnage « moi ».
    const moi = (await depots().personnages.lister((p) => p.nature === "moi"))[0]!;
    const le = new Date().toISOString();
    // « réponses » est dit deux fois par la fiche ; sa prononciation, RÉSERVÉE au personnage « moi » (portée), allonge
    // le texte payé. Elle ne compte donc que si la portée lue est celle de la distribution RÉÉCRITE.
    await depots().prononciations.enregistrer({ id: "pr-portee", mot: "réponses", prononciation: "ré-pon-seu, des réponses claires, nettes et précises", portee: { personnageId: moi.id }, source: "manuel", creeLe: le, modifieLe: le } as never);
    await commun.ecrireParametre(PARAM_PRONONCIATIONS_TABLEAU, true);

    const videoId = await brouillonPret();
    // Aucun personnage dans la distribution du brouillon : la fabrication la réécrit avant la commande. Le prix doit
    // lire cette même portée (et non `video.distribution[0]` d'avant réécriture).
    await depots().videos.modifier(videoId, { distribution: [{ role: "voix", source: "double" }] });
    const ficheLue = lireBrouillonTableau(await depots().videos.obtenir(videoId))!.versions.at(-1)!.fiche as FicheTableau;
    const prix = await fabriquerVideoTableau(videoId, undefined, deps, repereFiche(ficheLue));
    if (prix.statut !== "accord-requis") throw new Error(`prix attendu : ${JSON.stringify(prix)}`);

    // Lancement avec le montant annoncé : la distribution réécrite est écrite dans la vidéo, donc dans la commande.
    expect(await fabriquerVideoTableau(videoId, prix.centimes, deps, repereFiche(ficheLue))).toMatchObject({ statut: "lancee" });
    const distribution = (await depots().videos.obtenir(videoId))!.distribution;
    expect(distribution[0]?.personnageId).toBe(moi.id);

    // Le moteur réserve avec la distribution réécrite (celle que sa commande porte) : même montant que le prix annoncé.
    const lectures = await lecturesVoixMaxDuReglage();
    const liste = await depots().prononciations.lister();
    const reserveMoteur = estimerFabrication(ficheLue, TARIF_VOIX_CENTIMES_PAR_CARACTERE, prononciationsActives(liste, { voixId: distribution[0]?.voixId, personnageId: distribution[0]?.personnageId }), { lecturesVoixMax: lectures }).centimes;
    expect(prix.centimes).toBe(reserveMoteur);
    // Sans la portée (contexte d'avant réécriture), le prix serait plus BAS : c'est le bug corrigé (21 vs 26).
    const sansPortee = estimerFabrication(ficheLue, TARIF_VOIX_CENTIMES_PAR_CARACTERE, prononciationsActives(liste, {}), { lecturesVoixMax: lectures }).centimes;
    expect(reserveMoteur).toBeGreaterThan(sansPortee);
  });

  it("une voix payée sans prononciations n'est pas réutilisée quand les prononciations sont allumées", async () => {
    // Première fabrication : drapeau ÉTEINT, la voix lit « réponses » tel quel (la base existe, mais le moteur l'ignore).
    const { videoId } = await payerLaVoixPuisRouvrir(BASE_REPONSES, false);
    // Drapeau ALLUMÉ : le moteur lira « ré-pon-seu ». La voix payée ne correspond plus à l'empreinte de la voix : relue.
    await commun.ecrireParametre(PARAM_PRONONCIATIONS_TABLEAU, true);
    const ficheLue = lireBrouillonTableau((await depots().videos.obtenir(videoId))!)!.versions.at(-1)!.fiche as FicheTableau;
    const prix = await fabriquerVideoTableau(videoId, undefined, depsFabrication, repereFiche(ficheLue));
    if (prix.statut !== "accord-requis") throw new Error(`accord attendu : ${JSON.stringify(prix)}`);
    const attendu = estimerFabrication(ficheLue, TARIF_VOIX_CENTIMES_PAR_CARACTERE, BASE_REPONSES, { lecturesVoixMax: await lecturesVoixMaxDuReglage() }).centimes;
    expect(prix.centimes).toBe(attendu);
    expect(prix.centimes).toBeGreaterThan(0);
    expect(prix.phrase).toContain("relue");
    // Rien n'est écrit comme voix reprise : elle sera bien relue et payée.
    const entrees = (await depots().videos.obtenir(videoId))!.entrees as { tableau: { voixPayee?: unknown } };
    expect(entrees.tableau.voixPayee).toBeUndefined();
  });

  it("une voix payée avec prononciations n'est pas réutilisée quand les prononciations sont éteintes", async () => {
    // Première fabrication : drapeau ALLUMÉ, la voix lit « ré-pon-seu » (payée AVEC les prononciations).
    const { videoId } = await payerLaVoixPuisRouvrir(BASE_REPONSES, true);
    // Drapeau ÉTEINT ensuite : le moteur lira « réponses » tel quel, une AUTRE voix que celle payée : relue et payée.
    await commun.ecrireParametre(PARAM_PRONONCIATIONS_TABLEAU, false);
    const ficheLue = lireBrouillonTableau((await depots().videos.obtenir(videoId))!)!.versions.at(-1)!.fiche as FicheTableau;
    const attendu = estimerFabrication(ficheLue, TARIF_VOIX_CENTIMES_PAR_CARACTERE, [], { lecturesVoixMax: await lecturesVoixMaxDuReglage() }).centimes;
    expect(attendu).toBeGreaterThan(0);

    // Console : la voix payée AVEC prononciations ne vaut plus (le moteur relira sans elles) : accord requis, « relue », prix non nul.
    const prix = await fabriquerVideoTableau(videoId, undefined, depsFabrication, repereFiche(ficheLue));
    if (prix.statut !== "accord-requis") throw new Error(`accord attendu : ${JSON.stringify(prix)}`);
    expect(prix.phrase).toContain("relue");
    expect(prix.centimes).toBe(attendu);
    expect(prix.centimes).toBeGreaterThan(0);
    // Rien n'est écrit comme voix reprise : elle sera bien relue et payée.
    const entrees = (await depots().videos.obtenir(videoId))!.entrees as { tableau: { voixPayee?: unknown } };
    expect(entrees.tableau.voixPayee).toBeUndefined();

    // Brouillon : annoncé « relue » avec le même prix non nul (jamais « réutilisée » à 0 €).
    const brouillon = (await ecranCreationTableau(videoId, { aujourdhui: AUJOURDHUI_EXEMPLES })).brouillon!;
    expect(brouillon.voix).toBe("relue");
    expect(brouillon.coutVoixCentimes).toBe(attendu);
    expect(brouillon.coutVoixCentimes).toBeGreaterThan(0);
  });

  it("mêmes prononciations des deux côtés : la voix payée est réutilisée à 0 €", async () => {
    // Première fabrication : drapeau ALLUMÉ, la voix lit déjà « ré-pon-seu ».
    const { videoId, travailId } = await payerLaVoixPuisRouvrir(BASE_REPONSES, true);
    // Toujours allumé, même base : le texte que le moteur lira est le même, aucun prix, la voix payée est transmise.
    const r = await fabriquerVideoTableau(videoId, undefined, depsFabrication, await reluDe(videoId));
    expect(r).toMatchObject({ statut: "lancee", videoId });
    const entrees = (await depots().videos.obtenir(videoId))!.entrees as { tableau: { voixPayee?: { travailId: string } } };
    expect(entrees.tableau.voixPayee?.travailId).toBe(travailId);
  });

  it("le brouillon affiche le prix et l'état de voix que la fabrication réclamera, prononciations allumées", async () => {
    // La base allonge nettement le texte payé : le prix du brouillon doit être celui de la voix SUBSTITUÉE, pas celui
    // de la voix d'origine (sinon la console annonce un prix que la fabrication ne réclamera pas).
    const baseLongue = [{ mot: "réponses", prononciation: "ré-pon-seu, des réponses claires, nettes et précises" }];
    const lectures = await lecturesVoixMaxDuReglage();
    const prixDe = (f: FicheTableau, liste: { mot: string; prononciation: string }[]) => estimerFabrication(f, TARIF_VOIX_CENTIMES_PAR_CARACTERE, liste, { lecturesVoixMax: lectures }).centimes;

    // 1) Voix payée SANS prononciations (drapeau éteint à l'époque), drapeau allumé maintenant : la fabrication la
    //    relira, le brouillon doit donc l'annoncer « relue » avec le prix de la voix substituée (jamais 0 €).
    const { videoId } = await payerLaVoixPuisRouvrir(baseLongue, false);
    await commun.ecrireParametre(PARAM_PRONONCIATIONS_TABLEAU, true);
    const ficheLue = lireBrouillonTableau((await depots().videos.obtenir(videoId))!)!.versions.at(-1)!.fiche as FicheTableau;
    const attendu = prixDe(ficheLue, baseLongue);
    expect(attendu).toBeGreaterThan(prixDe(ficheLue, [])); // la substitution allonge bien le texte payé
    const brouillon = (await ecranCreationTableau(videoId, { aujourdhui: AUJOURDHUI_EXEMPLES })).brouillon!;
    expect(brouillon.voix).toBe("relue");
    expect(brouillon.coutVoixCentimes).toBe(attendu);

    // 2) Voix payée AVEC les mêmes prononciations : rien à relire ni à repayer, « réutilisée » à 0 €.
    const { videoId: videoReutilisee } = await payerLaVoixPuisRouvrir(baseLongue, true);
    const reutilisee = (await ecranCreationTableau(videoReutilisee, { aujourdhui: AUJOURDHUI_EXEMPLES })).brouillon!;
    expect(reutilisee.voix).toBe("reutilisee");
    expect(reutilisee.coutVoixCentimes).toBe(0);
  });

  it("le brouillon lit la portée de la distribution réécrite quand la vidéo n'a pas encore de personnage", async () => {
    // Une prononciation RÉSERVÉE au personnage « moi » : elle n'allonge le texte payé que si la portée lue est celle
    // que la fabrication utilisera. La vidéo n'a pas encore de `personnageId` dans sa distribution : comme
    // `fabriquerVideoTableau`, le brouillon doit la réécrire (`distributionDuTableau`) AVANT de lire la portée.
    const moi = (await depots().personnages.lister((p) => p.nature === "moi"))[0]!;
    const portee = { mot: "réponses", prononciation: "ré-pon-seu, des réponses claires, nettes et précises", portee: { personnageId: moi.id } };

    // Voix payée SANS prononciations (drapeau éteint à l'époque) : la fabrication la relira, « relue » et payante.
    const { videoId } = await payerLaVoixPuisRouvrir([portee], false);
    // Distribution d'avant la réécriture de fabrication : aucun personnage (le prix ne verrait pas la portée).
    await depots().videos.modifier(videoId, { distribution: [{ role: "voix", source: "double" }] });
    await commun.ecrireParametre(PARAM_PRONONCIATIONS_TABLEAU, true);

    // Le devis RÉEL de la fabrication pour cette même vidéo : distribution réécrite, donc portée appliquée.
    const ficheLue = lireBrouillonTableau((await depots().videos.obtenir(videoId))!)!.versions.at(-1)!.fiche as FicheTableau;
    const devis = await fabriquerVideoTableau(videoId, undefined, depsFabrication, repereFiche(ficheLue));
    if (devis.statut !== "accord-requis") throw new Error(`accord attendu : ${JSON.stringify(devis)}`);
    expect(devis.centimes).toBeGreaterThan(0);

    // Le brouillon annonce exactement cet état et ce montant (mêmes prononciations actives, même distribution réécrite).
    const brouillon = (await ecranCreationTableau(videoId, { aujourdhui: AUJOURDHUI_EXEMPLES })).brouillon!;
    expect(brouillon.voix).toBe("relue");
    expect(brouillon.coutVoixCentimes).toBe(devis.centimes);

    // Témoin : sans la portée (distribution d'avant réécriture), le prix serait plus BAS. Si le brouillon lisait
    // `video.distribution` sans la réécrire, il annoncerait ce prix-là (et « réutilisée » à 0 €).
    const sansPortee = estimerFabrication(ficheLue, TARIF_VOIX_CENTIMES_PAR_CARACTERE, [], { lecturesVoixMax: await lecturesVoixMaxDuReglage() }).centimes;
    expect(devis.centimes).toBeGreaterThan(sansPortee);
  });
});
