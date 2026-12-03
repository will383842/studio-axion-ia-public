/**
 * GUIDES PDF (T11, PR 1) · contrôle complet d'un guide AVANT validation. Module PUR : ni réseau, ni base, ni horloge, ni IA.
 * INERTE : rien ne l'appelle encore (la PR 2 le branchera dans la relecture IA).
 *
 * Il agrège six familles de défauts :
 *  (a) mots interdits des guides (`controlerTexteGuide`, liste partagée avec le site, NON modifiée ici) ;
 *  (b) textes interdits du site (`motsInterditsSite`) ;
 *  (c) prix et montants (`contientPrix`) ;
 *  (d) chiffres non sourcés (chiffres clés du gardien, statistiques sans source) ;
 *  (e) faux témoignages ;
 *  (f) structure (titre, sections, texte d'exemple).
 * Les interdits propres aux guides sont dans `INTERDITS_PROPRES_GUIDES` (ce fichier), jamais dans guide-contenu.ts.
 */
import { controlerTexteGuide, normaliserPourControle, type ContenuGuide } from "./guide-contenu";
import { motsInterditsSite } from "../mots-interdits-envoi";
import { contientPrix } from "../epingles/prix";
import { CHIFFRES_CLES, valeursDuTexte } from "../gardien-chiffres";
import type { ContenuGuideV2 } from "./guide-contenu-v2";
import { controlerGuideV2, projeterGuideV2EnV1, type OptionsControleV2 } from "./controles-guide-v2";

export interface DefautGuide {
  code: string;
  message: string;
  extrait?: string;
}
export interface ResultatControleGuide {
  ok: boolean;
  defauts: DefautGuide[];
}

/** Contenu tolérant : les champs peuvent manquer (le contrôle les signale au lieu de planter). */
type SectionEntree = { titre?: string; paragraphes?: readonly string[]; puces?: readonly string[] };
type ContenuEntree = { titre?: string; sections?: readonly SectionEntree[] } | ContenuGuide | ContenuGuideV2;

/** Options du contrôle d'un guide v2 (horloge injectée) ; ignorées pour un guide v1. */
export type OptionsControleGuide = Partial<OptionsControleV2>;

function estEntreeV2(c: ContenuEntree): c is ContenuGuideV2 {
  return "schema" in c && c.schema === 2;
}

const EXTRAIT_MAX = 60;
const court = (s: string): string => (s.length > EXTRAIT_MAX ? `${s.slice(0, EXTRAIT_MAX)}…` : s);

/** Interdits propres aux guides (texte NORMALISÉ : sans accent, minuscules). Liste séparée de celle du site. */
const INTERDITS_PROPRES_GUIDES: readonly { id: string; description: string; motif: RegExp }[] = [
  { id: "sans-risque", description: "promesse « sans risque »", motif: /\bsans\s+(?:aucun\s+)?risques?\b/u },
  { id: "resultat-assure", description: "promesse de résultat assuré", motif: /\b(?:resultats?|succes|gains?)\s+assures?\b/u },
  { id: "miracle", description: "formule miracle", motif: /\bmiracle|\bmiraculeu/u },
];

