/**
 * Paliers d'allumage du face caméra : quoi allumer, dans quel ordre, et ce qui refuse un allumage. Module PUR : aucune
 * lecture de base, aucun réseau, l'appelant donne l'état. Rien ne l'appelle encore : il ne protège rien tout seul.
 * Mode d'emploi : `docs/facecam/allumage.md` (un essai garde l'accord avec `ALLUMAGE`).
 */
import { REGLAGES_FACECAM, trouverReglageFacecam } from "./facecam-reglages";

export type Palier = "1-essais" | "1-publiable" | "2" | "3" | "4" | "hors-palier";

export interface LigneAllumage {
  cle: string;
  palier: Palier;
  /** Ordre conseillé dans le palier. */
  rang: number;
  /** Clés qui doivent être allumées avant, en plus de `facecam.coutNonBloquant`. */
  apres: readonly string[];
  capacites?: readonly { nom: string; conteneur: "aligneur" | "rendu" }[];
  /** Variables de conteneur à poser par la session déployeuse. */
  variables?: readonly string[];
  preuve?: string;
  /** Jamais changée par l'écran ni par le chat. */
  reservee: boolean;
  verification: string;
  retour: string;
}

type Options = Partial<Pick<LigneAllumage, "apres" | "capacites" | "variables" | "preuve" | "reservee" | "retour">>;

const ligne = (palier: Palier, rang: number, cle: string, verification: string, o: Options = {}): LigneAllumage => ({
  cle,
  palier,
  rang,
  apres: [],
  reservee: false,
  retour: "éteindre le réglage",
  verification,
  ...o,
});

const ESSAIS: readonly LigneAllumage[] = [
  ligne("1-essais", 1, "facecam.coutNonBloquant", "une vidéo au coût élevé est livrée avec une alerte, sans refus", { reservee: true }),
  ligne("1-essais", 2, "facecam.executionSeparee", "le réglage seul n'a aucun effet, aucun code ne le lit : vérifier la variable STUDIO_ALIGNEUR_EXECUTION_SEPAREE = 1 et qu'une fabrication s'exécute à part", {
    variables: ["STUDIO_ALIGNEUR_EXECUTION_SEPAREE"],
    reservee: true,
    retour: "éteindre le réglage et retirer la variable du conteneur",
  }),
  ligne("1-essais", 3, "rendu.jetonCommun", "deux rendus demandés ensemble passent l'un après l'autre", { apres: ["facecam.executionSeparee"], reservee: true }),
  ligne("1-essais", 4, "facecam.controlePlace", "sans la variable STUDIO_ALIGNEUR_COEFFICIENT_PLACE, mesurée, le réglage ne fait rien ; une prise trop grosse est signalée avant le calcul", {
    apres: ["facecam.executionSeparee"],
    variables: ["STUDIO_ALIGNEUR_COEFFICIENT_PLACE"],
    preuve: "coefficient de place mesuré",
  }),
  ligne("1-essais", 5, "facecam.controleCommun", "la vidéo finie porte son bilan de contrôle et son niveau sonore", {
    capacites: [{ nom: "composition.son-livre", conteneur: "rendu" }],
    retour: "éteindre le réglage ; une vidéo déjà contrôlée garde son bilan",
  }),
  ligne("1-essais", 6, "facecam.ecranUnique", "le face caméra se fait d'un bout à l'autre sur un seul écran", {
    apres: ["facecam.controleCommun"],
    preuve: "parcours d'écran refait",
  }),
  ligne("1-essais", 7, "facecam.arretClair", "une fabrication arrêtée dit pourquoi et propose la suite", {
    apres: ["facecam.ecranUnique"],
    preuve: "les trois boutons d'arrêt sont à l'écran",
  }),
  ligne("1-essais", 8, "facecam.styleVerrouille", "deux vidéos de suite gardent le style enregistré", {
    apres: ["facecam.controleCommun"],
    reservee: true,
    retour: "vider le réglage : style neutre",
  }),
  ligne("1-essais", 9, "facecam.sousTitresMaison", "sous-titres lisibles et calés sur la parole", {
    apres: ["facecam.styleVerrouille"],
    preuve: "accord du propriétaire sur un extrait de 10 secondes",
  }),
  ligne("1-essais", 10, "facecam.gardesVisage", "le visage n'est jamais abîmé ; le temps de calcul reste dans la limite", {
    apres: ["rendu.jetonCommun"],
    capacites: [{ nom: "image.gardes-visage", conteneur: "aligneur" }],
    preuve: "temps de calcul mesurés",
  }),
  ligne("1-essais", 11, "facecam.avisLog", "une prise en profil plat est signalée sans bloquer ; une prise normale ne l'est pas", {
    apres: ["facecam.ecranUnique"],
    preuve: "essai de 5 secondes filmé pour de vrai",
  }),
  ligne("1-essais", 12, "facecam.imagesClaude", "seules des images au visage masqué partent ; aucune si le masquage échoue", {
    apres: ["facecam.controleCommun"],
    preuve: "masquage des visages essayé en vrai",
    reservee: true,
    retour: "remettre « aucune »",
  }),
  ligne("1-essais", 13, "facecam.recalculCoupes", "un passage rétabli survit à un changement de rythme ; aucune ancienne vidéo refaite", {
    apres: ["facecam.styleVerrouille"],
  }),
  ligne("1-essais", 15, "facecam.relevesExploitation", "les relevés se remplissent, sans texte dit ni adresse signée", {
    apres: ["rendu.jetonCommun"],
    preuve: "relevés d'exploitation livrés",
  }),
];

