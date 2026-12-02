/**
 * Déplacer une publication LOCALE programmée (ligne « manuel / programmee » du Studio, pas encore confiée au diffuseur).
 *
 * Ces lignes naissent de `programmerVisuel` (`pub_envoi:<visuel>:<réseau>:v<n>`) et le tour d'envoi ne les a pas encore
 * transformées en post chez le diffuseur : changer leur date est un changement LOCAL, sans aucun appel réseau.
 * Règles :
 *  - seule une publication encore locale se déplace : jamais une ligne d'un outil (Zernio, ancien Buffer), jamais une
 *    rapatriée, jamais une ligne qui porte un indice d'envoi (en cours, à vérifier, partie, identifiant chez le diffuseur) ;
 *  - le jour d'origine ne doit pas être passé, le nouveau jour doit être lisible et à venir (jour de Paris) ;
 *  - l'heure de Paris est conservée et la date ISO (UTC) est recalculée, heure d'été comme heure d'hiver ;
 *  - un rejeu de la même clé de formulaire ne déplace rien de plus ;
 *  - si le visuel a un créneau éditorial (`cre_<visuel>`, `heuresParReseau[réseau]`), c'est LUI que le tour d'envoi lit : le
 *    déplacement est délégué à `deplacerProgrammation` (même règles, `decalages` + 1) pour que créneau et carte portent la même date ;
 *    impossible à déléguer proprement (créneau partagé avec un autre réseau, refus du créneau) = refus, rien n'est écrit.
 * Tout est injecté : aucun dépôt réel, aucun fournisseur importé, aucun appel réseau.
 */
import { occupeBuffer } from "@/domaine/buffer";
import type { LotEcritures } from "@/domaine/depots";
import type { IdReseau, Publication } from "@/domaine/types";
import { cleJour, heure as heureDeParis } from "@/lib/dates";
import { instantParis } from "@/lib/horloge-paris";
import type { DemandeDeplacement, ResultatDeplacement } from "@/services/deplacer-programmation";
import type { CreneauPlan } from "@/services/plan-editorial";

export interface DepsDeplacerPublicationLocale {
  publication(id: string): Promise<Publication | null>;
  /** Les publications du même visuel et du même réseau : la ligne visée comprise (un envoi déjà fait occupe la source). */
  publicationsDeSource(visuelId: string, reseau: IdReseau): Promise<Publication[]>;
  appliquer(lot: LotEcritures): Promise<void>;
  /** Marques d'idempotence (même dépôt que les autres états du calendrier, préfixe propre). */
  etats: { lire(cle: string): Promise<string | undefined>; noter(cle: string, valeur: string): Promise<void> };
  maintenant(): Date;
  /** Les créneaux éditoriaux de ce visuel (absent = aucun créneau : la carte seule porte la date). */
  creneauxDuVisuel?(visuelId: string): Promise<CreneauPlan[]>;
  /** Le geste « Décaler » du créneau (`deplacerProgrammation`), appelé sans réécrire ses règles. */
  deplacerCreneau?(demande: DemandeDeplacement): Promise<ResultatDeplacement>;
}

export interface DemandeDeplacementLocale {
  publicationId: string;
  /** Réseau lu dans la clé de la fiche : il doit être celui de la publication. */
  reseau: IdReseau;
  /** AAAA-MM-JJ (jour de Paris) ; l'heure de Paris est gardée. */
  nouveauJour: string;
  /** Clé stable du formulaire ouvert : un rejeu de la même clé ne refait rien. */
  cle: string;
}

export type ResultatDeplacementLocale =
  | { ok: true; etat: "deplace" | "deja-fait" | "inchange"; message: string; publicationId: string }
  | { ok: false; etat: "refuse"; message: string };

/** Un code d'erreur pour l'écran. */
export const CODES_DEPLACEMENT_LOCAL = { refuse: "DEPLACEMENT_LOCAL_REFUSE" } as const;

