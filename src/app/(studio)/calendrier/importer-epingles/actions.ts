"use server";

/**
 * Import en lot d'épingles Pinterest (PR 6). Chaque action commence par `exigerSession()` : sans session, rien n'est lu.
 * Aucun appel à Zernio ni à Pinterest : un lot naît « à valider » ; « Valider ce lot » programme dans le Studio seulement,
 * et seul le tour du calendrier envoie ensuite.
 */
import { revalidatePath } from "next/cache";
import { validerParLeFondateur } from "@/components/visuels/BoutonProgrammerVisuel";
import { LOT_EPINGLES_LIGNES_MAX, LOT_EPINGLES_OCTETS_MAX } from "@/domaine/epingles/format-lot";
import { EPINGLE_OCTETS_ENTETE } from "@/domaine/epingles/image";
import { CLE_REGLAGES_CADENCE, normaliserReglagesCadence } from "@/domaine/cadence/reglages";
import { BASE_PUBLIQUE } from "@/domaine/site-videos/contrat";
import { exigerSession } from "@/services/auth";
import { appliquerLot } from "@/donnees/memoire";
import { canauxZernioEnregistres } from "@/services/comptes-envoi-zernio";
import { depots, ecrireParametre, fournisseur, lireParametre, maintenant, sousVerrou } from "@/services/_commun";
import { commencerEnvoi } from "@/services/envois";
import { domaineDuSite, epingleDuVisuel } from "../charger-medias";
import { analyserLot, importerLot, resumeLot, validerLot, type DepsLot, type MediaLigneVideo, type RapportLot, type ResultatImport, type ResultatValidation, type SaisieLot } from "@/services/epingles/import-lot";
import { creerVerifierLien } from "@/services/epingles/verifier-lien";
import { crochetsDuLot } from "@/services/epingles/branchements-site";

/** Ce qu'il faut voir avant « Valider ce lot » : l'image, le texte alternatif, le titre, le lien et le tableau de chaque épingle créée. */
export type ApercuLot = { creneauId: string; imageUrl: string | null; titre: string; description: string; texteAlternatif: string; lien: string; tableau: string; contenuIA: boolean; domaine: string };
export type EtatImport = { rapport?: RapportLot; resultat?: ResultatImport; validation?: ResultatValidation; apercus?: ApercuLot[]; resume?: { nombre: number; premier?: string; dernier?: string }; erreur?: string };

async function deps(): Promise<DepsLot> {
  const d = depots();
  return {
    maintenant,
    domaineSite: async () => {
      const v = await lireParametre<unknown>("site.domaine", new URL(BASE_PUBLIQUE).host).catch(() => "");
      return typeof v === "string" ? v : "";
    },
    canaux: async () => (await canauxZernioEnregistres())?.canaux ?? [],
    heuresCadence: async () => {
      const c = normaliserReglagesCadence(await lireParametre<unknown>(CLE_REGLAGES_CADENCE, null)).reseaux.pinterest;
      return { heures: c.heures, ecartMinMinutes: c.ecartMinMinutes };
    },
    // Une image du lot : fichier déposé pour ce lot (type d'entité « epingle »), retrouvé par son nom, lu par son en-tête.
    image: async (nom) => {
      const [f] = (await d.fichiers.lister((x) => x.nom === nom && x.statut === "pret" && x.cleStockage.includes("/epingle/"))).sort((a, b) => b.creeLe.localeCompare(a.creeLe));
      if (!f || !f.sha256) return null;
      const stockage = await fournisseur("stockage");
      if (!stockage.lireDebut) return null;
      return { cle: f.cleStockage, debut: await stockage.lireDebut(f.cleStockage, EPINGLE_OCTETS_ENTETE), taille: f.taille, sha256: f.sha256 };
    },
    // Vignette d'une épingle vidéo (V1h) : retrouvée par sa CLÉ DE STOCKAGE (jamais par son nom, non unique), lue par son en-tête.
    imageParCle: async (cle) => {
      const [f] = (await d.fichiers.lister((x) => x.cleStockage === cle && x.statut === "pret")).sort((a, b) => b.creeLe.localeCompare(a.creeLe));
      if (!f || !f.sha256) return null;
      const stockage = await fournisseur("stockage");
      if (!stockage.lireDebut) return null;
      return { cle: f.cleStockage, debut: await stockage.lireDebut(f.cleStockage, EPINGLE_OCTETS_ENTETE), taille: f.taille, sha256: f.sha256 };
    },
    appliquerLot,
    verrou: sousVerrou,
    verifierLien: creerVerifierLien(),
    noterRapport: (cle, valeur) => ecrireParametre(cle, valeur),
    // St-3 : déclaration du lot pour le site et branchement de la validation (éteints par défaut : `epingles.surSite`).
    ...crochetsDuLot,
    depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux as never, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
  };
}

