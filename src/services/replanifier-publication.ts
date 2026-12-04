/**
 * REPLANIFIER UNE PUBLICATION (ADR-0017) : changer la date ET l'heure d'une publication, un seul réseau, aussi chez Zernio.
 *
 * Déroulé : rejeu (marque `replanification:<id>:<clé>`) → lecture → chemin (`cheminDe`) → instant visé (`instantVise`, Paris) →
 * contrôle (`controlerDate`) → selon le chemin :
 *  - `local` : un seul lot local (publication ; si un créneau est relié, son heure du réseau et l'envoi de ce réseau, dans le même lot) ;
 *  - `zernio-programme` : `zernio.replanifier` (GET avant, PUT { scheduledFor }, GET après) ; SEULEMENT si Zernio a pris la date, un seul lot local ;
 *  - `zernio-brouillon` : aucun appel (la promotion relira la date du journal d'envoi), même lot local.
 * Échec, refus, conflit, réponse ambiguë ou exception chez Zernio : AUCUNE écriture dans le Studio, message clair.
 * Zernio a changé mais l'écriture locale échoue : une seconde tentative, puis marque « à vérifier » et cloche (la synchro remettra le Studio à la date de Zernio).
 * Tout est injecté : aucun fournisseur importé ici, aucun appel réseau dans les tests.
 */
import type { LotEcritures } from "@/domaine/depots";
import type { EnvoiPlanifie } from "@/domaine/envoi-planifie";
import type { IdReseau, Publication } from "@/domaine/types";
import { cheminDe, controlerDate, instantVise, phraseRefusZernio, phraseSucces, PHRASES_REPLANIFICATION as P, type RefusReplanification } from "@/domaine/calendrier/replanification";
import { cleJour } from "@/lib/dates";
import type { ClientZernio } from "@/fournisseurs/publication/zernio-client";
import type { CreneauPlan } from "@/services/plan-editorial";

export interface DemandeReplanification {
  publicationId: string;
  reseau: IdReseau;
  /** AAAA-MM-JJ, jour de Paris. */
  jour: string;
  /** HH:MM, heure de Paris. */
  heure: string;
  /** Clé stable du formulaire : `/^[A-Za-z0-9_-]{1,64}$/`. Un rejeu ne refait rien. */
  cleFormulaire: string;
}

export type ResultatReplanification =
  | { ok: true; etat: "replanifie" | "deja-fait" | "inchange"; message: string; publicationId: string; date: string }
  | { ok: false; etat: "refuse" | "conflit" | "a-verifier"; message: string; ecritures?: boolean };

export interface DepsReplanification {
  publication(id: string): Promise<Publication | null>;
  /** L'envoi planifié de la publication, retrouvé par sa clé du diffuseur (`p.cleEnvoi`). */
  envoiDeLaPublication(p: Publication): Promise<EnvoiPlanifie | null>;
  creneau(id: string): Promise<CreneauPlan | null>;
  /** Chemin local seulement : les créneaux de cette source (visuel ou vidéo). Absent = aucun créneau. */
  creneauxDeSource?(source: { visuelId?: string; videoId?: string }): Promise<CreneauPlan[]>;
  /** Chemin local seulement : les envois d'un créneau. Absent = aucun. */
  envoisDuCreneau?(creneauId: string): Promise<EnvoiPlanifie[]>;
  /** `null` = changement de date chez Zernio indisponible : le chemin Zernio est refusé. */
  zernio: Pick<ClientZernio, "replanifier"> | null;
  appliquer(lot: LotEcritures): Promise<void>;
  etats: { lire(cle: string): Promise<string | undefined>; noter(cle: string, valeur: string): Promise<void> };
  /** Cloche seulement. */
  notifier(n: { titre: string; message: string; lien: string }): Promise<void>;
  maintenant(): Date;
}

/** Une replanification en vol : la marque vaut tant qu'elle date de moins de ce délai (lue par la synchro, Lot 8). */
export const DELAI_EN_VOL_MS = 10 * 60 * 1000;
export const cleMarqueEnVol = (publicationId: string): string => `replanification-en-vol:${publicationId}`;
const cleMarqueFait = (publicationId: string, cle: string): string => `replanification:${publicationId}:${cle}`;
const cleMarqueAVerifier = (publicationId: string): string => `replanification-a-verifier:${publicationId}`;

const CLE_FORMULAIRE = /^[A-Za-z0-9_-]{1,64}$/;

const refus = (message: string): ResultatReplanification => ({ ok: false, etat: "refuse", message });
const sansPoint = (t: string): string => t.trim().replace(/[.\s]+$/, "");

