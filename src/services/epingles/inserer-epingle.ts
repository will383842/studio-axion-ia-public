/**
 * I1b · INSÉRER UNE ÉPINGLE AU MILIEU DU CALENDRIER, en réutilisant « Décaler » et sa garde.
 *
 * Le calcul est PUR (`planifierInsertion`, I1a) ; ce service ne fait que rassembler les créneaux du compte,
 * noter le plan d'abord, puis appliquer chaque déplacement par `decaler` (journal en ajout seul, idempotent).
 * Rien ne part chez le diffuseur : l'envoi reste au tour du calendrier.
 *
 * Toute la section (rejeu, relecture, garde, calcul, écritures) tient sous UN seul `sousVerrou`, le même que le
 * tour d'envoi : aucune épingle ne part pendant l'insertion. Aucune action serveur n'est appelée ici (le verrou
 * global n'est pas réentrant).
 */
import "server-only";
import {
  planifierInsertion,
  type CreneauEpingle,
  type Deplacement,
} from "@/domaine/epingles/insertion";
import { MARGE_CREATION_EPINGLE_MS } from "@/domaine/epingles/planification";
import { heureAffichageParis, jourParis } from "@/domaine/plan-editorial/statuts";
import { ajouterJoursParis } from "@/lib/horloge-paris";
import { depots, ecrireParametre, lireParametre, maintenant, sousVerrou } from "@/services/_commun";
import { niveauDiffuseurDuCreneau } from "@/services/garde-creneau-diffuseur";
import { decaler, type DepotsPlan } from "@/services/plan-editorial";
import { normaliserLienEpingle } from "@/services/epingles/cle-epingle";

export interface SaisieInsertion {
  id: string;
  /** AAAA-MM-JJ (jour de Paris) : le jour où l'épingle doit prendre place ; l'heure est conservée. */
  jour: string;
  raison: string;
  /** Clé stable du formulaire ouvert (idempotence). */
  cle: string;
}

export type ResultatInsertionEpingle = { ok: true; deplaces: number; jour: string } | { ok: false; message: string };

/** Paramètre où le plan d'une insertion est noté AVANT les décalages (rejeu après panne). */
export const PREFIXE_PLAN_INSERTION = "insertion-epingle:";