/** Numéro de ligne du lot (la première est la 1), borné par le format du lot. */
const NUMERO_LIGNE = /^[1-9][0-9]*$/;
const SHA256_HEXA = /^[a-f0-9]{64}$/i;
const MIME_VIDEO = "video/mp4" as const;

/**
 * Vidéos du lot (V1h) : « 1 » → { video, vignetteCle }, telles que `fabriquerEpingleDepuisVideo` les a déjà fabriquées
 * (la vidéo validée, la clé de stockage de la vignette). Absent = aucune vidéo (comportement image inchangé). Un champ
 * illisible refuse tout le lot, comme un JSON de lot faux : rien n'est lu ni écrit.
 */
function lireVideos(f: FormData): Record<number, MediaLigneVideo> | string {
  const brut = f.get("videos");
  if (brut === null || brut === "") return {};
  if (typeof brut !== "string") return "Le champ « videos » doit être un JSON { numéro: { video, vignetteCle } }.";
  let lu: unknown;
  try {
    lu = JSON.parse(brut);
  } catch {
    return "Le champ « videos » n'est pas un JSON lisible.";
  }
  if (!lu || typeof lu !== "object" || Array.isArray(lu)) return "Le champ « videos » doit être un objet { numéro: { video, vignetteCle } }.";
  const objetLu = lu as Record<string, unknown>;
  const sortie: Record<number, MediaLigneVideo> = {};
  for (const [numero, valeur] of Object.entries(objetLu)) {
    if (!NUMERO_LIGNE.test(numero) || Number(numero) > LOT_EPINGLES_LIGNES_MAX) return `videos : numéro de ligne « ${numero} » invalide.`;
    const media = lireMediaVideo(valeur);
    if (typeof media === "string") return `videos (ligne ${numero}) : ${media}`;
    sortie[Number(numero)] = media;
  }
  return sortie;
}

/** Une entrée { video, vignetteCle } contrôlée champ par champ ; une raison en français si elle ne convient pas. */
function lireMediaVideo(valeur: unknown): MediaLigneVideo | string {
  if (!valeur || typeof valeur !== "object" || Array.isArray(valeur)) return "objet { video, vignetteCle } attendu";
  const o = valeur as Record<string, unknown>;
  const vignetteCle = typeof o.vignetteCle === "string" ? o.vignetteCle.trim() : "";
  const v = o.video;
  if (!v || typeof v !== "object" || Array.isArray(v)) return "video : objet attendu";
  const w = v as Record<string, unknown>;
  const cle = typeof w.cle === "string" ? w.cle.trim() : "";
  const mime = typeof w.mime === "string" ? w.mime : "";
  const largeur = Number(w.largeur);
  const hauteur = Number(w.hauteur);
  const dureeSec = Number(w.dureeSec);
  const taille = Number(w.taille);
  const sha256 = typeof w.sha256 === "string" ? w.sha256 : "";
  const videoId = typeof w.videoId === "string" ? w.videoId.trim() : "";
  if (!cle) return "video : clé de stockage absente";
  if (mime !== MIME_VIDEO) return "video : mime « video/mp4 » attendu";
  if (!Number.isFinite(largeur) || largeur <= 0 || !Number.isFinite(hauteur) || hauteur <= 0) return "video : dimensions illisibles";
  if (!Number.isFinite(dureeSec) || dureeSec <= 0) return "video : durée illisible";
  if (!Number.isFinite(taille) || taille <= 0) return "video : taille illisible";
  if (!SHA256_HEXA.test(sha256)) return "video : empreinte (sha256) absente ou illisible";
  if (!videoId) return "video : identifiant de la vidéo du Studio manquant";
  if (!vignetteCle) return "vignetteCle : clé de stockage absente";
  return { video: { cle, mime: MIME_VIDEO, largeur, hauteur, dureeSec, taille, sha256, videoId }, vignetteCle };
}

