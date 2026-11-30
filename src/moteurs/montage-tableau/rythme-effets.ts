/**
 * RYTHME DU TABLEAU ANIMÉ — fiche 35 du plan des effets V4 (« brancher-tableau-anime-v1 »).
 *
 * Même schéma que les fiches 29 à 34 : le réglage `rythmeVideo.tableau-anime` est lu par `lireReglageRythme` (le SEUL
 * lecteur des clés `rythmeVideo.*` en base), INJECTÉ (`deps.lire`) pour que la décision se teste sans dépôt. ÉTEINT (le
 * défaut : `null`, ou une lecture en échec), ce module ne rend AUCUNE pose et `poserRythmeSurFiche` rend la fiche TELLE
 * QUELLE (même objet) : la chaîne du tableau fait exactement ce qu'elle faisait avant la fiche.
 *
 * NOM DU FICHIER : la fiche demande `moteurs/montage-tableau/rythme.ts`, mais ce chemin est déjà pris par la RÉPARATION
 * du rythme d'une fiche (règle 16, 548 lignes, importée par `decoupage.ts`, `calage.ts`, `densite.ts`, `formes.ts` et
 * `services/tableau-creation.ts`) : ce module-ci vit donc à côté, sous `rythme-effets.ts` (le rythme des EFFETS du plan
 * V4, à ne pas confondre avec la réparation d'une fiche).
 *
 * GÉNÉRATEUR : « tableau-anime » côté rythme vidéo, « tableau » côté dosage — la correspondance de `par-generateur.ts`
 * (`DOSAGE_DU_GENERATEUR`), jamais une clé recopiée. NIVEAU : `niveauDepuisDosage(cran, "tableau-anime")`.
 *
 * POSES : la liste de la fiche — `liste-construite`, `liste-cascade`, `etape-fond-flou`, `fin-logo-noir` — ∩
 * `effetsPermis("tableau-anime", niveau)`. C'est un PLAFOND, comme pour l'avocat (fiche 33) : à « sobre » et
 * « standard » la matrice n'ouvre que `fin-logo-noir`, à « dynamique » elle ouvre `liste-construite`, `liste-cascade`
 * et `fin-logo-noir`. `etape-fond-flou` n'est JAMAIS permis au tableau : il exige un visage filmé (`exigeVisage`,
 * `exigeVideoFacecam`), et le tableau n'a aucune image de visage — la liste le porte, la matrice le ferme.
 *
 * AUCUNE COUPE AJOUTÉE : aucun effet de portée « coupe » n'est posé (`coupe-franche` n'est pas dans la liste, et une
 * pose de portée « coupe » est écartée), et la fiche ne reçoit JAMAIS de scène de plus — une pose s'écrit DANS une
 * scène existante, qui n'est ni déplacée ni redimensionnée.
 *
 * JAMAIS PENDANT QU'UN DESSIN SE TRACE : `intervallesDeDessin` lit les intervalles de tracé de la fiche — chaque
 * élément « dessin » (durée `DUREES_TRACE_MS.dessin`) et le visuel d'une page « reference/3 » (tracé au crayon lui
 * aussi), à l'instant de son ancre (`instantAncre`) — et une pose qui les recouvre, à `MARGE_DESSIN_MS` près, est
 * ÉCARTÉE. (Le module voisin `densite.ts` ne porte aucune durée de tracé : les seules durées de dessin du moteur sont
 * `DUREES_TRACE_MS` de `regles.ts`, lues ici avec `tempsScenes` et `instantAncre`, comme `momentsDuStylo`.)
 *
 * OÙ VA UNE POSE : sur la page, comme une LIGNE écrite au mot où la pose commence — le type d'élément « ligne », le
 * seul présent dans TOUS les styles —, portant les mots DITS sous la pose, recopiés du `texteDit` de la scène : rien
 * n'est inventé, aucun texte du script n'est retouché. Une pose est ABANDONNÉE quand : elle recouvre un tracé de
 * dessin ; son effet n'est pas dans la liste de la fiche (une coupe, par exemple) ; elle commence hors de toute scène ;
 * aucun mot n'est dit à partir de là ; sa ligne ferait REFUSER la fiche par `validerFicheTableau` (la page, la largeur
 * d'un mot, une phrase d'appel écrite, un interdit du script… — c'est la règle « une pose que la fiche refuse est
 * abandonnée », la même que la fiche 34 pour les pièces du plan de scènes). Le contexte des règles est donc demandé à
 * l'appelant : sans lui, aucune pose n'est écrite (la fiche est rendue telle quelle).
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard du distributeur vient d'une graine FIXE :
 * deux appels identiques rendent le même résultat. Le seul accès extérieur est la LECTURE du réglage, injectée.
 *
 * ISOLEMENT DU MOTEUR : ce fichier n'importe AUCUN autre moteur (règle de `tests/tableau/regles/fiche.test.ts`) ; ses
 * voisins du moteur sont importés en RELATIF (`./fiche`, `./gabarit`, `./regles`), le reste par les alias `@/` (les
 * briques du rythme, et le service de lecture du réglage, seul lecteur des clés en base).
 */
