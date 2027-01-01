/**
 * Import manuel dans le calendrier, lot 3 : créer le VRAI contenu du Studio à partir des fichiers déposés (ADR-0018, D2 et D11).
 * - Images ou PDF : un `Visuel` « importé », validé, dont le rendu est fait des fichiers déposés (aucun rendu à refaire).
 * - Vidéo : une `Video` importée (service existant), textes posés dans le kit, case « J'ai regardé la vidéo » cochée.
 * - Pinterest : une épingle, par le lot d'épingles existant (appel seulement).
 * Ce service ne crée aucun créneau, n'appelle jamais Zernio, ne lit et n'écrit aucun interrupteur. Idempotent : la même clé de
 * formulaire redonne le même contenu. Les fichiers sont relus par la voie commune (jamais un identifiant du navigateur cru sur parole).
 */
import "server-only";
import { createHash } from "node:crypto";
import { controlerMedias, deviner, type FormatImport, type MesureFichier } from "@/domaine/calendrier/import-manuel";
import { RESEAUX_VISUEL_CLASSIQUES, type ReseauVisuelClassique } from "@/domaine/reseaux-visuel-envoi";
import type { Fichier, IdReseau } from "@/domaine/types";
import type { Visuel } from "@/domaine/visuels/visuel";
import { creerVideoImportee, type DonneesImportVideo } from "./import-video-externe";
import { analyserLot, idCreneauEpingle, importerLot, type DepsLot, type ImageDeposee, type MediaLigneVideo, type ResultatImport, type SaisieLot } from "./epingles/import-lot";
import { depots, ecrireParametre, ErreurStudio, fournisseur, journaliser, lireParametre, maintenant } from "./_commun";
import { EPINGLE_OCTETS_ENTETE } from "@/domaine/epingles/image";
import { exigerSession } from "./auth";
import { fichiersEnvoyes } from "./fichiers";
import { cocherAvantDePublier, modifierTexteKit } from "./publications";

/** Détails d'une épingle Pinterest : le lot d'épingles les exige tous. */
export interface DetailsEpingle {
  compte: string;
  jourDepart: string;
  url: string;
  tableau: string;
  texteAlternatif: string;
  contenuIA: boolean;
  /** Épingle VIDÉO : clé de stockage de l'image de couverture (9:16), déjà déposée. Le serveur la relit ; absente : la vidéo est refusée. */
  vignetteCle?: string;
}

export interface DemandeImportManuel {
  /** Clé du formulaire : la même clé ne crée jamais deux contenus. */
  cle: string;
  /** Identifiant sous lequel le navigateur a envoyé les fichiers (destination « entree »). */
  entiteId: string;
  fichierIds: string[];
  reseaux: IdReseau[];
  format: FormatImport;
  titre: string;
  /** Texte du réseau, déjà relu par la personne. */
  texte: string;
  motsDiese?: string[];
  /** Un texte alternatif par image. */
  textesAlternatifs?: string[];
  /** Mesures du navigateur, dans l'ordre des fichiers ; ne complètent que ce que le fichier enregistré ne dit pas. */
  mesures?: Partial<MesureFichier>[];
  epingle?: DetailsEpingle;
}

export type ResultatImportManuel =
  | { genre: "visuel"; visuelId: string; textesAlternatifs: string[]; texte: string; motsDiese: string[] }
  | { genre: "video"; videoId: string }
  | { genre: "epingle"; creneauIds: string[]; resultat: ResultatImport };

export interface DepsImportManuel {
  maintenant(): string;
  fichiers(ids: string[], entiteId: string): Promise<Fichier[]>;
  visuels: { obtenir(id: string): Promise<Visuel | null>; enregistrer(v: Visuel): Promise<unknown> };
  creerVideo(donnees: DonneesImportVideo, fichier: Fichier): Promise<{ videoId: string }>;
  ecrireTexteKit(videoId: string, reseau: IdReseau, texte: string, motsDiese: string[], titre?: string): Promise<void>;
  cocherRegarde(videoId: string): Promise<void>;
  /** Mémoire de l'idempotence (clé du formulaire → contenu créé). */
  memo: { lire(cle: string): Promise<string | undefined>; ecrire(cle: string, valeur: string): Promise<void> };
  /** Dépendances du lot d'épingles (fournies par l'action serveur) ; absentes : Pinterest est refusé. */
  lotEpingles?: () => Promise<DepsLot>;
  /** Premiers octets d'un fichier déposé (destination « entree ») : le lot d'épingles ne retrouve que ses propres dépôts, pas ceux-là. Absent : le lot cherche seul. */
  debutFichier?(f: Fichier): Promise<Uint8Array | null>;
}

