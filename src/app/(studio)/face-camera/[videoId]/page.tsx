import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { modeImagesClaude } from "@/briques/regardeur/porte-visage";
import { AttenteFacecam, PhraseRelance } from "@/components/facecam/AttenteFacecam";
import { EncartFormatFacecam } from "@/components/facecam/EncartFormatFacecam";
import { ListeVersions } from "@/components/facecam/ListeVersions";
import { AvantApresLie } from "@/components/facecam/parcours/AvantApresLie";
import { BoutonMontageComplet } from "@/components/facecam/parcours/BoutonMontageComplet";
import { CarteImageInternetLie } from "@/components/facecam/parcours/CarteImageInternetLie";
import { CarteExtraitsLie } from "@/components/facecam/parcours/CarteExtraitsLie";
import { CarteOuvertureLiee } from "@/components/facecam/parcours/CarteOuvertureLiee";
import { CarteReglesLiee } from "@/components/facecam/parcours/CarteReglesLiee";
import { CarteSceneLiee } from "@/components/facecam/parcours/CarteSceneLiee";
import { MesMots, MotsAVerifier } from "@/components/facecam/parcours/MesMots";
import { MonStyle } from "@/components/facecam/parcours/MonStyle";
import { PassagesAVerifier } from "@/components/facecam/PassagesAVerifier";
import { ValidationLogos } from "@/components/facecam/parcours/ValidationLogos";
import { AnciennesDemandes } from "@/components/videos/fiche/AnciennesDemandes";
import { validerLogoOutilAction } from "@/app/(studio)/videos/actions-facecam";
import { lireParametre } from "@/services/_commun";
import { proposerRegles } from "@/services/apprentissage-facecam";
import { vueMonStyle } from "@/services/mon-style-facecam";
import { ouverturesDeLaVideo } from "@/services/ouverture-facecam";
import { listerLogos } from "@/services/logos-outils";
import { historiqueModifications } from "@/services/modifications";
import { unSeulChatFacecam } from "@/services/retouche-chat/pont-monteur";
import { listerVosMots, motsAVerifierDeLaVideo } from "@/services/vos-mots";
import { FriseParcours } from "@/components/facecam/parcours/FriseParcours";
import { ReglagesSimples, type ApercuEcran } from "@/components/facecam/parcours/ReglagesSimples";
import { apercuDeLaVideo, apercuPossible, temoinPossible } from "@/services/apercu-facecam";
import { CarnetRetoursLie } from "@/components/facecam/retours/CarnetRetoursLie";
import { VotrePrise } from "@/components/facecam/parcours/VotrePrise";
import { VotreVideoFacecam } from "@/components/facecam/VotreVideoFacecam";
import { LecteurVersions } from "@/components/videos/LecteurVersions";
import { Bouton } from "@/components/ui/Bouton";
import { EtatVide } from "@/components/ui/EtatVide";
import { constatsDeLaPrise } from "@/domaine/facecam-constats";
import { etapeCourante, etatDeLaVideo } from "@/domaine/facecam-parcours";
import { titreAffiche } from "@/domaine/titres";
import { phraseRelance } from "@/domaine/relance-facecam";
import { raisonDeRefus } from "@/domaine/version-choisissable";
import { exigerSession } from "@/services/auth";
import { dicteePossible } from "@/services/dictee-facecam";
import { extraitsDeLaVideo } from "@/services/extraits-facecam";
import { vueImages } from "@/services/images-internet";
import { listerRemarques } from "@/services/remarques-facecam";
import { vuePassagesAVerifier, vueReglagesVideo, vueVotreVideo } from "@/services/monteur-facecam";
import { lireReglageFacecam } from "@/services/reglages-facecam";
import { attenteDeLaVideo } from "@/services/relance-facecam";
import { sceneDeLaVideo } from "@/services/scene-inventee-facecam";
import { lireStyleCourant, stylesPrecedents } from "@/services/style-facecam";
import { versionsDeLaVideo } from "@/services/versions-facecam";
import { obtenirVideo } from "@/services/videos";

