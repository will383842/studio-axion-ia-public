/**
 * ANIMATIONS DE LOGOS DE MARQUES (LOGOS-ANIMATIONS-v1) — module PUR, sans état et sans horloge.
 *
 * Chaque image se calcule depuis `image` et `fps` : un rendu image par image (Remotion, face caméra)
 * peut donc appeler `etatLogo` autant de fois qu'il veut, dans n'importe quel ordre, sans effet de bord.
 * Aucun import `@/`, aucun React, aucun réseau, aucune valeur aléatoire : les phases des vagues et les
 * directions sont déduites de l'indice (déterministe). Toutes les fonctions sont défensives : une entrée
 * absurde (preset inconnu, total nul, image non finie) donne un état sûr au lieu de lever.
 *
 * Repères : `x` et `y` sont des pourcentages de la vue (0 = bord gauche / haut, 100 = bord droit / bas),
 * `echelle` un facteur (1 = taille de base), `rotation` des degrés, `opacite` de 0 à 1, `flou` des pixels.
 *
 * Garanties par le calcul, quel que soit `total` :
 * - au plus 8 logos visibles simultanément (fenêtre glissante quand il y a plus de 8 logos) ;
 * - entrée et sortie en fondu (opacité nulle avant l'entrée et après la sortie) ;
 * - espacement minimal des places (grille, anneau, bandeau) ; les presets séquentiels n'affichent
 *   qu'un logo à la fois.
 */

/** Identifiants stables des presets, dans l'ordre du catalogue. */
export const IDS_PRESETS = [
  "apparition-fondu-zoom",
  "apparition-ressort",
  "disparition-fondu",
  "un-par-un",
  "defilement-bandeau",
  "defilement-vertical",
  "grille-cascade",
  "orbite",
  "pile-cartes",
  "zoom-sur-un",
  "vague",
  "glisse-gauche-droite",
] as const;

export type IdPreset = (typeof IDS_PRESETS)[number];

/** Définition lisible d'un preset (catalogue ; aucune donnée de rendu). */
export interface PresetAnimation {
  readonly id: IdPreset;
  readonly nom: string;
  /** Durée visible d'un logo, entrée + maintien + sortie (secondes). */
  readonly dureeSec: number;
  /** Décalage entre l'entrée de deux logos (secondes) ; c'est le rythme réglable. */
  readonly decalageSec: number;
  /** Durée d'entrée visée (secondes), réduite si la fenêtre est plus courte. */
  readonly entreeSec: number;
  /** Durée de sortie visée (secondes), réduite si la fenêtre est plus courte. */
  readonly sortieSec: number;
  /** Preset destiné à être bouclé (bandeau, défilement vertical) ; la boucle reste opt-in. */
  readonly boucle?: boolean;
}

/** Réglages facultatifs, tous bornés et défensifs. */
export interface OptionsAnimation {
  /** Remplace `dureeSec` (durée visible d'un logo), en secondes. */
  readonly duree?: number;
  /** Remplace `decalageSec` (rythme entre deux logos), en secondes. */
  readonly decalage?: number;
  /** Boucle le temps sur la durée totale du passage (défilements « sans fin »). */
  readonly boucle?: boolean;
}

/** État d'un logo à une image donnée. */
export interface EtatLogo {
  /** Centre horizontal, en pourcentage de la largeur de la vue. */
  readonly x: number;
  /** Centre vertical, en pourcentage de la hauteur de la vue. */
  readonly y: number;
  /** Facteur d'échelle (1 = taille de base). */
  readonly echelle: number;
  /** Rotation en degrés. */
  readonly rotation: number;
  /** Opacité de 0 à 1 ; 0 avant l'entrée et après la sortie. */
  readonly opacite: number;
  /** Flou de rendu, en pixels (0 au repos). */
  readonly flou: number;
}

const MAX_VISIBLES = 8;
/** Fenêtre légèrement sous 8 cadences pour qu'un neuvième logo ne puisse jamais s'inviter (flottants). */
const FENETRE_MAX = MAX_VISIBLES - 0.02;
const TAU = Math.PI * 2;
const FPS_DEFAUT = 30;
const DUREE_MAX = 600;
const DUREE_MIN = 0.01;
const TEMPS_MAX = 1_000_000;

