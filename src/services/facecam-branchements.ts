/**
 * RACCORDS DU FACE CAMÉRA (plan facecam v4, lot E « Intégration ») : ce que les services branchent sur la chaîne vidéo
 * du moteur `montage-facecam` (pur, il n'importe jamais un service). Chargé pour son effet par la boucle de fond et la
 * fabrication ; les services lourds sont importés à la demande (pas de cycle avec `fabrication.ts`).
 *   - agent monteur (lot D) : `monteurPourFabrication` une fois les coupes posées ; ses entrées (passages, consignes,
 *     réglages) sont gardées sur la vidéo ; ses cartes partent à l'habillage (lot C) ;
 *   - Décor IA (lot E1) : `passeDecorFacecam`, seulement si l'option était allumée au lancement (coupée par défaut) ;
 *   - relecture Claude des images de contrôle (lot D) : `relireImagesControle` sur la vignette de la vidéo finie.
 *     X-01a : en mode « aucune » (défaut de `facecam.imagesClaude`), aucune image n'est même lue.
 * Aucun de ces raccords ne bloque la livraison (règle de panne, v4 n° 24).
 */
import { servicesAnimationFacecam } from "./animation-facecam";
import "server-only";
// X-07b : porte du jeton de calcul (`rendu.jetonCommun`, ÉTEINT par défaut). Chargé pour son effet.
import "./jeton-calcul";
import { brancherServicesFacecam } from "@/moteurs/montage-facecam/dependances";
import { modeImagesClaude } from "@/briques/regardeur/porte-visage";
import { cartesDesPassages } from "@/moteurs/montage-facecam/raccords";
import type { PassageMonteur } from "@/moteurs/montage-facecam/monteur";
import { entreeReprises, roleReprises } from "@/moteurs/montage-facecam/reprises-claude";
import type { ImageRvb } from "@/moteurs/montage-facecam/effets-chaine";
import { depots, fournisseur, lireParametre, maintenant } from "./_commun";
import { capaciteDisponible } from "./capacites-conteneurs";
import { lirePoidsVariable } from "./poids-variable-reglage";
import { lireReglageFacecam } from "./reglages-facecam";
import { vosMotsPourTranscription } from "./vos-mots";
import { lireVarieteCommune } from "./variete-commune/lire-reglage";
import { memoireCartesCommune } from "./variete-commune/memoire-cartes-commune";
import type { Id } from "@/domaine/types";

/** Début du travail (le plafond du monteur pour cette version court depuis lui) ; inconnu : maintenant. */
async function debutDuTravail(travailId?: string): Promise<string> {
  const t = travailId ? await depots().travaux.obtenir(travailId) : null;
  return t?.creeLe ?? maintenant();
}

/** Réglage « aucune » (absent ou illisible compris) : on ne lit aucune image, rien ne partira. */
async function aucuneImagePourClaude(): Promise<boolean> {
  return modeImagesClaude(await lireReglageFacecam("facecam.imagesClaude").catch(() => undefined)) === "aucune";
}

/** Lit une image de R2 en base64 (vignette de la vidéo finie) ; absente ou illisible : null. */
async function imageBase64(cle: string): Promise<{ type: "image/jpeg" | "image/png"; base64: string } | null> {
  try {
    const s = await fournisseur("stockage");
    const url = s.urlLectureDuree ? await s.urlLectureDuree(cle, 600) : await s.urlLecture(cle);
    if (!/^https?:\/\//.test(url)) return null;
    const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) return null;
    return { type: cle.endsWith(".png") ? "image/png" : "image/jpeg", base64: Buffer.from(await r.arrayBuffer()).toString("base64") };
  } catch {
    return null;
  }
}

