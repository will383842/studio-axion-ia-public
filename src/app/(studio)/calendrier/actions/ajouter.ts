"use server";

/**
 * Actions serveur du calendrier (L7-11) : ajout manuel à une date précise.
 * - Le créneau naît « propose » ; rien ne part avant validerEntree(), qui ne programme ni ne publie : aucun appel au diffuseur ici.
 * - Un ajout manuel n'est jamais bloqué : seule une erreur de format refuse. Le passé, une proximité ou un quota atteint avertissent et se confirment d'un clic.
 * - Idempotent : la clé du formulaire donne l'identifiant, un double clic ne crée qu'un créneau.
 */
import { revalidatePath } from "next/cache";
import type { IdReseau } from "@/domaine/types";
import { exigerSession } from "@/services/auth";
import { depots, essayer, maintenant, type Resultat } from "@/services/_commun";
import { changerStatut, creerCreneau, type CreneauPlan, type DepotsPlan } from "@/services/plan-editorial";
import { validerEntree as validerEntreeService } from "@/services/valider-entree";
import { publicationEditorialeAutorisee } from "@/services/zernio";
import { ajouterJoursParis, resoudreHeureParis } from "@/lib/horloge-paris";
import { compteCibleValide } from "../compte-cible";
import { reglesDuReseau, verifierEspacementParCompte, type PostPlanifie } from "@/domaine/cadence/verifier";
import { REGLAGES_CADENCE_DEFAUT } from "@/domaine/cadence/reglages";

/** Types de contenu acceptés (mêmes valeurs que TYPES_CONTENU, recopiées ici : ce fichier « use server » n'importe pas de composant). */
const TYPES_ACCEPTES = ["video", "carrousel", "infographie", "image"] as const;
type TypeSaisi = (typeof TYPES_ACCEPTES)[number];

export interface SaisieEntree {
  /** AAAA-MM-JJ (jour de Paris). */
  jour: string;
  /** HH:MM à Paris ; 09:00 par défaut. */
  heure?: string;
  compteCible: string;
  reseau: IdReseau;
  /** Une vidéo OU un visuel. */
  videoId?: string;
  visuelId?: string;
  /** Type de contenu choisi (Vidéo, Carrousel, Infographie, Image) ; écrit sur le créneau sous `typeContenu`. */
  type?: TypeSaisi;
  /** Texte et premier commentaire retenus par le fondateur (CAL-27) ; conservés sur l'entrée, jamais publiés d'ici. */
  textes?: Record<string, { texte: string; premierCommentaire: string }>;
  /** Clé stable du formulaire ouvert (idempotence). */
  cle: string;
  /** Vrai après le clic de confirmation d'un ajout dans le passé. */
  confirmerPasse?: boolean;
  /** Vrai après le clic de confirmation d'une proximité ou d'un quota atteint. */
  confirmerProximite?: boolean;
}