import { niveauDepuisDosage, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import { depuisPlanificateur, distribuerEffets, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME, effetParId } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { DOSAGE_DU_GENERATEUR, effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { validerFicheTableau, type ElementLigne, type ElementTableau, type FicheTableau } from "./fiche";
import { estGabarit } from "./gabarit";
import { DUREES_TRACE_MS, instantAncre, tempsScenes, type ContexteTableau, type TempsScene } from "./regles";
import { lireReglageRythme } from "@/services/rythme-video";

/** Le générateur de cette fiche : le tableau animé (ligne « tableau-anime » de la matrice B.3). */
export const GENERATEUR_RYTHME_TABLEAU = "tableau-anime";

/**
 * Le générateur du DOSAGE qui correspond au tableau (« tableau ») : la correspondance de `par-generateur.ts`, jamais
 * une clé recopiée — `DOSAGE_DU_GENERATEUR` est la seule table qui la porte.
 */
export const GENERATEUR_DOSAGE_TABLEAU = DOSAGE_DU_GENERATEUR[GENERATEUR_RYTHME_TABLEAU];

/** Graine FIXE : le distributeur est le seul à s'en servir (choix de l'effet et de sa durée). */
export const GRAINE_RYTHME_TABLEAU = 2035;

/**
 * La liste de la fiche : les QUATRE effets que le tableau animé peut recevoir, dans l'ordre du catalogue. Aucun effet
 * de portée « coupe » n'y figure : c'est la règle « aucune coupe ajoutée ».
 */
export const EFFETS_POSABLES_TABLEAU: readonly string[] = Object.freeze([
  "liste-construite",
  "liste-cascade",
  "etape-fond-flou",
  "fin-logo-noir",
] as const);

/** Les quatre ratios du contrat d'effets (une fiche du format en porte un ; `RATIOS_FICHE` les couvre tous). */
const RATIOS: readonly RatioEffet[] = Object.freeze(["9:16", "4:5", "1:1", "16:9"] as const);

/** Marge de part et d'autre d'un tracé de dessin : une pose n'en approche pas à moins de 200 ms. */
export const MARGE_DESSIN_MS = 200;

/** Longueur maximale du texte d'une pose (caractères), coupé à un mot entier (jamais un mot tronqué). */
export const TEXTE_POSE_MAX = 40;

/** Rôle et niveau de la ligne posée (bornes de `ROLES_LIGNE` et `NIVEAUX_LIGNE`) : un avantage écrit, jamais un titre. */
export const ROLE_POSE_TABLEAU = "avantage";
export const NIVEAU_POSE_TABLEAU = "texte";

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DepsRythmeTableau {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Ce que le rythme consulte : la fiche du tableau (ses scènes, ses mots, ses dessins) et le cran du dosage. */
export interface EntreeRythmeTableau {
  fiche: FicheTableau;
  /** Cran du dosage de la vidéo : `niveauDepuisDosage(cran, "tableau-anime")` en fait le niveau du rythme. */
  cran?: unknown;
}

/** Ce que la fiche rend : le niveau du rythme (ou `null` : éteint) et les poses, hors tracé de dessin. */
export interface ResultatRythmeTableau {
  /** Niveau du rythme ; `null` quand l'interrupteur est éteint. */
  niveau: NiveauEffectif | null;
  /** Poses du distributeur, hors tracé de dessin ; vides quand l'interrupteur est éteint. */
  poses: PoseEffet[];
}

/** Un intervalle de temps du montage (ms), bornes incluses au sens du recouvrement strict. */
export interface Intervalle {
  debutMs: number;
  finMs: number;
}

/** Le niveau du rythme du tableau : le cran du dosage traduit par `niveauDepuisDosage`. Ne lève jamais. */
export function niveauRythmeTableau(cran: unknown): NiveauEffectif {
  return niveauDepuisDosage(cran, GENERATEUR_RYTHME_TABLEAU);
}

/**
 * Les ids que le rythme du tableau peut poser à ce niveau : la liste de la fiche (`EFFETS_POSABLES_TABLEAU`) ∩ les
 * effets permis au générateur (`effetsPermis("tableau-anime", niveau)`), dans l'ordre du catalogue, et JAMAIS un effet
 * de portée « coupe » (aucune coupe ajoutée). Un niveau hors bornes ou inconnu n'ouvre rien.
 */
export function effetsDuRythmeTableau(niveau: unknown): string[] {
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_TABLEAU, niveau));
  return CATALOGUE_EFFETS_RYTHME.filter(
    (d) => EFFETS_POSABLES_TABLEAU.includes(d.id) && d.portee !== "coupe" && permis.has(d.id),
  ).map((d) => d.id);
}

/** Ratio du distributeur d'après celui de la fiche : un ratio inconnu (fiche illisible) retombe sur « 9:16 ». */
export function ratioDeLaFiche(fiche: Pick<FicheTableau, "ratio">): RatioEffet {
  return RATIOS.find((r) => r === fiche?.ratio) ?? "9:16";
}

/**
 * Les effets que la matrice ouvre au tableau animé à AU MOINS un niveau : l'union des quatre niveaux (« dynamique »
 * les contient tous : l'escalier ne redescend jamais). C'est la liste que l'écriture sur la fiche exige — un effet que
 * la matrice ne permet JAMAIS à ce générateur n'est jamais écrit, `etape-fond-flou` compris (il exige un visage filmé
 * et le tableau n'en a aucun).
 */
export const EFFETS_PERMIS_TABLEAU: readonly string[] = Object.freeze([
  ...new Set((["aucun", ...NIVEAUX_RYTHME] as const).flatMap((niveau) => effetsDuRythmeTableau(niveau))),
]);

/** Les mots du tableau à la forme du distributeur (`MotAppui`) : chaque mot dit, à l'instant de son ancre. */
function motsAppuis(ts: readonly TempsScene[]): MotAppui[] {
  const appuis: MotAppui[] = [];
  for (const t of ts) {
    for (let i = 0; i < t.mots.length; i++) {
      const mot = t.mots[i];
      if (typeof mot !== "string" || mot === "") continue;
      const ms = instantAncre(t, i);
      if (!Number.isFinite(ms)) continue;
      appuis.push({ mot, debutMs: Math.max(0, Math.round(ms)) });
    }
  }
  return appuis;
}

/** Temps des scènes de la fiche (calées si la fiche l'est, estimées au débit sinon) ; `[]` si la fiche est illisible. */
function tempsDeLaFiche(fiche: FicheTableau): TempsScene[] {
  try {
    return fiche && Array.isArray(fiche.scenes) ? tempsScenes(fiche) : [];
  } catch {
    return [];
  }
}

/**
 * Les intervalles où un DESSIN SE TRACE sur la page : chaque élément « dessin » d'une scène, et le visuel d'une page
 * « reference/3 » (tracé au crayon lui aussi), de l'instant de son ancre (`instantAncre`) à cette même seconde plus
 * `DUREES_TRACE_MS.dessin`. Triés par début. Une fiche illisible rend `[]` : aucune pose n'est alors écartée pour ce
 * motif (le dessin est une contrainte de PLACEMENT, pas une condition d'allumage). Ne lève jamais.
 */
export function intervallesDeDessin(fiche: FicheTableau): Intervalle[] {
  const res: Intervalle[] = [];
  try {
    for (const t of tempsDeLaFiche(fiche)) {
      const ancres: number[] = [];
      for (const e of t.scene.elements ?? []) {
        if (e && e.type === "dessin" && Number.isFinite(e.ancre)) ancres.push(e.ancre);
      }
      const visuel = t.scene.gabarit?.visuel;
      if (visuel) {
        // Même repli que `momentsDuStylo` : sans ancre, le visuel se dessine après les lignes de la scène.
        const lignes = t.scene.elements.filter((e) => e.type === "ligne").map((e) => e.ancre);
        ancres.push(Number.isFinite(visuel.ancre) ? visuel.ancre! : Math.max(0, ...lignes));
      }
      for (const ancre of ancres) {
        const ms = instantAncre(t, ancre);
        if (!Number.isFinite(ms)) continue;
        const debutMs = Math.max(0, Math.round(ms));
        res.push({ debutMs, finMs: debutMs + DUREES_TRACE_MS.dessin });
      }
    }
  } catch {
    return [];
  }
  return res.sort((a, b) => a.debutMs - b.debutMs);
}

/** Deux intervalles se recouvrent-ils (recouvrement STRICT : se toucher bord à bord n'en est pas un) ? */
export function seRecouvre(a: Intervalle, b: Intervalle, margeMs = 0): boolean {
  return a.debutMs < b.finMs + margeMs && b.debutMs - margeMs < a.finMs;
}

/**
 * Les poses qui ne tombent PAS pendant qu'un dessin se trace : une pose qui recouvre un intervalle de
 * `intervallesDeDessin`, à `MARGE_DESSIN_MS` près, est écartée. Sans pose (ou sans dessin) : la liste reçue, telle
 * quelle. Une pose illisible (bornes non finies) est écartée. Ne lève jamais.
 */
export function posesHorsDessin(fiche: FicheTableau, poses: readonly PoseEffet[], margeMs = MARGE_DESSIN_MS): PoseEffet[] {
  const liste = Array.isArray(poses) ? [...poses] : [];
  if (!liste.length) return liste;
  const dessins = intervallesDeDessin(fiche);
  if (!dessins.length) return liste;
  const marge = Number.isFinite(margeMs) && margeMs > 0 ? margeMs : 0;
  return liste.filter(
    (p) => !!p && Number.isFinite(p.debutMs) && Number.isFinite(p.finMs) && !dessins.some((d) => seRecouvre({ debutMs: p.debutMs, finMs: p.finMs }, d, marge)),
  );
}

/**
 * Poses du distributeur pour la fiche : les appuis du chef d'orchestre (`planifierRythme`, calés sur les mots DITS de
 * la fiche) deviennent des poses par `distribuerEffets`, parmi les seuls effets du rythme du tableau
 * (`effetsDuRythmeTableau`). Une fiche sans mot, sans durée ou illisible ne pose rien ; le distributeur écarte
 * lui-même les descripteurs `a-venir` — seuls les effets `pret` de la liste sortent aujourd'hui.
 */
function posesDuRythme(fiche: FicheTableau, niveau: NiveauEffectif): PoseEffet[] {
  const permis = effetsDuRythmeTableau(niveau);
  if (!permis.length) return [];
  const ts = tempsDeLaFiche(fiche);
  if (!ts.length) return [];
  const dureeMs = Math.round(ts[ts.length - 1]!.finMs);
  const appuis = motsAppuis(ts);
  if (!(dureeMs > 0) || !appuis.length) return [];
  const ratio = ratioDeLaFiche(fiche);
  const plan = planifierRythme({
    dureeMs,
    format: ratio === "16:9" ? "horizontal" : "vertical",
    generateur: GENERATEUR_RYTHME_TABLEAU,
    ...(niveau !== "aucun" ? { niveau } : {}),
    motsMs: appuis.map((m) => m.debutMs),
  });
  return distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots: appuis,
    dureeMs,
    niveau,
    ratio,
    permis,
    catalogue: CATALOGUE_EFFETS_RYTHME,
    graine: GRAINE_RYTHME_TABLEAU,
  });
}