const PUBLIABLE: readonly LigneAllumage[] = [
  ligne("1-publiable", 1, "facecam.zoneSureUnique", "aucun texte sous les boutons des réseaux, dans les quatre formats", {
    apres: ["facecam.sousTitresMaison"],
    preuve: "zone sûre des sous-titres en ligne",
  }),
  ligne("1-publiable", 2, "facecam.relanceAuto", "une fabrication interrompue repart seule, une fois, sans doublon"),
  ligne("1-publiable", 3, "facecam.avisPrise", "une mauvaise prise reçoit un avis, sans blocage"),
  ligne("1-publiable", 4, "facecam.hauteurUtile", "le cadrage tient compte de la hauteur utile de la prise"),
  ligne("1-publiable", 5, "facecam.casLimites", "les prises hors normes passent ou sont refusées avec une phrase claire"),
  ligne("1-publiable", 6, "facecam.mouvementUni", "les mouvements se ressemblent d'un plan à l'autre"),
  ligne("1-publiable", 7, "facecam.monMateriel", "les conseils suivent le matériel déclaré", { retour: "vider la liste" }),
];

/** Paliers 2 à 4 : l'ordre est celui des vagues ; le rang est la place dans la liste. */
const suite = (palier: Palier, lignes: readonly (readonly [string, string, Options?])[]) =>
  lignes.map(([cle, verification, o], i) => ligne(palier, i + 1, cle, verification, o));

