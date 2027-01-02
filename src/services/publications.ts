/**
 * KIT DE PUBLICATION, ENVOI (simulé) ET CALENDRIER (B.8 #8, AV2.3-1/11/12/13, AV2.4-2/4).
 */
import "server-only";
import { PINTEREST_TOUR_GENERAL, RESEAUX_VISUEL_ENVOI, estReseauVisuelEnvoi, type ReseauVisuelEnvoi } from "@/domaine/reseaux-visuel-envoi";
import { type Id, type IdReseau, type KitPublication, type LigneCout, type ModeEnvoiPublication, type Montant, type Publication, type TexteReseau, type Video, estRapatriee, sourceSure, videoIdSure } from "@/domaine/types";
import { compteDuReseau } from "@/domaine/plan-editorial/types";
import { centimesUsd } from "@/fournisseurs/claude/tarifs";
import { DELAI_TOTAL_MS } from "@/fournisseurs/claude/client";
import { estimationRealisteRole } from "@/generateur/roles/estimation";
import { donneesPublication, entreePublication, ESSAIS_TEXTE_PUBLICATION, EVALUATIONS_PUBLICATION, evaluerPublication, finaliserPublication, libellesDesEchecs, motsDiesePermis, rolePublication } from "@/generateur/roles/publication";
import { choisirDansFamille, estInterdit, famillePour, type FamillesHashtags } from "@/reseaux/hashtags";
import { RAPPEL_VOTRE_MARQUE } from "@/domaine/votre-marque";
import { pireCasRole } from "@/generateur/roles/types";
import { additionner, usdVersEur } from "@/lib/montants";
import { claudeTextesActif, executerRolePourVideo } from "./depense-claude-video";
import { taux } from "./generation-claude";
import { texteScript } from "@/domaine/derivations";
import { casesRequises, mentionIAActive, trouverFormat } from "@/formats";
import { nouvelId } from "@/lib/ids";
import { commandeEnEssai } from "@/moteurs";
import { estCleDemo } from "@/domaine/miniatures";
import { cleJour } from "@/lib/dates";
import { ecarterDoublonsEnvoi, envoiProcheConnu, estLigneDeProgrammation } from "@/domaine/doublon-envoi";
import { dureeDeLaVideo } from "@/domaine/duree-video";
import { avertissementReelFacebook } from "@/domaine/reel-facebook";
import { lienDeVersion, PAGE_SUIVIE_PAR_DEFAUT } from "@/domaine/mesures";
import { nomDuReseau } from "@/reseaux/hors-video";
import { listerReseaux, verifierPourReseau, type AvertissementReseau } from "@/reseaux";
import { libelleFichierEnvoye, meilleureSortie } from "@/reseaux/sorties";
import { occupeBuffer, refusDoublonEntreOutils, serviceHistorique, type ComptesPourReseau } from "@/domaine/buffer";
import { cleEnvoiPublication, estChezUnOutil, OUTILS_ENVOI, outilDe, type OutilPublication } from "@/domaine/outil-publication";
import { libelleComptes, libelleReseaux } from "@/domaine/comptes-envoi";
import { creneauEnvoyable, visuelEnvoyable } from "@/domaine/plan-editorial/envoyable";
import { ErreurBuffer, PHRASES_BUFFER, premierCommentaireTransmissible, verifierPremierCommentaire } from "@/fournisseurs/publication/buffer";
import { motsInterditsEnvoi } from "@/fournisseurs/publication/mots-interdits-envoi";
import { raisonsVideoEpingle, type CanalPublication, type FournisseurPublication } from "@/fournisseurs/types";
import { depots, ErreurStudio, filtreExemples, fournisseur, fournisseurSimule, horodatage, journaliser, lireParametre, maintenant, sousVerrou } from "./_commun";
import { etatStockage } from "./etat-branchements";
import { ErreurZernio } from "@/fournisseurs/publication/zernio-erreurs";
import { premierCommentaireTransmissibleZernio } from "@/fournisseurs/publication/zernio-corps";
import { placerHashtags, RESEAUX_PLACEMENT, type PlacementHashtags, type ReseauPlacement, type SortiePlacement } from "@/reseaux/placement-hashtags";
import { lirePlacements } from "./placement-hashtags";
import { inscrireSansRisque } from "./plan-video";
import { fournisseurParId } from "@/fournisseurs";
import { outilDeEnvoi } from "./routage-publication";
import { ciblesZernioPour, traduireSelectionVersZernio } from "./zernio-cibles";
import { codeDeErreur, journaliserEnvoi } from "./journal-envoi";
import { canauxEnregistres, cleEnvoiBuffer, comptesBufferPour, lireModeBuffer, memoriserComptesBuffer, noterErreurBuffer, passerProgrammee, reconcilierEnvoi, versErreurStudio } from "./buffer";
import { exigerSession } from "./auth";
import { exigerYoutubeZernioPret } from "./youtube-zernio";
import { PROFILS_RESEAUX } from "@/briques/visuels/reseaux";
import { BASE_PUBLIQUE } from "@/domaine/site-videos/contrat";
import { lienDuSite, lienPageVide, MESSAGE_PAGE_VIDE } from "@/fournisseurs/publication/liens-du-site";
import { construireDemandeVisuel, type FichierVisuel } from "./demande-publication-visuel";
import { verifierTexteAlternatif } from "./texte-alternatif-visuel";
import { essaiCouvre, porteCalendrierPour } from "./essai-zernio";
import { storiesActives } from "./zernio";
import { reseauxParDefautNeufs } from "@/domaine/reseaux-par-defaut";
import { urlsFichiers } from "./fichiers";
import { versCarte } from "./presentation";
import { creditsVideo, obtenirVideo, sousTitresCourants } from "./videos";
import { synchroniserEtats, versionDeVideo } from "./generateur";
import { estApercu, exigerVersionFinale } from "./apercu-facecam";
import { versionsCourantes } from "@/domaine/derivations-generateur";
import type { VueKit, VueKitReseau, VueVideoCarte } from "./vues";
import { lireFamilles } from "./hashtags";
import { listerSeries, serieDeVideo, votreMarqueDeVideo } from "./series";
import { creerNotification } from "./notifications";
import { premierCommentaireDeVideo } from "./premier-commentaire";
import { choisirSourceTextePost, scriptGardeEcrans, scriptGardeFacecam, scriptGardeSousTitres, scriptGardeTableau, type OrigineSourcePost } from "./source-texte-post";
import { formatSansRedacteur, textesDeLaVersion, type TextesDeVersion } from "./textes-version-generateur";
import { liensSousTitresParReseau } from "./sous-titres-par-reseau";
import { sousVerrouKit } from "./verrou-kit";
import { construirePasseportDEssai, pagePourYoutube, passeportDeLaVideo } from "./site-videos";
import { descriptionAvecPage, RESEAUX_LIEN_SITE } from "@/domaine/site-videos/youtube";
import { estCompteParDefaut } from "@/domaine/plan-editorial/compte-par-defaut";

/*
 * Lot R2 : les textes du kit s'écrivent sous le verrou local du kit (`verrou-kit.ts`, un seul processus studio) : la
 * création du kit (deux affichages simultanés ne créent plus deux kits), une retouche de l'opérateur et un texte rendu par
 * Claude ne s'effacent jamais l'un l'autre.
 */

/** Ce que les textes d'une vidéo reprennent : son texte validé, la mention (si activée), les crédits. */
interface SourceTextes {
  video: Video;
  texteValide: string;
  /** La mention n'est ajoutée au texte que si elle est activée (décision de l'opérateur du 01/10). */
  mention: string;
  credits: string[];
  /** Équipe 7 : « Vos hashtags » par réseau (les textes du studio y piochent, le code l'applique). */
  familles: FamillesHashtags;
  /** TXT-SOURCE : le titre envoyé au rédacteur, seulement quand il est la source (aucun script) ; sinon vide. */
  titreDemande: string;
  /** TXT-SOURCE : d'où vient `texteValide` (« titre » : aucun script, l'écran le dit). */
  texteDepuis: OrigineSourcePost;
}

/**
 * TXT-SOURCE : les scripts que le générateur de la vidéo a gardés (brouillon du tableau, script validé de la face caméra
 * animée, écrans du cas concret, fiche de l'image → vidéo, sous-titres de la face caméra). Lecture seule, tolérante : au moindre doute, rien.
 */
async function scriptsGardesParLeGenerateur(video: Video): Promise<(string | null)[]> {
  const gardes: (string | null)[] = [scriptGardeTableau(video.entrees)];
  try {
    const d = depots();
    const versions = (await d.versions.lister((v) => v.videoId === video.id)).sort((a, b) => b.numero - a.numero);
    gardes.push(...versions.map((v) => scriptGardeFacecam(v.commande?.entrees)));
    const { ID_MOTEUR_CAS_CONCRET } = await import("@/moteurs/montage-cas-concret");
    const { ficheDuTravail } = await import("./cas-concret-scripts");
    const cas = versions.find((v) => v.commande?.moteurId === ID_MOTEUR_CAS_CONCRET && v.travailId);
    gardes.push(cas ? scriptGardeEcrans(ficheDuTravail((await d.travaux.obtenir(cas.travailId!)) ?? null)?.ecrans) : null);
    const { travailImageVideo } = await import("./image-video-carte");
    const etat = (await travailImageVideo(video.id))?.parametres?.imageVideo as { version?: unknown; script?: { fiche?: { ecrans?: unknown } } } | undefined;
    gardes.push(etat?.version === "fabrication-iv/1" ? scriptGardeEcrans(etat.script?.fiche?.ecrans) : null);
  } catch {
    // Illisible : ces sources comptent comme absentes, le titre ne sert qu'à défaut.
  }
  // En dernier : ce que la face caméra dit vraiment, d'après les sous-titres de la version choisie.
  if (video.formatId === "facecam") gardes.push(scriptGardeSousTitres((video.versionChoisieId ? await sousTitresCourants(video.versionChoisieId).catch(() => null) : null)?.segments));
  return gardes;
}

async function sourceTextes(video: Video, credits: string[]): Promise<SourceTextes> {
  const script = video.scriptId ? await depots().scripts.obtenir(video.scriptId) : null;
  const scriptRelie = script ? texteScript(script.blocs) : null;
  // Les lectures du générateur ne servent qu'à défaut de script relié.
  const gardes = scriptRelie?.trim() ? [] : await scriptsGardesParLeGenerateur(video);
  const source = choisirSourceTextePost({ scriptRelie, gardes, titre: video.titre });
  return { video, texteValide: source.texte, texteDepuis: source.origine, titreDemande: source.origine === "titre" ? video.titre : "", mention: video.mentionIA.dansLegende ? video.mentionIA.texte + "." : "", credits, familles: await lireFamilles() };
}

/** Équipe 7 : mots-dièse d'un texte du studio ramenés à la famille du réseau (sans famille : seulement sans interdit). */
function dansLaFamille(t: TexteReseau, reseau: IdReseau, familles: FamillesHashtags): TexteReseau {
  const motsDiese = choisirDansFamille(t.motsDiese, famillePour(reseau, familles), motsDiesePermis(reseau).valeur);
  return motsDiese.join(" ") === t.motsDiese.join(" ") ? t : { ...t, motsDiese };
}

/** Texte d'essai d'un réseau (rédacteur choisi, dont `ecrire` ne dépense jamais : simulation, ou Claude inscrit). */
async function texteEssai(s: SourceTextes, reseau: IdReseau, redaction?: Awaited<ReturnType<typeof fournisseur<"texte-reseaux">>>): Promise<TexteReseau> {
  const t = await (redaction ?? (await fournisseur("texte-reseaux"))).ecrire({
    reseau,
    titre: s.titreDemande,
    sujet: s.video.sujet,
    texteScript: s.texteValide,
    mentionIA: s.mention,
    credits: s.credits,
    formatId: s.video.formatId,
    dureeSec: s.video.dureeCibleSec,
    adresse: s.video.adresse,
  });
  return dansLaFamille(t, reseau, s.familles);
}

/** Même texte (corps, mots-dièse, titre) ? */
function memeTexte(a: TexteReseau | undefined, b: TexteReseau | undefined): boolean {
  return (a?.texte ?? "") === (b?.texte ?? "") && (a?.motsDiese ?? []).join(" ") === (b?.motsDiese ?? []).join(" ") && (a?.titre ?? "") === (b?.titre ?? "");
}

/**
 * Le texte est-il encore le texte d'essai INTACT ? Seul un texte d'essai intact peut être remplacé sans geste de l'opérateur :
 * jamais un texte de Claude, d'une version ou retouché à la main — même une retouche ancienne, d'avant le drapeau
 * `modifieAMain` (le texte ne serait plus égal au texte d'essai d'aujourd'hui).
 */
function essaiIntact(t: TexteReseau | undefined, essai: TexteReseau): boolean {
  return !t || (!t.source && !t.modifieAMain && memeTexte(t, essai));
}

/** Crée le kit s'il n'existe pas, avec les textes d'essai (gratuits). Sous le verrou du kit. */
async function kitOuCreation(videoId: string): Promise<KitPublication> {
  return sousVerrouKit(async () => {
    const d = depots();
    const existant = await d.kits.trouver((k) => k.videoId === videoId);
    if (existant) return existant;
    const video = await d.videos.obtenir(videoId);
    if (!video) throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe plus.");
    const s = await sourceTextes(video, await creditsVideo(videoId));
    // KIT-CC-IV : cas concret et image → vidéo écrivent eux-mêmes leurs textes : ceux de la version, sinon rien (jamais d'essai).
    const deVersion = await textesDeLaVersion(videoId);
    const textes: KitPublication["textes"] = {};
    if (deVersion) for (const r of listerReseaux()) textes[r.id] = deVersion[r.id] ?? { texte: "", motsDiese: [] };
    else {
      const redaction = await fournisseur("texte-reseaux");
      for (const r of listerReseaux()) textes[r.id] = await texteEssai(s, r.id, redaction);
    }
    // Vidéos sur le site (lot S1) : le passeport d'essai naît avec le kit (gratuit) ; une vidéo pas prête n'en reçoit pas.
    const passeportWeb = await construirePasseportDEssai(video, s.credits);
    const kit: KitPublication = {
      id: nouvelId("kit"),
      videoId,
      textes,
      credits: s.credits,
      ...(passeportWeb ? { passeportWeb } : {}),
      // E2E-2 parcours n° 7 : « Cochez ce que vous avez vérifié » part de zéro (rien n'est coché à la place de l'opérateur).
      avantDePublier: { image: false, son: false, sousTitres: false, mentionIA: false, droits: false },
      ...horodatage(),
    };
    return d.kits.enregistrer(kit);
  });
}

/**
 * Pose un texte rendu par Claude SEULEMENT si le texte du kit n'a pas bougé pendant l'écriture (l'opérateur a pu le retoucher
 * entre-temps : sa retouche gagne toujours). Sous le verrou du kit.
 */
async function poserSiInchange(kitId: Id, reseau: IdReseau, avant: TexteReseau | undefined, nouveau: TexteReseau): Promise<boolean> {
  return sousVerrouKit(async () => {
    const kit = await depots().kits.obtenir(kitId);
    if (!kit) return false;
    const actuel = kit.textes[reseau];
    if (!memeTexte(actuel, avant) || !!actuel?.modifieAMain !== !!avant?.modifieAMain || actuel?.source !== avant?.source) return false;
    await depots().kits.modifier(kitId, { textes: { ...kit.textes, [reseau]: nouveau } });
    return true;
  });
}

type IssueClaude = { ok: true; texte: TexteReseau } | { ok: false; message: string; arret: boolean };

