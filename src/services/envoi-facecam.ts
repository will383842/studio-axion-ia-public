/**
 * RÉCEPTION D'UNE VIDÉO FACE CAMÉRA ENVOYÉE DEPUIS L'IPHONE (plan facecam v4, § C.3 et B.13 ; lot D). Serveur seulement.
 *
 * L'iPhone a déjà déposé le fichier par l'envoi multipart existant (`lib/envoi-multipart.ts`, reprise comprise).
 * Ici, d'un seul geste :
 *  1. la prise est rangée sous sa version (séance de la version, créée si besoin) dans `entrees.prises` : pas de
 *     `rushId` ni d'étape propre au format ;
 *  2. la demande facultative (« Une demande pour le monteur ? ») devient une consigne écrite ;
 *  3. le montage part tout seul (`monterJeLis`, accord donné d'office : format sans prix). S'il ne peut pas partir
 *     (montage pas encore prêt, outil éteint), la vidéo reste bien reçue et la raison est dite simplement.
 */
import "server-only";
import { assemblerBlocs, codeVariante, empreinte, empreinteCorps, texteDesBlocs } from "@/domaine/derivations-generateur";
import { lireEntreesFacecam, type ConsigneFacecam } from "@/domaine/facecam";
import { AVIS_DOLBY_5, AVIS_IMAGE_PLATE, AVIS_LOG } from "@/domaine/avant-de-filmer";
import { constatsDeLaPrise } from "@/domaine/facecam-constats";
import type { BlocScript, Id, ReseauDeclinaison, Script, VarianteReseau } from "@/domaine/types";
import { formatGenerateur } from "@/formats";
import { miseEnFormePrompteur } from "@/generateur/chaine";
import { GESTES_AVIS } from "@/moteurs/montage-facecam/alertes-prise";
import { nouvelId } from "@/lib/ids";
import { depots, ErreurStudio, horodatage, journaliser, maintenant, sousVerrou } from "./_commun";
import { exigerSession } from "./auth";
import { rattacherCaptures } from "./captures-facecam";
import { avisDeLaPrise } from "./etiquettes-prise";
import { attribuerNumero, creerSujet, validerVariante } from "./generateur";
import { ID_FORMAT_FACECAM } from "./monteur-facecam";
import { lirePlaceAligneur } from "./place-aligneur";
import { lireReglageFacecam } from "./reglages-facecam";
import { creerSeance, enregistrerPrise } from "./tournage";
import { entreesAvecFormats } from "@/briques/formats-facecam/ratios";
import { lireReglages, seulement } from "@/domaine/reglages-facecam-ecran";
import { ouvertureDesReglages } from "./style-facecam";

export interface VueEnvoi {
  varianteId: Id;
  code: string;
  titre: string;
  /** La version a déjà une vidéo : un nouvel envoi ajoute une prise. */
  dejaRecue: boolean;
  videoId?: Id;
  /** X-27b : la plus grosse prise que le serveur peut monter maintenant (octets) ; absent : pas de mesure. */
  placeMontageOctets?: number;
  /** C-10 et C-13 : présents seulement réglage allumé. */
  avisLog?: true;
  avisPrise?: true;
}

export async function vueEnvoiFacecam(varianteId: Id): Promise<VueEnvoi | null> {
  await exigerSession();
  const d = depots();
  const v = await d.variantes.obtenir(varianteId);
  if (!v || v.archiveLe || v.formatId !== ID_FORMAT_FACECAM) return null;
  const m = await d.scriptsMaitres.obtenir(v.scriptMaitreId);
  // X-27b : réglage `facecam.controlePlace`, éteint par défaut (aucun appel). Il ne commande que le conseil avant l'envoi.
  const place = (await lireReglageFacecam<boolean>("facecam.controlePlace")) ? await lirePlaceAligneur() : null;
  const avisLog = (await lireReglageFacecam<boolean>("facecam.avisLog")) === true;
  const avisPrise = (await lireReglageFacecam<boolean>("facecam.avisPrise")) === true;
  return {
    ...(avisLog ? { avisLog: true as const } : {}),
    ...(avisPrise ? { avisPrise: true as const } : {}),
    varianteId: v.id,
    code: v.code,
    titre: m?.angle?.titre ?? m?.brief.idee ?? v.code,
    dejaRecue: !!v.videoId,
    ...(v.videoId ? { videoId: v.videoId } : {}),
    ...(place ? { placeMontageOctets: Math.max(0, Math.floor(((place.placeLibreGo - 2) * 1_000_000_000) / place.coefficientPlace)) } : {}),
  };
}

