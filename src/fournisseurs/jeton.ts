/**
 * JETON DE CALCUL (X-07b) : un seul gros calcul à la fois sur le serveur, les autres attendent leur tour.
 * Aucun import de service ni de données : le bail et le réglage sont injectés par `brancherJeton`.
 * Sans porte, réglage éteint, illisible ou base muette : les enveloppes font exactement l'appel d'origine.
 * La file est en mémoire du processus ; le bail (à durée limitée) est la seule vérité partagée.
 */
import type { DemandeFacecam, EtatTravailFacecam, FournisseurFacecam, RouteFacecam } from "./facecam/client";
import type { DemandeRendu, ErreurFournisseur, EtatRendu, ServiceRendu } from "./types";

export interface PorteJeton {
  actif(): Promise<boolean>;
  prendre(titulaire: string): Promise<boolean>;
  rendre(titulaire: string): Promise<void>;
  maintenant(): number;
}
/** 0 court, 1 passe image, 2 première étape d'une vidéo. */
export type RangJeton = 0 | 1 | 2;
export interface EnAttente {
  id: string;
  rang: RangJeton;
  depuis: number;
  vuLe: number;
}
export interface AttenteJeton {
  depuis: string;
  rang: number;
  raison: "autre-calcul";
}

/** Au-delà, l'ancienneté passe avant le rang : personne n'attend pour toujours. */
const ATTENTE_PRIORITAIRE_MS = 60 * 60_000;
/** Une demande que personne ne lit plus sort de la file. */
const ABANDON_MS = 2 * 60_000;
/** Arrêt non confirmé : redemandé au plus une fois par ce délai, et le bail gardé au plus `ARRET_MAX_MS`. */
const REDEMANDE_MS = 30_000;
const ARRET_MAX_MS = 60 * 60_000;
/** Rendu dont l'envoi échoue depuis ce délai : il ne garde plus le bail et laisse passer les autres, ce même délai. */
const RENDU_MUET_MAX_MS = 15 * 60_000;

const vivante = (e: EnAttente, maintenant: number) => maintenant - e.vuLe <= ABANDON_MS;

export function choisirSuivant(file: readonly EnAttente[], maintenant: number): string | null {
  const vieux = (e: EnAttente) => maintenant - e.depuis >= ATTENTE_PRIORITAIRE_MS;
  const ordre = file
    .filter((e) => vivante(e, maintenant))
    .sort((a, b) => Number(vieux(b)) - Number(vieux(a)) || (vieux(a) ? 0 : a.rang - b.rang) || a.depuis - b.depuis);
  return ordre[0]?.id ?? null;
}

/** `incertain` : un envoi est resté sans réponse, le conteneur a pu l'accepter. */
type Entree = EnAttente & { incertain?: boolean } & ({ demandeFacecam: DemandeFacecam; route: RouteFacecam } | { demandeRendu: DemandeRendu });
interface Memoire {
  porte: PorteJeton | null;
  file: Map<string, Entree>;
  titulaires: Set<string>;
  /** Calculs partis sans jeton (quelques secondes) : leur suivi ne le prend jamais. */
  courts: Set<string>;
  /** Envois en cours vers le studio-aligneur ; `arret` : « Arrêter » est arrivé avant la réponse. */
  envois: Map<string, { arret: boolean }>;
  /** Arrêts demandés et non confirmés. */
  arrets: Map<string, { depuis: number; demande: number; annuler: () => Promise<boolean>; enCours?: Promise<void> }>;
  /** Rendus dont l'envoi reste sans réponse : depuis quand, et dernier envoi raté. */
  muets: Map<string, { depuis: number; essai: number }>;
}

const cle = Symbol.for("studio-axion-ia.jeton-calcul");
type AvecJeton = typeof globalThis & { [cle]?: Memoire };
const neuve = (porte: PorteJeton | null): Memoire => ({ porte, file: new Map(), titulaires: new Set(), courts: new Set(), envois: new Map(), arrets: new Map(), muets: new Map() });
const memoire = (): Memoire => ((globalThis as AvecJeton)[cle] ??= neuve(null));

/** Un second branchement ne remplace que la porte : la file est gardée. `null` débranche tout. */
export function brancherJeton(p: PorteJeton | null): void {
  if (p) memoire().porte = p;
  else (globalThis as AvecJeton)[cle] = neuve(null);
}

export function fileEnAttente(): { id: string; depuis: string }[] {
  return [...memoire().file.values()].map((e) => ({ id: e.id, depuis: new Date(e.depuis).toISOString() }));
}

const journal = () => console.warn("Calcul : jeton illisible, le travail part sans attendre.");

