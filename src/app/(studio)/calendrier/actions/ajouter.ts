"use server";

/**
 * Actions serveur du calendrier (L7-11) : ajout manuel à une date précise.
 * - Le créneau naît « propose » ; rien ne part avant validerEntree(), qui ne programme ni ne publie : aucun appel au diffuseur ici.
 * - Import manuel (lot 8) : avec des fichiers déposés, le contenu est créé par le service d'import, puis le créneau ; « programmer » vaut validation du fondateur (D1).
 * - Un ajout manuel n'est jamais bloqué : seule une erreur de format refuse. Le passé, une proximité ou un quota atteint avertissent et se confirment d'un clic.
 * - Idempotent : la clé du formulaire donne l'identifiant, un double clic ne crée qu'un créneau.
 */
import { revalidatePath } from "next/cache";
import { compteDuReseau } from "@/domaine/plan-editorial/types";
import type { IdReseau } from "@/domaine/types";
import { exigerSession } from "@/services/auth";
import { depots, essayer, maintenant, type Resultat } from "@/services/_commun";
import { changerStatut, creerCreneau, type CreneauPlan, type DepotsPlan } from "@/services/plan-editorial";
import { validerEntree as validerEntreeService } from "@/services/valider-entree";
import { publicationEditorialeAutorisee } from "@/services/zernio";
import { ajouterJoursParis, resoudreHeureParis } from "@/lib/horloge-paris";
import { FENETRE_CREATION_MS } from "@/domaine/fenetre-creation-envoi";
import type { FormatImport } from "@/domaine/calendrier/import-manuel";
import { importerContenuManuel, type DetailsEpingle } from "@/services/import-manuel-calendrier";
import { fichiersEnvoyes } from "@/services/fichiers";
import { exigerGuideDuCatalogue } from "@/services/guide-du-catalogue";
import { controlerLegendeMot } from "@/domaine/guide-reseau/mot-publication";
import { normaliserMot } from "@/domaine/guide-reseau/mot-normalise";
import { PHRASE_MOT_ABSENT_LEGENDE, PHRASE_MOT_INVALIDE, PHRASE_MOT_REFUS_RESEAU } from "@/services/mot-publication-saisie";
const PHRASE_MOT_PAS_PROGRAMMABLE = "Le mot à commenter n'est pas encore relié à la réponse automatique : choisissez « Garder en proposé », ou retirez le mot pour programmer.";
import { storiesActives } from "@/services/zernio";
import { pinterestZernioActif } from "@/services/pinterest-zernio";
import { depsEpingles } from "../importer-epingles/deps-epingles";
import { compteCibleValide } from "../compte-cible";
import { comptesParReseau } from "../charger-comptes";
import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";
import { reglesDuReseau, verifierEspacementParCompte, type PostPlanifie } from "@/domaine/cadence/verifier";
import { REGLAGES_CADENCE_DEFAUT } from "@/domaine/cadence/reglages";

/** Types de contenu acceptés (mêmes valeurs que TYPES_CONTENU, recopiées ici : ce fichier « use server » n'importe pas de composant). */
const TYPES_ACCEPTES = ["video", "carrousel", "infographie", "infographie-animee", "image", "epingle"] as const;
type TypeSaisi = (typeof TYPES_ACCEPTES)[number];

