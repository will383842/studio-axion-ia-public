/**
 * Aperçu d'une publication façon réseau (RC-36) : tout ce que le panneau latéral du calendrier montre, calculé ici sans
 * écran, sans réseau, sans horloge (le jour d'aujourd'hui est fourni par l'appelant, en jour de Paris).
 * Aucune écriture : déplacer une entrée dans la liste rend une nouvelle liste.
 */
import type { TableLibelles } from "./PastilleStatutPlan";
import { etatDepuisStatut } from "./PastilleStatutPlan";
import { LIBELLES_ETAT as TOUS_LES_LIBELLES_ETAT } from "@/domaine/plan-editorial/statuts";
import { TYPES_CONTENU, typeAffiche, heureLisible, jourLisible, nomReseau, reseauConnu, trierEntrees, type TypeContenu } from "./CarteEntreeCalendrier";
import { PHRASES_VERROU, lireCleFiche, phraseEtat, sansPremierCommentaire, verrouFiche, type EntreeFiche, type RaisonVerrou } from "./FicheEntree";
import { cleJour, heure as heureDeParis } from "@/lib/dates";
import { estManuelleManquee } from "@/domaine/carte-manuelle-manquee";
import { RESEAUX } from "@/reseaux";
import { estErreurSuppression } from "@/domaine/phrases-suppression";
import { motsPourApercu, type PublicationMot } from "@/domaine/guide-reseau/registre-mots-publication";
import type { IdReseau } from "@/domaine/types";
import { repereDe, type CanalRepere } from "./comptes-calendrier";
import { cheminDe, PHRASES_REPLANIFICATION } from "@/domaine/calendrier/replanification";
import { controlerValidationAuto, type ControleValidationAuto } from "@/domaine/plan-editorial/validation-auto";

export type GenreVisuel = "video" | "image";

export interface VisuelApercu {
  genre: GenreVisuel;
  /** Adresse du fichier ; absente ou vide : « Visuel à venir ». */
  url?: string | null;
  /** Image d'attente d'une vidéo. */
  poster?: string | null;
  /** « 9:16 », « 4:5 »… ; absent : le format préféré du réseau. */
  ratio?: string;
  /** Visuel (carrousel, infographie) : une adresse signée par page, dans l'ordre. */
  pages?: readonly string[];
  /** Durée de la vidéo (s), si connue ; absente : aucune alerte de durée. */
  dureeSec?: number;
}

/** Ce que montre l'aperçu d'une épingle (visuel de famille « epingle ») : l'image est une adresse signée, lue à la demande. */
export interface DonneesEpingle {
  imageUrl: string | null;
  titre: string;
  texteAlternatif: string;
  lien: string;
  contenuIA: boolean;
  /** Domaine exigé à l'envoi (réglage `site.domaine`). */
  domaine: string;
}

/** Une entrée telle que le panneau la montre : la fiche (texte, premier commentaire), plus le visuel et la campagne. */
export interface EntreeApercu extends EntreeFiche {
  media?: VisuelApercu;
  /** Épingle Pinterest : image, texte alternatif, titre, lien (aperçu `ApercuEpingle`). */
  epingle?: DonneesEpingle;
  /** Campagne d'origine ; absente ou vide : aucune ligne. */
  campagne?: string;
  /** Lien vers la vidéo d'origine (ouvre sa page ; ne publie rien). */
  lienSource?: string;
  /** Nom du compte visé (deux LinkedIn, deux Facebook) ; absent : aucune ligne. */
  canalNom?: string;
  /** Pinterest : nom du tableau, lu dans les canaux Zernio enregistrés ; absent si inconnu. */
  tableauPinterest?: string;
  /** Pinterest : vrai si l'envoi Pinterest ET la publication éditoriale sont allumés ; absent ou faux sinon */
  envoiAllume?: boolean;
  /** RAP · adresse de la publication chez le diffuseur, si elle est connue ; n'est montrée que si `adresseDiffuseurSure` l'accepte. */
  lienDiffuseur?: string;
  /** Essai borné : vrai sur la seule entrée couverte par l'essai (pastille « Essai »). */
  essai?: boolean;
  /** Essai borné échu (fenêtre de retrait seulement) : la pastille dit « Essai (expiré) ». */
  essaiExpire?: boolean;
  /**
   * Lot 5 (ADR-0017) : la date ET l'heure de cette publication se changent d'ici, par l'action de replanification
   * (local, Zernio programmé ou brouillon Zernio). Posé seulement par `entreeDepuisPublication`.
   */
  replanifiable?: true;
}

