import type { Metadata } from "next";
import Link from "next/link";
import { Bouton } from "@/components/ui/Bouton";
import { PucesActives } from "@/components/ui/PanneauFiltres";
import { EnTetePage } from "@/components/ui/EnTetePage";
import { EtatVide } from "@/components/ui/EtatVide";
import { NettoyerNonTerminees } from "@/components/videos/NettoyerNonTerminees";
import { RefaireToutesLesVignettes } from "@/components/videos/RefaireToutesLesVignettes";
import { GalerieVideos } from "@/components/videos/GalerieVideos";
import { OngletsMesVideos } from "@/components/videos/OngletsMesVideos";
import { compterParReseau, filtrerCartes, lienFiltres, lireFiltres } from "@/domaine/filtres-mes-videos";
import { FiltresCiblage } from "@/components/ciblage/FiltresCiblage";
import { filtrerParCiblage, lienCiblage, lireFiltreCiblage } from "@/domaine/ciblage/listes";
import { TYPES_AUTOMATISATION } from "@/domaine/ciblage/types";
import { FiltresMesVideos, PLURIEL } from "@/components/videos/FiltresMesVideos";
import { compteursMesVideos, videosAutres, videosDeToutes } from "@/domaine/mes-videos";
import { obtenirReseau } from "@/reseaux";
import { listerFormats } from "@/formats";
import { listerCorbeille } from "@/services/corbeille";
import { lireComptesDesVideos } from "@/services/comptes-des-videos";
import { formatsMasquesParReglage } from "@/services/formats-masques";
import { listerSeries, listerVideos } from "@/services/videos";
import { exigerSession } from "@/services/auth";

export const metadata: Metadata = { title: "Mes vidéos" };
export const dynamic = "force-dynamic";

type Vue = "toutes" | "brouillons" | "autres" | "archivees" | "corbeille";

/**
 * MES VIDÉOS (B.8 #7, AV2.1) — niveau 1.
 * Onglets : Toutes · Brouillons · un par format (registre) · Archivées · Corbeille.
 * Recherche, filtres (état, publication, format d'image, série), tri, sélection multiple.
 */
