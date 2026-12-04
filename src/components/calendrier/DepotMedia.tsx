"use client";

/**
 * CAL-25 : choix d'un fichier (vidéo, PDF, image) pour une entrée. Le fichier part par le dépôt existant (/api/depots) ;
 * ce composant ne fait que le choisir et dire clairement ce qui se passe.
 * Lot 6 : plusieurs fichiers, ordre modifiable, contrôle sur CHAQUE réseau coché, envoi au stockage une seule fois (D11). Un format refusé n'empêche jamais l'ajout.
 */
import { useEffect, useRef, useState } from "react";
import { typeDuMime, verifierFormat } from "@/domaine/calendrier/formats-media";
import { controlerMedias, type MesureFichier } from "@/domaine/calendrier/import-manuel";
import { envoyerFichier } from "@/lib/envoi-multipart";
import { mesurer, pngVersJpeg, type MesureMedia } from "@/lib/mesurer-media";
import type { IdReseau } from "@/domaine/types";
import { ApercuFichiers, type ControleReseau } from "./ApercuFichiers";

export interface FichierChoisi {
  nom: string;
  mime: string;
  taille: number;
  /** Raison en français si le réseau refuse ce format ; l'ajout reste possible en brouillon. */
  formatRefuse?: string;
  /** Le fichier lui-même, pour l'envoi réel au moment de l'ajout. */
  fichier?: File;
  /** Lot 6 : identifiant de liste, mesures prises dans le navigateur, vignette (adresse locale). */
  id?: string;
  mesure?: MesureMedia;
  vignette?: string;
}

export type ResultatEnvoiChoisi =
  | { ok: true; videoId?: string; visuelId?: string; refuse?: string; nonEnvoye?: string };

export const PHRASE_FORMAT_REFUSE = "Le fichier n'a pas été envoyé : format refusé pour ce réseau. L'entrée est créée sans lui, à compléter.";
export const PHRASE_ENVOI_ECHEC = "Le fichier n'a pas été envoyé (connexion) : l'entrée est créée sans lui, à joindre ensuite.";

/**
 * Envoie réellement le fichier choisi (dépôt existant, vers l'entrée du formulaire) et renvoie l'identifiant à rattacher.
 * Un format refusé par le réseau n'est JAMAIS envoyé, et un envoi en échec non plus : dans les deux cas l'ajout continue
 * SANS fichier (un ajout manuel n'est jamais bloqué) et `nonEnvoye` donne la phrase à montrer.
 */
export async function envoyerFichierChoisi(
  fichier: File | null | undefined,
  reseau: IdReseau,
  entiteId: string,
  envoyer: typeof envoyerFichier = envoyerFichier,
): Promise<ResultatEnvoiChoisi> {
  if (!fichier) return { ok: true };
  const v = verifierFormat(reseau, { mime: fichier.type, taille: fichier.size });
  if (!v.ok) return { ok: true, refuse: v.raison, nonEnvoye: `${PHRASE_FORMAT_REFUSE} ${v.raison}` };
  try {
    const { fichierId } = await envoyer(fichier, { typeEntite: "entree", entiteId });
    return typeDuMime(fichier.type) === "video" ? { ok: true, videoId: fichierId } : { ok: true, visuelId: fichierId };
  } catch {
    return { ok: true, nonEnvoye: PHRASE_ENVOI_ECHEC };
  }
}

/* --- Lot 6 : dépôt multi-fichiers ------------------------------------------------------------------------------- */

const MIME_PAR_EXTENSION: Readonly<Record<string, string>> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif",
  mp4: "video/mp4", mov: "video/quicktime", pdf: "application/pdf",
};

/** Type MIME à retenir : celui du navigateur s'il existe ; sinon (HEIC souvent sans type) l'extension du nom. */
export function mimeEffectif(nom: string, type: string): string {
  const t = (type ?? "").trim().toLowerCase();
  if (t) return t;
  const ext = /\.([a-z0-9]+)$/i.exec(nom ?? "")?.[1]?.toLowerCase() ?? "";
  return MIME_PAR_EXTENSION[ext] ?? "";
}