export interface SaisieEntree {
  /** AAAA-MM-JJ (jour de Paris). */
  jour: string;
  /** HH:MM à Paris ; 09:00 par défaut. */
  heure?: string;
  compteCible: string;
  reseau: IdReseau;
  /** Une vidéo OU un visuel. */
  videoId?: string;
  visuelId?: string;
  /** Type de contenu choisi (Vidéo, Carrousel, Infographie, Infographie animée, Image, Épingle) ; écrit sur le créneau sous `typeContenu`. */
  type?: TypeSaisi;
  /** Texte et premier commentaire retenus par le fondateur (CAL-27) ; conservés sur l'entrée, jamais publiés d'ici. */
  textes?: Record<string, { texte: string; premierCommentaire: string; motsDiese?: string[] }>;
  /** Import manuel : fichiers déjà envoyés au stockage (destination « entree »), dans l'ordre choisi. */
  fichierIds?: string[];
  /** Identifiant sous lequel les fichiers ont été envoyés ; la clé du formulaire par défaut. */
  entiteId?: string;
  /** Format voulu ; « story » marque aussi le créneau (Instagram et Facebook seulement). */
  format?: FormatImport;
  /** Un texte pour malvoyants par image. */
  textesAlternatifs?: string[];
  /** Mesures prises dans le navigateur, dans l'ordre de `fichierIds` ; bornées ici, et jamais prioritaires sur celles du fichier stocké. */
  mesures?: { largeur?: number; hauteur?: number; dureeSec?: number }[];
  /** Détails de l'épingle (Pinterest). Pour une vidéo : `vignetteFichierId` = fichier déjà envoyé de l'image de couverture (la clé de stockage est relue ici). */
  epingle?: Omit<DetailsEpingle, "vignetteCle"> & { vignetteFichierId?: string };
  /** Accord TikTok donné à l'import, pour cette publication seulement, et niveau de confidentialité choisi. */
  tiktok?: { consentement: boolean; confidentialite?: string };
  /** Mot à commenter et guide qui répond (Facebook ou Instagram, jamais une story) : contrôlés ici, gardés sur le créneau (`motsParReseau`). */
  mot?: { mot: string; guideId: string };
  /** Vrai : « Programmer » (ajout + validation du fondateur). Faux ou absent : « Garder en proposé ». */
  programmer?: boolean;
  /** Clé stable du formulaire ouvert (idempotence). */
  cle: string;
  /** Vrai après le clic de confirmation d'un ajout dans le passé. */
  confirmerPasse?: boolean;
  /** Vrai après le clic de confirmation d'une proximité ou d'un quota atteint. */
  confirmerProximite?: boolean;
}

export type ResultatAjout =
  | { ok: true; donnees: CreneauPlan; avertissement?: string; programme?: ProgrammationImport }
  | { ok: false; message: string; aConfirmer?: "passe" | "proximite" | "quota"; avertissement?: string };

/** Ce que l'écran dit après « Programmer » : la phrase, et la date de départ chez le diffuseur (6 jours avant, ISO UTC). */
export interface ProgrammationImport {
  libelle: string;
  /** Instant à partir duquel le brouillon peut être créé chez le diffuseur ; absent si l'heure est illisible. */
  departDiffuseurLe?: string;
  /** Vrai si la date est à moins de 30 minutes : le Studio ne l'enverra pas seule. */
  tropProche?: boolean;
}

/** Marge sous laquelle le diffuseur ne peut plus préparer le post. */
const MARGE_MS = 30 * 60 * 1000;

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
function jourExiste(j: string): boolean {
  const [a, m, d] = j.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
/** Un nombre du navigateur n'est cru que fini et dans les bornes (1 à 10 000 px, 0 à 3 600 s) ; sinon il est ignoré. */
function nombreBorne(v: unknown, min: number, max: number): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : undefined;
}
function mesuresBornees(m: SaisieEntree["mesures"]): { largeur?: number; hauteur?: number; dureeSec?: number }[] | undefined {
  if (!Array.isArray(m)) return undefined;
  return m.slice(0, 20).map((x) => {
    const largeur = nombreBorne(x?.largeur, 1, 10_000);
    const hauteur = nombreBorne(x?.hauteur, 1, 10_000);
    const dureeSec = nombreBorne(x?.dureeSec, 0, 3_600);
    return { ...(largeur !== undefined ? { largeur } : {}), ...(hauteur !== undefined ? { hauteur } : {}), ...(dureeSec !== undefined ? { dureeSec } : {}) };
  });
}
/** Clé du réseau sur le créneau : un Short YouTube porte « youtube-shorts » (la seule plateforme YouTube que le fournisseur sait envoyer). L'écran garde « YouTube ». */
function reseauDuCreneau(saisie: Pick<SaisieEntree, "reseau" | "format">): IdReseau {
  return saisie.reseau === "youtube" && saisie.format === "short" ? "youtube-shorts" : saisie.reseau;
}
const FORMATS_ACCEPTES: readonly FormatImport[] = ["fil", "reel", "short", "story"];
const CLE = /^[A-Za-z0-9_-]{1,64}$/;

