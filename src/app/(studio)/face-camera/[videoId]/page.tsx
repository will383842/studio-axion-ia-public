import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AttenteFacecam } from "@/components/facecam/AttenteFacecam";
import { EncartFormatFacecam } from "@/components/facecam/EncartFormatFacecam";
import { FriseParcours } from "@/components/facecam/parcours/FriseParcours";
import { VotreVideoFacecam } from "@/components/facecam/VotreVideoFacecam";
import { LecteurVersions } from "@/components/videos/LecteurVersions";
import { Bouton } from "@/components/ui/Bouton";
import { EtatVide } from "@/components/ui/EtatVide";
import { etapeCourante, etatDeLaVideo } from "@/domaine/facecam-parcours";
import { titreAffiche } from "@/domaine/titres";
import { raisonDeRefus } from "@/domaine/version-choisissable";
import { exigerSession } from "@/services/auth";
import { vueVotreVideo } from "@/services/monteur-facecam";
import { lireReglageFacecam } from "@/services/reglages-facecam";
import { lireStyleCourant } from "@/services/style-facecam";
import { obtenirVideo } from "@/services/videos";

export const metadata: Metadata = { title: "Face caméra" };
export const dynamic = "force-dynamic";

/** Nos textes sur leur propre fond ivoire (contrat d'écran) : lisibles quel que soit le thème. */
const CADRE = "rounded-carte border border-[#2A2520]/20 bg-[#FAF8F3] p-4 text-[#14100E]";

type Detail = NonNullable<Awaited<ReturnType<typeof obtenirVideo>>>;

/**
 * PARCOURS FACE CAMÉRA (D-17), la vidéo existe : Montage, puis « Ma vidéo » (vérifier, corriger, télécharger). Les
 * écrans existants sont posés tels quels. Absente, à la corbeille ou d'un autre format : introuvable.
 */
export default async function PageVideoFaceCamera({ params }: { params: Promise<{ videoId: string }> }) {
  await exigerSession();
  if (!(await lireReglageFacecam<boolean>("facecam.ecranUnique"))) notFound();
  const d = await obtenirVideo((await params).videoId);
  if (!d || d.video.formatId !== "facecam" || d.video.corbeilleLe) notFound();
  const v = d.video;
  const nom = (await lireStyleCourant()).nomAffiche.trim() || "Face caméra";
  const etape = etapeCourante({ etat: etatDeLaVideo(v), texteValide: true });
  const fiche = `/videos/${encodeURIComponent(v.id)}`;
  // Après une retouche ratée, la version choisie reste l'ancienne : elle se revoit et se télécharge encore.
  const versionPrete = !!d.versionCourante && !raisonDeRefus(d.versionCourante) && d.sorties.length > 0;

  return (
    <>
      <FriseParcours nom={nom} courante={etape} />
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className={`${CADRE} break-words text-2xl font-semibold`}>{titreAffiche(v.titre)}</h1>
        {etape === "ma-video" ? (
          <MaVideo d={d} fiche={fiche} />
        ) : etape === "montage" && d.travail && ["en_file", "en_cours", "echec"].includes(d.travail.statut) ? (
          <>
            <AttenteFacecam initial={d.travail} />
            {d.travail.statut === "echec" && (
              <>
                {versionPrete && <LecteurEtTelechargements d={d} />}
                <LienFiche href={fiche}>Ouvrir la fiche de la vidéo</LienFiche>
              </>
            )}
          </>
        ) : (
          <EtatVide
            compact
            icone={etape === "montage" ? "attention" : "document"}
            titre={etape === "montage" ? "Le montage est arrêté" : "Cette vidéo n'est pas encore envoyée"}
            action={
              <Bouton asChild taille="lg">
                <Link href={fiche}>{etape === "montage" ? "Réessayer" : "Reprendre"}</Link>
              </Bouton>
            }
          />
        )}
      </div>
    </>
  );
}

async function MaVideo({ d, fiche }: { d: Detail; fiche: string }) {
  const v = d.video;
  const prete = v.statut === "prete";
  const vue = await vueVotreVideo(v.id);
  // Un « Nouveau format » qui se fabrique ne bloque pas la vidéo prête (comme sur sa fiche).
  const autreFormat = prete && d.travail?.type === "reexport" ? d.travail : null;
  const enFabrication = !autreFormat && (d.travail?.statut === "en_cours" || d.travail?.statut === "en_file");
  return (
    <>
      <LecteurEtTelechargements d={d} />
      {autreFormat && <EncartFormatFacecam initial={autreFormat} />}
      {vue && prete && <VotreVideoFacecam videoId={v.id} vue={vue} possible={!enFabrication} avecOngletSousTitres={false} />}
      <LienFiche href={fiche}>Sous-titres, publication et détails</LienFiche>
    </>
  );
}

function LecteurEtTelechargements({ d }: { d: Detail }) {
  const v = d.video;
  return (
    <>
      <LecteurVersions
        videoId={v.id}
        titre={v.titre}
        sorties={d.sorties.map((s) => ({ id: s.id, ratio: s.ratio, url: s.url, vignette: s.vignette }))}
        sousTitresVtt={d.sousTitres ? `/api/sous-titres/${v.id}?format=vtt` : undefined}
        versions={d.versions.map((x) => ({ id: x.id, numero: x.numero, choisie: x.choisie, enCours: x.statut === "en_fabrication", raisonDeRefus: raisonDeRefus(x) ?? undefined }))}
        versionCouranteId={d.versionCourante?.id}
      />
      {d.sorties.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {d.sorties.map((s) => (
            <li key={s.id}>
              <Bouton asChild variante="secondaire" taille="lg">
                <a href={s.url} download>
                  Télécharger ({s.ratio})
                </a>
              </Bouton>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function LienFiche({ href, children }: { href: string; children: string }) {
  return (
    <p>
      <Link href={href} className={`${CADRE} inline-flex min-h-11 items-center font-semibold underline underline-offset-4`}>
        {children}
      </Link>
    </p>
  );
}