/**
 * Un texte écrit par Claude (rôle `publication`), par le chemin de dépense de la vidéo. Une sortie qui échoue à une
 * évaluation CRITIQUE (nombre inventé, faux témoignage, mention écrite, adresse, longueur, lien, tournure interdite) est
 * rejetée : UNE reprise ciblée, puis le texte actuel est gardé. Rien d'inventé n'entre dans le kit.
 */
async function texteParClaude(s: SourceTextes, reseau: IdReseau, options: { parWill?: boolean } = {}): Promise<IssueClaude> {
  const v = s.video;
  const nom = nomDuReseau(reseau);
  const lien = { type: "video" as const, id: v.id };
  let donnees = donneesDe(s, reseau, await depots().reglesDatees.lister());
  for (let tour = 1; tour <= ESSAIS_TEXTE_PUBLICATION; tour++) {
    const r = await executerRolePourVideo(v.id, rolePublication, entreePublication(donnees), { etape: `Texte de publication · ${nom}`, ...(options.parWill ? { parWill: true } : {}) });
    if (!r.ok) return { ok: false, message: r.message, arret: true };
    if (r.marqueur) {
      console.info(`[studio] texte ${reseau} de ${v.id} : marqueur ${r.marqueur}`);
      await journaliser("publication", `Texte ${nom} : Claude n'a pas trouvé de quoi écrire sans rien inventer ; le texte actuel est gardé`, lien);
      return { ok: false, message: `Claude n'a pas trouvé de quoi écrire ce texte sans rien inventer : le texte actuel est gardé.`, arret: false };
    }
    const echecs = r.donnees ? evaluerPublication(r.donnees, donnees, { critiques: true }) : [`sortie illisible (${r.invalide ?? "vide"})`];
    if (r.donnees && !echecs.length) {
      const remarques = evaluerPublication(r.donnees, donnees).filter((e) => !EVALUATIONS_PUBLICATION.find((x) => e.startsWith(`${x.id} :`))?.critique);
      if (remarques.length) {
        console.info(`[studio] texte ${reseau} de ${v.id} corrigé : ${remarques.join(" ; ").slice(0, 500)}`);
        await journaliser("publication", `Texte ${nom} écrit par Claude, retouché par le studio : ${libellesDesEchecs(remarques).join(", ")}`, lien);
      }
      return { ok: true, texte: finaliserPublication(r.donnees, { reseau, titreVideo: v.titre, mention: s.mention, credits: s.credits, famille: famillePour(reseau, s.familles) }) };
    }
    console.info(`[studio] texte ${reseau} de ${v.id} refusé (essai ${tour}) : ${echecs.join(" ; ").slice(0, 500)}`);
    await journaliser("publication", `Texte ${nom} refusé (essai ${tour} sur ${ESSAIS_TEXTE_PUBLICATION}) : ${libellesDesEchecs(echecs).join(", ")}`, lien);
    donnees = { ...donnees, corrections: echecs };
  }
  return { ok: false, message: "Claude n'a pas écrit un texte utilisable : le texte actuel est gardé.", arret: false };
}

/**
 * CORRECTEUR FINAL A (VERIF-E2E-1 n° 3 et 5) : la version choisie de cette vidéo sort-elle du moteur d'essai (vidéo de
 * démonstration) ? Alors Claude n'écrit rien (rien n'est payé, l'écriture automatique reste pour la vraie vidéo) et la
 * vidéo ne part jamais chez Buffer.
 */
export async function videoEnEssai(video: Pick<Video, "versionChoisieId"> & Partial<Pick<Video, "origineVideo">>): Promise<boolean> {
  if (video.origineVideo === "importee" || !video.versionChoisieId) return false;
  return commandeEnEssai((await depots().versions.obtenir(video.versionChoisieId))?.commande);
}

/** TEST-UI-REEL U8 : un de ces fichiers est-il une vidéo de démonstration (dossier du studio) ? */
async function fichiersDeDemonstration(ids: (string | undefined)[]): Promise<boolean> {
  const fichiers = await Promise.all([...new Set(ids.filter((x): x is string => !!x))].map((id) => depots().fichiers.obtenir(id)));
  return fichiers.some((f) => estCleDemo(f?.cleStockage));
}

/** Claude écrira-t-il les textes de cette vidéo tout seul à la fin de sa fabrication ? (Aucune dépense ici.) */
async function ecritureAutoPrevue(video: Video): Promise<boolean> {
  if (video.estDemo || video.varianteId || !(await claudeTextesActif())) return false;
  // X11 : un format qui écrit lui-même ses textes de publication (« aucune ») n'a ni la ligne ni l'écriture automatique.
  if (trouverFormat(video.formatId)?.ecranVideo?.publication === "aucune") return false;
  return !(await depots().kits.trouver((k) => k.videoId === video.id))?.ecritureAuto;
}

/**
 * Marque, sous le verrou du kit, que l'écriture automatique de cette vidéo a eu lieu : elle ne part qu'UNE fois par
 * vidéo (deux suites simultanées n'écrivent pas deux fois). `false` : déjà faite.
 */
async function reserverEcritureAuto(kitId: Id): Promise<boolean> {
  return sousVerrouKit(async () => {
    const kit = await depots().kits.obtenir(kitId);
    if (!kit || kit.ecritureAuto) return false;
    await depots().kits.modifier(kitId, { ecritureAuto: { le: maintenant(), nonEcrits: [] } });
    return true;
  });
}

/**
 * Crée le kit d'une vidéo s'il n'existe pas (textes d'essai, gratuits). Lot R2 (C9) : Claude n'écrit QUE si
 * `autoriserDepense` (suite de la PREMIÈRE fabrication), UNE seule fois par vidéo (`ecritureAuto`, même après un échec :
 * les réseaux non écrits y sont notés et ne repartent que par « Réécrire »), seulement pour les réseaux par défaut de
 * l'opérateur, seulement un texte d'essai intact, jamais pour une vidéo d'exemple ni pour une vidéo de version (son texte vient
 * déjà du générateur). L'affichage (`obtenirKit`) passe `false` : il ne dépense jamais.
 */
export async function genererKit(videoId: string, options: { autoriserDepense?: boolean } = {}): Promise<KitPublication> {
  const kit = await kitOuCreation(videoId);
  if (!options.autoriserDepense) return kit;
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  if (!video || (await formatSansRedacteur(videoId)) || (await videoEnEssai(video)) || !(await ecritureAutoPrevue(video)) || !(await reserverEcritureAuto(kit.id))) return kit;
  const s = await sourceTextes(video, kit.credits);
  const redaction = await fournisseur("texte-reseaux");
  const nonEcrits: IdReseau[] = [];
  let arret = false;
  for (const reseau of await reseauxParDefaut()) {
    // Vidéo supprimée définitivement pendant l'écriture (kit effacé avec elle) : plus aucun appel, rien n'est écrit.
    if (!(await d.kits.obtenir(kit.id))) return kit;
    const avant = (await d.kits.obtenir(kit.id))?.textes[reseau];
    if (!essaiIntact(avant, await texteEssai(s, reseau, redaction))) continue;
    // Après un arrêt (plafond, limite, crédit), rien d'autre ne part : les réseaux restants sont notés non écrits.
    const r: IssueClaude = arret ? { ok: false, message: "", arret: true } : await texteParClaude(s, reseau);
    if (!(await d.kits.obtenir(kit.id))) return kit;
    if (r.ok) {
      if (!(await poserSiInchange(kit.id, reseau, avant, r.texte))) await journaliser("publication", `Texte ${nomDuReseau(reseau)} : retouché pendant l'écriture, votre version est gardée`, { type: "video", id: videoId });
    } else {
      nonEcrits.push(reseau);
      arret ||= r.arret;
    }
  }
  if (nonEcrits.length) {
    await sousVerrouKit(async () => {
      const k = await d.kits.obtenir(kit.id);
      if (k) await d.kits.modifier(kit.id, { ecritureAuto: { le: k.ecritureAuto?.le ?? maintenant(), nonEcrits } });
    });
    await journaliser("publication", `Textes non écrits par Claude (${nonEcrits.map((r) => nomDuReseau(r)).join(", ")}) : le texte d'essai reste, « Réécrire » le fait écrire`, { type: "video", id: videoId });
  }
  return (await d.kits.obtenir(kit.id)) ?? kit;
}

/**
 * Lot R2 (décision du 03/10) : la ligne « Textes des réseaux » de l'estimation d'une fabrication, quand Claude écrira
 * les textes tout seul à la fin (réseaux par défaut). Estimation réaliste ; comptée dans le total annoncé et engagée sur
 * le budget, mais `facultative` : elle ne bloque jamais le lancement (faute de crédit, les textes restent en essai). `null` : rien ne sera écrit par Claude (simulation, exemple, version, déjà écrit).
 */
export async function ligneTextesDesReseaux(videoId: Id, options: { essai?: boolean } = {}): Promise<LigneCout | null> {
  // CORRECTEUR FINAL A : une vidéo d'essai (moteur de simulation) ne fait jamais écrire ni payer Claude.
  if (options.essai) return null;
  const video = await depots().videos.obtenir(videoId);
  if (!video || !(await ecritureAutoPrevue(video))) return null;
  const s = await sourceTextes(video, await creditsVideo(videoId));
  const regles = await depots().reglesDatees.lister();
  const reseaux = await reseauxParDefaut();
  let usd = 0;
  for (const reseau of reseaux) usd += estimationRealisteRole(rolePublication, entreePublication(donneesDe(s, reseau, regles)));
  const total = usdVersEur(centimesUsd(usd), await taux());
  return { etape: "Textes des réseaux", fournisseur: "anthropic", unite: "appel", quantite: reseaux.length, prixUnitaire: { ...total, centimes: Math.ceil(total.centimes / Math.max(1, reseaux.length)) }, total, nature: "estime", facultative: true };
}

/** Ajoute la ligne « Textes des réseaux » à une estimation de fabrication (copie, rien n'est modifié en place). */
export async function avecTextesDesReseaux<E extends { lignes: LigneCout[]; total: Montant }>(videoId: Id, estimation: E, options: { essai?: boolean } = {}): Promise<E & { textesReseaux?: Montant }> {
  const l = await ligneTextesDesReseaux(videoId, options);
  return l ? { ...estimation, lignes: [...estimation.lignes, l], total: additionner(estimation.total, l.total), textesReseaux: l.total } : estimation;
}

function donneesDe(s: SourceTextes, reseau: IdReseau, regles: Awaited<ReturnType<ReturnType<typeof depots>["reglesDatees"]["lister"]>>) {
  const v = s.video;
  return donneesPublication({ reseau, titre: s.titreDemande, texteValide: s.texteValide, formatId: v.formatId, dureeSec: v.dureeCibleSec, adresse: v.adresse, mention: s.mention, credits: s.credits, regles, famille: famillePour(reseau, s.familles) });
}

export async function reseauxParDefaut(): Promise<IdReseau[]> {
  return lireParametre<IdReseau[]>("reseaux.parDefaut", reseauxParDefautNeufs());
}

/**
 * E2E-2 parcours n° 7 : après une retouche (nouvelle image, nouveau son) les cases Image et Son sont décochées ; après
 * des sous-titres corrigés, la case Sous-titres. l'opérateur revérifie ce qui a changé. Rien d'autre ne bouge.
 */
export async function decocherApresRetouche(videoId: string, quoi: "retouche" | "sous-titres"): Promise<void> {
  const kit = await depots().kits.trouver((k) => k.videoId === videoId);
  if (!kit) return;
  const cases = quoi === "retouche" ? { image: false, son: false } : { sousTitres: false };
  // Relu sous le verrou du kit : une case cochée entre-temps n'est pas effacée (VERIF-E2E-2, D1).
  await sousVerrouKit(async () => {
    const frais = (await depots().kits.obtenir(kit.id)) ?? kit;
    await depots().kits.modifier(kit.id, { avantDePublier: { ...frais.avantDePublier, ...cases } });
  });
}

/**
 * KIT-CC-IV : verse dans le kit les textes de la version (cas concret, image → vidéo), sous le verrou du kit. Un texte retouché
 * à la main n'est jamais écrasé ; un réseau sans texte dans la version perd son éventuel texte d'essai ou d'ancienne version.
 */
async function verserTextesDeVersion(kit: KitPublication, deVersion: TextesDeVersion): Promise<KitPublication> {
  const vide = (): TexteReseau => ({ texte: "", motsDiese: [] });
  const suite = (frais: KitPublication) => {
    const textes = { ...frais.textes };
    let change = false;
    for (const r of listerReseaux()) {
      const actuel = textes[r.id];
      if (actuel?.modifieAMain) continue;
      const voulu = deVersion[r.id] ?? vide();
      if (actuel && memeTexte(actuel, voulu) && (actuel.source ?? undefined) === voulu.source) continue;
      textes[r.id] = voulu;
      change = true;
    }
    return change ? textes : null;
  };
  if (!suite(kit)) return kit;
  return sousVerrouKit(async () => {
    const frais = (await depots().kits.obtenir(kit.id)) ?? kit;
    const textes = suite(frais);
    return textes ? depots().kits.modifier(kit.id, { textes }) : frais;
  });
}

/** Code de l'avertissement Reel Facebook (ni légende ni blocage). Cast : l'union du registre est hors fiche. */
export const CODE_AVERTISSEMENT_REEL_FACEBOOK = "reel-facebook-hors-regles" as unknown as AvertissementReseau["code"];