export const metadata: Metadata = { title: "Face caméra" };
export const dynamic = "force-dynamic";

/** Nos textes sur leur propre fond ivoire (contrat d'écran) : lisibles quel que soit le thème. */
const CADRE = "rounded-carte border border-[#2A2520]/20 bg-[#FAF8F3] p-4 text-[#14100E]";

type Detail = NonNullable<Awaited<ReturnType<typeof obtenirVideo>>>;

/**
 * PARCOURS FACE CAMÉRA (D-17), la vidéo existe : Montage, puis « Ma vidéo » (télécharger, vérifier, corriger).
 * Absente, à la corbeille ou d'un autre format : introuvable.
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
  // X-14 : la fiche renvoie ici une vidéo pas finie ; ce paramètre la garde ouverte (reprendre, réessayer).
  const ficheOuverte = `${fiche}?fiche=1`;
  // Après une retouche ratée, la version choisie reste l'ancienne : elle se revoit et se télécharge encore.
  const versionPrete = !!d.versionCourante && !raisonDeRefus(d.versionCourante) && d.sorties.length > 0;
  // X-06 : réglage éteint, aucune attente n'est lue.
  const attente = await attenteDeLaVideo(v.id).catch(() => null);
  const relance = attente ? phraseRelance(attente) : undefined;

  return (
    <>
      <FriseParcours nom={nom} courante={etape} />
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className={`${CADRE} break-words text-2xl font-semibold`}>{titreAffiche(v.titre)}</h1>
        {etape === "ma-video" ? (
          <MaVideo d={d} fiche={fiche} />
        ) : etape === "montage" && d.travail && ["en_file", "en_cours", "echec"].includes(d.travail.statut) ? (
          <>
            <AttenteFacecam initial={d.travail} relance={relance} detaille />
            {d.travail.statut === "echec" && (
              <>
                {versionPrete && <LecteurEtTelechargements d={d} />}
                <LienFiche href={ficheOuverte}>Ouvrir la fiche de la vidéo</LienFiche>
              </>
            )}
          </>
        ) : (
          relance ? (
            <div className={CADRE}>
              <PhraseRelance phrase={relance} />
            </div>
          ) : (
          <EtatVide
            compact
            icone={etape === "montage" ? "attention" : "document"}
            titre={etape === "montage" ? "Le montage est arrêté" : "Cette vidéo n'est pas encore envoyée"}
            action={
              <Bouton asChild taille="lg">
                <Link href={ficheOuverte}>{etape === "montage" ? "Réessayer" : "Reprendre"}</Link>
              </Bouton>
            }
          />
          )
        )}
      </div>
    </>
  );
}

/** X-22d : réglage allumé seulement, vidéo prête. Une panne de lecture ne propose aucun aperçu. */
async function apercuPourLEcran(videoId: string, travail: Detail["travail"]): Promise<ApercuEcran | null> {
  const [possible, etat] = await Promise.all([apercuPossible(videoId).catch(() => null), apercuDeLaVideo(videoId).catch(() => null)]);
  if (!possible || !etat) return null;
  const enRoute = travail?.type === "apercu" && (travail.statut === "en_file" || travail.statut === "en_cours") ? travail : undefined;
  const suivi = enRoute ? { travail: enRoute } : {};
  // X-37 : le témoin a sa place dans la barre ; un réglage éteint ou sans animation : rien de plus.
  const propose = (await temoinPossible(videoId).catch(() => null))?.possible === true;
  const { temoin, ...lu } = etat;
  if (temoin) {
    const vu = { etat: lu.perime ? ("aucun" as const) : lu.etat, ...(lu.adresse ? { adresse: lu.adresse } : {}) };
    return { ...possible, etat: "aucun", perime: false, temoin: vu, ...suivi };
  }
  return { ...possible, ...lu, ...(propose ? { temoin: { etat: "aucun" as const } } : {}), ...suivi };
}

