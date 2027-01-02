/**
 * Style verrouillé du face caméra : lecture, écriture et figement dans une commande. Valeur enregistrée sous
 * `facecam.styleVerrouille` : `{ courant, historique }` (versions remplacées, la plus récente d'abord).
 */
import "server-only";
import { declinaisonsDemandees, formatsDemandes, lireFormatsFacecam } from "@/briques/formats-facecam/ratios";
import { ambianceDeLut } from "@/domaine/ambiance-image";
import { schemaStyleVerrouille, STYLE_NEUTRE, type OrigineStyle, type StyleVerrouille } from "@/domaine/facecam-style";
import { appliquerReglages, champsOuverts, CRANS_VOLUME, lireReglages, phraseReglages, seulement, type CleReglage, type GesteStyle, type ReglagesEcran } from "@/domaine/reglages-facecam-ecran";
import type { Video } from "@/domaine/types";
import { capaciteDisponible, capacitesDisponibles } from "./capacites-conteneurs";
import { ErreurStudio, journaliser, sousVerrou } from "./_commun";
import { lireDefautsDosage } from "./dosage-motion-defauts";
import { lireReglageFacecam, ecrireReglageFacecam } from "./reglages-facecam";

const CLE = "facecam.styleVerrouille";
const HISTORIQUE_MAX = 50;

/**
 * Réglage absent : le neutre. Style courant illisible : le neutre aussi, mais la valeur brute et l'historique sont
 * gardés pour la prochaine écriture.
 */
async function lireEnregistre(): Promise<{ courant: StyleVerrouille; historique: unknown[]; aGarder: unknown[]; dates?: Record<string, string> }> {
  const brut = await lireReglageFacecam<unknown>(CLE);
  const objet = brut && typeof brut === "object" ? (brut as { courant?: unknown; historique?: unknown }) : {};
  const historique = Array.isArray(objet.historique) ? (objet.historique as unknown[]) : [];
  const courant = schemaStyleVerrouille.safeParse(objet.courant);
  const lues = (objet as { dates?: unknown }).dates;
  const dates = lues && typeof lues === "object" ? { dates: lues as Record<string, string> } : {};
  if (courant.success) return { courant: courant.data, historique, aGarder: [courant.data], ...dates };
  const neutre = structuredClone(STYLE_NEUTRE);
  if (brut === null || brut === undefined) return { courant: neutre, historique, aGarder: [neutre] };
  // Un historique qui n'est pas une liste ne se recopie pas champ à champ : la valeur entière est gardée.
  const entier = objet.historique !== undefined && !Array.isArray(objet.historique);
  return { courant: neutre, historique, aGarder: [entier ? brut : (objet.courant ?? brut)], ...dates };
}

/** Plus grand numéro lisible parmi des valeurs enregistrées, même illisibles comme styles (0 si aucun). */
function plusGrandNumero(valeurs: unknown[]): number {
  return valeurs.reduce<number>((max, v) => {
    const { numero, courant } = (v && typeof v === "object" ? v : {}) as { numero?: unknown; courant?: { numero?: unknown } };
    return [numero, courant?.numero].reduce<number>((m, n) => (Number.isSafeInteger(n) ? Math.max(m, n as number) : m), max);
  }, 0);
}

export async function lireStyleCourant(): Promise<StyleVerrouille> {
  return (await lireEnregistre()).courant;
}

/** Écrit la version suivante, si personne n'a écrit depuis que `numeroLu` a été lu. */
export async function ecrireStyle(nouveau: StyleVerrouille, numeroLu: number): Promise<StyleVerrouille> {
  return sousVerrou(async () => {
    const { courant, historique, aGarder, dates } = await lireEnregistre();
    if (courant.numero !== numeroLu) throw new ErreurStudio("STYLE_CHANGE", "Le style a changé, rechargez");
    const numero = plusGrandNumero([...aGarder, ...historique]) + 1;
    const lu = schemaStyleVerrouille.safeParse({ ...nouveau, numero });
    if (!lu.success) {
      const champs = lu.error.issues.map((i) => i.path.join(".") || "style").join(", ");
      throw new ErreurStudio("STYLE_INVALIDE", `Style refusé, valeur non permise : ${champs}.`);
    }
    // La date n'est gardée que pour l'écran unique : éteint, la valeur enregistrée est celle d'avant.
    const datees = (await lireReglageFacecam("facecam.ecranUnique")) === true ? { ...dates, [numero]: new Date().toISOString() } : dates;
    await ecrireReglageFacecam(CLE, { courant: lu.data, historique: [...aGarder, ...historique].slice(0, HISTORIQUE_MAX), ...(datees ? { dates: datees } : {}) });
    return lu.data;
  });
}