function lireSaisie(f: FormData): SaisieLot | string {
  const json = f.get("json");
  if (typeof json !== "string" || new TextEncoder().encode(json).length > LOT_EPINGLES_OCTETS_MAX) return "Le fichier est absent ou dépasse 1 Mo.";
  const compte = String(f.get("compte") ?? "").trim();
  const jourDepart = String(f.get("jourDepart") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(compte)) return "Choisissez le compte Pinterest.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jourDepart)) return "Choisissez le jour de départ.";
  const videos = lireVideos(f);
  if (typeof videos === "string") return videos;
  const liste = (nom: string) => String(f.get(nom) ?? "").split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
  return { json, compte, jourDepart, heures: liste("heures").filter((h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h)), joursExclus: liste("joursExclus"), alternerTableaux: f.get("alterner") === "on", ...(Object.keys(videos).length ? { videos } : {}) };
}

/** Étape 2 : analyse à blanc (rien n'est écrit). */
export async function analyserLotAction(_: EtatImport, f: FormData): Promise<EtatImport> {
  await exigerSession();
  const s = lireSaisie(f);
  if (typeof s === "string") return { erreur: s };
  return { rapport: await analyserLot(await deps(), s) };
}

/** Étape 3 : prépare le dépôt d'UNE image du lot (signature seulement ; les octets vont du navigateur au stockage). */
export async function preparerDepotImageAction(nom: string, mime: string, taille: number, empreinteLot: string): Promise<{ fichierId: string; cle: string; idEnvoi?: string; simulation: boolean; tailleMorceau: number }> {
  await exigerSession();
  return commencerEnvoi({ nom, mime, taille, typeEntite: "epingle", entiteId: `lot-${String(empreinteLot).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40)}` });
}

/** Étape 4 : « Créer N épingles au calendrier » (un seul lot d'écritures). */
export async function importerLotAction(_: EtatImport, f: FormData): Promise<EtatImport> {
  await exigerSession();
  const s = lireSaisie(f);
  if (typeof s === "string") return { erreur: s };
  const d = await deps();
  const resultat = await importerLot(d, s);
  revalidatePath("/calendrier");
  return { rapport: resultat.rapport, resultat, apercus: await apercusDuLot(d, resultat.creneauIds, s.compte), resume: await resumeLot(d, resultat.creneauIds) };
}

/** Aperçu de chaque épingle créée (lecture seule). Une épingle dont la lecture échoue est montrée sans image, jamais omise. */
async function apercusDuLot(d: DepsLot, creneauIds: string[], compte: string): Promise<ApercuLot[]> {
  if (!creneauIds.length) return [];
  const domaine = await d.domaineSite();
  const canaux = await d.canaux();
  const sortie: ApercuLot[] = [];
  for (const id of creneauIds) {
    const c = await d.depots.creneaux.obtenir(id).catch(() => undefined);
    const e = c?.visuelId ? await epingleDuVisuel(c.visuelId, domaine).catch(() => null) : null;
    if (!c || !e) continue;
    const canal = canaux.find((x) => x.id === c.compteCible && x.id.startsWith(`${compte}:pin:`));
    const tableau = canal ? canal.nom.split(" · ").slice(1).join(" · ").trim() : "";
    sortie.push({ creneauId: id, imageUrl: e.imageUrl, titre: e.titre, description: c.textes?.pinterest?.texte ?? "", texteAlternatif: e.texteAlternatif, lien: e.lien, tableau: tableau || "—", contenuIA: e.contenuIA, domaine });
  }
  return sortie;
}