const PALIER_2 = suite("2", [
  ["facecam.renduSurPiste", "une version animée sort identique à l'œil, faite depuis la piste (ne sert qu'aux animations)"],
  ["facecam.animation.etape", "les animations se refont sans refaire le montage"],
  ["facecam.bruitages", "des bruitages discrets, jamais sur la parole"],
  ["facecam.bruitagesVolume", "le volume choisi s'entend, la voix reste devant", { retour: "remettre 0" }],
  ["facecam.captures", "les captures montrées sont les bonnes, sans donnée à cacher"],
  ["facecam.animation.incrustation", "l'animation ne cache ni le visage ni les sous-titres"],
  ["facecam.chat.ordresHabillage", "l'habillage demandé au chat est appliqué, le reste ne bouge pas", { reservee: true }],
  ["formats.masques", "les formats masqués ne sont plus proposés", { reservee: true, retour: "vider la liste" }],
  ["logosOutils.actif", "seuls les logos acceptés apparaissent, au bon moment"],
  ["logosOutils.decisions", "chaque accord ou refus est daté et respecté", { retour: "vider la liste" }],
  ["facecam.animation.exemples", "les exemples proposés correspondent à ce qui est dit"],
  ["facecam.relectureDeuxPasses", "la seconde passe corrige sans abîmer la première"],
  ["facecam.compteRendu", "le compte rendu dit ce qui a été fait et ce qui manque"],
  ["facecam.apercuRapide", "l'aperçu ressemble à la vidéo finale"],
  ["facecam.bilanImage", "le bilan de l'image correspond à ce qu'on voit"],
  ["facecam.chat.ordresMontage", "le montage demandé au chat est appliqué, le reste ne bouge pas", { reservee: true }],
  ["habillage.finDeMarque", "la fin de marque est là, sans couper la dernière phrase"],
  ["facecam.listeVersions", "chaque version listée s'ouvre et se rejoue"],
  ["facecam.expliquer.ecranEnGrand", "l'écran montré en grand reste lisible"],
  ["facecam.expliquer.captureTelephone", "la capture de téléphone est lisible et bien placée"],
  ["facecam.expliquer.jaugeChiffre", "la jauge montre le chiffre dit, pas un autre"],
  ["facecam.rythmeControle", "un passage trop lent ou trop haché est signalé"],
  ["facecam.cartesIvoire", "les cartes sont ivoire et lisibles ; à n'allumer qu'une fois tous les modèles couverts"],
]);

const PALIER_3 = suite("3", [
  ["facecam.passeParMorceaux", "aucune coupure ni saut aux jointures des morceaux"],
  ["facecam.texteDerriere", "le texte passe derrière la personne filmée sans bord sale"],
  ["facecam.vosMots", "les mots de votre liste sont bien écrits"],
  ["facecam.vosMots.liste", "la liste reste privée", { retour: "vider la liste" }],
  ["facecam.animation.temoin", "l'animation témoin est conforme avant la fabrication entière"],
  ["facecam.chat.confirmation", "le chat demande confirmation avant d'agir", {
    // Sans écran unique, la carte n'a pas de place ; sans ordres de montage, rien à montrer.
    apres: ["facecam.ecranUnique", "facecam.chat.ordresMontage"],
    reservee: true,
  }],
  ["facecam.ouvertureForte", "les premières secondes restent fidèles à ce qui est dit"],
  ["facecam.styleApprend", "le style ne retient que les choix faits par vous"],
  ["facecam.unifie", "les anciennes et les nouvelles vidéos s'ouvrent dans le parcours unique", {
    apres: ["facecam.controleCommun", "facecam.styleVerrouille", "facecam.renduSurPiste", "facecam.animation.etape", "facecam.chat.confirmation"],
    // Allumé, ce réglage change aussi le calage des mots : « actuel » devient « sans ».
    capacites: [{ nom: "aligner.modele", conteneur: "aligneur" }],
    reservee: true,
  }],
]);

const PALIER_4 = suite("4", [
  ["facecam.imagesInternet", "chaque image a une source et un droit d'usage connus"],
  ["facecam.retours", "les retours s'enregistrent sur la bonne vidéo"],
  ["facecam.remarques.*", "les remarques sont gardées et relisibles", { retour: "vider le réglage" }],
  ["facecam.extraitsCourts", "les extraits proposés se comprennent seuls"],
]);