/**
 * Catalogue des presets. Les durées sont des valeurs de départ : `options.duree` et
 * `options.decalage` les remplacent sans jamais casser les garanties (plafonds ci-dessous).
 */
export const PRESETS: readonly PresetAnimation[] = Object.freeze([
  Object.freeze({ id: "apparition-fondu-zoom", nom: "Apparition fondu-zoom", dureeSec: 2.8, decalageSec: 0.34, entreeSec: 0.75, sortieSec: 0.7 }),
  Object.freeze({ id: "apparition-ressort", nom: "Apparition ressort doux", dureeSec: 2.6, decalageSec: 0.32, entreeSec: 0.8, sortieSec: 0.65 }),
  Object.freeze({ id: "disparition-fondu", nom: "Disparition en fondu", dureeSec: 2.8, decalageSec: 0.3, entreeSec: 0.6, sortieSec: 0.9 }),
  Object.freeze({ id: "un-par-un", nom: "Un par un", dureeSec: 0.9, decalageSec: 1.15, entreeSec: 0.22, sortieSec: 0.22 }),
  Object.freeze({ id: "defilement-bandeau", nom: "Défilement bandeau", dureeSec: 2.9, decalageSec: 0.45, entreeSec: 0.55, sortieSec: 0.55, boucle: true }),
  Object.freeze({ id: "defilement-vertical", nom: "Défilement vertical", dureeSec: 2.9, decalageSec: 0.45, entreeSec: 0.55, sortieSec: 0.55, boucle: true }),
  Object.freeze({ id: "grille-cascade", nom: "Grille en cascade", dureeSec: 3, decalageSec: 0.34, entreeSec: 0.7, sortieSec: 0.65 }),
  Object.freeze({ id: "orbite", nom: "Orbite lente", dureeSec: 4.2, decalageSec: 0.33, entreeSec: 0.8, sortieSec: 0.75 }),
  Object.freeze({ id: "pile-cartes", nom: "Pile de cartes", dureeSec: 3.4, decalageSec: 0.36, entreeSec: 0.8, sortieSec: 0.7 }),
  Object.freeze({ id: "zoom-sur-un", nom: "Zoom sur un", dureeSec: 1.98, decalageSec: 0.9, entreeSec: 0.5, sortieSec: 0.9 }),
  Object.freeze({ id: "vague", nom: "Vague", dureeSec: 3, decalageSec: 0.3, entreeSec: 0.65, sortieSec: 0.6 }),
  Object.freeze({ id: "glisse-gauche-droite", nom: "Glissé gauche-droite", dureeSec: 2.8, decalageSec: 0.32, entreeSec: 0.7, sortieSec: 0.65 }),
]);

const PRESET_PAR_DEFAUT: PresetAnimation = PRESETS[0];
const PAR_ID = new Map<string, PresetAnimation>(PRESETS.map((preset): [string, PresetAnimation] => [preset.id, preset]));

interface Point {
  readonly x: number;
  readonly y: number;
}

interface Enveloppe {
  /** Produit fondu d'entrée × fondu de sortie, 0 à 1. */
  readonly presence: number;
  /** Progression d'entrée lissée, 0 à 1. */
  readonly entree: number;
  /** Progression de sortie lissée, 0 à 1. */
  readonly sortie: number;
  /** Position linéaire dans la fenêtre visible, 0 à 1. */
  readonly progression: number;
}

interface Fenetre {
  /** Début de la fenêtre visible, en secondes. */
  readonly debut: number;
  /** Durée de la fenêtre visible, en secondes. */
  readonly duree: number;
  /** Durée d'entrée effective, en secondes (strictement positive). */
  readonly entree: number;
  /** Durée de sortie effective, en secondes (strictement positive). */
  readonly sortie: number;
  /** Décalage entre deux logos, en secondes (le rythme). */
  readonly cadence: number;
}

const nombreFini = (valeur: unknown): valeur is number => typeof valeur === "number" && Number.isFinite(valeur);

function borner(valeur: number, min: number, max: number): number {
  if (!nombreFini(valeur)) return min;
  return Math.min(max, Math.max(min, valeur));
}

const borner01 = (valeur: number): number => borner(valeur, 0, 1);

/** Lissage 3k² − 2k³ : démarrage et arrêt sans à-coup. */
function lisser(k: number): number {
  const x = borner01(k);
  return x * x * (3 - 2 * x);
}

