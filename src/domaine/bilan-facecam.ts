/**
 * Bilan de fin d'une vidéo face caméra : du bilan brut (`projetMontage.controleFin`) à la liste à montrer.
 * Module PUR, importable côté client. Lecture tolérante : rien ne lève, un projet sans bilan lisible rend `null`.
 */
import type { AlerteQualite } from "./types";

export type EtatLigneBilan = "bon" | "a-regarder" | "defaut" | "non-verifie";
export interface LigneBilan {
  cle: string;
  etat: EtatLigneBilan;
  titre: string;
  message: string;
  format?: string;
  /** C-17 : le moment du défaut, au temps du montage. */
  instantSec?: number;
}
export interface VueBilan {
  phrase: string;
  lignes: LigneBilan[];
  defauts: number;
  casesACocher: ("image" | "son" | "sousTitres")[];
}

const ETATS = new Map<unknown, EtatLigneBilan>([["reussi", "bon"], ["averti", "a-regarder"], ["rate", "defaut"]]);
const ORDRE: EtatLigneBilan[] = ["defaut", "a-regarder", "non-verifie", "bon"];

const TITRES = new Map<string, string>([
  ["duree", "Durée"],
  ["taille", "Taille de l'image"],
  ["cadence", "Fluidité"],
  ["format", "Fichier"],
  ["image-noire", "Image noire"],
  ["son-coupe", "Son présent"],
  ["niveau-sonore", "Volume"],
  ["debit", "Qualité du fichier"],
  ["debit-son", "Qualité du fichier"],
  ["animations-hors-cadre", "Animations dans l'image"],
  ["synchronisation", "Son et image ensemble"],
  ["coupes-prudence", "Passages laissés"],
  ["lumiere", "Lumière"],
  ["reecoute", "Réécoute"],
  ["raccords", "Raccords du son"],
  ["synchro-livree", "Lèvres et voix"],
  ["retouche-sautee", "Visage"],
  ["peau", "Peau"],
  ["nettete-visage", "Netteté du visage"],
  ["visage-present", "Visage à l'image"],
  ["retouche-visage", "Retouche du visage"],
  ["texte-visage", "Texte sur le visage"],
  ["nettete", "Netteté de l'image"],
  ["reprises-claude", "Aide de Claude"],
]);

/** Les contrôles qui valent une case « Avant de publier », sur la vidéo verticale. */
const DE_LA_CASE = { image: ["duree", "taille", "cadence", "format", "image-noire"], son: ["son-coupe", "niveau-sonore"] } as const;

/** Le coût n'a sa place que dans le compte rendu : une ligne qui porte un montant, hors propos cités entre « », est écartée. */
const MONTANT = /\d\s*(?:centimes?|euros?|€)/i;
const LONGUEUR_MAX = 200;

const objet = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const points = (n: number) => (n > 1 ? `${n} points` : "1 point");

function phraseDuHaut(lignes: LigneBilan[]): string {
  if (!lignes.length) return "Aucun contrôle n'a été fait sur cette version.";
  const aRegarder = lignes.filter((l) => l.etat === "defaut" || l.etat === "a-regarder").length;
  const nonVerifies = lignes.filter((l) => l.etat === "non-verifie").length;
  const phrases = [
    ...(aRegarder ? [`${points(aRegarder)} à regarder avant de publier.`] : []),
    ...(nonVerifies ? [`${points(nonVerifies)} ${nonVerifies > 1 ? "n'ont pas pu être vérifiés" : "n'a pas pu être vérifié"}.`] : []),
  ];
  return phrases.join(" ") || "Tout est vérifié.";
}

/** `sansManques` : le compte rendu dit déjà les éléments non faits, le bilan ne les redit pas. */
export function vueBilan(projetMontage: unknown, alertes: readonly AlerteQualite[] = [], options: { sansManques?: boolean } = {}): VueBilan | null {
  const projet = objet(projetMontage);
  const bilan = objet(projet?.controleFin);
  if (!projet || !bilan || !Array.isArray(bilan.lignes)) return null;

  const lignes: LigneBilan[] = [];
  const dites = new Set<string>();
  const ajouter = (cle: string, etat: EtatLigneBilan, message: string, titre?: string, format?: string, instantSec?: unknown) => {
    dites.add(message);
    if (options.sansManques && message.startsWith("1 élément non fait")) return;
    if (MONTANT.test(message.replace(/«[^»]*»?/g, ""))) return;
    const court = message.slice(0, LONGUEUR_MAX);
    lignes.push({ cle, etat, titre: titre ?? court, message: court, ...(format ? { format } : {}), ...(typeof instantSec === "number" && Number.isFinite(instantSec) && instantSec >= 0 ? { instantSec } : {}) });
  };

  const brutes = bilan.lignes.map(objet).filter((l) => l !== null);
  for (const l of brutes) {
    if (typeof l.cle !== "string" || typeof l.message !== "string" || !l.message) continue;
    ajouter(l.cle, ETATS.get(l.etat) ?? "non-verifie", l.message, TITRES.get(l.cle), typeof l.ratio === "string" ? l.ratio : undefined, l.instantSec);
  }

  // Même phrase que l'alerte posée par la chaîne pour le même manque : elle n'est donc dite qu'une fois.
  for (const s of liste(projet.sauts).map(objet)) {
    if (typeof s?.brique !== "string" || typeof s.message !== "string") continue;
    ajouter("manque", "a-regarder", `1 élément non fait — ${s.brique} : ${s.message}`, "Non fait");
  }
  if (projet.version === "partielle" && !projet.habillage) ajouter("sans-habillage", "a-regarder", "La vidéo est livrée sans sous-titres ni cartes.", "Non fait");

  for (const a of alertes) {
    if (a.gravite === "info" || dites.has(a.message)) continue;
    ajouter("alerte", a.gravite === "bloquant" ? "defaut" : "a-regarder", a.message, "Remarque");
  }

  lignes.sort((a, b) => ORDRE.indexOf(a.etat) - ORDRE.indexOf(b.etat));

  const passe = (cle: string) => brutes.some((l) => l.cle === cle && l.ratio === "9:16" && (l.etat === "reussi" || l.etat === "averti"));
  const casesACocher: VueBilan["casesACocher"] = [
    ...(DE_LA_CASE.image.every(passe) ? [] : (["image"] as const)),
    ...(DE_LA_CASE.son.every(passe) ? [] : (["son"] as const)),
    ...(objet(bilan.sousTitres)?.["9:16"] === true ? [] : (["sousTitres"] as const)),
  ];

  return { phrase: phraseDuHaut(lignes), lignes, defauts: lignes.filter((l) => l.etat === "defaut").length, casesACocher };
}