/** Un essai (rien n'est envoyé) n'est jamais montré comme programmé : il a son propre état et son propre mot. */
export const LIBELLES_ESSAI: TableLibelles = { essai: { libelle: "Essai", ton: "ambre" } };

/** Mots de l'envoi par Buffer (« Envoi en cours », « À vérifier », « Brouillon dans Buffer »), plus l'essai : un seul tableau pour la grille et l'Agenda. */
export const LIBELLES_ENVOI: TableLibelles = {
  ...LIBELLES_ESSAI,
  en_cours: { libelle: "Envoi en cours", ton: "neutre" },
  a_verifier: { libelle: "À vérifier", ton: "ambre" },
  brouillon_buffer: { libelle: "Brouillon sur Zernio", ton: "neutre" },
  // RAP-3 : publications reprises du diffuseur. « Retirée » est un geste local : le post reste chez le diffuseur.
  programme_diffuseur: { libelle: "Programmée sur Zernio", ton: "ambre" },
  retire_diffuseur: { libelle: "Retirée du calendrier", ton: "neutre" },
  // Ligne locale jamais partie, jour de Paris passé (affichage seulement).
  manquee: TOUS_LES_LIBELLES_ETAT.manquee,
};

/** Où se place le texte par rapport au visuel, sur chaque réseau. */
export type Disposition = "texte-dessus" | "media-dessus" | "legende-sur-media";

const DISPOSITIONS: Readonly<Record<string, Disposition>> = {
  linkedin: "texte-dessus",
  facebook: "texte-dessus",
  instagram: "media-dessus",
  tiktok: "legende-sur-media",
  pinterest: "media-dessus",
};

export interface ApercuReseau {
  nomReseau: string;
  disposition: Disposition;
  /** « Vidéo · 9:16 ». */
  formatLibelle: string;
  texte: string;
  hashtags: string[];
  /** Le premier commentaire, ou null (aucun, ou réseau sans premier commentaire). */
  premierCommentaire: string | null;
  phrasePremierCommentaire: string;
  media: { genre: GenreVisuel | "absent"; url: string | null; poster: string | null; ratio: string };
  /** « jeudi 3 décembre 2026 à 09:00, heure de Paris ». */
  dateDite: string;
  heure: string | null;
  campagne: string | null;
  phraseEtat: string;
  verrou: RaisonVerrou | null;
  /** Faux : la date ne se change pas d'ici (publication reçue de sa vidéo) ; le champ est éteint d'emblée. */
  deplacable: boolean;
  /**
   * Vrai : publication DÉJÀ programmée (entrée de créneau, à venir, pas reprise du diffuseur). Sa date se change quand même
   * d'ici — le Studio la retire chez Zernio puis la recrée —, alors que son texte, lui, reste verrouillé (`verrouFiche`).
   */
  programmeeDeplacable: boolean;
  /**
   * Vrai : publication LOCALE programmée (ligne « manuel » du Studio, pas encore confiée au diffuseur). Sa date se change
   * d'ici, en local, sans aucun appel réseau ; son texte reste verrouillé comme pour toute entrée programmée.
   */
  publicationLocaleDeplacable: boolean;
  /** Vrai : la date et l'heure se changent d'ici par la replanification (deux champs et « Enregistrer la date »). */
  replanifiable: boolean;
  phraseVerrou: string | null;
}

/** Phrase montrée d'emblée quand la date ne se change pas depuis l'aperçu. */
export const PHRASE_DEPUIS_LA_VIDEO = "Cette publication se déplace depuis sa vidéo : ouvrez-la pour changer sa date.";

/** Sous le champ de date d'une publication déjà programmée : ce qui bouge (la date), et où le déplacement est refait. */
export const PHRASE_DEPLACER_CHEZ_ZERNIO = "L'heure ne change pas. Le déplacement est aussi fait chez Zernio.";

