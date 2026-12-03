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
type ContenuEntree = { titre?: string; sections?: readonly SectionEntree[] } | ContenuGuide;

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
const TEMOIGNAGE_GENERIQUE = /\bnos\s+clients\s+(?:disent|affirment|témoignent|racontent|adorent|nous\s+disent)\b|\b(?:ils|elles)\s+nous\s+(?:disent|ont\s+dit)\b|\bavis\s+(?:de\s+)?(?:nos\s+)?clients?\b|\bt[ée]moignages?\s+(?:de\s+)?(?:nos\s+)?clients?\b|\bselon\s+(?:un|une|l['’]un\s+de\s+nos)\s+clients?\b|\b(?:cinq|5)\s+étoiles\b|\bconfie\s+un\s+client\b/iu;

/** Statistiques sans source : « 9 entreprises sur 10 », « selon une étude », « des études montrent »… (texte NORMALISÉ). */
const STATISTIQUE_SANS_SOURCE = /\b\d+\s+(?:\w+\s+){0,3}sur\s+\d+\b|\bselon\s+(?:une|des|plusieurs)\s+(?:etudes?|enquetes?|statistiques?|sondages?)\b|\b(?:des|les)\s+(?:etudes|statistiques|enquetes|sondages)\s+(?:montrent|prouvent|demontrent|revelent)\b|\bla\s+majorite\s+des\s+(?:entreprises|clients|francais)\b/u;

/** Textes d'exemple oubliés (texte NORMALISÉ). */
const TEXTE_EXEMPLE = /\blorem\b|\bipsum\b|\ba\s+completer\b|\ba\s+remplir\b|\btodo\b|\bxxx+\b|\btbd\b|\bexemple\s+de\s+texte\b|\[\s*\.{3}\s*\]|\[\s*…\s*\]/u;

/** Tous les textes du guide, avec leur origine. */
function textesDe(c: ContenuEntree): string[] {
  return [c.titre ?? "", ...(c.sections ?? []).flatMap((s) => [s.titre ?? "", ...(s.paragraphes ?? []), ...(s.puces ?? [])])].filter((t) => typeof t === "string");
}

/** Contrôle complet d'un guide. PUR : même entrée, même sortie. */
export function controlerGuideComplet(contenu: ContenuEntree): ResultatControleGuide {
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
  for (const cle of CHIFFRES_CLES) {
    if (textes.some((t) => valeursDuTexte(t, cle).length > 0)) ajouter({ code: "chiffre-non-source", message: `Chiffre non sourcé sur ${cle.libelle} : à retirer ou à faire vérifier.` });
  }
  if (normalises.some((t) => STATISTIQUE_SANS_SOURCE.test(t))) ajouter({ code: "statistique-non-sourcee", message: "Statistique ou étude citée sans source." });

  // (e) faux témoignages.
  for (const t of textes) {
    const m = CITATION_ATTRIBUEE.exec(t) ?? ATTRIBUTION_AVANT.exec(t) ?? TEMOIGNAGE_GENERIQUE.exec(t);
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
