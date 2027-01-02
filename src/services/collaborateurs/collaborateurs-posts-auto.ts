/**
 * PAGES DES COLLABORATEURS → CRÉNEAUX « À VALIDER » (fiche G2) : chaque jour, chaque nouvelle page en ligne fait naître trois
 * créneaux dans le calendrier (profil LinkedIn, Instagram, page Facebook explicite), au plus un collaborateur par réseau et
 * par semaine (`prochainePlaceSemaine`). Les créneaux naissent « a_valider » : le fondateur clique dans le calendrier, jamais
 * de validation automatique. L'interrupteur `collaborateurs.postsAuto` est ÉTEINT par défaut.
 *
 * Le visuel (G3) et le texte (G4) sont des dépendances remplaçables (par défaut : les services réels) ; si l'un des deux n'est pas
 * prêt, aucun créneau n'est créé pour ce réseau et la page reste à faire. Aucun appel Zernio ici ; rien du secret, d'une signature ni d'une donnée de personne n'est journalisé.
 */
import "server-only";
import { ajouterJoursParis, instantParis } from "@/lib/horloge-paris";
import { CLE_REGLAGES_CADENCE, normaliserReglagesCadence } from "@/domaine/cadence/reglages";
import { PREFIXE_CRENEAU_COLLAB, prochainePlaceSemaine, type OccupeCollab, type ReseauCollaborateur } from "@/domaine/cadence/place-collaborateur";
import type { CreneauEditorial } from "@/domaine/plan-editorial/types";
import type { CanalPublication } from "@/fournisseurs/types";
import { depots, ecrireParametre, journaliser, lireParametre } from "../_commun";
import { canauxZernioEnregistres } from "../comptes-envoi-zernio";
import { creneauxOccupes } from "../cadence";
import { changerStatut, creerCreneau, type CreneauPlan } from "../plan-editorial";
import { clesConnues, depsRetraitReelles, PARAM_RETIREES, retirerPagesRetirees, type DepsRetrait } from "./retrait-collaborateurs";
import { RESEAUX_VISUEL_CLASSIQUES } from "@/domaine/reseaux-visuel-envoi";
import { ecrireTexteCollaborateur } from "./texte-collaborateur";
import { depsVisuelCollaborateurReelles, fabriquerVisuelCollaborateur } from "./visuel-collaborateur";
import { envoyerEtatsPosts, lireCollaborateursDuSite, type CollaborateurDuSite, type EtatPostSite, type PostEtat, type ResultatLectureCollaborateurs } from "./collaborateurs-du-site";

/** Interrupteur de la tâche : ÉTEINT par défaut (à la différence des épingles). */
export const PARAM_REGLAGES = "collaborateurs.postsAuto";
export const PARAM_DERNIERE = "collaborateurs.postsAuto.derniere";
/** Clés (dérivées, jamais un identifiant interne) des pages dont les trois créneaux existent. */
export const PARAM_FAITS = "collaborateurs.postsAuto.faits";
/** `{ depuisLe, semaines }` quand la file dépasse 4 semaines ; absent sinon. Lu par l'alerte du calendrier. */
/** `{ [cle]: urlPhoto }` : l'adresse de photo avec laquelle le visuel a été fabriqué (G3 : photo changée ⇒ visuel refait). */
export const PARAM_PHOTOS = "collaborateurs.postsAuto.photos";
export const PARAM_ALERTE = "collaborateurs.postsAuto.alerte";

export const INTERVALLE_TOUR_MS = 24 * 60 * 60_000;
/** Au plus 3 pages par tour : le fondateur garde la main sur le rythme. */
export const COLLABORATEURS_PAR_TOUR = 3;
export const FAITS_MAX = 2000;
/** Au-delà de ce nombre de semaines d'attente, une alerte est posée. */
export const SEMAINES_FILE_MAX = 4;
export const RESEAUX_COLLAB: readonly ReseauCollaborateur[] = RESEAUX_VISUEL_CLASSIQUES;
/** Nom de la page Facebook de la marque (choix explicite : jamais une page au hasard). */
const NOM_PAGE_FACEBOOK = /axion-ia\.com/i;

export interface ReglagesCollaborateurs {
  actif: boolean;
}