const FORMAT_PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** Instant ISO → jour et heure de Paris (jamais UTC). */
function enParis(instant: string): { jour: string; heure: string } {
  const p = Object.fromEntries(FORMAT_PARIS.formatToParts(new Date(instant)).map((x) => [x.type, x.value]));
  return { jour: `${p.year}-${p.month}-${p.day}`, heure: `${p.hour}:${p.minute}` };
}

/** Avertissement de proximité ou de quota pour le nouveau créneau (jour, veille et lendemain du compte). Ne bloque jamais. */
async function verifierVoisinage(saisie: SaisieEntree, instant: string): Promise<{ type: "proximite" | "quota"; message: string } | null> {
  const nouveau = enParis(instant);
  const fenetre = new Set([ajouterJoursParis(saisie.jour, -1), saisie.jour, ajouterJoursParis(saisie.jour, 1)]);
  // La cible porte le COMPTE : les règles d'écart et de quota sont celles du compte, pas celles du réseau.
  const cle = reseauDuCreneau(saisie);
  const posts: PostPlanifie[] = [{ id: "nouveau", reseau: saisie.reseau, ...nouveau, pilier: "nouveau", cible: saisie.compteCible }];
  for (const c of await depotsPlan().creneaux.lister()) {
    const inst = c.heuresParReseau[cle];
    if (!inst) continue;
    // Un créneau archivé ou en échec n'occupe plus la place : pas d'avertissement.
    if (c.statut === "archive" || c.statut === "echec") continue;
    const p = enParis(inst);
    // Pilier distinct du nouveau : seules l'écart et le quota nous intéressent ici (pas la répétition pilier+cible).
    if (fenetre.has(p.jour)) posts.push({ id: c.id, reseau: saisie.reseau, ...p, pilier: c.id, cible: compteDuReseau(c, saisie.reseau) });
  }
  const constats = verifierEspacementParCompte(posts, REGLAGES_CADENCE_DEFAUT, reglesDuReseau(saisie.reseau)).filter((x) => x.posts.includes("nouveau"));
  const ecart = constats.find((x) => x.code === "ecart");
  if (ecart) return { type: "proximite", message: `${ecart.message} Confirmer pour l'ajouter quand même.` };
  const quota = constats.find((x) => x.code === "quota");
  if (quota) return { type: "quota", message: `${quota.message} Confirmer pour l'ajouter quand même.` };
  return null;
}

/** Champs écrits sur le créneau sans changer le type du domaine : type du contenu, textes pour malvoyants, accord TikTok. */
type CreneauAvecType = CreneauPlan & {
  typeContenu?: TypeSaisi;
  textesAlternatifs?: string[];
  consentementTiktok?: boolean;
  niveauConfidentialiteTiktok?: string;
  motsParReseau?: Partial<Record<"facebook" | "instagram", { mot: string; guideId: string }>>;
};

function depotsPlan(): DepotsPlan {
  const d = depots();
  return { creneaux: d.creneauxEditoriaux as DepotsPlan["creneaux"], journal: d.journalDecalages as unknown as DepotsPlan["journal"] };
}

