"use server";
/**
 * Z3-E · écran d'envoi « À publier » selon l'outil : données d'appui (outil effectif, état, « Aussi sur ») et envoi par l'outil
 * choisi POUR UN CONTENU. Rien n'est modifié dans `publications.ts` : on n'appelle que ses fonctions exportées.
 * Le nom de l'outil vient du catalogue (libelles.ts), jamais d'un bouton. Aucune clé, aucun identifiant réel ici.
 */
import { outilDe, outilPour, type OutilPublication } from "@/domaine/outil-publication";
import type { IdReseau, Publication } from "@/domaine/types";
import { fournisseurParId } from "@/fournisseurs";
import type { Resultat } from "./_commun";
import { depots, ErreurStudio, essayer } from "./_commun";
import { vueAPublier } from "./a-publier";
import { exigerSession } from "./auth";
import { canauxEnregistres, lireModeBuffer, marquerEnvoiVerifie } from "./buffer";
import { envoyerReel, envoyerVisuel, obtenirKit, videoEnEssai, type ReseauVisuelEnvoi } from "./publications";
import { journaliserEnvoi } from "./journal-envoi";
import { origineDeLaVideo } from "./mode-budget";
import { lireRoutage } from "./routage-publication";
import { envoiZernioAutorise, publicationEditorialeAutorisee } from "./zernio";
import { traduireSelectionVersZernio } from "./zernio-cibles";

export type EtatComplement = "aucun" | "brouillon" | "programmee" | "publiee" | "echec";

/** Ce que l'écran d'envoi sait d'une ligne (vidéo + réseau), en plus de `LigneAPublier`. */
export interface ComplementLigne {
  outil: OutilPublication;
  etat: EtatComplement;
  /** Date prévue de l'envoi (programmée ou brouillon). */
  dateEnvoi?: string;
  /** Création de la publication (âge du brouillon). */
  creeLe?: string;
  /** Moment de l'échec, et sa cause en une phrase. */
  echecLe?: string;
  cause?: string;
  lien?: string;
  /** Identifiant de la publication dont l'envoi est « à vérifier » : l'écran propose alors « Marquer comme vérifié ». */
  aVerifierId?: string;
  /** Le réseau est en mode brouillon (essais) : il reçoit d'abord un brouillon. */
  essai: boolean;
  /** Buffer reste un choix possible pour ce contenu (masqué quand le réseau est configuré sans Buffer). */
  bufferDisponible: boolean;
  /** Réseau à plusieurs comptes : l'état de chaque compte déjà envoyé (par identifiant de compte). Absent : un seul compte. */
  parCompte?: Record<string, EtatComplement>;
  /** Les mêmes contenus sur les autres réseaux. */
  aussiSur: { reseau: IdReseau; nom: string }[];
}

function etatDe(p: Publication | undefined): EtatComplement {
  if (!p || p.via === "simulation") return "aucun";
  if (p.etatEnvoi === "refuse" || p.etatEnvoi === "absent" || p.statut === "echec") return "echec";
  if (p.statut === "publiee") return "publiee";
  if (p.statut === "programmee") return "programmee";
  return "brouillon";
}

function bufferRelie(): boolean {
  try {
    return fournisseurParId("publication", "buffer").mode !== "simulation";
  } catch {
    return false;
  }
}

