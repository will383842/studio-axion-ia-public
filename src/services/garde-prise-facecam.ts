/**
 * X-18b : GARDE DES PRISES. Les prises brutes ne s'accumulent pas, et rien ne part sans un oui.
 *
 * Trois verrous : rien n'est proposé sans durée réglée (`facecam.gardeJours.prises`, vide) ; rien ne part sans un « oui » ;
 * et même après un oui, le mode par défaut est l'ESSAI À BLANC. Un DELETE ne part que si, à l'instant même : production,
 * mode « reel », durée réglée, seau de secours configuré, vidéo finie présente, clé figée au oui ET encore propre à cette
 * vidéo. Les journaux ne portent ni clé ni adresse.
 */
import "server-only";
import { clePriseValide, demandePrise, echeance, JOURS_AVIS, lireJoursGarde, modeReel, type EtatGardePrise, type InventaireEffacement, type Presence } from "@/domaine/garde-prise";
import type { Depot } from "@/domaine/depots";
import type { Id, Video } from "@/domaine/types";
import { effacerPrise, presencePrise, seauxDePrise } from "@/fournisseurs/r2/prise-facecam";
import { configR2, type ConfigR2 } from "@/fournisseurs/r2/stockage";
import { lireReprise, partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { creerVerrou, depots, ecrireParametre, ErreurStudio, journaliser, lireParametre, maintenant } from "./_commun";
import { exigerSession } from "./auth";
import { creerNotification } from "./notifications";
import { lireReglageFacecam } from "./reglages-facecam";

const JOUR_MS = 86_400_000;
const REVUE_MS = 36 * 3_600_000;
/** Les propositions sont revues au plus une fois par heure (la boucle, elle, tourne en continu). */
const PASSAGE_MIN_MS = 3_600_000;
const CLE_PASSAGE = "facecam.gardePrise.passage";
const ESSAIS_MAX = 3;
const cleEtat = (videoId: Id) => `facecam.gardePrise.${videoId}`;
/** Sous le même préfixe : part avec la vidéo. */
const cleAvis = (videoId: Id) => `facecam.gardePrise.avis.${videoId}`;

const REFUS_EFFACEE = "La prise a été effacée : renvoyez-la pour changer les coupes, le son, l'image ou les formats.";

type PriseEntree = { rushId?: Id; fichierId?: Id; partie?: string };
const prisesDe = (v: Video) => ((v.entrees as { prises?: PriseEntree[] } | undefined)?.prises ?? []).filter((p): p is PriseEntree & { fichierId: Id } => !!p.fichierId);

const lireEtat = (videoId: Id) => lireParametre<EtatGardePrise | null>(cleEtat(videoId), null);
const ecrireEtat = async (videoId: Id, etat: EtatGardePrise) => (await ecrireParametre(cleEtat(videoId), etat), etat);

const envPrise = () => (process.env.NODE_ENV === "production" ? "prod" : "dev");
const joursRegles = async () => lireJoursGarde(await lireReglageFacecam("facecam.gardeJours.prises"));
/** Le mode réel EFFECTIF : jamais hors production (une base d'essai peut citer une vraie clé). */
const reelAllume = async () => process.env.NODE_ENV === "production" && modeReel(await lireReglageFacecam("facecam.gardeJours.mode"));

/** Les deux seaux, seulement si un effacement est permis MAINTENANT. Relu avant chaque DELETE. */
async function permisDEffacer() {
  if ((await joursRegles()) === null || !(await reelAllume())) return null;
  return seauxDePrise();
}

async function videoFacecam(videoId: Id): Promise<Video> {
  const video = await depots().videos.obtenir(videoId);
  if (!video) throw new ErreurStudio("INTROUVABLE", "Vidéo introuvable.");
  if (video.formatId !== "facecam") throw new ErreurStudio("FORMAT", "La garde des prises concerne les vidéos face caméra.");
  return video;
}

/* ------------------------------------------------------------------ */
/* Inventaire (lecture seule)                                          */
/* ------------------------------------------------------------------ */

/** Collections qui ne « se servent » jamais d'une prise : les fiches elles-mêmes, le journal, la cloche. */
const SANS_USAGE = new Set(["fichiers", "rushs", "evenements", "notifications"]);

/** Le texte de tout ce qui, HORS de cette vidéo, peut citer une prise. */
async function texteDesAutres(videoId: Id): Promise<string> {
  const d = depots();
  const versions = new Set((await d.versions.lister((x) => x.videoId === videoId)).map((x) => x.id));
  const textes: string[] = [];
  for (const collection of Object.keys(d) as (keyof typeof d)[]) {
    if (SANS_USAGE.has(collection)) continue;
    for (const doc of await (d[collection] as unknown as Depot<{ id: string } & Record<string, unknown>>).lister()) {
      if ((collection === "videos" && doc.id === videoId) || doc.videoId === videoId || doc.cibleId === videoId || (typeof doc.versionId === "string" && versions.has(doc.versionId))) continue;
      if (collection === "parametres" && (doc.id.startsWith("facecam.gardePrise.") || doc.id.endsWith(`.${videoId}`))) continue;
      textes.push(JSON.stringify(doc));
    }
  }
  return textes.join("\n");
}

async function presence(seau: ConfigR2 | null | undefined, cle: string): Promise<{ presence: Presence; octets: number }> {
  return seau ? presencePrise(seau, cle) : { presence: "inconnu", octets: 0 };
}

/** Ce qui partirait, et ce qui est gardé (et pourquoi). N'écrit rien, n'efface rien. */
export async function inventorierPrise(videoId: Id): Promise<InventaireEffacement> {
  const d = depots();
  const video = await videoFacecam(videoId);
  const prises = prisesDe(video);
  const principal = configR2();
  const secours = seauxDePrise()?.secours;
  const autres = await texteDesAutres(videoId);
  const aEffacer: InventaireEffacement["aEffacer"] = [];
  const gardees = new Map<InventaireEffacement["gardees"][number]["raison"], number>();
  const garder = (raison: InventaireEffacement["gardees"][number]["raison"]) => gardees.set(raison, (gardees.get(raison) ?? 0) + 1);
  const vues = new Set<string>();
  for (const { fichierId } of prises) {
    const fichier = await d.fichiers.obtenir(fichierId);
    const cle = fichier?.cleStockage;
    if (!cle || vues.has(cle)) continue;
    vues.add(cle);
    // Tous les noms sous lesquels ce même objet peut être cité : sa clé, ses fiches, ses rushs.
    const fiches = (await d.fichiers.lister((f) => f.cleStockage === cle)).map((f) => f.id);
    const rushs = (await d.rushs.lister((r) => fiches.includes(r.fichierId))).map((r) => r.id);
    const memes = prises.filter((p) => fiches.includes(p.fichierId));
    const noms = [cle, ...fiches, ...rushs, ...memes.flatMap((p) => (p.rushId ? [p.rushId] : []))];
    if (!clePriseValide(cle) || !cle.startsWith(`studio/${envPrise()}/`)) garder("hors-convention");
    else if (memes.some((p) => p.partie && p.partie !== "version")) garder("par-parties");
    else if (noms.some((n) => autres.includes(n))) garder("partagee");
    else {
      const [a, b] = await Promise.all([presence(principal, cle), presence(secours, cle)]);
      aEffacer.push({ cle, octets: a.octets || b.octets || (a.presence === "absent" && b.presence === "absent" ? 0 : (fichier.taille ?? 0)), principal: a.presence, secours: b.presence });
    }
  }
  return { aEffacer, gardees: [...gardees].map(([raison, nombre]) => ({ raison, nombre })) };
}

/** Les clés qui ne sont pas déjà absentes des deux seaux. */
const encoreLa = (i: InventaireEffacement) => i.aEffacer.filter((x) => x.principal !== "absent" || x.secours !== "absent");

/* ------------------------------------------------------------------ */
/* Qui est concerné                                                    */
/* ------------------------------------------------------------------ */

/** Fin du dernier travail réussi d'une vidéo prête et au repos ; null : pas concernée. Aucun appel au stockage. */
async function finieLe(video: Video): Promise<string | null> {
  if (video.formatId !== "facecam" || video.statut !== "prete" || video.corbeilleLe || !video.versionChoisieId) return null;
  const travaux = await depots().travaux.lister((t) => t.cibleId === video.id);
  if (travaux.some((t) => t.statut === "en_file" || t.statut === "en_cours")) return null;
  const fins = travaux.filter((t) => t.statut === "termine" && t.termineLe).map((t) => t.termineLe!);
  return fins.sort().at(-1) ?? null;
}

/** La version choisie a-t-elle TOUS ses fichiers finis dans le seau principal, non vides, distincts de la prise ? */
async function videoFinieLa(video: Video): Promise<boolean> {
  const d = depots();
  const principal = configR2();
  if (!principal || !video.versionChoisieId) return false;
  const sorties = await d.sorties.lister((s) => s.versionId === video.versionChoisieId);
  if (!sorties.length) return false;
  const prises = new Set((await Promise.all(prisesDe(video).map((p) => d.fichiers.obtenir(p.fichierId)))).map((f) => f?.cleStockage));
  for (const s of sorties) {
    const f = await d.fichiers.obtenir(s.fichierId);
    if (!f || prises.has(f.cleStockage)) return false;
    const p = await presencePrise(principal, f.cleStockage);
    if (p.presence !== "present" || p.octets <= 0) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Réponses de la personne                                             */
/* ------------------------------------------------------------------ */

const go = (octets: number) => (octets / 1_000_000_000).toFixed(1).replace(".", ",");

async function noter(videoId: Id, fichiers: number, octets: number, seau: string, resultat: string): Promise<void> {
  const message = `Prise de la vidéo ${videoId} : ${fichiers} fichier(s), ${go(octets)} Go, ${seau} : ${resultat}.`;
  console.info(`[garde des prises] ${message}`);
  await journaliser("garde-prise", message, { type: "video", id: videoId });
}

/** Le verrou de la vidéo (chargé à l'appel : la fabrication appellera `exigerPrise`). */
async function sousVerrouDeLaVideo<T>(videoId: Id, f: () => Promise<T>): Promise<T> {
  const { sousVerrouVideo } = await import("./fabrication");
  return sousVerrouVideo(videoId, f);
}

/** « Oui, effacer » (ou « Réessayer ») et « Non, garder ». Aucun effacement ici : la boucle s'en charge. */
export async function repondreEffacementPrise(videoId: Id, reponse: "oui" | "non"): Promise<EtatGardePrise> {
  await exigerSession();
  await videoFacecam(videoId);
  return sousVerrouDeLaVideo(videoId, async () => {
    const video = await videoFacecam(videoId);
    const etat = await lireEtat(videoId);
    if (!etat) throw new ErreurStudio("PAS_DE_QUESTION", "Aucune question n'est posée pour cette prise.");
    if (reponse === "non") {
      if (etat.statut === "a-effacer" || etat.statut === "effacee") throw new ErreurStudio("TROP_TARD", "L'effacement de cette prise est déjà lancé.");
      const jours = (await joursRegles()) ?? 30;
      return ecrireEtat(videoId, { statut: "gardee", jusquAu: new Date(Date.parse(maintenant()) + jours * JOUR_MS).toISOString() });
    }
    // Un second oui (double toucher, deux onglets) rend l'état déjà écrit.
    if (etat.statut === "a-effacer" || etat.statut === "effacee") return etat;
    if (etat.statut === "echec") {
      return (await permisDEffacer()) ? ecrireEtat(videoId, { statut: "a-effacer", ouiLe: etat.ouiLe, cles: etat.cles, restes: etat.restes, essais: 0 }) : etat;
    }
    if (etat.statut !== "demandee") throw new ErreurStudio("PAS_DE_QUESTION", "Aucune question n'est posée pour cette prise.");
    if ((await finieLe(video)) === null || !(await videoFinieLa(video))) throw new ErreurStudio("VIDEO_PAS_PRETE", "La vidéo finie n'est pas disponible : la prise est gardée.");
    const inventaire = await inventorierPrise(videoId);
    const cles = encoreLa(inventaire);
    // Essai à blanc (mode par défaut), secours manquant, ou rien à effacer : tout le chemin, sauf la ligne qui efface.
    if (!(await permisDEffacer()) || !cles.length) {
      await noter(videoId, cles.length, cles.reduce((n, x) => n + x.octets, 0), "les deux seaux", "essai à blanc, rien n'a été effacé");
      return ecrireEtat(videoId, { statut: "demandee", le: etat.le, aBlanc: inventaire });
    }
    return ecrireEtat(videoId, { statut: "a-effacer", ouiLe: maintenant(), cles: cles.map((x) => x.cle), essais: 0 });
  });
}

/** Chat : « garde ma prise » vaut « Non, garder » ; « efface ma prise » n'efface RIEN, montre la carte. Aucun appel à Claude. */
export async function demandeDePriseAuChat(videoId: Id, texte: string): Promise<string | null> {
  const demande = demandePrise(texte);
  if (!demande) return null;
  await exigerSession();
  await videoFacecam(videoId);
  return sousVerrouDeLaVideo(videoId, async () => {
    const etat = await lireEtat(videoId);
    if (etat?.statut === "effacee") return "La prise de cette vidéo est déjà effacée.";
    if (etat?.statut === "a-effacer") return "L'effacement de la prise est déjà lancé.";
    if (demande === "garder") {
      const jours = (await joursRegles()) ?? 30;
      await ecrireEtat(videoId, { statut: "gardee", jusquAu: new Date(Date.parse(maintenant()) + jours * JOUR_MS).toISOString() });
      return "La prise est gardée.";
    }
    if (!etat || etat.statut === "gardee") await ecrireEtat(videoId, { statut: "demandee", le: maintenant() });
    return "Touchez « Oui, effacer » sur la page de la vidéo.";
  });
}

/* ------------------------------------------------------------------ */
/* La boucle (sans session)                                            */
/* ------------------------------------------------------------------ */

/** Avis 7 jours avant, question au jour dit, puis plus aucune relance. */
async function proposer(video: Video, jours: number): Promise<void> {
  const etat = await lireEtat(video.id);
  if (etat?.statut === "demandee" || etat?.statut === "a-effacer" || etat?.statut === "echec") return;
  // Après un effacement contrôlé : seulement si une prise a été renvoyée depuis.
  if (etat?.statut === "effacee") {
    if (!etat.revu) return;
    const fiches = await Promise.all(prisesDe(video).map((p) => depots().fichiers.obtenir(p.fichierId)));
    if (!fiches.some((f) => f?.statut === "pret" && !etat.cles.includes(f.cleStockage))) return;
  }
  const fin = await finieLe(video);
  if (!fin || !prisesDe(video).length) return;
  const cible = etat?.statut === "gardee" ? etat.jusquAu : echeance(fin, jours).question;
  const instant = Date.parse(maintenant());
  const avis = await lireParametre<{ pour: string; le: string } | null>(cleAvis(video.id), null);
  const avisFait = avis?.pour === cible ? avis : null;
  if (instant < Date.parse(cible) - JOURS_AVIS * JOUR_MS) return;
  // L'avis garde toujours ses 7 jours d'avance, même sur une vidéo ancienne.
  if (avisFait && instant < Math.max(Date.parse(cible), Date.parse(avisFait.le) + JOURS_AVIS * JOUR_MS)) return;
  if (!(await videoFinieLa(video))) return;
  const inventaire = await inventorierPrise(video.id);
  if (!inventaire.aEffacer.length) return;
  if (!encoreLa(inventaire).length) {
    await ecrireEtat(video.id, { statut: "effacee", le: maintenant(), cles: inventaire.aEffacer.map((x) => x.cle), revu: true });
    return;
  }
  const lien = `/videos/${video.id}`;
  if (!avisFait) {
    await ecrireParametre(cleAvis(video.id), { pour: cible, le: maintenant() });
    await creerNotification({ type: "info", titre: "Effacer la prise ?", message: `Dans 7 jours, le studio vous demandera s'il peut effacer la prise de « ${video.titre} ». Rien ne part sans votre oui.`, lien });
    return;
  }
  await ecrireEtat(video.id, { statut: "demandee", le: maintenant() });
  await creerNotification({ type: "info", titre: "Effacer la prise ?", message: `Le studio vous demande s'il peut effacer la prise de « ${video.titre} ». Rien ne part sans votre oui.`, lien });
}

/** Principal D'ABORD (l'inverse laisserait la sauvegarde de nuit recopier la prise), chaque DELETE vérifié. */
async function effacerDansLesDeux(cle: string, seulement?: "secours"): Promise<boolean> {
  for (const nom of seulement ? (["secours"] as const) : (["principal", "secours"] as const)) {
    const seaux = await permisDEffacer();
    if (!seaux) return false;
    try {
      await effacerPrise(seaux[nom], cle);
    } catch (e) {
      console.error(`[garde des prises] ${nom} : ${e instanceof Error ? e.message : "échec"}`);
      return false;
    }
    if ((await presencePrise(seaux[nom], cle)).presence !== "absent") return false;
    if (nom === "principal") {
      for (const f of await depots().fichiers.lister((x) => x.cleStockage === cle)) await depots().fichiers.modifier(f.id, { statut: "refuse" });
    }
  }
  return true;
}

/** Un oui reçu : les clés figées, une par une. Rend vrai si la vidéo a été traitée. */
async function effacerVideo(videoId: Id): Promise<boolean> {
  return sousVerrouDeLaVideo(videoId, async () => {
    const etat = await lireEtat(videoId);
    const video = await depots().videos.obtenir(videoId);
    if (etat?.statut !== "a-effacer" || !video || !(await permisDEffacer())) return false;
    if ((await finieLe(video)) === null || !(await videoFinieLa(video))) return false;
    let cles = etat.cles;
    let restes = etat.restes ?? etat.cles;
    let octets = 0;
    const echecs: string[] = [];
    let gardees = 0;
    for (const cle of [...restes]) {
      // Elle est dans la liste figée ET dans un inventaire refait à l'instant, sinon gardée.
      const la = (await inventorierPrise(videoId)).aEffacer.find((x) => x.cle === cle);
      if (!la) {
        gardees++;
        cles = cles.filter((c) => c !== cle);
      } else if (await effacerDansLesDeux(cle)) octets += la.octets;
      else {
        echecs.push(cle);
        continue;
      }
      // Écrit à chaque clé : un redémarrage reprend les clés restantes, rien d'autre.
      restes = restes.filter((c) => c !== cle);
      await ecrireEtat(videoId, { ...etat, cles, restes });
    }
    const effacees = etat.cles.length - gardees - echecs.length;
    await noter(videoId, effacees, octets, "principal puis secours", `${effacees} effacé(s), ${gardees} gardé(s), ${echecs.length} en échec`);
    if (echecs.length) {
      const essais = etat.essais + 1;
      if (essais >= ESSAIS_MAX) await ecrireEtat(videoId, { statut: "echec", ouiLe: etat.ouiLe, cles, restes: echecs, message: "La prise n'a pas pu être effacée. Réessayez." });
      else await ecrireEtat(videoId, { statut: "a-effacer", ouiLe: etat.ouiLe, cles, restes: echecs, essais });
    } else if (cles.length) await ecrireEtat(videoId, { statut: "effacee", le: maintenant(), cles });
    else {
      // Tout est devenu partagé : rien n'est « effacé ».
      const jours = (await joursRegles()) ?? 30;
      await ecrireEtat(videoId, { statut: "gardee", jusquAu: new Date(Date.parse(maintenant()) + jours * JOUR_MS).toISOString() });
    }
    return true;
  });
}

/** 36 h après : la sauvegarde de nuit a pu lire la prise juste avant. Revenue dans le secours : effacée une fois. */
async function revoirVideo(videoId: Id): Promise<boolean> {
  return sousVerrouDeLaVideo(videoId, async () => {
    const etat = await lireEtat(videoId);
    const seaux = await permisDEffacer();
    if (etat?.statut !== "effacee" || etat.revu || !seaux || Date.parse(maintenant()) - Date.parse(etat.le) < REVUE_MS) return false;
    const echecs: string[] = [];
    for (const cle of etat.cles) {
      const p = (await presencePrise(seaux.secours, cle)).presence;
      if (p === "inconnu") return false; // on repassera
      if (p === "absent") continue;
      if (!(await inventorierPrise(videoId)).aEffacer.some((x) => x.cle === cle)) continue; // citée ailleurs depuis : gardée
      const fait = await effacerDansLesDeux(cle, "secours");
      await noter(videoId, 1, 0, "secours", fait ? "revenue, effacée de nouveau" : "revenue, non effacée");
      if (!fait) echecs.push(cle);
    }
    if (echecs.length) await ecrireEtat(videoId, { statut: "echec", ouiLe: etat.le, cles: etat.cles, restes: echecs, message: "La copie de secours de la prise n'a pas pu être effacée. Réessayez." });
    else await ecrireEtat(videoId, { ...etat, revu: true });
    return true;
  });
}

const unSeulPassage = creerVerrou();

/** Appelée par la boucle de fond : propose, puis efface UNE vidéo à la fois (après un oui, en mode réel seulement). */
export async function avancerGardePrises(): Promise<void> {
  await unSeulPassage(async () => {
    const jours = await joursRegles();
    if (jours === null) return;
    const videos = await depots().videos.lister((v) => v.formatId === "facecam");
    const sansArret = async (videoId: Id, f: () => Promise<unknown>) => {
      try {
        return await f();
      } catch (e) {
        console.error(`[garde des prises] vidéo ${videoId}`, e instanceof Error ? e.message : "échec");
        return false;
      }
    };
    const dernier = await lireParametre<string | null>(CLE_PASSAGE, null);
    if (!dernier || Date.parse(maintenant()) - Date.parse(dernier) >= PASSAGE_MIN_MS) {
      await ecrireParametre(CLE_PASSAGE, maintenant());
      for (const v of videos) await sansArret(v.id, () => proposer(v, jours));
    }
    if (!(await permisDEffacer())) return;
    const etats = await Promise.all(videos.map(async (v) => ({ id: v.id, etat: await lireEtat(v.id) })));
    const ouis = etats.flatMap(({ id, etat }) => (etat?.statut === "a-effacer" ? [{ id, le: etat.ouiLe }] : [])).sort((a, b) => a.le.localeCompare(b.le));
    for (const { id } of ouis) if (await sansArret(id, () => effacerVideo(id))) return;
    for (const { id, etat } of etats) if (etat?.statut === "effacee" && !etat.revu && (await sansArret(id, () => revoirVideo(id)))) return;
  });
}

/* ------------------------------------------------------------------ */
/* Ce que lisent les retouches et les écrans                           */
/* ------------------------------------------------------------------ */

/**
 * À appeler AVANT toute réservation d'une retouche, d'un format ou d'une reprise. Prise effacée (ou en train de l'être) :
 * seule passe une retouche dont tout ce qui est à refaire est l'habillage (texte, sous-titres, cartes).
 */
export async function exigerPrise(videoId: Id, entrees?: Record<string, unknown>): Promise<void> {
  const etat = await lireEtat(videoId);
  if (!etat) return;
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  if (!video) return;
  const version = video.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  const deLaVersion = (version?.commande.prises ?? []).map((p) => p.cle);
  const fiches = await Promise.all(prisesDe(video).map((p) => d.fichiers.obtenir(p.fichierId)));
  const utilisees = deLaVersion.length ? deLaVersion : fiches.flatMap((f) => (f ? [f.cleStockage] : []));
  const parties = etat.statut === "a-effacer" || etat.statut === "effacee" ? etat.cles : [];
  const effacees = await d.fichiers.lister((f) => f.statut === "refuse" && utilisees.includes(f.cleStockage) && clePriseValide(f.cleStockage));
  if (!effacees.length && !utilisees.some((c) => parties.includes(c))) return;
  if (entrees && version) {
    const avant = lireReprise(version.projetMontage)?.signature;
    const aRefaire = partiesARefaire(avant, signatureMontage(entrees, version.commande.styles?.styleVerrouille));
    if ([...aRefaire].every((p) => p === "habillage")) return;
  }
  throw new ErreurStudio("PRISE_EFFACEE", REFUS_EFFACEE);
}

/** La carte de la page d'une vidéo (null : rien à montrer). */
export async function vueGardePrise(videoId: Id): Promise<{ etat: EtatGardePrise; octets: number; secoursAbsent: boolean } | null> {
  await exigerSession();
  const etat = await lireEtat(videoId);
  if (!etat) return null;
  const video = await depots().videos.obtenir(videoId);
  const fiches = video ? await Promise.all([...new Set(prisesDe(video).map((p) => p.fichierId))].map((id) => depots().fichiers.obtenir(id))) : [];
  const octets = fiches.reduce((n, f) => n + (f?.statut === "pret" && clePriseValide(f.cleStockage) ? f.taille : 0), 0);
  return { etat, octets, secoursAbsent: seauxDePrise() === null };
}

/** La ligne des réglages. */
export async function reglagesGardePrises(): Promise<{ jours: number | null; reel: boolean }> {
  await exigerSession();
  return { jours: await joursRegles(), reel: await reelAllume() };
}