export const PHRASES_DEPLACEMENT_LOCAL = {
  introuvable: "Cette publication est introuvable. Rechargez la page.",
  reseauDifferent: "Cette publication n'est pas prévue pour ce réseau. Rien n'a été changé.",
  nonProgrammee: "Seule une publication programmée et pas encore partie se déplace d'ici.",
  dejaChezDiffuseur: "Cette publication est déjà chez le diffuseur : elle ne se déplace pas d'ici.",
  enCours: "Un envoi est en cours pour cette publication : elle ne se déplace pas d'ici tant qu'il n'est pas fini.",
  aVerifier: "Le Studio ne sait pas si cette publication est déjà partie : elle ne se déplace pas d'ici.",
  originePassee: "La date de cette publication est déjà passée : elle ne se déplace plus d'ici.",
  heureIllisible: "L'heure de cette publication est illisible : elle ne se déplace pas d'ici.",
  jourIllisible: "Ce jour est illisible : choisissez une date à venir.",
  jourPasse: "Ce jour est passé : choisissez une date à venir.",
  echecEcriture: "Le Studio n'a pas pu enregistrer le changement. Rien n'a été changé : réessayez dans un instant.",
  creneauPartage: "Cette publication fait partie d'un créneau partagé avec d'autres réseaux : elle ne se déplace pas seule d'ici. Rien n'a été changé : utilisez « Décaler ».",
  creneauNonDeplacable: "Le Studio ne peut pas déplacer le créneau de cette publication d'ici. Rien n'a été changé : utilisez « Décaler ».",
  creneauEcartCarte: "Le créneau a été déplacé, mais la carte n'a pas pu être mise à jour. Rechargez la page, puis utilisez « Décaler » si besoin.",
  dateInchangee: "La publication est déjà à cette date : rien n'a été changé.",
  dejaFait: "Cette demande est déjà faite : rien n'a été changé de plus.",
  deplace: (jour: string): string => `Déplacée au ${jour}. Rien n'est encore parti : seul le calendrier du Studio change (la publication n'a aucun créneau d'envoi).`,
} as const;

const JOUR = /^\d{4}-\d{2}-\d{2}$/;