export type ResultatAjout =
  | { ok: true; donnees: CreneauPlan; avertissement?: string }
  | { ok: false; message: string; aConfirmer?: "passe" | "proximite" | "quota"; avertissement?: string };

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
function jourExiste(j: string): boolean {
  const [a, m, d] = j.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
const CLE = /^[A-Za-z0-9_-]{1,64}$/;

const FORMAT_PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** Instant ISO → jour et heure de Paris (jamais UTC). */
function enParis(instant: string): { jour: string; heure: string } {
  const p = Object.fromEntries(FORMAT_PARIS.formatToParts(new Date(instant)).map((x) => [x.type, x.value]));
  return { jour: `${p.year}-${p.month}-${p.day}`, heure: `${p.hour}:${p.minute}` };
}

/** Avertissement de proximité ou de quota pour le nouveau créneau (jour, veille et lendemain du compte). Ne bloque jamais. */
async function verifierVoisinage(saisie: SaisieEntree, instant: string): Promise<{ type: "proximite" | "quota"; message: string } | null> {
  const nouveau = enParis(instant);
  const fenetre = new Set([ajouterJoursParis(saisie.jour, -1), saisie.jour, ajouterJoursParis(saisie.jour, 1)]);
  // La cible porte le COMPTE : les règles d'écart et de quota sont celles du compte, pas celles du réseau.
  const posts: PostPlanifie[] = [{ id: "nouveau", reseau: saisie.reseau, ...nouveau, pilier: "nouveau", cible: saisie.compteCible }];
  for (const c of await depotsPlan().creneaux.lister()) {
    const inst = c.heuresParReseau[saisie.reseau];
    if (!inst) continue;
    // Un créneau archivé ou en échec n'occupe plus la place : pas d'avertissement.
    if (c.statut === "archive" || c.statut === "echec") continue;
    const p = enParis(inst);
    // Pilier distinct du nouveau : seules l'écart et le quota nous intéressent ici (pas la répétition pilier+cible).
    if (fenetre.has(p.jour)) posts.push({ id: c.id, reseau: saisie.reseau, ...p, pilier: c.id, cible: c.compteCible });
  }
  const constats = verifierEspacementParCompte(posts, REGLAGES_CADENCE_DEFAUT, reglesDuReseau(saisie.reseau)).filter((x) => x.posts.includes("nouveau"));
  const ecart = constats.find((x) => x.code === "ecart");
  if (ecart) return { type: "proximite", message: `${ecart.message} Confirmer pour l'ajouter quand même.` };
  const quota = constats.find((x) => x.code === "quota");
  if (quota) return { type: "quota", message: `${quota.message} Confirmer pour l'ajouter quand même.` };
  return null;
}

/** `typeContenu` n'est pas encore un champ de CreneauEditorial (voir la PR) : lu et écrit ici sans changer le type du domaine. */
type CreneauAvecType = CreneauPlan & { typeContenu?: TypeSaisi };

function depotsPlan(): DepotsPlan {
  const d = depots();
  return { creneaux: d.creneauxEditoriaux as DepotsPlan["creneaux"], journal: d.journalDecalages as unknown as DepotsPlan["journal"] };
}

export async function ajouterEntree(saisie: SaisieEntree): Promise<ResultatAjout> {
  await exigerSession();
  const heure = saisie.heure ?? "09:00";
  if (!JOUR.test(saisie.jour) || !jourExiste(saisie.jour)) return { ok: false, message: "Jour invalide (AAAA-MM-JJ attendu)." };
  if (!HEURE.test(heure)) return { ok: false, message: "Heure invalide (HH:MM attendu)." };
  if (!compteCibleValide(saisie.compteCible)) return { ok: false, message: "Compte cible invalide." };
  if (saisie.type !== undefined && !TYPES_ACCEPTES.includes(saisie.type)) return { ok: false, message: "Type de contenu invalide." };
  if (!CLE.test(saisie.cle ?? "")) return { ok: false, message: "Clé de formulaire invalide." };
  const { instant, avertissement } = resoudreHeureParis(saisie.jour, heure);
  try {
    const id = `manuel-${saisie.cle}`;
    const existant = await depotsPlan().creneaux.obtenir(id);
    if (existant) {
      const memeContenu =
        existant.jourVise === saisie.jour &&
        existant.compteCible === saisie.compteCible &&
        existant.heuresParReseau[saisie.reseau] === instant &&
        Object.keys(existant.heuresParReseau).length === 1 &&
        (existant.videoId ?? undefined) === (saisie.videoId || undefined) &&
        (existant.visuelId ?? undefined) === (saisie.visuelId || undefined) &&
        ((existant as CreneauAvecType).typeContenu ?? undefined) === (saisie.type ?? undefined);
      if (!memeContenu) return { ok: false, message: "Ce formulaire a déjà créé une entrée différente : rouvrez-le pour en ajouter une autre." };
      return { ok: true, donnees: existant, ...(avertissement ? { avertissement } : {}) };
    }
    if (Date.parse(instant) < Date.now() && !saisie.confirmerPasse) {
      return { ok: false, aConfirmer: "passe", avertissement: "Cette date est passée : confirmer pour l'ajouter quand même.", message: "Date dans le passé : à confirmer." };
    }
    if (!saisie.confirmerProximite) {
      const v = await verifierVoisinage(saisie, instant);
      if (v) return { ok: false, aConfirmer: v.type, avertissement: v.message, message: "Proximité ou quota : à confirmer." };
    }
    const c = await creerCreneau(depotsPlan(), {
      id,
      jourVise: saisie.jour,
      heuresParReseau: { [saisie.reseau]: instant },
      compteCible: saisie.compteCible,
      ...(saisie.videoId ? { videoId: saisie.videoId } : {}),
      ...(saisie.visuelId ? { visuelId: saisie.visuelId } : {}),
      ...(saisie.type ? { typeContenu: saisie.type } : {}),
      ...(saisie.textes?.[saisie.reseau]?.texte?.trim() ? { textes: { [saisie.reseau]: saisie.textes[saisie.reseau]! } } : {}),
    }, maintenant());
    // Le rafraîchissement est secondaire : l'écriture a eu lieu, un échec ici ne doit pas la faire passer pour ratée.
    try { revalidatePath("/calendrier"); } catch { /* muet */ }
    return { ok: true, donnees: c, ...(avertissement ? { avertissement } : {}) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Ajout impossible." };
  }
}

/** Geste du fondateur : « propose » → « valide ». Passe par le service unique de CAL-21 ; l'envoi n'est branché qu'en L5-02b (rien ne part d'ici). */
export async function validerEntree(id: string): Promise<Resultat<CreneauPlan>> {
  const session = await exigerSession();
  return essayer(async () => {
    const d = depotsPlan();
    const r = await validerEntreeService(
      {
        obtenir: (x) => d.creneaux.obtenir(x),
        enregistrer: (c) => d.creneaux.enregistrer(c),
        versAValider: async (x) => { await changerStatut(d, x, "a_valider", "studio", maintenant()); },
        reglagesOuverts: () => publicationEditorialeAutorisee(),
        controlerEpingle: async (x) => (await import("@/services/epingles/controle-epingle-depart")).controlerCreneauEpingle(x),
      },
      id,
      session.id,
      new Date(maintenant()),
    );
    if (!r.ok) throw new Error(r.message);
    return r.creneau;
  });
}