/** Image de R2 décodée en RVB 270 × 480 par FFmpeg ; FFmpeg absent ou image illisible : null. */
async function imageRvb(cle: string): Promise<ImageRvb | null> {
  try {
    const s = await fournisseur("stockage");
    const url = s.urlLectureDuree ? await s.urlLectureDuree(cle, 600) : await s.urlLecture(cle);
    if (!/^https?:\/\//.test(url)) return null;
    const { execFile } = await import("node:child_process");
    const largeur = 270;
    const hauteur = 480;
    const donnees = await new Promise<Buffer>((ok, ko) =>
      execFile("ffmpeg", ["-v", "error", "-nostdin", "-i", url, "-frames:v", "1", "-vf", `scale=${largeur}:${hauteur}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { encoding: "buffer", maxBuffer: 8 * 1024 * 1024, timeout: 30_000 }, (e, sortie) => (e ? ko(e) : ok(sortie))),
    );
    return donnees.length >= largeur * hauteur * 3 ? { donnees, largeur, hauteur } : null;
  } catch {
    return null;
  }
}

// X-36 : vos mots dans la transcription (`facecam.vosMots`, ÉTEINT par défaut).
brancherServicesFacecam({ vosMots: vosMotsPourTranscription });

// Lot R2 : plan de scènes du face caméra (réglage `planScenes.facecam`, ÉTEINT par défaut ; allumé : pièces du stock, le
// fournisseur du niveau 2 se branche par `executerRole`, comme le lot C).
// X1-01 : mot qui grossit (`sousTitres.poidsVariable.facecam`, ÉTEINT par défaut ; seul `true` exact allume).
brancherServicesFacecam({
  poidsVariable: () => lirePoidsVariable("facecam", lireParametre),
});

// C-05, C-03, B-13 : gardes du visage (`facecam.gardesVisage`, ÉTEINT par défaut) ; peau visée et profil de son (champs
// du style, vides par défaut). Rien n'est envoyé à un conteneur qui n'annonce pas la capacité.
const capable = async (nom: string) => (await capaciteDisponible(nom)).etat === "disponible";
brancherServicesFacecam({
  gardesVisage: async () => (await lireReglageFacecam("facecam.gardesVisage")) === true && (await capable("image.gardes-visage")),
  capacite: capable,
});

// X-27 : cas limites (`facecam.casLimites`, ÉTEINT par défaut) ; rien à un conteneur qui ne sait pas voir deux visages.
brancherServicesFacecam({
  casLimites: async () => (await lireReglageFacecam("facecam.casLimites")) === true && (await capable("visages.deux-visages")),
});

// C-08a : hauteur utile (`facecam.hauteurUtile`, ÉTEINT par défaut).
brancherServicesFacecam({
  hauteurUtile: async () => (await lireReglageFacecam("facecam.hauteurUtile")) === true,
});

// B-04 : modèle de calage. `facecam.unifie` éteint et style `actuel` : la demande d'aujourd'hui, à l'identique.
brancherServicesFacecam({
  calage: {
    unifie: async () => (await lireParametre("facecam.unifie", false)) === true,
    disponible: async () => (await capaciteDisponible("aligner.modele")).etat === "disponible",
  },
});

// A-11c : recalcul des coupes d'une vidéo déjà montée (`facecam.recalculCoupes`, ÉTEINT par défaut).
brancherServicesFacecam({
  recalculCoupes: () => lireReglageFacecam<boolean>("facecam.recalculCoupes"),
});

/**
 * X-23 et X-25b : vos captures validées (rien sans `facecam.captures`), puis les images d'Internet qui ont votre oui
 * (rien sans `facecam.imagesInternet`). Une des deux lectures en panne n'efface pas l'autre.
 */
export async function capturesDuMontage(videoId: Id) {
  const images = await (await import("./images-internet")).imagesAcceptees(videoId).catch(() => []);
  const commeCaptures = images.map((i) => ({ ...i, fichierId: "", nom: "image d'Internet", phrase: "", rienACacher: true, zonesCachees: 0, valideLe: "" }));
  try {
    return [...(await (await import("./captures-facecam")).capturesPourVideo(videoId)), ...commeCaptures];
  } catch (e) {
    if (!commeCaptures.length) throw e;
    return commeCaptures;
  }
}

brancherServicesFacecam({
  captures: async (c) => capturesDuMontage(c.videoId),
});

// A-13 : un seul contrôle de fin (`facecam.controleCommun`, ÉTEINT par défaut).
brancherServicesFacecam({
  controleCommun: () => lireReglageFacecam<boolean>("facecam.controleCommun"),
});

// B-12 : relecture des reprises ; l'accroche ne l'appelle que si le style de la commande l'allume.
brancherServicesFacecam({
  relireReprises: (c, travailId) => async (e) => {
    const [{ executerRolePourVideo }, { roleRegle, surveillerCout }] = await Promise.all([import("./depense-claude-video"), import("./modele-facecam")]);
    const r = await surveillerCout(
      "monteur",
      c.videoId,
      await executerRolePourVideo(c.videoId, await roleRegle("monteur", roleReprises), entreeReprises(e.phrases, e.texteValide), { etape: "Monteur · relecture des reprises", facecam: { depuis: await debutDuTravail(travailId) }, ...(c.origine ? { origine: c.origine } : {}) }),
    );
    return r.ok ? { propositions: r.donnees } : null;
  },
});

// C-13 : avis sur la prise (`facecam.avisPrise`, ÉTEINT par défaut) ; la taille du fichier, quand il est en base.
brancherServicesFacecam({
  avisPrise: (c) => async () => {
    if (!(await lireReglageFacecam<boolean>("facecam.avisPrise"))) return null;
    const prise = c.prises?.find((p) => p.partie === "version") ?? c.prises?.[0];
    const [fichier] = prise ? await depots().fichiers.lister((f) => f.cleStockage === prise.cle) : [];
    return fichier?.taille ? { tailleOctets: fichier.taille } : {};
  },
});

// B-06 : une mise en texte ratée ne livre plus la prise brute (`facecam.arretClair`, ÉTEINT par défaut).
brancherServicesFacecam({
  arretClair: () => lireReglageFacecam<boolean>("facecam.arretClair"),
});

brancherServicesFacecam({
  planScenes: async () => {
    const [{ planScenesActif }, { dessinFacecamReglage }, { lireParametre }] = await Promise.all([import("@/briques/plan-scenes-generateurs/reglage"), import("@/briques/plan-scenes-generateurs/dessin-facecam-porte"), import("./_commun")]);
    return (await planScenesActif("facecam", lireParametre)) ? { ...((await dessinFacecamReglage(lireParametre)) ? { dessin: true as const } : {}) } : undefined;
  },
});

// Mission H : multicaméra du face caméra (même brique et même service que l'avocat, coupée par défaut).
brancherServicesFacecam({
  multicamera: (c, travailId) => async ({ pisteCle, dureeSec, mots, coupesPrefereesSec, consignes }) => {
    const { passeMulticameraFacecam } = await import("./multicamera-facecam");
    const { lireReglageMulticameraFormat } = await import("./multicamera");
    const reglage = await lireReglageMulticameraFormat("facecam");
    // Allumé au lancement (réglage figé dans la commande) ou consigne « Monteur, fais-le en 3 caméras ».
    const actif = (c.entrees as { facecamMulticamera?: unknown } | undefined)?.facecamMulticamera === true;
    const double = c.distribution[0]?.visagesResolus?.face ?? Object.values(c.distribution[0]?.visagesResolus ?? {})[0];
    const reel = reglage.reel === true;
    const { resoudreFournisseur } = await import("@/fournisseurs");
    const { analyseurAnglesStudio } = await import("./analyseur-angles");
    return passeMulticameraFacecam({
      travailId,
      visageId: double?.idExterne ?? double?.visageId ?? c.distribution[0]?.personnageId ?? "inconnu",
      priseCle: pisteCle,
      audioCle: pisteCle,
      dureePriseSec: dureeSec,
      ratio: "9:16",
      mots,
      coupesPrefereesSec,
      consignes,
      reglage: { ...reglage, actif: actif || reglage.actif },
      ...(reel ? { visage: resoudreFournisseur("visage", double?.fournisseur) } : {}),
      ...(reel ? { analyseur: analyseurAnglesStudio({ motsReference: async () => mots }) ?? undefined } : {}),
    });
  },
});

brancherServicesFacecam({
  monteur: (c, travailId) => async ({ entrees, mots, dureePriseSec }) => {
    const { monteurPourFabrication } = await import("./monteur-facecam");
    const video = await depots().videos.obtenir(c.videoId);
    const { entrees: apres, resultat } = await monteurPourFabrication(c.videoId, { entrees, plafondClaudeAtteint: c.plafondClaudeAtteint, ...(c.origine ? { origine: c.origine } : {}) }, { titre: video?.titre ?? "", mots, dureePriseSec, depuis: await debutDuTravail(travailId) });
    // Ce que le monteur a compris et posé est gardé sur la vidéo (fil, « Annuler une consigne », retouches). Relue au
    // retour de l'appel : supprimée définitivement entre-temps, rien n'est écrit.
    const fraiche = video ? await depots().videos.obtenir(video.id) : null;
    if (fraiche) {
      const actuelles = (fraiche.entrees ?? {}) as Record<string, unknown>;
      await depots().videos.modifier(fraiche.id, { entrees: { ...actuelles, facecam: apres.facecam, facecamMonteur: apres.facecamMonteur } });
    }
    // Lot I : les passages partent aussi à la chaîne (les effets spéciaux en sont tirés). Lot G : les entrées posées
    // par le monteur suivent la chaîne (version finie, retouches suivantes).
    return { cartes: cartesDesPassages(resultat.etat.facecam.passages as PassageMonteur[]), passages: resultat.etat.facecam.passages, entrees: { facecam: apres.facecam, facecamMonteur: apres.facecamMonteur } };
  },

  decor: (c, travailId) => async ({ mots, dureeUtileSec, imageCle, fenetre, priseCle, bandeX }) => {
    const { passeDecorFacecam } = await import("./decor-ia");
    const { passagesDecorAligneur } = await import("./decor-passages");
    // Lot G : extraire / reposer / mesurer un passage par le studio-aligneur (route `/image`). Sans passe image ou sans
    // fenêtre, rien ne part : « Décor non réussi », aucun crédit dépensé.
    const passages =
      imageCle && fenetre && priseCle
        ? passagesDecorAligneur({ videoId: c.videoId, travailId, imageCle, priseCle, fenetre, bandeX: bandeX ?? 0 })
        : { extrairePassage: async () => null, deposerPassage: async () => null, mesurer: async () => null };
    const r = await passeDecorFacecam({
      videoId: c.videoId,
      travailId,
      dureeUtileSec,
      mots,
      lireImageReference: async (cle) => {
        const image = await imageBase64(cle);
        return image ? { nom: cle.split("/").pop() ?? "decor.jpg", type: image.type, octets: new Uint8Array(Buffer.from(image.base64, "base64")) } : null;
      },
      ...passages,
    });
    if (!r) return null;
    return { applique: r.statut === "applique", message: r.message, ...(r.statut === "applique" ? { plan: r.plan as unknown as Record<string, unknown> } : {}) };
  },

  // Lot K : effets réalistes par IA (Higgsfield gardé par la confirmation de la version ; double par défaut).
  effetsRealistes: (c, travailId) => async ({ effets, imageCle, priseCle, fenetre, bandeX, decorApplique }) => {
    const { passeEffetsRealistesFacecam } = await import("./effet-realiste-ia");
    return passeEffetsRealistesFacecam({ videoId: c.videoId, travailId, effets, priseCle, decorApplique, ...(imageCle ? { imageCle } : {}), ...(fenetre ? { fenetre } : {}), ...(bandeX !== undefined ? { bandeX } : {}) });
  },

  // Lot I : vignette de la piste montée décodée en RVB (petite) par FFmpeg s'il est installé ; sinon null (repli
  // `luminanceVisage` : le conteneur de l'application n'embarque pas FFmpeg aujourd'hui).
  lireImageRvb: async (cle) => imageRvb(cle),
  // Lot G : relecture CIBLÉE (images extraites de la vidéo finie), UN appel, 1 correction convertie en entrées.
  relecture: (c, travailId) => async ({ images, entrees, deuxPasses }) => {
    // D-15 : en deux passes, « aucune image » est dit (les mesures se font quand même).
    if (c.plafondClaudeAtteint || (await aucuneImagePourClaude())) return deuxPasses ? { defauts: [], sansImage: true } : null;
    const lues = (await Promise.all(images.map(async (i) => {
      const image = await imageBase64(i.cle);
      // La marque de masquage suit l'image quand elle est là ; elle n'est jamais posée ici.
      return image ? { elementId: i.elementId, legende: i.legende, nom: i.nom ?? "", ...image, ...("masquee" in i && i.masquee === true ? { masquee: true } : {}) } : null;
    }))).filter((x): x is NonNullable<typeof x> => !!x);
    if (!lues.length) return null;
    const { relireImagesControle, relireImagesDeuxPasses, motsDeLaPrise } = await import("./monteur-facecam");
    const { lireEntreesFacecam } = await import("@/domaine/facecam");
    if (deuxPasses) {
      const recu = await relireImagesDeuxPasses(c.videoId, lireEntreesFacecam(entrees).passages, lues, { passe: deuxPasses.passe, depuis: await debutDuTravail(travailId), ...(c.origine ? { origine: c.origine } : {}) });
      return recu ? { defauts: [], ...recu } : null;
    }
    const { lireReglagesMonteur } = await import("@/moteurs/montage-facecam/monteur");
    const { appliquerRelecture } = await import("@/moteurs/montage-facecam/relecture");
    const { nouvelId } = await import("@/lib/ids");
    const sortie = await relireImagesControle(c.videoId, { facecam: lireEntreesFacecam(entrees), reglages: lireReglagesMonteur(entrees) }, lues, { depuis: await debutDuTravail(travailId), ...(c.origine ? { origine: c.origine } : {}) });
    const r = appliquerRelecture(entrees, sortie, { ...(await motsDeLaPrise(entrees)), nouvelId });
    if (r.defauts.length) console.warn(`[facecam] relecture de ${c.videoId} : ${r.defauts.map((d) => d.defaut).join(", ")}${r.correction ? ` — ${r.correction}` : ""}`);
    return r;
  },

  relire: async (c, contexte) => {
    if (!contexte?.vignetteCle || c.plafondClaudeAtteint || (await aucuneImagePourClaude())) return;
    const image = await imageBase64(contexte.vignetteCle);
    if (!image) return;
    // Lot I : une image au milieu de chaque effet spécial (le visage ne doit jamais être caché).
    const effets: { elementId: string; legende: string; type: "image/jpeg" | "image/png"; base64: string }[] = [];
    for (const x of contexte.imagesEffets ?? []) {
      const img = await imageBase64(x.cle);
      if (img) effets.push({ elementId: x.elementId, legende: x.legende, ...img });
    }
    const { relireImagesControle } = await import("./monteur-facecam");
    const { lireEntreesFacecam } = await import("@/domaine/facecam");
    const { lireReglagesMonteur } = await import("@/moteurs/montage-facecam/monteur");
    const video = await depots().videos.obtenir(c.videoId);
    const entrees = (video?.entrees ?? c.entrees ?? {}) as Record<string, unknown>;
    const r = await relireImagesControle(c.videoId, { facecam: lireEntreesFacecam(entrees), reglages: lireReglagesMonteur(entrees) }, [{ elementId: null, legende: "Vignette de la vidéo finie", ...image }, ...effets], { depuis: await debutDuTravail(contexte.travailId), ...(c.origine ? { origine: c.origine } : {}) });
    if (r && !r.ok && r.defauts.length) console.warn(`[facecam] relecture de ${c.videoId} : ${r.defauts.map((d) => d.defaut).join(", ")}`);
  },
});

/**
 * Mémoire des cartes animées déjà servies par le face caméra : les modèles posés dans les 5 dernières vidéos terminées
 * (hors la vidéo en cours), la plus récente d'abord, un seul travail par vidéo (le plus récent) ; et le modèle qui a
 * ouvert la dernière. Même méthode que l'historique du réalisateur v4. Une lecture qui échoue remonte (GV-FIN-01) : la
 * chaîne la rattrape, ce n'est pas cette fonction qui l'avale. Le résultat doit être GARDÉ dans l'état du travail : une étape rejouée refait le même choix.
 */
export async function memoireCartesFacecam(videoIdEnCours?: string): Promise<{ dejaServis: string[]; ouverturePrecedente?: string }> {
  try {
    const { ID_MOTEUR_FACECAM } = await import("@/moteurs/montage-facecam");
    const versions = await depots().versions.lister((v) => v.statut === "prete" && v.commande?.moteurId === ID_MOTEUR_FACECAM && v.videoId !== videoIdEnCours);
    const vus = new Set<string>();
    const videos = [...versions]
      .sort((a, b) => (b.creeLe ?? "").localeCompare(a.creeLe ?? ""))
      .filter((v) => (vus.has(v.videoId) ? false : (vus.add(v.videoId), true)))
      .slice(0, 5)
      .map((v) => {
        const vues = (v.projetMontage as { cartesAuto?: { modele?: unknown; etat?: unknown; debutSec?: unknown }[] } | undefined)?.cartesAuto;
        return (Array.isArray(vues) ? vues : [])
          .filter((x) => x.etat === "posee" && typeof x.modele === "string" && typeof x.debutSec === "number")
          .sort((a, b) => (a.debutSec as number) - (b.debutSec as number))
          .map((x) => x.modele as string);
      });
    const ouverture = videos.find((m) => m.length)?.[0];
    return { dejaServis: videos.flat().slice(0, 40), ...(ouverture ? { ouverturePrecedente: ouverture } : {}) };
  } catch (e) {
    console.warn("[studio] mémoire des cartes face caméra illisible :", e instanceof Error ? e.message : e);
    // GV-FIN-01 : on laisse remonter l'erreur (la chaîne la rattrape) pour qu'une lecture en panne ne fige aucune mémoire.
    throw e;
  }
}

// GV-MD-05b : la chaîne lit cet historique une fois au premier habillage et le fige dans l'état du travail.
/** Réseau de la vidéo (variété commune) ; vidéo absente, sans réseau ou illisible : aucun réseau, ne lève jamais. */
async function reseauDeLaVideo(videoId: string): Promise<string[]> {
  try { const video = await depots().videos.obtenir(videoId); return video?.reseau ? [video.reseau] : []; } catch { return []; }
}
// Ordre : la mémoire propre D'ABORD ; si elle lève, l'erreur remonte telle quelle (GV-FIN-01).
brancherServicesFacecam({ memoireCartes: async (c) => memoireCartesCommune({ memoire: await memoireCartesFacecam(c.videoId), reseaux: await reseauDeLaVideo(c.videoId), videoIdEnCours: c.videoId, lire: lireVarieteCommune }) });

// A-10a : Claude et l'historique des animations ; ne servent que si la commande porte la marque.
brancherServicesFacecam({ animation: (c, travailId) => (c.entrees as { facecamAnimation?: unknown } | undefined)?.facecamAnimation ? servicesAnimationFacecam(c, travailId) : undefined });