/** Un texte alternatif par image, 500 signes au plus (même borne que l'épingle). */
export const TEXTE_ALTERNATIF_MAX = 500;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const refus = (code: string, message: string) => new ErreurStudio(code, message);
/** Un envoi à la fois par clé : deux clics rapprochés ne créent qu'un contenu. */
const enCours = new Map<string, Promise<unknown>>();

const idVisuelImporte = (cle: string) => `vis_imp_${sha(cle).slice(0, 24)}`;
const cleMemoVideo = (cle: string) => `import-manuel-calendrier:video:${sha(cle).slice(0, 24)}`;

function mesureDe(f: Fichier, complement: Partial<MesureFichier> | undefined): MesureFichier {
  return {
    mime: f.mime,
    taille: f.taille,
    largeur: f.largeur ?? complement?.largeur,
    hauteur: f.hauteur ?? complement?.hauteur,
    dureeSec: f.dureeSec ?? complement?.dureeSec,
  };
}

/** Réseaux du visuel : seuls LinkedIn, Instagram et Facebook sont des « réseaux de visuel ». */
function reseauxDuVisuel(reseaux: IdReseau[]): NonNullable<Visuel["reseaux"]> {
  return reseaux.filter((r): r is ReseauVisuelClassique => (RESEAUX_VISUEL_CLASSIQUES as readonly string[]).includes(r));
}

async function creerVisuel(deps: DepsImportManuel, d: DemandeImportManuel, fichiers: Fichier[], type: "image" | "carrousel" | "carrousel-pdf"): Promise<ResultatImportManuel> {
  const id = idVisuelImporte(d.cle);
  const alts = (d.textesAlternatifs ?? []).map((t) => t.trim());
  // Le texte et les mots-dièse saisis sont gardés aussi pour un visuel : rendus à l'appelant, qui les pose sur le créneau.
  const texte = d.texte.trim();
  const motsDiese = (d.motsDiese ?? []).map((m) => m.trim()).filter(Boolean);
  const deja = await deps.visuels.obtenir(id);
  if (deja) return { genre: "visuel", visuelId: id, textesAlternatifs: alts, texte, motsDiese };
  const le = deps.maintenant();
  const pdf = type === "carrousel-pdf";
  const pages = pdf ? [] : fichiers.map((f, i) => ({ index: i + 1, x1Cle: f.cleStockage, x2Cle: f.cleStockage }));
  const visuel: Visuel = {
    id,
    famille: type === "image" ? "infographie" : "carrousel",
    reseaux: reseauxDuVisuel(d.reseaux),
    titre: d.titre.trim().slice(0, 120),
    entree: { type: "session" },
    statut: "valide",
    // « import » : le texte vient de la personne, pas d'un générateur ni d'une simulation.
    modeTexte: "import",
    versionSpec: 1,
    rendu: {
      empreinte: sha(fichiers.map((f) => f.sha256 ?? f.cleStockage).join("|")),
      pdfCle: pdf ? fichiers[0].cleStockage : "",
      // Un PDF n'a pas d'image de page : sa clé tient lieu de vignette.
      vignetteCle: pdf ? fichiers[0].cleStockage : pages[0].x1Cle,
      pages,
      renduLe: le,
    },
    valideLe: le,
    coutCentimes: 0,
    creeLe: le,
    modifieLe: le,
    importe: { le, fichierIds: fichiers.map((f) => f.id) },
  };
  await deps.visuels.enregistrer(visuel);
  return { genre: "visuel", visuelId: id, textesAlternatifs: alts, texte, motsDiese };
}

