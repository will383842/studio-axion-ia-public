/**
 * Déclaration VOLONTAIRE des anciennes épingles pour le site (plan § 2.4 : la personne et la source sont « déclarées, jamais devinées »).
 * Les épingles importées avant le lot St-3 n'ont pas de `declaration-epingle-site:<id>` : classées « lot non déclaré », le rattrapage n'enverrait rien.
 *
 * - ESSAI PAR DÉFAUT : liste les déclarables et les refusées avec leurs motifs, sans rien écrire.
 * - Jamais automatique : le mode réel exige `reel: true`, une ATTESTATION explicite (images maison, aucune personne) et la liste des
 *   identifiants choisis ; seuls ceux qui sont encore déclarables à cet instant sont écrits.
 * - Mêmes règles que l'éligibilité du plan (`eligibleSurSite`, évaluée avec la déclaration envisagée) ; sont en plus refusées : sujet faible
 *   (réglage `epingles.sujetFaible`) et épingle dont le titre ou le texte alternatif évoque une photo du fondateur (personne possible).
 *   Un portrait, un tiers ou une photo de Williams ne se déclarent donc pas ici : ils gardent leur déclaration de lot.
 * - N'écrase jamais une déclaration existante ; n'allume pas `epingles.surSite` et REFUSE le mode réel tant qu'il est allumé (la comparaison quotidienne mettrait en file les nouvelles déclarées) ; ne met rien en file ; aucun réseau.
 */
import "server-only";
import { choisirLienZernio } from "@/domaine/epingles/lien-zernio";
import { eligibleSurSite, type DeclarationSite, type VisuelPourSite } from "@/domaine/epingles/eligible-site";
import { motifsPhotoTexte } from "@/domaine/epingles/photo";
import { BASE_PUBLIQUE } from "@/domaine/site-videos/contrat";
import { depots, lireParametre } from "../_commun";
import { declarationDuSite, declarerPourLeSite } from "./branchements-site";
import { PARAM_SUJET_FAIBLE } from "./rattrapage";
import { PARAM_EPINGLES_SUR_SITE } from "../envois-epingles-site";

/** La déclaration écrite : image maison, aucune personne (garantie par l'attestation du propriétaire du projet). */
export const DECLARATION_ANCIENNE: DeclarationSite = { surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" };

export interface LigneDeclarable { visuelId: string; titre: string; lien: string; motifs: string[]; imageUrl?: string | null }
export interface OptionsDeclaration {
  reel?: boolean; attestation?: boolean; visuelIds?: string[];
  /** Le serveur vérifie que l'image est lisible dans le stockage avant d'écrire ; absent = rien n'est déclaré (doute = refus). */
  imageLisible?: (visuelId: string) => Promise<boolean>;
}
export interface ResultatDeclarationAnciennes { mode: "essai" | "reel"; declarables: LigneDeclarable[]; refusees: LigneDeclarable[]; declarees: string[]; sansImage?: string[]; refus?: string }

/** Réglage illisible = allumé : on refuse. */
async function interrupteurAllumeOuIllisible(): Promise<boolean> {
  try {
    return (await lireParametre<unknown>(PARAM_EPINGLES_SUR_SITE, false)) !== false;
  } catch {
    return true;
  }
}

async function classer(): Promise<{ declarables: LigneDeclarable[]; refusees: LigneDeclarable[] }> {
  // Pas de `.catch` : une lecture en échec remonte, rien n'est déclaré sur une liste de sujet faible illisible.
  const sf = await lireParametre<{ aVerifier?: unknown; gardees?: unknown } | null>(PARAM_SUJET_FAIBLE, null);
  const faibles = new Set([sf?.aVerifier, sf?.gardees].flatMap((x) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === "string") : [])));
  const domaineBrut = await lireParametre<unknown>("site.domaine", new URL(BASE_PUBLIQUE).host);
  const domaine = typeof domaineBrut === "string" ? domaineBrut : "";
  const d = depots();
  const visuels = await d.visuels.lister((v) => v.famille === "epingle" && !!v.epingle && !v.corbeilleLe);
  const declarables: LigneDeclarable[] = [];
  const refusees: LigneDeclarable[] = [];
  for (const v of visuels) {
    if (await declarationDuSite(v.id)) continue;
    const e = v.epingle!;
    const pubs = await d.publications.lister((p) => p.visuelId === v.id && p.reseau === "pinterest");
    const lienPublication = pubs.map((p) => ({ lien: (p as { epingle?: { lien?: string } }).epingle?.lien, le: (p as { modifieLe?: string }).modifieLe ?? "" })).filter((x): x is { lien: string; le: string } => !!x.lien?.trim()).sort((a, b) => b.le.localeCompare(a.le))[0]?.lien;
    const { lien } = choisirLienZernio({ lienPublication, lienEpingle: e.lien });
    const verdict = eligibleSurSite({ ...v, epingle: { ...e, lien } } as VisuelPourSite, DECLARATION_ANCIENNE, domaine);
    const motifs = [...verdict.motifs];
    if (faibles.has(v.id)) motifs.push("sujet faible : lien à vérifier d'abord");
    // Même règle que l'envoi : photo ou personne (titres, texte alternatif, textes publiés) = refus, au moindre doute.
    motifs.push(...motifsPhotoTexte({ titres: [v.titre, e.titre], alt: e.texteAlternatif, autres: pubs.map((p) => (p as { texte?: unknown }).texte) }).filter((m) => !motifs.includes(m)));
    (motifs.length ? refusees : declarables).push({ visuelId: v.id, titre: e.titre, lien, motifs });
  }
  return { declarables, refusees };
}

export async function declarerAnciennesEpingles(o: OptionsDeclaration = {}): Promise<ResultatDeclarationAnciennes> {
  const { declarables, refusees } = await classer();
  if (!o.reel) return { mode: "essai", declarables, refusees, declarees: [] };
  const base = { mode: "reel" as const, declarables, refusees, declarees: [] as string[], sansImage: [] as string[] };
  if (o.attestation !== true) return { ...base, refus: "attestation absente : confirmez que ces images sont faites maison et ne montrent aucune personne." };
  if (await interrupteurAllumeOuIllisible()) return { ...base, refus: "l'interrupteur du site (epingles.surSite) est allumé : la comparaison quotidienne mettrait ces épingles en file pour le site. Éteignez-le d'abord, déclarez, puis rallumez en connaissance de cause." };
  const choisis = new Set((o.visuelIds ?? []).filter((x) => typeof x === "string"));
  if (choisis.size === 0) return { ...base, refus: "aucune épingle choisie." };
  for (const l of declarables) {
    if (!choisis.has(l.visuelId)) continue;
    if (await declarationDuSite(l.visuelId)) continue; // revérification juste avant d'écrire : jamais d'écrasement
    const lisible = o.imageLisible ? await o.imageLisible(l.visuelId).catch(() => false) : false;
    if (!lisible) { base.sansImage.push(l.visuelId); continue; } // pas d'image lisible dans le stockage : jamais déclarée
    await declarerPourLeSite(l.visuelId, DECLARATION_ANCIENNE);
    base.declarees.push(l.visuelId);
  }
  return base;
}
