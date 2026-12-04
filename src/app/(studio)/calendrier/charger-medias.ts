import "server-only";
import { lireCleFiche } from "@/components/calendrier/FicheEntree";
import { controleAutoDePublication, entreeDepuisPublication, nomTableauPinterest, type DonneesEpingle, type EntreeApercu, type PublicationApercu } from "@/components/calendrier/apercu-reseau";
import { LIMITE_PAGES } from "@/services/pdf-pages";
import { DUREE_LECTURE_SEC } from "@/services/medias-deposes";
import { depots, fournisseur, lireParametre } from "@/services/_commun";
import { estReel, ratioDeVideo } from "@/domaine/calendrier/reels";
import { BASE_PUBLIQUE } from "@/domaine/site-videos/contrat";
import type { CreneauEditorial } from "@/domaine/plan-editorial/types";

/** Seules les adresses https ou les chemins du Studio (jamais « // », jamais « javascript: ») sont gardées. */
const ADRESSE_SURE = /^(?:https:\/\/|\/(?!\/))/;

interface MediaVisuel {
  type: "carrousel" | "infographie";
  pages: string[];
}

/** Pages signées d'un visuel (20 au plus). Lève si le dépôt ou le stockage échoue : l'appelant rend l'entrée sans média. */
async function pagesDuVisuel(visuelId: string): Promise<MediaVisuel> {
  const visuel = await depots().visuels.obtenir(visuelId);
  const type = visuel?.famille === "infographie" ? "infographie" : "carrousel";
  const cles = (visuel?.rendu?.pages ?? []).slice(0, LIMITE_PAGES).map((p) => p.x1Cle);
  if (cles.length === 0) return { type, pages: [] };
  const stockage = await fournisseur("stockage");
  const signer = (cle: string) => (stockage.urlLectureDuree ? stockage.urlLectureDuree(cle, DUREE_LECTURE_SEC) : stockage.urlLecture(cle));
  // Une page illisible n'empêche pas les autres.
  const signees = await Promise.all(cles.map((cle) => signer(cle).catch(() => "")));
  return { type, pages: signees.filter((a) => typeof a === "string" && ADRESSE_SURE.test(a)) };
}

/** Domaine exigé à l'envoi d'une épingle : même réglage et même défaut que l'import en lot. */
export async function domaineDuSite(): Promise<string> {
  const v = await lireParametre<unknown>("site.domaine", new URL(BASE_PUBLIQUE).host).catch(() => "");
  return typeof v === "string" ? v : "";
}

/** Données d'aperçu d'un visuel « épingle » : image signée (ou absente), texte alternatif, titre, lien. Null si ce n'est pas une épingle. */
export async function epingleDuVisuel(visuelId: string, domaine: string): Promise<DonneesEpingle | null> {
  const visuel = await depots().visuels.obtenir(visuelId);
  const e = visuel?.famille === "epingle" ? visuel.epingle : undefined;
  if (!e) return null;
  let imageUrl: string | null = null;
  try {
    const stockage = await fournisseur("stockage");
    const a = stockage.urlLectureDuree ? await stockage.urlLectureDuree(e.image.cle, DUREE_LECTURE_SEC) : await stockage.urlLecture(e.image.cle);
    imageUrl = typeof a === "string" && ADRESSE_SURE.test(a) ? a : null;
  } catch {
    imageUrl = null;
  }
  return { imageUrl, titre: e.titre, texteAlternatif: e.texteAlternatif, lien: e.lien, contenuIA: e.contenuIA === true, domaine };
}

const dateParis = (iso: string): string => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const f = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).formatToParts(d);
  const v = (t: string) => f.find((x) => x.type === t)?.value ?? "";
  return `le ${v("day")}/${v("month")} à ${v("hour")}:${v("minute")}`;
};

interface MessageEnvoi {
  message?: string;
  aCompleter?: boolean;
  /** Premier commentaire retenu pour ce réseau dans le créneau (vide : « non » ; absent : non évalué). */
  premierCommentaire?: string;
}

