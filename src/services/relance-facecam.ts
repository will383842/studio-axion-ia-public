/**
 * X-06 — les montages face caméra refusés au lancement sont notés, puis relancés par la boucle de fond. Serveur
 * seulement, sans session. Réglage `facecam.relanceAuto`, éteint par défaut : rien n'est noté ni relancé.
 */
import "server-only";
import { CODES_SANS_RELANCE, DUREE_RELANCE_MAX_H, phraseRelance, prochainEssai, type AttenteMontage } from "@/domaine/relance-facecam";
import type { Id, Video } from "@/domaine/types";
import { bailTenu } from "@/donnees/memoire";
import { depots, ecrireParametre, ErreurStudio, fournisseurSimule, journaliser, maintenant, sousVerrou } from "./_commun";
import { lireReglageFacecam } from "./reglages-facecam";
import type { PrisesVideo } from "./tournage";

const CLE = "facecam.attentesMontage";
/** Un passage par minute au plus : la boucle tourne toutes les 5 secondes. */
const INTERVALLE_PASSAGE_MS = 60_000;
let dernierPassageMs = Number.NEGATIVE_INFINITY;

type Attentes = Record<Id, AttenteMontage>;

const allume = () => lireReglageFacecam<boolean>("facecam.relanceAuto");
const lireAttentes = () => lireReglageFacecam<Attentes>(CLE);

/** Écrit l'attente d'une vidéo (`null` : la retire). `siDepuis` : seulement si elle n'a pas été remplacée entre-temps. */
async function ecrireAttente(videoId: Id, attente: AttenteMontage | null, siDepuis?: string): Promise<boolean> {
  return sousVerrou(async () => {
    const toutes = await lireAttentes();
    if (siDepuis && toutes[videoId]?.depuis !== siDepuis) return false;
    if (attente) toutes[videoId] = attente;
    else delete toutes[videoId];
    await ecrireParametre(CLE, toutes);
    return true;
  });
}

export async function noterAttente(videoId: Id, varianteId: Id, e: { code: string; message: string }): Promise<void> {
  if (!(await allume()) || CODES_SANS_RELANCE.includes(e.code)) return;
  const a: AttenteMontage = { genre: "refus", varianteId, code: e.code, raison: e.message, depuis: maintenant(), essais: 0, prochain: null };
  await ecrireAttente(videoId, { ...a, prochain: prochainEssai(a, Date.parse(a.depuis)) });
}

/** La vidéo n'attend plus rien : disparue, mise de côté, déjà choisie, ou un montage a été lancé depuis le refus. */
async function plusEnAttente(videoId: Id, a: AttenteMontage, video: Video | null): Promise<boolean> {
  if (!video || video.corbeilleLe || video.statut === "archivee" || video.statut === "annulee" || video.versionChoisieId) return true;
  return !!(await depots().travaux.trouver((t) => t.cibleId === videoId && (t.statut === "en_cours" || t.statut === "en_file" || t.creeLe >= a.depuis)));
}

export async function attenteDeLaVideo(videoId: Id): Promise<AttenteMontage | null> {
  if (!(await allume())) return null;
  const a = (await lireAttentes())[videoId];
  if (!a || (await plusEnAttente(videoId, a, await depots().videos.obtenir(videoId)))) return null;
  return a;
}

/**
 * Les deux contrôles de « Monter ma prise » (`monterJeLis`, qui exige une session), puis le lancement.
 * Le moteur d'essai ne remplace jamais une vraie prise par une vidéo de démonstration.
 */
