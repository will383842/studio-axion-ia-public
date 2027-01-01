import { OngletsLiens, type OngletLien } from "@/components/ui/Onglets";
import { listerFormats, listerFormatsNavigation, nomCourtFormat, statutNavigation } from "@/formats";

/**
 * Onglets de Mes vidéos (AV2.1) : Toutes · Brouillons · formats ayant des vidéos ; le reste dans « Plus ».
 * `actif` : « toutes », « brouillons », « autres », « archivees » ou l'id d'un format.
 */
export function OngletsMesVideos({
  actif,
  compteParFormat,
  nbToutes,
  nbBrouillons,
  nbArchivees,
  nbCorbeille = 0,
  nbAutres = 0,
  className,
  masques = [],
}: {
  actif: string;
  compteParFormat: Record<string, number>;
  nbToutes: number;
  nbBrouillons: number;
  nbArchivees: number;
  /** Vidéos à la corbeille (supprimées 30 jours après leur mise de côté). */
  nbCorbeille?: number;
  /** Vidéos dont le format n'est plus dans le registre. */
  nbAutres?: number;
  className?: string;
  /** Formats masqués par réglage (fiche A-14a) : sans vidéo et non ouverts, ils perdent leur onglet. */
  masques?: readonly string[];
}) {
  // Les formats de la navigation (actifs, ou en essai chez Will) ont leur onglet ; un format grisé « Bientôt » seulement s'il a des
  // vidéos ou s'il est l'onglet courant. Les autres formats (masqués : on n'enferme pas des vidéos existantes) seulement avec des vidéos.
  const navigation = listerFormatsNavigation();
  const dansNavigation = new Set(navigation.map((f) => f.id));
  const formats = [
    ...navigation.filter((f) => (statutNavigation(f) === "actif" && !masques.includes(f.id)) || (compteParFormat[f.id] ?? 0) > 0 || f.id === actif),
    ...listerFormats({ inclureMasques: true }).filter((f) => !dansNavigation.has(f.id) && ((compteParFormat[f.id] ?? 0) > 0 || f.id === actif)),
  ];
  // Onglets utiles : Toutes, Brouillons, les formats qui ont des vidéos. Le reste (formats vides, Autres, Archivées, Corbeille) est dans « Plus ».
  const ongletFormat = (f: (typeof formats)[number]): OngletLien => ({
    href: `/formats/${f.id}`,
    libelle: nomCourtFormat(f),
    icone: f.icone,
    compteur: compteParFormat[f.id] ?? 0,
    actif: f.id === actif,
  });
  const principaux: OngletLien[] = [
    { href: "/videos", libelle: "Toutes", icone: "grille", compteur: nbToutes, actif: actif === "toutes" },
    ...(nbBrouillons || actif === "brouillons" ? [{ href: "/videos?vue=brouillons", libelle: "Brouillons", icone: "ecrire" as const, compteur: nbBrouillons, actif: actif === "brouillons" }] : []),
    ...formats.filter((f) => (compteParFormat[f.id] ?? 0) > 0).map(ongletFormat),
  ];
  const plus: OngletLien[] = [
    ...formats.filter((f) => (compteParFormat[f.id] ?? 0) === 0).map(ongletFormat),
    ...(nbAutres || actif === "autres" ? [{ href: "/videos?vue=autres", libelle: "Autres", icone: "grille" as const, compteur: nbAutres, actif: actif === "autres" }] : []),
    ...(nbArchivees || actif === "archivees" ? [{ href: "/videos?vue=archivees", libelle: "Archivées", icone: "archive" as const, compteur: nbArchivees, actif: actif === "archivees" }] : []),
    ...(nbCorbeille || actif === "corbeille" ? [{ href: "/videos?vue=corbeille", libelle: "Corbeille", icone: "corbeille" as const, compteur: nbCorbeille, actif: actif === "corbeille" }] : []),
  ];
  return <OngletsLiens libelle="Rangement de mes vidéos" className={className} onglets={principaux} plus={plus} />;
}
