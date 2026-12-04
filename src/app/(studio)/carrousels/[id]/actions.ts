"use server";

/** Actions de la fiche d'un carrousel. Session exigée ; seuls l'identifiant, le motif, la page et le commentaire sont lus. */
import { RESEAUX_VISUEL_CLASSIQUES, RESEAUX_VISUEL_ENVOI, estReseauVisuelEnvoi } from "@/domaine/reseaux-visuel-envoi";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { Reseau } from "@/briques/visuels/reseaux";
import type { MotifRefus } from "@/domaine/visuels/visuel";
import { comptesProposes, comptesProposesParReseau, programmerEnUnClic, type ComptesChoisis } from "@/components/visuels/BoutonProgrammerVisuel";
import { normaliserLegende, verifierLegende } from "@/components/visuels-texte/compteur";
import { texteDesPages } from "@/domaine/ecriture-post/contenu-source";
import { texteDeterministeVisuel } from "@/generateur/roles/publication-visuel";
import { depots, journaliser, maintenant, sousVerrou } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { appliquerLot } from "@/donnees/memoire";
import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";
import { canauxZernioEnregistres } from "@/services/comptes-envoi-zernio";
import { fusionnerLegende, legendesEnregistrees, modifierTexteSansRetrait, premierCommentaireAReporter, reporterLegendeSurCreneau } from "@/services/legende-vers-creneau";
import { retirerVisuel, type DepotsPasserelle } from "@/services/plan-vers-publication";
import { ErreurVisuel, lancerRendu, lireVisuel, preparerPourReseaux, PHRASE_GENERATEUR_ETEINT, refaire, refuser, valider, type DependancesCarrousels } from "@/visuels/services/carrousels";
import { mettreALaCorbeille, restaurer } from "@/visuels/services/corbeille";
import { codeErreur, dependancesCarrousels, lireIdFormulaire } from "@/visuels/services/production";

const MOTIFS: readonly string[] = ["texte", "mise_en_page", "sujet", "ton", "autre"];

/** Joue l'action, puis revient sur la fiche (avec un code d'erreur le cas échéant). `redirect` est appelé hors du try. */
async function agir(donnees: FormData, f: (id: string, deps: DependancesCarrousels) => Promise<unknown>, rendreEnSuite = false): Promise<void> {
  const id = lireIdFormulaire(donnees);
  if (!id) redirect("/carrousels");
  let erreur: string | undefined;
  let completer = "";
  try {
    const res = (await f(id, dependancesCarrousels())) as { aCompleter?: string[] } | undefined;
    if (res && Array.isArray(res.aCompleter) && res.aCompleter.length > 0) completer = res.aCompleter.join(",");
  } catch (e) {
    erreur = codeErreur(e);
  }
  if (rendreEnSuite && !erreur) {
    after(async () => {
      try {
        await lancerRendu(id, dependancesCarrousels());
      } catch {
        // Bloqué par la porte ou éteint : la fiche l'explique.
      }
    });
  }
  revalidatePath(`/carrousels/${id}`);
  redirect(`/carrousels/${encodeURIComponent(id)}${erreur ? `?erreur=${erreur}` : completer ? `?completer=${completer}` : ""}`);
}

export async function validerAction(donnees: FormData): Promise<void> {
  await exigerSession();
  await agir(donnees, valider);
}

export async function refuserAction(donnees: FormData): Promise<void> {
  await exigerSession();
  const motif = donnees.get("motif");
  const page = donnees.get("page");
  const commentaire = donnees.get("commentaire");
  await agir(donnees, (id, deps) =>
    refuser(
      id,
      (typeof motif === "string" && MOTIFS.includes(motif) ? motif : "autre") as MotifRefus,
      typeof page === "string" && page !== "" ? Number(page) : undefined,
      typeof commentaire === "string" && commentaire.trim() !== "" ? commentaire : undefined,
      deps,
    ),
  );
}

export async function refaireAction(donnees: FormData): Promise<void> {
  await exigerSession();
  await agir(donnees, refaire, true);
}

