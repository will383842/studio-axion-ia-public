/**
 * ACCROCHES de la chaîne face caméra (X-02) : des emplacements où brancher une étape sans réécrire `chaine.ts`. Une
 * étape s'écrit dans son propre fichier, puis se branche ici par une ligne d'import et une ligne dans `ACCROCHES`.
 * Toutes les listes vides, ou des accroches dont le réglage est éteint : la chaîne est inchangée.
 *
 * La chaîne est rappelée à chaque tour de la boucle de fond : une accroche est rappelée tant que la condition de son
 * emplacement est vraie (et peut l'être de nouveau après une relecture ou une retouche). Elle DOIT être sans effet la
 * seconde fois (marque dans l'état, travail déjà soumis…). Elle reçoit l'état du tour et peut le modifier ; tout champ
 * ajouté à `EtatChaine` reste facultatif. Une erreur levée remonte telle quelle, comme celle d'une étape de la chaîne.
 */
import { resumeCoupes } from "@/briques/coupes";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { gardesSiTropCourt, motifArret, PHRASES_ARRET, priseEntiere } from "./arret-clair";
import type { ContexteChaine, DependancesChaine, EtatChaine } from "./chaine";
import { bilanDeLaChaine } from "./controle-fin";
import { texteMonteDesGardes } from "./retouche";

export type NomAccroche = "apresMiseEnTexte" | "apresCoupes" | "apresSon" | "apresImage" | "apresCadrage" | "apresHabillage" | "avantControle";

export interface ContexteAccroche {
  etat: EtatChaine;
  /** La commande avec ses entrées EFFECTIVES (celles que la chaîne utilise à ce moment). */
  commande: CommandeFabrication;
  deps: DependancesChaine;
  ctx: ContexteChaine;
}

/** `attendre` : la chaîne rend l'état tout de suite, non fini ; les étapes suivantes reprennent au tour suivant. */
export type Accroche = (x: ContexteAccroche) => Promise<"continuer" | "attendre">;

export const ACCROCHES: Record<NomAccroche, readonly Accroche[]> = {
  /** La transcription est terminée ou ratée ; avant les coupes. */
  apresMiseEnTexte: [arretSiRienDit],
  /** Les coupes sont posées ; avant le monteur. */
  apresCoupes: [resteAssez],
  /** Le son est terminé. */
  apresSon: [],
  /** L'image est prête et les plans posés ; avant le cadrage. */
  apresImage: [],
  /** Le cadrage est terminé ; avant le calage des mots. */
  apresCadrage: [],
  /** L'habillage est réglé (fait, abandonné, ou non branché) ; avant les autres formats. */
  apresHabillage: [],
  /** L'habillage et les autres formats sont réglés ; juste avant la relecture. */
  avantControle: [controleDeFin],
};

/** B-06 : `facecam.arretClair`, éteint par défaut. Absent ou en erreur : comportement d'avant. */
export async function arretClairAllume(deps: DependancesChaine): Promise<boolean> {
  try {
    return (await deps.arretClair?.()) === true;
  } catch {
    return false;
  }
}

/** Tours d'attente (au plus) quand la mise en texte a réussi mais que ses mots ne se lisent pas. */
const ATTENTE_TEXTE_TOURS = 6;

const SAUT_COUPES = "Les coupes";

/** Les mots de la mise en texte réussie ; `null` : le fichier existe mais ne se lit pas ; `undefined` : rien à lire. */
async function motsLus(resultat: Record<string, unknown> | undefined, deps: DependancesChaine): Promise<MotHorodate[] | null | undefined> {
  const r = resultat as { mots?: MotHorodate[]; transcriptionCle?: string } | undefined;
  if (Array.isArray(r?.mots)) return r.mots;
  if (!r?.transcriptionCle || !deps.lireJsonGz) return undefined;
  const lu = (await deps.lireJsonGz(r.transcriptionCle).catch(() => null)) as { mots?: MotHorodate[] } | null;
  return Array.isArray(lu?.mots) ? lu.mots : null;
}

/**
 * B-06 : sans parole écrite, le montage s'arrête clairement au lieu de livrer la prise brute. « Livrer sans montage »
 * (`sansMontage`) reprend le chemin d'avant ; la vidéo le dit.
 */