/** Les compléments de toutes les lignes de la page, par clé de ligne. Aucun appel à un outil externe. */
export async function complementsAPublier(): Promise<Record<string, ComplementLigne>> {
  await exigerSession();
  const vue = await vueAPublier();
  const routage = await lireRoutage();
  const modeBuffer = await lireModeBuffer();
  const relie = bufferRelie();
  const sortie: Record<string, ComplementLigne> = {};
  for (const l of vue.lignes) {
    const pubs = (await depots().publications.lister((p) => p.videoId === l.videoId && p.reseau === l.reseau)).sort((a, b) => b.creeLe.localeCompare(a.creeLe));
    const derniere = pubs[0];
    const outil = (derniere && outilDe(derniere)) || outilPour(routage, l.reseau);
    // Par compte : le dernier envoi de CHAQUE compte. Un envoi sur le 1er compte ne passe pas le réseau entier en « programmée ».
    const choix = l.compte.choix ?? [];
    const parCompte: Record<string, EtatComplement> = {};
    for (const p of [...pubs].reverse()) if (p.canalId && p.via !== "simulation") parCompte[p.canalId] = etatDe(p);
    const sansCompte = pubs.some((p) => !p.canalId && p.via !== "simulation");
    const tousPris = !choix.length || sansCompte || choix.every((c) => parCompte[c.id] !== undefined);
    const etatReseau = etatDe(derniere);
    const etat: EtatComplement = tousPris || etatReseau === "echec" ? etatReseau : "aucun";
    sortie[l.cle] = {
      ...(choix.length ? { parCompte } : {}),
      outil,
      etat,
      ...(derniere && etat !== "aucun" ? { dateEnvoi: derniere.date, creeLe: derniere.creeLe } : {}),
      ...(etat === "echec" && derniere ? { echecLe: derniere.modifieLe, ...(derniere.erreur ? { cause: derniere.erreur } : {}) } : {}),
      ...(derniere?.etatEnvoi === "a-verifier" ? { aVerifierId: derniere.id } : {}),
      ...(etat === "publiee" && derniere?.urlPubliee ? { lien: derniere.urlPubliee } : {}),
      essai: outil === "zernio" || modeBuffer === "brouillon",
      bufferDisponible: relie && outilPour(routage, l.reseau) === "buffer",
      aussiSur: vue.lignes.filter((x) => x.videoId === l.videoId && x.reseau !== l.reseau).map((x) => ({ reseau: x.reseau, nom: x.reseauNom })),
    };
  }
  return sortie;
}

function refuserOutil(): Resultat<never> {
  return { ok: false, message: "Cet outil n'est pas disponible pour cet envoi : rien n'est parti.", code: "OUTIL_REFUSE" };
}

/** STU-APUB-LECT : une commande de l'usine ne part jamais d'ici ; son envoi suit le calendrier. */
function refuserOrigineUsine(): Resultat<never> {
  return { ok: false, message: "Cette commande ne s'envoie pas depuis cette liste : rien n'est parti.", code: "ORIGINE_USINE" };
}

export interface OptionsEnvoiParOutil {
  outil: OutilPublication;
  comptes?: string[];
  premierCommentaire?: string;
  /** TikTok : la case cochée à CET envoi, jamais mémorisée. */
  accordTiktok?: boolean;
  contenuIA?: boolean;
}

/**
 * Envoi d'un réseau par l'outil de CE CONTENU. Buffer ne peut plus envoyer (L0-13a) : refus `OUTIL_REFUSE`. Zernio : gardes (session, vidéo
 * prête, ni exemple ni essai) puis `envoyerReel("zernio", …)` ; le serveur refuse TikTok sans accord et une date passée.
 */
