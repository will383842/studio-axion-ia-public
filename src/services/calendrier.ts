/**
 * Service de la vue unifiée du calendrier (L4-02). LECTURE SEULE : dépôts passés en paramètre, aucun appel réseau,
 * aucun état créé. Rien ne part ici : le calendrier montre, le fondateur décide.
 */
import type { Depot } from "@/domaine/depots";
import { fusionnerEntrees, lienMedia, type EntreeCalendrier, type FamilleEntree } from "@/domaine/calendrier";
import { compteDuReseau, type CreneauEditorial } from "@/domaine/plan-editorial/types";
import { estRapatriee, sourceSure, type Publication, type Video } from "@/domaine/types";
import type { Visuel } from "@/domaine/visuels/visuel";
import { cleJour } from "@/lib/dates";
import { ecarterDoublonsEnvoi, estLigneDeProgrammation } from "@/domaine/doublon-envoi";

export interface DepotsCalendrier {
  creneaux: Depot<CreneauEditorial>;
  publications: Depot<Publication>;
  videos: Depot<Video>;
  visuels: Depot<Visuel>;
}

interface Media {
  famille: FamilleEntree;
  id: string | null;
  titre: string;
  vignette: string | null;
}

/** RAP · Une publication rapatriée n'a ni vidéo ni visuel du Studio : on ne montre aucune adresse venue du diffuseur. */
const MEDIA_DIFFUSEUR: Media = { famille: "carrousel", id: null, titre: "Programmé chez le diffuseur", vignette: null };
/** PR 4 : une épingle rapatriée garde la famille « epingle » (image seule), jamais « carrousel ». */
const MEDIA_DIFFUSEUR_EPINGLE: Media = { ...MEDIA_DIFFUSEUR, famille: "epingle" };

async function chercherMedia(d: DepotsCalendrier, source: { videoId?: string; visuelId?: string }): Promise<Media> {
  if (source.visuelId) {
    const v = await d.visuels.obtenir(source.visuelId);
    // Une épingle : « Épingle » avec sa vignette (l'image déposée), jamais un carrousel sans image.
    if (v?.famille === "epingle" && v.epingle) return { famille: "epingle", id: source.visuelId, titre: v.titre, vignette: v.epingle.image.cle };
    return { famille: "carrousel", id: v ? source.visuelId : null, titre: v?.titre ?? "Carrousel", vignette: v?.rendu?.vignetteCle ?? v?.renduToile?.vignetteCle ?? null };
  }
  if (source.videoId) {
    const v = await d.videos.obtenir(source.videoId);
    return { famille: "video", id: v ? source.videoId : null, titre: v?.titre ?? "Vidéo", vignette: null };
  }
  return { famille: "video", id: null, titre: "Contenu sans média", vignette: null };
}

/** Entrées du calendrier entre deux jours de Paris (AAAA-MM-JJ, bornes incluses). */
/** Une entrée de créneau porte en plus le compte de CHAQUE réseau (le type du domaine n'est pas modifié). */
export type EntreeCalendrierCompte = EntreeCalendrier & { comptes?: Record<string, string> };

export async function listerEntrees(d: DepotsCalendrier, du: string, au: string): Promise<EntreeCalendrierCompte[]> {
  const dansLaPlage = await d.publications.lister((p) => {
    // Une publication retirée du calendrier (`retireeLe` : reprise du diffuseur, ou envoi retiré chez Zernio par un déplacement) n'y paraît plus.
    if (p.retireeLe || (!sourceSure(p) && !estRapatriee(p))) return false;
    const j = cleJour(p.date);
    return j >= du && j <= au;
  });
  // Une épingle = une carte : la ligne de programmation s'efface devant l'envoi (Publication zernio) du même visuel et réseau.
  const visuelsDesLignes = new Set(dansLaPlage.filter(estLigneDeProgrammation).map((p) => p.visuelId));
  const envois = visuelsDesLignes.size ? await d.publications.lister((p) => p.via === "zernio" && !!p.visuelId && visuelsDesLignes.has(p.visuelId)) : [];
  const pubs = ecarterDoublonsEnvoi(dansLaPlage, envois);
  const creneaux = await d.creneaux.lister((c) => c.jourVise >= du && c.jourVise <= au && c.statut !== "archive");
  const dePublication = await Promise.all(pubs.map(async (p): Promise<EntreeCalendrierCompte> => {
    const m = estRapatriee(p) ? (p.reseau === "pinterest" ? MEDIA_DIFFUSEUR_EPINGLE : MEDIA_DIFFUSEUR) : await chercherMedia(d, p);
    return { cle: `publication:${p.id}`, jour: cleJour(p.date), famille: m.famille, origine: "publication", titre: m.titre, vignette: m.vignette, lien: lienMedia(m.famille, m.id), reseaux: [p.reseau], mediaId: m.id, statut: p.statut };
  }));
  const deCreneau = await Promise.all(creneaux.map(async (c): Promise<EntreeCalendrierCompte> => {
    const m = await chercherMedia(d, c);
    const reseaux = Object.keys(c.heuresParReseau).filter((r) => c.heuresParReseau[r as keyof typeof c.heuresParReseau]);
    // Le compte de chaque réseau : celui du réseau s'il est posé, sinon `compteCible` (règle unique du domaine).
    const comptes = Object.fromEntries(reseaux.map((r) => [r, compteDuReseau(c, r as keyof typeof c.heuresParReseau)]));
    return { cle: `creneau:${c.id}`, jour: c.jourVise, famille: m.famille, origine: "creneau", titre: m.titre, vignette: m.vignette, lien: lienMedia(m.famille, m.id), reseaux, mediaId: m.id, statut: c.statut, comptes };
  }));
  return fusionnerEntrees(dePublication, deCreneau) as EntreeCalendrierCompte[];
}