/** Message d'envoi du créneau vivant d'un visuel sur un réseau : « à compléter » d'abord, sinon le dernier refus. Ne lève jamais. */
async function messageDuCreneau(lirePlan: () => Promise<CreneauEditorial[]>, visuelId: string, reseau: string): Promise<MessageEnvoi> {
  try {
    const plan = await lirePlan();
    const c = plan.find((x) => x.visuelId === visuelId && (x.statut === "valide" || x.statut === "programme") && !x.retireLe && !x.refuseLe && !!(x.heuresParReseau as Record<string, string | undefined>)[reseau]);
    if (!c) return {};
    const retenu = (c.textes as Record<string, { premierCommentaire?: unknown } | undefined> | undefined)?.[reseau]?.premierCommentaire;
    const commentaire: MessageEnvoi = typeof retenu === "string" ? { premierCommentaire: retenu } : {};
    const { etatEnvoiDuCreneau } = await import("@/services/branchement-envoi-calendrier");
    const e = await etatEnvoiDuCreneau(c, reseau as never);
    if (e.aCompleter) return { ...commentaire, message: e.aCompleter, aCompleter: true };
    if (e.dernierRefus) {
      const quand = dateParis(e.dernierRefus.le);
      return { ...commentaire, message: `Dernier envoi refusé${quand ? ` ${quand}` : ""} : ${e.dernierRefus.raison}` };
    }
    return commentaire;
  } catch {
    return {};
  }
}

/**
 * Durée visée de la vidéo de l'entrée (celle de sa commande), pour l'alerte de durée du réseau. Inconnue ou dépôt en échec :
 * l'entrée est rendue telle quelle, sans alerte.
 */
async function avecDuree(base: EntreeApercu, videoId: string): Promise<EntreeApercu> {
  try {
    const video = await depots().videos.obtenir(videoId);
    if (!base.media) return base;
    const duree = video?.dureeCibleSec;
    const dureeSec = typeof duree === "number" && duree > 0 ? duree : undefined;
    const ratio = ratioDeVideo(video?.ratios);
    if (dureeSec === undefined && ratio === undefined) return base;
    const reel = estReel({ reseau: base.reseau, type: "video", ratio, dureeSec });
    return { ...base, media: { ...base.media, ...(dureeSec !== undefined ? { dureeSec } : {}), ...(ratio !== undefined ? { ratio } : {}) }, ...(reel ? { reel: true } : {}) };
  } catch {
    return base;
  }
}

/** Lecture bornée à `ms` : seul `true` ouvre ; délai, échec (même synchrone) ou autre valeur ferment. Ne lève jamais. */
async function porteBornee(lire: () => Promise<unknown>, ms = 500): Promise<boolean> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  try {
    const attente = new Promise<undefined>((r) => { minuteur = setTimeout(() => r(undefined), ms); });
    return (await Promise.race([lire(), attente])) === true;
  } catch {
    return false;
  } finally {
    clearTimeout(minuteur);
  }
}

/**
 * Entrées de la semaine avec leur média. Une publication de visuel devient un carrousel ou une infographie avec ses pages
 * signées (infographie : la page 1 est l'image). Ne lève jamais : une entrée dont le média échoue est rendue sans média,
 * calculée seule, et les autres gardent le leur. Aucun lien signé n'est journalisé.
 */
