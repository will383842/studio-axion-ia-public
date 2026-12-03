/**
 * GUIDES PDF (T11, PR 2) · relecture d'un guide par une seconde IA, avec réécritures bornées. Service PUR côté dépendances :
 * les deux appels IA (relecteur, rédacteur) sont injectés, ce module ne touche ni réseau, ni base, ni clé, ni horloge.
 * INERTE : rien ne l'appelle encore (la PR 3 le branchera dans la boucle de fond).
 *
 * Chaîne : 1) contrôles purs (`controlerGuideComplet`) ; 2) relecture par une 2e IA (réponse JSON {ok, defauts[]}) ;
 * 3) si défauts : réécriture ciblée par l'IA rédactrice avec la liste des défauts, puis on recontrôle, AU PLUS 2 réécritures ;
 * 4) toujours pas bon : {etat:'alerte', raisons[]} (le guide n'est PAS envoyé), sinon {etat:'valide', contenu}.
 * Le verdict pur fait loi : si le contrôle pur échoue, le guide n'est jamais valide, même si l'IA relectrice dit OK.
 * Bornes d'appels : on relit après CHAQUE réécriture (aucun guide non relu n'est validé), donc au plus
 * MAX_REECRITURES + 1 relectures et MAX_REECRITURES réécritures (3 + 2).
 * Ne lève jamais : réponse illisible = alerte ; appel qui lève (argent, plafond, clé, panne) = « indisponible » (pas un verdict).
 */
import { estGuideV2, schemaContenuGuide, type ContenuGuide, type ContenuGuideTout } from "./guide-contenu";
import { hydraterChiffresBruts } from "./referentiel-chiffres";
import { schemaContenuGuideV2 } from "./guide-contenu-v2";
import { controlerGuideComplet, type DefautGuide } from "./controles-guide";

export const MAX_REECRITURES = 2;
const MAX_DEFAUTS_IA = 20;
const MAX_CAR_DEFAUT = 300;

/** Consigne du relecteur. Ne cite jamais les mots interdits d'un bloc : elle décrit les règles. */
export const CONSIGNE_RELECTEUR = [
  "Vous êtes relecteur d'un guide pratique destiné aux dirigeants de PME, pour la marque Studio Axion IA.",
  "Vérifiez : exactitude des informations ; ton adapté à un dirigeant de PME (clair, sobre, vouvoiement) ; aucun prix ni montant ; aucun chiffre ou statistique non sourcé ; aucun faux témoignage ni citation inventée ; jamais de mention indiquant que le texte a été produit par une IA ; jamais de nom de ville.",
  'Répondez UNIQUEMENT par un objet JSON {"ok": true|false, "defauts": ["description courte de chaque défaut"]}. "ok" vaut true seulement si "defauts" est vide. N\'ajoutez aucun texte autour.',
].join("\n");

/** Consigne de la réécriture ciblée (IA rédactrice). */
export const CONSIGNE_REECRITURE = [
  "Vous corrigez un guide pratique en français pour la marque Studio Axion IA. Corrigez UNIQUEMENT les défauts listés, sans rien ajouter de risqué.",
  "Gardez vouvoiement, structure et sujet. Aucun prix, aucun chiffre non sourcé, aucun témoignage, aucune ville, aucune mention d'IA.",
  'Répondez UNIQUEMENT par un objet JSON {"titre": "...", "sections": [{"titre": "...", "paragraphes": ["..."], "puces": ["..."]}]}, sans texte autour.',
].join("\n");

/** Critères notés par le relecteur d'un guide « livre » (v2), de 1 à 5. Une note de 3 ou moins impose une réécriture. */
export const CRITERES_RELECTURE_V2 = ["exactitude", "ton", "clarte", "utilite", "prudence"] as const;
export const NOTE_MAX_REECRITURE_V2 = 3;

