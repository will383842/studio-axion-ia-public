/**
 * DÉPENDANCES RÉELLES de la chaîne vidéo face caméra (plan facecam v4, lot B) : `studio-aligneur`, adresses signées
 * R2 du stockage, lecture des json.gz, glossaire maison.
 *
 * Le réel ne se prend que s'il est DEMANDÉ par la commande (`entrees.facecamAligneurReel === true`, recopié par le
 * service depuis un réglage caché au moment de construire la commande, donc figé pour le travail) ET que
 * `STUDIO_ALIGNEUR_URL` existe. Sinon : `null`, le moteur garde son squelette (et refuse le lancement réel).
 * Aucune variable d'environnement nouvelle. L'habillage (lot C) n'est branché que si `studio-rendu` est réel
 * (`STUDIO_RENDU_URL`) : sinon la piste montée est livrée telle quelle.
 */
import { REFERENCE_CAPTURE } from "@/briques/motion/expliquer";
import { styleDeLaCommande } from "@/domaine/facecam-style";
import type { CommandeFabrication } from "@/domaine/types";
import { resoudreFournisseur } from "@/fournisseurs";
import { fournisseurFacecam, type FournisseurFacecam, type RouteFacecam } from "@/fournisseurs/facecam";
import { delaiSansNouvelleMs } from "@/fournisseurs/rendu/garde";
import { obtenirServiceRendu, renduSimule } from "@/fournisseurs/rendu/client";
import type { OutilsMontage } from "@/briques/composition/montage";
import type { MemoireCartesAuto } from "@/briques/habillage-facecam";
import { alignementFacecam, type ServicesCalage } from "./alignement-modele";
import { facecamAvecBilanImage } from "./bilan-image";
import { facecamAvecCasLimites, versionCompleteDemandee } from "./cas-limites";
import type { DependancesChaine } from "./chaine";
import { facecamAvecGardes } from "./gardes-visage";
import { GLOSSAIRE_FACECAM } from "./glossaire";
import { recetteFacecam, RECETTE_COMPOSITION_FACECAM } from "./habillage";
import { facecamAvecPeauCible } from "./peau-cible";
import { CAPACITE_DU_PROFIL, facecamAvecProfilSon } from "./profil-son";
import { lireReglagesCoupesSon } from "./reglages-coupes-son";
import { facecamAvecSonLeger } from "./son-leger";
import { facecamAvecVosMots } from "./vos-mots-fournisseur";

const DUREE_LECTURE_SEC = 24 * 3600;
const DUREE_DEPOT_SEC = 6 * 3600;

/**
 * Raccords du lot E : ce que les SERVICES branchent sur la chaîne (le moteur est pur et n'importe jamais un service).
 * Posés une fois au chargement de `services/facecam-branchements.ts` ; absents (tests, simulation) : rien ne change.
 */
