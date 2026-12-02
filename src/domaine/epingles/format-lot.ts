/**
 * Format de l'import en lot d'épingles, version 1 (PUR). Un lot = un JSON ; chaque épingle est contrôlée ligne par ligne :
 * une ligne fausse est refusée avec sa raison, les autres passent ; un fichier de mauvaise forme n'écrit rien.
 *
 * { "version": 1, "epingles": [{ "cle"?, "titre", "description", "premierCommentaire"?, "url", "tableau", "texteAlternatif", "contenuIA", "image" }] }
 */
import { z } from "zod";
import { motsInterditsEnvoiZernio } from "../../fournisseurs/publication/mots-interdits-envoi";
import { lienDuSite, lienPageVide, MESSAGE_PAGE_VIDE } from "../../fournisseurs/publication/liens-du-site";
import { ALT_MAX_PINTEREST, DESCRIPTION_EPINGLE_MAX, TITRE_EPINGLE_MAX } from "../../fournisseurs/publication/epingle-limites";
import { contientPrix } from "./prix";
import { raisonsQualiteEpingle } from "./qualite-texte";

export const LOT_EPINGLES_LIGNES_MAX = 500;
export const LOT_EPINGLES_OCTETS_MAX = 1024 * 1024;
export const NOM_IMAGE_EPINGLE = /^[\w.-]{1,120}\.(jpe?g|png|webp)$/i;

export interface EpingleDuLot {
  /**
   * Clé fournie (facultative) : elle sert à reconnaître une épingle déjà importée. Une image neuve donne en revanche une
   * épingle neuve, avec sa propre clé unique `ep2-…` : fournir une ancienne clé ne bloque pas un nouvel import.
   */
  cle?: string;
  titre: string;
  description: string;
  /**
   * Premier commentaire (facultatif). Au réimport d'une épingle déjà là : fourni (non vide), il remplace l'ancien ;
   * absent ou vide, l'ancien est conservé.
   */
  premierCommentaire?: string;
  /** Mot-clé de l'article (lignes d'article) : active les contrôles de qualité stricts (Q1a). */
  motCle?: string;
  url: string;
  tableau: string;
  texteAlternatif: string;
  contenuIA: boolean;
  image: string;
}

export interface LigneLue {
  /** Numéro de la ligne (la première est la 1). */
  numero: number;
  epingle?: EpingleDuLot;
  /** Raisons du refus de CETTE ligne (le reste du lot passe). */
  erreurs: string[];
}

/**
 * Déclarations FACULTATIVES du lot pour le site (St-1) : `surSite`, `sourceImage`, `personne`. Absentes = lot inchangé.
 * Rien n'est envoyé au site ici : elles sont seulement lues (et lues de travers = erreur du fichier).
 */
/** Source Unsplash, selon le contrat du plan (§ 2.2) : tiers, photographe, adresse https de la photo et licence, tous obligatoires. */
export const schemaSourceTiers = z.object({
  genre: z.literal("tiers"),
  photographe: z.string().trim().min(1, "photographe : nom obligatoire"),
  urlPhoto: z.string().trim().url("urlPhoto : adresse https attendue").refine((u) => u.startsWith("https://"), "urlPhoto : adresse https attendue"),
  licence: z.literal("unsplash", { message: "licence : « unsplash » attendue" }),
}).strict();

export const schemaDeclarationsLot = z.object({
  surSite: z.union([z.literal(true), z.literal("infographie-sans-personne")]).optional(),
  sourceImage: z.union([z.enum(["maison", "photo-williams"]), schemaSourceTiers]).optional(),
  personne: z.enum(["williams", "aucune"]).optional(),
}).strict();
export type DeclarationsLot = z.infer<typeof schemaDeclarationsLot>;

export type LotLu = { ok: true; lignes: LigneLue[]; declarations?: DeclarationsLot } | { ok: false; erreur: string };

const normaliser = (s: string): string => s.replace(/\s+/g, " ").trim();
const sansMotInterdit = (s: string) => motsInterditsEnvoiZernio(s).length === 0;
/**
 * Décode un lien pour y chercher un prix, en boucle (3 fois au plus) : un lien doublement encodé ne cache pas un prix.
 * Avant chaque décodage, un « % » isolé est échappé en « %25 » : sans cela le décodage échouerait et le lien serait
 * contrôlé encore encodé (un prix encodé passerait). Un lien mal encodé rend le texte décodé jusqu'ici, sans lever.
 */
const lienDecode = (u: string): string => {
  let texte = u;
  for (let i = 0; i < 3; i++) {
    texte = texte.replace(/%(?![0-9A-Fa-f]{2})/g, "%25");
    let suivant: string;
    try {
      suivant = decodeURIComponent(texte);
    } catch {
      return texte;
    }
    if (suivant === texte) return texte;
    texte = suivant;
  }
  return texte;
};