export async function relancerRenduAction(donnees: FormData): Promise<void> {
  await exigerSession();
  // Relancer = fabriquer un rendu : générateur éteint, on le dit tout de suite au lieu de l'avaler dans `after`.
  await agir(
    donnees,
    async () => {
      if (!(await dependancesCarrousels().allume())) throw new ErreurVisuel("GENERATEUR_ETEINT", PHRASE_GENERATEUR_ETEINT);
    },
    true,
  );
}

export async function corbeilleAction(donnees: FormData): Promise<void> {
  await exigerSession();
  await agir(donnees, (id, deps) => mettreALaCorbeille([id], deps, { apresEpingle: async (visuelId) => (await import("@/services/epingles/branchements-site")).brancherRetrait(visuelId) }));
}

export async function restaurerAction(donnees: FormData): Promise<void> {
  await exigerSession();
  await agir(donnees, (id, deps) => restaurer([id], deps));
}

/** « Préparer pour les réseaux » : les cases cochées (linkedin, instagram, facebook) ; tout autre valeur est ignorée. */
export async function preparerReseauxAction(donnees: FormData): Promise<void> {
  await exigerSession();
  const reseaux = donnees.getAll("reseau").filter((r): r is Reseau => estReseauVisuelEnvoi(r));
  await agir(donnees, (id, deps) => preparerPourReseaux(id, reseaux, deps));
}

/** Compte demandé par le formulaire : `undefined` (choix automatique) ou l'identifiant d'un compte relié, du réseau préparé. Tout autre identifiant est refusé. */
async function compteChoisi(brut: FormDataEntryValue | null, reseaux: readonly string[]): Promise<string | undefined> {
  if (typeof brut !== "string" || brut === "" || brut === COMPTE_PAR_DEFAUT) return undefined;
  if (reseaux.length !== 1) throw new ErreurVisuel("PROGRAMMER_REFUSE", "Le compte se choisit quand un seul réseau est préparé.");
  const canaux = (await canauxZernioEnregistres())?.canaux ?? [];
  if (!comptesProposes(reseaux, canaux).some((c) => c.id === brut)) throw new ErreurVisuel("PROGRAMMER_REFUSE", "Ce compte n'est plus relié : choisissez-en un dans la liste.");
  return brut;
}

/** D16 : comptes choisis réseau par réseau (champs `compte-<réseau>`) ; chacun doit être un compte relié et non déconnecté de CE réseau. */
async function comptesChoisisParReseau(donnees: FormData, reseaux: readonly string[]): Promise<ComptesChoisis | undefined> {
  const choix: ComptesChoisis = {};
  let canaux: Awaited<ReturnType<typeof canauxZernioEnregistres>> | undefined;
  for (const r of ["linkedin", "facebook"] as const) {
    const bruts = donnees.getAll(`compte-${r}`).filter((b): b is string => typeof b === "string" && b !== "" && b !== COMPTE_PAR_DEFAUT);
    if (bruts.length === 0) continue;
    if (!reseaux.includes(r)) throw new ErreurVisuel("PROGRAMMER_REFUSE", "Ce compte ne correspond à aucun réseau préparé.");
    canaux ??= await canauxZernioEnregistres();
    const permis = comptesProposesParReseau(reseaux, canaux?.canaux ?? [])[r] ?? [];
    if (!bruts.every((b) => permis.some((c) => c.id === b))) throw new ErreurVisuel("PROGRAMMER_REFUSE", "Ce compte n'est plus relié : choisissez-en un dans la liste.");
    choix[r] = bruts;
  }
  return Object.keys(choix).length > 0 ? choix : undefined;
}

/** « Programmer » : un clic crée le créneau du plan et programme le visuel (lignes du Studio seulement, aucun envoi). */
export async function programmerAction(donnees: FormData): Promise<void> {
  await exigerSession();
  const jour = donnees.get("jour");
  return agir(donnees, async (id, deps) => {
    const d = depots();
    const passerelle: DepotsPasserelle = {
      creneaux: d.creneauxEditoriaux as unknown as DepotsPasserelle["creneaux"],
      journal: d.journalDecalages,
      publications: d.publications,
      visuels: d.visuels,
      envoisPlanifies: d.envoisPlanifies,
    };
    try {
      // Seules les légendes relues et enregistrées par la personne partent sur le créneau ; le texte automatique reste de côté.
      const reseaux = (await d.visuels.obtenir(id))?.reseaux ?? [];
      const textes = await legendesEnregistrees(reseaux, (r) => deps.lireParametre<unknown>(cleLegende(id, r as ReseauLegende), null));
      // Compte choisi : seulement un compte relié et non déconnecté du réseau préparé (la liste est celle gardée au dernier « Tester »).
      const compte = await compteChoisi(donnees.get("compte"), reseaux);
      const comptesChoisis = await comptesChoisisParReseau(donnees, reseaux);
      return await programmerEnUnClic(passerelle, id, typeof jour === "string" ? jour : "", maintenant(), textes, compte, comptesChoisis);
    } catch (e) {
      if (e instanceof ErreurVisuel) throw e;
      throw new ErreurVisuel("PROGRAMMER_REFUSE", e instanceof Error ? e.message : "Programmation refusée");
    }
  });
}