export interface ServicesFacecam {
  /** B-04 : choix du modèle de calage (réglages `coupes.aligneur` et `facecam.unifie`). Absent : calage d'aujourd'hui. */
  calage?: ServicesCalage;
  /** C-05 : gardes du visage (`facecam.gardesVisage`, éteint par défaut, ET conteneur capable). Absent : comme avant. */
  gardesVisage?: () => Promise<boolean>;
  /** C-03, B-13 : « le conteneur sait-il faire ? ». Absent : la peau visée et le profil de son ne partent pas. */
  capacite?: (nom: string) => Promise<boolean>;
  /** X1-01 : mot qui grossit (`sousTitres.poidsVariable.facecam`, éteint par défaut). Absent : comme avant. */
  poidsVariable?: () => Promise<boolean>;
  /** A-11c : recalcul des coupes d'une vidéo déjà montée (`facecam.recalculCoupes`, éteint par défaut). */
  recalculCoupes?: () => Promise<boolean>;
  /** A-13 : un seul contrôle de fin (`facecam.controleCommun`, éteint par défaut). Absent : comme avant. */
  controleCommun?: () => Promise<boolean>;
  /** B-06 : une mise en texte ratée arrête le montage (`facecam.arretClair`, éteint par défaut). Absent : comme avant. */
  arretClair?: () => Promise<boolean>;
  /** X-36 : vos mots pour la transcription, le plus récent d'abord (`facecam.vosMots`, éteint par défaut : aucun). */
  vosMots?: () => Promise<string[]>;
  /** B-12 : relecture des reprises (un appel Claude) ; ne sert que si le style de la commande l'allume. */
  relireReprises?: (c: CommandeFabrication, travailId?: string) => DependancesChaine["relireReprises"];
  /** C-13 : avis sur la prise (`facecam.avisPrise`, éteint par défaut). */
  avisPrise?: (c: CommandeFabrication) => DependancesChaine["avisPrise"];
  /** X-27 : cas limites (`facecam.casLimites`, éteint par défaut, ET conteneur capable). Absent : comme avant. */
  casLimites?: () => Promise<boolean>;
  /** C-08a : échelle de la passe image (`facecam.hauteurUtile`, éteint par défaut). Lu par la chaîne. */
  hauteurUtile?: () => Promise<boolean>;
  /** Agent monteur (lot D, `monteurPourFabrication`). `travailId` (lot G) : le plafond du monteur court depuis son début. */
  monteur?: (c: CommandeFabrication, travailId?: string) => DependancesChaine["monteur"];
  /** Décor IA (lot E1, `passeDecorFacecam`) ; appelé seulement si la commande l'a demandé. */
  decor?: (c: CommandeFabrication, travailId: string) => DependancesChaine["decor"];
  /** Relecture Claude des images de contrôle (lot D, `relireImagesControle`), à la fin de la chaîne. */
  relire?: (c: CommandeFabrication, contexte?: ContexteRelecture) => Promise<void>;
  /** Mission H : multicaméra (brique commune, `passeMulticameraFacecam`) ; rend `null` quand l'option est coupée. */
  multicamera?: (c: CommandeFabrication, travailId: string) => DependancesChaine["multicamera"];
  /** Lot R2 : option « plan de scènes » (réglage `planScenes.facecam`, éteint par défaut) ; rend les options si allumé, sinon rien. */
  planScenes?: DependancesChaine["planScenes"];
  /** Lot I : image de contrôle (JPEG sur R2) décodée en RVB pour la lumière de l'objet 3D ; null : repli. */
  lireImageRvb?: DependancesChaine["lireImageRvb"];
  /** Lot G : relecture CIBLÉE de la vidéo finie (images extraites, 1 appel, 1 correction convertie en entrées). */
  relecture?: (c: CommandeFabrication, travailId: string) => DependancesChaine["relire"];
  /** Lot K : effets réalistes par IA (`passeEffetsRealistesFacecam`) : jamais sans confirmation valide de la version. */
  effetsRealistes?: (c: CommandeFabrication, travailId: string) => DependancesChaine["effetsRealistes"];
  /** GV-MD-05b : historique des cartes des 5 dernières vidéos (lecture de la base seulement), lu une fois au premier habillage. */
  memoireCartes?: (c: CommandeFabrication) => Promise<MemoireCartesAuto>;
  /** A-10a : Claude (rôle réalisateur) et l'historique des animations. */
  animation?: (c: CommandeFabrication, travailId?: string) => DependancesChaine["animation"];
  /** X-23 : captures de la vidéo (D-13 ; réglage éteint : aucune). */
  captures?: (c: CommandeFabrication) => NonNullable<ReturnType<NonNullable<DependancesChaine["captures"]>>>;
}

/** Ce que la relecture Claude reçoit à la fin de la chaîne (Lot I : une image au milieu de chaque effet). */
export interface ContexteRelecture {
  /** Vérif V4 : le travail relu (le plafond du monteur par version court depuis son début, pas depuis l'appel). */
  travailId?: string;
  vignetteCle?: string;
  fichierCle?: string;
  imagesEffets?: { elementId: string; cle: string; legende: string }[];
}

const cleServices = Symbol.for("studio-axion-ia.facecam-services");
type AvecServices = typeof globalThis & { [cleServices]?: ServicesFacecam };

export function brancherServicesFacecam(s: ServicesFacecam): void {
  (globalThis as AvecServices)[cleServices] = { ...((globalThis as AvecServices)[cleServices] ?? {}), ...s };
}

export function servicesFacecam(): ServicesFacecam {
  return (globalThis as AvecServices)[cleServices] ?? {};
}

/** Outils de `studio-rendu` pour l'habillage (cartes + composition finale), seulement quand le rendu est RÉEL. */
export function outilsHabillage(env: Record<string, string | undefined> = process.env, recette = RECETTE_COMPOSITION_FACECAM): OutilsMontage | undefined {
  if (renduSimule(env)) return undefined;
  const stockage = resoudreFournisseur("stockage");
  return {
    rendu: () => obtenirServiceRendu(env),
    recette,
    async signer(lectures, depots) {
      const sortie = { lectures: {} as Record<string, string>, depots: {} as Record<string, string> };
      for (const [nom, cle] of Object.entries(lectures)) sortie.lectures[nom] = stockage.urlLectureDuree ? await stockage.urlLectureDuree(cle, DUREE_LECTURE_SEC) : await stockage.urlLecture(cle);
      for (const d of depots) {
        if (!stockage.urlDepotDuree) throw new Error("Stockage sans dépôt signé : l'habillage face caméra exige R2.");
        sortie.depots[d.cle] = await stockage.urlDepotDuree(d.cle, DUREE_DEPOT_SEC, d.mime);
      }
      return sortie;
    },
    cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
    // GV2-23 : la composition finale se protège seule (relance sous un autre identifiant, puis échec clair).
    garde: { delaiMs: delaiSansNouvelleMs(env) },
  };
}


