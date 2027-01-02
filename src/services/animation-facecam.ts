/**
 * Les animations du face caméra côté service (fiche A-10a) : l'appel du réalisateur, sur le modèle de la vidéo animée,
 * rangé avec les dépenses de la vidéo (aucun refus pour le coût), et l'historique des dernières vidéos de CE moteur.
 */
import type { CommandeFabrication, Travail } from "@/domaine/types";
import type { ServicesAnimation } from "@/moteurs/montage-facecam/animation";
import { historiqueDuPlan, type HistoriqueVideo } from "@/moteurs/montage-facecam-animee/realisateur/regles";
import { roleChoixAnimations } from "@/moteurs/montage-facecam/choix-animations-consigne";
import { lireReglageFacecam } from "./reglages-facecam";
import { versTemps, lireBlocAnimation } from "@/domaine/facecam-animation";
import { depots, maintenant } from "./_commun";

const ETAPE = "Monteur · choix des animations";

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
      // D-14 : les exemples ne rejoignent la consigne que réglage allumé.
      const exemples = (await lireReglageFacecam("facecam.animation.exemples").catch(() => false)) === true;
      const role = await roleRegle("realisateur", roleChoixAnimations({ exemples }));
      const t = travailId ? await depots().travaux.obtenir(travailId) : null;
      const r = await executerRolePourVideo(c.videoId, role, { contexte: {}, variable: requete.message }, { etape: ETAPE, facecam: { depuis: t?.creeLe ?? maintenant() } });
      const lu = await surveillerCout("realisateur", c.videoId, r);
      const { reponseRealisateurDe } = await import("./facecam-animee");
      return reponseRealisateurDe(lu);
    },
    async nomsInterdits() {
      return (await depots().personnages.lister()).map((p) => p.nom);
    },
    async captures() {
      const { capaciteDisponible } = await import("./capacites-conteneurs");
      if ((await capaciteDisponible("facecam-animation.captures", "rendu")).etat !== "disponible") return [];
      return (await import("./captures-facecam")).capturesPourVideo(c.videoId);
    },
    async formats() {
      const { capaciteDisponible } = await import("./capacites-conteneurs");
      return (await capaciteDisponible("facecam-animation.formats", "rendu")).etat === "disponible";
    },
    async pleinEcran() {
      const { capaciteDisponible } = await import("./capacites-conteneurs");
      return (await capaciteDisponible("facecam-animation.plein-ecran", "rendu")).etat === "disponible";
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