/**
 * Sous le champ de date d'une publication locale programmée : rien n'est parti, le changement ne quitte pas le Studio.
 */
export const PHRASE_DEPLACER_LOCAL = "L'heure ne change pas. Cette publication n'est pas encore partie : seul le calendrier du Studio change.";

/** Sous les champs date et heure d'une publication déjà confiée à Zernio : la date et l'heure sont aussi changées chez lui. */
export const PHRASE_REPLANIFIER_CHEZ_ZERNIO = "La date et l'heure changent aussi chez Zernio.";

/** Sous les champs date et heure d'une publication encore dans le Studio : rien n'est parti. */
export const PHRASE_REPLANIFIER_LOCAL = "Rien n'est encore parti : seul le calendrier du Studio change.";

/**
 * Vrai pour une publication DÉJÀ programmée qui se déplace depuis le calendrier : entrée de créneau, jour à venir (ou aujourd'hui),
 * jamais une reprise du diffuseur. Le texte ne s'ouvre pas pour autant : seule la date bouge (voir `verrouFiche`).
 */
export function estProgrammeeDeplacable(entree: Pick<EntreeFiche, "cle" | "jour" | "etat" | "chezDiffuseur">, aujourdhui: string): boolean {
  return (
    entree.etat === "programme" &&
    entree.chezDiffuseur !== true &&
    lireCleFiche(entree.cle)?.origine === "creneau" &&
    jourLisible(entree.jour) &&
    jourLisible(aujourdhui) &&
    entree.jour >= aujourdhui
  );
}

/**
 * Vrai pour une publication LOCALE programmée qui se déplace depuis le calendrier : ligne « manuel » du Studio, jour à venir,
 * jamais une reprise du diffuseur, jamais une vidéo (elle garde son propre chemin). Le service serveur relit l'envoi avant
 * d'écrire : cette règle n'ouvre le champ que pour les cas visibles ici.
 */
export function estPublicationLocaleDeplacable(entree: Pick<EntreeFiche, "cle" | "jour" | "etat" | "chezDiffuseur" | "type"> & { envoyeChezZernio?: boolean }, aujourdhui: string): boolean {
  return (
    entree.etat === "programme" &&
    entree.chezDiffuseur !== true &&
    // Déjà confiée à Zernio : le service local refuserait (« déjà chez le diffuseur »). Elle passe par la replanification.
    entree.envoyeChezZernio !== true &&
    entree.type !== "video" &&
    lireCleFiche(entree.cle)?.origine === "publication" &&
    jourLisible(entree.jour) &&
    jourLisible(aujourdhui) &&
    entree.jour >= aujourdhui
  );
}