/** AAAA-MM-JJ qui existe vraiment. */
function jourExiste(jour: string): boolean {
  if (typeof jour !== "string" || !JOUR.test(jour)) return false;
  const [a, m, d] = jour.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** « 14/11 ». */
const jourCourt = (jour: string): string => `${jour.slice(8, 10)}/${jour.slice(5, 7)}`;

const refus = (message: string): ResultatDeplacementLocale => ({ ok: false, etat: "refuse", message });

/**
 * Un indice dit-il que cette ligne a déjà quitté le Studio ? (outil, rapatriement, envoi commencé, identifiant ou adresse
 * chez le diffuseur, état d'envoi autre qu'« absent »). `absent` : l'outil n'a rien reçu, la ligne reste locale.
 */
function indiceEnvoi(p: Publication): "diffuseur" | "en-cours" | "a-verifier" | null {
  if (p.via === "zernio" || p.via === "buffer" || p.rapatrieeLe) return "diffuseur";
  if (p.idExterne || p.urlPubliee || p.dateExterne || p.envoiCommenceLe) return "diffuseur";
  if (p.etatEnvoi === "en-cours") return "en-cours";
  if (p.etatEnvoi === "a-verifier") return "a-verifier";
  // « envoye » ou « refuse » : la ligne a déjà été confiée à un outil, elle ne se déplace plus depuis le Studio.
  if (p.etatEnvoi && p.etatEnvoi !== "absent") return "diffuseur";
  return null;
}

/**
 * Rejeu : la marque porte la date écrite par la demande. Elle ne vaut que tant que la publication est encore à cette date
 * (une autre demande, puis celle-ci de nouveau, reste une nouvelle demande).
 */
async function dejaFait(d: DepsDeplacerPublicationLocale, p: Publication, cleFait: string): Promise<boolean> {
  const marque = await d.etats.lire(cleFait);
  return marque !== undefined && marque === p.date;
}

async function noterFait(d: DepsDeplacerPublicationLocale, cleFait: string, date: string): Promise<void> {
  try {
    await d.etats.noter(cleFait, date);
  } catch {
    /* le rejeu est une aide : l'écriture principale a eu lieu */
  }
}

export async function deplacerPublicationLocale(d: DepsDeplacerPublicationLocale, demande: DemandeDeplacementLocale): Promise<ResultatDeplacementLocale> {
  const id = typeof demande?.publicationId === "string" ? demande.publicationId : "";
  if (!id) return refus(PHRASES_DEPLACEMENT_LOCAL.introuvable);
  const p = await d.publication(id);
  if (!p) return refus(PHRASES_DEPLACEMENT_LOCAL.introuvable);
  if (p.reseau !== demande.reseau) return refus(PHRASES_DEPLACEMENT_LOCAL.reseauDifferent);

  const cleFait = `deplacement-local-fait:${p.id}:${demande.cle}`;
  if (typeof demande.cle === "string" && demande.cle && (await dejaFait(d, p, cleFait))) {
    return { ok: true, etat: "deja-fait", message: PHRASES_DEPLACEMENT_LOCAL.dejaFait, publicationId: p.id };
  }

  if (p.statut !== "programmee") return refus(PHRASES_DEPLACEMENT_LOCAL.nonProgrammee);
  const indice = indiceEnvoi(p);
  if (indice === "en-cours") return refus(PHRASES_DEPLACEMENT_LOCAL.enCours);
  if (indice === "a-verifier") return refus(PHRASES_DEPLACEMENT_LOCAL.aVerifier);
  if (indice === "diffuseur") return refus(PHRASES_DEPLACEMENT_LOCAL.dejaChezDiffuseur);
  // Une ligne locale est née d'un visuel ; une vidéo garde son propre chemin (elle ne se déplace pas d'ici).
  if (!p.visuelId || p.videoId) return refus(PHRASES_DEPLACEMENT_LOCAL.nonProgrammee);
  // Un envoi du même visuel et du même réseau occupe déjà la source (ligne Zernio/Buffer, quelle que soit la date) :
  // la ligne locale est un doublon, elle ne se déplace pas dans le dos du post réel.
  const autres = (await d.publicationsDeSource(p.visuelId, p.reseau)).filter((x) => x.id !== p.id);
  if (autres.some(occupeBuffer)) return refus(PHRASES_DEPLACEMENT_LOCAL.dejaChezDiffuseur);

  const maintenant = d.maintenant();
  const aujourdhui = cleJour(maintenant);
  const dateMs = Date.parse(p.date);
  if (!Number.isFinite(dateMs)) return refus(PHRASES_DEPLACEMENT_LOCAL.heureIllisible);
  if (cleJour(p.date) < aujourdhui) return refus(PHRASES_DEPLACEMENT_LOCAL.originePassee);

  const nouveauJour = demande.nouveauJour;
  if (!jourExiste(nouveauJour)) return refus(PHRASES_DEPLACEMENT_LOCAL.jourIllisible);
  if (nouveauJour < aujourdhui) return refus(PHRASES_DEPLACEMENT_LOCAL.jourPasse);

  // L'heure de Paris est gardée ; `instantParis` recalcule l'instant UTC (heure d'été ou d'hiver).
  const heure = heureDeParis(p.date);
  const nouvelleDate = instantParis(nouveauJour, heure);
  if (!Number.isFinite(Date.parse(nouvelleDate))) return refus(PHRASES_DEPLACEMENT_LOCAL.heureIllisible);
  if (nouvelleDate === p.date) return { ok: true, etat: "inchange", message: PHRASES_DEPLACEMENT_LOCAL.dateInchangee, publicationId: p.id };

  // Le tour d'envoi lit le CRÉNEAU, jamais la date de la carte : s'il existe, c'est lui qui se déplace (même règles que « Décaler »).
  let message = PHRASES_DEPLACEMENT_LOCAL.deplace(jourCourt(nouveauJour));
  let dateCarte = nouvelleDate;
  const creneaux = d.creneauxDuVisuel ? await d.creneauxDuVisuel(p.visuelId) : [];
  const creneau = creneaux.find((c) => typeof c.heuresParReseau?.[p.reseau as keyof typeof c.heuresParReseau] === "string");
  if (creneau) {
    const autresReseaux = Object.entries(creneau.heuresParReseau ?? {}).some(([r, h]) => r !== p.reseau && typeof h === "string");
    if (autresReseaux) return refus(PHRASES_DEPLACEMENT_LOCAL.creneauPartage);
    if (!d.deplacerCreneau) return refus(PHRASES_DEPLACEMENT_LOCAL.creneauNonDeplacable);
    const r = await d.deplacerCreneau({ creneauId: creneau.id, nouveauJour, cle: demande.cle });
    if (!r.ok) return refus(r.message);
    message = r.message;
    const apres = (await d.creneauxDuVisuel!(p.visuelId)).find((c) => c.id === creneau.id);
    const heureCreneau = apres?.heuresParReseau?.[p.reseau as keyof typeof apres.heuresParReseau];
    if (typeof heureCreneau === "string" && Number.isFinite(Date.parse(heureCreneau))) dateCarte = heureCreneau;
  }

  const le = maintenant.toISOString();
  try {
    const deplacee: Publication = { ...p, date: dateCarte, modifieLe: le };
    await d.appliquer({ supprimer: [], enregistrer: [{ collection: "publications", entite: deplacee }] });
  } catch {
    return refus(creneau ? PHRASES_DEPLACEMENT_LOCAL.creneauEcartCarte : PHRASES_DEPLACEMENT_LOCAL.echecEcriture);
  }
  await noterFait(d, cleFait, dateCarte);
  return { ok: true, etat: "deplace", message, publicationId: p.id };
}

/** Préfixe des marques d'idempotence, propre à ce geste (aucun état partagé avec le tour d'envoi). */
export const PREFIXE_MARQUES_DEPLACEMENT_LOCAL = "deplacement-publication-locale:";

/** Câblage serveur : dépôts réels, chargés à l'appel. Aucun fournisseur, aucun appel réseau. */
export async function depsDeplacerPublicationLocaleServeur(): Promise<DepsDeplacerPublicationLocale> {
  const { depots, maintenant } = await import("@/services/_commun");
  const { appliquerLot } = await import("@/donnees/memoire");
  const d = depots();
  return {
    publication: (id) => d.publications.obtenir(id),
    publicationsDeSource: (visuelId, reseau) => d.publications.lister((p) => p.visuelId === visuelId && p.reseau === reseau),
    appliquer: appliquerLot,
    etats: {
      async lire(cle) {
        const v = (await d.parametres.obtenir(PREFIXE_MARQUES_DEPLACEMENT_LOCAL + cle))?.valeur;
        return typeof v === "string" ? v : undefined;
      },
      async noter(cle, valeur) {
        const id = PREFIXE_MARQUES_DEPLACEMENT_LOCAL + cle;
        const existant = await d.parametres.obtenir(id);
        const m = maintenant();
        await d.parametres.enregistrer({ id, valeur, creeLe: existant?.creeLe ?? m, modifieLe: m });
      },
    },
    maintenant: () => new Date(maintenant()),
    creneauxDuVisuel: async (visuelId) => ((await d.creneauxEditoriaux.lister((c) => c.visuelId === visuelId)) as CreneauPlan[]),
    deplacerCreneau: async (demande) => (await import("@/services/deplacer-programmation")).deplacerProgrammationServeur(demande),
  };
}

export const deplacerPublicationLocaleServeur = async (demande: DemandeDeplacementLocale): Promise<ResultatDeplacementLocale> =>
  deplacerPublicationLocale(await depsDeplacerPublicationLocaleServeur(), demande);