export async function ajouterEntree(saisie: SaisieEntree): Promise<ResultatAjout> {
  await exigerSession();
  const heure = saisie.heure ?? "09:00";
  if (!JOUR.test(saisie.jour) || !jourExiste(saisie.jour)) return { ok: false, message: "Jour invalide (AAAA-MM-JJ attendu)." };
  if (!HEURE.test(heure)) return { ok: false, message: "Heure invalide (HH:MM attendu)." };
  if (!compteCibleValide(saisie.compteCible)) return { ok: false, message: "Compte cible invalide." };
  // LinkedIn ou Facebook : le compte se choisit parmi les comptes reliés du réseau, jamais « compte-studio » s'il y en a 2 ou plus.
  if (saisie.reseau === "linkedin" || saisie.reseau === "facebook") {
    const nom = saisie.reseau === "linkedin" ? "LinkedIn" : "Facebook";
    const choix = (await comptesParReseau([saisie.reseau]))[saisie.reseau]?.choix ?? [];
    if (saisie.compteCible === COMPTE_PAR_DEFAUT && choix.length >= 2) return { ok: false, message: `Choisissez le compte ${nom} : plusieurs sont reliés, le Studio ne devine pas.` };
    if (choix.length > 0 && saisie.compteCible !== COMPTE_PAR_DEFAUT && !choix.some((c) => c.id === saisie.compteCible)) return { ok: false, message: `Ce compte n'est pas un compte ${nom} relié.` };
  }
  if (saisie.type !== undefined && !TYPES_ACCEPTES.includes(saisie.type)) return { ok: false, message: "Type de contenu invalide." };
  if (saisie.type === "epingle" && saisie.reseau !== "pinterest") return { ok: false, message: "Une épingle ne va que sur Pinterest." };
  if (saisie.type === "infographie-animee" && saisie.visuelId) return { ok: false, message: "Une infographie animée est une vidéo : choisissez une vidéo, pas une image." };
  if (!CLE.test(saisie.cle ?? "")) return { ok: false, message: "Clé de formulaire invalide." };
  const importe = (saisie.fichierIds?.length ?? 0) > 0;
  if (saisie.format !== undefined && !FORMATS_ACCEPTES.includes(saisie.format)) return { ok: false, message: "Format invalide." };
  if (saisie.format === "story" && saisie.reseau !== "instagram" && saisie.reseau !== "facebook") return { ok: false, message: "Une story n'existe que sur Instagram et Facebook." };
  if (importe && (saisie.videoId || saisie.visuelId)) return { ok: false, message: "Déposez des fichiers OU choisissez un contenu existant, pas les deux." };
  // Mot à commenter : tout est contrôlé AVANT la moindre écriture (réseau, mot, légende, guide du catalogue).
  let motRetenu: { mot: string; guideId: string } | undefined;
  if (saisie.mot !== undefined) {
    const brut = typeof saisie.mot.mot === "string" ? saisie.mot.mot.trim() : "";
    if (brut !== "") {
      if ((saisie.reseau !== "facebook" && saisie.reseau !== "instagram") || saisie.format === "story") return { ok: false, message: PHRASE_MOT_REFUS_RESEAU };
      const mot = normaliserMot(brut);
      if (mot === null) return { ok: false, message: PHRASE_MOT_INVALIDE };
      const guideId = typeof saisie.mot.guideId === "string" ? saisie.mot.guideId.trim() : "";
      if (!guideId || guideId.length > 80) return { ok: false, message: "Choisissez le guide dans la liste pour ce mot." };
      const t = saisie.textes?.[saisie.reseau];
      const controle = controlerLegendeMot({ reseau: saisie.reseau, story: false, motCommentaire: mot, guideId }, t?.texte ?? "", t?.premierCommentaire ?? "");
      if (!controle.ok) return { ok: false, message: controle.raisons.some((r) => r.includes("n'apparaît pas")) ? PHRASE_MOT_ABSENT_LEGENDE : controle.raisons.join(" ") };
      try {
        await exigerGuideDuCatalogue(guideId);
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : "Guide indisponible." };
      }
      // Tant que la réponse automatique n'est pas livrée (TC3), un post avec mot ne part pas : seule la garde en « proposé » est permise.
      if (saisie.programmer) return { ok: false, message: PHRASE_MOT_PAS_PROGRAMMABLE };
      motRetenu = { mot, guideId };
    }
  }
  const { instant, avertissement } = resoudreHeureParis(saisie.jour, heure);
  try {
    const id = `manuel-${saisie.cle}`;
    const existant = await depotsPlan().creneaux.obtenir(id);
    if (existant) {
      const memeContenu =
        existant.jourVise === saisie.jour &&
        existant.compteCible === saisie.compteCible &&
        existant.heuresParReseau[reseauDuCreneau(saisie)] === instant &&
        Object.keys(existant.heuresParReseau).length === 1 &&
        // Un import crée son contenu lui-même : le contenu n'est pas comparable à la saisie, la clé suffit.
        (importe || ((existant.videoId ?? undefined) === (saisie.videoId || undefined) && (existant.visuelId ?? undefined) === (saisie.visuelId || undefined))) &&
        ((existant as CreneauAvecType).typeContenu ?? undefined) === (saisie.type ?? undefined);
      if (!memeContenu) return { ok: false, message: "Ce formulaire a déjà créé une entrée différente : rouvrez-le pour en ajouter une autre." };
      // Rejeu d'un import : « programmer » est rejouable (la validation est idempotente).
      if (importe && saisie.programmer) return await programmer(existant, instant, avertissement);
      return { ok: true, donnees: existant, ...(avertissement ? { avertissement } : {}) };
    }
    // Une épingle prend sa date et son heure du lot d'épingles (jour de départ, cadence) : la saisie ne les décide pas, rien à confirmer ici.
    const epingleImportee = importe && saisie.reseau === "pinterest";
    if (!epingleImportee && Date.parse(instant) < Date.now() && !saisie.confirmerPasse) {
      return { ok: false, aConfirmer: "passe", avertissement: "Cette date est passée : confirmer pour l'ajouter quand même.", message: "Date dans le passé : à confirmer." };
    }
    if (!epingleImportee && !saisie.confirmerProximite) {
      const v = await verifierVoisinage(saisie, instant);
      if (v) return { ok: false, aConfirmer: v.type, avertissement: v.message, message: "Proximité ou quota : à confirmer." };
    }
    let videoId = saisie.videoId;
    let visuelId = saisie.visuelId;
    let textesImport: { texte: string; premierCommentaire: string } | undefined;
    let alts: string[] | undefined;
    let motsVisuel: string[] = [];
    let creneauEpingle: CreneauPlan | undefined;
    const saisi = saisie.textes?.[saisie.reseau];
    if (importe) {
      if (saisie.format === "story" && !(await storiesActives())) {
        // Une story ne part que si l'interrupteur des stories est ouvert : on le dit, sans rien créer.
        return { ok: false, message: "Les stories ne sont pas ouvertes dans le Studio : choisissez un autre format ou gardez le contenu en post." };
      }
      if (saisie.reseau === "pinterest" && !(await pinterestZernioActif())) {
        // Pinterest fermé : on le dit avant de rien créer (ni fichier lu, ni épingle, ni créneau).
        return { ok: false, message: "Pinterest n'est pas ouvert dans le Studio : activez-le dans les réglages d'envoi avant d'importer une épingle." };
      }
      // Couverture d'une épingle vidéo : relue par la voie commune (destination « entree »), jamais une clé donnée par le navigateur.
      let epingle: DetailsEpingle | undefined;
      if (saisie.epingle) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars -- une clé envoyée par le navigateur est écartée
        const { vignetteFichierId, vignetteCle: _ignoree, ...details } = saisie.epingle as typeof saisie.epingle & { vignetteCle?: string };
        epingle = details;
        if (vignetteFichierId) {
          const [couv] = await fichiersEnvoyes([vignetteFichierId], "entree", saisie.entiteId ?? saisie.cle).catch(() => []);
          if (!couv || !couv.mime.startsWith("image/")) return { ok: false, message: "Pinterest : l'image de couverture n'est pas lisible (une image verticale 9:16 est attendue)." };
          epingle = { ...details, vignetteCle: couv.cleStockage };
        }
      }
      if (saisie.type === "infographie-animee") {
        const deposes = await fichiersEnvoyes(saisie.fichierIds!, "entree", saisie.entiteId ?? saisie.cle).catch(() => []);
        if (deposes.length === 0 || deposes.some((f) => !f.mime.startsWith("video/"))) return { ok: false, message: "Une infographie animée est une vidéo : déposez un fichier vidéo." };
      }
      const r = await importerContenuManuel({
        cle: saisie.cle,
        entiteId: saisie.entiteId ?? saisie.cle,
        fichierIds: saisie.fichierIds!,
        reseaux: [reseauDuCreneau(saisie)],
        format: saisie.format ?? "fil",
        titre: (saisi?.texte ?? "").trim().split("\n")[0]?.slice(0, 120) || "Contenu importé",
        // Épingle : le titre est déjà la 1re ligne, la description ne la répète pas (repli : tout le texte s'il n'y a qu'une ligne).
        texte: saisie.reseau === "pinterest" ? (saisi?.texte ?? "").trim().split("\n").slice(1).join("\n").trim() || (saisi?.texte ?? "") : (saisi?.texte ?? ""),
        ...(saisi?.motsDiese?.length ? { motsDiese: saisi.motsDiese } : {}),
        ...(saisie.textesAlternatifs ? { textesAlternatifs: saisie.textesAlternatifs } : {}),
        ...(epingle ? { epingle } : {}),
        ...(mesuresBornees(saisie.mesures) ? { mesures: mesuresBornees(saisie.mesures) } : {}),
      }, { lotEpingles: depsEpingles });
      if (r.genre === "visuel") {
        visuelId = r.visuelId;
        alts = r.textesAlternatifs.length ? r.textesAlternatifs : undefined;
        motsVisuel = r.motsDiese ?? [];
      } else if (r.genre === "video") videoId = r.videoId;
      else {
        // Pinterest : le lot d'épingles a déjà créé son propre créneau ; on le reprend tel quel.
        creneauEpingle = r.creneauIds[0] ? ((await depotsPlan().creneaux.obtenir(r.creneauIds[0])) ?? undefined) : undefined;
        if (!creneauEpingle) return { ok: false, message: "L'épingle n'a pas pu être ajoutée au calendrier." };
      }
    }
    if (creneauEpingle) {
      try { revalidatePath("/calendrier"); } catch { /* muet */ }
      // Le lot place la date : l'avertissement de changement d'heure calculé sur la saisie ne vaut pas ici ; on annonce la date retenue.
      const retenu = creneauEpingle.heuresParReseau.pinterest;
      const dateRetenue = retenu ? enParis(retenu) : undefined;
      const annonce = dateRetenue ? `Date retenue par le lot d'épingles : le ${dateRetenue.jour} à ${dateRetenue.heure} (heure de Paris).` : undefined;
      // TODO : après programmer(), le visuel de l'épingle reste « à valider » (à aligner sur le créneau, hors périmètre de cette PR).
      if (saisie.programmer) {
        const r = await programmer(creneauEpingle, retenu ?? instant);
        return r.ok && annonce ? { ...r, avertissement: annonce } : r;
      }
      return { ok: true, donnees: creneauEpingle, ...(annonce ? { avertissement: annonce } : {}) };
    }
    // Le premier commentaire est gardé même si le texte est vide ; une story n'en porte jamais.
    const premier = saisie.format === "story" ? "" : (saisi?.premierCommentaire ?? "").trim();
    // Un visuel importé n'a pas de champ pour ses mots-dièse : le créneau n'a que texte et premier commentaire, on les
    // ajoute donc à la fin du texte (sans doublon avec ceux déjà écrits). Une vidéo les garde dans son kit.
    const texteSaisi = saisi?.texte ?? "";
    const motsAjoutes = [...new Set(motsVisuel.map((m) => m.trim()).filter(Boolean).map((m) => (m.startsWith("#") ? m : `#${m}`)))]
      .filter((m) => !texteSaisi.split(/\s+/).includes(m));
    const texteFinal = motsAjoutes.length ? `${texteSaisi.trimEnd()}${texteSaisi.trim() ? "\n\n" : ""}${motsAjoutes.join(" ")}` : texteSaisi;
    const texteGarde = texteFinal.trim();
    if (texteGarde || premier) textesImport = { texte: texteFinal, premierCommentaire: premier };
    const c = await creerCreneau(depotsPlan(), {
      id,
      jourVise: saisie.jour,
      heuresParReseau: { [reseauDuCreneau(saisie)]: instant },
      compteCible: saisie.compteCible,
      ...(saisie.compteCible !== COMPTE_PAR_DEFAUT ? { comptesParReseau: { [reseauDuCreneau(saisie)]: saisie.compteCible } } : {}),
      ...(videoId ? { videoId } : {}),
      ...(visuelId ? { visuelId } : {}),
      ...(saisie.format === "story" ? { story: true } : {}),
      ...(saisie.type ? { typeContenu: saisie.type } : {}),
      ...(alts ? { textesAlternatifs: alts } : {}),
      ...(saisie.reseau === "tiktok" && saisie.tiktok?.consentement === true && saisie.tiktok.confidentialite
        ? { consentementTiktok: true, niveauConfidentialiteTiktok: saisie.tiktok.confidentialite }
        : {}),
      ...(textesImport ? { textes: { [reseauDuCreneau(saisie)]: textesImport } } : {}),
      ...(motRetenu && (saisie.reseau === "facebook" || saisie.reseau === "instagram") ? { motsParReseau: { [saisie.reseau]: motRetenu } } : {}),
    } as Parameters<typeof creerCreneau>[1], maintenant());
    // Le rafraîchissement est secondaire : l'écriture a eu lieu, un échec ici ne doit pas la faire passer pour ratée.
    try { revalidatePath("/calendrier"); } catch { /* muet */ }
    if (importe && saisie.programmer) return await programmer(c, instant, avertissement);
    return { ok: true, donnees: c, ...(avertissement ? { avertissement } : {}) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Ajout impossible." };
  }
}