/** Les réglages simples ouverts aujourd'hui, et le style courant qui en décide. */
export async function ouvertureDesReglages(): Promise<{ courant: StyleVerrouille; ouverts: CleReglage[] }> {
  const courant = await lireStyleCourant();
  // Demandées à l'aligneur (3 s au plus, jamais d'erreur) seulement quand l'écran unique est allumé.
  const ecran = (await lireReglageFacecam("facecam.ecranUnique")) === true;
  const demandees = ["son.profils", "image.lumiere-stable", "image.planche"];
  const dites = ecran ? await capacitesDisponibles(demandees) : [];
  const capacites = demandees.map((nom, i) => [`capacite.${nom}`, dites[i]?.etat === "disponible"] as const);
  const reglages = {
    "dosageMotion.actif": await lireReglageFacecam("dosageMotion.actif"),
    "facecam.sousTitresMaison": await lireReglageFacecam("facecam.sousTitresMaison"),
    "facecam.recalculCoupes": await lireReglageFacecam("facecam.recalculCoupes"),
    "facecam.bruitages": await lireReglageFacecam("facecam.bruitages"),
    ...Object.fromEntries(capacites),
  };
  return { courant, ouverts: champsOuverts({ style: courant, reglages }) };
}

/** Le teint mesuré ne se garde que si l'aligneur sait le viser. Même règle : rien demandé, écran unique éteint. */
export async function peutGarderLeTeint(): Promise<boolean> {
  return (await lireReglageFacecam("facecam.ecranUnique")) === true && (await capaciteDisponible("image.peau-cible")).etat === "disponible";
}

/* D-20d : « mon style ». */

/** Les choix d'un style, dits avec les mots de l'écran. */
function choixEnPhrase(s: StyleVerrouille): string {
  const volume = CRANS_VOLUME.find((c) => c === s.bruitages.volume);
  const ambiance = ambianceDeLut(s.couleurs.lutId);
  const v: ReglagesEcran = {
    niveauAnimation: s.animation.niveauParDefaut,
    retouche: s.visage.retouche,
    placeSousTitres: s.sousTitres.position,
    formats: s.sortie.formats,
    rythmeCoupes: s.coupes.rythmeCoupes,
    profilSon: s.son.profilSon,
    rythmePlans: s.plans.plusieurs ? s.plans.densite : "un-seul",
    ...(ambiance && ambiance !== "avancee" ? { look: ambiance } : {}),
    cadence: s.sortie.cadence,
    lumiereStable: s.visage.stabiliserLumiere,
    montrerVisage: s.visage.demanderValidation,
    ...(s.visage.dentsActives === true ? { dents: s.visage.dents } : {}),
    ...(volume !== undefined ? { volumeBruitages: volume } : {}),
  };
  return phraseReglages(v);
}

/** Dix au plus, les plus récents d'abord ; les illisibles sont sautés. */
export async function stylesPrecedents(): Promise<{ courant: StyleVerrouille; phrase: string; precedents: { numero: number; phrase: string; le?: string }[] }> {
  const { courant, historique, dates } = await lireEnregistre();
  const lisibles = historique.flatMap((v) => {
    const lu = schemaStyleVerrouille.safeParse(v);
    return lu.success ? [lu.data] : [];
  });
  // Le n° 0 n'a rien choisi : il est décrit avec les défauts du studio, ceux que « revenir » applique.
  const precedents = await Promise.all(
    lisibles.slice(0, 10).map(async (s) => ({ numero: s.numero, phrase: choixEnPhrase(s.numero === STYLE_NEUTRE.numero ? await avecDefautsDuStudio(s) : s), ...(dates?.[s.numero] ? { le: dates[s.numero] } : {}) })),
  );
  return { courant, phrase: choixEnPhrase(courant.numero === STYLE_NEUTRE.numero ? await avecDefautsDuStudio(structuredClone(courant)) : courant), precedents };
}