/**
 * X-23 : les propriétés d'une carte ne portent que `capture:<id>`. L'adresse est posée à CHAQUE envoi (nouvel essai
 * compris) et jamais gardée ; capture introuvable ou lecture en panne : `src` vide, le rendu refuse, la carte est retirée.
 */
export function avecCaptures(outils: OutilsMontage, captures: () => Promise<{ id: string; cle: string }[]>, urlLecture: (cle: string) => Promise<string>): OutilsMontage {
  return {
    ...outils,
    rendu: () => {
      const service = outils.rendu();
      return {
        etat: (id) => service.etat(id),
        soumettre: async (demande) => {
          const proprietes = (demande.parametres as { proprietes?: { src?: unknown } } | undefined)?.proprietes;
          const src = proprietes?.src;
          if (typeof src !== "string" || !src.startsWith(REFERENCE_CAPTURE)) return service.soumettre(demande);
          const id = src.slice(REFERENCE_CAPTURE.length);
          const adresse = await captures()
            .then((liste) => liste.find((c) => c.id === id))
            .then((c) => (c ? urlLecture(c.cle) : ""))
            .catch(() => "");
          return service.soumettre({ ...demande, parametres: { ...demande.parametres, proprietes: { ...proprietes, src: adresse } } });
        },
      };
    },
  };
}

/** Le service a-t-il demandé le vrai `studio-aligneur` pour cette commande ? */
export function aligneurReelDemande(c: Pick<CommandeFabrication, "entrees">): boolean {
  return (c.entrees as { facecamAligneurReel?: unknown } | undefined)?.facecamAligneurReel === true;
}

/**
 * Le fournisseur face caméra et ses enveloppes (C-05, C-03, B-13, B-11a). Chacune rend la demande telle quelle quand
 * son réglage est éteint, son service absent ou le conteneur incapable.
 */
function fournisseurEnveloppe(base: FournisseurFacecam, commande: CommandeFabrication, services: ServicesFacecam, urlDepot: DependancesChaine["urlDepot"]): FournisseurFacecam {
  const style = styleDeLaCommande(commande);
  const { coupes, son } = lireReglagesCoupesSon(style);
  const { capacite } = services;
  let f = services.vosMots ? facecamAvecVosMots(base, services.vosMots) : base;
  if (services.gardesVisage) f = facecamAvecGardes(f, services.gardesVisage);
  if (capacite) {
    f = facecamAvecPeauCible(f, style.visage?.peauCible ?? null, () => capacite("image.peau-cible"));
    f = facecamAvecProfilSon(f, son.profilSon === "actuel" ? null : son.profilSon, (p) => capacite(CAPACITE_DU_PROFIL[p]));
  }
  f = facecamAvecSonLeger(f, { allume: coupes.niveauxDeConfiance, urlDepot });
  // X-07a : les enveloppes ne relaient pas toutes `annuler`, il est reposé ici.
  const { annuler } = base as FournisseurFacecam & { annuler?: (route: RouteFacecam, idTravail: string) => Promise<void> };
  return f === base || !annuler ? f : Object.assign({ ...f }, { annuler: annuler.bind(base) });
}

/**
 * X-27, enveloppe EXTÉRIEURE : les deux passes et les visages la traversent. Durée de la prise inconnue : aucun budget de
 * retouche. Service absent ou réglage éteint : la demande part telle quelle.
 */
function fournisseurCasLimites(f: FournisseurFacecam, commande: CommandeFabrication, allume: ServicesFacecam["casLimites"]): FournisseurFacecam {
  if (!allume) return f;
  const dureeSec = (commande.prises?.find((p) => p.partie === "version") ?? commande.prises?.[0])?.dureeSec;
  return facecamAvecCasLimites(f, { allume, versionComplete: versionCompleteDemandee(commande), dureePriseSec: dureeSec ?? 0, ...(dureeSec ? {} : { budgetParMinute: null }) });
}