/** Kit prêt à afficher : textes, compteurs, avertissements, cases « Avant de publier ». */
export async function obtenirKit(videoId: string): Promise<VueKit | null> {
  const detail = await obtenirVideo(videoId);
  if (!detail || detail.video.statut !== "prete") return null;
  // Lot R2 (C9) : l'affichage ne dépense JAMAIS ; Claude n'écrit qu'aux suites de fabrication ou sur « Réécrire ».
  let kit = await genererKit(videoId, { autoriserDepense: false });
  // Vidéos sur le site (lot S1) : un kit ancien reçoit son passeport d'essai (gratuit, même verrou).
  if (!kit.passeportWeb) await passeportDeLaVideo(videoId);
  const variante = await versionDeVideo(videoId);
  if (variante) kit = await resynchroniserKit(kit, variante, await lireFamilles());
  // KIT-CC-IV : les textes de la version (cas concret, image → vidéo) ; `null` pour un format ordinaire.
  const deVersion = await textesDeLaVersion(videoId);
  if (deVersion) kit = await verserTextesDeVersion(kit, deVersion);
  const parDefaut = await reseauxParDefaut();
  const source = await sourceTextes(detail.video, kit.credits);
  const redaction = deVersion ? null : await fournisseur("texte-reseaux");
  const parClaude = deVersion ? false : await claudeTextesActif();
  const t = parClaude ? await taux() : 0;
  const regles = parClaude ? await depots().reglesDatees.lister() : [];
  const origines: Partial<Record<IdReseau, VueKitReseau["origine"]>> = {};
  const prix: Partial<Record<IdReseau, Montant>> = {};
  for (const r of listerReseaux()) {
    origines[r.id] = deVersion && !kit.textes[r.id]?.texte.trim() ? undefined : origineTexte(kit.textes[r.id], redaction ? await texteEssai(source, r.id, redaction) : { texte: "", motsDiese: [] });
    // Prix d'un « Réécrire » (geste de l'opérateur), affiché sur le bouton AVANT le geste ; aucun appel. C'est le PIRE cas :
    // tous les essais (la reprise ciblée d'une réponse refusée comprise), chacun au pire cas.
    if (parClaude) prix[r.id] = usdVersEur(centimesUsd(ESSAIS_TEXTE_PUBLICATION * pireCasRole(rolePublication, entreePublication(donneesDe(source, r.id, regles)))), t);
  }
  // X-22b : aucun fichier n'est proposé à l'envoi quand la version choisie est un aperçu.
  const sortiesEnvoyables = (await estApercu(detail.video.versionChoisieId)) ? [] : detail.sorties;
  // Durée RÉELLE de la vidéo montée (version choisie) pour les limites des réseaux, pas l'estimation du script.
  const dureeSec = dureeDeLaVideo(detail.video.dureeCibleSec, detail.sorties.find((s) => s.ratio === detail.video.ratios[0]) ?? detail.sorties[0]).sec;
  // Vidéos sur le site (lot S4) : lien de la page et chapitres dans la description YouTube, réglage éteint par défaut.
  const pageSite = await pagePourYoutube(videoId);
  const reseauxBruts = listerReseaux()
    .sort((a, b) => Number(parDefaut.includes(b.id)) - Number(parDefaut.includes(a.id)))
    // Générateur (G1b) : le réseau de la version s'ouvre en premier.
    .sort((a, b) => Number(b.id === variante?.reseau) - Number(a.id === variante?.reseau))
    .map((r) => {
      const t = kit.textes[r.id] ?? { texte: "", motsDiese: [] };
      // Formats par réseau T4 : le fichier de CE réseau (fait pour lui, sinon son format préféré, jamais une fin au mot
      // là où elle est interdite). Sorties d'avant, sans réseaux ni fin : le format préféré, comme avant.
      const sortie = meilleureSortie(r.id, sortiesEnvoyables) ?? undefined;
      return {
        reseau: r.id,
        nom: r.nom,
        monogramme: r.monogramme,
        texte: pageSite && RESEAUX_LIEN_SITE.includes(r.id) ? descriptionAvecPage(t.texte, pageSite) : t.texte,
        motsDiese: t.motsDiese,
        titre: t.titre,
        longueurMax: r.legende.longueurMax,
        // T4 : « Aucun format d'image adapté » lit les fichiers FAITS (le fichier envoyé), plus les formats prévus.
        avertissements: [
          ...verifierPourReseau(r, { dureeSec, ratios: detail.video.ratios, texte: t.texte, motsDiese: t.motsDiese, sortieEnvoyee: sortie ?? null }),
          // Reel Facebook : prévenu avant la validation, sans bloquer la saisie ni l'envoi.
          // Code propre au Reel, NON bloquant à dessein (« trop-longue » et « ratio-absent » bloqueraient l'envoi).
          // Dette : l'union AvertissementReseau (src/reseaux/index.ts, hors fiche) ne le liste pas encore ; à y ajouter.
          ...(r.id === "facebook" && sortie ? [avertissementReelFacebook({ format: sortie.ratio, dureeSec: sortie.dureeSec })].filter((m): m is string => m !== null).map((message) => ({ code: CODE_AVERTISSEMENT_REEL_FACEBOOK, message })) : []),
        ],
        etiquetteIA: r.etiquetteIA,
        sortieConseillee: sortie,
        ...(sortie ? { fichierEnvoye: libelleFichierEnvoye(sortie) } : {}),
        origine: origines[r.id],
        prixReecriture: prix[r.id],
      };
    });
  const serie = await serieDeVideo(detail.video);
  // G7a (B.5.5) : chaque version porte son lien suivi (calculé s'il n'est pas écrit dans la version).
  const varianteVue = variante
    ? {
        id: variante.id,
        code: variante.code,
        reseau: variante.reseau,
        version: variante.version,
        numero: variante.numero,
        titre: variante.titre,
        sujetId: variante.scriptMaitreId,
        champs: { ...variante.publication, lienSuivi: variante.publication.lienSuivi ?? lienDeVersion(await lireParametre<string>("publication.pageSuivie", PAGE_SUIVIE_PAR_DEFAUT), variante) },
      }
    : undefined;
  // Aperçu final avant « Valider » : le texte et le premier commentaire tels qu'ils partiraient, hashtags placés. Rien n'est envoyé d'ici.
  const placements = await lirePlacements();
  const reseaux: VueKitReseauApercu[] = [];
  for (const r of reseauxBruts) {
    let apercuEnvoi: ApercuEnvoi | undefined;
    try {
      const outil = await outilDeEnvoi(r.reseau);
      // Mêmes entrées que l'envoi depuis la feuille du kit (sans options) : aucun commentaire écrit à l'écran, celui de la vidéo n'est pas lu.
      const { texte, commentaire, sortie } = await preparerEnvoi({ videoId, variante: varianteVue, serie } as unknown as VueKit, r, undefined, false, outil, placements);
      const deLaVideo = (await premierCommentaireDeVideo(videoId, r.reseau, varianteVue))?.trim();
      // Le commentaire de la vidéo ne part pas d'ici : il est signalé « à poser à la main » au lieu d'être présenté comme final.
      apercuEnvoi = { texte, ...(commentaire.texte ? { premierCommentaire: commentaire.texte } : {}), ...(sortie.repli ? { repli: sortie.repli } : {}), ...(sortie.message ? { message: sortie.message } : {}), ...(deLaVideo ? { aPoserALaMain: deLaVideo } : {}) };
    } catch {
      // L'aperçu est une aide : s'il manque, le kit s'affiche quand même et l'envoi recalcule tout.
    }
    reseaux.push(apercuEnvoi ? { ...r, apercuEnvoi } : r);
  }
  const cases = kit.avantDePublier;
  const format = trouverFormat(detail.video.formatId);
  const mentionActive = format ? mentionIAActive(format, detail.video) : true;
  return {
    videoId,
    reseaux,
    // Équipe 7 : série (en-tête de description), séries proposées, « Votre marque ».
    ...(serie ? { serie } : {}),
    series: (await listerSeries()).map((x) => ({ id: x.id, nom: x.nom })),
    votreMarque: await votreMarqueDeVideo(detail.video),
    // TXT-SOURCE : « Texte proposé depuis le titre seulement » (jamais pour un format qui écrit lui-même ses textes).
    ...(!deVersion && source.texteDepuis === "titre" ? { texteDepuis: "titre" as const } : {}),
    credits: kit.credits,
    avantDePublier: cases,
    mentionIAActive: mentionActive,
    // 5 cases, ou 4 quand la mention IA est coupée : jamais bloquant pour la mention (B.0 §1).
    publiable: casesRequises(mentionActive).every((c) => cases[c]) && detail.licencesABloquer.length === 0,
    licencesABloquer: detail.licencesABloquer,
    envoiSimule: await fournisseurSimule("publication"),
    // TEST-UI-REEL U8 (CORRECTEUR UI2) : même règle que le refus du serveur (`envoyerVersBuffer`), dite dès la feuille.
    videoEssai: !detail.video.estDemo && ((await videoEnEssai(detail.video)) || (await fichiersDeDemonstration(reseaux.map((r) => r.sortieConseillee?.fichierId)))),
    // G7a (B.5.5) : chaque version porte son lien suivi (calculé s'il n'est pas écrit dans la version).
    variante: varianteVue,
  };
}

/**
 * Générateur (lot G1b, B.6.11) : le texte du réseau de la version est RECOPIÉ de la version (`source: "variante"`) et
 * resynchronisé quand la version change ; un texte retouché à la main dans le kit n'est jamais écrasé.
 */
async function resynchroniserKit(kit: KitPublication, v: NonNullable<Awaited<ReturnType<typeof versionDeVideo>>>, familles: FamillesHashtags): Promise<KitPublication> {
  const actuel = kit.textes[v.reseau];
  if (actuel?.modifieAMain) return kit;
  if (actuel?.source === "variante" && actuel.varianteVersion === v.version) return kit;
  // Équipe 7 : une version écrite avant « Vos hashtags » est ramenée à la famille du réseau.
  const copie = dansLaFamille({ texte: v.publication.texte, motsDiese: v.publication.motsDiese, titre: v.publication.titres?.[0], source: "variante" as const, varianteVersion: v.version, champs: v.publication }, v.reseau, familles);
  // Lot R2 : relu sous le verrou du kit (une retouche ou un texte d'un autre réseau posé entre-temps n'est pas effacé).
  return sousVerrouKit(async () => {
    const frais = (await depots().kits.obtenir(kit.id)) ?? kit;
    if (frais.textes[v.reseau]?.modifieAMain) return frais;
    return depots().kits.modifier(kit.id, { textes: { ...frais.textes, [v.reseau]: copie } });
  });
}

/** D'où vient le texte affiché : « Écrit par Claude », version, retouché par l'opérateur, ou texte d'essai intact. */
function origineTexte(t: TexteReseau | undefined, essai: TexteReseau): VueKitReseau["origine"] {
  if (!t) return undefined;
  if (t.modifieAMain) return "main";
  if (t.source === "claude") return "claude";
  if (t.source === "variante") return "version";
  return memeTexte(t, essai) ? "essai" : undefined;
}

export async function modifierTexteKit(videoId: string, reseau: IdReseau, texte: string, motsDiese: string[], titre?: string): Promise<void> {
  await exigerSession();
  // Équipe 7 : un mot-dièse fourre-tout n'aide pas à comprendre le sujet (jamais publié).
  const interdit = motsDiese.find((m) => estInterdit(m));
  if (interdit) throw new ErreurStudio("HASHTAG_REFUSE", `« ${interdit} » n'aide pas à comprendre votre sujet : retirez-le.`);
  const { id } = await genererKit(videoId);
  await sousVerrouKit(async () => {
    const kit = (await depots().kits.obtenir(id))!;
    const avant = kit.textes[reseau];
    // Un texte retouché à la main n'est plus jamais remplacé sans geste de l'opérateur (version G1b, Claude R2).
    const suite: TexteReseau = avant?.source === "variante" ? { ...avant, texte, motsDiese, titre, modifieAMain: true } : { texte, motsDiese, titre, modifieAMain: true };
    await depots().kits.modifier(kit.id, { textes: { ...kit.textes, [reseau]: suite } });
  });
}

/**
 * « Réécrire ce texte » : un GESTE de l'opérateur. Avec Claude choisi : un appel (prix affiché sur le bouton), par le chemin de
 * dépense de la vidéo (plafond de la vidéo, limite du mois, pré-vol) ; sinon le texte d'essai. Un texte retouché à la
 * main n'est remplacé qu'après confirmation (`remplacerRetouche`).
 */
export async function regenererTexteKit(videoId: string, reseau: IdReseau, options: { remplacerRetouche?: boolean } = {}): Promise<void> {
  await exigerSession();
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  if (!video) throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe plus.");
  // Le texte du réseau d'une version vient du générateur et y est recopié : réécrit ici, il serait payé puis effacé.
  if ((await versionDeVideo(videoId))?.reseau === reseau) throw new ErreurStudio("TEXTE_DE_VERSION", "Ce texte vient de la version du sujet : modifiez-le ici, ou réécrivez la version depuis le sujet.");
  // KIT-CC-IV : le texte de ces formats vient de leur version : aucun appel au rédacteur, payé ou non.
  if (await formatSansRedacteur(videoId)) throw new ErreurStudio("TEXTE_DE_VERSION", "Ce texte est écrit avec la vidéo : modifiez-le ici, il ne se réécrit pas.");
  const parClaude = await claudeTextesActif();
  if (parClaude && video.estDemo) throw new ErreurStudio("VIDEO_EXEMPLE", "C'est une vidéo d'exemple : son texte ne se réécrit pas.");
  const kit = await genererKit(videoId);
  const avant = kit.textes[reseau];
  if (avant?.modifieAMain && !options.remplacerRetouche) throw new ErreurStudio("CONFIRMATION_REQUISE", "Vous avez retouché ce texte. Le remplacer par un nouveau texte ?");
  const s = await sourceTextes(video, kit.credits);
  let nouveau: TexteReseau;
  if (parClaude) {
    // VERIF-E2E-2 (double toucher) : un seul appel payé par texte à la fois, même depuis deux onglets.
    const jeton = await reserverReecriture(kit.id, reseau);
    try {
      const r = await texteParClaude(s, reseau, { parWill: true });
      if (!r.ok) throw new ErreurStudio("TEXTE_NON_ECRIT", r.message);
      nouveau = r.texte;
    } finally {
      await libererReecriture(kit.id, reseau, jeton);
    }
  } else nouveau = await texteEssai(s, reseau);
  if (!(await poserSiInchange(kit.id, reseau, avant, nouveau))) throw new ErreurStudio("TEXTE_MODIFIE", "Ce texte a changé pendant la réécriture : votre version est gardée.");
}

/**
 * Au-delà de cette durée, une marque « réécriture en cours » est jugée abandonnée (studio arrêté pendant l'écriture).
 * Relecture finale G2 : plus longue que le pire cas d'un texte (2 essais de 300 s), plus 2 minutes de marge.
 */
export const DUREE_MARQUE_REECRITURE_MS = ESSAIS_TEXTE_PUBLICATION * DELAI_TOTAL_MS + 2 * 60_000;

/**
 * Pose, sous le verrou du kit et EN BASE, la marque « réécriture en cours » de ce réseau. Si une réécriture du même texte
 * est déjà en cours (autre onglet, double toucher, page rechargée) : refus clair, AUCUN appel à Claude, rien de payé.
 */
async function reserverReecriture(kitId: Id, reseau: IdReseau): Promise<string> {
  const jeton = nouvelId("reecriture");
  await sousVerrouKit(async () => {
    const kit = await depots().kits.obtenir(kitId);
    if (!kit) throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe plus.");
    const depuis = kit.reecrituresEnCours?.[reseau];
    if (depuis && Date.now() - Date.parse(depuis) < DUREE_MARQUE_REECRITURE_MS) {
      throw new ErreurStudio("REECRITURE_EN_COURS", "Ce texte est déjà en cours de réécriture. Attendez un instant : le nouveau texte va s'afficher.");
    }
    await depots().kits.modifier(kitId, { reecrituresEnCours: { ...kit.reecrituresEnCours, [reseau]: maintenant() }, reecrituresJetons: { ...kit.reecrituresJetons, [reseau]: jeton } });
  });
  return jeton;
}

/**
 * Retire la marque « réécriture en cours » (réussite comme échec). Relecture finale G2 : seulement si elle est encore
 * à nous (jeton) ; la marque d'une autre réécriture, posée après expiration de la nôtre, n'est jamais levée.
 */
async function libererReecriture(kitId: Id, reseau: IdReseau, jeton: string): Promise<void> {
  await sousVerrouKit(async () => {
    const kit = await depots().kits.obtenir(kitId);
    if (!kit?.reecrituresEnCours?.[reseau] || kit.reecrituresJetons?.[reseau] !== jeton) return;
    const reste = { ...kit.reecrituresEnCours };
    delete reste[reseau];
    const jetons = { ...kit.reecrituresJetons };
    delete jetons[reseau];
    await depots().kits.modifier(kitId, { reecrituresEnCours: reste, reecrituresJetons: jetons });
  });
}

export async function cocherAvantDePublier(videoId: string, cle: keyof KitPublication["avantDePublier"], valeur: boolean): Promise<void> {
  await exigerSession();
  const { id } = await genererKit(videoId);
  // VERIF-E2E-2, D1 : relu et réécrit sous le verrou du kit. Deux onglets ne s'écrasent plus : un décochage (« Droits »)
  // n'est jamais annulé en silence par une coche faite ailleurs au même moment.
  await sousVerrouKit(async () => {
    const kit = (await depots().kits.obtenir(id))!;
    await depots().kits.modifier(id, { avantDePublier: { ...kit.avantDePublier, [cle]: valeur } });
  });
}

/* ------------------------------------------------------------------ */
/* Vérifications « Avant de publier » (vérification E2E n° 1, n° 11)    */
/* ------------------------------------------------------------------ */

type CleAvant = keyof KitPublication["avantDePublier"];

/** Les libellés des cases, comme à l'écran « Avant de publier ». */
export const LIBELLES_VERIFICATIONS: Readonly<Record<CleAvant, string>> = { image: "Image", son: "Son", sousTitres: "Sous-titres", mentionIA: "Mention IA", droits: "Droits" };