async function MaVideo({ d, fiche }: { d: Detail; fiche: string }) {
  const v = d.video;
  // X-22d : un aperçu ne met pas la vidéo « en fabrication » : le reste de la page l'ignore.
  const travail = d.travail?.type === "apercu" ? null : d.travail;
  const prete = v.statut === "prete";
  const vue = await vueVotreVideo(v.id);
  // Un « Nouveau format » qui se fabrique ne bloque pas la vidéo prête (comme sur sa fiche).
  const autreFormat = prete && travail?.type === "reexport" ? travail : null;
  const enFabrication = !autreFormat && (travail?.statut === "en_cours" || travail?.statut === "en_file");
  // Réglages, versions et avis : une panne n'empêche jamais de regarder ni de télécharger.
  const reglages = prete ? await vueReglagesVideo(v.id).catch(() => null) : null;
  const versions = prete && (await lireReglageFacecam<boolean>("facecam.listeVersions")) === true ? await versionsDeLaVideo(v.id).catch(() => null) : null;
  const constats = constatsDeLaPrise(travail?.parametres);
  // D-20b : sans doute (ou lecture en panne), rien de plus et la feuille « Coupes » reste.
  const aVerifier = prete ? await (async () => vuePassagesAVerifier(v.id))().catch(() => null) : null;
  // « Mon style », « Mes mots », logos et anciennes demandes : une panne n'empêche jamais de regarder.
  const style = reglages?.possible ? await stylesPrecedents().catch(() => null) : null;
  const mots = style && (await lireReglageFacecam<boolean>("facecam.vosMots")) === true ? await listerVosMots().catch(() => null) : null;
  const douteux = prete ? await motsAVerifierDeLaVideo(v.id).catch(() => []) : [];
  const logos = style && (await lireReglageFacecam<boolean>("logosOutils.actif")) === true ? await listerLogos().catch(() => null) : null;
  const anciennes = prete && (await unSeulChatFacecam(lireParametre)) ? await historiqueModifications(v.id).catch(() => []) : [];
  // La phrase suit le réglage : ne jamais dire « aucune image » quand le studio en envoie.
  const claude = modeImagesClaude(await lireReglageFacecam("facecam.imagesClaude").catch(() => undefined)) !== "aucune";
  const barre = (await lireReglageFacecam<boolean>("facecam.apercuRapide")) === true;
  const apercu = barre && reglages?.possible && prete ? await apercuPourLEcran(v.id, d.travail) : null;
  // Vue détaillée de « Mon style » ; en panne, la phrase du style courant.
  const monStyle = style ? await vueMonStyle(v.id).catch(() => null) : null;
  // Réglages éteints : ces deux lectures sont refusées, rien n'est rendu.
  const ouvertures = prete ? await ouverturesDeLaVideo(v.id).catch(() => null) : null;
  const extraits = prete ? await extraitsDeLaVideo(v.id).catch(() => null) : null;
  const regles = prete ? await proposerRegles(v.id).catch(() => null) : null;
  // La chaîne note le saut même réglages éteints : le bouton suit `facecam.arretClair`.
  const montageComplet = (await lireReglageFacecam<boolean>("facecam.arretClair")) === true;
  const carnet = prete ? await carnetDe(d) : null;
  // X-25b : réglage éteint, la lecture est refusée avant de toucher la vidéo.
  const images = prete ? await vueImages(v.id).catch(() => null) : null;
  // D-16c : lecture seule ; un réglage éteint ou une panne : pas de carte, la page tient.
  const scene = prete ? await sceneDeLaVideo(v.id).catch(() => null) : null;
  return (
    <>
      <LecteurEtTelechargements d={d} />
      {scene && <CarteSceneLiee videoId={v.id} initiale={scene} />}
      {images && <CarteImageInternetLie videoId={v.id} initiales={images} dans={imagesMontrees(d)} />}
      {carnet && <CarnetRetoursLie videoId={v.id} {...carnet} possible={!enFabrication} />}
      {ouvertures && <CarteOuvertureLiee videoId={v.id} initiale={ouvertures} />}
      {extraits && <CarteExtraitsLie videoId={v.id} initiale={extraits} />}
      {constats.length > 0 && <VotrePrise constats={constats} />}
      {aVerifier && (
        <div id="a-verifier" className={CADRE}>
          <PassagesAVerifier videoId={v.id} versionId={aVerifier.versionId} passages={aVerifier.passages} possible={!enFabrication} />
        </div>
      )}
      {montageComplet && <BoutonMontageComplet videoId={v.id} sauts={(d.versionCourante?.projetMontage as { sauts?: { brique: string }[] } | undefined)?.sauts} />}
      <MotsAVerifier videoId={v.id} douteux={douteux} />
      {reglages?.possible && <ReglagesSimples videoId={v.id} ouverts={reglages.ouverts} valeurs={reglages.valeurs} conseilAmbiance={reglages.conseilAmbiance} barre={barre} apercu={apercu} />}
      {reglages?.ouverts.includes("montrerVisage") && <AvantApresLie videoId={v.id} numeroStyle={(await lireStyleCourant()).numero} montrer={reglages.valeurs.montrerVisage === true} />}
      {style && (
        <MonStyle videoId={v.id} vue={monStyle ?? { numero: style.courant.numero, phrase: style.phrase, precedents: style.precedents }} teint={reglages?.teintDisponible === true} claude={claude}>
          {mots && <MesMots mots={mots.map((m) => m.mot)} />}
          {logos && <ValidationLogos logos={logos} decider={validerLogoOutilAction} />}
        </MonStyle>
      )}
      {versions && <ListeVersions videoId={v.id} vue={versions} />}
      {autreFormat && <EncartFormatFacecam initial={autreFormat} />}
      {vue && prete && (
        // L'ancre n'existe que pour le carnet : sans lui, la page est celle d'avant.
        <Ancre id={carnet ? "fil-monteur" : undefined}>
          <VotreVideoFacecam videoId={v.id} vue={vue} possible={!enFabrication} avecOngletSousTitres={false} passagesAilleurs={!!aVerifier} />
        </Ancre>
      )}
      {regles && <CarteReglesLiee videoId={v.id} initiale={regles} />}
      <AnciennesDemandes historique={anciennes} avecMonteur={!!vue && prete} />
      {prete && (
        <Bouton asChild taille="lg" pleineLargeur>
          <Link href={fiche}>Publier et partager</Link>
        </Bouton>
      )}
      <LienFiche href={prete ? fiche : `${fiche}?fiche=1`}>Sous-titres, publication et détails</LienFiche>
    </>
  );
}

