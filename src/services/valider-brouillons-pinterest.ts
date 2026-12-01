/**
 * Validation des brouillons Pinterest du calendrier (PARTIE 1 : service seul). PUR et INJECTÉ : aucun import de dépôt
 * réel, aucun appel réseau, aucun fournisseur, aucun écran, aucune action serveur.
 *
 * Une Publication Pinterest encore « brouillon » ne part pas chez le diffuseur : elle s'affiche « Brouillon » dans
 * `/calendrier` et rien ne la valide. Ce service lit les brouillons des prochains jours (jour de Paris) et les passe à
 * « programmee » SEULEMENT si la légende est non vide, si l'image (le visuel) est présente et si l'heure n'est pas
 * passée. Une seule « Formation IA à <ville> » et une seule photo du fondateur sont validées par jour ; les autres
 * restent brouillon.
 *
 * Transition : une Publication n'a pas de table de transitions. Elle devient programmée en écrivant
 * `statut: "programmee"`, exactement comme `programmerVisuel` le fait à la création (`src/services/plan-vers-publication.ts`,
 * ligne du `d.publications.enregistrer({ ..., statut: "programmee", ... })`). Le créneau du plan éditorial, lui, passe
 * par `changerStatut`/`transitionner` (`src/domaine/plan-editorial/statuts.ts`) ; ce service ne touche jamais aux créneaux.
 *
 * Idempotent : un rejeu ne valide rien de plus. Les Publications déjà « programmee »/« publiee » occupent leur créneau
 * de la journée, y compris celles validées par un tour précédent.
 */
import type { Depot } from "@/domaine/depots";
import type { Publication } from "@/domaine/types";
import type { Visuel } from "@/domaine/visuels/visuel";
import { cleJour } from "@/lib/dates";
import { ajouterJoursParis } from "@/lib/horloge-paris";

/** Dépôts injectés : les brouillons lus et l'image de leur visuel. Aucun dépôt réel n'est importé ici. */
export interface DepotsValiderBrouillonsPinterest {
  publications: Depot<Publication>;
  visuels: Depot<Visuel>;
}

export interface OptionsValiderBrouillonsPinterest {
  /** Instant ISO de référence (c'est son jour et son heure de Paris qui décident). */
  maintenant: string;
  /** Dernier jour inclus, compté depuis le jour de Paris de `maintenant` (défaut : 7, comme la fenêtre Zernio). */
  joursMax?: number;
  /** Auteur de la validation (obligatoire, non vide) : une validation n'est jamais anonyme. */
  validePar: string;
}

export type EtatValidationBrouillon = "validee" | "laissee";

export interface ResultatValidationBrouillon {
  /** Identifiant de la Publication ; la clé de la carte du calendrier est `publication:${cle}`. */
  cle: string;
  etat: EtatValidationBrouillon;
  /** Raison lisible, en français. */
  raison: string;
}

/** Les deux familles limitées à une épingle par jour. */
type FamilleLimitee = "formation-ia-ville" | "photo-fondateur";

/** « Formation IA », dont la série « Formation IA à <ville> » : une seule par jour, quelle que soit la ville. */
const MOTIF_FORMATION = /\bformation\s+ia\b/;
/** Photo du fondateur (ou portrait, ou photo de Will) : la série à ne pas répéter dans la journée. */
const MOTIF_PHOTO_FONDATEUR = /\b(?:photo|portrait)\s+(?:du\s+fondateur|de\s+la\s+fondatrice|de\s+will)\b/;