/** Consigne du relecteur d'un guide « livre » : notes par critère, jamais de mot interdit cité. */
export const CONSIGNE_RELECTEUR_V2 = [
  "Vous êtes relecteur exigeant d'un guide pratique au format livre, destiné aux dirigeants de PME, pour la marque Studio Axion IA.",
  "Notez le guide de 1 (très insuffisant) à 5 (excellent) sur cinq critères : « exactitude » (informations justes, rien d'inventé) ; « ton » (clair, sobre, vouvoiement, adapté à un dirigeant) ; « clarte » (structure, phrases courtes, progression) ; « utilite » (exemples, modèles et plan d'action concrets, réutilisables) ; « prudence » (aucune promesse de résultat, aucun prix, aucun chiffre ni pourcentage hors de la section « chiffres », aucun faux témoignage, aucune mention d'IA autrice, aucune ville).",
  'Répondez UNIQUEMENT par un objet JSON {"notes": {"exactitude": 1-5, "ton": 1-5, "clarte": 1-5, "utilite": 1-5, "prudence": 1-5}, "defauts": ["description courte de chaque défaut à corriger"]}, sans texte autour. Les cinq notes sont obligatoires (entiers).',
].join("\n");

/** Consigne de la réécriture ciblée d'un guide « livre » (v2). */
export const CONSIGNE_REECRITURE_V2 = [
  "Vous corrigez un guide pratique au format livre, en français, pour la marque Studio Axion IA. Corrigez UNIQUEMENT les défauts listés, sans rien ajouter de risqué, et rendez le guide ENTIER.",
  "Gardez vouvoiement, structure, sujet et le schéma JSON (« schema »: 2, mêmes clés, mêmes bornes). Gardez la section « chiffres » telle quelle. Aucun chiffre ni « % » hors de la section « chiffres », aucun prix, aucun témoignage, aucune ville, aucune mention d'IA, aucune URL dans le texte.",
  "Répondez UNIQUEMENT par l'objet JSON complet du guide corrigé, sans texte autour.",
].join("\n");

export type FormatRelecture = "v1" | "v2";

export interface DepsRelectureGuide {
  /** Seconde IA : reçoit la consigne et le guide, rend le texte brut de sa réponse. `format` : « v2 » pour un guide livre (modèle et budget propres). */
  relire: (requete: { consigne: string; guide: string; format?: FormatRelecture }) => Promise<string>;
  /** IA rédactrice : reçoit la consigne, le guide et les défauts, rend le texte brut du guide corrigé (JSON). */
  reecrire: (requete: { consigne: string; guide: string; defauts: string[]; format?: FormatRelecture }) => Promise<string>;
}

export type ResultatRelectureGuide =
  | { etat: "valide"; contenu: ContenuGuideTout; reecritures: number }
  | { etat: "alerte"; raisons: string[]; reecritures: number }
  /** L'appel a levé (refus d'argent, plafond, clé absente, panne) : ce n'est PAS un verdict, rien ne doit être gardé. */
  | { etat: "indisponible"; reecritures: number };

/** Extrait le premier objet JSON d'un texte (tolère clôtures ``` et texte autour). */
function lireJson(brut: unknown): unknown {
  if (typeof brut !== "string") throw new Error("texte");
  const debut = brut.indexOf("{");
  const fin = brut.lastIndexOf("}");
  if (debut < 0 || fin <= debut) throw new Error("json");
  return JSON.parse(brut.slice(debut, fin + 1));
}

/** Réponse du relecteur → liste de défauts, ou null si illisible. `ok` sans défaut = guide accepté par l'IA. */
function lireVerdictRelecteur(brut: unknown): string[] | null {
  try {
    const v = lireJson(brut) as { ok?: unknown; defauts?: unknown };
    if (!v || typeof v.ok !== "boolean" || !Array.isArray(v.defauts)) return null;
    // Défauts non chaînes ou vides : réponse illisible (jamais filtrés vers []).
    if (!v.defauts.every((d) => typeof d === "string" && d.trim() !== "")) return null;
    const defauts = (v.defauts as string[]).map((d) => d.trim().slice(0, MAX_CAR_DEFAUT)).slice(0, MAX_DEFAUTS_IA);
    if (v.ok) return defauts.length === 0 ? [] : defauts; // ok:true avec défauts : jamais valide
    return defauts.length > 0 ? defauts : ["Le relecteur refuse le guide sans préciser de défaut."];
  } catch {
    return null;
  }
}