/** « dents claires » : les mots de l'écran pour UN champ, dans le fil d'une phrase. */
function choixDit(cle: CleReglage, s: StyleVerrouille): string {
  const volume = CRANS_VOLUME.find((c) => c === s.bruitages.volume);
  const ambiance = ambianceDeLut(s.couleurs.lutId);
  const tout: ReglagesEcran = {
    niveauAnimation: s.animation.niveauParDefaut,
    retouche: s.visage.retouche,
    placeSousTitres: s.sousTitres.position,
    formats: s.sortie.formats,
    rythmeCoupes: s.coupes.rythmeCoupes,
    profilSon: s.son.profilSon,
    rythmePlans: s.plans.plusieurs ? s.plans.densite : "un-seul",
    ...(ambiance && ambiance !== "avancee" ? { look: ambiance } : {}),
    cadence: s.sortie.cadence,
    lumiereStable: s.visage.stabiliserLumiere,
    dents: s.visage.dents,
    montrerVisage: s.visage.demanderValidation,
    ...(volume !== undefined ? { volumeBruitages: volume } : {}),
  };
  const dit = phraseReglages(seulement(tout, [cle])).replace(" : ", " ").replace(/\.$/, "");
  return dit ? dit.charAt(0).toLowerCase() + dit.slice(1) : "vos couleurs";
}

/** Recopie UN choix. Les interrupteurs restent ceux de `vers`. */
const COPIES: Record<CleReglage, (vers: StyleVerrouille, de: StyleVerrouille) => void> = {
  niveauAnimation: (v, d) => void (v.animation.niveauParDefaut = d.animation.niveauParDefaut),
  retouche: (v, d) => void (v.visage.retouche = d.visage.retouche),
  placeSousTitres: (v, d) => void (v.sousTitres.position = d.sousTitres.position),
  formats: (v, d) => void (v.sortie.formats = d.sortie.formats),
  rythmeCoupes: (v, d) => void (v.coupes.rythmeCoupes = d.coupes.rythmeCoupes),
  profilSon: (v, d) => void (v.son.profilSon = d.son.profilSon),
  rythmePlans: (v, d) => {
    v.plans.plusieurs = d.plans.plusieurs;
    v.plans.densite = d.plans.densite;
  },
  look: (v, d) => void (v.couleurs = { ...d.couleurs }),
  cadence: (v, d) => {
    if (d.sortie.cadence !== undefined) v.sortie.cadence = d.sortie.cadence;
  },
  lumiereStable: (v, d) => void (v.visage.stabiliserLumiere = d.visage.stabiliserLumiere),
  dents: (v, d) => void (v.visage.dents = d.visage.dents),
  montrerVisage: (v, d) => void (v.visage.demanderValidation = d.visage.demanderValidation),
  volumeBruitages: (v, d) => void (v.bruitages.volume = d.bruitages.volume),
};

/**
 * Un style enregistré passe devant les défauts du studio (`avecDosageMotion`) : au tout premier enregistrement, ils
 * sont recopiés dans le style, pour que les vidéos suivantes ne changent pas sans qu'on l'ait demandé.
 */
async function avecDefautsDuStudio(s: StyleVerrouille): Promise<StyleVerrouille> {
  const defauts = await lireDefautsDosage();
  const volume = await lireReglageFacecam<unknown>("facecam.bruitagesVolume");
  s.animation.niveauParDefaut = defauts.facecam;
  if (typeof volume === "number" && volume >= -6 && volume <= 6) s.bruitages.volume = volume;
  return s;
}

/** Style d'un numéro gardé, ou `undefined`. */
async function styleNumero(numero: number): Promise<StyleVerrouille | undefined> {
  for (const v of (await lireEnregistre()).historique) {
    const lu = schemaStyleVerrouille.safeParse(v);
    if (lu.success && lu.data.numero === numero) return lu.data;
  }
  return undefined;
}

/**
 * « Garder pour mes vidéos », « garder ce teint », « revenir à un style d'avant ». Les vidéos déjà faites ne changent
 * pas : leur style est figé. Revenir écrit une COPIE sous le numéro suivant, sans jamais rallumer un interrupteur.
 */