/** Minuscules, sans accents : « Formation IA à Lyon » et « formation ia a lyon » se comparent pareil. */
function sansAccents(texte: string): string {
  return texte.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Texte qui décrit le contenu d'une épingle : sa légende, puis le titre et le texte alternatif de son visuel. */
function texteDeContenu(p: Publication, v: Visuel | null): string {
  return [p.texte, v?.titre, v?.epingle?.titre, v?.epingle?.texteAlternatif]
    .filter((x): x is string => typeof x === "string" && x.trim() !== "")
    .join("\n");
}

/** Famille limitée de la publication, ou null : les autres épingles ne sont pas plafonnées. */
function familleLimitee(p: Publication, v: Visuel | null): FamilleLimitee | null {
  const texte = sansAccents(texteDeContenu(p, v));
  if (MOTIF_FORMATION.test(texte)) return "formation-ia-ville";
  if (MOTIF_PHOTO_FONDATEUR.test(texte)) return "photo-fondateur";
  return null;
}

/**
 * Vrai si le visuel porte une image à envoyer : l'image déposée d'une épingle, ou la vignette d'un rendu. Un visuel
 * absent ou une clé vide ne compte pas : la publication reste brouillon.
 */
function aUneImage(v: Visuel | null): boolean {
  if (!v) return false;
  const cle = v.epingle?.image?.cle ?? v.rendu?.vignetteCle ?? v.renduToile?.vignetteCle;
  return typeof cle === "string" && cle.trim() !== "";
}

/** Raison du plafond quotidien atteint. */
function raisonPlafond(famille: FamilleLimitee): string {
  return famille === "formation-ia-ville"
    ? "Une autre « Formation IA à <ville> » est déjà validée ce jour-là : celle-ci reste brouillon."
    : "Une autre photo du fondateur est déjà validée ce jour-là : celle-ci reste brouillon.";
}

/**
 * Valide les brouillons Pinterest des `joursMax` prochains jours (jour de Paris, borne incluse) et rend un résultat par
 * Publication examinée. N'écrit que les Publications qui passent toutes les portes.
 */
export async function validerBrouillonsPinterest(
  d: DepotsValiderBrouillonsPinterest,
  options: OptionsValiderBrouillonsPinterest,
): Promise<ResultatValidationBrouillon[]> {
  const { maintenant, joursMax = 7, validePar } = options;

  const instantMaintenant = Date.parse(maintenant);
  if (Number.isNaN(instantMaintenant)) throw new Error("Horloge illisible : `maintenant` doit être un instant ISO.");
  if (!Number.isInteger(joursMax) || joursMax < 0) throw new Error("`joursMax` doit être un entier positif ou nul.");
  if (typeof validePar !== "string" || validePar.trim() === "") throw new Error("`validePar` est requis : une validation n'est jamais anonyme.");

  const aujourdhui = cleJour(new Date(instantMaintenant));
  const dernierJour = ajouterJoursParis(aujourdhui, joursMax);

  /** Publications Pinterest dont le jour de Paris tombe dans la fenêtre (une date illisible est ignorée). */
  const dansLaFenetre = await d.publications.lister((p) => {
    if (p.reseau !== "pinterest") return false;
    if (Number.isNaN(Date.parse(p.date))) return false;
    const jour = cleJour(p.date);
    return jour >= aujourdhui && jour <= dernierJour;
  });

  const visuelsLus = new Map<string, Visuel | null>();
  const visuelDe = async (p: Publication): Promise<Visuel | null> => {
    if (!p.visuelId) return null;
    const id = p.visuelId;
    if (!visuelsLus.has(id)) visuelsLus.set(id, await d.visuels.obtenir(id));
    return visuelsLus.get(id) ?? null;
  };

  /**
   * Créneaux déjà occupés par famille et par jour : les Publications programmées ou publiées, y compris celles d'un
   * tour précédent. C'est ce qui rend le rejeu sans effet.
   */
  const occupes = new Map<string, number>();
  for (const p of dansLaFenetre) {
    if (p.statut !== "programmee" && p.statut !== "publiee") continue;
    const v = await visuelDe(p);
    const famille = familleLimitee(p, v);
    if (!famille) continue;
    const cle = `${cleJour(p.date)}|${famille}`;
    occupes.set(cle, (occupes.get(cle) ?? 0) + 1);
  }

  const candidats = dansLaFenetre
    .filter((p) => p.statut === "brouillon")
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.id.localeCompare(b.id));

  const resultats: ResultatValidationBrouillon[] = [];
  for (const p of candidats) {
    const v = await visuelDe(p);
    const cle = p.id;

    if ((p.texte ?? "").trim() === "") {
      resultats.push({ cle, etat: "laissee", raison: "Légende vide : rien n'est validé." });
      continue;
    }
    if (!aUneImage(v)) {
      resultats.push({ cle, etat: "laissee", raison: "Image absente : rien n'est validé." });
      continue;
    }
    if (Date.parse(p.date) < instantMaintenant) {
      resultats.push({ cle, etat: "laissee", raison: "Heure passée : rien n'est validé." });
      continue;
    }

    const famille = familleLimitee(p, v);
    if (famille) {
      const creneau = `${cleJour(p.date)}|${famille}`;
      if ((occupes.get(creneau) ?? 0) > 0) {
        resultats.push({ cle, etat: "laissee", raison: raisonPlafond(famille) });
        continue;
      }
      occupes.set(creneau, (occupes.get(creneau) ?? 0) + 1);
    }

    await d.publications.modifier(p.id, { statut: "programmee", modifieLe: maintenant });
    resultats.push({ cle, etat: "validee", raison: "Légende et image présentes, heure à venir : programmée." });
  }

  return resultats;
}