async function creerVideo(deps: DepsImportManuel, d: DemandeImportManuel, fichier: Fichier, mesure: MesureFichier): Promise<ResultatImportManuel> {
  const cleMemo = cleMemoVideo(d.cle);
  // Rejeu : la vidéo déjà créée est reprise, puis textes et coches sont REPOSÉS (gestes rejouables : écriture et coche à vrai).
  // Ainsi un échec après la création (texte du kit, coche) se répare en renvoyant le formulaire, sans doublon.
  let videoId = await deps.memo.lire(cleMemo);
  if (!videoId) {
    ({ videoId } = await deps.creerVideo(
      { fichierId: fichier.id, entiteId: d.entiteId, titre: d.titre, reseaux: d.reseaux, valide: true, dureeSec: mesure.dureeSec ?? 0, largeur: mesure.largeur, hauteur: mesure.hauteur },
      fichier,
    ));
    await deps.memo.ecrire(cleMemo, videoId);
  }
  const texte = d.texte.trim();
  if (texte) for (const reseau of d.reseaux) await deps.ecrireTexteKit(videoId, reseau, texte, d.motsDiese ?? [], d.titre.trim() || undefined);
  // Le geste d'import vaut « J'ai regardé la vidéo, tout est en règle ».
  await deps.cocherRegarde(videoId);
  return { genre: "video", videoId };
}

async function creerEpingle(deps: DepsImportManuel, d: DemandeImportManuel, fichier: Fichier, media?: MediaLigneVideo): Promise<ResultatImportManuel> {
  const e = d.epingle;
  if (!e || !deps.lotEpingles) throw refus("EPINGLE_INCOMPLETE", "Pour une épingle Pinterest, il faut le lien, le tableau et le texte pour malvoyants.");
  const ligne = { titre: d.titre.trim(), description: d.texte.trim(), url: e.url, tableau: e.tableau, texteAlternatif: e.texteAlternatif, contenuIA: e.contenuIA, image: fichier.nom };
  const cle = `ep-imp-${sha(d.cle).slice(0, 16)}`;
  const base = await deps.lotEpingles();
  const debut = deps.debutFichier;
  // L'image est celle que la personne vient de déposer : relue par sa clé de stockage, jamais par un nom cherché dans les dépôts du lot.
  const lot: DepsLot = !media && debut && fichier.sha256
    ? {
        ...base,
        image: async (nom): Promise<ImageDeposee | null> => {
          if (nom !== fichier.nom) return base.image(nom);
          const octets = await debut(fichier);
          return octets ? { cle: fichier.cleStockage, debut: octets, taille: fichier.taille, sha256: fichier.sha256! } : null;
        },
      }
    : base;
  const saisieLot: SaisieLot = { json: JSON.stringify({ version: 1, epingles: [{ ...ligne, cle }] }), compte: e.compte, jourDepart: e.jourDepart, ...(media ? { videos: { 1: media } } : {}) };
  // Garde anti-collision : la clé du lot (lien + image) ne dit ni compte, ni tableau, ni formulaire. Une épingle « déjà là »
  // n'est reprise que si CE formulaire l'a créée (mémo) ET sur ce compte ; sinon refus AVANT toute écriture (l'existante reste intacte).
  const cleMemo = `epingle:${d.cle}`;
  const analyse = await analyserLot(lot, saisieLot);
  const existante = analyse.lignes.find((l) => l.statut === "deja-la" && l.cle);
  // Seule l'épingle approuvée ci-dessous peut être reprise ou mise à jour par `importerLot` (vérifié SOUS son verrou).
  let approuvee: string | undefined;
  if (existante?.cle) {
    const creneauId = idCreneauEpingle(existante.cle);
    const [creneau] = await lot.depots.creneaux.lister((c) => c.id === creneauId);
    const memo = await deps.memo.lire(cleMemo);
    if (memo !== creneauId || !creneau?.compteCible.startsWith(`${e.compte}:pin:`)) {
      throw refus("EPINGLE_DEJA_LA", `Cette image et ce lien sont déjà une épingle du calendrier (créneau ${creneauId}) : rien n'a été modifié.`);
    }
    approuvee = existante.cle;
  }
  const resultat = await importerLot(lot, { ...saisieLot, misesAJourPermises: approuvee ? [approuvee] : [] });
  // Rejeu : la ligne est « déjà là » (clé unique = lien + empreinte de l'image), le lot ne rend pas son créneau, mais son
  // identifiant se déduit de cette clé : on reprend le créneau existant, aucune seconde épingle.
  const dejaLa = resultat.rapport.lignes.find((l) => l.statut === "deja-la" && l.cle);
  const creneauIds = resultat.creneauIds.length ? resultat.creneauIds : dejaLa?.cle ? [idCreneauEpingle(dejaLa.cle)] : [];
  if (!creneauIds.length) {
    const raisons = resultat.rapport.lignes.flatMap((l) => l.raisons);
    throw refus("EPINGLE_REFUSEE", `L'épingle n'a pas été ajoutée : ${(raisons.length ? raisons : [resultat.rapport.erreur ?? "le lot l'a refusée"]).join(" ; ")}.`);
  }
  // Aucune création : le lot a repris un créneau existant (« déjà là » ou « mise à jour »). Il n'est accepté que si la
  // pré-analyse l'a approuvé (mémo de CE formulaire + même compte). Sinon (corbeille, concurrence) : refus, mémo non écrit.
  if (resultat.crees === 0 && !(approuvee && creneauIds[0] === idCreneauEpingle(approuvee))) {
    throw refus("EPINGLE_DEJA_LA", `Cette image et ce lien sont déjà une épingle du calendrier (créneau ${creneauIds[0]}) : rien n'a été programmé.`);
  }
  await deps.memo.ecrire(cleMemo, creneauIds[0]);
  return { genre: "epingle", creneauIds, resultat };
}

