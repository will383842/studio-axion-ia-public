/** D-20d, étape 6 : ce que « Mon style » montre. Lecture seule ; les gestes passent par les actions existantes. */
import "server-only";
import { POLICE } from "@/briques/charte/axion-2026";
import type { CouleurCharte2027 } from "@/briques/charte/charte-2027";
import { modeImagesClaude } from "@/briques/regardeur/porte-visage";
import { ambianceDeLut } from "@/domaine/ambiance-image";
import type { StyleVerrouille } from "@/domaine/facecam-style";
import { CHAMPS, CRANS_VOLUME, phraseReglages, type CleReglage, type ReglagesEcran } from "@/domaine/reglages-facecam-ecran";
import type { Id } from "@/domaine/types";
import { lireParametre } from "./_commun";
import { exigerSession } from "./auth";
import type { HabitudeMonteur } from "./monteur-facecam";
import { lireReglageFacecam } from "./reglages-facecam";
import { stylesPrecedents } from "./style-facecam";

export interface VueMonStyle {
  numero: number;
  /** Une ligne par choix, dans les mots de l'écran. */
  lignes: string[];
  precedents: { numero: number; phrase: string; date?: string }[];
  /** Police et couleurs de la charte, par leurs noms, en lecture. */
  charte: string[];
  teintPossible: boolean;
  /** X-34 : vides tant que `facecam.styleApprend` est éteint. */
  retenu: { id: Id; texte: string }[];
  refuses: { id: Id; texte: string }[];
  imagesClaude: "aucune" | "masquees";
}

function choixDuStyle(s: StyleVerrouille): string[] {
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
  return phraseReglages(v).replace(/\.$/, "").split(" ; ");
}

const NOMS_COULEURS: Record<CouleurCharte2027, string> = { encre: "encre", ivoire: "ivoire", texteClair: "texte clair", contour: "contour", orangeBrique: "orange brique", corail: "corail" };

/** Sans `texte` dans le style : la police et les couleurs d'aujourd'hui. */
function charteDuStyle({ texte }: StyleVerrouille): string[] {
  const couleurs = texte ? [texte.couleurs.accent, texte.couleurs.clair, texte.couleurs.sombre].map((c) => NOMS_COULEURS[c]) : ["ivoire", "noir", "orange", "terracotta"];
  return [`Police : ${texte?.police ?? POLICE}`, `Couleurs : ${couleurs.join(", ")}`];
}

const jour = (iso: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(new Date(iso));

/** Une règle refusée est gardée sous son identifiant (`reglage:champ:valeur`, `habitude:texte`) : redite en clair. */
function refusEnClair(regleId: string): string {
  const [sorte, ...reste] = regleId.split(":");
  if (sorte === "habitude") return reste.join(":");
  const [champ, ...valeur] = reste;
  try {
    const phrase = phraseReglages({ [champ]: JSON.parse(valeur.join(":")) } as ReglagesEcran).replace(/\.$/, "");
    if (phrase) return phrase;
  } catch {
    // Identifiant d'une autre forme : on garde le nom du champ.
  }
  return CHAMPS.find((c) => c.cle === (champ as CleReglage))?.libelle ?? "Une règle";
}

/** `null` : écran unique éteint, ou vidéo non réglable : rien n'est montré. */
export async function vueMonStyle(videoId: Id): Promise<VueMonStyle | null> {
  await exigerSession();
  if ((await lireReglageFacecam("facecam.ecranUnique")) !== true) return null;
  const { vueReglagesVideo } = await import("./monteur-facecam");
  const reglages = await vueReglagesVideo(videoId);
  if (!reglages.possible) return null;
  const { courant, precedents } = await stylesPrecedents();
  const appris = (await lireReglageFacecam("facecam.styleApprend")) === true ? await lireParametre<HabitudeMonteur[]>("facecam.habitudes", []) : [];
  return {
    numero: courant.numero,
    lignes: choixDuStyle(courant),
    precedents: precedents.map(({ le, ...p }) => (le ? { ...p, date: jour(le) } : p)),
    charte: charteDuStyle(courant),
    teintPossible: reglages.teintDisponible === true,
    retenu: appris.filter((h) => !h.refusee).map(({ id, texte }) => ({ id, texte })),
    refuses: appris.filter((h) => h.refusee).map((h) => ({ id: h.id, texte: refusEnClair(h.texte) })),
    imagesClaude: modeImagesClaude(await lireReglageFacecam("facecam.imagesClaude").catch(() => undefined)),
  };
}