const allume = async (cle: string) => (await lireReglageFacecam<boolean>(cle).catch(() => false)) === true;
const Ancre = ({ id, children }: { id?: string; children: ReactNode }) => (id ? <div id={id}>{children}</div> : <>{children}</>);

/** X-19c : les trois réglages allumés, sinon rien n'est lu. Une panne ne cache que le carnet. */
async function carnetDe(d: Detail) {
  const versionId = d.video.versionChoisieId ?? d.versionCourante?.id;
  if (!versionId || !(await allume("facecam.retours")) || !(await allume("facecam.ecranUnique")) || !(await allume("facecam.chat.confirmation"))) return null;
  const remarques = await listerRemarques(d.video.id).catch(() => null);
  return remarques ? { versionId, remarques, dictee: await dicteePossible().catch(() => false) } : null;
}

/** Identifiants (sans préfixe) des images d'Internet que la version choisie montre. */
function imagesMontrees(d: Detail): string[] {
  const entrees = d.versionCourante?.commande?.entrees as { facecam?: { passages?: { expliquer?: { captureId?: string } }[] } } | undefined;
  return (entrees?.facecam?.passages ?? []).flatMap((p) => (p.expliquer?.captureId?.startsWith("internet-") ? [p.expliquer.captureId.slice("internet-".length)] : []));
}

function LecteurEtTelechargements({ d }: { d: Detail }) {
  const v = d.video;
  const [premiere, ...autres] = d.sorties;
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
      {premiere && (
        <Bouton asChild taille="xl" pleineLargeur>
          <a href={premiere.url} download>
            Télécharger
          </a>
        </Bouton>
      )}
      {autres.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {autres.map((s) => (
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