/** Au-delà de ce nombre de pages, LinkedIn peut refuser le document : avertissement seulement. */
export const PAGES_PDF_AVERTIR = 300;

/** Contrôle de l'ensemble des fichiers pour chaque réseau coché (format « fil »). Ne lève jamais. */
export function controlerFichiers(reseaux: readonly IdReseau[], fichiers: readonly FichierChoisi[]): ControleReseau[] {
  if (fichiers.length === 0) return [];
  const mesures: MesureFichier[] = fichiers.map((f) => ({ ...(f.mesure ?? {}), mime: f.mime, taille: f.taille }));
  const avertissements = fichiers.flatMap((f) =>
    f.mime === "application/pdf" && (f.mesure?.pages ?? 0) > PAGES_PDF_AVERTIR
      ? [`${f.nom} : ${f.mesure!.pages} pages, c'est beaucoup. Le réseau peut le refuser.`]
      : [],
  );
  return reseaux.map((reseau) => {
    let c: ReturnType<typeof controlerMedias>;
    try {
      c = controlerMedias(reseau, "fil", mesures);
    } catch {
      c = { ok: false, raisons: ["Ce contenu n'a pas pu être contrôlé."] };
    }
    return c.ok
      ? { reseau, ok: true, aConvertir: c.aConvertir, raisons: [], avertissements }
      : { reseau, ok: false, aConvertir: false, raisons: c.raisons, avertissements };
  });
}

export interface ResultatEnvoiFichiers {
  /** Identifiants de fichier, dans l'ordre choisi ; à rattacher à CHAQUE réseau de `reseauxOk`. */
  fichierIds: string[];
  reseauxOk: IdReseau[];
  /** Réseaux refusés (ou à convertir) avec leurs raisons : leurs créneaux restent des brouillons. */
  refuses: Partial<Record<IdReseau, string[]>>;
  nonEnvoye?: string;
}

const dejaEnvoyes = new WeakMap<File, Map<string, Promise<string>>>();

function envoyerUneFois(fichier: File, entiteId: string, envoyer: typeof envoyerFichier): Promise<string> {
  const parEntite = dejaEnvoyes.get(fichier) ?? new Map<string, Promise<string>>();
  dejaEnvoyes.set(fichier, parEntite);
  let p = parEntite.get(entiteId);
  if (!p) {
    p = envoyer(fichier, { typeEntite: "entree", entiteId }).then((r) => r.fichierId);
    parEntite.set(entiteId, p);
    p.catch(() => parEntite.delete(entiteId)); // un échec n'est pas gardé : un nouvel essai renvoie
  }
  return p;
}

/**
 * D11 : chaque fichier part au stockage UNE SEULE FOIS, quel que soit le nombre de réseaux cochés (et même si on rappelle).
 * Rien ne part si aucun réseau coché ne l'accepte ; un échec d'envoi n'empêche pas l'ajout (`nonEnvoye` dit pourquoi).
 */
export async function envoyerFichiersUneFois(
  fichiers: readonly FichierChoisi[],
  reseaux: readonly IdReseau[],
  entiteId: string,
  envoyer: typeof envoyerFichier = envoyerFichier,
): Promise<ResultatEnvoiFichiers> {
  const aEnvoyer = fichiers.filter((f): f is FichierChoisi & { fichier: File } => !!f.fichier);
  if (aEnvoyer.length === 0) return { fichierIds: [], reseauxOk: [], refuses: {} };
  const controles = controlerFichiers(reseaux, aEnvoyer);
  const refuses: ResultatEnvoiFichiers["refuses"] = {};
  const reseauxOk: IdReseau[] = [];
  for (const c of controles) {
    if (c.ok && !c.aConvertir) reseauxOk.push(c.reseau);
    else refuses[c.reseau] = c.aConvertir ? ["PNG à convertir en JPG d'abord."] : c.raisons;
  }
  if (reseauxOk.length === 0) {
    const raison = Object.values(refuses)[0]?.[0] ?? "";
    return { fichierIds: [], reseauxOk, refuses, nonEnvoye: `${PHRASE_FORMAT_REFUSE} ${raison}`.trim() };
  }
  try {
    const fichierIds: string[] = [];
    for (const f of aEnvoyer) fichierIds.push(await envoyerUneFois(f.fichier, entiteId, envoyer));
    return { fichierIds, reseauxOk, refuses };
  } catch {
    return { fichierIds: [], reseauxOk, refuses, nonEnvoye: PHRASE_ENVOI_ECHEC };
  }
}