async function allume(): Promise<boolean> {
  const { porte } = memoire();
  if (!porte) return false;
  try {
    return await porte.actif();
  } catch {
    journal();
    return false;
  }
}

async function rendre(id: string): Promise<void> {
  const m = memoire();
  m.titulaires.delete(id);
  m.arrets.delete(id);
  // Base muette : le bail expirera seul.
  await m.porte?.rendre(id).catch(() => undefined);
}

/** Prolonge le bail d'un calcul que le conteneur dit vivant (y compris après un redémarrage du studio). */
async function prolonger(id: string): Promise<void> {
  const m = memoire();
  if (m.courts.has(id)) return;
  try {
    if (await m.porte!.prendre(id)) m.titulaires.add(id);
  } catch {
    // Base muette : le bail tient jusqu'à son expiration.
  }
}

/** Redemande les arrêts non confirmés avant que quiconque prenne le jeton : le bail reste au calcul peut-être vivant. */
async function redemanderArrets(sauf: string): Promise<void> {
  const m = memoire();
  const maintenant = m.porte!.maintenant();
  await Promise.all(
    [...m.arrets]
      .filter(([id]) => id !== sauf && !m.envois.has(id))
      .map(
        ([id, a]) =>
          (a.enCours ??= (async () => {
            if (maintenant - a.depuis >= ARRET_MAX_MS) return rendre(id);
            if (maintenant - a.demande < REDEMANDE_MS) return;
            a.demande = maintenant;
            await prolonger(id);
            // Un arrêt plus récent, ou un nouvel envoi, a pu remplacer celui-ci : sa réponse ne vaut plus.
            if ((await a.annuler().catch(() => false)) && m.arrets.get(id) === a) await rendre(id);
          })().finally(() => (a.enCours = undefined))),
      ),
  );
}

/** Écarté après un envoi raté d'un rendu muet depuis longtemps ; il reprend son tour au bout du même délai. */
const renduEcarte = (id: string, maintenant: number) => {
  const muet = memoire().muets.get(id);
  return !!muet && muet.essai - muet.depuis >= RENDU_MUET_MAX_MS && maintenant - muet.essai < RENDU_MUET_MAX_MS;
};

/** Inscrit (ou relit) une demande dans la file, puis dit si c'est son tour. */
async function accorder(entree: Entree): Promise<"oui" | "non" | "panne"> {
  const m = memoire();
  const porte = m.porte!;
  await redemanderArrets(entree.id);
  // Son propre arrêt redemandé est encore en route : sa réponse d'abord, sinon elle viserait le nouveau calcul.
  await m.arrets.get(entree.id)?.enCours;
  const maintenant = porte.maintenant();
  for (const e of m.file.values()) if (!vivante(e, maintenant)) m.file.delete(e.id);
  const ancienne = m.file.get(entree.id);
  m.file.set(entree.id, { ...entree, depuis: ancienne?.depuis ?? maintenant, vuLe: maintenant, incertain: ancienne?.incertain });
  // Un rendu que le service ne prend pas passe un moment après tous les autres.
  const vivantes = [...m.file.values()];
  const autres = vivantes.filter((e) => !renduEcarte(e.id, maintenant));
  if (!m.titulaires.has(entree.id) && choisirSuivant(autres.length ? autres : vivantes, maintenant) !== entree.id) return "non";
  try {
    return (await porte.prendre(entree.id)) ? "oui" : "non";
  } catch {
    journal();
    m.file.delete(entree.id);
    return "panne";
  }
}

const nouvelle = (id: string, rang: RangJeton) => ({ id, rang, depuis: 0, vuLe: 0 });

function rangFacecam(route: RouteFacecam, demande: DemandeFacecam): RangJeton | null {
  if (route === "son") return 0;
  // B-16 : la réécoute d'une vidéo presque finie ne passe pas derrière les nouvelles.
  if (route === "transcrire" && demande.parametres?.reecoute === true) return 0;
  if (route !== "image") return 2;
  const etape = demande.parametres?.etape ?? "passe";
  return etape === "cadrage" ? 0 : etape === "passe" ? 1 : null;
}