/** Citations attribuées, avis et formules de faux témoignage (texte brut, accents conservés). */
const CITATION_ATTRIBUEE = /[«“"][^»”"]{8,}[»”"]\s*[,(–—-]\s*(?:disait|dit|explique|raconte|témoigne)?\s*\p{Lu}[\p{L}'’-]+/u;
const ATTRIBUTION_AVANT = /\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)?\s*(?:,[^:«“"]{0,60})?\s*(?:dit|explique|raconte|témoigne|affirme|confie)\s*:\s*[«“"]/u;
/** « Jean, dirigeant : « … » » : Prénom [Nom], fonction : citation (sans verbe). */
const MOTS_ETIQUETTES = "Astuce|Note|Conseil|Rappel|Exemple|Attention|Important|Bon|À|Remarque|Question|Réponse|Étape|Erreur|Piège|Mot|Définition";
const ATTRIBUTION_FONCTION = new RegExp(String.raw`(?<![\p{L}'’-])(?!(?:${MOTS_ETIQUETTES})(?![\p{L}'’-]))\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)?\s*,[^:«“"\n]{1,60}:\s*[«“"]`, "u");
const TEMOIGNAGE_GENERIQUE = /\bnos\s+clients\s+(?:disent|affirment|témoignent|racontent|adorent|nous\s+disent)\b|\b(?:ils|elles)\s+nous\s+(?:disent|ont\s+dit)\b|\bavis\s+(?:de\s+)?(?:nos\s+)?clients?\b|\bt[ée]moignages?\s+(?:de\s+)?(?:nos\s+)?clients?\b|\bselon\s+(?:un|une|l['’]un\s+de\s+nos)\s+clients?\b|\b(?:cinq|5)\s+étoiles\b|\bconfie\s+un\s+client\b/iu;

/** Statistiques sans source : « 9 entreprises sur 10 », « selon une étude », « des études montrent »… (texte NORMALISÉ). */
const NOMBRE_STAT = String.raw`(?:\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)`;
const POPULATION_STAT = String.raw`(?:entreprises?|clients?|dirigeants?|pme|salaries?|societes?|francais|personnes?)`;
const STATISTIQUE_SANS_SOURCE = new RegExp(
  String.raw`\b${NOMBRE_STAT}\s+${POPULATION_STAT}\s+sur\s+${NOMBRE_STAT}\b|\b${NOMBRE_STAT}\s+sur\s+${NOMBRE_STAT}\s+${POPULATION_STAT}\b|\bselon\s+(?:une|des|plusieurs)\s+(?:etudes?|enquetes?|statistiques?|sondages?)\b|\b(?:des|les)\s+(?:etudes|statistiques|enquetes|sondages)\s+(?:montrent|prouvent|demontrent|revelent)\b|\bla\s+majorite\s+des\s+(?:entreprises|clients|francais)\b`,
  "u",
);

/** Textes d'exemple oubliés (texte NORMALISÉ). « à compléter / à remplir » seulement entre crochets, accolades, chevrons ou seul sur une ligne. */
const TEXTE_EXEMPLE = /\blorem\b|\bipsum\b|[\[{<(]\s*a\s+(?:completer|remplir)\s*[\]}>)]|^\s*a\s+(?:completer|remplir)\s*[.!:]?\s*$|\btodo\b|\bxxx+\b|\btbd\b|\bexemple\s+de\s+texte\b|\[\s*\.{3}\s*\]|\[\s*…\s*\]/u;

/** Tous les textes du guide, avec leur origine. */
function textesDe(c: Exclude<ContenuEntree, ContenuGuideV2>): string[] {
  return [c.titre ?? "", ...(c.sections ?? []).flatMap((s) => [s.titre ?? "", ...(s.paragraphes ?? []), ...(s.puces ?? [])])].filter((t) => typeof t === "string");
}

/** Contrôle complet d'un guide. PUR : même entrée, même sortie. */
export function controlerGuideComplet(contenu: ContenuEntree, options: OptionsControleGuide = {}): ResultatControleGuide {
  // Aiguillage v2 (livre) : familles (a) à (f) sur la projection v1, puis contrôles propres au livre. Le v1 ne passe jamais ici.
  if (estEntreeV2(contenu)) {
    const vus = new Set<string>();
    const defauts: DefautGuide[] = [];
    const v2 = controlerGuideV2(contenu, { maintenant: options.maintenant ?? new Date(), referentiel: options.referentiel });
    // Deux familles v1 sont remplacées par les contrôles du livre : « texte-exemple » (v2 tolère « exemple de texte » dans un prompt)
    // et « texte-interdit-site » (liste faite pour les posts, qui refuse des mots courants de la prose d'un livre).
    const remplacees = new Set(["texte-exemple", "texte-interdit-site"]);
    for (const d of [...controlerGuideComplet(projeterGuideV2EnV1(contenu)).defauts.filter((x) => !remplacees.has(x.code)), ...v2.defauts]) {
      const cle = `${d.code}|${d.message}`;
      if (!vus.has(cle)) defauts.push(d);
      vus.add(cle);
    }
    return { ok: defauts.length === 0, defauts };
  }
  const defauts: DefautGuide[] = [];
  const ajouter = (d: DefautGuide) => defauts.push(d);
  const textes = textesDe(contenu);
  const normalises = textes.map(normaliserPourControle);
  const sections = contenu.sections ?? [];

  // (a) mots interdits des guides : jamais d'extrait, seulement la règle.
  const ctrl = controlerTexteGuide({ titre: contenu.titre ?? "", sections: sections.map((s) => ({ titre: s.titre ?? "", paragraphes: [...(s.paragraphes ?? [])], puces: [...(s.puces ?? [])] })) });
  if (!ctrl.ok) ajouter({ code: "mot-interdit-guide", message: `Mot interdit dans un guide (règle « ${ctrl.regle} »).` });
  for (const r of INTERDITS_PROPRES_GUIDES) {
    if (normalises.some((t) => r.motif.test(t))) ajouter({ code: "interdit-propre-guide", message: `Formule interdite : ${r.description}.` });
  }

  // (b) textes interdits du site.
  const motsSite = [...new Set(textes.flatMap((t) => motsInterditsSite(t)))];
  for (const m of motsSite) ajouter({ code: "texte-interdit-site", message: `Texte interdit sur le site : « ${m} ».` });

  // (c) prix et montants.
  if (textes.some((t) => contientPrix(t))) ajouter({ code: "prix", message: "Un prix ou un montant apparaît dans le guide." });

  // (d) chiffres non sourcés.
  // Limite connue : le gardien repère un « rendez-vous » + une durée, sans savoir de quel rendez-vous il s'agit. Pour ne pas
  // signaler « rendez-vous de 45 min avec votre comptable », la durée du rendez-vous n'est contrôlée que si le texte
  // parle du rendez-vous GRATUIT (celui du Studio). Un guide qui annoncerait la durée sans le mot « gratuit » passe.
  for (const cle of CHIFFRES_CLES) {
    const concerne = (t: string) => cle.code !== "duree-rdv" || /\bgratuit/u.test(normaliserPourControle(t));
    if (textes.some((t) => concerne(t) && valeursDuTexte(t, cle).length > 0)) ajouter({ code: "chiffre-non-source", message: `Chiffre non sourcé sur ${cle.libelle} : à retirer ou à faire vérifier.` });
  }
  if (normalises.some((t) => STATISTIQUE_SANS_SOURCE.test(t))) ajouter({ code: "statistique-non-sourcee", message: "Statistique ou étude citée sans source." });

  // (e) faux témoignages.
  for (const t of textes) {
    const m = CITATION_ATTRIBUEE.exec(t) ?? ATTRIBUTION_AVANT.exec(t) ?? ATTRIBUTION_FONCTION.exec(t) ?? TEMOIGNAGE_GENERIQUE.exec(t);
    if (m) {
      ajouter({ code: "faux-temoignage", message: "Témoignage ou citation de client non vérifiable.", extrait: court(m[0]) });
      break;
    }
  }

  // (f) structure.
  if (!(contenu.titre ?? "").trim()) ajouter({ code: "titre-absent", message: "Le guide n'a pas de titre." });
  const vide = (s: SectionEntree) => !(s.titre ?? "").trim() || ![...(s.paragraphes ?? []), ...(s.puces ?? [])].some((p) => p.trim());
  const nonVides = sections.filter((s) => !vide(s));
  if (nonVides.length < 3) ajouter({ code: "sections-insuffisantes", message: "Il faut au moins trois sections non vides." });
  if (sections.some(vide)) ajouter({ code: "section-vide", message: "Une section est vide ou sans titre." });
  textes.forEach((t, i) => {
    if (TEXTE_EXEMPLE.test(normalises[i])) ajouter({ code: "texte-exemple", message: "Texte d'exemple ou à compléter laissé dans le guide.", extrait: court(t) });
  });

  return { ok: defauts.length === 0, defauts };
}
