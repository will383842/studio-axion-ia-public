/**
 * C-07 : la planche « avant / après » d'une vidéo face caméra, calculée À LA DEMANDE (jamais dans la fabrication : elle
 * ne retient aucune vidéo). Le travail part sur la route `image` avec les MÊMES paramètres que la passe de la version.
 * Un seul calcul par version et par jeu de réglages : rappeler ne refait rien. La prise n'est jamais écrite.
 * Le journal dit la vidéo, la durée et le nombre d'images : jamais une clé ni une adresse.
 */
import "server-only";
import { createHash } from "node:crypto";
import { lireReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { bandeDesPlans, dimensionsSource, priseDe } from "@/moteurs/montage-facecam/chaine";
import { bandeAvecDeclinaisons } from "@/moteurs/montage-facecam/declinaisons";
import { facecamAvecGardes } from "@/moteurs/montage-facecam/gardes-visage";
import { intensiteLutCommande, RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { facecamAvecPeauCible } from "@/moteurs/montage-facecam/peau-cible";
import { lireReprise } from "@/moteurs/montage-facecam/retouche";
import { prefixeFacecam } from "@/domaine/dossiers-video";
import { lireEntreesFacecam } from "@/domaine/facecam";
import { STYLE_NEUTRE, styleDeLaCommande } from "@/domaine/facecam-style";
import { parametresCadence } from "@/domaine/facecam-style/sortie";
import { estVideoImportee } from "@/domaine/import-video-externe";
import { lumiereStableDeLaCommande } from "@/domaine/lumiere-stable";
import { cleTravailPlanche, type ImagePlanche, type VuePlanche } from "@/domaine/planche-visage";
import { dentsDeLaCommande, parametresRetouche, type NiveauRetouche } from "@/domaine/retouche-visage";
import type { Id } from "@/domaine/types";
import { fournisseurFacecam } from "@/fournisseurs/facecam";
import type { DemandeFacecam, FournisseurFacecam } from "@/fournisseurs/facecam/client";
import { depots, ErreurStudio, fournisseur, journaliser } from "./_commun";
import { exigerSession } from "./auth";
import { capaciteDisponible } from "./capacites-conteneurs";
import { exigerPrise } from "./garde-prise-facecam";
import { lireReglageFacecam } from "./reglages-facecam";
import { ecrireStyle, lireStyleCourant } from "./style-facecam";
import { lireDefautsDosage } from "./dosage-motion-defauts";

export type { VuePlanche };

const NIVEAUX: readonly NiveauRetouche[] = ["aucun", "naturel", "soigne"];
const MOMENTS = ["bouche-fermee", "sourire", "geste"] as const;
/** Adresses données à l'écran. */
const DUREE_ECRAN_SEC = 900;
/** Adresses données à l'aligneur. */
const DUREE_CALCUL_SEC = 3600;
/** Au-delà, compté depuis le début du CALCUL (l'attente en file ne compte pas). */
export const CALCUL_MAX_MS = 120_000;

export interface DependancesPlanche {
  facecam?: FournisseurFacecam;
  signerLecture?: (cle: string, dureeSec: number) => Promise<string>;
  signerDepot?: (cle: string, mime: string, dureeSec: number) => Promise<string>;
  maintenant?: () => number;
}

type Signataires = Required<Pick<DependancesPlanche, "signerLecture" | "signerDepot">>;

async function signataires(dep: DependancesPlanche): Promise<Signataires> {
  if (dep.signerLecture && dep.signerDepot) return { signerLecture: dep.signerLecture, signerDepot: dep.signerDepot };
  const stockage = await fournisseur("stockage");
  return {
    signerLecture: dep.signerLecture ?? ((cle, duree) => (stockage.urlLectureDuree ? stockage.urlLectureDuree(cle, duree) : stockage.urlLecture(cle))),
    signerDepot: dep.signerDepot ?? (async (cle, mime, duree) => {
      if (stockage.urlDepotDuree) return stockage.urlDepotDuree(cle, duree, mime);
      if (stockage.mode === "simulation") return "";
      throw new ErreurStudio("INDISPONIBLE", "Le stockage du studio n'est pas relié.");
    }),
  };
}

async function ouvrir(videoId: Id) {
  await exigerSession();
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  if (!video || video.corbeilleLe || estVideoImportee(video) || video.formatId !== "facecam") throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe plus.");
  const version = video.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  if (!version || version.videoId !== video.id || version.commande.formatId !== "facecam") throw new ErreurStudio("INTROUVABLE", "Aucune version de cette vidéo.");
  return { video, version };
}

const sans = (raison: Extract<VuePlanche, { etat: "sans-planche" }>["raison"]): VuePlanche => ({ etat: "sans-planche", raison });

/** Rien n'est signé hors du dossier de CETTE vidéo, quoi que dise la version ou le conteneur. */
function cleDeLaVideo(videoId: Id, cle: unknown): string {
  if (typeof cle !== "string" || !cle.startsWith(prefixeFacecam(videoId)) || cle.includes("..") || cle.includes("//")) {
    throw new ErreurStudio("REFUS", "Fichier refusé : hors du dossier de la vidéo.");
  }
  return cle;
}

const calculDepuis = new Map<string, number>();
const enCours = new Map<string, Promise<VuePlanche>>();
/** Essais ratés par jeu de réglages : « Réessayer » part sous un identifiant neuf, trois fois au plus. */
const rates = new Map<string, number>();
const REPRISES_MAX = 3;

export async function plancheVisage(videoId: Id, dep: DependancesPlanche = {}): Promise<VuePlanche> {
  const ouverte = await ouvrir(videoId);
  const cle = `${videoId}/${ouverte.version.id}`;
  // Deux appuis ensemble : une seule soumission.
  let calcul = enCours.get(cle);
  if (!calcul) {
    calcul = preparer(ouverte, dep).finally(() => enCours.delete(cle));
    enCours.set(cle, calcul);
  }
  return calcul;
}

async function preparer({ video, version }: Awaited<ReturnType<typeof ouvrir>>, dep: DependancesPlanche): Promise<VuePlanche> {
  if (version.statut !== "prete") return { etat: "preparation" };
  if ((await capaciteDisponible("image.planche")).etat !== "disponible") return sans("ancien-conteneur");
  const c = version.commande;
  try {
    await exigerPrise(video.id, c.entrees);
  } catch {
    return sans("prise-effacee");
  }
  const prise = priseDe(c);
  if (!prise) return sans("prise-effacee");
  const reprise = lireReprise(version.projetMontage as Record<string, unknown> | undefined);
  const visages = reprise?.travaux.visages?.resultat as { pisteVisageCle?: string; pointsCle?: string } | undefined;
  if (!reprise?.plans || !reprise.coupes) return sans("echec");
  if (!visages?.pisteVisageCle || !visages.pointsCle) return sans("sans-visage");

  const passe = reprise.travaux.passe?.resultat as { fichierCle?: string; bande?: { x: number; largeur: number } } | undefined;
  const etat = { travaux: reprise.travaux, plans: reprise.plans, coupes: reprise.coupes, declinaisons: reprise.declinaisons };
  const source = dimensionsSource(etat);
  const bande = passe?.bande ?? bandeAvecDeclinaisons(etat as never, source) ?? bandeDesPlans(reprise.plans, source);
  const lut = c.styles.lut && c.styles.lut.id !== "aucune" ? c.medias?.[c.styles.lut.id] : undefined;
  const look = (c.entrees as { facecamLookWill?: { peauLab?: number[]; murLab?: number[] } } | undefined)?.facecamLookWill;
  const teinte = lireReglagesMonteur(c.entrees).teinte;
  const style = styleDeLaCommande(c);
  const pisteCle = cleDeLaVideo(video.id, visages.pisteVisageCle);
  const pointsCle = cleDeLaVideo(video.id, visages.pointsCle);
  const niveauVideo = style.visage?.retouche ?? "naturel";
  // La passe faite ne vaut pour un niveau que si la retouche par niveaux était allumée.
  const passeCle = passe?.fichierCle && style.visage?.retoucheActive === true ? cleDeLaVideo(video.id, passe.fichierCle) : null;

  const signer = await signataires(dep);
  const lire = (cle: string) => signer.signerLecture(cle, DUREE_CALCUL_SEC);
  const dents = dentsDeLaCommande(c);
  const niveaux = NIVEAUX.map((nom) => ({ nom, retouche: parametresRetouche(nom), ...(dents && nom !== "aucun" ? { dents } : {}) }));
  const coupes = reprise.coupes.gardes.flatMap((g) => [g.debutSec, g.finSec]);
  const grainPct = niveauVideo === "aucun" ? 0 : RECETTE_COMPOSITION_FACECAM.realisme.grainPct;
  const grain = { pct: grainPct, taillePx: RECETTE_COMPOSITION_FACECAM.realisme.grainTaillePx };

  const passeDemande: DemandeFacecam = {
    idTravail: "",
    source: await lire(cleDeLaVideo(video.id, prise.cle)),
    depots: {},
    parametres: {
      etape: "passe",
      ...parametresCadence(reprise.cadence ?? 25),
      ...lumiereStableDeLaCommande(c),
      bande,
      image: lireEntreesFacecam(c.entrees ?? {}).image,
      points: await lire(pointsCle),
      piste: await lire(pisteCle),
      ...(lut ? { lut: { adresse: await lire(lut.cle), intensite: intensiteLutCommande(c.styles.lut) } } : {}),
      ...(look?.peauLab ? { lookWill: look } : {}),
      ...(teinte !== "neutre" ? { teinte } : {}),
    },
  };
  // Les enveloppes de la passe (C-05, C-03) s'appliquent à la planche : on lit ce qu'elles auraient envoyé.
  const facecam = dep.facecam ?? fournisseurFacecam({ reel: true });
  let envoyee = passeDemande;
  const capable = async (nom: string) => (await capaciteDisponible(nom)).etat === "disponible";
  const temoin: FournisseurFacecam = { ...facecam, soumettre: async (_route, demande) => ((envoyee = demande), { statut: "en_file" }) };
  await facecamAvecPeauCible(
    facecamAvecGardes(temoin, async () => (await lireReglageFacecam("facecam.gardesVisage")) === true && (await capable("image.gardes-visage"))),
    style.visage?.peauCible ?? null,
    () => capable("image.peau-cible"),
  ).soumettre("image", passeDemande);

  // Les adresses signées changent à chaque appel : l'empreinte porte sur les clés et les réglages.
  const { points: _points, piste: _piste, lut: lutEnvoyee, ...reglages } = envoyee.parametres!;
  void _points;
  void _piste;
  const empreinte = createHash("sha256")
    .update(JSON.stringify([reglages, (lutEnvoyee as { intensite?: number } | undefined)?.intensite, lut?.cle, prise.cle, pisteCle, pointsCle, passeCle, niveaux, niveauVideo, coupes, grain]))
    .digest("hex")
    .slice(0, 24);
  const reprises = rates.get(empreinte) ?? 0;
  const idTravail = cleTravailPlanche({ videoId: video.id, versionId: version.id, empreinte: reprises ? `${empreinte}-${reprises}` : empreinte });
  const rate = (raison: "echec" | "trop-long") => {
    rates.set(empreinte, Math.min(reprises + 1, REPRISES_MAX));
    return sans(raison);
  };
  const dossier = `${prefixeFacecam(video.id)}${version.id}/planche/${empreinte}/`;

  let e = await facecam.suivre("image", idTravail);
  if (e.statut === "echec" && e.erreur.travailInconnu) {
    const noms = [...NIVEAUX.flatMap((n) => MOMENTS.map((m) => `${m}-${n}`)), "grain-avec", "grain-sans"];
    const cles = Object.fromEntries(noms.map((nom) => [nom, `${dossier}${nom}.jpg`]));
    const depotsSignes = Object.fromEntries(await Promise.all(noms.map(async (nom) => [nom, await signer.signerDepot(cles[nom], "image/jpeg", DUREE_CALCUL_SEC)] as const)));
    calculDepuis.delete(idTravail);
    e = await facecam.soumettre("image", {
      ...envoyee,
      idTravail,
      depots: depotsSignes,
      parametres: {
        ...envoyee.parametres,
        etape: "planche",
        niveaux,
        coupes,
        grain,
        ...(passeCle ? { rendu: { niveau: niveauVideo, source: await lire(passeCle) } } : {}),
        cles,
      },
    });
  }

  const maintenant = dep.maintenant ?? Date.now;
  if (e.statut === "en_file") return { etat: "preparation" };
  if (e.statut === "en_cours") {
    const debut = calculDepuis.get(idTravail) ?? maintenant();
    calculDepuis.set(idTravail, debut);
    if (maintenant() - debut <= CALCUL_MAX_MS) return { etat: "preparation" };
    await facecam.annuler?.("image", idTravail);
    return rate("trop-long");
  }
  calculDepuis.delete(idTravail);
  if (e.statut === "echec") return e.erreur.injoignable ? { etat: "preparation" } : rate("echec");

  const resultat = e.resultat as unknown as { images?: ImagePlanche[]; grain?: { avec: string; sans: string } | null };
  const images = resultat.images ?? [];
  if (!images.length) return sans("sans-visage");
  const ecran = (cle: string) => signer.signerLecture(cleDeLaVideo(video.id, cle), DUREE_ECRAN_SEC);
  const vues = await Promise.all(images.map(async ({ cle, ...image }) => ({ ...image, url: await ecran(cle) })));
  const grains = resultat.grain ? { avec: await ecran(resultat.grain.avec), sans: await ecran(resultat.grain.sans) } : null;
  await journaliser("facecam", `Planche avant / après de la vidéo ${video.id} : ${images.length} images`, { type: "video", id: video.id }).catch(() => undefined);
  return { etat: "prete", images: vues, grain: grains, niveau: niveauVideo };
}

/**
 * « Garder ce style pour mes vidéos » : le niveau part dans « Mon style », la vidéo ouverte ne change pas.
 * `numeroLu` : le style affiché à l'écran ; absent, celui d'à l'instant.
 */
export async function garderNiveauVisage(videoId: Id, niveau: NiveauRetouche, numeroLu?: number): Promise<{ numero: number }> {
  await ouvrir(videoId);
  if (!NIVEAUX.includes(niveau)) throw new ErreurStudio("REGLAGES_INVALIDES", "Ce niveau n'existe pas.");
  const courant = await lireStyleCourant();
  const nouveau = structuredClone(courant);
  // Premier enregistrement : un style enregistré passe devant les défauts du studio, ils y sont donc recopiés.
  if (courant.numero === STYLE_NEUTRE.numero) {
    nouveau.animation.niveauParDefaut = (await lireDefautsDosage()).facecam;
    const volume = await lireReglageFacecam<unknown>("facecam.bruitagesVolume");
    if (typeof volume === "number" && volume >= -6 && volume <= 6) nouveau.bruitages.volume = volume;
  }
  nouveau.visage.retouche = niveau;
  nouveau.visage.retoucheActive = true;
  const ecrit = await ecrireStyle(nouveau, numeroLu ?? courant.numero);
  return { numero: ecrit.numero };
}