const MOT_DIESE = /(?<![\p{L}\p{N}_&#])#([\p{L}\p{N}_]{2,40})/gu;

/** Les mots-dièse d'un texte, sans doublon (casse ignorée), dans l'ordre d'écriture. */
export function extraireHashtags(texte: string): string[] {
  if (typeof texte !== "string") return [];
  const vus = new Set<string>();
  const sortie: string[] = [];
  for (const m of texte.matchAll(MOT_DIESE)) {
    const cle = m[1].toLowerCase();
    if (vus.has(cle)) continue;
    vus.add(cle);
    sortie.push(`#${m[1]}`);
  }
  return sortie;
}

const JOUR_DIT = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Ratio d'affichage d'une épingle : chaîne d'affichage, hors du type `Ratio` (qui ne décrit que des vidéos). */
const RATIO_PINTEREST = "2:3";

function ratioDuReseau(reseau: string): string {
  if (reseau === "pinterest") return RATIO_PINTEREST;
  return RESEAUX.find((r) => r.id === reseau)?.ratioPrefere ?? "";
}

/** Tout ce qu'il faut pour dessiner l'aperçu d'une entrée. `aujourdhui` : jour de Paris, AAAA-MM-JJ. */
export function apercuReseau(entree: EntreeApercu, aujourdhui: string, avecHeure = true): ApercuReseau {
  const heure = heureLisible(entree.heure);
  const jourOk = jourLisible(entree.jour);
  const jourDit = jourOk ? JOUR_DIT.format(new Date(`${entree.jour}T12:00:00Z`)) : "";
  const dateDite = !jourOk ? "Date illisible" : heure ? `${jourDit} à ${heure}, heure de Paris` : jourDit;
  const verrou = verrouFiche(entree, aujourdhui);
  const origine = lireCleFiche(entree.cle)?.origine;
  const deplacable = origine === "creneau" && !entree.chezDiffuseur;
  const programmeeDeplacable = estProgrammeeDeplacable(entree, aujourdhui);
  const publicationLocaleDeplacable = estPublicationLocaleDeplacable(entree, aujourdhui);
  const replanifiable = entree.replanifiable === true && origine === "publication" && jourLisible(entree.jour) && jourLisible(aujourdhui) && entree.jour >= aujourdhui;
  // Une vidéo garde son propre chemin : même programmée, elle ne se déplace pas d'ici, elle se déplace depuis sa vidéo.
  const depuisLaVideo = origine === "publication" && entree.type === "video" && entree.chezDiffuseur !== true;
  const texte = typeof entree.texte === "string" ? entree.texte : "";
  const commentaire = typeof entree.premierCommentaire === "string" ? entree.premierCommentaire.trim() : "";
  const sans = sansPremierCommentaire(entree.reseau);
  const premierCommentaire = sans || !commentaire ? null : commentaire;
  const url = entree.media?.url ? entree.media.url : null;
  const type = TYPES_CONTENU[entree.type as TypeContenu];
  const ratio = entree.media?.ratio || ratioDuReseau(entree.reseau);
  return {
    nomReseau: reseauConnu(entree.reseau) ? nomReseau(entree.reseau) : "Réseau",
    disposition: DISPOSITIONS[entree.reseau] ?? "texte-dessus",
    formatLibelle: [(type ? typeAffiche(entree.reseau, entree.type as TypeContenu).libelle : "Publication"), ratio].filter(Boolean).join(" · "),
    texte,
    hashtags: extraireHashtags(texte),
    premierCommentaire,
    phrasePremierCommentaire: sans ? "Pas de premier commentaire sur TikTok." : premierCommentaire ? "" : "Aucun premier commentaire prévu.",
    media: { genre: entree.media && url ? entree.media.genre : "absent", url, poster: entree.media?.poster ?? null, ratio },
    dateDite,
    heure,
    campagne: entree.campagne?.trim() ? entree.campagne.trim() : null,
    phraseEtat: entree.etat === "essai" ? "Essai : rien n'est parti vers le réseau." : phraseEtat(entree, { envoiAllume: entree.envoiAllume === true, maintenant: Date.now() }),
    verrou,
    deplacable,
    programmeeDeplacable,
    publicationLocaleDeplacable,
    replanifiable,
    // Déjà programmée et déplaçable : on dit ce qui bouge (la date) au lieu du verrou de texte, qui ne concerne pas ce champ.
    // « La date et l'heure changent… » seulement quand le champ d'heure est bien affiché (`avecHeure`) ; sinon la phrase du champ de date seul.
    phraseVerrou: replanifiable
      ? avecHeure
        ? entree.envoyeChezZernio === true
          ? PHRASE_REPLANIFIER_CHEZ_ZERNIO
          : PHRASE_REPLANIFIER_LOCAL
        : entree.envoyeChezZernio === true
          ? PHRASE_DEPLACER_CHEZ_ZERNIO
          : PHRASE_DEPLACER_LOCAL
      : publicationLocaleDeplacable
      ? PHRASE_DEPLACER_LOCAL
      : programmeeDeplacable
        ? PHRASE_DEPLACER_CHEZ_ZERNIO
        : // Une vidéo programmée garde son chemin ; un vrai verrou (publiée, passée, illisible) reste dit tel quel.
          depuisLaVideo && (verrou === null || verrou === "confiee")
          ? PHRASE_DEPUIS_LA_VIDEO
          : verrou
            ? PHRASES_VERROU[verrou]
            : deplacable
              ? null
              : entree.chezDiffuseur
                ? PHRASE_DEPLACER_CHEZ_DIFFUSEUR
                : PHRASE_DEPUIS_LA_VIDEO,
  };
}

/** L'entrée d'à côté dans l'ordre de la grille (jour, heure) : `sens` 1 = suivante, -1 = précédente, avec retour au bout. */
export function entreeVoisine<T extends EntreeApercu>(entrees: readonly T[], cle: string, sens: 1 | -1): T | null {
  if (typeof cle !== "string") return null;
  const ordre = trierEntrees(entrees);
  const i = ordre.findIndex((e) => e.cle === cle);
  if (i < 0) return null;
  return ordre[(i + sens + ordre.length) % ordre.length];
}

/** Même liste, avec le jour d'une entrée changé. Clé inconnue, jour illisible ou inchangé : la liste reçue, telle quelle. */
export function deplacerEntree<T extends EntreeApercu>(entrees: readonly T[], cle: string, jour: string, heure?: string): readonly T[] {
  if (!jourLisible(jour)) return entrees;
  const i = entrees.findIndex((e) => e.cle === cle);
  const nouvelleHeure = heureLisible(heure);
  if (i < 0 || (entrees[i].jour === jour && (!nouvelleHeure || entrees[i].heure === nouvelleHeure))) return entrees;
  return entrees.map((e, k) => (k === i ? { ...e, jour, ...(nouvelleHeure ? { heure: nouvelleHeure } : {}) } : e));
}

/** Ce qu'il faut savoir d'une publication du calendrier (forme des données de la page, sans importer le service). */
export interface PublicationApercu {
  id: string;
  reseau: string;
  statut: string;
  via?: string;
  date: string;
  texte: string;
  videoId?: string;
  visuelId?: string;
  video?: { titre: string; vignette: string | null; video: string | null } | null;
  /** Nom du compte visé (lot R1b). */
  canalNom?: string;
  /** Compte ou tableau visé ; Pinterest : "<compte>:pin:<idTableau>". */
  canalId?: string;
  /** État de l'envoi par Buffer (« refuse », « absent », « a-verifier », « en-cours »…), s'il y en a un. */
  etatEnvoi?: string;
  /** Identifiant du post chez Zernio, une fois l'envoi accepté. */
  idExterne?: string;
  /** D7 · empreinte de l'envoi : sa présence dit que le post est « à nous » (envoyé par le Studio). */
  cleEnvoi?: string;
  /** D7 · `metadata.origine` lu chez Zernio : « studio » ou « import-buffer » = post à nous ; « externe » = créé dans Zernio. */
  origineDiffuseur?: "import-buffer" | "studio" | "externe";
  /** Dernier message d'erreur de la publication ; après un refus de suppression par le diffuseur, c'est le seul signal posé. */
  erreur?: string;
  /** RAP-3 · publication reprise du diffuseur (née chez lui, pas au Studio). */
  rapatrieeLe?: string;
  /** RAP-3 · retirée du calendrier par un geste local (le post reste chez le diffuseur). */
  retireeLe?: string;
  /** RAP-3 · média vu chez le diffuseur ; l'adresse n'en sort jamais (le navigateur passe par le serveur). */
  mediaDiffuseur?: { type: string; nombre: number; miniature?: string };
  /** Un envoi Zernio non retiré existe pour ce visuel et ce réseau (posé par le calendrier) : jamais « Manquée ». */
  envoiConnu?: boolean;
  /** Story Instagram ou Facebook (marque de la publication) : format « Story » du bilan. */
  story?: boolean;
  /** T8 · infographie animée (marque de la publication, lecture seule) : format « Infographie animée » du bilan. */
  animee?: boolean;
  /** T13 · mot à commenter lié à la publication (lecture seule). */
  motCommentaire?: string;
  /** Guide visé (lu par le registre des mots, jamais montré ici). */
  guideId?: string;
}

/**
 * Nom du tableau Pinterest visé par une publication, lu dans les canaux Zernio enregistrés (`<compte> · <tableau>`).
 * Inconnu, identifiant sans « :pin: » (un compte, pas un tableau) ou nom vide après le compte : undefined — jamais l'identifiant brut.
 */
export function nomTableauPinterest(canalId: string | undefined, canaux: readonly { id: string; nom: string; service: string }[] | undefined): string | undefined {
  if (typeof canalId !== "string" || !canalId || !canalId.includes(":pin:")) return undefined;
  if (!Array.isArray(canaux)) return undefined;
  const c = canaux.find((x) => x?.service === "pinterest" && x?.id === canalId);
  if (!c) return undefined;
  if (typeof c.nom !== "string") return undefined;
  const n = c.nom.split(" · ").slice(1).join(" · ").trim();
  return n || undefined;
}

/** Une rapatriée : même définition que `estRapatriee` (domaine), sur la forme des données de la page. */
const reprise = (p: Pick<PublicationApercu, "via" | "rapatrieeLe" | "videoId" | "visuelId">): boolean => p.via === "zernio" && !!p.rapatrieeLe && !p.videoId && !p.visuelId;

/** RAP-3 · le déplacement se fait chez le diffuseur : pas de bouton « Déplacer » ni de champ date pour une rapatriée. */
export const PHRASE_DEPLACER_CHEZ_DIFFUSEUR = "Pour changer la date, déplacez-la sur Zernio : le calendrier suivra.";

/** RAP · phrase de la fiche d'une publication reprise : lecture seule. */
export const PHRASE_LECTURE_SEULE_DIFFUSEUR = "Cette publication vient du diffuseur : elle se modifie et se déplace chez lui.";

/** RAP-3 · adresse (du Studio) de la miniature d'une rapatriée. */
export const adresseMiniature = (publicationId: string): string => `/api/calendrier/miniature/${encodeURIComponent(publicationId)}`;

/** RAP · l'adresse n'est montrée que si elle est en https et sur l'hôte du diffuseur (ou l'un de ses sous-domaines). */
export function adresseDiffuseurSure(url: string | null | undefined): string | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    const hote = u.hostname.toLowerCase();
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    return hote === "zernio.com" || hote.endsWith(".zernio.com") ? u.href : null;
  } catch {
    return null;
  }
}