export function idCreneauCollab(cle: string, reseau: ReseauCollaborateur): string {
  return `${PREFIXE_CRENEAU_COLLAB}${cle}-${reseau}`;
}

export type ResultatComptes = { ok: true; comptes: Record<ReseauCollaborateur, string> } | { ok: false; raison: string };

/**
 * Un compte par réseau, sinon refus : le profil LinkedIn (pas la page), l'unique Instagram, la page Facebook nommée
 * « Axion-IA.com ». Les canaux déconnectés ne comptent pas.
 */
export function choisirComptes(canaux: readonly CanalPublication[]): ResultatComptes {
  const vivants = canaux.filter((c) => !c.deconnecte);
  const unique = (liste: CanalPublication[], reseau: string): { id: string } | { raison: string } =>
    liste.length === 1 ? { id: liste[0].id } : { raison: `${liste.length} compte(s) ${reseau} possible(s), un seul attendu` };
  const lin = unique(vivants.filter((c) => c.service === "linkedin" && c.genre === "profile"), "LinkedIn (profil)");
  const ins = unique(vivants.filter((c) => c.service === "instagram"), "Instagram");
  const fb = unique(vivants.filter((c) => c.service === "facebook" && NOM_PAGE_FACEBOOK.test(c.nom)), "Facebook (page de la marque)");
  const manques = [lin, ins, fb].flatMap((x) => ("raison" in x ? [x.raison] : []));
  if (manques.length || !("id" in lin) || !("id" in ins) || !("id" in fb)) return { ok: false, raison: manques.join(" ; ") };
  return { ok: true, comptes: { linkedin: lin.id, instagram: ins.id, facebook: fb.id } };
}

export interface TexteCollab {
  texte: string;
  premierCommentaire: string;
}

/** Injections : tout le réseau et la fabrication (G3 visuel, G4 texte) sont remplaçables. Non branchés : `null`, rien n'est créé. */
export interface DependancesCollaborateurs {
  maintenant?: () => Date;
  lireCollaborateurs?: () => Promise<ResultatLectureCollaborateurs>;
  canaux?: () => Promise<CanalPublication[]>;
  /** G3 : le visuel du post, déjà prêt ; `null` si pas prêt. */
  visuel?: (c: CollaborateurDuSite, reseau: ReseauCollaborateur) => Promise<{ visuelId: string } | null>;
  /** G4 : le texte du post ; `null` si pas prêt. */
  texte?: (c: CollaborateurDuSite, reseau: ReseauCollaborateur) => Promise<TexteCollab | null>;
  /** Envoi de l'état des créneaux `collab-*` au site (G6). */
  envoyerEtats?: (posts: PostEtat[]) => Promise<{ ok: boolean }>;
  journaliser?: (type: string, message: string) => Promise<void>;
  /** G5 : retrait des pages qui ne sont plus en ligne (par défaut : `supprimerEntree` et le stockage réels). */
  retrait?: DepsRetrait;
}

const JOUR_COURT = /^\d{4}-\d{2}-\d{2}$/;
const jourParis = (d: Date): string => {
  const j = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return JOUR_COURT.test(j) ? j : d.toISOString().slice(0, 10);
};

const ETAT_SITE: Record<string, EtatPostSite> = { propose: "a_valider", a_valider: "a_valider", valide: "a_valider", programme: "programme", publie: "publie", echec: "echec", archive: "archive" };
const RE_ID = /^collab-([0-9a-f]{16})-(linkedin|instagram|facebook)$/;

/** Les créneaux `collab-*` vus du site : cle, réseau, état, heure prévue ; jamais un texte. */
export function etatsPourLeSite(creneaux: readonly CreneauPlan[], retirees: ReadonlySet<string> = new Set()): PostEtat[] {
  const posts: PostEtat[] = [];
  for (const c of creneaux) {
    const m = RE_ID.exec(c.id);
    if (!m) continue;
    const reseau = m[2] as ReseauCollaborateur;
    const prevu = c.heuresParReseau[reseau];
    posts.push({ cle: m[1], reseau, cleStudio: c.id, etat: c.statut === "archive" && retirees.has(m[1]) ? "retire_studio" : (ETAT_SITE[c.statut] ?? "a_valider"), ...(prevu ? { prevuLe: prevu } : {}) });
  }
  return posts;
}