/** Plan noté sous `PREFIXE_PLAN_INSERTION + clé` : il fait foi pour un rejeu, aucun nouveau calcul. */
interface PlanInsertion {
  cibleId: string;
  jour: string;
  deplacements: Deplacement[];
  le: string;
}

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
function jourExiste(j: string): boolean {
  const [a, m, d] = j.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
const RAISON_MAX = 200;
const CLE = /^[A-Za-z0-9_-]{1,64}$/;

function depotsPlan(): DepotsPlan {
  const d = depots();
  return { creneaux: d.creneauxEditoriaux as DepotsPlan["creneaux"], journal: d.journalDecalages as unknown as DepotsPlan["journal"] };
}

/**
 * Insère l'épingle `s.id` au jour `s.jour` (heure de Paris conservée), en poussant seulement les épingles mobiles
 * qui gênent. Une épingle n'est mobile que si elle est encore au Studio (statut propose/a_valider/valide, garde
 * « libre »), assez loin de maintenant, et si son journal est cohérent avec son compteur de décalages.
 *
 * REJEU : si un plan existe déjà sous la clé, il fait foi : on applique (ou on constate déjà appliqué) chaque
 * déplacement noté, sans recalcul. Un plan noté pour une autre épingle est refusé.
 */
export async function insererEpingle(s: SaisieInsertion): Promise<ResultatInsertionEpingle> {
  if (!JOUR.test(s.jour ?? "") || !jourExiste(s.jour)) return { ok: false, message: "Jour invalide (AAAA-MM-JJ attendu)." };
  if (!CLE.test(s.cle ?? "")) return { ok: false, message: "Clé de formulaire invalide." };
  const raison = (s.raison ?? "").trim();
  if (raison.length === 0) return { ok: false, message: "Indiquez une raison." };
  if (raison.length > RAISON_MAX) return { ok: false, message: `La raison est trop longue (${RAISON_MAX} caractères au plus).` };

  return sousVerrou<ResultatInsertionEpingle>(async () => {
    // L'instant est lu SOUS le verrou : marge, calcul et plan partent tous de la même horloge protégée.
    const instant = maintenant();
    const instantMs = Date.parse(instant);
    const d = depotsPlan();

    // 1. REJEU : le plan noté fait foi, aucun nouveau calcul.
    const plan = await lireParametre<PlanInsertion | null>(PREFIXE_PLAN_INSERTION + s.cle, null);
    if (plan) {
      if (plan.cibleId !== s.id) return { ok: false, message: "Ce formulaire a déjà servi pour une autre épingle : rouvrez-le." };
      let deplaces = 0;
      try {
        for (const dep of plan.deplacements) {
          const c = await d.creneaux.obtenir(dep.id);
          if (!c) continue; // Créneau disparu : rien à faire.
          const prefixeRejeu = `decalage:${dep.id}:${s.cle}#`;
          const ligne = (await d.journal.lister((l) => l.id.startsWith(prefixeRejeu)))[0];
          if (ligne) {
            const rang = Number(ligne.id.slice(ligne.id.lastIndexOf("#") + 1));
            if (rang === c.decalages + 1) {
              // Ligne journalisée mais créneau pas encore mis à jour : ne réappliquer que si le diffuseur ne l'a pas
              // pris entre-temps. Sinon on saute le créneau : rien de ce qui est chez le diffuseur ne bouge.
              if ((await niveauDiffuseurDuCreneau(dep.id)).niveau !== "libre") continue;
              await decaler(d, dep.id, { nouveauJour: dep.nouveauJour, raison, cle: s.cle }, maintenant());
            }
            // Déjà appliqué (rang antérieur) : le plan tient, rien ne bouge, aucun second journal.
            deplaces++;
          } else if (c.jourVise === dep.ancienJour && (await niveauDiffuseurDuCreneau(dep.id)).niveau === "libre") {
            await decaler(d, dep.id, { nouveauJour: dep.nouveauJour, raison, cle: s.cle }, maintenant());
            deplaces++;
          }
          // Sinon : déjà bougé par quelqu'un, ou parti chez le diffuseur entre-temps → on le saute.
        }
      } catch {
        return { ok: false, message: "Insertion à moitié faite : relancez avec le même formulaire pour la terminer." };
      }
      return { ok: true, deplaces, jour: plan.jour };
    }

    // 2. Cible : une épingle Pinterest du compte, encore au Studio.
    const complet = depots();
    const cible = await d.creneaux.obtenir(s.id);
    const marque = ":pin:";
    const iPin = cible?.compteCible?.indexOf(marque) ?? -1;
    if (!cible || !cible.heuresParReseau.pinterest || !cible.visuelId || iPin < 0) {
      return { ok: false, message: "Seule une épingle Pinterest s'insère ainsi." };
    }
    const visuelCible = await complet.visuels.obtenir(cible.visuelId);
    if (!visuelCible || visuelCible.famille !== "epingle") {
      return { ok: false, message: "Seule une épingle Pinterest s'insère ainsi." };
    }
    const compte = cible.compteCible.slice(0, iPin);

    // 3. Créneaux Pinterest du compte : au plus tôt 7 jours avant le jour de Paris de maintenant.
    const jourLimite = ajouterJoursParis(jourParis(new Date(instantMs)), -7);
    const duCompte = await d.creneaux.lister(
      (c) =>
        c.compteCible.startsWith(`${compte}${marque}`) &&
        Boolean(c.heuresParReseau.pinterest) &&
        c.statut !== "archive" &&
        c.jourVise >= jourLimite,
    );
    const creneaux: CreneauEpingle[] = [];
    for (const c of duCompte) {
      const heureUtc = c.heuresParReseau.pinterest;
      if (!heureUtc) continue;
      const niveau = (await niveauDiffuseurDuCreneau(c.id)).niveau;
      const lignes = await d.journal.lister((l) => l.creneauId === c.id);
      const statutMobile = c.statut === "propose" || c.statut === "a_valider" || c.statut === "valide";
      // Une épingle déjà chez le diffuseur (niveau autre que « libre », brouillon compris) ne bouge jamais.
      const mobile =
        statutMobile &&
        niveau === "libre" &&
        Date.parse(heureUtc) > instantMs + MARGE_CREATION_EPINGLE_MS &&
        lignes.length === c.decalages;
      const visuel = c.visuelId ? await complet.visuels.obtenir(c.visuelId) : null;
      const lien = visuel?.epingle ? normaliserLienEpingle(visuel.epingle.lien) : undefined;
      creneaux.push({ id: c.id, jour: c.jourVise, heure: heureAffichageParis(heureUtc), tableau: c.compteCible, ...(lien !== undefined ? { lien } : {}), mobile });
    }

    // 4. Calcul pur : rien n'est écrit s'il refuse.
    const r = planifierInsertion({ cibleId: s.id, jour: s.jour, creneaux, maintenant: instantMs });
    if (!r.ok) return { ok: false, message: r.raison };
    if (r.deplacements.length === 0) return { ok: true, deplaces: 0, jour: s.jour };

    // 5. ÉCRIRE LE PLAN D'ABORD, puis appliquer chaque déplacement. Une panne au milieu se termine au rejeu.
    try {
      const planAAppliquer: PlanInsertion = { cibleId: s.id, jour: s.jour, deplacements: r.deplacements, le: instant };
      await ecrireParametre(PREFIXE_PLAN_INSERTION + s.cle, planAAppliquer);
      for (const dep of r.deplacements) {
        await decaler(d, dep.id, { nouveauJour: dep.nouveauJour, raison, cle: s.cle }, maintenant());
      }
    } catch {
      return { ok: false, message: "Insertion à moitié faite : relancez avec le même formulaire pour la terminer." };
    }

    // 6.
    return { ok: true, deplaces: r.deplacements.length, jour: s.jour };
  });
}