const HORS_PALIER: readonly LigneAllumage[] = [
  ...suite("hors-palier", [
    ["facecam.suppressionComplete", "production seulement, sur accord à part, jamais sur un poste relié au vrai stockage", { reservee: true }],
    ["facecam.gardeJours.*", "durée de conservation choisie par le propriétaire", { retour: "vider le réglage : rien n'est effacé" }],
    ["facecam.seuilAlerteCentimes", "seuil d'alerte réglé à la main, jamais un refus", { retour: "remettre la valeur par défaut" }],
    ["facecam.modele.*", "choix d'un modèle pour un rôle, hors calendrier", { reservee: true, retour: "vider le réglage" }],
    ["facecam.effort.*", "choix d'un niveau d'effort pour un rôle, hors calendrier", { reservee: true, retour: "vider le réglage" }],
    ["facecam.animation.sceneOriginale", "oui exprès du propriétaire, planche de la scène vue, hors calendrier", {
      apres: ["facecam.animation.etape", "facecam.renduSurPiste"],
      capacites: [{ nom: "facecam-animation.scene", conteneur: "rendu" }],
    }],
  ]),
  ...REGLAGES_FACECAM.filter((r) => r.existant).map((r, i) =>
    ligne("hors-palier", 7 + i, r.cle, "inchangé", { retour: "remettre la valeur d'avant" }),
  ),
  // X-06 : à la suite des réglages existants, pour ne renuméroter personne.
  ligne("hors-palier", 7 + REGLAGES_FACECAM.filter((r) => r.existant).length, "facecam.attentesMontage", "mémoire tenue par le studio, jamais réglée à la main", { retour: "éteindre facecam.relanceAuto : elle n'est plus lue" }),
];

export const ALLUMAGE: readonly LigneAllumage[] = [...ESSAIS, ...PUBLIABLE, ...PALIER_2, ...PALIER_3, ...PALIER_4, ...HORS_PALIER];

/**
 * Ce qui s'allume ailleurs que dans le registre (champs du style, variables de conteneur) : même règle, un à la fois, mais
 * `raisonRefusAllumage` ne le juge pas. La capacité est à vérifier à la main.
 */
export const HORS_REGISTRE: readonly { nom: string; avant: string; capacites?: LigneAllumage["capacites"] }[] = [
  { nom: "animation.parMinute", avant: "rien" },
  { nom: "coupes.coupeAuCreux", avant: "rien" },
  { nom: "coupes.rythmeCoupes", avant: "coupes.coupeAuCreux" },
  { nom: "coupes.fauxPositifs", avant: "coupes.rythmeCoupes" },
  { nom: "coupes.niveauxDeConfiance", avant: "écoute de trois vraies prises" },
  {
    nom: "son.profilSon",
    avant: "écoute des profils par le propriétaire",
    capacites: [{ nom: "son.profil", conteneur: "aligneur" }, { nom: "son.profils", conteneur: "aligneur" }],
  },
  { nom: "plans.agrandissementMaxPct", avant: "accord du propriétaire sur un extrait" },
  { nom: "sortie.cadence", avant: "comparaison de deux extraits sur téléphone" },
  {
    nom: "visage.retoucheActive",
    avant: "accord du propriétaire sur un extrait",
    capacites: [{ nom: "image.retouche", conteneur: "aligneur" }, { nom: "image.peau-cible", conteneur: "aligneur" }],
  },
  { nom: "visage.stabiliserLumiere", avant: "temps de calcul mesuré et prise en extérieur" },
  { nom: "coupes.aligneur = sans", avant: "obligatoire avant toute publication", capacites: [{ nom: "aligner.modele", conteneur: "aligneur" }] },
  { nom: "STUDIO_ALIGNEUR_APPLE_LOG", avant: "un vrai fichier en Apple Log", capacites: [{ nom: "image.apple-log", conteneur: "aligneur" }] },
];

export interface EtatAllumage {
  /** Réglages lus en base. */
  valeurs: Record<string, unknown>;
  /** Sous la forme « aligneur:image.retouche ». */
  capacites: readonly string[];
  /** Clés dont la preuve est faite. */
  preuves: readonly string[];
  /** Clés allumées ET vérifiées. */
  valides: readonly string[];
}

/** La ligne d'une clé, motif compris. */
function ligneDe(cle: string): LigneAllumage | undefined {
  const reglage = trouverReglageFacecam(cle);
  return reglage && ALLUMAGE.find((l) => l.cle === reglage.cle);
}