/** Plus petit jour de Paris des heures d'un créneau (le jour visé du créneau). */
function jourVise(heures: Partial<Record<string, string | undefined>>, repli: string): string {
  const jours = Object.values(heures).filter((h): h is string => typeof h === "string" && Number.isFinite(Date.parse(h))).map((h) => cleJour(h));
  return jours.length ? jours.sort()[0] : repli;
}

/** Le créneau relié à une carte locale : même règle que `creneauDeLaCarte` (candidats vivants, heure du réseau, sinon le seul candidat). */
async function creneauDeLaCarteLocale(d: Pick<DepsReplanification, "creneauxDeSource">, p: Publication): Promise<CreneauPlan | null> {
  if (!d.creneauxDeSource) return null;
  const candidats = (await d.creneauxDeSource({ visuelId: p.visuelId, videoId: p.videoId })).filter(
    (c) => (c.statut === "programme" || c.statut === "valide") && !c.retireLe && typeof (c.heuresParReseau as Record<string, string | undefined>)?.[p.reseau] === "string",
  );
  const heureDu = (c: CreneauPlan): string | undefined => (c.heuresParReseau as Record<string, string | undefined>)[p.reseau];
  const memeDate = candidats.filter((c) => heureDu(c) === p.date);
  if (memeDate.length === 1) return memeDate[0];
  if (memeDate.length === 0 && candidats.length === 1) return candidats[0];
  return null;
}

/** Le lot local : publication, envoi de ce réseau, créneau (heure de ce réseau seulement, jour visé recalculé). */
export async function construireLot(d: Pick<DepsReplanification, "envoiDeLaPublication" | "creneau" | "creneauxDeSource" | "envoisDuCreneau" | "maintenant">, p: Publication, chemin: "local" | "zernio-programme" | "zernio-brouillon", iso: string, jour: string, heure: string): Promise<LotEcritures> {
  const le = d.maintenant().toISOString();
  const enregistrer: LotEcritures["enregistrer"] = [];
  const { dateExterne: _retiree, ...reste } = p;
  void _retiree;
  // Format du Studio (`instantParis`) : millisecondes écrites, car les cartes se relient à leur créneau par égalité de texte.
  const local = new Date(iso).toISOString();
  enregistrer.push({ collection: "publications", entite: { ...reste, date: local, modifieLe: le } as Publication });

  let creneau: CreneauPlan | null = null;
  let envois: EnvoiPlanifie[] = [];
  if (chemin === "local") {
    creneau = await creneauDeLaCarteLocale(d, p);
    if (creneau && d.envoisDuCreneau) envois = (await d.envoisDuCreneau(creneau.id)).filter((e) => e.reseau === (p.reseau as string) && e.statut !== "annule" && e.statut !== "envoye");
  } else {
    const envoi = await d.envoiDeLaPublication(p);
    if (envoi) {
      envois = [envoi];
      if (envoi.creneauId) creneau = await d.creneau(envoi.creneauId);
    }
  }
  for (const e of envois) enregistrer.push({ collection: "envoisPlanifies", entite: { ...e, jour, heure, modifieLe: le } as EnvoiPlanifie });
  if (creneau && typeof (creneau.heuresParReseau as Record<string, string | undefined>)?.[p.reseau] === "string") {
    const heures = { ...creneau.heuresParReseau, [p.reseau]: local };
    enregistrer.push({ collection: "creneauxEditoriaux", entite: { ...creneau, heuresParReseau: heures, jourVise: jourVise(heures, creneau.jourVise), modifieLe: le } as CreneauPlan });
  }
  return { supprimer: [], enregistrer };
}

/** Vide la marque « en vol » : seulement quand rien n'a été envoyé chez Zernio (refus ou conflit avant tout PUT). */
async function viderMarqueEnVol(d: DepsReplanification, publicationId: string): Promise<void> {
  await noterSansEchec(d, cleMarqueEnVol(publicationId), "");
}

/** Un incident de lecture ou d'écriture des marques ne bloque jamais le geste principal. */
async function noterSansEchec(d: DepsReplanification, cle: string, valeur: string): Promise<void> {
  try {
    await d.etats.noter(cle, valeur);
  } catch {
    /* aide seulement */
  }
}

type ErreurClassee = "envoi-coupe" | "a-verifier" | "introuvable" | "acces" | "debit" | "doublon" | "injoignable";
function classerErreur(e: unknown): ErreurClassee {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "envoi-coupe") return "envoi-coupe";
  // Réponse perdue, lecture exigée, limite incertaine, erreur inconnue : le Studio ne sait pas ce que Zernio a pris.
  if (code === "a-verifier" || code === "lecture-requise" || code === "limite-incertaine" || code === "") return "a-verifier";
  // Refus avant l'envoi : rien n'est parti, mais la cause est distincte.
  if (code === "introuvable") return "introuvable";
  if (code === "acces") return "acces";
  if (code === "debit") return "debit";
  if (code === "doublon" || code === "conflit-idempotence") return "doublon";
  // Service muet (5xx en lecture, réponse illisible…).
  return "injoignable";
}