const RESEAUX_LEGENDE = RESEAUX_VISUEL_CLASSIQUES;
type ReseauLegende = (typeof RESEAUX_LEGENDE)[number];
const cleLegende = (id: string, reseau: ReseauLegende) => `visuels.legende.${id}.${reseau}`;
const clePrecedente = (id: string, reseau: ReseauLegende) => `visuels.legende-precedente.${id}.${reseau}`;

/** Historique « rien n'est supprimé » : chaque ancien texte est AJOUTÉ à la liste (l'ancienne valeur unique est reprise comme premier élément). */
async function archiverAncien(deps: DependancesCarrousels, id: string, reseau: ReseauLegende, ancien: unknown): Promise<void> {
  const cle = clePrecedente(id, reseau);
  const avant = await deps.lireParametre<unknown>(cle, null);
  const liste = Array.isArray(avant) ? avant : avant ? [avant] : [];
  await deps.ecrireParametre(cle, [...liste, ancien]);
}

function lireReseauLegende(donnees: FormData): ReseauLegende | null {
  const r = donnees.get("reseau");
  return RESEAUX_LEGENDE.find((x) => x === r) ?? null;
}

/**
 * Enregistre le texte relu d'un réseau (L4-13). Trop long ou vide : retour sur la fiche avec l'erreur, RIEN n'est enregistré.
 * Réseau inconnu ou identifiant mal formé : rien n'est lu ni écrit.
 */
export async function enregistrerLegendeAction(donnees: FormData): Promise<void> {
  await exigerSession();
  const id = lireIdFormulaire(donnees);
  const reseau = lireReseauLegende(donnees);
  if (!id) redirect("/carrousels");
  if (!reseau) redirect(`/carrousels/${encodeURIComponent(id)}`);
  const brut = donnees.get("texte");
  const texte = typeof brut === "string" ? normaliserLegende(brut).trim() : "";
  const verdict = verifierLegende(texte, reseau);
  if (!verdict.ok) redirect(`/carrousels/${encodeURIComponent(id)}?legende=${verdict.code}&reseau=${reseau}`);
  // TC5 : champ absent du formulaire = on garde le premier commentaire déjà enregistré ; présent (même vide) = c'est la nouvelle valeur.
  const brutPc = donnees.get("premierCommentaire");
  const nouveauPc = typeof brutPc === "string" ? normaliserLegende(brutPc).trim() : undefined;
  let erreur: string | undefined;
  let reportRefuse = false;
  let pcFinal: string | undefined;
  try {
    const deps = dependancesCarrousels();
    await lireVisuel(id, deps);
    await deps.verrou(async () => {
      const ancien = await deps.lireParametre<unknown>(cleLegende(id, reseau), null);
      // Rejeu du même texte et du même commentaire : rien à écrire, rien à archiver.
      const valeur = fusionnerLegende(ancien, texte, nouveauPc, deps.maintenant());
      // Aussi au rejeu : le report sur le créneau reprend la valeur enregistrée (jamais un champ absent pris pour « vide »).
      // Inconnu = undefined (jamais « » : le report n'efface que sur saisie vide volontaire).
      pcFinal = premierCommentaireAReporter(ancien, nouveauPc);
      if (!valeur) return;
      if (ancien) await archiverAncien(deps, id, reseau, ancien);
      await deps.ecrireParametre(cleLegende(id, reseau), valeur);
    });
    await journaliser("legende", `Texte relu et enregistré pour ${reseau}.`, { type: "visuel", id });
    // Visuel déjà programmé : le texte relu est reporté sur son créneau (garde de l'envoi relue, rien n'est changé si elle refuse).
    const d = depots();
    const passerelle: DepotsPasserelle = {
      creneaux: d.creneauxEditoriaux as unknown as DepotsPasserelle["creneaux"],
      journal: d.journalDecalages,
      publications: d.publications,
      visuels: d.visuels,
      envoisPlanifies: d.envoisPlanifies,
    };
    const report = await sousVerrou(async () =>
      reporterLegendeSurCreneau({ passerelle, modifierTexte: modifierTexteSansRetrait }, id, reseau, texte, maintenant(), pcFinal),
    );
    if (!report.ok) reportRefuse = true;
  } catch (e) {
    erreur = codeErreur(e);
  }
  revalidatePath(`/carrousels/${id}`);
  redirect(`/carrousels/${encodeURIComponent(id)}${erreur ? `?erreur=${erreur}` : reportRefuse ? `?report=refus` : ""}`);
}