async function lancer(videoId: Id, video: Video): Promise<void> {
  if (!(video.entrees as Partial<PrisesVideo>).prises?.some((p) => !p.ratee)) throw new ErreurStudio("SANS_PRISE", "Filmez d'abord cette version.");
  const { decisionJeLis } = await import("./reglages");
  const jeLis = await decisionJeLis(video.formatId);
  if (jeLis.moteurId === "simulation" && !(await fournisseurSimule("stockage"))) {
    const geste = jeLis.manque ? `Reliez d'abord ${jeLis.manque} (Réglages › Connexions).` : "Allumez « Vidéos “je lis” montées pour de vrai » (Réglages › Connexions › Montage).";
    throw new ErreurStudio("JE_LIS_ETEINT", `Votre prise serait remplacée par une vidéo de démonstration. ${geste}`);
  }
  const { lancerFabricationConfirmee } = await import("./fabrication");
  await lancerFabricationConfirmee(videoId, { confirme: false });
}

/** Plus de relance seule : une notification, une seule fois. */
async function abandonner(videoId: Id, a: AttenteMontage, video: Video): Promise<void> {
  const fin: AttenteMontage = { ...a, prochain: null, prevenu: true };
  if (!(await ecrireAttente(videoId, fin, a.depuis))) return;
  const { creerNotification } = await import("./notifications");
  await creerNotification({ type: "echec", titre: "Votre vidéo attend son montage", message: phraseRelance(fin), lien: `/videos/${videoId}`, estDemo: video.estDemo });
}

/** Un passage : les attentes périmées sont retirées, et UNE relance au plus est tentée, la plus ancienne d'abord. */
export async function relancerVideosEnAttente(maintenantMs: number = Date.now()): Promise<{ relancees: number }> {
  const rien = { relancees: 0 };
  if (!(await allume())) return rien;
  if (maintenantMs >= dernierPassageMs && maintenantMs - dernierPassageMs < INTERVALLE_PASSAGE_MS) return rien;
  dernierPassageMs = maintenantMs;
  // Même garde que la file (`lireTravauxAAvancer`) : rien ne part pendant une mise en ligne.
  const { CLE_PAUSE_MISE_EN_LIGNE } = await import("./travaux");
  if (await bailTenu(CLE_PAUSE_MISE_EN_LIGNE)) return rien;

  const attentes = Object.entries(await lireAttentes()).sort(([, a], [, b]) => a.depuis.localeCompare(b.depuis));
  let tentee = false;
  let relancees = 0;
  for (const [videoId, a] of attentes) {
    const video = await depots().videos.obtenir(videoId);
    const variante = a.varianteId ? await depots().variantes.obtenir(a.varianteId) : null;
    if (!video || (a.varianteId && (!variante || variante.archiveLe)) || (await plusEnAttente(videoId, a, video))) {
      await ecrireAttente(videoId, null, a.depuis);
      continue;
    }
    if (a.genre !== "refus" || a.prevenu) continue;
    if (maintenantMs - Date.parse(a.depuis) >= DUREE_RELANCE_MAX_H * 3_600_000) {
      await abandonner(videoId, a, video);
      continue;
    }
    if (a.prochain === null || tentee || Date.parse(a.prochain) > maintenantMs) continue;
    tentee = true;
    const essais = a.essais + 1;
    try {
      await lancer(videoId, video);
      await ecrireAttente(videoId, null, a.depuis);
      await journaliser("fabrication", `Montage relancé seul (attente : ${a.genre}, essai ${essais})`, { type: "video", id: videoId });
      relancees = 1;
    } catch (e) {
      // Une panne imprévue compte aussi un essai (jamais de relance à chaque passage), sans changer la raison dite.
      const refus = e instanceof ErreurStudio ? e : null;
      const suite: AttenteMontage = { ...a, essais, ...(refus ? { code: refus.code, raison: refus.message } : {}) };
      suite.prochain = CODES_SANS_RELANCE.includes(suite.code) ? null : prochainEssai(suite, maintenantMs);
      if (!refus) console.error("[studio] relance du montage face caméra en échec", e instanceof Error ? e.name : "");
      // Refus définitif : gardé sans prochain essai, sans notification (elle ne part qu'au bout des 48 h).
      await ecrireAttente(videoId, suite, a.depuis);
    }
  }
  return { relancees };
}
