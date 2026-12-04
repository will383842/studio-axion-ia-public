import "server-only";
import { depots } from "@/services/_commun";
import { lirePeriode, type CreneauPlan, type DepotsPlan } from "@/services/plan-editorial";
import { instantParis } from "@/lib/horloge-paris";
import { etatDepuisStatut, heureAffichageParis } from "@/domaine/plan-editorial/statuts";
import type { StatutPlan } from "@/domaine/plan-editorial/types";
import type { IdReseau } from "@/domaine/types";
import { cleJour } from "@/lib/dates";
import { typeContenuDuVisuel } from "@/domaine/visuels/reseaux-visuel";
import { PREFIXE_PROPOSEE } from "@/components/calendrier/entrees-proposees";
import { nomReseau, TYPES_CONTENU, type EntreeCarte, type TypeContenu } from "@/components/calendrier/CarteEntreeCalendrier";

/** Un créneau du plan éditorial d'un jour, montré à part dans la vue Jour. */
export type CreneauDuJour = { id: string; jourVise: string; reseaux: IdReseau[]; heure?: string; titre: string; statut?: StatutPlan };

/** `typeContenu` est écrit par l'ajout manuel ; il n'est pas encore un champ de CreneauEditorial (voir la PR). */
type CreneauAvecType = CreneauPlan & { typeContenu?: TypeContenu | "infographie-animee" | "epingle" };

/** Titre d'un créneau : titre de la vidéo ou du visuel, sinon « Publication <Réseau> de HH:MM ». Jamais un identifiant technique. */
async function titreLisible(c: CreneauPlan, reseaux: IdReseau[], heure?: string): Promise<string> {
  const d = depots();
  const brut = c.videoId ? (await d.videos.obtenir(c.videoId))?.titre : c.visuelId ? (await d.visuels.obtenir(c.visuelId))?.titre : undefined;
  if (brut?.trim()) return brut.trim();
  const nom = reseaux.length === 1 ? nomReseau(reseaux[0]!) : "";
  return `Publication${nom ? ` ${nom}` : ""}${heure ? ` de ${heure}` : ""}`;
}

/** Seuls ces statuts se décalent depuis la vue Jour (les autres sont publiés, archivés ou confiés au diffuseur). */
const STATUTS_DECALABLES: readonly StatutPlan[] = ["propose", "a_valider", "valide"];

// Copie locale de actions/decaler.ts : ce fichier-là porte « use server », ses fonctions deviendraient des actions du navigateur.
function depotsPlan(): DepotsPlan {
  const d = depots();
  return { creneaux: d.creneauxEditoriaux as DepotsPlan["creneaux"], journal: d.journalDecalages as unknown as DepotsPlan["journal"] };
}

/** Même règle que l'action de décalage : une heure de Paris passée (ou, sans heure, la fin du jour visé) refuse le décalage. */
function dejaPassee(c: CreneauPlan, maintenantMs: number): boolean {
  const heures = Object.values(c.heuresParReseau).filter((h): h is string => Boolean(h));
  return heures.length ? heures.some((h) => Date.parse(h) <= maintenantMs) : Date.parse(instantParis(c.jourVise, "23:59")) <= maintenantMs;
}

/**
 * Créneaux du plan pour ce jour qu'on peut encore décaler : statut proposé, à valider ou validé, jour à venir.
 * Le jour de Paris d'aujourd'hui est calculé ici (il peut différer de celui de la page à minuit).
 * Ne lève jamais : en cas de panne, la liste est vide.
 */
export async function chargerPlanDuJour(jour: string, _aujourdhui?: string): Promise<CreneauDuJour[]> {
  try {
    const maintenantMs = Date.now();
    const parisAujourdhui = cleJour(new Date(maintenantMs));
    const liste = await lirePeriode(depotsPlan(), jour, jour);
    const visibles = liste.filter((c) => STATUTS_DECALABLES.includes(c.statut) && c.jourVise >= parisAujourdhui && !dejaPassee(c, maintenantMs));
    return await Promise.all(
      visibles.map(async (c) => {
        const reseaux = (Object.keys(c.heuresParReseau) as IdReseau[]).filter((r) => Boolean(c.heuresParReseau[r]));
        const premiere = reseaux.map((r) => c.heuresParReseau[r]).find((h): h is string => Boolean(h));
        const heure = premiere ? heureAffichageParis(premiere) : undefined;
        return { id: c.id, jourVise: c.jourVise, reseaux, ...(heure ? { heure } : {}), titre: await titreLisible(c, reseaux, heure), statut: c.statut };
      }),
    );
  } catch {
    return [];
  }
}

/**
 * Créneaux « Proposée » d'une période (jours de Paris, bornes comprises), prêts pour la grille et l'agenda : une carte par réseau,
 * état « idee » (carte en pointillé), au jour et sur le réseau choisis. La page les fusionnera avec les publications (lot F).
 * Ne lève jamais : en cas de panne, la liste est vide.
 */
export async function chargerCreneauxProposes(debut: string, fin: string): Promise<EntreeCarte[]> {
  try {
    const liste = await lirePeriode(depotsPlan(), debut, fin);
    const etat = etatDepuisStatut("propose") ?? "idee";
    const cartes: EntreeCarte[] = [];
    for (const c of liste) {
      if (c.statut !== "propose") continue;
      const reseaux = (Object.keys(c.heuresParReseau) as IdReseau[]).filter((r) => Boolean(c.heuresParReseau[r]));
      const memoire = (c as CreneauAvecType).typeContenu;
      // « Infographie animée » : une vidéo marquée animée. « Épingle » : le type du média (image ou vidéo).
      const animee = memoire === "infographie-animee";
      const type: TypeContenu = animee ? "video" : memoire && memoire in TYPES_CONTENU ? (memoire as TypeContenu) : c.visuelId ? await typeDuVisuel(c.visuelId) : "video";
      for (const r of reseaux) {
        const instant = c.heuresParReseau[r]!;
        const heure = heureAffichageParis(instant);
        cartes.push({ cle: `${PREFIXE_PROPOSEE}${c.id}:${r}`, jour: c.jourVise, reseau: r, type, etat, heure, titre: await titreLisible(c, [r], heure), mediaId: c.videoId ?? c.visuelId ?? null, ...(animee ? { animee: true } : {}) });
      }
    }
    return cartes;
  } catch {
    return [];
  }
}

async function typeDuVisuel(visuelId: string): Promise<TypeContenu> {
  const v = await depots().visuels.obtenir(visuelId);
  return v ? typeContenuDuVisuel(v) : "image";
}