/**
 * « Réécrire » (L4-13) : SIMULATION, aucun appel à un service externe. Le texte automatique prend la place du texte actuel,
 * qui est gardé de côté (rien n'est supprimé) ; la réécriture est écrite au journal, sans montant.
 */
export async function reecrireLegendeAction(donnees: FormData): Promise<void> {
  await exigerSession();
  const id = lireIdFormulaire(donnees);
  const reseau = lireReseauLegende(donnees);
  if (!id) redirect("/carrousels");
  if (!reseau) redirect(`/carrousels/${encodeURIComponent(id)}`);
  let erreur: string | undefined;
  try {
    const deps = dependancesCarrousels();
    const v = await lireVisuel(id, deps);
    if (!v.spec) throw new ErreurVisuel("TRANSITION_REFUSEE", "Ce carrousel n'a pas de texte à réécrire");
    const propose = texteDeterministeVisuel({ reseau, titre: v.titre, texteDesPages: texteDesPages(v.spec), pages: v.spec.pages.length });
    const verdict = verifierLegende(propose.texte, reseau);
    if (!verdict.ok) throw new ErreurVisuel("TRANSITION_REFUSEE", verdict.phrase);
    await deps.verrou(async () => {
      const ancien = await deps.lireParametre<unknown>(cleLegende(id, reseau), null);
      if (ancien) await archiverAncien(deps, id, reseau, ancien);
      await deps.ecrireParametre(cleLegende(id, reseau), { texte: propose.texte.trim(), le: deps.maintenant(), simulation: true, ...((ancien as { premierCommentaire?: string } | null)?.premierCommentaire ? { premierCommentaire: (ancien as { premierCommentaire: string }).premierCommentaire } : {}) });
    });
    await journaliser("legende", `Réécriture en simulation du texte pour ${reseau} : texte automatique, aucun appel externe.`, { type: "visuel", id });
  } catch (e) {
    erreur = codeErreur(e);
  }
  revalidatePath(`/carrousels/${id}`);
  redirect(`/carrousels/${encodeURIComponent(id)}${erreur ? `?erreur=${erreur}` : ""}`);
}

/** « Retirer du calendrier » : défait la programmation tant que rien n'est parti (lignes du Studio seulement). */
export async function retirerDuCalendrierAction(donnees: FormData): Promise<void> {
  await exigerSession();
  await agir(donnees, async (id) => {
    if (donnees.get("confirmation") !== "retirer") throw new ErreurVisuel("RETIRER_REFUSE", "Confirmez d'abord le retrait.");
    const d = depots();
    const passerelle: DepotsPasserelle = {
      creneaux: d.creneauxEditoriaux as unknown as DepotsPasserelle["creneaux"],
      journal: d.journalDecalages,
      publications: d.publications,
      visuels: d.visuels,
      evenements: d.evenements,
    };
    try {
      await sousVerrou(() => retirerVisuel(passerelle, id, maintenant(), appliquerLot));
    } catch (e) {
      if (e instanceof ErreurVisuel) throw e;
      throw new ErreurVisuel("RETIRER_REFUSE", e instanceof Error ? e.message : "Retrait refusé");
    }
  });
}