/** Phrases propres à chaque cause de refus avant l'envoi (rien n'a été changé dans le Studio). */
const PHRASES_REFUS: Record<Exclude<ErreurClassee, "envoi-coupe" | "a-verifier" | "injoignable">, string> = {
  introuvable: "Cette publication n'existe plus chez Zernio. Rien n'a été changé dans le Studio.",
  acces: "Zernio refuse l'accès : vérifiez la connexion à Zernio dans les Réglages. Rien n'a été changé dans le Studio.",
  debit: "Zernio demande d'attendre, réessayez dans une minute. Rien n'a été changé dans le Studio.",
  doublon: "Zernio signale un doublon de cette publication. Rien n'a été changé dans le Studio : relisez la publication.",
};

export async function replanifierPublication(d: DepsReplanification, demande: DemandeReplanification): Promise<ResultatReplanification> {
  const id = typeof demande?.publicationId === "string" ? demande.publicationId : "";
  if (!id) return refus(P.introuvable);
  const cle = typeof demande.cleFormulaire === "string" ? demande.cleFormulaire : "";
  if (!CLE_FORMULAIRE.test(cle)) return refus(P["a-change"]);

  const p = await d.publication(id);
  if (!p) return refus(P.introuvable);
  if (p.reseau !== demande.reseau) return refus(P["reseau-different"]);

  // Rejeu : la marque porte l'instant visé ; elle ne vaut que tant que la publication est encore à cet instant.
  const marque = await d.etats.lire(cleMarqueFait(p.id, cle));
  if (marque !== undefined && marque === p.date) return { ok: true, etat: "deja-fait", message: P["deja-fait"], publicationId: p.id, date: p.date };

  const chemin = cheminDe(p);
  if (chemin !== "local" && chemin !== "zernio-programme" && chemin !== "zernio-brouillon") return refus(P[chemin as RefusReplanification]);

  const vise = instantVise(demande.jour, demande.heure);
  if (!vise.ok) return refus(P[vise.refus]);
  const controle = controlerDate(vise.iso, p.date, d.maintenant());
  if (controle === "inchangee") return { ok: true, etat: "inchange", message: P.inchangee, publicationId: p.id, date: p.date };
  if (controle) return refus(P[controle]);
  const iso = vise.iso; // pour Zernio : à la seconde, avec Z
  const local = new Date(iso).toISOString(); // pour le Studio : même format que `instantParis`

  if (chemin === "zernio-programme") {
    if (!d.zernio) return refus(P["zernio-absent"]);
    if (!p.idExterne || !p.cleEnvoi) return refus(P["a-verifier"]);
    // Marque « en vol » : la synchro ne ramène pas la date de Zernio pendant que le Studio la change.
    await noterSansEchec(d, cleMarqueEnVol(p.id), d.maintenant().toISOString());
    let r: Awaited<ReturnType<ClientZernioReplanifier["replanifier"]>>;
    try {
      r = await d.zernio.replanifier({ postId: p.idExterne, cleJournal: p.cleEnvoi, dateAttendue: p.dateExterne ?? p.date, scheduledFor: iso });
    } catch (e) {
      const classe = classerErreur(e);
      if (classe === "envoi-coupe" || classe === "injoignable") {
        await viderMarqueEnVol(d, p.id); // refus avant tout PUT : rien n'est parti chez Zernio
        return refus(classe === "envoi-coupe" ? P["envoi-coupe"] : P["zernio-injoignable"]);
      }
      if (classe !== "a-verifier") {
        await viderMarqueEnVol(d, p.id); // refus avant tout PUT : rien n'est parti chez Zernio
        return refus(PHRASES_REFUS[classe]);
      }
      return { ok: false, etat: "a-verifier", message: P["zernio-a-verifier"], ecritures: false };
    }
    if (r.etat === "refuse") {
      await viderMarqueEnVol(d, p.id); // refus avant tout PUT
      return refus(phraseRefusZernio(sansPoint(r.raison)));
    }
    if (r.etat === "conflit") {
      await viderMarqueEnVol(d, p.id); // conflit constaté à la lecture, avant tout PUT
      return { ok: false, etat: "conflit", message: P.conflit, ecritures: false };
    }
    if (r.etat === "a-verifier") return { ok: false, etat: "a-verifier", message: P["zernio-a-verifier"], ecritures: false };
    // « replanifie » ou « deja-fait » : Zernio porte la date, le Studio suit. La marque en vol N'est PAS vidée : elle expire
    // d'elle-même (10 min), pour qu'un post Zernio lu avant par la synchro ne ramène pas l'ancienne date.
    return ecrireApresZernio(d, p, chemin, iso, demande, cle);
  }

  // Local ou brouillon : rien chez Zernio. Écriture conditionnelle : la publication ne doit pas avoir changé depuis la lecture.
  const fraiche = await d.publication(id);
  if (!fraiche || fraiche.modifieLe !== p.modifieLe || fraiche.date !== p.date) return refus(P["a-change"]);
  try {
    await d.appliquer(await construireLot(d, p, chemin, iso, demande.jour, demande.heure));
  } catch {
    return refus(P["ecriture-locale"]);
  }
  await noterSansEchec(d, cleMarqueFait(p.id, cle), local);
  return { ok: true, etat: "replanifie", message: phraseSucces(demande.jour, demande.heure, false), publicationId: p.id, date: local };
}