export function dependancesChaineParDefaut(c: Pick<CommandeFabrication, "entrees"> & Partial<CommandeFabrication>, env: Record<string, string | undefined> = process.env, travailId = ""): DependancesChaine | null {
  if (!aligneurReelDemande(c)) return null;
  const facecam = fournisseurFacecam({ reel: true }, env);
  if (facecam.mode !== "reel") return null;
  const services = servicesFacecam();
  const commande = c as CommandeFabrication;
  const habillage = outilsHabillage(env, recetteFacecam(commande));
  const monteur = services.monteur?.(commande, travailId);
  const relire = services.relecture?.(commande, travailId);
  const relireReprises = services.relireReprises?.(commande, travailId);
  const avisPrise = services.avisPrise?.(commande);
  const decor = (c.entrees as { facecamDecorIa?: unknown } | undefined)?.facecamDecorIa === true ? services.decor?.(commande, travailId) : undefined;
  const effetsRealistes = services.effetsRealistes?.(commande, travailId); // Lot K
  // Mission H : multicaméra, seulement si l'habillage est réel (la passe rend `null` quand l'option est coupée).
  const multicamera = habillage ? services.multicamera?.(commande, travailId) : undefined;
  const planScenes = habillage ? services.planScenes : undefined;
  const stockage = resoudreFournisseur("stockage");
  const urlLecture = async (cle: string) => (stockage.urlLectureDuree ? stockage.urlLectureDuree(cle, DUREE_LECTURE_SEC) : stockage.urlLecture(cle));
  const urlDepot: DependancesChaine["urlDepot"] = async (cle, mime) => {
    if (!stockage.urlDepotDuree) throw new Error("Stockage sans dépôt signé : le face caméra réel exige R2.");
    return stockage.urlDepotDuree(cle, DUREE_DEPOT_SEC, mime);
  };
  const captures = services.captures ? () => services.captures!(commande) : undefined;
  const animation = habillage ? services.animation?.(commande, travailId) : undefined;
  return {
    ...(animation ? { animation } : {}),
    // C-17 : mesures de l'image demandées au cadrage (`facecam.bilanImage`, éteint). Tout doute : demandes inchangées.
    facecam: fournisseurCasLimites(
      facecamAvecBilanImage(
        fournisseurEnveloppe(facecam, commande, services, urlDepot),
        async () => (await import("@/services/reglages-facecam")).lireReglageFacecam<boolean>("facecam.bilanImage"),
        async () => (await (await import("@/services/capacites-conteneurs")).capaciteDisponible("image.bilan")).etat === "disponible",
        commande.styles?.styleVerrouille?.visage.peauCible ?? null,
      ),
      commande,
      services.casLimites,
    ),
    ...(captures ? { captures } : {}),
    ...(services.poidsVariable ? { poidsVariable: services.poidsVariable } : {}),
    ...(services.recalculCoupes ? { recalculCoupes: services.recalculCoupes } : {}),
    ...(services.controleCommun ? { controleCommun: services.controleCommun } : {}),
    ...(services.arretClair ? { arretClair: services.arretClair } : {}),
    ...(services.hauteurUtile ? { hauteurUtile: services.hauteurUtile } : {}),
    urlLecture,
    urlDepot,
    lireJsonGz: async (cle) => {
      const r = await fetch(await urlLecture(cle), { signal: AbortSignal.timeout(60_000) });
      if (!r.ok) return null;
      const { gunzipSync } = await import("node:zlib");
      return JSON.parse(gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf-8"));
    },
    glossaire: GLOSSAIRE_FACECAM,
    // Calage du texte validé sur le son monté : l'aligneur existant, même conteneur (`/alignements`).
    alignement: alignementFacecam(resoudreFournisseur("alignement", "studio-aligneur"), commande, services.calage),
    ecrireJsonGz: async (cle, donnees) => {
      if (!stockage.urlDepotDuree) return;
      const { gzipSync } = await import("node:zlib");
      const corps = gzipSync(Buffer.from(JSON.stringify(donnees), "utf-8"));
      const r = await fetch(await stockage.urlDepotDuree(cle, DUREE_DEPOT_SEC, "application/gzip"), { method: "PUT", body: corps, headers: { "content-type": "application/gzip" }, signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error(`Dépôt refusé (${r.status}).`);
    },
    // Raccords du lot E (facultatifs) : agent monteur, Décor IA, habillage dans studio-rendu.
    ...(monteur ? { monteur } : {}),
    ...(relire ? { relire } : {}),
    ...(relireReprises ? { relireReprises } : {}),
    ...(avisPrise ? { avisPrise } : {}),
    ...(decor ? { decor } : {}),
    ...(effetsRealistes ? { effetsRealistes } : {}),
    ...(habillage ? { habillage: captures ? avecCaptures(habillage, captures, urlLecture) : habillage } : {}),
    ...(multicamera ? { multicamera } : {}),
    ...(planScenes ? { planScenes } : {}),
    ...(habillage && services.memoireCartes ? { memoireCartes: () => services.memoireCartes!(commande) } : {}),
    ...(services.lireImageRvb ? { lireImageRvb: services.lireImageRvb } : {}), // Lot I
  };
}
