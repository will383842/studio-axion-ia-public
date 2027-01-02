/**
 * Les animations du face caméra côté service (fiche A-10a) : l'appel du réalisateur, sur le modèle de la vidéo animée,
 * rangé avec les dépenses de la vidéo (aucun refus pour le coût), et l'historique des dernières vidéos de CE moteur.
 */
import type { CommandeFabrication, Travail } from "@/domaine/types";
import type { ServicesAnimation } from "@/moteurs/montage-facecam/animation";
import { historiqueDuPlan, type HistoriqueVideo } from "@/moteurs/montage-facecam-animee/realisateur/regles";
import { entreeRoleRealisateurV4, roleRealisateurV4 } from "@/moteurs/montage-facecam-animee/realisateur/role-v4";
import { versTemps, lireBlocAnimation } from "@/domaine/facecam-animation";
import { depots, maintenant } from "./_commun";

const ETAPE = "Monteur · mise en scène";

/** Les plans gardés dans les travaux de ce moteur, la vidéo en cours exclue, un par vidéo, les 5 plus récents. */
export function historiqueDesTravaux(travaux: readonly Travail[], videoIdEnCours: string): HistoriqueVideo[] {
  const vus = new Set<string>();
  return [...travaux]
    .filter((t) => t.cibleId !== videoIdEnCours)
    .sort((a, b) => (b.creeLe ?? "").localeCompare(a.creeLe ?? ""))
    .flatMap((t) => {
      const chaine = t.parametres?.chaine as { animation?: { bloc?: unknown; posees?: { debut: number; fin: number }[] } } | undefined;
      const bloc = lireBlocAnimation(chaine?.animation?.bloc);
      const cible = t.cibleId ?? t.id;
      if (!bloc?.plaquettes.length || vus.has(cible)) return [];
      vus.add(cible);
      // L'historique ne lit que les modèles posés : des instants fictifs d'un mot par seconde suffisent à les relire.
      const fin = Math.max(...bloc.plaquettes.map((p) => p.motFin)) + 1;
      const mots = Array.from({ length: fin }, (_, i) => ({ mot: "", debutSec: i, finSec: i + 1 }));
      const plan = { cartes: [], fenetres: [], calques: [], elementsV4: versTemps(bloc, mots) };
      return [historiqueDuPlan(plan)];
    })
    .slice(0, 5);
}

export function servicesAnimationFacecam(c: CommandeFabrication, travailId?: string): ServicesAnimation {
  return {
    async appeler(requete) {
      const [{ roleRegle, surveillerCout }, { executerRolePourVideo }] = await Promise.all([import("./modele-facecam"), import("./depense-claude-video")]);
      const role = await roleRegle("realisateur", roleRealisateurV4());
      const t = travailId ? await depots().travaux.obtenir(travailId) : null;
      const r = await executerRolePourVideo(c.videoId, role, entreeRoleRealisateurV4(requete), { etape: ETAPE, facecam: { depuis: t?.creeLe ?? maintenant() } });
      const lu = await surveillerCout("realisateur", c.videoId, r);
      const { reponseRealisateurDe } = await import("./facecam-animee");
      return reponseRealisateurDe(lu);
    },
    async formats() {
      const { capaciteDisponible } = await import("./capacites-conteneurs");
      return (await capaciteDisponible("facecam-animation.formats", "rendu")).etat === "disponible";
    },
    async historique() {
      try {
        return historiqueDesTravaux((await depots().travaux.lister((t) => t.fournisseurUtilise === "montage-facecam")) as Travail[], c.videoId);
      } catch (e) {
        console.warn("[facecam] historique des animations illisible :", e instanceof Error ? e.message : e);
        return [];
      }
    },
  };
}