async function arretSiRienDit({ etat, commande, deps }: ContexteAccroche): Promise<"continuer" | "attendre"> {
  const transcription = etat.travaux.transcrire;
  if (etat.sansMontage) {
    if (transcription?.statut === "termine" && !etat.sauts.some((s) => s.brique === SAUT_COUPES)) etat.sauts.push({ brique: SAUT_COUPES, message: "Vidéo livrée sans montage, à votre demande." });
    return "continuer";
  }
  if (etat.coupes || !transcription || !(await arretClairAllume(deps))) return "continuer";
  const mots = transcription.statut === "termine" ? await motsLus(transcription.resultat, deps) : [];
  if (mots === undefined) return "continuer";
  // Import de TYPES seulement depuis `chaine.ts` (elle importe ce fichier) : la durée de la prise est relue ici.
  const prise = commande.prises?.find((p) => p.partie === "version") ?? commande.prises?.[0];
  // Cette accroche n'est appelée sur un échec que s'il est définitif : le dernier refus a pu être noté « réessayable ».
  const definitive = transcription.erreur ? { ...transcription, erreur: { ...transcription.erreur, reessayable: false } } : transcription;
  let motif = motifArret({ transcription: definitive, mots, dureeSec: Number(transcription.resultat?.dureeSec) || prise?.dureeSec || 0 });
  if (mots === null) {
    const tours = (etat.attentePiste?.texte ?? 0) + 1;
    etat.attentePiste = { ...etat.attentePiste, texte: tours };
    if (tours <= ATTENTE_TEXTE_TOURS) return "attendre";
    motif = "mise-en-texte";
  }
  delete etat.attentePiste?.texte;
  if (!motif) return "continuer";
  etat.echec = { brique: "transcrire", message: PHRASES_ARRET[motif], motif, reessayable: true };
  return "attendre";
}

/** B-06 : des coupes qui ne laissent presque rien sont abandonnées ; « sans montage » garde la prise entière. */
async function resteAssez({ etat, deps }: ContexteAccroche): Promise<"continuer"> {
  const coupes = etat.coupes;
  // Après le monteur (retouche comprise), les coupes demandées à la main font foi : son et plans les suivent déjà.
  if (!coupes || etat.monteur) return "continuer";
  const remplacement = etat.sansMontage ? priseEntiere(coupes.dureeSourceSec) : (await arretClairAllume(deps)) ? gardesSiTropCourt(coupes) : null;
  if (!remplacement) return "continuer";
  Object.assign(coupes, remplacement);
  coupes.resume = resumeCoupes({ coupes: coupes.liste, dureeSourceSec: coupes.dureeSourceSec });
  if (coupes.mode === "texte") coupes.texteMonte = texteMonteDesGardes(coupes, coupes.gardes);
  if (!etat.sansMontage && !etat.sauts.some((s) => s.brique === SAUT_COUPES)) etat.sauts.push({ brique: SAUT_COUPES, message: "Il restait moins de 5 secondes après les coupes : votre prise est gardée entière." });
  return "continuer";
}

/**
 * A-13 : contrôle de fin, réglage `facecam.controleCommun` éteint par défaut. Recalculé à chaque passage ; un réglage
 * ou un calcul en erreur ne retient jamais la vidéo (pas de bilan, les coches d'avant).
 */
async function controleDeFin({ etat, commande, deps }: ContexteAccroche): Promise<"continuer"> {
  try {
    if ((await deps.controleCommun?.()) === true) etat.controleFin = bilanDeLaChaine(etat, { sousTitresDemandes: commande.briques["sous-titres"] !== false });
  } catch (e) {
    console.warn("[facecam] contrôle de fin impossible :", e instanceof Error ? e.message : e);
  }
  return "continuer";
}

/** Exécute les accroches d'un emplacement dans l'ordre ; s'arrête à la première qui rend `attendre`. */
export async function passerAccroches(nom: NomAccroche, contexte: ContexteAccroche): Promise<"continuer" | "attendre"> {
  for (const accroche of ACCROCHES[nom]) if ((await accroche(contexte)) === "attendre") return "attendre";
  return "continuer";
}

/** Étapes facultatives permises pour la vidéo : toutes, aujourd'hui (X-16 remplira ce choix). */
export function etapesOptionnellesPermises(): { decor: boolean; effetsRealistes: boolean; logoRecolore: boolean } {
  return { decor: true, effetsRealistes: true, logoRecolore: true };
}