/** Index (dans les mots de la scène) du premier mot dit à partir de `ms` ; `-1` si aucun (ou mots illisibles). */
function motDeLaPose(t: TempsScene, ms: number): number {
  if (!Number.isFinite(ms)) return -1;
  for (let i = 0; i < t.mots.length; i++) {
    const instant = instantAncre(t, i);
    if (Number.isFinite(instant) && instant >= ms) return i;
  }
  return -1;
}

/**
 * Le texte d'une pose : les mots DITS à partir du mot d'appui, au plus `motsMax` mots (la borne du descripteur) et
 * `TEXTE_POSE_MAX` caractères, coupé à un mot entier. Vide : la pose n'a rien à écrire, elle est abandonnée.
 */
function texteDeLaPose(dits: readonly string[], motsMax: unknown): string {
  const max = Number.isFinite(motsMax) && (motsMax as number) >= 1 ? Math.floor(motsMax as number) : 1;
  const motsPris: string[] = [];
  let longueur = 0;
  for (const mot of dits.slice(0, max)) {
    if (typeof mot !== "string" || mot.trim() === "") continue;
    const suite = longueur === 0 ? mot.length : longueur + 1 + mot.length;
    if (suite > TEXTE_POSE_MAX) break;
    motsPris.push(mot);
    longueur = suite;
  }
  return motsPris.join(" ").trim();
}