type ClientZernioReplanifier = Pick<ClientZernio, "replanifier">;

/** Zernio a pris la date : un lot local, une seconde tentative sur une lecture fraîche, puis « à vérifier » et cloche. */
async function ecrireApresZernio(d: DepsReplanification, p: Publication, chemin: "zernio-programme", iso: string, demande: DemandeReplanification, cle: string): Promise<ResultatReplanification> {
  let base = p;
  for (let essai = 1; essai <= 2; essai++) {
    try {
      await d.appliquer(await construireLot(d, base, chemin, iso, demande.jour, demande.heure));
      const local = new Date(iso).toISOString();
      await noterSansEchec(d, cleMarqueFait(p.id, cle), local);
      return { ok: true, etat: "replanifie", message: phraseSucces(demande.jour, demande.heure, true), publicationId: p.id, date: local };
    } catch {
      try {
        base = (await d.publication(p.id)) ?? base;
      } catch {
        /* on retente avec la lecture d'avant */
      }
    }
  }
  await noterSansEchec(d, cleMarqueAVerifier(p.id), d.maintenant().toISOString());
  try {
    await d.notifier({ titre: "Calendrier : date à vérifier", message: P.ecriture, lien: "/calendrier" });
  } catch {
    /* la marque reste */
  }
  return { ok: false, etat: "a-verifier", message: P.ecriture, ecritures: false };
}

/** Préfixe des marques, propre à ce geste. */
export const PREFIXE_MARQUES_REPLANIFICATION = "replanification-publication:";

/** Câblage serveur : dépôts réels, chargés à l'appel. Le client Zernio n'est construit qu'au premier appel Zernio. */
export async function depsReplanificationServeur(): Promise<DepsReplanification> {
  const { depots, maintenant } = await import("@/services/_commun");
  const { appliquerLot } = await import("@/donnees/memoire");
  const d = depots();
  return {
    publication: (id) => d.publications.obtenir(id),
    envoiDeLaPublication: async (p) => (typeof p.cleEnvoi === "string" ? ((await d.envoisPlanifies.lister((e) => e.cleDiffuseur === p.cleEnvoi))[0] ?? null) : null),
    creneau: async (id) => ((await d.creneauxEditoriaux.obtenir(id)) as CreneauPlan | null) ?? null,
    creneauxDeSource: async (s) => (await d.creneauxEditoriaux.lister((c) => (s.visuelId ? c.visuelId === s.visuelId && !c.videoId : !!s.videoId && c.videoId === s.videoId))) as CreneauPlan[],
    envoisDuCreneau: (creneauId) => d.envoisPlanifies.lister((e) => e.creneauId === creneauId),
    zernio: {
      async replanifier(demande) {
        const z = await import("@/services/zernio");
        return z.clientZernio().replanifier(demande);
      },
    },
    appliquer: appliquerLot,
    etats: {
      async lire(cle) {
        const v = (await d.parametres.obtenir(PREFIXE_MARQUES_REPLANIFICATION + cle))?.valeur;
        return typeof v === "string" ? v : undefined;
      },
      async noter(cle, valeur) {
        const id = PREFIXE_MARQUES_REPLANIFICATION + cle;
        const existant = await d.parametres.obtenir(id);
        const m = maintenant();
        await d.parametres.enregistrer({ id, valeur, creeLe: existant?.creeLe ?? m, modifieLe: m });
      },
    },
    notifier: async (n) => {
      const { creerNotification } = await import("@/services/notifications");
      await creerNotification({ type: "echec", titre: n.titre, message: n.message, lien: n.lien }, { cloche: true });
    },
    maintenant: () => new Date(maintenant()),
  };
}

export const replanifierPublicationServeur = async (demande: DemandeReplanification): Promise<ResultatReplanification> =>
  replanifierPublication(await depsReplanificationServeur(), demande);
