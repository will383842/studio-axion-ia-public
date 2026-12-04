/**
 * GUIDES PDF (livre, S2) · contrôles de qualité d'un guide v2. Module PUR : ni réseau, ni base, ni IA ; l'horloge est
 * INJECTÉE (`options.maintenant`). INERTE : seul l'aiguillage de `controles-guide.ts` l'appelle.
 *
 * Familles : densité, lisibilité, cohérence (glossaire, diagnostic, pages), interdits nouveaux (URL, IA autrice, chiffre
 * ou « % » hors `chiffres[]`) et chiffres reliés au référentiel. Un refus ne contient jamais d'extrait du texte.
 * Les familles de mots interdits communes aux v1 et v2 restent dans `controles-guide.ts`.
 */
import { controlerTexteGuide, normaliserPourControle } from "./guide-contenu";
import { BORNES_GUIDE_V2, textesControlesV2, type ContenuGuideV2 } from "./guide-contenu-v2";
import { REFERENTIEL_CHIFFRES, urlSourceAutorisee, type EntreeReferentiel } from "./referentiel-chiffres";

export interface DefautGuideV2 {
  code: string;
  message: string;
}
export interface ResultatControleGuideV2 {
  ok: boolean;
  defauts: DefautGuideV2[];
}
export interface OptionsControleV2 {
  /** Horloge injectée : jamais lue ici. */
  maintenant: Date;
  referentiel?: readonly EntreeReferentiel[];
}

/** Seuils des contrôles v2 (en plus des bornes de `BORNES_GUIDE_V2`, dont les minimums et maximums de listes). */
export const SEUILS_CONTROLE_V2 = {
  chapitreCarMin: 1500,
  metiersDistinctsMin: 3,
  exempleCarMin: 400,
  modelesCarMin: 250,
  modelesMin: 3,
  faqReponseCarMin: 200,
  erreurCorrectionCarMin: 80,
  motsParPhraseMoyenneMax: 25,
  motsParPhraseMax: 45,
  motsPhraseRepetee: 12,
  pagesMin: 12,
  pagesMax: 20,
  carParPage: 2300,
  pagesFixes: 5,
  chiffreMoisMax: 36,
} as const;

const S = SEUILS_CONTROLE_V2;
const B = BORNES_GUIDE_V2;

/** Pages estimées : 5 + total ÷ 2300 (sans arrondi). */
export function estimerPagesV2(totalCaracteres: number): number {
  return S.pagesFixes + totalCaracteres / S.carParPage;
}

const longueur = (...t: readonly string[]): number => t.reduce((n, x) => n + x.length, 0);

/** Texte rédigé d'un chapitre. */
function textesChapitre(ch: ContenuGuideV2["chapitres"][number]): string[] {
  return [ch.titre, ch.intro, ...(ch.paragraphes ?? []), ...(ch.etapes ?? []).flatMap((e) => [e.titre, e.texte]), ...(ch.encadres ?? []).flatMap((e) => [e.titre, e.texte]), ...(ch.aRetenir ?? [])];
}

/** Textes en phrases suivies (hors modèles à copier, titres, listes courtes et glossaire) : base de la lisibilité. */
function textesProse(c: ContenuGuideV2): string[] {
  return [
    c.promesse,
    c.pourQui,
    c.diagnostic?.consigne ?? "",
    ...(c.chapitres ?? []).flatMap((ch) => [ch.intro, ...(ch.paragraphes ?? []), ...(ch.etapes ?? []).map((e) => e.texte), ...(ch.encadres ?? []).map((e) => e.texte)]),
    ...(c.exemplesMetiers ?? []).flatMap((e) => [e.situation, e.demarche, e.effetObserve]),
    ...(c.erreurs ?? []).map((e) => e.correction),
    ...(c.faq ?? []).map((f) => f.reponse),
    c.conclusion,
  ].filter((t): t is string => typeof t === "string" && t.length > 0);
}

function phrases(t: string): string[] {
  return t
    .split(/(?<=[.!?…])\s+|\n+/u)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}