/** Interrupteur : `true` exact. Donnée : différente du défaut. Clé inconnue : tout sauf vide ou `false`. */
export function estAllume(cle: string, valeur: unknown): boolean {
  if (valeur === undefined || valeur === null || valeur === false) return false;
  const reglage = trouverReglageFacecam(cle);
  if (!reglage) return true;
  if (cle === "facecam.imagesClaude") return valeur === "masquees";
  if (reglage.genre === "interrupteur") return valeur === true;
  return JSON.stringify(valeur) !== JSON.stringify(reglage.defaut);
}

export function estReservee(cle: string): boolean {
  return ligneDe(cle)?.reservee ?? true;
}

const COUT = "facecam.coutNonBloquant";
const MASQUES = "formats.masques";
/** L'ancien format animé : le masquer n'a de sens qu'une fois le générateur unique allumé. */
const ANCIEN_FORMAT = "facecam-animee";

const liste = (valeur: unknown): unknown[] => (Array.isArray(valeur) ? valeur : []);

/** Une liste de formats masqués qui ne fait que rétrécir est un retour en arrière : jamais refusé. */
const retireSeulement = (cle: string, valeur: unknown, etat: EtatAllumage) =>
  cle === MASQUES && Array.isArray(valeur) && valeur.every((f) => liste(etat.valeurs[MASQUES]).includes(f));

/** `null` = allumage permis ; sinon la première raison du refus. Éteindre n'est jamais refusé. */
export function raisonRefusAllumage(demande: readonly { cle: string; valeur: unknown }[], etat: EtatAllumage, par?: "ecran" | "chat"): string | null {
  const allumage = demande.find((d) => estAllume(d.cle, d.valeur) && !retireSeulement(d.cle, d.valeur, etat));
  if (!allumage) return null;

  const inconnue = demande.find((d) => !ligneDe(d.cle));
  if (inconnue) return `Ce réglage n'existe pas : ${inconnue.cle}`;
  if (new Set(demande.map((d) => d.cle)).size > 1) return "Un seul réglage à la fois.";

  const { cle } = allumage;
  // Toute porte de l'écran ou du chat dit d'où elle vient ; absent : la session déployeuse.
  if (par && estReservee(cle)) return `Ce réglage ne se change ni à l'écran ni au chat : ${cle}`;
  const cible = ligneDe(cle)!;
  const eteinte = (autre: string) => !estAllume(autre, etat.valeurs[autre]);

  if (cle !== COUT && eteinte(COUT)) return "Allumez d'abord “ne jamais bloquer une vidéo pour son coût”.";
  // Règle sur la VALEUR : les autres formats se masquent comme avant.
  const ajouteAncien = cle === MASQUES && liste(allumage.valeur).includes(ANCIEN_FORMAT) && !liste(etat.valeurs[MASQUES]).includes(ANCIEN_FORMAT);
  if (ajouteAncien && eteinte("facecam.unifie")) return "Il faut d'abord allumer : facecam.unifie";
  const manquantes = cible.apres.filter(eteinte);
  if (manquantes.length) return `Il faut d'abord allumer : ${manquantes.join(", ")}`;

  // Les réglages hors palier (déjà en service, ou choisis par le propriétaire) n'ont pas de vérification à finir.
  const enCours = Object.keys(etat.valeurs).find((autre) => {
    const palier = ligneDe(autre)?.palier;
    return autre !== cle && palier !== undefined && palier !== "hors-palier" && !eteinte(autre) && !etat.valides.includes(autre);
  });
  if (enCours) return `Le réglage précédent n'a pas fini sa vérification : ${enCours}`;

  if (cible.preuve && !etat.preuves.includes(cle)) return `Preuve manquante : ${cible.preuve}`;
  const absente = cible.capacites?.find((c) => !etat.capacites.includes(`${c.conteneur}:${c.nom}`));
  if (absente) return `Le serveur ne sait pas encore faire : ${absente.nom}`;
  return null;
}