/** Phrase montrée quand la suppression chez le diffuseur n'a pas abouti. */
export const PHRASE_SUPPRESSION_NON_ABOUTIE = "La suppression n'a pas abouti chez le diffuseur : réessaie ou vérifie.";

/** Vrai (sinon `undefined`) si `erreur` est une phrase posée par une suppression refusée (pas un autre échec) et que l'entrée n'est pas retirée. */
export function erreurSuppressionDe(p: Pick<PublicationApercu, "erreur" | "retireeLe">): true | undefined {
  return !p.retireeLe && estErreurSuppression(p.erreur) ? true : undefined;
}

/**
 * Z2 · contrôle de validation automatique d'une publication « à valider » : mêmes entrées que le service
 * `validation-auto-calendrier` (texte du réseau, visuel, heure, lien de l'épingle). PUR, aucun réseau.
 * `undefined` si l'état n'est pas « à valider » ou si tout est conforme : seule une RAISON de refus se pose sur l'entrée.
 * `lien` : lien de destination de l'épingle, connu seulement une fois le visuel lu (voir `charger-medias.ts`).
 */
export function controleAutoDePublication(p: PublicationApercu, etat: string, lien?: string): ControleValidationAuto | undefined {
  if (etat !== "a_valider") return undefined;
  const controle = controlerValidationAuto({
    statut: "a_valider",
    textes: { [p.reseau]: { texte: p.texte ?? "", premierCommentaire: "" } } as never,
    heuresParReseau: { [p.reseau]: p.date } as never,
    visuelId: p.visuelId ?? p.videoId,
    ...(lien ? { lien } : {}),
  });
  return controle.ok ? undefined : controle;
}