/** Identifiant libre pour une ligne posée : `ry-<effet>-<n>`, jamais deux fois le même dans la fiche. */
function idLibre(effetId: string, pris: ReadonlySet<string>): string {
  for (let n = 1; n < 10_000; n++) {
    const id = `ry-${effetId}-${n}`;
    if (!pris.has(id)) return id;
  }
  return `ry-${effetId}-0`;
}

/** Ancre d'un élément pour l'insertion (un élément sans ancre — une mention — passe en dernier). */
const ancreDe = (e: ElementTableau): number => ("ancre" in e && Number.isFinite(e.ancre) ? e.ancre : Number.POSITIVE_INFINITY);

/** Les éléments de la scène avec les lignes posées INSÉRÉES à leur place (la scène garde ses éléments, dans l'ordre). */
function avecLesLignes(elements: readonly ElementTableau[], lignes: readonly ElementLigne[]): ElementTableau[] {
  const res: ElementTableau[] = [...elements];
  for (const ligne of lignes) {
    const i = res.findIndex((e) => ancreDe(e) > ligne.ancre);
    res.splice(i < 0 ? res.length : i, 0, ligne);
  }
  return res;
}

/**
 * Le nombre de manquements d'une fiche pour ce contexte : 0 quand elle passe toutes les règles.
 */