/**
 * Un tour de la tâche quotidienne. Ne lève jamais : tout échec est journalisé en texte fixe (aucun message d'erreur,
 * aucune donnée de personne).
 */
export async function tourCollaborateurs(dep: DependancesCollaborateurs = {}): Promise<void> {
  const journal = dep.journaliser ?? journaliser;
  const noter = (raison: string) => journal("collaborateurs-posts", `[studio] posts des collaborateurs : ${raison}`);
  try {
    const reglages = await lireParametre<ReglagesCollaborateurs | undefined>(PARAM_REGLAGES, undefined);
    if (reglages?.actif !== true) return;
    const quand = dep.maintenant?.() ?? new Date();
    const derniere = await lireParametre<string | null>(PARAM_DERNIERE, null);
    const derniereMs = derniere ? Date.parse(derniere) : NaN;
    if (Number.isFinite(derniereMs) && quand.getTime() - derniereMs < INTERVALLE_TOUR_MS) return;

    const lecture = await (dep.lireCollaborateurs ?? (() => lireCollaborateursDuSite({})))();
    if (!lecture.ok) {
      await noter(lecture.raison);
      return;
    }
    const aujourdhui = jourParis(quand);
    const reglagesCadence = normaliserReglagesCadence(await lireParametre<unknown>(CLE_REGLAGES_CADENCE, null));
    const depot = depots().creneauxEditoriaux as unknown as Parameters<typeof creneauxOccupes>[0] & { obtenir: (id: string) => Promise<CreneauPlan | undefined | null>; enregistrer: (c: CreneauPlan) => Promise<CreneauPlan>; lister: (f: (c: CreneauPlan) => boolean) => Promise<CreneauPlan[]> };
    const depotsPlan = { creneaux: depot as never, journal: depots().journalDecalages as never };

    // G5 : les pages qui ne sont plus en ligne (avant les comptes : un compte manquant ne bloque pas un retrait).
    const faitsAvant = await lireParametre<string[]>(PARAM_FAITS, []);
    const dejaLa = await depot.lister((x) => x.id.startsWith(PREFIXE_CRENEAU_COLLAB));
    await retirerPagesRetirees({ connues: clesConnues(faitsAvant, dejaLa), enLigne: lecture.enLigne, deps: dep.retrait ?? (await depsRetraitReelles()) });

    const canaux = await (dep.canaux ?? (async () => (await canauxZernioEnregistres())?.canaux ?? []))();
    const comptes = choisirComptes(canaux);
    if (!comptes.ok) {
      await noter(`comptes introuvables (${comptes.raison})`);
      return;
    }

    // Occupation lue UNE fois (de la semaine en cours à ~2 ans), complétée au fil des créneaux créés dans ce tour.
    const occupes: OccupeCollab[] = (await creneauxOccupes(depot, ajouterJoursParis(aujourdhui, -7), ajouterJoursParis(aujourdhui, 800)))
      .filter((o) => o.creneauId.startsWith(PREFIXE_CRENEAU_COLLAB))
      .map((o) => ({ creneauId: o.creneauId, reseau: o.reseau, jour: o.jour }));

    const fabriquerTexte = dep.texte ?? (async (c: CollaborateurDuSite, reseau: ReseauCollaborateur) => ecrireTexteCollaborateur(c, reseau));
    const fabriquerVisuel = dep.visuel ?? (async (c: CollaborateurDuSite, reseau: ReseauCollaborateur) => fabriquerVisuelCollaborateur(c, reseau, await depsVisuelCollaborateurReelles()));
    const faits = new Set(await lireParametre<string[]>(PARAM_FAITS, []));
    const aTraiter = lecture.enLigne
      .filter((c) => !faits.has(c.cle))
      .sort((a, b) => Date.parse(a.publieLe) - Date.parse(b.publieLe))
      .slice(0, COLLABORATEURS_PAR_TOUR);

    let attenteMax = 0;
    const faitsAAjouter: string[] = [];
    for (const c of aTraiter) {
      let complet = true;
      for (const reseau of RESEAUX_COLLAB) {
        const id = idCreneauCollab(c.cle, reseau);
        if (await depot.obtenir(id)) continue; // déjà créé (reprise après un tour partiel)
        const visuel = await fabriquerVisuel(c, reseau);
        const texte = visuel ? await fabriquerTexte(c, reseau) : null;
        if (!visuel || !texte) {
          complet = false;
          await noter(`visuel ou texte pas prêt (${reseau}), reprise au tour suivant`);
          continue;
        }
        const place = prochainePlaceSemaine(reseau, occupes, { aujourdhui, heures: reglagesCadence.reseaux[reseau].heures });
        attenteMax = Math.max(attenteMax, place.semainesDAttente);
        const compte = comptes.comptes[reseau];
        const donnees: Omit<CreneauEditorial, "statut" | "decalages"> = {
          id,
          jourVise: place.jour,
          heuresParReseau: { [reseau]: instantParis(place.jour, place.heure) },
          compteCible: compte,
          comptesParReseau: { [reseau]: compte },
          visuelId: visuel.visuelId,
          textes: { [reseau]: { texte: texte.texte, premierCommentaire: texte.premierCommentaire } },
          origine: "vous",
        };
        await creerCreneau(depotsPlan, donnees, quand.toISOString());
        // « a_valider » seulement : jamais « valide » (le fondateur valide dans le calendrier).
        await changerStatut(depotsPlan, id, "a_valider", "usine", quand.toISOString());
        occupes.push({ creneauId: id, reseau, jour: place.jour });
      }
      if (complet) faitsAAjouter.push(c.cle);
    }

    // Photo changée sur le site (adresse différente) : le visuel est refait tant que le post n'est pas parti.
    const photos = await lireParametre<Record<string, string>>(PARAM_PHOTOS, {});
    let photosChangees = false;
    for (const c of lecture.enLigne) {
      if (!faits.has(c.cle) || !photos[c.cle] || photos[c.cle] === c.urlPhoto) continue;
      let tout = true;
      for (const reseau of RESEAUX_COLLAB) {
        const existant = await depot.obtenir(idCreneauCollab(c.cle, reseau));
        if (!existant || (existant.statut !== "propose" && existant.statut !== "a_valider")) continue;
        const visuel = await fabriquerVisuel(c, reseau);
        if (!visuel) tout = false;
        else if (visuel.visuelId !== existant.visuelId) await depot.enregistrer({ ...existant, visuelId: visuel.visuelId });
      }
      if (tout) {
        photos[c.cle] = c.urlPhoto;
        photosChangees = true;
      }
    }
    for (const cle of faitsAAjouter) {
      const c = aTraiter.find((x) => x.cle === cle);
      if (c) {
        photos[cle] = c.urlPhoto;
        photosChangees = true;
      }
    }
    if (photosChangees) await ecrireParametre(PARAM_PHOTOS, photos);

    if (faitsAAjouter.length) {
      const tous = [...new Set([...(await lireParametre<string[]>(PARAM_FAITS, [])), ...faitsAAjouter])];
      await ecrireParametre(PARAM_FAITS, tous.slice(-FAITS_MAX));
    }
    // Alerte : la file dépasse 4 semaines (la place la plus lointaine de ce tour, ou une file déjà longue).
    if (attenteMax > SEMAINES_FILE_MAX) {
      await ecrireParametre(PARAM_ALERTE, { depuisLe: quand.toISOString(), semaines: attenteMax });
      await noter(`file de plus de ${SEMAINES_FILE_MAX} semaines (${attenteMax})`);
    } else if (aTraiter.length) {
      await ecrireParametre(PARAM_ALERTE, null);
    }
    await ecrireParametre(PARAM_DERNIERE, quand.toISOString());

    // État des créneaux `collab-*` renvoyé au site (G6). Un échec ne change rien : prochain passage.
    const posts = etatsPourLeSite(await depot.lister((x) => x.id.startsWith(PREFIXE_CRENEAU_COLLAB)), new Set(await lireParametre<string[]>(PARAM_RETIREES, [])));
    if (posts.length) {
      const envoi = await (dep.envoyerEtats ?? ((p: PostEtat[]) => envoyerEtatsPosts(p, {})))(posts);
      if (!envoi.ok) await noter("état des posts non envoyé au site");
    }
  } catch {
    await journal("collaborateurs-posts", "[studio] posts des collaborateurs en échec").catch(() => undefined);
  }
}