/** Un chemin de replanification existe (cheminDe : local, Zernio programmé ou brouillon) et le jour (de Paris) n'est pas passé. */
export function publicationReplanifiable(p: PublicationApercu, maintenant?: Date | string): boolean {
  const aujourdhuiParis = cleJour(new Date(maintenant ?? Date.now()).toISOString());
  return typeof p.statut === "string" && (["local", "zernio-programme", "zernio-brouillon"] as string[]).includes(cheminDe(p as Parameters<typeof cheminDe>[0])) && cleJour(p.date) >= aujourdhuiParis;
}

/** La raison (phrase de la table de replanification) pour laquelle la publication ne se déplace pas ; undefined si elle se déplace. */
export function raisonNonReplanifiable(p: PublicationApercu, maintenant?: Date | string): string | undefined {
  if (publicationReplanifiable(p, maintenant)) return undefined;
  const chemin = cheminDe(p as Parameters<typeof cheminDe>[0]) as string;
  const refus = chemin in PHRASES_REPLANIFICATION && !["local", "zernio-programme", "zernio-brouillon"].includes(chemin) ? chemin : "passee";
  return PHRASES_REPLANIFICATION[refus as keyof typeof PHRASES_REPLANIFICATION];
}

/**
 * D3 · le repère de compte d'une entrée (pastille, nom court, famille), lu dans les canaux enregistrés (lus une fois par page).
 * Seuls LinkedIn et Facebook en reçoivent un. Sans canaux, l'entrée est rendue telle quelle : rien n'est deviné.
 */