/** Cases AFFICHÉES et non cochées d'un kit (4 quand la mention est coupée, 5 sinon). */
export function verificationsManquantes(kit: Pick<VueKit, "avantDePublier" | "mentionIAActive">): CleAvant[] {
  return casesRequises(kit.mentionIAActive).filter((c) => !kit.avantDePublier[c]);
}

/** Le message d'un envoi refusé : le BON nombre, et ce qui manque (« Il reste 2 vérifications sur 4 : Image, Droits. »). */
export function phraseVerifications(kit: Pick<VueKit, "avantDePublier" | "mentionIAActive" | "licencesABloquer">): string {
  const total = casesRequises(kit.mentionIAActive).length;
  const manque = verificationsManquantes(kit);
  if (!manque.length && kit.licencesABloquer.length) return "Une licence bloque la publication : voyez « Droits » sur la vidéo.";
  return `Il reste ${manque.length} vérification${manque.length > 1 ? "s" : ""} sur ${total} : ${manque.map((c) => LIBELLES_VERIFICATIONS[c]).join(", ")}.`;
}

export interface VerificationsVersion {
  varianteId: Id;
  code: string;
  reseau: IdReseau;
  videoId: Id;
  /** Cases affichées sur la vidéo (4 ou 5). */
  total: number;
  manquantes: { cle: CleAvant; libelle: string }[];
  /** Une licence bloque (cocher ne suffit pas). */
  licenceBloque: boolean;
  /** La vidéo n'est pas encore prête (rien à cocher). */
  pasPrete: boolean;
}

/**
 * Avant « Programmer les N » : version par version (versions courantes du sujet qui ont une vidéo), ce qui manque
 * encore à cocher. Lecture seule.
 */
export async function verificationsAvantProgrammer(scriptMaitreId: Id): Promise<VerificationsVersion[]> {
  await exigerSession();
  const d = depots();
  const variantes = versionsCourantes(await d.variantes.lister((v) => v.scriptMaitreId === scriptMaitreId && !v.archiveLe)).filter((v) => !!v.videoId);
  const out: VerificationsVersion[] = [];
  for (const v of variantes) {
    const kit = await obtenirKit(v.videoId!);
    if (!kit) {
      out.push({ varianteId: v.id, code: v.code, reseau: v.reseau, videoId: v.videoId!, total: 0, manquantes: [], licenceBloque: false, pasPrete: true });
      continue;
    }
    const manque = verificationsManquantes(kit);
    out.push({ varianteId: v.id, code: v.code, reseau: v.reseau, videoId: v.videoId!, total: casesRequises(kit.mentionIAActive).length, manquantes: manque.map((cle) => ({ cle, libelle: LIBELLES_VERIFICATIONS[cle] })), licenceBloque: kit.licencesABloquer.length > 0, pasPrete: false });
  }
  return out;
}

/**
 * Envoi vers Buffer.
 * - Simulation (défaut, aucune clé ou pas choisi) : `via: "simulation"`, statut « brouillon », jamais affichée comme
 *   programmée ; l'écran dit « Essai : rien n'a été envoyé à Buffer ».
 * - Réel (lot R1) : voir `envoyerReel` — brouillon dans Buffer par défaut, une publication par réseau.
 */
export async function envoyerVersBuffer(
  videoId: string,
  reseaux: IdReseau[],
  dateIso: string,
  options: Parameters<typeof envoyerVersBufferInterne>[3] = {},
): Promise<Awaited<ReturnType<typeof envoyerVersBufferInterne>>> {
  try {
    const r = await envoyerVersBufferInterne(videoId, reseaux, dateIso, options);
    journaliserIssueEnvoi("envoyerVersBuffer", videoId, [...new Set(reseaux)], r.publications, r.problemes);
    return r;
  } catch (e) {
    journaliserRefusEnvoi("envoyerVersBuffer", videoId, [...new Set(reseaux)], e);
    throw e;
  }
}

/** X-22b : la version choisie d'une vidéo à publier ne peut pas être un aperçu. */
async function refuserSiApercu(videoId: Id): Promise<void> {
  const choisie = (await depots().videos.obtenir(videoId))?.versionChoisieId;
  if (choisie) await exigerVersionFinale(choisie);
}

/** KIT-CC-IV : cas concret et image → vidéo n'envoient que les textes rangés dans leur version, jamais un texte d'essai. Garde commune à TOUTES les voies d'envoi (Buffer, Zernio). */
async function refuserSiTextesManquants(videoId: Id, kitVue: VueKit, reseaux: IdReseau[]): Promise<void> {
  if (!(await formatSansRedacteur(videoId))) return;
  const sans = [...new Set(reseaux)].filter((r) => !kitVue.reseaux.find((x) => x.reseau === r)?.texte.trim());
  if (sans.length) throw new ErreurStudio("TEXTES_MANQUANTS", `Le texte de cette vidéo manque pour ${sans.map((r) => nomDuReseau(r)).join(", ")} : il est écrit avec la vidéo, rien n'est envoyé sans lui.`);
}

async function envoyerVersBufferInterne(
  videoId: string,
  reseaux: IdReseau[],
  dateIso: string,
  options: {
    autreReseauConfirme?: boolean;
    /** Lot R1b : comptes Buffer cochés par l'opérateur, par réseau (sinon : dernier choix mémorisé, ou le seul compte). */
    comptes?: Partial<Record<IdReseau, string[]>>;
    /** Premier commentaire modifié à l'écran, par réseau (sinon : celui que la vidéo porte déjà). */
    premiersCommentaires?: Partial<Record<IdReseau, string>>;
    /** Lire aussi le premier commentaire que la vidéo porte déjà (sinon : seulement celui de l'écran). Posé par la page « À publier », qui le montre. */
    avecPremierCommentaire?: boolean;
    /** TikTok : la case d'accord cochée à l'écran, à CET envoi (jamais mémorisée). */
    accordTiktok?: boolean;
  } = {},
): Promise<{ simulation: boolean; publications: Publication[]; mode?: ModeEnvoiPublication; problemes?: ProblemeEnvoi[]; commentairesALaMain?: IdReseau[] }> {
  await exigerSession();
  // L0-12 : stockage simulé en production = rien n'est prêt à publier (message clair, aucune valeur de secret).
  await refuserSiStockageSimule();
  await refuserSiApercu(videoId);
  const kitVue = await obtenirKit(videoId);
  if (!kitVue) throw new ErreurStudio("PAS_PRETE", "La vidéo n'est pas prête.");
  // Générateur (G1b, B.5.5) : une vidéo issue d'une version part sur SON réseau ; ailleurs, seulement après confirmation.
  const reseauVersion = kitVue.variante?.reseau;
  if (reseauVersion && !options.autreReseauConfirme && reseaux.some((r) => r !== reseauVersion)) {
    throw new ErreurStudio("RESEAU_DIFFERENT", `Cette vidéo a été écrite pour ${nomDuReseau(reseauVersion)}. Confirmez pour l'envoyer ailleurs.`);
  }
  await refuserSiTextesManquants(videoId, kitVue, reseaux);
  if (!kitVue.publiable) throw new ErreurStudio("AVANT_DE_PUBLIER", phraseVerifications(kitVue));
  const service = await fournisseur("publication");
  // Z2-E : l'outil de chaque réseau (réglage « publication.routage », défaut Buffer). Sans clé de l'outil choisi : refus, jamais l'autre.
  const parOutil = new Map<OutilPublication, IdReseau[]>();
  for (const reseau of new Set(reseaux)) {
    const outil = await outilDeEnvoi(reseau);
    parOutil.set(outil, [...(parOutil.get(outil) ?? []), reseau]);
  }
  if (service.mode !== "simulation" || parOutil.has("zernio")) {
    // CORRECTEUR FINAL A (VERIF-E2E-1 n° 5) : rien d'essai ni d'exemple ne part sur les vrais réseaux.
    const video = await depots().videos.obtenir(videoId);
    if (video?.estDemo) throw new ErreurStudio("VIDEO_EXEMPLE", "C'est une vidéo d'exemple : elle ne part pas sur vos réseaux.");
    const sorties = kitVue.reseaux.map((x) => x.sortieConseillee?.id).filter((x): x is string => !!x);
    const fichiers = await Promise.all((await depots().sorties.lister((x) => sorties.includes(x.id))).map((x) => depots().fichiers.obtenir(x.fichierId)));
    if ((video && (await videoEnEssai(video))) || fichiers.some((f) => estCleDemo(f?.cleStockage))) {
      throw new ErreurStudio("VIDEO_ESSAI", "C'est une vidéo d'essai (vidéo de démonstration) : elle ne part pas sur vos réseaux. Fabriquez-la pour de vrai d'abord.");
    }
    // Un groupe par outil. Si un groupe lève une erreur alors qu'un autre est déjà parti, l'erreur devient un problème
    // (l'écran dit ce qui est parti) ; si rien n'est parti, l'erreur est rendue telle quelle.
    const resultats: Awaited<ReturnType<typeof envoyerReel>>[] = [];
    const erreursGroupes: { groupe: IdReseau[]; erreur: ErreurStudio }[] = [];
    let premiereErreur: unknown;
    for (const [outil, groupe] of parOutil) {
      try {
        let f: FournisseurPublication;
        try {
          f = fournisseurParId("publication", outil);
        } catch {
          throw new ErreurStudio("BUFFER_NON_RELIE", "L'outil de publication de certains de ces réseaux n'est pas relié : l'envoi est refusé.");
        }
        // La présélection de l'écran désigne des comptes BUFFER : Zernio reçoit leurs homologues (même nom), jamais l'identifiant d'un autre outil.
        const comptes = outil === "buffer" ? (options.comptes ?? {}) : await comptesPourZernio(f, groupe, options.comptes ?? {});
        resultats.push(await envoyerReel(outil, f, kitVue, groupe, dateIso, comptes, options.premiersCommentaires ?? {}, !!options.avecPremierCommentaire, options.accordTiktok === true ? { consentementTiktok: true } : {}));
      } catch (e) {
        if (parOutil.size === 1) throw e;
        premiereErreur ??= e;
        const erreur = e instanceof ErreurStudio ? e : new ErreurStudio("ENVOI_REFUSE", "L'envoi vers l'outil de publication de ces réseaux a échoué : rien n'est parti de ce côté.");
        erreursGroupes.push({ groupe, erreur });
      }
    }
    if (!resultats.length) throw premiereErreur;
    if (resultats.length === 1 && !erreursGroupes.length) return resultats[0];
    const commentairesALaMain = resultats.flatMap((r) => r.commentairesALaMain ?? []);
    const problemesGroupes: ProblemeEnvoi[] = erreursGroupes.flatMap(({ groupe, erreur }) => groupe.map((reseau) => ({ reseau, code: erreur.code, message: erreur.message })));
    return { simulation: false, publications: resultats.flatMap((r) => r.publications), mode: resultats[0]?.mode, problemes: [...resultats.flatMap((r) => r.problemes ?? []), ...problemesGroupes], ...(commentairesALaMain.length ? { commentairesALaMain } : {}) };
  }
  const d = depots();
  const publications: Publication[] = [];
  const commentairesALaMain: IdReseau[] = [];
  const placements = await lirePlacements();
  for (const reseau of reseaux) {
    const r = kitVue.reseaux.find((x) => x.reseau === reseau);
    if (!r) continue;
    const { texte, commentaire } = await preparerEnvoi(kitVue, r, options.premiersCommentaires?.[reseau], !!options.avecPremierCommentaire, "buffer", placements);
    const marque = reseau === "tiktok" && kitVue.votreMarque.cochee;
    if (commentaire.aLaMain) commentairesALaMain.push(reseau);
    const envoi = await service.envoyer({ reseau, texte, date: dateIso, fichierCle: r.sortieConseillee?.url ?? "", ...(commentaire.texte ? { premierCommentaire: commentaire.texte } : {}), ...(marque ? { votreMarque: true } : {}) });
    const pub: Publication = {
      id: nouvelId("pub"),
      videoId,
      sortieId: r.sortieConseillee?.id,
      reseau,
      statut: envoi.via === "simulation" ? "brouillon" : "programmee",
      via: envoi.via,
      date: dateIso,
      texte,
      idExterne: envoi.idExterne,
      varianteId: kitVue.variante && kitVue.variante.reseau === reseau ? kitVue.variante.id : undefined,
      // G7a (B.5.5) : le lien suivi de la version part avec la publication (G7b relie visites et rendez-vous).
      lienSuivi: kitVue.variante && kitVue.variante.reseau === reseau ? kitVue.variante.champs.lienSuivi : undefined,
      ...(marque ? { votreMarque: true } : {}),
      ...horodatage(),
    };
    publications.push(await d.publications.enregistrer(pub));
  }
  const simulation = publications.some((p) => p.via === "simulation");
  if (publications.some((p) => p.votreMarque)) await rappelerVotreMarque(videoId, simulation);
  if (!simulation) await passerProgrammee(videoId);
  if (kitVue.variante) await synchroniserEtats(kitVue.variante.id);
  await journaliser("publication", simulation ? `Essai d'envoi vers l'ancien outil (${libelleReseaux(reseaux.length)})` : `Programmée sur ${libelleReseaux(reseaux.length)}`, { type: "video", id: videoId });
  return { simulation, publications, ...(commentairesALaMain.length ? { commentairesALaMain } : {}) };
}

/**
 * Premier commentaire d'un réseau : celui de l'écran ; celui que la vidéo porte déjà n'est lu que si l'appelant le demande
 * (`avecVideo`) : les autres écrans ne le montrent pas, ils n'envoient donc rien qu'ils n'affichent. Instagram, Facebook et
 * LinkedIn le reçoivent par Buffer ou Zernio ; pour les autres rien n'est envoyé (`aLaMain` : l'écran dit de le poser soi-même).
 */
async function commentairePour(kitVue: VueKit, reseau: IdReseau, surcharge: string | undefined, avecVideo: boolean, outil: OutilPublication = "buffer"): Promise<{ texte?: string; aLaMain: boolean }> {
  const texte = (surcharge ?? (avecVideo ? await premierCommentaireDeVideo(kitVue.videoId, reseau, kitVue.variante) : undefined))?.trim();
  if (!texte) return { aLaMain: false };
  // Zernio : Instagram (prouvé le 20/11), Facebook et LinkedIn le reçoivent (zernio-corps.ts, « à confirmer ») ; TikTok et YouTube : à la main, aucun firstComment.
  if (outil === "zernio" ? premierCommentaireTransmissibleZernio(reseau) : premierCommentaireTransmissible(reseau)) return { texte, aLaMain: false };
  // Posé à la main : le texte est tout de même montré et recopié, il passe donc le même filtre, avant tout envoi.
  try {
    verifierPremierCommentaire(texte);
  } catch (e) {
    if (e instanceof ErreurBuffer) throw new ErreurStudio("COMMENTAIRE_INTERDIT", e.message);
    throw e;
  }
  return { aLaMain: true };
}

/** Texte du post (et titre YouTube) : un mot interdit refuse tout l'envoi, avant la moindre réservation ni le moindre appel. */
function verifierTextesAEnvoyer(reseau: IdReseau, texte: string, titre: string | undefined): void {
  if (motsInterditsEnvoi(texte).length) throw new ErreurStudio("TEXTE_INTERDIT", PHRASES_BUFFER.motInterditTexte);
  if (titre && serviceHistorique(reseau) === "youtube" && motsInterditsEnvoi(titre).length) throw new ErreurStudio("TEXTE_INTERDIT", PHRASES_BUFFER.motInterditTitre);
}