/** Schéma d'UNE ligne ; le domaine du site (réglage) sert à contrôler le lien. */
export function schemaEpingle(domaineSite: string) {
  return z
    .object({
      cle: z.string().trim().regex(/^[A-Za-z0-9_-]{1,80}$/, "clé : lettres, chiffres, - et _ (80 au plus)").optional(),
      titre: z.string().transform(normaliser).pipe(z.string().min(1, "titre vide").max(TITRE_EPINGLE_MAX, `titre : ${TITRE_EPINGLE_MAX} signes au plus`).refine(sansMotInterdit, "titre : mot interdit").refine((s) => !contientPrix(s), "titre : prix interdit")),
      description: z.string().trim().min(1, "description vide").max(DESCRIPTION_EPINGLE_MAX, `description : ${DESCRIPTION_EPINGLE_MAX} signes au plus`).refine(sansMotInterdit, "description : mot interdit").refine((s) => !contientPrix(s), "description : prix interdit"),
      premierCommentaire: z.string().transform(normaliser).pipe(z.string().max(2000, "premier commentaire : 2000 signes au plus").refine(sansMotInterdit, "premier commentaire : mot interdit").refine((s) => !contientPrix(s), "premier commentaire : prix interdit")).optional(),
      motCle: z.string().transform(normaliser).pipe(z.string().min(2, "mot-clé trop court").max(80, "mot-clé : 80 signes au plus").refine(sansMotInterdit, "mot-clé : mot interdit").refine((s) => !contientPrix(s), "mot-clé : prix interdit")).optional(),
      url: z.string().trim().max(2000, "lien trop long").refine((u) => lienDuSite(u, domaineSite), "lien : https vers le site, domaine exact, sans identifiants ni port").refine((u) => !lienPageVide(u), MESSAGE_PAGE_VIDE).refine((u) => !contientPrix(lienDecode(u)), "lien : prix interdit").refine(sansMotInterdit, "lien : mot interdit"),
      tableau: z.string().trim().min(1, "tableau manquant"),
      texteAlternatif: z.string().transform(normaliser).pipe(z.string().min(1, "texte alternatif vide").max(ALT_MAX_PINTEREST, `texte alternatif : ${ALT_MAX_PINTEREST} signes au plus`).refine(sansMotInterdit, "texte alternatif : mot interdit").refine((s) => !contientPrix(s), "texte alternatif : prix interdit")),
      contenuIA: z.boolean({ message: "contenuIA : vrai ou faux, obligatoire" }),
      image: z.string().trim().regex(NOM_IMAGE_EPINGLE, "image : nom de fichier .jpg, .png ou .webp (pas d'adresse)"),
    })
    .strict();
}

/** Lit le JSON du lot : forme du fichier d'abord (sinon rien n'est lu), puis chaque ligne. Ne lève jamais. */
export function lireLotEpingles(brut: string, domaineSite: string): LotLu {
  if (new TextEncoder().encode(brut).length > LOT_EPINGLES_OCTETS_MAX) return { ok: false, erreur: "Le fichier dépasse 1 Mo." };
  let json: unknown;
  try {
    json = JSON.parse(brut);
  } catch {
    return { ok: false, erreur: "Le fichier n'est pas un JSON lisible." };
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) return { ok: false, erreur: "Le fichier doit être un objet { version, epingles }." };
  const o = json as Record<string, unknown>;
  if (o.version !== 1) return { ok: false, erreur: "Version du format : 1 attendue." };
  if (!Array.isArray(o.epingles)) return { ok: false, erreur: "« epingles » doit être une liste." };
  if (o.epingles.length === 0) return { ok: false, erreur: "Le lot est vide." };
  if (o.epingles.length > LOT_EPINGLES_LIGNES_MAX) return { ok: false, erreur: `Au plus ${LOT_EPINGLES_LIGNES_MAX} épingles par lot.` };
  let declarations: DeclarationsLot | undefined;
  // Un lot déjà enregistré peut porter « surSite: false » ou « personne: null » : traité comme absent (jamais refusé).
  const lu = (v: unknown) => (v === false || v === null ? undefined : v);
  const brutes = { surSite: lu(o.surSite), sourceImage: lu(o.sourceImage), personne: lu(o.personne) };
  if (brutes.surSite !== undefined || brutes.sourceImage !== undefined || brutes.personne !== undefined) {
    const d = schemaDeclarationsLot.safeParse(brutes);
    if (!d.success) return { ok: false, erreur: `Déclarations du lot pour le site : ${d.error.issues.map((x) => `${x.path.join(".") || "valeur"} — ${x.message}`).join(" ; ")}` };
    declarations = d.data;
  }
  const schema = schemaEpingle(domaineSite);
  const lignes = o.epingles.map((brute, i): LigneLue => {
    const r = schema.safeParse(brute);
    if (!r.success) return { numero: i + 1, erreurs: r.error.issues.map((x) => x.message) };
    const raisons = raisonsQualiteEpingle(r.data);
    return raisons.length > 0 ? { numero: i + 1, erreurs: raisons } : { numero: i + 1, epingle: r.data as EpingleDuLot, erreurs: [] };
  });
  return declarations ? { ok: true, lignes, declarations } : { ok: true, lignes };
}