/** Étape 5 : « Valider ce lot ». Aucun appel Zernio. */
export async function validerLotAction(_: EtatImport, f: FormData): Promise<EtatImport> {
  await exigerSession();
  const ids = String(f.get("creneaux") ?? "").split(",").map((x) => x.trim()).filter((x) => /^cre_vis_[A-Za-z0-9_-]{1,100}$/.test(x)).slice(0, 500);
  if (!ids.length) return { erreur: "Aucun créneau à valider." };
  const validation = await validerLot(await deps(), ids, validerParLeFondateur);
  revalidatePath("/calendrier");
  return { validation };
}

/** St-3 · « Tout renvoyer » : remet en file toutes les épingles éligibles pour le site (le site répond « déjà reçu » pour celles qu'il a). Éteint par défaut. */
export async function toutRenvoyerSurLeSiteAction(): Promise<{ remis: number } | { eteint: true }> {
  await exigerSession();
  const r = await (await import("@/services/epingles/ecart-site")).toutRenvoyer();
  return r.saute ? { eteint: true } : { remis: r.remis };
}

/** St-4 · rattrapage des épingles déjà faites : ESSAI par défaut (listes, aucune écriture) ; envoi réel seulement avec `reel: true` ET l'interrupteur allumé. */
export async function rattraperEpinglesSurLeSiteAction(reel = false) {
  await exigerSession();
  const r = await (await import("@/services/epingles/rattrapage")).rattraperEpinglesSurSite({ reel: reel === true });
  const taille = (l: unknown[]) => l.length;
  return { mode: r.mode, ...(r.saute ? { saute: r.saute } : {}), misEnFile: r.misEnFile, listes: r, compte: { eligibles: taille(r.eligibles), photoWilliams: taille(r.photoWilliams), tiersAvecCredit: taille(r.tiersAvecCredit), tiersSansCredit: taille(r.tiersSansCredit), sujetFaibleAVerifier: taille(r.sujetFaibleAVerifier), sujetFaibleGardee: taille(r.sujetFaibleGardee), sansEmplacement: taille(r.sansEmplacement), sansImage: taille(r.sansImage), autres: taille(r.autres) } };
}

/** Rattrapage · déclarer VOLONTAIREMENT d'anciennes épingles (maison, sans personne). Essai par défaut : rien n'est écrit. Ne met rien en file, n'allume rien. */
export async function declarerAnciennesEpinglesAction(reel = false, visuelIds: string[] = [], attestation = false) {
  await exigerSession();
  const ids = (Array.isArray(visuelIds) ? visuelIds : []).filter((x): x is string => typeof x === "string").slice(0, 500);
  const r = await (await import("@/services/epingles/declaration-anciennes")).declarerAnciennesEpingles({ reel: reel === true, attestation: attestation === true, visuelIds: ids, imageLisible: async (id) => !!(await epingleDuVisuel(id, "").catch(() => null))?.imageUrl });
  // Image de chaque ligne (URL signée du stockage, comme l'aperçu du lot) ; illisible = null : la case reste bloquée.
  const avecImage = async (l: (typeof r.declarables)[number]) => ({ ...l, imageUrl: (await epingleDuVisuel(l.visuelId, "").catch(() => null))?.imageUrl ?? null });
  return { ...r, declarables: await Promise.all(r.declarables.map(avecImage)), refusees: await Promise.all(r.refusees.map(avecImage)) };
}