const mots = (p: string): string[] => p.split(/\s+/u).filter((w) => /[\p{L}\p{N}]/u.test(w));

/** Texte du corps du guide (tout sauf le glossaire), normalisé : sert à retrouver les termes du glossaire. */
function corpsNormalise(c: ContenuGuideV2): string {
  const { general } = textesControlesV2({ ...c, glossaire: [] });
  return general.map(normaliserPourControle).join("\n");
}

const NOMBRES: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12,
  treize: 13, quatorze: 14, quinze: 15, seize: 16, "dix-sept": 17, "dix-huit": 18, "dix-neuf": 19, vingt: 20,
};
const NB = String.raw`(\d{1,2}|dix-sept|dix-huit|dix-neuf|zero|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt)`;
const nombre = (s: string): number => (/^\d/.test(s) ? Number(s) : NOMBRES[s]);
const RACINE = Number.POSITIVE_INFINITY;

/** Tranche de lecture {min, max} (bornes incluses, en nombre de réponses oui) lue dans un seuil rédigé en toutes lettres. */
export function lireSeuilDiagnostic(seuil: string): { min: number; max: number } | null {
  const t = normaliserPourControle(seuil).replace(/\s+/g, " ").trim();
  let m: RegExpExecArray | null;
  if ((m = new RegExp(String.raw`^(?:entre|de)\s+${NB}\s+(?:et|a)\s+${NB}\b`, "u").exec(t))) {
    const a = nombre(m[1]);
    const b = nombre(m[2]);
    return a <= b ? { min: a, max: b } : null;
  }
  if ((m = new RegExp(String.raw`^moins\s+de\s+${NB}\b`, "u").exec(t))) return nombre(m[1]) >= 1 ? { min: 0, max: nombre(m[1]) - 1 } : null;
  if ((m = new RegExp(String.raw`^(?:au\s+plus|jusqu'a)\s+${NB}\b`, "u").exec(t))) return { min: 0, max: nombre(m[1]) };
  if ((m = new RegExp(String.raw`^plus\s+de\s+${NB}\b`, "u").exec(t))) return { min: nombre(m[1]) + 1, max: RACINE };
  if ((m = new RegExp(String.raw`^(?:au\s+moins|a\s+partir\s+de)\s+${NB}\b`, "u").exec(t))) return { min: nombre(m[1]), max: RACINE };
  if ((m = new RegExp(String.raw`^${NB}\s+(?:reponses?\s+)?(?:oui\s+)?ou\s+plus\b`, "u").exec(t))) return { min: nombre(m[1]), max: RACINE };
  if ((m = new RegExp(String.raw`^${NB}\s+(?:reponses?\s+)?(?:oui\s+)?ou\s+moins\b`, "u").exec(t))) return { min: 0, max: nombre(m[1]) };
  return null;
}

/** Texte d'exemple oublié dans un livre (texte NORMALISÉ). Comme en v1, sauf « exemple de texte » : légitime dans une consigne de prompt. */
const TEXTE_EXEMPLE_V2 = /\blorem\b|\bipsum\b|[[{<(]\s*a\s+(?:completer|remplir)\s*[\]}>)]|^\s*a\s+(?:completer|remplir)\s*[.!:]?\s*$|\btodo\b|\bxxx+\b|\btbd\b|\[\s*\.{3}\s*\]|\[\s*…\s*\]/mu;
const URL_LIBRE = /https?:\/\/|www\./iu;
/** Espaces souples (\s+) : un modèle peut contenir des sauts de ligne, « ce guide [saut de ligne] a été généré » doit aussi être refusé. */
export const IA_AUTRICE = /(?:ce|le\s+present)\s+(?:guide|document|texte)\s+(?:a\s+ete\s+)?(?:genere|redige|ecrit)/u;