export async function envoyerParOutilAction(videoId: string, reseau: IdReseau, dateIso: string, options: OptionsEnvoiParOutil): Promise<Resultat<{ nombre: number; problemes: string[] }>> {
  await exigerSession();
  // L0-13a : Buffer ne peut plus envoyer, quel que soit le routage. Seul « zernio » ou l'absence d'outil passe ; tout autre cas
  // (« buffer », casse, espaces, vide, null, valeur inconnue) : refus avant tout effet (rien écrit, aucun appel, aucun journal d'envoi).
  const demande: unknown = options?.outil;
  if (demande !== undefined && demande !== "zernio") return refuserOutil();
  // STU-APUB-LECT : le geste manuel de la liste « À publier » est refusé pour une commande d'ORIGINE USINE, avant toute lecture de réglage
  // et tout appel d'envoi. Cette action n'est appelée que par cette liste : le calendrier (envoyerVisuelAction, promotion) a son propre chemin.
  if ((await origineDeLaVideo(videoId)) === "usine") return refuserOrigineUsine();
  const nbChoisis = options.comptes?.length ?? 0;
  const journal = { action: "envoyerParOutilAction", outil: options.outil, reseau, contenuId: videoId };
  const r = await essayer(async () => {
    // « Tout arrêter » (ancien réglage fermé) garde son chemin et son message d'avant (refus du fournisseur, ligne « refusé ») ;
    // le nouveau refus ne vise que « ancien ouvert, calendrier pas encore ouvert ».
    if ((await envoiZernioAutorise()) && !(await publicationEditorialeAutorisee())) throw new ErreurStudio("ENVOI_CALENDRIER_FERME", "L'envoi du calendrier est fermé (réglage à ouvrir, publication éditoriale comprise) : rien n'est parti.");
    const kit = await obtenirKit(videoId);
    if (!kit) throw new ErreurStudio("PAS_PRETE", "La vidéo n'est pas prête.");
    if (!kit.publiable) throw new ErreurStudio("AVANT_DE_PUBLIER", "Cochez d'abord « J'ai regardé la vidéo, tout est en règle ».");
    const video = await depots().videos.obtenir(videoId);
    if (video?.estDemo) throw new ErreurStudio("VIDEO_EXEMPLE", "C'est une vidéo d'exemple : elle ne part pas sur vos réseaux.");
    if (video && (await videoEnEssai(video))) throw new ErreurStudio("VIDEO_ESSAI", "C'est une vidéo d'essai : elle ne part pas sur vos réseaux.");
    let service;
    try {
      service = fournisseurParId("publication", "zernio");
    } catch {
      throw new ErreurStudio("OUTIL_NON_RELIE", "L'outil de publication n'est pas relié : l'envoi est refusé.");
    }
    // Les comptes que l'écran envoie sont soit déjà ceux de Zernio (liste des comptes Zernio) : passés tels quels, soit ceux de Buffer : traduits en comptes Zernio par le nom.
    const traduits = options.comptes ? await traduireSelectionVersZernio(service, reseau, options.comptes, (await canauxEnregistres())?.canaux ?? []) : undefined;
    const r = await envoyerReel("zernio", service, kit, [reseau], dateIso, traduits ? { [reseau]: traduits } : {}, { [reseau]: options.premierCommentaire ?? "" }, true, {
      ...(reseau === "tiktok" ? { consentementTiktok: options.accordTiktok === true } : {}),
      ...(options.contenuIA !== undefined ? { contenuIA: options.contenuIA } : {}),
    });
    return { nombre: r.publications.length, problemes: (r.problemes ?? []).map((p) => p.message) };
  });
  // Trace sans texte ni compte (voir journal-envoi.ts) : le code du refus, ou « OK » si quelque chose est parti.
  journaliserEnvoi(r.ok ? { ...journal, code: r.donnees.nombre > 0 ? "OK" : "AUCUN_ENVOI", nbComptes: r.donnees.nombre, ...(demande === "zernio" ? { brouillon: true } : {}) } : { ...journal, code: r.code ?? "ERREUR", nbComptes: nbChoisis });
  return r;
}

/** « Marquer comme vérifié » : l'opérateur a regardé dans l'outil. N'écrit que dans le studio (voir `marquerEnvoiVerifie`). */
export async function marquerEnvoiVerifieAction(publicationId: string): Promise<Resultat<{ ok: true }>> {
  await exigerSession();
  return essayer(async () => {
    await marquerEnvoiVerifie(publicationId);
    return { ok: true as const };
  });
}

export interface OptionsEnvoiVisuelAction {
  /** Seul le texte alternatif de chaque page vient de l'écran ; la date, le compte, le texte et la validation viennent du créneau stocké. */
  textesAlternatifs?: string[];
}

/**
 * L5-02 · envoi d'un visuel (carrousel, infographie) depuis un créneau du calendrier : toujours en brouillon chez Zernio, derrière le
 * réglage SÉPARÉ de L7-08 (éteint par défaut : rien ne part). Le créneau est relu en base par `envoyerVisuel` ; anti-double envoi
 * et gardes y sont aussi. Aucune réponse automatique.
 */
export async function envoyerVisuelAction(creneauId: string, reseau: ReseauVisuelEnvoi, options: OptionsEnvoiVisuelAction = {}): Promise<Resultat<{ deja: boolean; publicationId: string }>> {
  await exigerSession();
  const journal = { action: "envoyerVisuelAction", outil: "zernio" as const, reseau, contenuId: creneauId };
  const r = await essayer(async () => {
    let service;
    try {
      service = fournisseurParId("publication", "zernio");
    } catch {
      throw new ErreurStudio("OUTIL_NON_RELIE", "L'outil de publication n'est pas relié : l'envoi est refusé.");
    }
    const e = await envoyerVisuel(service, creneauId, reseau, { textesAlternatifs: options.textesAlternatifs });
    return { deja: e.deja, publicationId: e.publication.id };
  });
  // Trace sans texte ni compte : « DEJA_ENVOYE » (rien n'est reparti) se distingue de « OK » (un brouillon est parti).
  journaliserEnvoi(r.ok ? { ...journal, code: r.donnees.deja ? "DEJA_ENVOYE" : "OK", nbComptes: r.donnees.deja ? 0 : 1, ...(r.donnees.deja ? {} : { brouillon: true }) } : { ...journal, code: r.code ?? "ERREUR", nbComptes: 0 });
  return r;
}