/** Vidéo + Pinterest : la vidéo est créée (rejouable), puis l'ÉPINGLE vidéo par le lot d'épingles. Sans couverture, rien n'est créé. */
async function creerEpingleVideo(deps: DepsImportManuel, d: DemandeImportManuel, fichier: Fichier, mesure: MesureFichier): Promise<ResultatImportManuel> {
  const vignetteCle = d.epingle?.vignetteCle?.trim();
  if (!d.epingle || !deps.lotEpingles) throw refus("EPINGLE_INCOMPLETE", "Pour une épingle Pinterest, il faut le lien, le tableau et le texte pour malvoyants.");
  if (!vignetteCle) throw refus("EPINGLE_COUVERTURE", "Pinterest : ajoutez l'image de couverture de la vidéo (verticale 9:16).");
  if (fichier.mime !== "video/mp4" || !fichier.sha256 || !mesure.largeur || !mesure.hauteur || mesure.dureeSec === undefined) throw refus("EPINGLE_VIDEO", "Pinterest : la vidéo doit être un MP4 dont les mesures sont lues.");
  const cleMemo = cleMemoVideo(d.cle);
  let videoId = await deps.memo.lire(cleMemo);
  if (!videoId) {
    ({ videoId } = await deps.creerVideo({ fichierId: fichier.id, entiteId: d.entiteId, titre: d.titre, reseaux: d.reseaux, valide: true, dureeSec: mesure.dureeSec, largeur: mesure.largeur, hauteur: mesure.hauteur }, fichier));
    await deps.memo.ecrire(cleMemo, videoId);
  }
  const media: MediaLigneVideo = {
    video: { cle: fichier.cleStockage, mime: "video/mp4", largeur: mesure.largeur, hauteur: mesure.hauteur, dureeSec: mesure.dureeSec, taille: fichier.taille, sha256: fichier.sha256, videoId },
    vignetteCle,
  };
  return creerEpingle(deps, d, fichier, media);
}

/** Cœur testable : tout passe par `deps`. */
export async function importerContenuAvec(deps: DepsImportManuel, d: DemandeImportManuel): Promise<ResultatImportManuel> {
  if (!d.cle.trim()) throw refus("CLE", "L'envoi n'a pas de clé : rien n'a été ajouté.");
  const precedent = enCours.get(d.cle);
  const suite = (precedent ?? Promise.resolve()).catch(() => undefined).then(() => importerSansFile(deps, d));
  enCours.set(d.cle, suite);
  try {
    return await suite;
  } finally {
    if (enCours.get(d.cle) === suite) enCours.delete(d.cle);
  }
}