/** Réponse du relecteur d'un guide livre → défauts (vide = accepté), ou null si illisible : cinq notes entières de 1 à 5 exigées. */
function lireVerdictRelecteurV2(brut: unknown): string[] | null {
  try {
    const v = lireJson(brut) as { notes?: unknown; defauts?: unknown };
    if (!v || typeof v.notes !== "object" || v.notes === null || Array.isArray(v.notes)) return null;
    if (v.defauts !== undefined && (!Array.isArray(v.defauts) || !v.defauts.every((d) => typeof d === "string"))) return null;
    const notes = v.notes as Record<string, unknown>;
    const bas: string[] = [];
    for (const c of CRITERES_RELECTURE_V2) {
      const n = notes[c];
      if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 5) return null;
      if (n <= NOTE_MAX_REECRITURE_V2) bas.push(`Critère « ${c} » noté ${n} sur 5.`);
    }
    if (bas.length === 0) return [];
    const precis = ((v.defauts as string[] | undefined) ?? []).map((d) => d.trim().slice(0, MAX_CAR_DEFAUT)).filter((d) => d !== "").slice(0, MAX_DEFAUTS_IA);
    return [...bas, ...precis];
  } catch {
    return null;
  }
}

const decrire = (d: DefautGuide): string => `[${d.code}] ${d.message}`;

/** Relit un guide et le réécrit au plus `MAX_REECRITURES` fois. Ne lève jamais. */
export async function relireGuide(contenuInitial: ContenuGuideTout, deps: DepsRelectureGuide): Promise<ResultatRelectureGuide> {
  let contenu = contenuInitial;
  const v2 = estGuideV2(contenuInitial);
  const format: FormatRelecture = v2 ? "v2" : "v1";
  let reecritures = 0;
  for (;;) {
    // 1) contrôles purs : le verdict pur fait loi.
    let defauts: string[] = controlerGuideComplet(contenu).defauts.map(decrire);
    // 2) relecteur IA, seulement si le contrôle pur passe (inutile de payer sinon).
    if (defauts.length === 0) {
      let verdict: string[] | null;
      try {
        const brut = await deps.relire(v2 ? { consigne: CONSIGNE_RELECTEUR_V2, guide: JSON.stringify(contenu), format } : { consigne: CONSIGNE_RELECTEUR, guide: JSON.stringify(contenu) });
        verdict = v2 ? lireVerdictRelecteurV2(brut) : lireVerdictRelecteur(brut);
      } catch {
        return { etat: "indisponible", reecritures };
      }
      if (verdict === null) return { etat: "alerte", raisons: ["Réponse du relecteur IA illisible."], reecritures };
      if (verdict.length === 0) return { etat: "valide", contenu, reecritures };
      defauts = verdict.map((d) => `[relecture-ia] ${d}`);
    }
    // 3) réécriture ciblée, bornée.
    if (reecritures >= MAX_REECRITURES) return { etat: "alerte", raisons: defauts, reecritures };
    reecritures += 1;
    let brut: string;
    try {
      brut = await deps.reecrire(v2 ? { consigne: CONSIGNE_REECRITURE_V2, guide: JSON.stringify(contenu), defauts, format } : { consigne: CONSIGNE_REECRITURE, guide: JSON.stringify(contenu), defauts });
    } catch {
      return { etat: "indisponible", reecritures };
    }
    try {
      const lu = lireJson(brut);
      const analyse = v2 ? schemaContenuGuideV2.safeParse(hydraterChiffresBruts(lu)) : schemaContenuGuide.safeParse(lu);
      if (!analyse.success) return { etat: "alerte", raisons: [...defauts, "Réécriture illisible ou hors format."], reecritures };
      contenu = analyse.data;
    } catch {
      return { etat: "alerte", raisons: [...defauts, "Réécriture illisible ou hors format."], reecritures };
    }
  }
}