/** Mois entiers écoulés entre deux dates AAAA-MM-JJ (la date de publication doit tenir dans la fenêtre de 36 mois). */
function dansFenetre(datePublication: string, maintenant: Date): "ok" | "ancien" | "invalide" {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePublication);
  if (!m) return "invalide";
  const pub = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(pub);
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return "invalide";
  const jour = Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate());
  if (pub > jour) return "invalide";
  const limite = Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - S.chiffreMoisMax, maintenant.getUTCDate());
  return pub >= limite ? "ok" : "ancien";
}

/** Contrôle complet d'un guide v2 (familles propres au livre). PUR : mêmes entrées, même sortie. */
export function controlerGuideV2(c: ContenuGuideV2, options: OptionsControleV2): ResultatControleGuideV2 {
  const defauts: DefautGuideV2[] = [];
  const ajouter = (code: string, message: string) => defauts.push({ code, message });
  const referentiel = options.referentiel ?? REFERENTIEL_CHIFFRES;
  const chapitres = c.chapitres ?? [];
  const { general, valeursChiffres } = textesControlesV2({ ...c, chiffres: c.chiffres ?? [] });

  // Densité · longueur totale et pages.
  const total = general.reduce((n, t) => n + t.length, 0) + valeursChiffres.reduce((n, t) => n + t.length, 0);
  if (total < B.totalMin) ajouter("longueur-trop-courte", `Le guide fait moins de ${B.totalMin} caractères.`);
  if (total > B.totalMax) ajouter("longueur-trop-longue", `Le guide dépasse ${B.totalMax} caractères.`);
  const pages = estimerPagesV2(total);
  if (pages < S.pagesMin || pages > S.pagesMax) ajouter("pages-hors-bornes", `Pages estimées hors de ${S.pagesMin} à ${S.pagesMax}.`);

  // Densité · structure des listes.
  const nombreEntre = (code: string, nom: string, n: number, min: number, max: number) => {
    if (n < min || n > max) ajouter(code, `${nom} : ${min} à ${max} attendus.`);
  };
  nombreEntre("resume-nombre", "Puces de résumé", (c.resume ?? []).length, B.resumeMin, B.resumeMax);
  nombreEntre("chapitres-nombre", "Chapitres", chapitres.length, B.chapitresMin, B.chapitresMax);
  chapitres.forEach((ch, i) => {
    const n = i + 1;
    nombreEntre("paragraphes-nombre", `Paragraphes du chapitre ${n}`, (ch.paragraphes ?? []).length, B.paragraphesMin, B.paragraphesMax);
    nombreEntre("encadres-nombre", `Encadrés du chapitre ${n}`, (ch.encadres ?? []).length, B.encadresMin, B.encadresMax);
    nombreEntre("a-retenir-nombre", `Points à retenir du chapitre ${n}`, (ch.aRetenir ?? []).length, B.aRetenirMin, B.aRetenirMax);
    if (longueur(...textesChapitre(ch)) < S.chapitreCarMin) ajouter("chapitre-trop-court", `Le chapitre ${n} fait moins de ${S.chapitreCarMin} caractères.`);
  });
  nombreEntre("checklist-nombre", "Check-list", (c.checklist ?? []).length, B.checklistMin, B.checklistMax);
  nombreEntre("faq-nombre", "FAQ", (c.faq ?? []).length, B.faqMin, B.faqMax);
  nombreEntre("glossaire-nombre", "Glossaire", (c.glossaire ?? []).length, B.glossaireMin, B.glossaireMax);
  nombreEntre("erreurs-nombre", "Erreurs courantes", (c.erreurs ?? []).length, B.erreursMin, B.erreursMax);
  nombreEntre("exemples-nombre", "Exemples de métiers", (c.exemplesMetiers ?? []).length, B.metiersMin, B.metiersMax);
  nombreEntre("modeles-nombre", "Modèles", (c.modeles ?? []).length, B.modelesMin, B.modelesMax);
  nombreEntre("diagnostic-questions-nombre", "Questions du diagnostic", (c.diagnostic?.questions ?? []).length, B.questionsMin, B.questionsMax);

  // Densité · plan de trente jours : 4 semaines, 2 à 4 actions chacune.
  const plan = c.plan30 ?? [];
  if (plan.length !== B.semaines) ajouter("plan30-semaines", `Le plan de trente jours compte ${B.semaines} semaines.`);
  if (plan.some((s) => (s.actions ?? []).length < B.actionsMin || (s.actions ?? []).length > B.actionsMax)) ajouter("plan30-actions", `Chaque semaine du plan compte ${B.actionsMin} à ${B.actionsMax} actions.`);

  // Densité · exemples, modèles, FAQ, erreurs.
  const exemples = c.exemplesMetiers ?? [];
  if (new Set(exemples.map((e) => normaliserPourControle(e.metier).trim())).size < S.metiersDistinctsMin) ajouter("metiers-pas-distincts", `Moins de ${S.metiersDistinctsMin} métiers distincts.`);
  if (exemples.some((e) => longueur(e.situation, e.demarche, e.effetObserve) < S.exempleCarMin)) ajouter("exemple-trop-court", `Un exemple de métier fait moins de ${S.exempleCarMin} caractères.`);
  const modeles = c.modeles ?? [];
  if (modeles.filter((m) => m.texte.length >= S.modelesCarMin).length < S.modelesMin) ajouter("modeles-trop-courts", `Moins de ${S.modelesMin} modèles de ${S.modelesCarMin} caractères ou plus.`);
  if (!modeles.some((m) => m.type === "prompt")) ajouter("modele-prompt-absent", "Aucun modèle de type prompt.");
  if ((c.faq ?? []).some((f) => f.reponse.length < S.faqReponseCarMin)) ajouter("faq-reponse-courte", `Une réponse de FAQ fait moins de ${S.faqReponseCarMin} caractères.`);
  if ((c.erreurs ?? []).some((e) => e.correction.length < S.erreurCorrectionCarMin)) ajouter("erreur-correction-courte", `Une correction d'erreur fait moins de ${S.erreurCorrectionCarMin} caractères.`);

  // Lisibilité.
  const toutes = textesProse(c).flatMap(phrases);
  if (toutes.length > 0) {
    const longueurs = toutes.map((p) => mots(p).length);
    if (longueurs.reduce((a, b) => a + b, 0) / toutes.length > S.motsParPhraseMoyenneMax) ajouter("phrases-trop-longues-en-moyenne", `Plus de ${S.motsParPhraseMoyenneMax} mots par phrase en moyenne.`);
    if (longueurs.some((n) => n > S.motsParPhraseMax)) ajouter("phrase-trop-longue", `Une phrase dépasse ${S.motsParPhraseMax} mots.`);
    const vues = new Set<string>();
    let repetee = false;
    toutes.forEach((p, i) => {
      if (longueurs[i] < S.motsPhraseRepetee) return;
      const cle = normaliserPourControle(p).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (vues.has(cle)) repetee = true;
      vues.add(cle);
    });
    if (repetee) ajouter("phrase-repetee", `Une phrase de ${S.motsPhraseRepetee} mots ou plus est répétée.`);
  }

  // Cohérence · glossaire dans le corps du guide.
  const corps = corpsNormalise(c);
  if ((c.glossaire ?? []).some((g) => !corps.includes(normaliserPourControle(g.terme).trim()))) ajouter("glossaire-terme-absent", "Un terme du glossaire n'apparaît pas dans le corps du guide.");

  // Cohérence · diagnostic : trois tranches de lecture lisibles et sans chevauchement.
  const lecture = c.diagnostic?.lecture ?? [];
  if (lecture.length !== B.paliers) ajouter("diagnostic-paliers", `Le diagnostic compte ${B.paliers} tranches de lecture.`);
  const tranches = lecture.map((l) => lireSeuilDiagnostic(l.seuil));
  if (tranches.some((t) => t === null)) ajouter("diagnostic-seuil-illisible", "Une tranche de lecture du diagnostic n'est pas interprétable.");
  const lues = tranches.filter((t): t is { min: number; max: number } => t !== null);
  if (lues.some((a, i) => lues.some((b, j) => i < j && a.min <= b.max && b.min <= a.max))) ajouter("diagnostic-chevauchement", "Deux tranches de lecture du diagnostic se chevauchent.");

  // Interdits nouveaux : URL, IA autrice, chiffre ou « % » hors `chiffres[]`.
  const textesHorsChiffres = textesControlesV2({ ...c, chiffres: [] }).general;
  if ([...general, ...valeursChiffres].some((t) => URL_LIBRE.test(t))) ajouter("url-dans-le-texte", "Une URL apparaît dans le texte libre.");
  if (general.some((t) => IA_AUTRICE.test(normaliserPourControle(t)))) ajouter("ia-autrice", "Le guide se présente comme rédigé par une IA.");
  if (textesHorsChiffres.some((t) => /\d/u.test(t))) ajouter("chiffre-hors-chiffres", "Un chiffre apparaît hors de la section « chiffres ».");
  if (general.some((t) => t.includes("%"))) ajouter("pourcentage-hors-chiffres", "Un « % » apparaît hors de la valeur d'un chiffre.");
  if (general.some((t) => TEXTE_EXEMPLE_V2.test(normaliserPourControle(t)))) ajouter("texte-exemple", "Texte d'exemple ou à compléter laissé dans le guide.");
  const ctrl = controlerTexteGuide(c);
  if (!ctrl.ok) ajouter("mot-interdit-guide", `Mot interdit dans un guide (règle « ${ctrl.regle} »).`);

  // Chiffres reliés au référentiel.
  const chiffres = c.chiffres ?? [];
  if (chiffres.length > B.chiffresMax) ajouter("chiffres-nombre", `Au plus ${B.chiffresMax} chiffres.`);
  if (new Set(chiffres.map((x) => x.ref)).size !== chiffres.length) ajouter("chiffre-ref-en-double", "Une référence de chiffre est utilisée deux fois.");
  for (const x of chiffres) {
    const e = referentiel.find((r) => r.id === x.ref);
    if (!e) {
      ajouter("chiffre-ref-inconnue", "Un chiffre ne correspond à aucune entrée du référentiel.");
      continue;
    }
    if (x.valeur !== e.valeur || x.libelle !== e.libelle || x.source !== e.source || x.url !== e.url || x.datePublication !== e.datePublication) ajouter("chiffre-different-referentiel", "Un chiffre diffère de son entrée du référentiel.");
    const fenetre = dansFenetre(x.datePublication, options.maintenant);
    if (fenetre === "ancien") ajouter("chiffre-trop-ancien", `Un chiffre date de plus de ${S.chiffreMoisMax} mois.`);
    if (fenetre === "invalide") ajouter("chiffre-date-invalide", "La date de publication d'un chiffre est invalide.");
    if (!urlSourceAutorisee(x.url)) ajouter("chiffre-url-refusee", "La source d'un chiffre n'est pas en https sur un domaine autorisé.");
  }

  return { ok: defauts.length === 0, defauts };
}

/**
 * Projection v1 d'un guide v2 (titre + une section par chapitre + une section « divers »), SANS `chiffres[].valeur` :
 * permet de réutiliser les familles (a) à (f) de `controles-guide.ts` sur tous les textes du livre.
 */
export function projeterGuideV2EnV1(c: ContenuGuideV2): { titre: string; sections: { titre: string; paragraphes: string[]; puces: string[] }[] } {
  const { general } = textesControlesV2({ ...c, chiffres: c.chiffres ?? [] });
  const deChapitres = new Set<string>();
  const sections = (c.chapitres ?? []).map((ch) => {
    const t = textesChapitre(ch);
    t.forEach((x) => deChapitres.add(x));
    return { titre: ch.titre, paragraphes: t.slice(1), puces: [] as string[] };
  });
  const reste = general.filter((t) => !deChapitres.has(t));
  return { titre: c.titre, sections: [...sections, { titre: "Autres parties du guide", paragraphes: reste.length > 0 ? reste : [c.titre], puces: [] }] };
}