export default async function PageVideos({ searchParams }: { searchParams: Promise<{ vue?: string; etape?: string; format?: string; reseau?: string; type?: string; compte?: string }> }) {
  await exigerSession();
  const sp = await searchParams;
  const vue: Vue = sp.vue === "brouillons" || sp.vue === "autres" || sp.vue === "archivees" || sp.vue === "corbeille" ? sp.vue : "toutes";
  const [toutes, series, enCorbeille, comptesVideos, masques] = await Promise.all([listerVideos({ inclureArchivees: true }), listerSeries(), listerCorbeille(), lireComptesDesVideos().catch(() => null), formatsMasquesParReglage()]);

  const brouillons = toutes.filter((v) => v.statut === "brouillon");
  // Archivées : toutes, ou celles d'un seul format (lien « Archivées de ce format » de la page du format).
  const archivees = toutes.filter((v) => v.statut === "archivee" && (!sp.format || v.format.id === sp.format));
  // TEST-UI-REEL U9 : « Toutes » montre (et compte) aussi les brouillons ; chaque onglet montre ce qu'il compte.
  const idsRegistre = listerFormats({ inclureMasques: true, inclureReservesAWill: true }).map((f) => f.id);
  const compteurs = compteursMesVideos([...toutes, ...enCorbeille], idsRegistre);
  const liste = vue === "corbeille" ? enCorbeille : vue === "brouillons" ? brouillons : vue === "archivees" ? archivees : vue === "autres" ? videosAutres(toutes, idsRegistre) : videosDeToutes(toutes);
  // Lien « À relire » de l'accueil : /videos?etape=a_relire préremplit le filtre d'étape.
  // Lot M : ?reseau= et ?etape= classent la liste (côté serveur) ; une valeur inconnue est ignorée.
  const filtres = lireFiltres(sp);
  const etape = filtres.etape;
  // D15 : le compte de chaque vidéo (lu en base, une lecture par page) ; une vidéo sans publication sur un compte connu n'en a pas.
  const avecComptes = liste.map((v) => ({ ...v, comptes: comptesVideos?.parVideo.get(v.id) ?? [] }));
  const sansReseau = filtrerCartes(avecComptes, { etape, format: filtres.format, compte: filtres.compte });
  const reseaux = compterParReseau(sansReseau);
  const filtreCiblage = lireFiltreCiblage(sp);
  const affichees0 = filtres.reseau ? filtrerCartes(sansReseau, { reseau: filtres.reseau }) : sansReseau;
  // Ciblage (lot H) : filtre par type ; une vidéo n'est jamais masquée parce qu'elle est ancienne.
  const affichees = filtrerParCiblage(affichees0, { anciens: true, type: filtreCiblage.type });

  const nouvelle = (
    <Bouton asChild icone="plus">
      <Link href="/nouvelle">Nouvelle vidéo</Link>
    </Bouton>
  );

  // Filtres d'adresse (Réseau, Étape, Type) : un seul bouton « Filtres (n) » dans la barre de la galerie, des puces retirables.
  const resteAdresse = new URLSearchParams();
  for (const [cle, valeur] of Object.entries(sp)) if (valeur && !["reseau", "etape", "typeAuto", "compte"].includes(cle)) resteAdresse.set(cle, valeur);
  const effacerHref = resteAdresse.size ? `/videos?${resteAdresse.toString()}` : "/videos";
  const puces = [
    ...(filtres.reseau ? [{ libelle: obtenirReseau(filtres.reseau).nom, href: lienFiltres("/videos", sp, { reseau: undefined }) }] : []),
    ...(filtres.compte ? [{ libelle: comptesVideos?.noms[filtres.compte] ?? (filtres.compte === "marque" ? "Axion IA" : "Autre compte"), href: lienFiltres("/videos", sp, { compte: undefined }) }] : []),
    ...(etape ? [{ libelle: PLURIEL[etape], href: lienFiltres("/videos", sp, { etape: undefined }) }] : []),
    ...(filtreCiblage.type
      ? [{ libelle: filtreCiblage.type === "a-classer" ? "À classer" : (TYPES_AUTOMATISATION.find((t) => t.id === filtreCiblage.type)?.libelle ?? "Type"), href: lienCiblage("/videos", sp, { typeAuto: undefined }) }]
      : []),
  ];
  const filtresAdresse = {
    contenu: (
      <>
        <FiltresMesVideos base="/videos" params={sp} filtres={filtres} reseaux={reseaux} comptes={comptesVideos?.noms} disposition="panneau" />
        <FiltresCiblage base="/videos" params={sp} filtre={{ anciens: false, type: filtreCiblage.type }} nbAnciens={0} disposition="panneau" />
      </>
    ),
    puces: <PucesActives puces={puces} effacerHref={effacerHref} sansEffacer />,
    nombre: puces.length,
    effacerHref,
  };

  return (
    <div>
      <EnTetePage
        titre="Mes vidéos"
        sousTitre="Toutes vos vidéos, rangées par format."
        actions={
          <>
            {vue !== "corbeille" && vue !== "archivees" && (
              <>
                <RefaireToutesLesVignettes />
                <NettoyerNonTerminees />
              </>
            )}
            <div className="hidden lg:block">{nouvelle}</div>
          </>
        }
      />
      <OngletsMesVideos actif={vue} compteParFormat={compteurs.parFormat} nbToutes={compteurs.toutes} nbBrouillons={compteurs.brouillons} nbArchivees={vue === "archivees" ? archivees.length : compteurs.archivees} nbCorbeille={compteurs.corbeille} nbAutres={compteurs.autres} className="mb-5" masques={masques} />
      <GalerieVideos
        key={`${vue}-${sp.format ?? ""}-${etape ?? ""}-${filtres.reseau ?? ""}-${filtres.compte ?? ""}-${filtreCiblage.type ?? ""}`}
        videos={affichees}
        filtresInitiaux={etape ? { etape } : undefined}
        filtresAdresse={filtresAdresse}
        series={series.map((s) => ({ id: s.id, nom: s.nom }))}
        archivees={vue === "archivees"}
        corbeille={vue === "corbeille"}
        vide={
          vue === "brouillons" ? (
            <EtatVide icone="ecrire" titre="Aucun brouillon" phrase="Tout est fabriqué." action={nouvelle} />
          ) : vue === "corbeille" ? (
            <EtatVide icone="corbeille" titre="La corbeille est vide" phrase="Une vidéo mise à la corbeille reste ici 30 jours, restaurable, puis elle est supprimée." />
          ) : vue === "archivees" ? (
            <EtatVide icone="archive" titre="Rien d'archivé" phrase="Une vidéo archivée reste ici tant que vous ne la mettez pas à la corbeille." />
          ) : (
            <EtatVide titre="Aucune vidéo pour l'instant" phrase="Votre première vidéo vous attend." action={nouvelle} />
          )
        }
      />
    </div>
  );
}