/**
 * Texte publié : l'en-tête de série (équipe 7, « Série · ép. 3 »), le texte du kit puis ses mots-dièse. Dernier filet :
 * un mot-dièse fourre-tout (#fyp, #viral, #pourtoi, #foryou) ne part jamais, quelle que soit l'origine du texte.
 */
export function texteAEnvoyer(r: { texte: string; motsDiese: string[]; reseau?: IdReseau }, entete?: string, contexte: ContexteEnvoi = {}): string {
  return placerPourEnvoi(r, entete, contexte).texte;
}

/** Réglage et outil d'un envoi ; sans rien, le comportement d'avant : hashtags à la fin du texte. */
export interface ContexteEnvoi {
  outil?: OutilPublication;
  placement?: PlacementHashtags;
  /** Premier commentaire déjà prévu (conservé, les hashtags s'y ajoutent si le réglage le demande). */
  commentaire?: string;
}

/** Ce que le fondateur verra (et ce qui partira) pour un réseau : texte final et premier commentaire final, hashtags placés. */
export type ApercuEnvoi = Pick<SortiePlacement, "texte" | "premierCommentaire" | "repli" | "message"> & {
  /** Premier commentaire de la vidéo : il ne part pas avec l'envoi du kit, il est à poser à la main. */
  aPoserALaMain?: string;
};

/** Le kit, avec l'aperçu final de chaque réseau (champ ajouté ici : `vues.ts` n'est pas dans la fiche). */
export type VueKitReseauApercu = VueKitReseau & { apercuEnvoi?: ApercuEnvoi };

/** Placement d'un réseau : seuls LinkedIn, Instagram, Facebook et TikTok ont un réglage, les autres restent « texte ». */
export function placementDe(placements: Partial<Record<ReseauPlacement, PlacementHashtags>>, reseau: IdReseau): PlacementHashtags {
  return (RESEAUX_PLACEMENT as readonly string[]).includes(reseau) ? (placements[reseau as ReseauPlacement] ?? "texte") : "texte";
}

/**
 * Texte final et premier commentaire final : la règle pure `placerHashtags`, avec l'en-tête de série devant le texte. Dernier filet :
 * un mot-dièse fourre-tout (#fyp, #viral, #pourtoi, #foryou) ne part jamais. Sans réseau connu, les hashtags restent à la fin du texte.
 */
function placerPourEnvoi(r: { texte: string; motsDiese: string[]; reseau?: IdReseau }, entete: string | undefined, c: ContexteEnvoi): SortiePlacement {
  const texte = entete ? `${entete}\n${r.texte}` : r.texte;
  if (!r.reseau) {
    const mots = r.motsDiese.filter((m) => !estInterdit(m));
    return { texte: [texte, mots.join(" ")].filter(Boolean).join("\n\n") };
  }
  return placerHashtags({ reseau: r.reseau, outil: c.outil ?? "buffer", placement: c.placement ?? "texte", texte, motsDiese: r.motsDiese, ...(c.commentaire !== undefined ? { commentaire: c.commentaire } : {}) });
}

/**
 * Texte et premier commentaire d'un réseau à l'envoi : le commentaire prévu (celui de l'écran, sinon celui de la vidéo si l'appelant
 * le demande) reçoit les hashtags si le réglage le veut ET si l'outil le transmet ; sinon ils restent dans le texte.
 */
async function preparerEnvoi(kitVue: VueKit, r: VueKitReseau, surcharge: string | undefined, avecVideo: boolean, outil: OutilPublication, placements: Partial<Record<ReseauPlacement, PlacementHashtags>>) {
  const prevu = (surcharge ?? (avecVideo ? await premierCommentaireDeVideo(kitVue.videoId, r.reseau, kitVue.variante) : undefined))?.trim();
  const sortie = placerPourEnvoi(r, kitVue.serie?.entete, { outil, placement: placementDe(placements, r.reseau), commentaire: prevu });
  // Le commentaire final passe par le même contrôle que d'habitude (transmis, ou à poser à la main et filtré).
  const commentaire = await commentairePour(kitVue, r.reseau, sortie.premierCommentaire, false, outil);
  return { texte: sortie.texte, commentaire, sortie };
}

/**
 * Équipe 7 : vidéo « Votre marque » partie vers TikTok. Buffer ne sait pas le déclarer (aucun champ dans `createPost`) :
 * une notification dit le geste exact à faire dans TikTok. Le brouillon reste la règle : rien n'est publié d'ici.
 */
async function rappelerVotreMarque(videoId: Id, essai: boolean): Promise<void> {
  await creerNotification({ type: "publication", titre: essai ? "Essai · vidéo « Votre marque »" : "TikTok : vidéo « Votre marque »", message: `${RAPPEL_VOTRE_MARQUE}, avant de publier le brouillon.`, lien: `/videos/${videoId}` });
}

/** Lot R1 (C10) : durée limite de programmation côté Buffer (historique, garde conservée). */
export const DUREE_URL_BUFFER_SEC = 604_800;

/** Durée de l'adresse signée de la vidéo donnée à l'envoi (le Studio la relit aussitôt pour la téléverser chez Zernio). */
export const DUREE_URL_VIDEO_SEC = 3600;

/**
 * Adresse de la vidéo à l'envoi : adresse de stockage signée (GET, 3 600 s), comme les visuels. Le Studio la relit lui-même
 * (zernio-medias) puis téléverse la vidéo chez Zernio, qui ne voit jamais cette adresse. Aucun jeton public de 30 jours n'est
 * émis. Elle ne doit jamais apparaître dans un journal ni une erreur.
 */