export async function entreesAvecMedias(semaine: PublicationApercu[], maintenantServeur: Date = new Date()): Promise<EntreeApercu[]> {
  const memo = new Map<string, Promise<MediaVisuel>>();
  let planLu: Promise<CreneauEditorial[]> | undefined;
  const lirePlan = () => (planLu ??= depots().creneauxEditoriaux.lister());
  const messages = new Map<string, Promise<MessageEnvoi>>();
  // Pastille « Essai » : la seule entrée du créneau couvert par l'essai borné (lecture seule, ne lève jamais).
  // Import différé et protégé : lecture seule, jamais bloquant pour l'affichage.
  const essaiLu = await import("@/services/essai-zernio").then((m) => m.lireEssai()).then((e) => (e ? { id: e.creneauId, expire: Date.now() >= Date.parse(e.expireLe) } : undefined), () => undefined);
  const essaiId = essaiLu?.id;
  // Nom du tableau d'une épingle : lu une seule fois dans les canaux Zernio enregistrés, et seulement s'il y a une épingle
  // avec un canalId. Lecture protégée : un échec ou une liste jamais enregistrée donne « — », jamais d'exception.
  let canauxZernio: readonly { id: string; nom: string; service: string }[] | undefined;
  if (semaine.some((p) => p.reseau === "pinterest" && p.canalId)) {
    try {
      const { canauxZernioEnregistres } = await import("@/services/comptes-envoi-zernio");
      canauxZernio = (await canauxZernioEnregistres())?.canaux ?? [];
    } catch {
      canauxZernio = [];
    }
  }
  // Pinterest · « Partira seule » : clé Zernio présente, puis les deux portes (envoi Pinterest, publication éditoriale)
  // lues en parallèle, chacune bornée à 500 ms, UNE fois par appel et seulement s'il y a une épingle dans la semaine.
  // Lecture protégée : toute erreur ferme l'envoi, jamais d'exception.
  let envoiAllume = false;
  if (semaine.some((p) => p.reseau === "pinterest")) {
    try {
      const { pinterestZernioActif } = await import("@/services/pinterest-zernio");
      const { publicationEditorialeAutorisee, cleZernioPresente } = await import("@/services/zernio");
      if (cleZernioPresente() !== true) envoiAllume = false;
      else {
        const [pinterest, editoriale] = await Promise.all([
          porteBornee(() => pinterestZernioActif()),
          porteBornee(() => publicationEditorialeAutorisee()),
        ]);
        envoiAllume = pinterest && editoriale;
      }
    } catch {
      envoiAllume = false;
    }
  }
  const avecTableau = (e: EntreeApercu, p: PublicationApercu): EntreeApercu => {
    if (p.reseau !== "pinterest") return e;
    const tableauPinterest = nomTableauPinterest(p.canalId, canauxZernio);
    return tableauPinterest ? { ...e, tableauPinterest } : e;
  };
  // La même valeur d'envoi est posée sur toutes les sorties d'une épingle (base, branche épingle, branche des pages, repli du catch).
  const avecEnvoiAllume = (e: EntreeApercu, p: PublicationApercu): EntreeApercu => (p.reseau === "pinterest" ? { ...e, envoiAllume } : e);
  const avecApercuPinterest = (e: EntreeApercu, p: PublicationApercu): EntreeApercu => avecEnvoiAllume(avecTableau(e, p), p);
  const entree = async (p: PublicationApercu): Promise<EntreeApercu> => {
    const sansPastille = entreeDepuisPublication(p, maintenantServeur);
    const cleFiche = essaiId ? lireCleFiche(sansPastille.cle) : null;
    const base: EntreeApercu = avecApercuPinterest(cleFiche?.origine === "creneau" && cleFiche.id === essaiId ? { ...sansPastille, essai: true, ...(essaiLu?.expire ? { essaiExpire: true } : {}) } : sansPastille, p);
    if (p.videoId) return avecDuree(base, p.videoId);
    if (!p.visuelId) return base;
    if (p.reseau === "pinterest") {
      try {
        const epingle = await epingleDuVisuel(p.visuelId, await domaineDuSite());
        if (epingle) {
          // Z2 : le lien de destination de l'épingle n'est connu qu'ici ; la raison orange est recalculée avec lui.
          const { controleAuto: _ancien, ...reste } = base;
          const controleAuto = controleAutoDePublication(p, base.etat, epingle.lien);
          return { ...reste, ...(controleAuto ? { controleAuto } : {}), type: "image", epingle, vignette: epingle.imageUrl ?? undefined };
        }
      } catch {
        return base;
      }
    }
    try {
      let attente = memo.get(p.visuelId);
      if (!attente) {
        attente = pagesDuVisuel(p.visuelId);
        memo.set(p.visuelId, attente);
      }
      const cleMsg = `${p.visuelId}|${p.reseau}`;
      let msg = messages.get(cleMsg);
      if (!msg) {
        msg = messageDuCreneau(lirePlan, p.visuelId, p.reseau);
        messages.set(cleMsg, msg);
      }
      const [{ type, pages }, envoi] = await Promise.all([attente, msg]);
      const premiere = pages[0] ?? null;
      return {
        ...base,
        ...(envoi.message ? { message: envoi.message } : {}),
        ...(envoi.premierCommentaire !== undefined ? { premierCommentaire: envoi.premierCommentaire } : {}),
        ...(envoi.aCompleter ? { texte: "" } : {}),
        type,
        media: type === "infographie" ? { genre: "image", url: premiere, pages } : { genre: "image", url: null, pages },
      };
    } catch {
      return base;
    }
  };
  // En parallèle, mais l'ordre de sortie reste celui de la semaine (les index sont alignés pour filtrerParTexte).
  return Promise.all(
    semaine.map(async (p) => {
      try {
        return await entree(p);
      } catch {
        return avecApercuPinterest(entreeDepuisPublication(p, maintenantServeur), p);
      }
    }),
  );
}