/** Garde le type reconnu : un fichier sans type MIME (HEIC) reçoit celui de son extension. */
function normaliser(f: File): File {
  const mime = mimeEffectif(f.name, f.type);
  if (mime === f.type) return f;
  try {
    return new File([f], f.name, { type: mime, lastModified: f.lastModified });
  } catch {
    return f;
  }
}

function adresseVignette(f: File): string | undefined {
  if (!["image/jpeg", "image/png", "image/webp"].includes(f.type) || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return undefined;
  try {
    return URL.createObjectURL(f);
  } catch {
    return undefined;
  }
}

function liberer(url: string | undefined) {
  if (!url) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    /* libération au mieux */
  }
}

const ACCEPTE = "video/mp4,video/quicktime,application/pdf,image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif";

export function DepotMedia({ reseau, reseaux, onMedia, onFichiers }: { reseau: IdReseau; reseaux?: readonly IdReseau[]; onMedia: (f: FichierChoisi | null) => void; onFichiers?: (f: FichierChoisi[]) => void }) {
  const [liste, setListe] = useState<FichierChoisi[]>([]);
  const [annonce, setAnnonce] = useState("");
  const [survol, setSurvol] = useState(false);
  const courant = useRef<FichierChoisi[]>([]);
  const compteur = useRef(0);
  const entrees = useRef(0);
  const demonte = useRef(false);
  const occupeRef = useRef(false);
  const [occupe, setOccupe] = useState(false);
  const cochés = reseaux && reseaux.length ? reseaux : [reseau];

  useEffect(() => {
    demonte.current = false;
    return () => {
      demonte.current = true;
      courant.current.forEach((f) => liberer(f.vignette));
    };
  }, []);

  function maj(nouvelle: FichierChoisi[], phrase?: string) {
    courant.current = nouvelle;
    setListe(nouvelle);
    if (phrase !== undefined) setAnnonce(phrase);
    onFichiers?.(nouvelle);
    onMedia(nouvelle[0] ?? null);
  }

  async function ajouter(fichiers: File[]) {
    if (fichiers.length === 0 || occupeRef.current) return;
    const normaux = fichiers.map(normaliser);
    const mesures = await Promise.all(normaux.map((f) => mesurer(f).catch(() => undefined)));
    if (demonte.current || occupeRef.current) return; // démonté (ou conversion lancée) pendant les mesures : aucune vignette créée
    const nouveaux = normaux.map<FichierChoisi>((f, i) => {
      const v = verifierFormat(cochés[0]!, { mime: f.type, taille: f.size });
      const vignette = adresseVignette(f);
      return {
        id: `f${++compteur.current}`, nom: f.name, mime: f.type, taille: f.size, fichier: f, ...(mesures[i] ? { mesure: mesures[i] } : {}),
        ...(vignette ? { vignette } : {}), ...(v.ok ? {} : { formatRefuse: v.raison }),
      };
    });
    maj([...courant.current, ...nouveaux], `${nouveaux.length} fichier${nouveaux.length > 1 ? "s" : ""} ajouté${nouveaux.length > 1 ? "s" : ""}, ${courant.current.length + nouveaux.length} en tout.`);
  }

  function deplacer(index: number, delta: -1 | 1) {
    const l = [...courant.current];
    const cible = index + delta;
    if (index < 0 || index >= l.length || cible < 0 || cible >= l.length) return;
    [l[index], l[cible]] = [l[cible]!, l[index]!];
    maj(l, `${l[cible]!.nom} : position ${cible + 1} sur ${l.length}.`);
  }

  function retirer(index: number) {
    if (occupeRef.current) return;
    const l = [...courant.current];
    const [parti] = l.splice(index, 1);
    if (!parti) return;
    liberer(parti.vignette);
    maj(l, `${parti.nom} retiré, ${l.length} fichier${l.length > 1 ? "s" : ""} restant${l.length > 1 ? "s" : ""}.`);
  }

  async function convertir() {
    if (occupeRef.current) return;
    occupeRef.current = true;
    setOccupe(true);
    let echecs = 0;
    const remplaces = new Map<string, FichierChoisi>();
    try {
      for (const f of [...courant.current]) {
        const aConvertir = f.id && f.mime === "image/png" && f.fichier && controlerFichiers(cochés, [f]).some((c) => c.aConvertir);
        if (!aConvertir || !f.fichier || !f.id) continue;
        const jpg = await pngVersJpeg(f.fichier).catch(() => null);
        if (!jpg) { echecs++; continue; }
        const mesure = await mesurer(jpg).catch(() => undefined);
        if (demonte.current) continue; // démonté : rien à créer
        remplaces.set(f.id, { ...f, nom: jpg.name, mime: jpg.type, taille: jpg.size, fichier: jpg, mesure, vignette: adresseVignette(jpg) });
      }
    } finally {
      occupeRef.current = false;
      setOccupe(false);
    }
    if (demonte.current) return;
    // Fusion par identifiant dans la liste ACTUELLE : un fichier retiré ne revient pas, un fichier arrivé entre-temps reste.
    const presents = new Set(courant.current.map((x) => x.id));
    const fusion = courant.current.map((x) => {
      const nouveau = x.id ? remplaces.get(x.id) : undefined;
      if (!nouveau) return x;
      liberer(x.vignette);
      return nouveau;
    });
    for (const [id, nouveau] of remplaces) if (!presents.has(id)) liberer(nouveau.vignette);
    maj(fusion, echecs ? `La conversion en JPG a échoué pour ${echecs} fichier${echecs > 1 ? "s" : ""} : gardez un JPG.` : "Images converties en JPG.");
  }

  const prendre = (e: { target: { files?: ArrayLike<File> | null; value?: string } }) => {
    const fichiers = Array.from(e.target.files ?? []);
    void ajouter(fichiers);
    try { e.target.value = ""; } catch { /* champ en lecture seule */ }
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragEnter={() => { entrees.current++; setSurvol(true); }}
        onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
        onDragLeave={() => { entrees.current = Math.max(0, entrees.current - 1); if (entrees.current === 0) setSurvol(false); }}
        onDrop={(e) => { e.preventDefault(); entrees.current = 0; setSurvol(false); void ajouter(Array.from(e.dataTransfer?.files ?? [])); }}
        className={`flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center text-sm text-texte ${survol ? "border-orange bg-orange-doux" : "border-trait-fort bg-surface-1"}`}
      >
        <span>Glissez vos fichiers ici</span>
        <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-orange px-4 font-semibold text-orange-vif focus-within:outline-2 focus-within:outline-orange">
          Choisir des fichiers (vidéo, PDF, image)
          <input type="file" multiple disabled={occupe} accept={ACCEPTE} onChange={prendre} className="sr-only" />
        </label>
      </div>
      <p className="text-xs text-texte-doux">Le fichier reste privé : il ne partira pas tant que vous n&apos;avez pas validé la publication.</p>
      <ApercuFichiers fichiers={liste} controles={controlerFichiers(cochés, liste)} annonce={annonce} occupe={occupe} onDeplacer={deplacer} onRetirer={retirer} onConvertir={() => void convertir()} />
    </div>
  );
}