export function facecamAvecJeton(f: FournisseurFacecam): FournisseurFacecam {
  const enFile = <R extends RouteFacecam>(id: string): EtatTravailFacecam<R> => {
    const e = memoire().file.get(id);
    return e ? { statut: "en_file", attente: { depuis: new Date(e.depuis).toISOString(), rang: e.rang, raison: "autre-calcul" } } : { statut: "en_file" };
  };

  /** Arrête le calcul ; le bail n'est rendu que si le conteneur confirme qu'il ne tourne plus. */
  async function arreter(route: RouteFacecam, id: string): Promise<boolean> {
    const confirme = f.annuler ? (await f.annuler(route, id)) !== false : false;
    const m = memoire();
    if (confirme && (m.titulaires.has(id) || (await allume()))) await rendre(id);
    else if (confirme) m.arrets.delete(id);
    else {
      m.titulaires.add(id);
      const maintenant = m.porte?.maintenant() ?? 0;
      if (f.annuler) m.arrets.set(id, { depuis: m.arrets.get(id)?.depuis ?? maintenant, demande: maintenant, annuler: async () => (await f.annuler!(route, id)) !== false });
    }
    return confirme;
  }

  /** Envoi sans jeton. Accepté, le calcul est neuf : l'arrêt resté en attente ne le vise pas. */
  async function direct<R extends RouteFacecam>(route: R, demande: DemandeFacecam): Promise<EtatTravailFacecam<R>> {
    const r = await f.soumettre<R>(route, demande);
    if (r.statut !== "echec") memoire().arrets.delete(demande.idTravail);
    return r;
  }

  async function partir<R extends RouteFacecam>(route: R, demande: DemandeFacecam, envoi: { arret: boolean }): Promise<EtatTravailFacecam<R>> {
    const id = demande.idTravail;
    const r = await f.soumettre<R>(route, { ...demande, parametres: { ...demande.parametres, mesurerCalcul: true } });
    const muet = r.statut === "echec" && !!r.erreur.injoignable;
    if (envoi.arret) {
      memoire().file.delete(id);
      if (r.statut === "echec" && !muet) await rendre(id);
      else await arreter(route, id);
      return r;
    }
    // Conteneur muet : la demande reste dans la file. Il a pu l'accepter avant de se taire : on demande l'arrêt, et
    // sans confirmation le bail reste à ce travail, sinon deux calculs tourneraient.
    if (muet) {
      const entree = memoire().file.get(id);
      if (entree) entree.incertain = true;
      await arreter(route, id);
      return r;
    }
    memoire().file.delete(id);
    if (r.statut === "echec") await rendre(id);
    else {
      memoire().arrets.delete(id);
      memoire().titulaires.add(id);
    }
    return r;
  }

  async function essayer<R extends RouteFacecam>(route: R, demande: DemandeFacecam, rang: RangJeton, envoi: { arret: boolean }): Promise<EtatTravailFacecam<R>> {
    const id = demande.idTravail;
    if (envoi.arret) return enFile<R>(id);
    const tour = await accorder({ ...nouvelle(id, rang), route, demandeFacecam: demande });
    if (envoi.arret) {
      // Arrêté pendant la prise du jeton : rien ne part.
      memoire().file.delete(id);
      if (tour === "oui") await rendre(id);
      return enFile<R>(id);
    }
    if (tour === "non") return enFile<R>(id);
    if (tour === "oui") return partir<R>(route, demande, envoi);
    const r = await direct<R>(route, demande);
    if (envoi.arret) await f.annuler?.(route, id);
    return r;
  }

  /** Marque l'envoi en cours : un seul à la fois par travail, et « Arrêter » l'attend. */
  async function envoyer<T>(id: string, pendant: (envoi: { arret: boolean }) => Promise<T>): Promise<T> {
    const envoi = { arret: false };
    memoire().envois.set(id, envoi);
    try {
      return await pendant(envoi);
    } finally {
      if (memoire().envois.get(id) === envoi) memoire().envois.delete(id);
    }
  }

  return {
    id: f.id,
    mode: f.mode,
    async soumettre(route, demande) {
      const m = memoire();
      const id = demande.idTravail;
      const rang = rangFacecam(route, demande);
      // Réglage éteint : un second envoi simultané part comme aujourd'hui.
      if (m.envois.has(id) && (await allume())) return enFile(id);
      // Calcul court : aucun jeton, rien à marquer (« Arrêter » va droit au conteneur).
      if (rang === null) {
        if (await allume()) m.courts.add(id);
        else m.file.delete(id);
        return direct(route, demande);
      }
      return envoyer(id, async (envoi) => {
        if (!(await allume())) {
          m.file.delete(id);
          return direct(route, demande);
        }
        return essayer(route, demande, rang, envoi);
      });
    },
    async suivre(route, id) {
      const actif = await allume();
      const attente = memoire().file.get(id);
      if (attente && "demandeFacecam" in attente) {
        if (memoire().envois.has(id)) return enFile(id);
        if (actif) return envoyer(id, (envoi) => essayer(route, attente.demandeFacecam, attente.rang, envoi));
        memoire().file.delete(id);
        return direct(route, attente.demandeFacecam);
      }
      const r = await f.suivre(route, id);
      const m = memoire();
      const titulaire = m.titulaires.has(id);
      if (r.statut === "termine" || (r.statut === "echec" && !r.erreur.injoignable)) {
        m.courts.delete(id);
        if (actif || titulaire) await rendre(id);
      } else if (actif && (r.statut !== "echec" || titulaire)) await prolonger(id);
      return r;
    },
    async annuler(route, id) {
      const envoi = memoire().envois.get(id);
      if (envoi && (await allume())) {
        // Envoi en cours : le conteneur ne connaît pas encore ce travail. L'arrêt suivra sa réponse.
        envoi.arret = true;
        memoire().file.delete(id);
        return false;
      }
      // Jamais parti : rien à arrêter dans le conteneur. Envoi resté sans réponse : il l'a peut-être reçu.
      const attente = memoire().file.get(id);
      memoire().file.delete(id);
      if (attente && !attente.incertain) return true;
      if (!(await allume()) && !memoire().titulaires.has(id)) return f.annuler?.(route, id);
      return arreter(route, id);
    },
  };
}