export async function garderDansLeStyle(x: { geste: GesteStyle; deLaVideo: StyleVerrouille; champs: readonly CleReglage[]; teint: StyleVerrouille["visage"]["peauCible"] }): Promise<{ numero: number; phrase: string }> {
  const courant = await lireStyleCourant();
  if (courant.numero !== x.geste.numeroLu) throw new ErreurStudio("STYLE_CHANGE", "Le style a changé, rechargez.");
  const premier = courant.numero === STYLE_NEUTRE.numero;
  let nouveau = structuredClone(courant);
  if (premier) nouveau = await avecDefautsDuStudio(nouveau);
  let phrase: string;
  const { reprendreStyle, garderCeTeint } = x.geste;
  if (reprendreStyle !== undefined) {
    let ancien = await styleNumero(reprendreStyle);
    if (!ancien) throw new ErreurStudio("REGLAGES_INVALIDES", "Ce style n'existe plus, rechargez.");
    // Le style de départ n'a rien choisi : ce sont les défauts du studio qu'on retrouve.
    if (ancien.numero === STYLE_NEUTRE.numero) ancien = await avecDefautsDuStudio(ancien);
    for (const cle of Object.keys(COPIES) as CleReglage[]) {
      // Couleur et fluidité : leur valeur est aussi leur interrupteur.
      if (cle === "look" && (nouveau.couleurs.lutId === null || ancien.couleurs.lutId === null)) continue;
      if (cle === "cadence" && nouveau.sortie.cadence === undefined) continue;
      COPIES[cle](nouveau, ancien);
    }
    nouveau.visage.peauCible = ancien.visage.peauCible;
    phrase = `Vos prochaines vidéos prendront le style n° ${reprendreStyle}. Celles déjà faites ne changent pas.`;
  } else if (garderCeTeint) {
    if (!x.teint) throw new ErreurStudio("REGLAGES_INVALIDES", "Ce teint n'est pas mesuré pour cette vidéo.");
    nouveau.visage.peauCible = { ...x.teint };
    phrase = "Gardé pour vos prochaines vidéos : ce teint. Les anciennes ne changent pas.";
  } else {
    if (!x.champs.length) return { numero: courant.numero, phrase: "Cette vidéo n'a aucun choix à elle : rien à garder." };
    for (const cle of x.champs) COPIES[cle](nouveau, x.deLaVideo);
    if (x.champs.includes("dents")) nouveau.visage.dentsActives = true;
    const valeurs = x.champs.map((cle) => choixDit(cle, nouveau)).join(", ");
    phrase = `Gardé pour vos prochaines vidéos : ${valeurs}. Les anciennes ne changent pas.`;
  }
  const ecrit = await ecrireStyle(nouveau, x.geste.numeroLu);
  await journaliser("facecam", `Style n° ${ecrit.numero} enregistré`).catch(() => undefined);
  return { numero: ecrit.numero, phrase };
}

/** Les champs du style qu'une vidéo peut choisir elle-même (seulement ceux qu'elle a réellement choisis). */
function choixDeLaVideo(video: Video): Record<string, unknown> {
  const s = video.styles;
  // Les pastilles écrivent `video.ratios`, le monteur `entrees.facecamFormats` : le 9:16 seul n'est pas un choix.
  const declinaisons = declinaisonsDemandees(video.ratios, lireFormatsFacecam(video.entrees).ratios);
  const choix: Record<string, unknown> = {
    "couleurs.lutId": s.lutId,
    "couleurs.intensite": s.intensiteLut,
    "sousTitres.modeleId": s.sousTitresBase,
    "bruitages.niveau": s.bruitages,
    "animation.niveauParDefaut": s.dosageMotion,
    "sortie.formats": declinaisons.length ? formatsDemandes(declinaisons) : undefined,
  };
  return Object.fromEntries(Object.entries(choix).filter(([, v]) => v !== undefined));
}

/** Ordre au figement : choix de la vidéo, puis style enregistré, puis défaut du code. */
export async function figerStylePourVideo(video: Video): Promise<{ styleVerrouille: StyleVerrouille; styleOrigine: Record<string, OrigineStyle> }> {
  const courant = await lireStyleCourant();
  const socle: OrigineStyle = courant.numero === STYLE_NEUTRE.numero ? "defaut" : "style";
  const copie = structuredClone(courant) as unknown as Record<string, unknown>;
  const styleOrigine: Record<string, OrigineStyle> = {};
  for (const [partie, valeur] of Object.entries(copie)) {
    if (!valeur || typeof valeur !== "object") continue;
    for (const champ of Object.keys(valeur)) styleOrigine[`${partie}.${champ}`] = socle;
  }
  for (const [chemin, valeur] of Object.entries(choixDeLaVideo(video))) {
    const [partie, champ] = chemin.split(".");
    (copie[partie] as Record<string, unknown>)[champ] = valeur;
    styleOrigine[chemin] = "video";
  }
  const fige = { styleVerrouille: copie as unknown as StyleVerrouille, styleOrigine };
  // D-20a : les choix faits avant l'envoi passent en dernier. Champ fermé ou illisible : ignoré.
  const choisis = (video.entrees as { facecamReglages?: unknown } | undefined)?.facecamReglages;
  if (!choisis) return fige;
  const { ouverts } = await ouvertureDesReglages();
  const valeurs = seulement(lireReglages(choisis).valeurs, ouverts);
  const { styleVerrouille, styleOrigine: origine } = appliquerReglages({ styles: fige, valeurs, courant });
  return { styleVerrouille: styleVerrouille!, styleOrigine: origine! };
}
