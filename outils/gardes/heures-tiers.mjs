// [TIERS-L1] Module pur : heures pleines DeepSeek, prix, solde et choix du fournisseur.
// Aucun réseau, aucun accès disque. Seulement des méthodes UTC (getUTC*).
// Une copie à l'identique vit dans le dépôt privé de la file d'attente ; les vecteurs de test sont communs.

/** Plages pleines, en heures UTC, du lundi au vendredi : [début, fin[. */
export const PLEINES = [[1, 4], [6, 10]];

/**
 * Week-ends OUVRÉS en Chine (rattrapages de fêtes), traités comme un lundi-vendredi.
 * Format "AAAA-MM-JJ" (date UTC). Les fériés chinois en semaine RESTENT pleins.
 * À remplir depuis l'annonce officielle du Conseil des affaires de l'État (source en commentaire).
 * Rien n'est deviné : tableaux vides tant que le point ouvert n'est pas vérifié.
 * Année absente de cet objet : week-ends creux (voir anneeCouverte).
 */
export const JOURS_PLEINS_EXTRA = { 2026: [], 2027: [] };

/** Délais des jobs (minutes) : timeout-minutes du job plus 10 min (attente et choix). */
export const MARGE_CODER = 90;
export const MARGE_PR = 50;

export const MODELES_DEEPINFRA_PERMIS = ["deepseek-ai/DeepSeek-V4.1-Flash"];

/** USD par million de jetons, heures creuses. */
export const PRIX_DEEPSEEK = {
  flash: { entree: 0.15, cache: 0.003, sortie: 0.6 },
  pro: { entree: 0.66, cache: 0.022, sortie: 1.98 },
};
const doubler = (p) => ({ entree: p.entree * 2, cache: p.cache * 2, sortie: p.sortie * 2 });
/** Repli prudent : prix doublés (la comparaison favorise alors DeepInfra, le coût est surestimé). */
export const PRIX_DEEPSEEK_REPLI = {
  flash: doubler(PRIX_DEEPSEEK.flash),
  pro: doubler(PRIX_DEEPSEEK.pro),
};
export const PRIX_DEEPINFRA_REPLI = { entree: 0.14, cache: 0.0042, sortie: 0.42 };

/**
 * Millions de jetons par run, MESURÉS le 29/11/2026 : moyenne de 8 runs DeepSeek Flash réussis du Studio
 * (artefacts de résultat, hors essai court), champ usage : entrée 78,9 k, cache lu 3 003 k, sortie 44,7 k.
 * Le cache écrit est nul sur tous les runs.
 */
export const PROFIL_DEFAUT = { entree: 0.079, cache: 3.0, sortie: 0.045 };

/** Solde minimal (USD) pour lancer un run. */
export const COUT_PREVU = { flash: 0.4, pro: 2.5 };

const MIN = 60000;
const DEEPINFRA_FLASH = MODELES_DEEPINFRA_PERMIS[0];

export function anneeCouverte(d) {
  return Object.prototype.hasOwnProperty.call(JOURS_PLEINS_EXTRA, String(d.getUTCFullYear()));
}