function manquements(fiche: FicheTableau, contexte: ContexteTableau): number {
  try {
    const r = validerFicheTableau(fiche, contexte);
    return r.ok ? 0 : r.problemes.length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/**
 * Écrit les poses du rythme sur la fiche : une LIGNE par pose, au mot où la pose commence, dans la scène qui la porte.
 * Les scènes existantes gardent leurs bornes, leurs éléments et leur ordre ; AUCUNE scène n'est ajoutée ni retirée
 * (aucune coupe) et aucun texte du script n'est retouché : le texte de la ligne est recopié des mots DITS.
 *
 * Une pose est ABANDONNÉE quand : la fiche est d'un style à GABARIT (« reference/2 », « reference/3 » : la place d'une
 * ligne y est dictée par la page, pas par le rythme) ; elle recouvre un tracé de dessin (`intervallesDeDessin`, marge
 * comprise) ; son effet n'est pas ouvert par la matrice au tableau animé (`EFFETS_PERMIS_TABLEAU` : `etape-fond-flou`
 * n'y est jamais), ou sa portée est « coupe » ; elle en recouvre une autre déjà écrite (jamais deux lignes au même
 * endroit) ; elle commence hors de toute scène ; aucun mot n'est dit à partir de là, ou aucun ne tient dans
 * `TEXTE_POSE_MAX` caractères ; la fiche obtenue aurait PLUS de manquements que la fiche reçue (page trop chargée,
 * mot trop large, phrase d'appel écrite, interdit du script…).
 * C'est la règle de la fiche — « une pose que la fiche refuse est abandonnée » — mesurée sur `validerFicheTableau` avec
 * le contexte donné : le rythme ne peut donc JAMAIS faire refuser par la chaîne une fiche qui passait (même mesure que
 * l'allègement de `densite.ts`, qui ne garde qu'un retrait qui n'empire pas). Sans contexte, aucune pose n'est écrite :
 * la fiche est rendue telle quelle. Aucune pose écrite : la MÊME fiche est rendue (même objet). Ne lève jamais.
 */
export function poserRythmeSurFiche(fiche: FicheTableau, poses: readonly PoseEffet[], contexte?: ContexteTableau): FicheTableau {
  try {
    if (!contexte || !fiche || !Array.isArray(fiche.scenes) || !Array.isArray(poses) || !poses.length) return fiche;
    // Les styles à GABARIT (« reference/2 », « reference/3 ») : chaque ligne y porte la PLACE de sa page (champ
    // `bloc`), que le rythme ne connaît pas — la validation refuserait la ligne, aucune pose n'y est écrite.
    if (estGabarit(fiche)) return fiche;
    const ts = tempsDeLaFiche(fiche);
    if (!ts.length) return fiche;
    const dessins = intervallesDeDessin(fiche);
    const pris = new Set(fiche.scenes.flatMap((s) => (s.elements ?? []).map((e) => e.id)));
    const ecrites: Intervalle[] = [];
    let courante = fiche;
    let problemes = manquements(fiche, contexte);
    let ajoutees = 0;
    for (const pose of [...poses].sort((a, b) => a.debutMs - b.debutMs)) {
      if (!pose || !Number.isFinite(pose.debutMs) || !Number.isFinite(pose.finMs)) continue;
      const descripteur = effetParId(pose.effetId);
      if (!descripteur || !EFFETS_PERMIS_TABLEAU.includes(descripteur.id) || descripteur.portee === "coupe") continue;
      if (dessins.some((d) => seRecouvre({ debutMs: pose.debutMs, finMs: pose.finMs }, d, MARGE_DESSIN_MS))) continue;
      // Jamais deux poses au même endroit : la seconde est abandonnée (même règle que la fiche 34).
      const ici: Intervalle = { debutMs: pose.debutMs, finMs: pose.finMs };
      if (ecrites.some((e) => seRecouvre(ici, e))) continue;
      const k = ts.findIndex((t) => pose.debutMs >= t.debutMs && pose.debutMs < t.finMs);
      if (k < 0) continue;
      const t = ts[k]!;
      const debut = motDeLaPose(t, pose.debutMs);
      if (debut < 0) continue;
      const texte = texteDeLaPose(t.mots.slice(debut), descripteur.motsMax);
      if (!texte) continue;
      const id = idLibre(descripteur.id, pris);
      const ligne: ElementLigne = { id, type: "ligne", texte, niveau: NIVEAU_POSE_TABLEAU, role: ROLE_POSE_TABLEAU, ancre: debut };
      const candidate: FicheTableau = {
        ...courante,
        scenes: courante.scenes.map((s, i) => (i === k ? { ...s, elements: avecLesLignes(s.elements, [ligne]) } : s)),
      };
      const suivants = manquements(candidate, contexte);
      if (suivants > problemes) continue;
      pris.add(id);
      ecrites.push(ici);
      courante = candidate;
      problemes = suivants;
      ajoutees += 1;
    }
    return ajoutees ? courante : fiche;
  } catch {
    return fiche;
  }
}

/**
 * Rythme du tableau animé quand l'interrupteur `rythmeVideo.tableau-anime` est allumé : le niveau vient du cran du
 * dosage (`niveauRythmeTableau`) et les poses du distributeur, limitées à la liste de la fiche, sont rendues HORS des
 * tracés de dessin (`posesHorsDessin`) — jamais pendant qu'un dessin se trace, jamais une coupe. `niveau: null` et
 * aucune pose quand l'interrupteur est éteint (le défaut) ou quand la lecture échoue : la chaîne est alors celle
 * d'avant la fiche. Fonction totale : la lecture injectée peut lever, elle rend `null`.
 */
export async function rythmeTableau(
  e: EntreeRythmeTableau,
  deps: DepsRythmeTableau = { lire: lireReglageRythme },
): Promise<ResultatRythmeTableau> {
  let reglage: { niveau?: string } | null | undefined;
  try {
    reglage = await deps.lire(GENERATEUR_RYTHME_TABLEAU);
  } catch {
    reglage = null;
  }
  if (!reglage) return { niveau: null, poses: [] }; // éteint (le défaut) ou lecture en échec : jamais allumé sur une panne
  const niveau = niveauRythmeTableau(e?.cran);
  return { niveau, poses: posesHorsDessin(e?.fiche, posesDuRythme(e?.fiche, niveau)) };
}