/** Interpolation linéaire courte et sûre. */
function mixer(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

/**
 * Ressort amorti doux, de 0 vers 1 : faible dépassement (≈ 2 %), aucun rebond brusque.
 * Au-delà de k = 1, la valeur est exactement 1 pour éviter une queue infinie.
 */
function ressortDoux(k: number): number {
  const x = borner01(k);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const amortissement = 0.78;
  const pulsation = 9.5;
  const propre = pulsation * Math.sqrt(1 - amortissement * amortissement);
  return 1 - Math.exp(-amortissement * pulsation * x) * (Math.cos(propre * x) + ((amortissement * pulsation) / propre) * Math.sin(propre * x));
}

function nombrePositif(valeur: unknown, defaut: number): number {
  if (!nombreFini(valeur) || valeur <= 0) return defaut;
  return borner(valeur, DUREE_MIN, DUREE_MAX);
}

function normaliserOptions(options: OptionsAnimation | null | undefined): OptionsAnimation {
  const source: OptionsAnimation = options !== null && typeof options === "object" ? options : {};
  const sortie: { duree?: number; decalage?: number; boucle?: boolean } = {};
  if (nombreFini(source.duree) && source.duree > 0) sortie.duree = nombrePositif(source.duree, DUREE_MIN);
  if (nombreFini(source.decalage) && source.decalage > 0) sortie.decalage = nombrePositif(source.decalage, DUREE_MIN);
  if (typeof source.boucle === "boolean") sortie.boucle = source.boucle;
  return sortie;
}

function resoudrePreset(preset: string | PresetAnimation | null | undefined): PresetAnimation {
  try {
    if (typeof preset === "string") return PAR_ID.get(preset) ?? PRESET_PAR_DEFAUT;
    if (preset !== null && typeof preset === "object") {
      const connu = typeof preset.id === "string" ? PAR_ID.get(preset.id) : undefined;
      const base = connu ?? PRESET_PAR_DEFAUT;
      return Object.freeze({
        ...base,
        nom: typeof preset.nom === "string" && preset.nom.trim() !== "" ? preset.nom : base.nom,
        dureeSec: nombrePositif(preset.dureeSec, base.dureeSec),
        decalageSec: nombrePositif(preset.decalageSec, base.decalageSec),
        entreeSec: nombrePositif(preset.entreeSec, base.entreeSec),
        sortieSec: nombrePositif(preset.sortieSec, base.sortieSec),
        boucle: typeof preset.boucle === "boolean" ? preset.boucle : base.boucle,
      });
    }
  } catch {
    return PRESET_PAR_DEFAUT;
  }
  return PRESET_PAR_DEFAUT;
}

function totalLisible(total: number): number {
  if (!nombreFini(total)) return 1;
  return Math.max(1, Math.min(100_000, Math.floor(total)));
}

function indiceLisible(indice: number, total: number): number {
  if (!nombreFini(indice)) return 0;
  return Math.max(0, Math.min(total - 1, Math.floor(indice)));
}

function fpsLisible(fps: number): number {
  if (!nombreFini(fps) || fps <= 0) return FPS_DEFAUT;
  return borner(fps, 1, 240);
}

/**
 * Fenêtre visible d'un logo. Les presets continus plafonnent leur fenêtre pour que jamais plus de
 * huit logos ne se chevauchent ; `un-par-un` garde un trou entre deux logos.
 */
function fenetreDe(preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): Fenetre {
  const cadence = nombrePositif(options.decalage, preset.decalageSec);
  const demandee = nombrePositif(options.duree, preset.dureeSec);
  let duree: number;
  if (preset.id === "un-par-un") {
    // Un logo part avant que le suivant n'entre : la fenêtre tient dans 82 % du rythme.
    duree = Math.max(DUREE_MIN, Math.min(demandee, cadence * 0.82));
  } else if (preset.id === "defilement-bandeau" || preset.id === "defilement-vertical") {
    // Espacement constant : au plus 7 logos dans la bande.
    duree = Math.max(DUREE_MIN, Math.min(demandee, cadence * 6.5));
  } else if (preset.id === "zoom-sur-un") {
    // Un logo entre, prend le centre, recule et s'estompe pendant que le suivant approche.
    duree = Math.max(DUREE_MIN, Math.min(demandee, cadence * 2.4));
  } else if (total > MAX_VISIBLES) {
    duree = Math.max(DUREE_MIN, Math.min(demandee, cadence * FENETRE_MAX));
  } else {
    duree = demandee;
  }
  let entree = Math.min(preset.entreeSec, duree * 0.45);
  let sortie = Math.min(preset.sortieSec, duree * 0.45);
  const somme = entree + sortie;
  if (somme > duree) {
    const facteur = duree / somme;
    entree *= facteur;
    sortie *= facteur;
  }
  return {
    debut: Math.max(0, indice) * cadence,
    duree,
    entree: Math.max(0.001, entree),
    sortie: Math.max(0.001, sortie),
    cadence,
  };
}

const ENVELOPPE_VIDE: Enveloppe = { presence: 0, entree: 0, sortie: 0, progression: 0 };

function enveloppe(t: number, fenetre: Fenetre): Enveloppe {
  const fin = fenetre.debut + fenetre.duree;
  if (!(t > fenetre.debut) || !(t < fin)) return ENVELOPPE_VIDE;
  const entree = lisser((t - fenetre.debut) / fenetre.entree);
  const sortie = lisser((t - (fin - fenetre.sortie)) / fenetre.sortie);
  return {
    presence: entree * (1 - sortie),
    entree,
    sortie,
    progression: borner01((t - fenetre.debut) / fenetre.duree),
  };
}

/** `rang` dans le groupe affichable (0..7) et taille du groupe (1..8). */
function rangEtNombre(total: number, indice: number): { rang: number; nombre: number } {
  if (total > MAX_VISIBLES) return { rang: indice % MAX_VISIBLES, nombre: MAX_VISIBLES };
  return { rang: Math.max(0, indice), nombre: Math.max(1, total) };
}

/**
 * Places d'une grille centrée de 1 à 8 logos. Les écarts sont au moins de 25 % de la largeur
 * (ou 54 % de la hauteur) : aucune superposition à pleine opacité.
 */
function disposition(rang: number, nombre: number): Point {
  const n = Math.max(1, Math.min(MAX_VISIBLES, Math.floor(nombre)));
  const r = Math.max(0, Math.min(n - 1, Math.floor(rang)));
  if (n === 1) return { x: 50, y: 50 };
  if (n === 2) return { x: 32 + r * 36, y: 50 };
  if (n === 3) return { x: 20 + r * 30, y: 50 };
  if (n === 4) return { x: r % 2 === 0 ? 28 : 72, y: r < 2 ? 30 : 70 };
  const colonnes = n <= 6 ? 3 : 4;
  const lignes = Math.ceil(n / colonnes);
  const ligne = Math.floor(r / colonnes);
  const colonne = r % colonnes;
  const surCetteLigne = Math.min(colonnes, n - ligne * colonnes);
  const decalage = (colonnes - surCetteLigne) / 2;
  const x = 12 + (76 * (decalage + colonne)) / (colonnes - 1);
  const y = lignes === 1 ? 50 : 23 + (54 * ligne) / (lignes - 1);
  return { x, y };
}

/** Taille de base selon le nombre de logos affichés : plus ils sont nombreux, plus ils sont petits. */
function echelleDe(nombre: number): number {
  if (nombre <= 1) return 0.88;
  if (nombre === 2) return 0.7;
  if (nombre === 3) return 0.6;
  if (nombre === 4) return 0.56;
  return 0.5;
}

/** Anneau des logos secondaires du preset `zoom-sur-un` (rayon intérieur, jamais hors champ). */
function peripherie(rang: number, nombre: number): Point {
  if (nombre <= 1) return { x: 50, y: 25 };
  const angle = -Math.PI / 2 + (rang / nombre) * TAU;
  return { x: 50 + 31 * Math.cos(angle), y: 50 + 29 * Math.sin(angle) };
}

/** Assainit et borne l'état final : toutes les valeurs restent des nombres finis. */
function etatFin(etat: EtatLogo): EtatLogo {
  return {
    x: borner(etat.x, -200, 300),
    y: borner(etat.y, -200, 300),
    echelle: borner(etat.echelle, 0, 10),
    rotation: nombreFini(etat.rotation) ? borner(etat.rotation, -100_000, 100_000) : 0,
    opacite: borner01(etat.opacite),
    flou: borner(etat.flou, 0, 100),
  };
}

function etatInvisible(): EtatLogo {
  return { x: 50, y: 50, echelle: 0, rotation: 0, opacite: 0, flou: 0 };
}

function calculerFonduZoom(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const fenetre = fenetreDe(preset, indice, total, options);
  const env = enveloppe(t, fenetre);
  const { rang, nombre } = rangEtNombre(total, indice);
  const place = disposition(rang, nombre);
  const cible = echelleDe(nombre);
  return etatFin({
    x: place.x,
    y: place.y + (1 - env.entree) * 2,
    echelle: mixer(0.22, cible, env.entree) * (1 - 0.12 * env.sortie),
    rotation: 0,
    opacite: env.presence,
    flou: env.presence > 0 ? 12 * (1 - env.entree) + 8 * env.sortie : 0,
  });
}

function calculerRessort(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const fenetre = fenetreDe(preset, indice, total, options);
  const env = enveloppe(t, fenetre);
  const { rang, nombre } = rangEtNombre(total, indice);
  const place = disposition(rang, nombre);
  const cible = echelleDe(nombre);
  const ressort = ressortDoux(env.entree);
  const doux = Math.min(1, ressort);
  return etatFin({
    x: place.x,
    y: place.y + (1 - doux) * 2.5,
    echelle: mixer(0.12, cible, ressort) * (1 - 0.1 * env.sortie),
    rotation: (1 - doux) * (rang % 2 === 0 ? -2 : 2) * (1 - env.sortie),
    opacite: env.presence,
    flou: env.presence > 0 ? 10 * (1 - doux) + 6 * env.sortie : 0,
  });
}

function calculerDisparition(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const fenetre = fenetreDe(preset, indice, total, options);
  const env = enveloppe(t, fenetre);
  const { rang, nombre } = rangEtNombre(total, indice);
  const place = disposition(rang, nombre);
  return etatFin({
    x: place.x,
    y: place.y + 2 * env.sortie,
    echelle: echelleDe(nombre) * (1 - 0.1 * env.sortie),
    rotation: 0,
    opacite: env.presence,
    flou: env.presence > 0 ? 4 * (1 - env.entree) + 10 * env.sortie : 0,
  });
}

function calculerUnParUn(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const fenetre = fenetreDe(preset, indice, total, options);
  const env = enveloppe(t, fenetre);
  const sens = indice % 2 === 0 ? 1 : -1;
  return etatFin({
    x: 50,
    y: 50 + (1 - env.entree) * 5 - env.sortie * 2,
    echelle: mixer(0.45, 0.92, env.entree) * (1 - 0.18 * env.sortie),
    rotation: (1 - env.entree) * 3 * sens * (1 - env.sortie),
    opacite: env.presence,
    flou: env.presence > 0 ? 9 * (1 - env.entree) + 9 * env.sortie : 0,
  });
}

/** Ramène un nombre fini dans [0, periode[ ; période absurde → 0. */
function moduloPositif(valeur: number, periode: number): number {
  if (!nombreFini(valeur) || !nombreFini(periode) || periode <= 0) return 0;
  return ((valeur % periode) + periode) % periode;
}

function calculerDefilement(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const horizontal = preset.id === "defilement-bandeau";
  const cadence = nombrePositif(options.decalage, preset.decalageSec);
  const duree = Math.max(DUREE_MIN, Math.min(nombrePositif(options.duree, preset.dureeSec), cadence * 6.5));

  // En boucle, la bande ne montre qu'un GROUPE de 8 logos à la fois (marquee sans fin borné) :
  // le groupe actif défile, puis cède la place au suivant. Les groupes se succèdent sans se
  // chevaucher, donc le plafond de 8 visibles tient aussi en boucle, même avec 139 logos.
  if (options.boucle === true) {
    const tailleGroupe = Math.max(1, Math.min(total, MAX_VISIBLES));
    const nbGroupes = Math.max(1, Math.ceil(total / tailleGroupe));
    const creneau = (tailleGroupe - 1) * cadence + duree;
    const cycle = nbGroupes * creneau;
    if (!(cycle > 0) || !nombreFini(cycle)) return etatInvisible();
    const temps = moduloPositif(t, cycle);
    const groupeActif = Math.min(nbGroupes - 1, Math.floor(temps / creneau));
    if (Math.floor(indice / tailleGroupe) !== groupeActif) return etatInvisible();
    const rang = indice % tailleGroupe;
    const phase = (temps - groupeActif * creneau - rang * cadence) / duree;
    if (!(phase > 0) || !(phase < 1)) return etatInvisible();
    const entree = lisser(phase / 0.18);
    const sortie = lisser((phase - 0.82) / 0.18);
    const presence = entree * (1 - sortie);
    const avance = mixer(112, -12, phase);
    return etatFin({
      x: horizontal ? avance : 50,
      y: horizontal ? 50 : avance,
      echelle: mixer(0.42, 0.55, entree) * (1 - 0.08 * sortie),
      rotation: 0,
      opacite: presence,
      flou: presence > 0 ? 4.5 + 3 * (1 - entree) + 3 * sortie : 0,
    });
  }

  const fenetre = fenetreDe(preset, indice, total, options);
  const env = enveloppe(t, fenetre);
  // 112 % → −12 % : le logo est hors champ (et invisible) aux deux bords.
  const avance = mixer(112, -12, env.progression);
  return etatFin({
    x: horizontal ? avance : 50,
    y: horizontal ? 50 : avance,
    echelle: mixer(0.42, 0.55, env.entree) * (1 - 0.08 * env.sortie),
    rotation: 0,
    opacite: env.presence,
    // Bandeau : mouvement constant, donc un léger flou de déplacement permanent.
    flou: env.presence > 0 ? 4.5 + 3 * (1 - env.entree) + 3 * env.sortie : 0,
  });
}

function calculerGrilleCascade(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const fenetre = fenetreDe(preset, indice, total, options);
  const env = enveloppe(t, fenetre);
  const { rang, nombre } = rangEtNombre(total, indice);
  const place = disposition(rang, nombre);
  const reste = 1 - env.entree;
  return etatFin({
    x: place.x - reste * 10,
    y: place.y + reste * 7,
    echelle: mixer(0.28, echelleDe(nombre), env.entree) * (1 - 0.12 * env.sortie),
    rotation: reste * (rang % 2 === 0 ? -5 : 5) * (1 - env.sortie),
    opacite: env.presence,
    flou: env.presence > 0 ? 9 * reste + 7 * env.sortie : 0,
  });
}

function calculerOrbite(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const fenetre = fenetreDe(preset, indice, total, options);
  const env = enveloppe(t, fenetre);
  const { rang, nombre } = rangEtNombre(total, indice);
  if (nombre <= 1) {
    return etatFin({
      x: 50,
      y: 50,
      echelle: mixer(0.25, 0.8, env.entree) * (1 - 0.1 * env.sortie),
      rotation: 0,
      opacite: env.presence,
      flou: env.presence > 0 ? 5 * (1 - env.entree) + 5 * env.sortie : 0,
    });
  }
  const angle = -Math.PI / 2 + (rang / nombre) * TAU + 0.22 * t;
  const rayon = (0.68 + 0.32 * env.entree) * (1 - 0.15 * env.sortie);
  return etatFin({
    x: 50 + 28 * rayon * Math.cos(angle),
    y: 50 + 30 * rayon * Math.sin(angle),
    echelle: mixer(0.25, 0.46, env.entree) * (1 - 0.1 * env.sortie),
    rotation: (t * 6 + rang * 12) % 360,
    opacite: env.presence,
    flou: env.presence > 0 ? 5 * (1 - env.entree) + 5 * env.sortie : 0,
  });
}

function calculerPileCartes(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const fenetre = fenetreDe(preset, indice, total, options);
  const env = enveloppe(t, fenetre);
  const { rang, nombre } = rangEtNombre(total, indice);
  const fraction = nombre <= 1 ? 0 : rang / (nombre - 1) - 0.5;
  const xFinal = 50 + fraction * 72;
  const yFinal = 50 + (nombre > 2 ? (rang % 2 === 0 ? -8 : 6) : 0);
  const rotationFinale = fraction * 16;
  // Chaque carte conserve SON abscisse et monte depuis le bas de la vue : une carte n'en
  // traverse jamais une autre (un départ groupé depuis le centre ferait passer les cartes
  // tardives sur les cartes déjà déployées).
  const x = xFinal;
  const y = mixer(112, yFinal, env.entree);
  const cible = nombre <= 1 ? 0.85 : nombre <= 3 ? 0.55 : 0.42;
  return etatFin({
    // À la sortie, les cartes s'écartent verticalement (paires vers le haut, impaires vers
    // le bas) au lieu de se replier vers le centre : aucune ne traverse celles qui restent.
    x,
    y: y + (rang % 2 === 0 ? -22 : 22) * env.sortie,
    echelle: mixer(0.25, cible, env.entree) * (1 - 0.18 * env.sortie),
    rotation: mixer(0, rotationFinale, env.entree) * (1 - 0.25 * env.sortie),
    opacite: env.presence,
    flou: env.presence > 0 ? 9 * (1 - env.entree) + 8 * env.sortie : 0,
  });
}

function calculerZoomSurUn(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const fenetre = fenetreDe(preset, indice, total, options);
  const progression = (t - fenetre.debut) / fenetre.duree;
  if (!(progression > 0) || !(progression < 1)) return etatInvisible();
  // Opacité longue : entrée rapide, maintien, sortie en fin de fenêtre.
  const entree = lisser(progression / 0.1);
  const sortie = lisser((progression - 0.82) / 0.18);
  const presence = entree * (1 - sortie);
  // Centralité brève : le logo grossit au centre puis regagne l'anneau AVANT que le suivant
  // n'entame son approche (les fenêtres sont décalées de plus de la durée du plateau).
  // Un seul logo est donc central à la fois ; les autres restent sur l'anneau, espacés.
  const approche = lisser(progression / 0.22);
  const retrait = lisser((progression - 0.42) / 0.1);
  const centralite = approche * (1 - retrait);
  const { rang, nombre } = rangEtNombre(total, indice);
  const anneau = peripherie(rang, nombre);
  const angleAnneau = nombre <= 1 ? 0 : -90 + (rang / nombre) * 360;
  return etatFin({
    x: mixer(anneau.x, 50, centralite),
    y: mixer(anneau.y, 50, centralite),
    echelle: mixer(0.3, 0.98, centralite),
    rotation: mixer(angleAnneau * 0.06, 0, centralite),
    opacite: presence,
    flou: presence > 0 ? 11 * (1 - centralite) : 0,
  });
}

function calculerVague(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const fenetre = fenetreDe(preset, indice, total, options);
  const env = enveloppe(t, fenetre);
  const { rang, nombre } = rangEtNombre(total, indice);
  const place = disposition(rang, nombre);
  const phase = rang * 0.9 + indice * 0.17;
  const amplitude = 2.6 * env.presence;
  const pulsation = 1 + 0.035 * Math.sin(t * 2.1 + phase) * env.presence;
  return etatFin({
    x: place.x,
    y: place.y + Math.sin(t * 2.4 + phase) * amplitude,
    echelle: mixer(0.3, echelleDe(nombre), env.entree) * pulsation * (1 - 0.08 * env.sortie),
    rotation: 1.6 * Math.sin(t * 1.7 + phase) * env.presence,
    opacite: env.presence,
    flou: env.presence > 0 ? 5 * (1 - env.entree) + 5 * env.sortie : 0,
  });
}

function calculerGlisse(t: number, preset: PresetAnimation, indice: number, total: number, options: OptionsAnimation): EtatLogo {
  const fenetre = fenetreDe(preset, indice, total, options);
  const env = enveloppe(t, fenetre);
  const { rang, nombre } = rangEtNombre(total, indice);
  const place = disposition(rang, nombre);
  // Chaque logo glisse depuis sa place : entrée par la gauche (−16 %), sortie par la droite
  // (+16 %). L'amplitude reste plus courte que l'écart de la grille, donc l'écart de phase
  // entre deux voisins ne peut pas les faire se rattraper (espacement garanti).
  const glissement = 16 * (env.entree - 1 + env.sortie);
  return etatFin({
    x: place.x + glissement,
    y: place.y,
    echelle: mixer(0.55, echelleDe(nombre), env.entree) * (1 - 0.06 * env.sortie),
    rotation: 0,
    opacite: env.presence,
    flou: env.presence > 0 ? 13 * (1 - env.entree) + 13 * env.sortie : 0,
  });
}

/** Catalogue complet, dans l'ordre de déclaration. */
export function listerPresets(): readonly PresetAnimation[] {
  return PRESETS;
}

/** Preset par identifiant ; un identifiant inconnu renvoie le preset par défaut (jamais d'exception). */
export function valeurPreset(id: string): PresetAnimation {
  try {
    if (typeof id !== "string") return PRESET_PAR_DEFAUT;
    return PAR_ID.get(id) ?? PRESET_PAR_DEFAUT;
  } catch {
    return PRESET_PAR_DEFAUT;
  }
}

/**
 * État d'un logo à une image donnée.
 *
 * @param preset identifiant (ou définition) du preset ; inconnu → preset par défaut
 * @param indice rang du logo dans `total` (borné ; ne lève pas)
 * @param total nombre de logos du plan (≤ 0 → 1)
 * @param image numéro d'image depuis le début du passage
 * @param fps cadence de rendu (≤ 0 ou absurde → 30)
 * @param options durée, décalage et bouclage facultatifs
 */
export function etatLogo(
  preset: string | PresetAnimation | null | undefined,
  indice: number,
  total: number,
  image: number,
  fps: number,
  options: OptionsAnimation = {},
): EtatLogo {
  try {
    const definition = resoudrePreset(preset);
    const reglages = normaliserOptions(options);
    const totalN = totalLisible(total);
    const indiceN = indiceLisible(indice, totalN);
    const cadence = fpsLisible(fps);
    const imageN = nombreFini(image) ? image : 0;
    let t = borner(imageN / cadence, -TEMPS_MAX, TEMPS_MAX);

    const defilement = definition.id === "defilement-bandeau" || definition.id === "defilement-vertical";
    if (reglages.boucle === true && !defilement) {
      const cycle = dureeTotaleSec(definition, totalN, { ...reglages, boucle: false });
      if (cycle > DUREE_MIN) t = ((t % cycle) + cycle) % cycle;
    }

    switch (definition.id) {
      case "apparition-fondu-zoom":
        return calculerFonduZoom(t, definition, indiceN, totalN, reglages);
      case "apparition-ressort":
        return calculerRessort(t, definition, indiceN, totalN, reglages);
      case "disparition-fondu":
        return calculerDisparition(t, definition, indiceN, totalN, reglages);
      case "un-par-un":
        return calculerUnParUn(t, definition, indiceN, totalN, reglages);
      case "defilement-bandeau":
      case "defilement-vertical":
        return calculerDefilement(t, definition, indiceN, totalN, reglages);
      case "grille-cascade":
        return calculerGrilleCascade(t, definition, indiceN, totalN, reglages);
      case "orbite":
        return calculerOrbite(t, definition, indiceN, totalN, reglages);
      case "pile-cartes":
        return calculerPileCartes(t, definition, indiceN, totalN, reglages);
      case "zoom-sur-un":
        return calculerZoomSurUn(t, definition, indiceN, totalN, reglages);
      case "vague":
        return calculerVague(t, definition, indiceN, totalN, reglages);
      case "glisse-gauche-droite":
        return calculerGlisse(t, definition, indiceN, totalN, reglages);
      default:
        return calculerFonduZoom(t, PRESET_PAR_DEFAUT, indiceN, totalN, reglages);
    }
  } catch {
    return etatInvisible();
  }
}

/** Durée totale d'un passage (dernier logo compris), en secondes. */
export function dureeTotaleSec(
  preset: string | PresetAnimation | null | undefined,
  total: number,
  options: OptionsAnimation = {},
): number {
  try {
    const definition = resoudrePreset(preset);
    const reglages = normaliserOptions(options);
    const totalN = totalLisible(total);
    const fenetre = fenetreDe(definition, totalN - 1, totalN, reglages);
    const duree = (totalN - 1) * fenetre.cadence + fenetre.duree;
    return nombreFini(duree) && duree > 0 ? duree : 0;
  } catch {
    return 0;
  }
}

/** Durée totale d'un passage, convertie en images (au moins 1). */
export function dureeTotaleImages(
  preset: string | PresetAnimation | null | undefined,
  total: number,
  fps: number,
  options: OptionsAnimation = {},
): number {
  try {
    return Math.max(1, Math.ceil(dureeTotaleSec(preset, total, options) * fpsLisible(fps)));
  } catch {
    return 1;
  }
}