function cle(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

function jourPlein(d) {
  const j = d.getUTCDay();
  if (j >= 1 && j <= 5) return true;
  const extra = JOURS_PLEINS_EXTRA[String(d.getUTCFullYear())];
  return Array.isArray(extra) && extra.includes(cle(d));
}

/** Vrai si la minute de `d` (UTC) est en heure pleine DeepSeek. */
export function estPleine(d) {
  if (!jourPlein(d)) return false;
  const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  return PLEINES.some(([a, b]) => m >= a * 60 && m < b * 60);
}

/** Faux si une seule minute de [d, d + dureeMin] (bornes incluses) est pleine. */
export function deepseekAutorise(d, dureeMin) {
  const t0 = d.getTime();
  for (let k = 0; k <= dureeMin; k++) {
    if (estPleine(new Date(t0 + k * MIN))) return false;
  }
  return true;
}

/** Plus petit t >= d (à la minute) tel que deepseekAutorise(t, dureeMin). null au-delà de 9 jours. */
export function prochaineFenetre(d, dureeMin) {
  if (deepseekAutorise(d, dureeMin)) return new Date(d.getTime());
  const base = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const jours = Array.from({ length: 10 }, (_, j) => j);
  const cand = jours
    .flatMap((j) => PLEINES.map(([, b]) => base + j * 86400000 + b * 3600000))
    .filter((t) => t > d.getTime())
    .sort((x, y) => x - y);
  for (const t of cand) {
    const c = new Date(t);
    if (deepseekAutorise(c, dureeMin)) return c;
  }
  return null;
}

/** Prix DeepSeek du moment : doublés en heures pleines. null si la gamme est inconnue. */
export function prixDeepseek(gamme, d) {
  const p = PRIX_DEEPSEEK[gamme];
  if (!p) return null;
  return estPleine(d) ? doubler(p) : { ...p };
}

const fini = (x) => typeof x === "number" && Number.isFinite(x);

/** Lit la réponse publique DeepInfra. Un `discount` absent vaut 0 (fin de promo). Autre champ absent : null. */
export function prixDeepinfra(json) {
  const p = json && typeof json === "object" ? json.pricing : null;
  if (!p || typeof p !== "object") return null;
  const discount = p.discount === undefined || p.discount === null ? 0 : p.discount;
  if (!fini(discount) || discount < 0 || discount >= 1) return null;
  if (!fini(p.cents_per_input_token) || !fini(p.cents_per_output_token) || !fini(p.rate_per_input_token_cached)) return null;
  const k = 1e4 * (1 - discount);
  const entree = p.cents_per_input_token * k;
  return { entree, cache: entree * p.rate_per_input_token_cached, sortie: p.cents_per_output_token * k };
}

/** Coût estimé d'un run (USD) : somme profil × prix. */
export function coutEstime(prix, profil = PROFIL_DEFAUT) {
  const pr = profil ?? PROFIL_DEFAUT;
  return pr.entree * prix.entree + pr.cache * prix.cache + pr.sortie * prix.sortie;
}

/** solde = {etat: "ok"|"vide"|"inconnu", usd: nombre|null}. */
export function soldeOk(solde, seuil) {
  return !!solde && solde.etat === "ok" && fini(solde.usd) && solde.usd >= seuil;
}

/** Énumération fermée des raisons. */
export const RAISONS_PERMISES = Object.freeze([
  "heure-pleine", "solde-ds", "solde-di", "soldes-vides", "deepinfra-pro-interdit",
  "modele-hors-liste", "relecteur-incompatible", "kimi-epuise", "entree-invalide",
]);

const sortie = (decision, fournisseur, modele, relecteur, raison) => ({ decision, fournisseur, modele, relecteur, raison });
const refus = (raison) => sortie("refus", "aucun", "", "", raison);
const reporte = (raison) => sortie("reporte", "aucun", "", "", raison);

const estRelecteurDS = (r) => r.startsWith("deepseek-") && r !== DEEPINFRA_FLASH;

/**
 * Décide du fournisseur d'un run. `prixDI` = prix déjà lus (prixDeepinfra) ou null ;
 * `relectureTierce` est accepté pour compatibilité et n'influence pas le choix.
 */
export function choisir(e) {
  const x = e && typeof e === "object" ? e : {};
  const maintenant = x.maintenant instanceof Date ? x.maintenant : new Date(x.maintenant);
  const gamme = x.gamme;
  const fournisseur = x.fournisseur;
  const modele = typeof x.modele === "string" ? x.modele : "";
  const rel = typeof x.relecteur === "string" ? x.relecteur : "";
  const pr = typeof x.pr === "string" ? x.pr : "";
  if (Number.isNaN(maintenant.getTime())) return refus("entree-invalide");
  if (gamme !== "flash" && gamme !== "pro") return refus("entree-invalide");
  if (!["auto", "deepseek", "deepinfra", "kimi"].includes(fournisseur)) return refus("entree-invalide");

  const relPro = rel === "deepseek-v4-pro";
  const modeleDS = gamme === "pro"
    ? (estRelecteurDS(modele) ? modele : "deepseek-v4-pro")
    : (estRelecteurDS(modele) && modele !== "deepseek-v4-pro" ? modele : "deepseek-flash");
  const seuilDS = gamme === "pro" || relPro ? COUT_PREVU.pro : COUT_PREVU.flash;
  const seuilDI = COUT_PREVU.flash;

  // Refus dur : jamais DeepInfra en Pro, à toute heure, quel que soit le solde.
  if (fournisseur === "deepinfra" && gamme === "pro") return refus("deepinfra-pro-interdit");

  const chezDeepseek = (marge) => {
    if (!deepseekAutorise(maintenant, marge)) return reporte("heure-pleine");
    if (!soldeOk(x.soldeDS, seuilDS)) return reporte("solde-ds");
    return sortie("ok", "deepseek", modeleDS, rel, "");
  };

  // Mode PR : DeepSeek forcé.
  if (pr !== "") return chezDeepseek(MARGE_PR);

  if (fournisseur === "deepinfra") {
    if (modele !== DEEPINFRA_FLASH) return refus("modele-hors-liste");
    if (rel !== "") {
      if (estRelecteurDS(rel)) return refus("relecteur-incompatible");
      if (rel !== DEEPINFRA_FLASH) return refus("modele-hors-liste");
    }
    if (!soldeOk(x.soldeDI, seuilDI)) return reporte("solde-di");
    return sortie("ok", "deepinfra", DEEPINFRA_FLASH, rel, "");
  }

  if (fournisseur === "deepseek") return chezDeepseek(MARGE_CODER);

  if (fournisseur === "kimi") return sortie("ok", "kimi", modele, rel, "");

  // auto
  if (gamme === "pro" || relPro) return chezDeepseek(MARGE_CODER);
  if (rel !== "") return refus("relecteur-incompatible");

  const creux = deepseekAutorise(maintenant, MARGE_CODER);
  const pDI = x.prixDI ?? PRIX_DEEPINFRA_REPLI;
  const profil = x.profil ?? PROFIL_DEFAUT;
  const dsMoinsCher = creux && coutEstime(prixDeepseek("flash", maintenant), profil) < coutEstime(pDI, profil);
  const ordre = dsMoinsCher ? ["deepseek", "deepinfra"] : ["deepinfra", "deepseek"];
  for (const f of ordre) {
    if (f === "deepseek") {
      if (creux && soldeOk(x.soldeDS, seuilDS)) return sortie("ok", "deepseek", modeleDS, "", "");
    } else if (soldeOk(x.soldeDI, seuilDI)) {
      return sortie("ok", "deepinfra", DEEPINFRA_FLASH, "", "");
    }
  }
  const diKo = !soldeOk(x.soldeDI, seuilDI);
  const dsKo = !soldeOk(x.soldeDS, seuilDS);
  if (creux && diKo && dsKo) return reporte("soldes-vides");
  return reporte(diKo ? "solde-di" : "solde-ds");
}