export async function urlVideoPourBuffer(fichierId: Id | undefined): Promise<string> {
  const f = fichierId ? await depots().fichiers.obtenir(fichierId) : null;
  // CORRECTEUR FINAL A : un fichier de démonstration (dossier du studio) n'est jamais donné au diffuseur.
  if (estCleDemo(f?.cleStockage)) throw new ErreurStudio("VIDEO_ESSAI", "C'est une vidéo d'essai (vidéo de démonstration) : elle ne part pas sur vos réseaux. Fabriquez-la pour de vrai d'abord.");
  const stockage = await fournisseur("stockage");
  const adresse = f?.cleStockage && stockage.urlLectureDuree ? await stockage.urlLectureDuree(f.cleStockage, DUREE_URL_VIDEO_SEC) : "";
  if (!f || !/^https:\/\//.test(adresse)) throw new ErreurStudio("FICHIER_HORS_LIGNE", "La vidéo n'est pas sur le stockage en ligne : elle ne peut pas partir.");
  return adresse;
}

export interface ProblemeEnvoi {
  reseau: IdReseau;
  /** Lot R1b : le compte visé, quand le réseau en a plusieurs. */
  canalId?: string;
  message: string;
  /** Raison (code d'erreur du studio), pour l'appelant. */
  code: string;
}

/**
 * ENVOI RÉEL (lot R1 ; lot R1b : un envoi par COMPTE coché, deux LinkedIn = deux envois légitimes). Garanties :
 *  1. tout est vérifié AVANT le premier envoi (comptes Buffer du réseau, vidéo en ligne) : rien ne part à moitié ;
 *  2. les envois « à vérifier » de ces réseaux sont relus d'abord (hors verrou), puis UNE réservation sous le verrou
 *     décide pour TOUS les comptes, avant tout appel : même empreinte (vidéo, réseau, date, compte) déjà envoyée → la
 *     même publication ; envoi en
 *     cours, déjà dans Buffer, encore à vérifier ou tout juste déclaré absent → ce réseau ne part pas, la raison est
 *     rendue dans `problemes` (les autres réseaux partent) ; sinon la publication est notée « envoi en cours » ;
 *  3. les appels à Buffer se font HORS verrou (30 s au plus chacun) ;
 *  4. réponse perdue (délai, coupure) → « à vérifier » : on RELIT Buffer (`reconcilierEnvoi`), jamais un renvoi à l'aveugle ;
 *  5. `via: "buffer"` réussi et le statut viennent de ce que Buffer a dit ; un refus → « échec » avec une phrase simple
 *     (le détail, nettoyé, au journal) ;
 *  6. le journal, l'étape de la vidéo et la version sont toujours mis à jour pour ce qui est parti.
 */
export interface ExtrasEnvoiReel {
  /** TikTok : la case de consentement, cochée à CET envoi (jamais mémorisée). Absente ou fausse : refus côté serveur. */
  consentementTiktok?: boolean;
  /** TikTok : niveau de confidentialité choisi par la personne. */
  niveauConfidentialiteTiktok?: string;
  /** Contenu généré par IA : transmis seulement là où l'outil a un champ (Instagram, TikTok vidéo). */
  contenuIA?: boolean;
  /** Story Instagram/Facebook (vidéo importée depuis le créneau) : un envoi à part, vidéo verticale 9:16 exigée AVANT tout envoi. */
  story?: boolean;
  /** Infographie animée (vidéo importée depuis un créneau « infographie-animee ») : la publication créée garde la marque `animee`. */
  animee?: boolean;
}

/** L0-12 : garde commune à toutes les voies d'envoi (Buffer, Zernio). Lit le choix réel du fournisseur de stockage (base, puis environnement). */
async function refuserSiStockageSimule(): Promise<void> {
  const stockage = etatStockage(process.env, await lireParametre<string | null>("fournisseur.stockage", null));
  if (!stockage.pretAPublier) throw new ErreurStudio("STOCKAGE_SIMULE", stockage.message ?? "Le stockage est simulé.");
}

export async function envoyerReel(outil: OutilPublication, service: FournisseurPublication, kitVue: VueKit, reseaux: IdReseau[], dateIso: string, choisis: Partial<Record<IdReseau, string[]>>, commentaires: Partial<Record<IdReseau, string>>, avecVideo: boolean, extras: ExtrasEnvoiReel = {}) {
  try {
    await refuserSiStockageSimule();
    const r = await envoyerReelInterne(outil, service, kitVue, reseaux, dateIso, choisis, commentaires, avecVideo, extras);
    await inscrireSansRisque(() => depots().creneauxEditoriaux, r.publications); // L4-14 : ne lève jamais, n'envoie rien
    journaliserIssueEnvoi("envoyerReel", kitVue.videoId, reseaux, r.publications, r.problemes, outil, r.mode === "brouillon");
    return r;
  } catch (e) {
    journaliserRefusEnvoi("envoyerReel", kitVue.videoId, reseaux, e, outil);
    throw e;
  }
}

/** Journal d'un envoi qui a rendu un résultat : « OK » par réseau parti, le code de chaque réseau refusé. Voir journal-envoi.ts. */
function journaliserIssueEnvoi(action: string, contenuId: string, reseaux: IdReseau[], publications: Publication[], problemes: ProblemeEnvoi[] | undefined, outil?: OutilPublication, brouillon?: boolean): void {
  for (const reseau of reseaux) {
    const base = { action, reseau, contenuId, ...(outil ? { outil } : {}), ...(brouillon !== undefined ? { brouillon } : {}) };
    const nb = publications.filter((p) => p.reseau === reseau).length;
    const refus = (problemes ?? []).filter((p) => p.reseau === reseau);
    for (const p of refus) journaliserEnvoi({ ...base, code: p.code, nbComptes: 0 });
    if (!refus.length || nb) journaliserEnvoi({ ...base, code: "OK", nbComptes: nb });
  }
}

/** Journal d'un envoi refusé par une erreur : son code court seulement, jamais son message. */
function journaliserRefusEnvoi(action: string, contenuId: string, reseaux: IdReseau[], e: unknown, outil?: OutilPublication): void {
  for (const reseau of reseaux) journaliserEnvoi({ action, reseau, contenuId, code: codeDeErreur(e), nbComptes: 0, ...(outil ? { outil } : {}) });
}

async function envoyerReelInterne(outil: OutilPublication, service: FournisseurPublication, kitVue: VueKit, reseaux: IdReseau[], dateIso: string, choisis: Partial<Record<IdReseau, string[]>>, commentaires: Partial<Record<IdReseau, string>>, avecVideo: boolean, extras: ExtrasEnvoiReel = {}) {
  const d = depots();
  const videoId = kitVue.videoId;
  // KIT-CC-IV : le refus « textes manquants » couvre aussi l'envoi direct (Zernio) : rien ne part sans le texte de la version.
  // X-22b : même refus sur l'envoi direct (page « À publier », calendrier).
  await refuserSiApercu(videoId);
  await refuserSiTextesManquants(videoId, kitVue, reseaux);
  // L0-13a : Buffer ne peut plus envoyer. Refus avant toute préparation ou écriture, même par appel direct.
  if (!(OUTILS_ENVOI as readonly string[]).includes(outil)) throw new ErreurStudio("OUTIL_RETIRE", "Buffer n'est plus utilisable pour envoyer : l'envoi passe par Zernio. Rien n'est parti.");
  // Phrases neutres : le nom de Buffer ne s'écrit que pour Buffer ; ailleurs « l'outil de publication ».
  const lui = outil === "buffer" ? "l'ancien outil" : "l'outil de publication";
  const mode: ModeEnvoiPublication = outil === "buffer" ? await lireModeBuffer() : "brouillon";
  if (outil !== "buffer") {
    // Refus SERVEUR avant tout envoi : TikTok sans case cochée, et date qui ne serait pas dans le futur (elle publierait aussitôt).
    if (reseaux.includes("tiktok") && extras.consentementTiktok !== true) throw new ErreurStudio("TIKTOK_CASE", "TikTok : cochez la case de consentement avant l'envoi.");
    if (!(Date.parse(dateIso) > Date.parse(maintenant()))) throw new ErreurStudio("DATE_PASSEE", "Choisissez une date à venir : une date passée publierait aussitôt.");
    // YouTube Shorts (lot B) : éteint par défaut ; refus net AVANT la préparation, donc avant toute réservation d'envoi.
    if (reseaux.includes("youtube-shorts")) await exigerYoutubeZernioPret();
  }
  // Programmée directement : Buffer doit pouvoir lire la vidéo jusqu'à la publication (adresse signée 7 jours).
  if (outil === "buffer" && mode === "programmer" && Date.parse(dateIso) > Date.parse(maintenant()) + (DUREE_URL_BUFFER_SEC - 3600) * 1000) {
    throw new ErreurStudio("TROP_LOIN", "Programmez à moins de 7 jours, ou passez par un brouillon chez le diffuseur.");
  }
  // 1. Préparation complète avant le moindre envoi : un envoi par compte (un seul texte par réseau, pour tous ses comptes).
  const prets: { reseau: IdReseau; nom: string; texte: string; premierCommentaire?: string; titre?: string; fichierId: Id; canal: CanalPublication; sortieId?: Id; votreMarque?: boolean; format?: string; dureeSec?: number }[] = [];
  // Seuls les comptes cochés ET validés (réseau envoyé, compte connu de ce réseau) sont mémorisés.
  const valides: Partial<Record<IdReseau, string[]>> = {};
  const aPoserALaMain = new Set<IdReseau>();
  const placements = await lirePlacements();
  for (const reseau of reseaux) {
    const r = kitVue.reseaux.find((x) => x.reseau === reseau);
    if (!r) continue;
    if (!r.sortieConseillee) throw new ErreurStudio("RESEAU", `Aucun fichier au bon format pour ${r.nom}.`);
    // Story vidéo : verticale (9:16) ou rien ne part, refus du Studio avant toute réservation et tout appel au réseau (liste des comptes comprise).
    if (extras.story === true && outil !== "buffer" && r.sortieConseillee.ratio !== "9:16") throw new ErreurStudio("RESEAU", `Une story vidéo doit être verticale (9:16) : rien n'est parti sur ${r.nom}.`);
    const comptes: ComptesPourReseau | { ok: false; message: string; source?: undefined; canaux?: undefined } =
      outil === "buffer" ? await comptesBufferPour(reseau, choisis[reseau]) : await cibleZernio(service, reseau, choisis[reseau]);
    if (!comptes.ok) throw new ErreurStudio(outil === "buffer" ? "COMPTE_BUFFER" : "CIBLE_ZERNIO", comptes.message);
    if (outil === "buffer" && comptes.source === "choisi") valides[reseau] = comptes.canaux.map((c) => c.id);
    // Contrôle précoce (vidéo d'essai, hors ligne) : refus avant toute réservation. L'adresse signée, elle, est refaite juste avant chaque téléversement (les envois se font l'un après l'autre et peuvent dépasser 1 h).
    await urlVideoPourBuffer(r.sortieConseillee.fichierId);
    const fichierId = r.sortieConseillee.fichierId;
    const nomReseau = nomDuReseau(reseau);
    const { texte, commentaire } = await preparerEnvoi(kitVue, r, commentaires[reseau], avecVideo, outil, placements);
    if (commentaire.aLaMain) aPoserALaMain.add(reseau);
    verifierTextesAEnvoyer(reseau, texte, r.titre);
    for (const canal of comptes.canaux) {
      // Compte choisi (réseau à plusieurs comptes) : son nom accompagne celui du réseau dans chaque phrase.
      const nom = comptes.source === "auto" ? nomReseau : `${nomReseau} (${canal.nom})`;
      prets.push({ reseau, nom, texte, ...(commentaire.texte ? { premierCommentaire: commentaire.texte } : {}), titre: r.titre, fichierId, canal, sortieId: r.sortieConseillee.id, ...(reseau === "tiktok" && kitVue.votreMarque.cochee ? { votreMarque: true } : {}),
        // YouTube Shorts (garde « vrai Short »), Facebook (Reel), Instagram et les stories ont besoin du format et de la durée : les autres réseaux n'en reçoivent pas.
        ...(reseau === "youtube-shorts" || reseau === "facebook" || reseau === "instagram" || extras.story === true ? { format: r.sortieConseillee.ratio, dureeSec: r.sortieConseillee.dureeSec } : {}) });
    }
  }
  // Le choix de l'opérateur est proposé la fois suivante (et sert à « Programmer les N »).
  if (outil === "buffer") await memoriserComptesBuffer(valides);
  // Une publication occupe un COMPTE (une publication sans compte, d'avant R1, occupe tout le réseau).
  const occupees = (p: (typeof prets)[number]) => d.publications.lister((x) => x.videoId === videoId && x.reseau === p.reseau && (!x.canalId || x.canalId === p.canal.id) && outilDe(x) === outil && occupeBuffer(x));
  // Anti-doublon ENTRE outils : ce réseau est-il déjà parti par l'autre outil (quel que soit le compte) ?
  const chezUnAutre = (p: (typeof prets)[number]) => d.publications.lister((x) => x.videoId === videoId && x.reseau === p.reseau && estChezUnOutil(x) && outilDe(x) !== outil && occupeBuffer(x));
  const cible = (p: (typeof prets)[number]) => `${p.reseau}|${p.canal.id}`;

  // 2 a. Envois à vérifier de ces comptes : relus d'abord (réseau, hors verrou).
  const declaresAbsents = new Set<string>();
  for (const p of prets) {
    for (const av of (await occupees(p)).filter((x) => x.etatEnvoi === "a-verifier")) {
      if ((await reconcilierEnvoi(av.id))?.etatEnvoi === "absent") declaresAbsents.add(cible(p));
    }
  }

  // 2 b. Une seule réservation, sous le verrou, pour tous les réseaux (aucun réseau).
  type Decision = { p: (typeof prets)[number]; cleEnvoi: string } & ({ nouvelle: Publication } | { existante: Publication } | { probleme: ProblemeEnvoi });
  const decisions = await sousVerrou(async (): Promise<Decision[]> => {
    const out: Decision[] = [];
    for (const p of prets) {
      // Buffer : empreinte historique. Autre outil : clé NEUTRE (sans nom d'outil), D4.
      const cleEnvoi = outil === "buffer" ? cleEnvoiBuffer(videoId, p.reseau, dateIso, p.canal.id) : cleEnvoiPublication(videoId, p.reseau, dateIso, p.canal.id);
      // Empreinte d'avant R1b (sans compte) : une publication existante reste reconnue.
      const cleAvantR1b = outil === "buffer" ? cleEnvoiBuffer(videoId, p.reseau, dateIso) : cleEnvoi;
      const refus = (code: string, message: string): Decision => ({ p, cleEnvoi, probleme: { reseau: p.reseau, canalId: p.canal.id, code, message } });
      const doublon = refusDoublonEntreOutils(await chezUnAutre(p), outil);
      if (doublon) {
        out.push(refus("DEJA_CHEZ_UN_AUTRE_OUTIL", doublon));
        continue;
      }
      const deja = await occupees(p);
      const meme = deja.find((x) => (x.cleEnvoi === cleEnvoi || x.cleEnvoi === cleAvantR1b) && x.etatEnvoi === "envoye");
      if (meme) out.push({ p, cleEnvoi, existante: meme });
      else if (deja.some((x) => x.etatEnvoi === "a-verifier")) out.push(refus("ENVOI_A_VERIFIER", `L'envoi précédent vers ${p.nom} est à vérifier : le studio relit ${lui} et ne renverra rien sans en être sûr. Regardez dans ${lui}, ou réessayez dans 30 minutes.`));
      else if (deja.some((x) => x.etatEnvoi === "en-cours")) out.push(refus("ENVOI_EN_COURS", `Un envoi vers ${lui} est déjà en cours pour ${p.nom}.`));
      else if (deja.length) out.push(refus(outil === "buffer" ? "DEJA_DANS_BUFFER" : "DEJA_DANS_OUTIL", `Cette vidéo est déjà dans ${lui} pour ${p.nom} : changez sa date dans ${lui}.`));
      else if (declaresAbsents.has(cible(p))) out.push(refus("ENVOI_ABSENT", `${outil === "buffer" ? "L'ancien outil" : "L'outil de publication"} n'avait rien reçu pour ${p.nom} : vérifiez dans ${lui} avant de renvoyer.`));
      else {
        const variante = kitVue.variante && kitVue.variante.reseau === p.reseau ? kitVue.variante : undefined;
        const nouvelle: Publication = {
          id: nouvelId("pub"),
          videoId,
          sortieId: p.sortieId,
          reseau: p.reseau,
          // Jamais « programmée » avant que Buffer ne l'ait dit.
          statut: "brouillon",
          via: outil,
          date: dateIso,
          texte: p.texte,
          varianteId: variante?.id,
          lienSuivi: variante?.champs.lienSuivi,
          etatEnvoi: "en-cours",
          canalId: p.canal.id,
          canalNom: p.canal.nom,
          modeBuffer: mode,
          cleEnvoi,
          envoiCommenceLe: maintenant(),
          ...(p.votreMarque ? { votreMarque: true } : {}),
          ...(extras.animee === true ? { animee: true } : {}),
          ...horodatage(),
        };
        out.push({ p, cleEnvoi, nouvelle: await d.publications.enregistrer(nouvelle) });
      }
    }
    return out;
  });

  const publications: Publication[] = [];
  const problemes: ProblemeEnvoi[] = [];
  try {
    for (const dec of decisions) {
      if ("probleme" in dec) {
        problemes.push(dec.probleme);
        continue;
      }
      if ("existante" in dec) {
        publications.push(dec.existante);
        continue;
      }
      const { p, cleEnvoi, nouvelle: pub } = dec;
      // 3. Appel HORS verrou.
      try {
        const envoi = await service.envoyer({
          reseau: p.reseau, texte: p.texte, date: dateIso, fichierCle: await urlVideoPourBuffer(p.fichierId), mode, canalId: p.canal.id, titre: p.titre, cleEnvoi,
          ...(p.premierCommentaire ? { premierCommentaire: p.premierCommentaire } : {}),
          ...(p.votreMarque ? { votreMarque: true } : {}),
          ...(p.format !== undefined && p.dureeSec !== undefined ? { format: p.format, dureeSec: p.dureeSec } : {}),
          ...(outil !== "buffer" && extras.story === true ? { story: true } : {}),
          // Autre outil : cible explicite, consentement TikTok de CET envoi, mention IA (le fournisseur ne la pose que là où un champ existe).
          ...(outil !== "buffer" ? { cible: p.canal.id, consentementTiktok: extras.consentementTiktok === true, ...(extras.contenuIA ? { contenuIA: true } : {}), ...(extras.niveauConfidentialiteTiktok ? { niveauConfidentialiteTiktok: extras.niveauConfidentialiteTiktok } : {}) } : {}),
        });
        if (envoi.via !== outil) throw new ErreurBuffer("illisible", PHRASES_BUFFER.incomprehensibleEnvoi, true, "réponse sans confirmation");
        publications.push(await sousVerrou(() => d.publications.modifier(pub.id, { etatEnvoi: "envoye", idExterne: envoi.idExterne, statut: envoi.statut ?? "brouillon", etatLuLe: maintenant() })));
      } catch (e) {
        // Toute erreur qui n'est pas un « non » net de Buffer est incertaine : on relira, on ne renverra pas.
        const { incertain, message, detail, doublon } = lireErreurEnvoi(outil, e);
        if (outil === "buffer") await noterErreurBuffer(`envoi sur ${p.nom}`, e, { type: "video", id: videoId });
        else {
          if (detail) console.warn(`[studio] outil de publication, envoi sur ${p.nom} : ${detail}`);
          await journaliser("publication", `Outil de publication, envoi sur ${p.nom} : ${incertain ? "réponse perdue, à vérifier" : "refus"}`, { type: "video", id: videoId });
        }
        const ecrite = await sousVerrou(() => d.publications.modifier(pub.id, incertain ? { etatEnvoi: "a-verifier", erreur: message } : { etatEnvoi: "refuse", statut: "echec", erreur: message }));
        // « À vérifier » reste rendue (elle peut être chez Buffer) ; une publication refusée n'est que dans `problemes`.
        if (incertain) publications.push(ecrite);
        problemes.push(
          incertain
            ? { reseau: p.reseau, canalId: p.canal.id, code: "ENVOI_A_VERIFIER", message: doublon ? `${p.nom} : ${MESSAGE_DOUBLON}` : `${p.nom} : la réponse de ${lui} s'est perdue, l'envoi est à vérifier (rien ne sera envoyé deux fois).` }
            : { reseau: p.reseau, canalId: p.canal.id, code: "BUFFER_REFUSE", message },
        );
      }
    }
  } finally {
    // 6. Toujours, pour ce qui est parti (même si une écriture a échoué en chemin). Chaque étape est protégée seule :
    //    aucune ne masque l'erreur d'origine, le journal est toujours écrit.
    const reussies = publications.filter((x) => x.etatEnvoi === "envoye");
    const etape = async (nom: string, f: () => Promise<unknown>) => {
      try {
        await f();
      } catch (e) {
        console.error(`[studio] envoi ${outil}, ${nom} en échec`, e instanceof Error ? e.name : "erreur");
      }
    };
    if (reussies.some((x) => x.statut === "programmee")) await etape("étape de la vidéo", () => passerProgrammee(videoId));
    if (kitVue.variante) await etape("version", () => synchroniserEtats(kitVue.variante!.id));
    if (reussies.some((x) => x.votreMarque)) await etape("rappel « Votre marque »", () => rappelerVotreMarque(videoId, false));
    await etape("journal", () => journaliser("publication", `${mode === "brouillon" ? `Brouillon dans ${lui}` : `Programmée dans ${lui}`} : ${libelleComptes(reussies.length)}${problemes.length ? `, ${problemes.length} à revoir` : ""}`, { type: "video", id: videoId }));
  }
  // Rien n'est parti ni en attente : la raison telle quelle, ou, pour plusieurs comptes, toutes les raisons.
  if (!publications.length && problemes.length) throw new ErreurStudio(problemes[0].code, resumeRefus(problemes));
  // Seuls les réseaux que Buffer a confirmés : jamais « à poser à la main » pour un réseau qu'il a refusé.
  const commentairesALaMain = [...aPoserALaMain].filter((reseau) => publications.some((x) => x.reseau === reseau && x.etatEnvoi === "envoye" && decisions.some((dec) => "nouvelle" in dec && dec.nouvelle.id === x.id)));
  return { simulation: false, publications, mode, problemes, ...(commentairesALaMain.length ? { commentairesALaMain } : {}) };
}

/** Refus pour doublon (un contenu identique existe déjà chez l'outil) : phrase fixe, sans aucun détail technique. */
export const MESSAGE_DOUBLON = "Ce contenu est déjà dans l'outil de publication : rien n'a été envoyé une seconde fois. Vérifiez-le chez l'outil avant de renvoyer.";

/**
 * Erreur d'envoi → (incertain ?, phrase). Incertain = on relira, on ne renverra pas. Seul un « non » net d'un outil
 * (refus avant le réseau, ou 4xx net) est un refus : tout autre code est levé après l'écriture, donc incertain.
 */
function lireErreurEnvoi(outil: OutilPublication, e: unknown): { incertain: boolean; message: string; detail?: string; doublon?: boolean } {
  if (outil === "buffer") return { incertain: !(e instanceof ErreurBuffer) || e.incertain, message: versErreurStudio(e).message };
  const perdue = "L'outil de publication n'a pas répondu : l'envoi est à vérifier.";
  if (e instanceof ErreurStudio) return { incertain: false, message: e.message };
  if (e instanceof ErreurZernio) {
    // Le texte du fournisseur (peut contenir l'adresse signée du média) ne va JAMAIS au journal : code et statut seulement, comme l'ancienne voie (phrase au journal, code court à la console serveur).
    const detail = [e.code, e.statut].filter((x) => x !== undefined).join(" ");
    // Doublon : un contenu identique existe déjà (le fournisseur a déjà relu et comparé la clé) : toujours à vérifier ici.
    // Le détail technique d'un doublon ne va NI à l'écran NI au journal (visible) : seul le code court reste.
    if (e.code === "doublon") return { incertain: true, doublon: true, message: MESSAGE_DOUBLON, detail: "doublon" };
    // « Non » net : refus avant le réseau, ou 4xx net (sans statut = levé localement avant l'appel). Un 2xx ou 5xx n'est jamais un refus.
    const quatreCent = e.statut === undefined || (e.statut >= 400 && e.statut <= 499);
    const refusNet = (e.avantReseau && e.code !== "lecture-requise") || ((e.code === "refuse" || e.code === "acces" || e.code === "introuvable") && quatreCent);
    return { incertain: !refusNet, message: refusNet ? "L'outil de publication a refusé l'envoi : rien n'est parti." : perdue, detail };
  }
  return { incertain: true, message: perdue };
}

/** Présélection de l'écran (comptes Buffer) → comptes de Zernio, réseau par réseau (voir `traduireSelectionVersZernio`). */
async function comptesPourZernio(service: FournisseurPublication, reseaux: IdReseau[], presel: Partial<Record<IdReseau, string[]>>): Promise<Partial<Record<IdReseau, string[]>>> {
  const canauxBuffer = (await canauxEnregistres())?.canaux ?? [];
  const sortie: Partial<Record<IdReseau, string[]>> = {};
  for (const reseau of reseaux) {
    const traduits = await traduireSelectionVersZernio(service, reseau, presel[reseau], canauxBuffer);
    if (traduits) sortie[reseau] = traduits;
  }
  return sortie;
}

/** Cibles d'un envoi par l'autre outil (z2e, D9) : même forme que les comptes Buffer. */
async function cibleZernio(service: FournisseurPublication, reseau: IdReseau, choisies?: string[]) {
  const c = await ciblesZernioPour(service, reseau, choisies);
  return c.ok ? { ok: true as const, source: "choisi" as const, canaux: c.canaux } : { ok: false as const, message: c.message };
}

/** Tous les refus en une phrase : la raison seule, ou « Aucun des 2 comptes n'est parti : … » suivi de chacune. */
export function resumeRefus(problemes: ProblemeEnvoi[]): string {
  if (problemes.length === 1) return problemes[0].message;
  return `Aucun des ${libelleComptes(problemes.length)} n'est parti. ${problemes.map((p) => p.message).join(" ")}`;
}

/** Réseaux où un visuel (carrousel, infographie) peut partir depuis le créneau : LinkedIn en document PDF, Instagram et Facebook en images. */
export type { ReseauVisuelEnvoi };

export interface OptionsEnvoiVisuel {
  /** Compte de destination chez le diffuseur (obligatoire, relu dans la liste des comptes reliés). */
  cible: string;
  /** Date de validation du créneau du calendrier (obligatoire : lisible et passée, sinon rien ne part). */
  valideeLe: string | undefined;
  /** Texte de la publication (la légende). */
  legende: string;
  /** Réseaux en images : un texte alternatif par page, dans l'ordre (125 signes au plus). Inutile pour LinkedIn. */
  textesAlternatifs?: string[];
  premierCommentaire?: string;
  /** Adresse lisible d'un fichier du stockage ; par défaut, l'adresse signée du stockage (tests : doublure). */
  lireUrl?: (cle: string) => Promise<string>;
  /** Créneau d'origine : seul à pouvoir ouvrir la porte de l'essai borné. */
  creneauId?: string;
  /** Story Instagram/Facebook (une seule image). Interrupteur `zernio.stories` éteint : refusée, rien n'est envoyé. */
  story?: boolean;
}

/** Ce que l'appelant peut fournir : jamais la date, le compte, le texte ni la validation, qui viennent tous du créneau stocké. */
export interface OptionsEnvoiVisuelCreneau {
  textesAlternatifs?: string[];
  lireUrl?: (cle: string) => Promise<string>;
  story?: boolean;
}

/** Pinterest : fermé par défaut. Il faut le tour général (constante de code, fermée) OU l'essai borné de CE créneau. Refus avant tout appel. */
async function exigerPinterestOuvert(reseau: unknown, creneauId: string | undefined): Promise<void> {
  if (reseau !== "pinterest" || PINTEREST_TOUR_GENERAL) return;
  if (creneauId && (await essaiCouvre(creneauId, "brouillon").catch(() => false))) return;
  throw new ErreurStudio("ENVOI_CALENDRIER_FERME", "Pinterest n'est pas encore ouvert : rien n'est parti.");
}

/**
 * L5-02 · envoi d'un visuel depuis UN CRÉNEAU DU CALENDRIER : le créneau est relu en base (jamais fourni par l'appelant) et doit être
 * « valide » avec une validation datée lisible et passée, ni refusé ni retiré, pour CE visuel. La date, le compte et les textes
 * viennent du créneau. Le reste (porte, anti-double envoi, contenu) est dans `envoyerVisuelValide`.
 */
export async function envoyerVisuel(service: FournisseurPublication, creneauId: Id, reseau: ReseauVisuelEnvoi, options: OptionsEnvoiVisuelCreneau = {}): Promise<{ publication: Publication; deja: boolean }> {
  // La porte passe AVANT toute lecture : éteint = rien n'est lu, rien n'est écrit. Générale, ou essai borné de CE créneau.
  if (!(await porteCalendrierPour(creneauId))) throw new ErreurStudio("ENVOI_CALENDRIER_FERME", "L'envoi du calendrier est fermé (réglage à ouvrir, publication éditoriale comprise) : rien n'est parti.");
  const c = await depots().creneauxEditoriaux.obtenir(creneauId);
  if (!c || !creneauEnvoyable(c)) throw new ErreurStudio("CRENEAU_NON_VALIDE", "Ce créneau n'est pas validé : rien n'est envoyé.");
  const validee = typeof c.valideeLe === "string" && c.valideeLe ? Date.parse(c.valideeLe) : NaN;
  if (!Number.isFinite(validee) || validee > Date.parse(maintenant())) throw new ErreurStudio("CRENEAU_NON_VALIDE", "Le créneau n'a pas de validation datée : rien n'est envoyé.");
  if (!c.visuelId || c.videoId) throw new ErreurStudio("CRENEAU_NON_VALIDE", "Ce créneau n'est pas celui d'un visuel : rien n'est envoyé.");
  const heure = c.heuresParReseau?.[reseau];
  const texte = c.textes?.[reseau];
  if (!heure || !texte?.texte?.trim()) throw new ErreurStudio("CRENEAU_INCOMPLET", "Le créneau n'a pas d'heure ou de texte pour ce réseau : rien n'est envoyé.");
  return envoyerVisuelValide(service, c.visuelId, reseau, heure, {
    cible: compteDuReseau(c, reseau),
    valideeLe: c.valideeLe,
    legende: texte.texte,
    ...(texte.premierCommentaire?.trim() ? { premierCommentaire: texte.premierCommentaire } : {}),
    textesAlternatifs: options.textesAlternatifs,
    lireUrl: options.lireUrl,
    creneauId,
    ...(c.story === true || options.story === true ? { story: true } : {}),
  });
}

const DUREE_URL_VISUEL_SEC = 900;

/** V1e2 : la vidéo d'une épingle stockée (clé du fichier + mesures lues à l'import). */
type VideoEpingleStockee = {
  cle: string;
  mime: "video/mp4";
  largeur: number;
  hauteur: number;
  dureeSec: number;
  taille: number;
};

async function urlVisuelParDefaut(cle: string): Promise<string> {
  const stockage = await fournisseur("stockage");
  return stockage.urlLectureDuree ? stockage.urlLectureDuree(cle, DUREE_URL_VISUEL_SEC) : stockage.urlLecture(cle);
}

/**
 * L5-02 · ENVOI D'UN VISUEL DEPUIS LE CRÉNEAU (toujours en brouillon chez le diffuseur, jamais « programmé » avant sa réponse).
 *  1. Porte : les réglages d'envoi du calendrier, dont le réglage SÉPARÉ de L7-08 (publication.editoriale_active, faux par défaut),
 *     sont relus AVANT toute lecture ou écriture ; fermé, illisible ou absent = refus, rien n'est parti.
 *  2. Carrousel LinkedIn = UN document PDF avec titre ; Instagram et Facebook = les images, chacune avec son texte alternatif.
 *  3. Anti-double envoi : une seule réservation sous le verrou, AVANT l'appel (empreinte : visuel, réseau, date, compte).
 *     Déjà envoyé = la même publication ; en cours ou à vérifier = refus sans appel ; seul un « non » net du diffuseur
 *     (publication « refusée ») permet un nouvel essai. Réponse perdue = « à vérifier », jamais de renvoi à l'aveugle.
 *  4. Aucune réponse automatique, nulle part. Rien n'est supprimé.
 */
async function envoyerVisuelValide(service: FournisseurPublication, visuelId: Id, reseau: ReseauVisuelEnvoi, dateIso: string, options: OptionsEnvoiVisuel): Promise<{ publication: Publication; deja: boolean }> {
  // Sans identifiant de créneau (appelants hors calendrier) : porte générale seule.
  if (!(await porteCalendrierPour(options.creneauId))) throw new ErreurStudio("ENVOI_CALENDRIER_FERME", "L'envoi du calendrier est fermé (réglage à ouvrir, publication éditoriale comprise) : rien n'est parti.");
  if (!estReseauVisuelEnvoi(reseau) || (reseau !== "pinterest" && !(reseau in PROFILS_RESEAUX))) throw new ErreurStudio("RESEAU", "Ce réseau ne reçoit pas de visuel depuis le calendrier.");
  if (!options.cible?.trim()) throw new ErreurStudio("CIBLE_ZERNIO", "Choisissez le compte de destination : rien n'est parti.");
  // Aucun appel au diffuseur, même en brouillon, sans validation datée du créneau (lisible et passée).
  const validee = typeof options.valideeLe === "string" && options.valideeLe ? Date.parse(options.valideeLe) : NaN;
  if (!Number.isFinite(validee) || validee > Date.parse(maintenant())) throw new ErreurStudio("CRENEAU_NON_VALIDE", "Le créneau n'a pas de validation datée : rien n'est envoyé.");
  // Story : interrupteur éteint (défaut, lecture en échec comprise) = refus net AVANT toute lecture ; jamais de repli en post ou en Reel.
  const story = options.story === true;
  if (story) {
    if (!(await storiesActives())) throw new ErreurStudio("STORY_ETEINTE", "Les stories ne sont pas encore ouvertes : cette story n'est pas envoyée, rien n'est parti.");
    if (reseau !== "instagram" && reseau !== "facebook") throw new ErreurStudio("VISUEL_REFUSE", "Une story n'existe que sur Instagram et Facebook : rien n'est parti.");
  }
  // Le premier commentaire n'est pas transmis partout : jamais d'envoi qui le perdrait en silence (une story n'en porte jamais).
  if (!story && options.premierCommentaire?.trim() && !premierCommentaireTransmissibleZernio(reseau)) throw new ErreurStudio("PREMIER_COMMENTAIRE_NON_TRANSMIS", "Ce réseau ne transmet pas le premier commentaire : posez-le à la main, rien n'est parti.");
  if (!(Date.parse(dateIso) > Date.parse(maintenant()))) throw new ErreurStudio("DATE_PASSEE", "Choisissez une date à venir : une date passée publierait aussitôt.");
  await refuserSiStockageSimule();
  const d = depots();
  const v = await d.visuels.obtenir(visuelId);
  if (!v || !visuelEnvoyable(v) || v.corbeilleLe) throw new ErreurStudio("VISUEL_NON_VALIDE", "Ce visuel n'est pas validé : il ne part pas.");
  if (v.estDemo) throw new ErreurStudio("VISUEL_EXEMPLE", "C'est un visuel d'exemple : il ne part pas sur vos réseaux.");
  if (v.modeTexte === "simulation") throw new ErreurStudio("VISUEL_ESSAI", "C'est un visuel d'essai (texte simulé) : il ne part pas sur vos réseaux.");
  // Une épingle ne part que sur Pinterest, et rien d'autre qu'une épingle n'y part.
  if ((v.famille === "epingle") !== (reseau === "pinterest")) throw new ErreurStudio("VISUEL_REFUSE", reseau === "pinterest" ? "Seule une épingle part sur Pinterest : rien n'est parti." : "Une épingle ne part que sur Pinterest : rien n'est parti.");
  // Pinterest : tour général OU essai de ce créneau, sinon refus avant tout appel (le tour général du calendrier ne suffit pas : cette porte-ci tient seule).
  await exigerPinterestOuvert(reseau, options.creneauId);
  const epingle = reseau === "pinterest" ? v.epingle : undefined;
  if (reseau === "pinterest" && !epingle) throw new ErreurStudio("VISUEL_REFUSE", "Cette épingle est incomplète : rien n'est parti.");
  // V1e2 : une épingle vidéo porte son fichier et ses mesures ; refus pur AVANT toute réservation.
  const video = (epingle as unknown as { video?: VideoEpingleStockee } | undefined)?.video;
  if (video) {
    const raisons = raisonsVideoEpingle(video);
    if (raisons.length) throw new ErreurStudio("VISUEL_REFUSE", `Cette vidéo ne peut pas partir sur Pinterest (${raisons.join(" ; ")}) : rien n'est parti.`);
  }
  // Le lien de l'épingle doit mener au site (réglage `site.domaine`, défaut : l'hôte public) : refus avant tout appel.
  if (epingle) {
    const domaine = await lireParametre<unknown>("site.domaine", new URL(BASE_PUBLIQUE).host).catch(() => "");
    if (!lienDuSite(epingle.lien, typeof domaine === "string" ? domaine : "")) throw new ErreurStudio("LIEN_HORS_DOMAINE", "Le lien de l'épingle ne mène pas au site (https, domaine exact) : rien n'est parti.");
    if (lienPageVide(epingle.lien)) throw new ErreurStudio("LIEN_PAGE_VIDE", `${MESSAGE_PAGE_VIDE} Rien n'est parti.`);
  }
  const rendu = v.rendu;
  if (!epingle && !rendu) throw new ErreurStudio("VISUEL_SANS_RENDU", "Ce visuel n'a pas de rendu prêt : il ne part pas.");

  // Préparation complète avant la moindre réservation.
  const pages = [...(rendu?.pages ?? [])].sort((a, b) => a.index - b.index);
  const textesAlt = options.textesAlternatifs ?? [];
  // Visuel importé fait d'images : LinkedIn le reçoit en images (jamais un PDF fabriqué) ; importé PDF : document avec le titre saisi.
  const importeEnImages = reseau === "linkedin" && !epingle && v.importe !== undefined && !rendu?.pdfCle?.trim() && pages.length > 0;
  if (reseau !== "linkedin" && v.importe !== undefined && !epingle && pages.length === 0) throw new ErreurStudio("VISUEL_REFUSE", "Ce réseau veut des images : déposez les pages en JPG. Rien n'est parti.");
  const fichiers: FichierVisuel[] = epingle
    ? [
        video
          ? { type: "video" as const, cle: video.cle, alt: epingle.texteAlternatif }
          : { type: "image" as const, cle: epingle.image.cle, alt: epingle.texteAlternatif }, // texte alternatif tel quel, sans suffixe de page
      ]
    : reseau === "linkedin" && !importeEnImages
      ? [{ type: "pdf", cle: rendu!.pdfCle, alt: v.titre }]
      : pages.map((p, i) => ({ type: "image" as const, cle: p.x1Cle, alt: textesAlt[i] ?? "" }));
  if (story && fichiers.length !== 1) throw new ErreurStudio("VISUEL_REFUSE", "Une story porte une seule image : ce visuel en a plusieurs, rien n'est parti.");
  // Images sur LinkedIn : mêmes bornes que les réseaux d'images (10 pages, texte alternatif de 125 signes) ; la légende LinkedIn est contrôlée à part.
  if (importeEnImages && [...(options.legende ?? "")].length > PROFILS_RESEAUX.linkedin.legendeMax) throw new ErreurStudio("VISUEL_REFUSE", "Ce visuel ne peut pas partir sur ce réseau (legende-trop-longue) : rien n'est parti.");
  // Images sur LinkedIn : le profil linkedin est un profil « pdf » (livrable), donc la demande est contrôlée avec le profil facebook (images, mêmes bornes) ;
  // les textes alternatifs, eux, sont contrôlés avec le profil linkedin, qui existe.
  const demande = construireDemandeVisuel(importeEnImages ? { reseau: "facebook", fichiers, legende: undefined } : { reseau, fichiers, legende: options.legende });
  if (importeEnImages && demande.ok && fichiers.some((f) => !verifierTexteAlternatif(f.alt, "linkedin").ok)) {
    throw new ErreurStudio("VISUEL_REFUSE", "Ce visuel ne peut pas partir sur ce réseau (texte alternatif) : rien n'est parti.");
  }
  if (!demande.ok) throw new ErreurStudio("VISUEL_REFUSE", `Ce visuel ne peut pas partir sur ce réseau (${demande.erreurs.join(", ")}) : rien n'est parti.`);
  const titreDocument = v.titre.replace(/\s+/g, " ").trim();
  if (reseau === "linkedin" && !importeEnImages && (!titreDocument || [...titreDocument].length > (PROFILS_RESEAUX.linkedin.titreDocumentMax ?? 40))) {
    throw new ErreurStudio("VISUEL_REFUSE", "Le titre du document est vide ou trop long pour LinkedIn : rien n'est parti.");
  }
  // Images sur LinkedIn : le titre du document n'est pas envoyé, il n'est donc pas contrôlé.
  verifierTextesAEnvoyer(reseau, `${options.legende}\n${epingle ? `${epingle.titre}\n${epingle.lien}` : importeEnImages ? "" : titreDocument}`, undefined);
  const lire = options.lireUrl ?? urlVisuelParDefaut;
  const urls: string[] = [];
  for (const m of demande.demande.medias) {
    const url = await lire(m.cle);
    if (!/^https:\/\//.test(url)) throw new ErreurStudio("FICHIER_HORS_LIGNE", "Un fichier du visuel n'est pas sur le stockage en ligne : rien n'est parti.");
    urls.push(url);
  }

  // Le compte doit être dans la liste des comptes reliés (ni inconnu, ni déconnecté, ni interdit).
  const cibles = await ciblesZernioPour(service, reseau, estCompteParDefaut(options.cible) ? undefined : [options.cible]);
  if (!cibles.ok) throw new ErreurStudio(cibles.code, cibles.message);
  if (cibles.canaux.length !== 1) throw new ErreurStudio("CIBLE_AMBIGUE", "Plusieurs comptes sont ciblés : choisissez-en un seul. Rien n'est parti.");
  // La cible RÉSOLUE remplace le marqueur partout en aval (clé d'envoi, anti-doublon, canal, cible).
  const cible = cibles.canaux[0].id;
  const cleEnvoi = cleEnvoiPublication(visuelId, reseau, dateIso, cible);
  const nom = nomDuReseau(reseau);
  // Une seule réservation, sous le verrou, AVANT l'appel.
  const decision = await sousVerrou(async (): Promise<{ existante: Publication } | { nouvelle: Publication }> => {
    // Par visuel, réseau et compte, quelle que soit la date : une autre date ne contourne jamais l'anti-doublon.
    const deja = await d.publications.lister((x) => x.visuelId === visuelId && x.reseau === reseau && (!x.canalId || x.canalId === cible) && outilDe(x) === "zernio" && occupeBuffer(x));
    const meme = deja.find((x) => x.etatEnvoi === "envoye" && x.cleEnvoi === cleEnvoi);
    if (meme) return { existante: meme };
    if (deja.some((x) => x.etatEnvoi === "a-verifier")) throw new ErreurStudio("ENVOI_A_VERIFIER", `L'envoi précédent vers ${nom} est à vérifier : le studio ne renverra rien sans en être sûr. Regardez dans l'outil de publication.`);
    if (deja.some((x) => x.etatEnvoi === "en-cours")) throw new ErreurStudio("ENVOI_EN_COURS", `Un envoi vers l'outil de publication est déjà en cours pour ${nom}.`);
    if (deja.length) throw new ErreurStudio("DEJA_DANS_OUTIL", `Ce visuel est déjà dans l'outil de publication pour ${nom} : changez sa date dans l'outil.`);
    const nouvelle: Publication = {
      id: nouvelId("pub"),
      visuelId,
      reseau,
      statut: "brouillon",
      via: "zernio",
      date: dateIso,
      texte: options.legende,
      ...(story ? { story: true } : {}),
      etatEnvoi: "en-cours",
      canalId: cible,
      modeBuffer: "brouillon",
      cleEnvoi,
      envoiCommenceLe: maintenant(),
      ...horodatage(),
    };
    return { nouvelle: await d.publications.enregistrer(nouvelle) };
  });
  if ("existante" in decision) return { publication: decision.existante, deja: true };
  const pub = decision.nouvelle;

  // Appel HORS verrou.
  try {
    const envoi = await service.envoyer({
      reseau,
      texte: options.legende,
      date: dateIso,
      fichierCle: urls[0],
      mode: "brouillon",
      canalId: cible,
      cible,
      cleEnvoi,
      ...(!story && options.premierCommentaire?.trim() ? { premierCommentaire: options.premierCommentaire } : {}),
      ...(story ? { story: true } : {}),
      ...(epingle ? { epingle: { titre: epingle.titre, lien: epingle.lien }, contenuIA: epingle.contenuIA } : {}),
      // V1e2 : une épingle vidéo n'envoie AUCUNE image ; ses mesures accompagnent le fichier en 9:16.
      ...(video
        ? { format: "9:16", videoEpingle: { mime: video.mime, largeur: video.largeur, hauteur: video.hauteur, dureeSec: video.dureeSec, taille: video.taille } }
        : reseau === "linkedin" && !importeEnImages
          ? { document: { url: urls[0], titre: titreDocument } }
          : { images: demande.demande.medias.map((m, i) => ({ url: urls[i], texteAlternatif: m.alt })) }),
    });
    if (envoi.via !== "zernio") throw new ErreurZernio("creation-incomplete", "réponse sans confirmation", { statut: 200 });
    const ecrite = await sousVerrou(() => d.publications.modifier(pub.id, { etatEnvoi: "envoye", idExterne: envoi.idExterne, statut: envoi.statut ?? "brouillon", etatLuLe: maintenant() }));
    await journaliser("publication", `Brouillon dans l'outil de publication (visuel) : ${nom}`, { type: "visuel", id: visuelId });
    return { publication: ecrite, deja: false };
  } catch (e) {
    const { incertain, message } = lireErreurEnvoi("zernio", e);
    // Console serveur seulement (jamais le journal ni l'écran) : code, statut et détail du fournisseur, adresses retirées.
    if (e instanceof ErreurZernio) {
      const brut = (e.detailTechnique ?? "").replace(/https?:\/\/\S+/g, "<adresse>").slice(0, 300);
      console.warn(`[studio] outil de publication, envoi du visuel sur ${reseau} : ${[e.code, e.statut].filter((x) => x !== undefined).join(" ")}${brut ? ` · ${brut}` : ""}`);
    }
    await sousVerrou(() => d.publications.modifier(pub.id, incertain ? { etatEnvoi: "a-verifier", erreur: message } : { etatEnvoi: "refuse", statut: "echec", erreur: message }));
    throw new ErreurStudio(incertain ? "ENVOI_A_VERIFIER" : "ENVOI_REFUSE", incertain ? `${nom} : la réponse de l'outil de publication s'est perdue, l'envoi est à vérifier (rien ne sera envoyé deux fois).` : message);
  }
}

/** Publication notée à la main (« je l'ai publiée moi-même »). */
export async function noterPublicationManuelle(videoId: string, reseau: IdReseau, dateIso: string, statut: "programmee" | "publiee", compte?: { id: string; nom?: string }): Promise<Publication> {
  await exigerSession();
  // G7a : une vidéo d'une version, publiée à la main sur SON réseau, garde la version et son lien suivi (mesures J+3, J+7).
  const variante = await versionDeVideo(videoId);
  const siennes = variante && variante.reseau === reseau;
  const pub: Publication = {
    id: nouvelId("pub"),
    videoId,
    reseau,
    statut,
    via: "manuel",
    date: dateIso,
    texte: "",
    ...(compte ? { canalId: compte.id, ...(compte.nom ? { canalNom: compte.nom } : {}) } : {}),
    ...(siennes ? { varianteId: variante.id, lienSuivi: variante.publication.lienSuivi ?? lienDeVersion(await lireParametre<string>("publication.pageSuivie", PAGE_SUIVIE_PAR_DEFAUT), variante) } : {}),
    ...horodatage(),
  };
  await depots().publications.enregistrer(pub);
  await depots().videos.modifier(videoId, { etapeEditoriale: statut });
  if (siennes) await synchroniserEtats(variante.id);
  return pub;
}

export interface JourCalendrier {
  jour: string; // AAAA-MM-JJ
  publications: (Publication & { video: VueVideoCarte | null; reseauNom: string; story: boolean; envoiConnu?: boolean })[];
}

/** Calendrier (AV2.4-2) : publications par jour entre deux dates. */
export async function listerCalendrier(debutIso: string, finIso: string): Promise<JourCalendrier[]> {
  const exemples = await filtreExemples<Publication>();
  const exemplesVideo = await filtreExemples<{ estDemo?: boolean }>();
  // Une publication (même un essai) d'une vidéo d'exemple suit l'interrupteur « Afficher les exemples ».
  // Une vidéo archivée sort du calendrier ; ses publications reviennent si elle est restaurée.
  const videosMasquees = new Set((await depots().videos.lister((v) => !exemplesVideo(v) || v.statut === "archivee")).map((v) => v.id));
  const dansLaPlage = await depots().publications.lister((p) => exemples(p) && (!!sourceSure(p) || estRapatriee(p)) && !p.retireeLe && !videosMasquees.has(videoIdSure(p) ?? "") && p.date >= debutIso && p.date <= finIso);
  // Une épingle = une carte : la ligne de programmation s'efface devant l'envoi (Publication zernio) du même visuel et réseau. Affichage seulement.
  const visuelsDesLignes = new Set(dansLaPlage.filter(estLigneDeProgrammation).map((p) => p.visuelId));
  const envois = visuelsDesLignes.size ? await depots().publications.lister((p) => p.via === "zernio" && !!p.visuelId && visuelsDesLignes.has(p.visuelId)) : [];
  const pubs = ecarterDoublonsEnvoi(dansLaPlage, envois);
  // Un envoi Zernio non retiré, ni refusé, à 7 jours au plus de la ligne, même hors de la plage : la ligne locale est partie, elle ne sera jamais « Manquée ». Affichage seulement.
  pubs.sort((a, b) => a.date.localeCompare(b.date));
  const parJour = new Map<string, JourCalendrier["publications"]>();
  const cartes = new Map<string, VueVideoCarte | null>();
  for (const p of pubs) {
    const videoId = videoIdSure(p);
    if (videoId && !cartes.has(videoId)) {
      const v = await depots().videos.obtenir(videoId);
      cartes.set(videoId, v ? await versCarte(v) : null);
    }
    const jour = cleJour(p.date);
    parJour.set(jour, [...(parJour.get(jour) ?? []), { ...p, video: (videoId ? cartes.get(videoId) : null) ?? null, reseauNom: nomDuReseau(p.reseau), story: p.story === true, ...(estLigneDeProgrammation(p) && envoiProcheConnu(p, envois) ? { envoiConnu: true } : {}) }]);
  }
  return Array.from(parJour, ([jour, publications]) => ({ jour, publications }));
}

/** Nombre de publications programmées (à venir) des vidéos données : prévenir avant d'archiver. */
export async function compterPublicationsProgrammees(videoIds: string[]): Promise<number> {
  const maintenantIso = new Date().toISOString();
  return depots().publications.compter((p) => videoIds.includes(videoIdSure(p) ?? "") && p.statut === "programmee" && p.date >= maintenantIso);
}

/** Famille de contenu d'une ligne « À publier » : les vidéos, les carrousels et les infographies. */
export type FamilleAPublier = "video" | "carrousel" | "infographie";

/**
 * Carte d'un carrousel ou d'une infographie validé, pour « À publier » (maquette M5). Lecture seule : ni prix, ni état, ni envoi.
 * `lien` ouvre la fiche du visuel. POINT D'EXTENSION (demande RC-40, hors périmètre) : l'envoi de plusieurs images passe par la zone
 * Zernio ; tant qu'il n'existe pas, ces cartes se relisent et se téléchargent depuis leur fiche, elles ne partent pas d'ici.
 */
export interface CarteVisuelAPublier {
  famille: Exclude<FamilleAPublier, "video">;
  id: string;
  titre: string;
  vignette: string | null;
  nbPages: number;
  lien: string;
}

/** Les visuels validés (hors corbeille, exemples selon l'interrupteur). Un carrousel continu reste un carrousel. */
export async function listerVisuelsAPublier(): Promise<CarteVisuelAPublier[]> {
  const exemples = await filtreExemples<{ estDemo?: boolean }>();
  const visuels = (await depots().visuels.lister((v) => exemples(v) && v.statut === "valide" && !v.corbeilleLe)).sort((a, b) => b.modifieLe.localeCompare(a.modifieLe));
  const lire = async (cle: string | undefined): Promise<string | null> => {
    if (!cle) return null;
    try {
      return (await (await fournisseur("stockage")).urlLecture(cle)) || null;
    } catch {
      return null;
    }
  };
  return Promise.all(
    visuels.map(async (v) => ({
      famille: v.famille === "infographie" ? ("infographie" as const) : ("carrousel" as const),
      id: v.id,
      titre: v.titre,
      vignette: await lire(v.rendu?.vignetteCle ?? v.renduToile?.vignetteCle),
      nbPages: v.spec?.pages.length ?? v.rendu?.pages.length ?? v.renduToile?.pages.length ?? 0,
      lien: `/carrousels/${v.id}`,
    })),
  );
}

/** Tous les contenus à publier, toutes familles : les vidéos d'abord, puis les visuels. */
export async function listerContenusAPublier(): Promise<((VueVideoCarte & { famille: "video" }) | CarteVisuelAPublier)[]> {
  return [...(await listerAPublier()), ...(await listerVisuelsAPublier())];
}

/**
 * « À publier » : les contenus validés (étape éditoriale « validée »), même forme que les cartes de vidéo, plus leur
 * famille. Lecture seule : ne crée aucun état, aucun envoi.
 */
export async function listerAPublier(): Promise<(VueVideoCarte & { famille: "video" })[]> {
  const d = depots();
  const exemples = await filtreExemples<{ estDemo?: boolean }>();
  const videos = await d.videos.lister((v) => exemples(v) && v.statut === "prete" && v.etapeEditoriale === "validee");
  return Promise.all(videos.map(async (v) => ({ ...(await versCarte(v)), famille: "video" as const })));
}

/** « À programmer » : les vidéos validées (étape éditoriale « validée »), sans regarder leurs publications. */
export async function listerAProgrammer(): Promise<VueVideoCarte[]> {
  return (await listerAPublier()).map(({ famille, ...carte }) => (void famille, carte));
}

/** Onglet « Résultats » d'une vidéo (chiffres de démonstration, AV2.4-8). */
export async function resultatsVideo(videoId: string) {
  const pubs = await depots().publications.lister((p) => videoIdSure(p) === videoId && p.statut === "publiee");
  const total = pubs.reduce(
    (t, p) => ({ vues: t.vues + (p.stats?.vues ?? 0), likes: t.likes + (p.stats?.likes ?? 0), commentaires: t.commentaires + (p.stats?.commentaires ?? 0), partages: t.partages + (p.stats?.partages ?? 0) }),
    { vues: 0, likes: 0, commentaires: 0, partages: 0 },
  );
  return { total, parReseau: pubs.map((p) => ({ reseau: p.reseau, nom: nomDuReseau(p.reseau), stats: p.stats, date: p.date, url: p.urlPubliee })) };
}

/** Fichiers à télécharger d'une vidéo (bouton « Télécharger », choix du ratio) + sous-titres. */
export async function telechargementsVideo(videoId: string) {
  const detail = await obtenirVideo(videoId);
  if (!detail) return null;
  // Aperçu choisi : rien à télécharger, mais la fiche de la vidéo doit s'ouvrir pour choisir une autre version.
  if (await estApercu(detail.video.versionChoisieId)) return null;
  const urls = await urlsFichiers(detail.sorties.map((s) => s.fichierId));
  return {
    sorties: detail.sorties.map((s) => ({ ratio: s.ratio, resolution: s.resolution, url: urls[s.fichierId] ?? s.url, taille: s.taille })),
    // E2E-1 n° 6 : sans sous-titres alignés, la route les tire du texte affiché (lien proposé dès qu'il y a un texte).
    // L0d : une vidéo « Cas concret MD » a aussi un .srt / .vtt par réseau (chacun avec SA fin).
    sousTitres: detail.sousTitres || detail.video.scriptId ? { srt: `/api/sous-titres/${videoId}?format=srt`, vtt: `/api/sous-titres/${videoId}?format=vtt`, parReseau: liensSousTitresParReseau(videoId, detail.versionCourante?.projetMontage) } : null,
  };
}