export function avecRepereCompte<T extends EntreeApercu>(e: T, canaux: readonly CanalRepere[] | undefined): T {
  if (!canaux) return e;
  const r = repereDe(e.compteId, canaux, e.reseau);
  if (!r) return e;
  return { ...e, compte: r.nomCourt, compteFamille: r.famille, compteInitiales: r.initiales, compteNomComplet: r.nomComplet };
}

/** Une publication du calendrier → l'entrée de l'aperçu. Jour et heure sont ceux de Paris. `canaux` : repère de compte (D3). */
export function entreeDepuisPublication(p: PublicationApercu, maintenant?: Date | string, canaux?: readonly CanalRepere[]): EntreeApercu {
  return avecRepereCompte(entreeBase(p, maintenant), canaux);
}

/** Identifiant du compte, seulement pour LinkedIn et Facebook (D3) : un tableau Pinterest garde son nom, jamais son identifiant brut. */
function compteIdDe(p: PublicationApercu): string | undefined {
  return (p.reseau === "linkedin" || p.reseau === "facebook") && p.canalId ? p.canalId : undefined;
}

function entreeBase(p: PublicationApercu, maintenant?: Date | string): EntreeApercu {
  // D7 : une rapatriée replanifiable (programmée par le Studio) garde son affichage « chez Zernio » mais se déplace.
  if (reprise(p)) return publicationReplanifiable(p, maintenant) ? { ...entreeRapatriee(p, maintenant), replanifiable: true as const } : { ...entreeRapatriee(p, maintenant), raisonFixe: PHRASES_REPLANIFICATION.rapatriee };
  const estVideo = Boolean(p.videoId);
  const etat = etatAffiche(p, maintenant);
  const replanifiable = publicationReplanifiable(p, maintenant);
  const controleAuto = controleAutoDePublication(p, etat);
  return {
    cle: `publication:${p.id}|${p.reseau}`,
    jour: cleJour(p.date),
    reseau: p.reseau as EntreeApercu["reseau"],
    type: estVideo ? "video" : "image",
    etat,
    ...(controleAuto ? { controleAuto } : {}),
    envoiAbsent: p.via !== "simulation" && p.etatEnvoi === "absent" ? true : undefined,
    erreurSuppression: erreurSuppressionDe(p),
    ...(replanifiable ? { replanifiable: true as const } : { raisonFixe: raisonNonReplanifiable(p, maintenant) }),
    envoyeChezZernio: p.via === "zernio" && p.etatEnvoi === "envoye" && !!p.idExterne ? true : undefined,
    heure: heureDeParis(p.date),
    titre: p.video?.titre,
    texte: p.texte,
    media: estVideo ? { genre: "video", url: p.video?.video ?? null, poster: p.video?.vignette ?? null } : { genre: "image", url: p.video?.vignette ?? null },
    lienSource: estVideo ? `/videos/${p.videoId}` : undefined,
    canalNom: p.canalNom || undefined,
    compteId: compteIdDe(p),
    story: p.story === true ? true : undefined,
    animee: p.animee === true ? true : undefined,
    mot: motDePublication(p),
    motSaisi: typeof p.motCommentaire === "string" ? p.motCommentaire : undefined,
    guideId: p.guideId || undefined,
  };
}