async function importerSansFile(deps: DepsImportManuel, d: DemandeImportManuel): Promise<ResultatImportManuel> {
  if (!d.reseaux.length) throw refus("RESEAUX", "Choisissez au moins un réseau.");
  if (new Set(d.fichierIds).size !== d.fichierIds.length) throw refus("FICHIERS_DOUBLONS", "Un même fichier est déposé plusieurs fois : retirez les doublons.");
  const alts = d.textesAlternatifs ?? [];
  if (alts.length > d.fichierIds.length) throw refus("TEXTES_ALTERNATIFS", "Il y a plus de textes pour malvoyants que d'images.");
  if (alts.some((t) => t.trim().length > TEXTE_ALTERNATIF_MAX)) throw refus("TEXTES_ALTERNATIFS", `Un texte pour malvoyants est trop long (${TEXTE_ALTERNATIF_MAX} signes au plus).`);
  // Relecture serveur des fichiers : jamais un identifiant du navigateur sans contrôle (voie commune, destination « entree »).
  const fichiers = await deps.fichiers(d.fichierIds, d.entiteId);
  const mesures = fichiers.map((f, i) => mesureDe(f, d.mesures?.[i]));
  const type = deviner(mesures);
  if (!type) throw refus("FICHIERS", fichiers.length ? "Ces fichiers ne vont pas ensemble." : "Choisissez au moins un fichier.");
  // Même contrôle que l'écran, refait ici : toutes les raisons de tous les réseaux, avant la moindre écriture.
  const raisons = new Set<string>();
  for (const reseau of d.reseaux) {
    const c = controlerMedias(reseau, d.format, mesures);
    if (!c.ok) c.raisons.forEach((r) => raisons.add(r));
  }
  if (raisons.size) throw refus("IMPORT_REFUSE", [...raisons].join(" "));
  const pinterest = d.reseaux.includes("pinterest");
  if (type !== "video" && pinterest && d.reseaux.length > 1) throw refus("PINTEREST_A_PART", "Pinterest se programme à part : une épingle n'est pas un carrousel. Choisissez Pinterest seul.");
  if (type === "video" && pinterest) {
    if (d.reseaux.length > 1) throw refus("PINTEREST_A_PART", "Pinterest se programme à part : une épingle n'est pas un post pour les autres réseaux. Choisissez Pinterest seul.");
    return creerEpingleVideo(deps, d, fichiers[0], mesures[0]);
  }
  if (type === "video") return creerVideo(deps, d, fichiers[0], mesures[0]);
  if (pinterest) return creerEpingle(deps, d, fichiers[0]);
  return creerVisuel(deps, d, fichiers, type);
}

/** Action métier : session exigée, dépendances réelles. Les dépendances du lot d'épingles viennent de l'action serveur (lot 8). */
export async function importerContenuManuel(d: DemandeImportManuel, options: { lotEpingles?: () => Promise<DepsLot> } = {}): Promise<ResultatImportManuel> {
  await exigerSession();
  const r = await importerContenuAvec(
    {
      maintenant,
      fichiers: (ids, entiteId) => fichiersEnvoyes(ids, "entree", entiteId),
      visuels: depots().visuels,
      creerVideo: creerVideoImportee,
      ecrireTexteKit: modifierTexteKit,
      cocherRegarde: async (videoId) => {
        for (const cle of ["image", "son", "sousTitres", "mentionIA", "droits"] as const) await cocherAvantDePublier(videoId, cle, true);
      },
      memo: {
        lire: async (cle) => (await lireParametre<string | null>(cle, null)) ?? undefined,
        ecrire: (cle, valeur) => ecrireParametre(cle, valeur),
      },
      lotEpingles: options.lotEpingles,
      debutFichier: async (f) => {
        const stockage = await fournisseur("stockage");
        return stockage.lireDebut ? stockage.lireDebut(f.cleStockage, EPINGLE_OCTETS_ENTETE) : null;
      },
    },
    d,
  );
  await journaliser("calendrier", `Contenu importé à la main : ${d.titre.trim().slice(0, 80)}`);
  return r;
}