/** Forme d'une `ErreurRendu`, sans importer le client (il importe ce fichier). */
const erreurDe = (e: unknown) => (e as { erreur?: ErreurFournisseur } | null)?.erreur;

export function renduAvecJeton(s: ServiceRendu): ServiceRendu {
  async function partir(demande: DemandeRendu): Promise<void> {
    try {
      await s.soumettre(demande);
    } catch (e) {
      // Panne passagère : la réponse a pu se perdre après l'acceptation. Le bail reste à ce rendu.
      const erreur = erreurDe(e);
      const m = memoire();
      const id = demande.idRendu;
      if (erreur && !erreur.reessayable) {
        m.muets.delete(id);
        await rendre(id);
      } else {
        const maintenant = m.porte!.maintenant();
        const depuis = m.muets.get(id)?.depuis ?? maintenant;
        m.muets.set(id, { depuis, essai: maintenant });
        // Service en panne : le bail n'est pas gardé indéfiniment.
        if (maintenant - depuis >= RENDU_MUET_MAX_MS) await rendre(id);
        else m.titulaires.add(id);
      }
      throw e;
    }
    memoire().muets.delete(demande.idRendu);
    memoire().file.delete(demande.idRendu);
    memoire().titulaires.add(demande.idRendu);
  }
  const position = (id: string) => [...memoire().file.keys()].indexOf(id) + 1;

  /** Un rendu en attente n'est JAMAIS « inconnu » : la garde le compterait comme une panne. */
  async function relancer(demande: DemandeRendu, actif: boolean): Promise<EtatRendu> {
    const id = demande.idRendu;
    let tour: "oui" | "non" | "panne" = "panne";
    if (actif) tour = await accorder({ ...nouvelle(id, 0), demandeRendu: demande });
    if (tour === "non") return { statut: "en_file", rang: position(id) };
    try {
      if (tour === "oui") await partir(demande);
      else {
        await s.soumettre(demande);
        memoire().file.delete(id);
      }
    } catch (e) {
      const erreur = erreurDe(e);
      // Panne passagère : la demande reste dans la file, l'appelant la voit comme toute lecture ratée.
      if (!erreur || erreur.reessayable) throw e;
      memoire().file.delete(id);
      return { statut: "echec", erreur };
    }
    return { statut: "en_file", rang: 0 };
  }

  return {
    async soumettre(demande) {
      const id = demande.idRendu;
      const m = memoire();
      if (!(await allume())) {
        m.file.delete(id);
        return s.soumettre(demande);
      }
      if (demande.file !== "longue") {
        m.courts.add(id);
        return s.soumettre(demande);
      }
      const tour = await accorder({ ...nouvelle(id, 0), demandeRendu: demande });
      if (tour === "panne") return s.soumettre(demande);
      if (tour === "oui") {
        try {
          await partir(demande);
        } catch (e) {
          memoire().file.delete(id);
          throw e;
        }
      }
      return { idRendu: id };
    },
    async etat(id) {
      const actif = await allume();
      const attente = memoire().file.get(id);
      if (attente && "demandeRendu" in attente) return relancer(attente.demandeRendu, actif);
      const e = await s.etat(id);
      const m = memoire();
      if (e.statut !== "inconnu") m.muets.delete(id);
      if (e.statut === "en_cours" || e.statut === "en_file") {
        if (actif) await prolonger(id);
      } else {
        m.courts.delete(id);
        if (actif || m.titulaires.has(id)) await rendre(id);
      }
      return e;
    },
  };
}