/** T13 · mot actif de la publication (registre des mots), même règle que `pastillesDesEntrees` (le format « story » ne vient que de `story`, voir formatDe) : seulement Facebook/Instagram, hors story, ni retirée, ni en échec, ni simulation. */
function motDePublication(p: PublicationApercu): string | undefined {
  if (typeof p.motCommentaire !== "string") return undefined;
  const pub = { id: p.id, reseau: p.reseau as IdReseau, statut: p.statut as PublicationMot["statut"], via: p.via as PublicationMot["via"], story: p.story, motCommentaire: p.motCommentaire, guideId: p.guideId, retireeLe: p.retireeLe } as PublicationMot;
  return motsPourApercu([pub], pub.reseau)[0];
}

/** RAP-3 · carte d'une rapatriée : heure de Paris, début du texte, vignette lue par le serveur (jamais l'adresse du diffuseur). */
function entreeRapatriee(p: PublicationApercu, maintenant?: Date | string): EntreeApercu {
  const type = p.mediaDiffuseur?.type === "video" ? "video" : "image";
  const vignette = p.mediaDiffuseur?.miniature ? adresseMiniature(p.id) : undefined;
  return {
    cle: `publication:${p.id}|${p.reseau}`,
    jour: cleJour(p.date),
    reseau: p.reseau as EntreeApercu["reseau"],
    type,
    etat: etatAffiche(p, maintenant),
    heure: heureDeParis(p.date),
    titre: p.texte.trim().slice(0, 70) || undefined,
    texte: p.texte,
    media: vignette ? { genre: "image", url: vignette } : undefined,
    vignette,
    chezDiffuseur: true,
    canalNom: p.canalNom || undefined,
    compteId: compteIdDe(p),
    brouillonRepris: p.statut === "brouillon" ? true : undefined,
  };
}

/**
 * L'état affiché d'une publication, le même sur téléphone, en semaine et en mois : l'envoi par Buffer d'abord (refusé, absent ou
 * échec = « à corriger » ; à vérifier ; en cours ; brouillon dans Buffer), puis le statut. Un essai garde son état « essai ».
 */
export function etatAffiche(p: Pick<PublicationApercu, "statut" | "via" | "etatEnvoi"> & Partial<Pick<PublicationApercu, "rapatrieeLe" | "retireeLe" | "videoId" | "visuelId" | "id" | "date" | "idExterne" | "canalId" | "envoiConnu">>, maintenant?: Date | string): string {
  if (p.via === "simulation") return "essai";
  // Ligne locale manuelle jamais partie, jour de Paris passé : « Manquée » (affichage seulement, `maintenant` fourni par le serveur).
  if (maintenant !== undefined && estManuelleManquee(p as Parameters<typeof estManuelleManquee>[0], maintenant)) return "manquee";
  const rapatriee = reprise(p);
  if (rapatriee && p.retireeLe) return "retire_diffuseur";
  const base = rapatriee && p.statut === "programmee" ? "programme_diffuseur" : (etatDepuisStatut(p.statut) ?? "inconnu");
  if (p.etatEnvoi === "refuse" || p.etatEnvoi === "absent" || p.statut === "echec") return "a_corriger";
  if (p.etatEnvoi === "a-verifier") return "a_verifier";
  if (p.etatEnvoi === "en-cours") return "en_cours";
  if ((p.via === "buffer" || rapatriee) && p.statut === "brouillon") return "brouillon_buffer";
  return base;
}

/** Le cadre du visuel en mots lisibles (« Format vertical (9:16) »). Un rapport inconnu est montré tel quel, jamais inventé. */
const NOMS_FORMAT_VISUEL: Readonly<Record<string, string>> = { "9:16": "Format vertical", "1:1": "Format carré", "4:5": "Format portrait", "16:9": "Format paysage", "2:3": "Format portrait épingle" };
export function libelleFormatVisuel(ratio: string): string {
  const r = ratio.trim();
  const nom = NOMS_FORMAT_VISUEL[r];
  return nom ? `${nom} (${r})` : `Format ${r}`;
}