/** Validation par le service unique de CAL-21 ; rend le résultat complet (phrase comprise). Aucun appel au diffuseur d'ici. */
async function validerParService(id: string, par: string) {
  const d = depotsPlan();
  return validerEntreeService(
    {
      obtenir: (x) => d.creneaux.obtenir(x),
      enregistrer: (c) => d.creneaux.enregistrer(c),
      versAValider: async (x) => { await changerStatut(d, x, "a_valider", "studio", maintenant()); },
      reglagesOuverts: () => publicationEditorialeAutorisee(),
      controlerEpingle: async (x) => (await import("@/services/epingles/controle-epingle-depart")).controlerCreneauEpingle(x),
    },
    id,
    par,
    new Date(maintenant()),
  );
}

/** « Programmer » = validation du fondateur (D1), puis la phrase à montrer et la date de départ chez le diffuseur. */
async function programmer(c: CreneauPlan, instant: string, avertissement?: string): Promise<ResultatAjout> {
  const session = await exigerSession();
  const r = await validerParService(c.id, session.id);
  if (!r.ok) return { ok: false, message: `Le contenu est ajouté (proposé), mais pas programmé : ${r.message}` };
  try { revalidatePath("/calendrier"); } catch { /* muet */ }
  const premier = Date.parse(instant);
  const depart = Number.isFinite(premier) ? new Date(premier - FENETRE_CREATION_MS).toISOString() : undefined;
  const tropProche = Number.isFinite(premier) && premier - Date.parse(maintenant()) < MARGE_MS;
  const ouverts = await publicationEditorialeAutorisee().catch(() => false);
  const libelle = tropProche
    ? "Attention : la date est à moins de 30 minutes. Le contenu est validé, mais le diffuseur n'aura pas le temps de le préparer. Choisissez une heure au moins 30 minutes plus tard."
    : ouverts
      ? r.libelle
      : "Programmé dans le Studio, partira quand l'envoi sera ouvert.";
  return { ok: true, donnees: r.creneau, ...(avertissement ? { avertissement } : {}), programme: { libelle, ...(depart ? { departDiffuseurLe: depart } : {}), ...(tropProche ? { tropProche: true } : {}) } };
}

/** Geste du fondateur : « propose » → « valide ». Passe par le service unique de CAL-21 ; l'envoi n'est branché qu'en L5-02b (rien ne part d'ici). */
export async function validerEntree(id: string): Promise<Resultat<CreneauPlan>> {
  const session = await exigerSession();
  return essayer(async () => {
    const r = await validerParService(id, session.id);
    if (!r.ok) throw new Error(r.message);
    return r.creneau;
  });
}