/** Titre d'une vidéo déjà filmée sans texte ni titre (Will le renomme ensuite). */
const TITRE_SANS_TEXTE = "Vidéo face caméra";

/** Longueur maximale du texte collé (« J'ai déjà filmé ma vidéo »). */
export const TEXTE_DEJA_FILME_MAX = 20_000;

/** Découpe le texte dit en phrases (une par segment, comme la chaîne pour le téléprompteur), sans réécrire un seul mot. */
export function phrasesDuTexteDit(texte: string): string[] {
  return texte
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * « J'AI DÉJÀ FILMÉ MA VIDÉO » (retour prod du 09/10) : Will a déjà filmé sa vidéo face caméra et colle le texte qu'il a
 * dit. Crée, SANS aucun appel Claude, un sujet numéroté, son texte (un seul bloc « corps », une phrase par segment) et
 * une version facecam « je lis » VALIDÉE dont le téléprompteur est mis en forme par le code (`miseEnFormePrompteur`,
 * comme la chaîne). Les mots sont ceux de Will, tels quels : les sous-titres « je lis » en viennent.
 * Ensuite : `/envoyer/<varianteId>` (`vueEnvoiFacecam`, `recevoirVideoFacecam`, `monterJeLis`).
 */
export async function creerVersionFacecamDepuisTexte(texte?: string, titre?: string): Promise<{ varianteId: Id }> {
  await exigerSession();
  // Script facultatif (18/10) : sans texte, la version est créée quand même (les sous-titres viennent de la transcription).
  const phrases = phrasesDuTexteDit(texte ?? "");
  if ((texte ?? "").length > TEXTE_DEJA_FILME_MAX) throw new ErreurStudio("TEXTE_TROP_LONG", "Ce texte est trop long pour une vidéo face caméra.");
  const d = depots();
  const format = formatGenerateur(ID_FORMAT_FACECAM);
  const recette = format.recette;
  const mode = "teleprompteur" as const;
  const adresse = "vous" as const;
  // Format à un seul réseau (`declinaison: "aucune"`) : un code, une version.
  const reseau: ReseauDeclinaison = "tiktok";
  const idee = titre?.replace(/\s+/g, " ").trim().slice(0, 140) || phrases[0]?.split(" ").slice(0, 10).join(" ") || TITRE_SANS_TEXTE;

  // Lot L5 : un fichier filmé par Will n'a pas d'écran pour choisir « autre sujet / refaire » ici : aucun contrôle de sujet (à confirmer).
  const m = await creerSujet({ idee, reseaux: [reseau], formatId: format.id, adresse, mode }, { sansControle: true });
  const numero = await attribuerNumero(m.id, { episode: false });

  const scriptId = nouvelId("script");
  const blocs: BlocScript[] = [{ id: `${scriptId}-corps`, blocRecette: "corps", segments: phrases.map((p, i) => ({ id: `${scriptId}-s${i + 1}`, texte: p })) }];
  const script: Script = {
    id: scriptId,
    formatId: format.id,
    versionFormat: format.version,
    sujet: idee,
    adresse,
    version: 1,
    blocs,
    favori: false,
    reference: false,
    statutEditorial: "valide",
    marqueId: m.marqueId,
    scriptMaitreId: m.id,
    mode,
    versionRecette: recette.version,
    estDemo: m.estDemo,
    ...horodatage(),
  };
  const v: VarianteReseau = {
    id: nouvelId("var"),
    code: codeVariante({ numero, codeFormat: format.codeClassement, reseau, mode, adresse }),
    scriptMaitreId: m.id,
    scriptId,
    formatId: format.id,
    reseau,
    version: 1,
    versionRecette: recette.version,
    ouverture: [],
    fin: [],
    accrocheId: "",
    appel: { type: "sauvegarde", texte: "", selonObjectif: false },
    boucle: false,
    segmentFacultatifRetenu: false,
    dureeEstimeeSec: 0,
    ratios: [format.ratioMaitre, ...format.ratios.filter((r) => r !== format.ratioMaitre)],
    encadre: { texte: idee },
    publication: { texte: "", motsDiese: [], premiereLigne: "", sources: [], rappels: {}, etiquetteIAPlateforme: false, justifications: [] },
    prompteur: miseEnFormePrompteur(blocs),
    empreinteCorps: empreinteCorps(blocs),
    empreinteTexte: "",
    note: { globale: 0, criteres: {}, commentaire: "Texte déjà filmé par Will : aucune écriture, aucune note." },
    controles: { passe: true, violations: [], versionControles: 0, le: maintenant() },
    etat: "a-relire",
    estDemo: m.estDemo,
    // Texte de Will, jamais contrôlé : jamais de voyant rouge à confirmer (`domaine/voyant-rouge`).
    ...({ origine: "will" } as object),
    ...horodatage(),
  };
  const dit = texteDesBlocs(assemblerBlocs(script, v));
  v.empreinteTexte = empreinte(dit);
  v.dureeEstimeeSec = Math.max(1, Math.round(dit.split(/\s+/).filter(Boolean).length / recette.debitParMode[mode]));

  // Unicité (code, version) contrôlée sous verrou avec l'écriture, comme l'écriture d'un sujet.
  await sousVerrou(async () => {
    const existantes = await d.variantes.lister((x) => x.code === v.code);
    if (existantes.some((x) => !x.archiveLe)) throw new ErreurStudio("DEJA_ECRIT", `Cette version existe déjà (${v.code}).`);
    v.version = Math.max(0, ...existantes.map((x) => x.version)) + 1;
    await d.scripts.enregistrer(script);
    await d.variantes.enregistrer(v);
  });
  await d.scriptsMaitres.modifier(m.id, { etat: undefined, manque: undefined });
  await validerVariante(v.id);
  await journaliser("sujet", `n° ${numero} : vidéo face caméra déjà filmée, texte de Will gardé tel quel (aucune écriture)`, { type: "sujet", id: m.id });
  return { varianteId: v.id };
}

export interface ResultatReception {
  videoId: Id;
  travailId?: Id;
  /** Le montage n'a pas pu partir : pourquoi, en mots simples (la vidéo est bien reçue). */
  enAttente?: string;
  /** C-10 : la phrase d'avis sur la prise reçue ; réglage `facecam.avisLog`. */
  avis?: string;
}

/** C-10 : seul contrôle possible d'un envoi depuis Google Drive. Éteint : aucune lecture. */
async function avisDeLaReception(fichierId: Id): Promise<{ avis?: string }> {
  if ((await lireReglageFacecam<boolean>("facecam.avisLog")) !== true) return {};
  const lu = await avisDeLaPrise(fichierId);
  return lu === "log" ? { avis: AVIS_LOG } : lu === "dolby-5" ? { avis: AVIS_DOLBY_5 } : lu === "image-plate" ? { avis: AVIS_IMAGE_PLATE } : {};
}

/** C-10 : le même avis dans l'encart « Votre prise » du montage qui vient de partir. Ne fait jamais échouer la réception. */
export async function porterALEncart(travailId: Id | undefined, avis: string | undefined): Promise<void> {
  if (!travailId || !avis) return;
  try {
    // Lu et écrit SOUS le verrou de la boucle : ses écritures ne passent pas entre les deux.
    await sousVerrou(async () => {
      const t = await depots().travaux.obtenir(travailId);
      if (t) await depots().travaux.modifier(travailId, { parametres: { ...t.parametres, avisEnvoi: avis } });
    });
  } catch {
    console.warn("Face caméra : avis de réception non porté à l'encart.");
  }
}

/**
 * B-14 : la réponse aux avis « prévenir tôt ». Rien tant que le montage en cours n'en porte aucun. La prise n'est jamais
 * effacée et la vidéo jamais mise à la corbeille.
 */
export async function repondreAvisPrise(videoId: Id, reponse: "monter" | "refilmer"): Promise<{ etat: "rien" | "continue" | "annulee" }> {
  await exigerSession();
  const gestes: string[] = [GESTES_AVIS.monter.id, GESTES_AVIS.refilmer.id];
  const travail = (await depots().travaux.lister((t) => t.cibleId === videoId && t.statut !== "termine" && t.statut !== "annule" && t.statut !== "echec")).find((t) =>
    constatsDeLaPrise(t.parametres).some((c) => c.gestes.some((g) => gestes.includes(g.id))),
  );
  if (!travail) return { etat: "rien" };
  if (reponse === "monter") {
    await journaliser("fabrication", "Avis sur la prise : « Monter quand même »", { type: "video", id: videoId });
    return { etat: "continue" };
  }
  const { annulerTravail } = await import("./travaux");
  if (!(await annulerTravail(travail.id))) return { etat: "rien" };
  await journaliser("fabrication", "Avis sur la prise : « Je refilme », montage arrêté", { type: "video", id: videoId });
  return { etat: "annulee" };
}

/** D-20a : les réglages choisis avant l'envoi, rangés sur la vidéo. Ils ne font jamais échouer une réception. */
async function rangerReglages(videoId: Id, choisis: unknown): Promise<void> {
  const d = depots();
  try {
    const { valeurs, erreurs } = lireReglages(choisis);
    if (Object.keys(erreurs).length) await journaliser("tournage", "Réglages choisis avant l'envoi : une partie n'est pas lisible, elle est ignorée", { type: "video", id: videoId });
    const retenues = seulement(valeurs, (await ouvertureDesReglages()).ouverts);
    const video = await d.videos.obtenir(videoId);
    if (!video || !Object.keys(retenues).length) return;
    const entrees = { ...video.entrees, facecamReglages: retenues } as Record<string, unknown>;
    await d.videos.modifier(videoId, {
      entrees: retenues.formats ? entreesAvecFormats(entrees, retenues.formats) : entrees,
      ...(retenues.niveauAnimation ? { styles: { ...video.styles, dosageMotion: retenues.niveauAnimation } } : {}),
      ...(retenues.formats ? { ratios: retenues.formats } : {}),
    });
  } catch {
    console.warn("Face caméra : réglages d'avant l'envoi non rangés.");
  }
}

/** Le montage TERMINÉ de cette vidéo qui portait déjà ce fichier ; `undefined` : il n'y en a pas. */
async function montageFiniDeLaPrise(videoId: Id, fichierId: Id): Promise<Id | undefined> {
  const d = depots();
  const cle = (await d.fichiers.obtenir(fichierId))?.cleStockage;
  if (!cle) return undefined;
  for (const t of await d.travaux.lister((x) => x.cibleId === videoId && x.type === "fabrication" && x.statut === "termine")) {
    const version = t.versionId ? await d.versions.obtenir(t.versionId) : null;
    if (version?.commande?.prises?.some((p) => p.cle === cle)) return t.id;
  }
  return undefined;
}

export async function recevoirVideoFacecam(varianteId: Id, fichierId: Id, dureeSec: number, demande?: string, reglages?: unknown): Promise<ResultatReception> {
  await exigerSession();
  const d = depots();
  const v = await d.variantes.obtenir(varianteId);
  if (!v || v.archiveLe) throw new ErreurStudio("INTROUVABLE", "Cette version n'existe plus.");
  if (v.formatId !== ID_FORMAT_FACECAM) throw new ErreurStudio("FORMAT", "Cet envoi est réservé aux vidéos face caméra.");

  // Séance de la version (la plus récente), sinon une séance d'une seule version.
  const seances = (await d.sessionsTournage.lister((s) => !s.archiveLe && s.varianteIds.includes(varianteId))).sort((a, b) => b.creeLe.localeCompare(a.creeLe));
  const seance = seances[0] ?? (await creerSeance([varianteId]));
  const { videoId } = await enregistrerPrise({ seanceId: seance.id, varianteId, fichierId, dureeSec });
  // D-13 : les captures en attente suivent la vidéo ; leur panne n'arrête jamais la réception (réglage éteint : rien).
  await rattacherCaptures(videoId, varianteId).catch(() => journaliser("tournage", "Les captures en attente n'ont pas pu être rattachées à la vidéo", { type: "video", id: videoId }));

  const texte = demande?.trim().slice(0, 1000);
  if (texte) {
    const video = await d.videos.obtenir(videoId);
    const entrees = (video?.entrees ?? {}) as Record<string, unknown>;
    const facecam = lireEntreesFacecam(entrees);
    // Réception refaite après une coupure (D-18) : la même demande n'est pas notée deux fois.
    const deja = facecam.consignes.some((c) => c.origine === "ecrite" && c.texte === texte);
    const consigne: ConsigneFacecam = { id: nouvelId("csg"), origine: "ecrite", texte, etat: "comprise", le: maintenant() };
    if (!deja) await d.videos.modifier(videoId, { entrees: { ...entrees, facecam: { ...facecam, consignes: [...facecam.consignes, consigne] } } });
  }
  if (reglages !== undefined) await rangerReglages(videoId, reglages);
  await journaliser("tournage", "Vidéo face caméra reçue depuis l'iPhone", { type: "video", id: videoId });

  const avis = await avisDeLaReception(fichierId);
  // « Reprendre » après une réponse perdue : la prise déjà montée rend son montage, aucun second ne part.
  const fini = await montageFiniDeLaPrise(videoId, fichierId);
  if (fini) return { videoId, travailId: fini, ...avis };
  try {
    const { monterJeLis } = await import("./fabrication-reseaux");
    // Format sans prix : l'accord est donné d'office côté serveur (`accordDuFormat`), aucun accord écrit en dur ici.
    const r = await monterJeLis(varianteId, { confirme: false });
    await porterALEncart(r.travailId, avis.avis);
    return { videoId: r.videoId, travailId: r.travailId, ...avis };
  } catch (e) {
    if (e instanceof ErreurStudio) {
      // X-06 : réglage allumé, l'attente est gardée et la boucle relancera. La noter ne fait jamais échouer la réception.
      await import("./relance-facecam").then((m) => m.noterAttente(videoId, varianteId, e)).catch(() => undefined);
      return { videoId, enAttente: e.message, ...avis };
    }
    throw e;
  }
}

/** Vidéos face caméra validées et pas encore reçues : « Envoyer ma vidéo de : … » sur l'accueil (la plus récente d'abord). */
export async function versionsFacecamAEnvoyer(limite = 3): Promise<{ varianteId: Id; titre: string }[]> {
  await exigerSession();
  const { listerVersionsATourner } = await import("./tournage");
  return (await listerVersionsATourner())
    .filter((v) => v.formatId === ID_FORMAT_FACECAM)
    .slice(0, limite)
    .map((v) => ({ varianteId: v.id, titre: v.titre ?? v.code }));
}
