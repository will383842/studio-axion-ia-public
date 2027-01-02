import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DejaFilme } from "@/components/facecam/DejaFilme";
import { AvantDeFilmer } from "@/components/facecam/parcours/AvantDeFilmer";
import { EtapeEnvoi } from "@/components/facecam/parcours/EtapeEnvoi";
import { EtapeJeLis } from "@/components/facecam/parcours/EtapeJeLis";
import { FriseParcours } from "@/components/facecam/parcours/FriseParcours";
import { Bouton } from "@/components/ui/Bouton";
import { lienEcrireTexte } from "@/domaine/retour-video";
import { etapeCourante, type EtapeParcours } from "@/domaine/facecam-parcours";
import { texteDepuisPrompteur } from "@/domaine/teleprompteur";
import { depots } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { versionsFacecamAEnvoyer, vueEnvoiFacecam, type VueEnvoi } from "@/services/envoi-facecam";
import { listerCaptures } from "@/services/captures-facecam";
import { monMateriel } from "@/services/mon-materiel";
import { lireReglageFacecam } from "@/services/reglages-facecam";
import { lireStyleCourant, ouvertureDesReglages } from "@/services/style-facecam";

export const metadata: Metadata = { title: "Face caméra" };
export const dynamic = "force-dynamic";

/** Nos textes sur leur propre fond ivoire (contrat d'écran) : lisibles quel que soit le thème. */
const CADRE = "rounded-carte border border-[#2A2520]/20 bg-[#FAF8F3] p-4 text-[#14100E]";

type Recherche = { variante?: string | string[]; etape?: string | string[] };

/**
 * PARCOURS FACE CAMÉRA (D-17), tant que la vidéo n'existe pas : Texte, Avant de filmer, Je lis, J'envoie. Réglage `facecam.ecranUnique` éteint (défaut) : la page n'existe pas.
 */
export default async function PageFaceCamera({ searchParams }: { searchParams: Promise<Recherche> }) {
  await exigerSession();
  if (!(await lireReglageFacecam<boolean>("facecam.ecranUnique"))) notFound();
  const { variante, etape: voulue } = await searchParams;
  const nom = (await lireStyleCourant()).nomAffiche.trim() || "Face caméra";
  if (typeof variante !== "string" || !variante) return <EtapeTexte nom={nom} />;

  const vue = await vueEnvoiFacecam(variante);
  if (!vue) notFound();
  const geste = voulue === "je-lis" || voulue === "envoi" ? voulue : undefined;
  // La vidéo existe déjà : la suite se passe sur sa page (sauf « J'envoie » demandé, pour une nouvelle prise).
  if (!geste && vue.videoId) redirect(`/face-camera/${encodeURIComponent(vue.videoId)}`);
  const etape: EtapeParcours = geste ?? etapeCourante({ etat: null, texteValide: true });
  const base = `/face-camera?variante=${encodeURIComponent(vue.varianteId)}`;
  const liens = { texte: "/face-camera", "avant-de-filmer": base, "je-lis": `${base}&etape=je-lis`, envoi: `${base}&etape=envoi` };

  return (
    <>
      <FriseParcours nom={nom} courante={etape} liens={liens} />
      {etape === "envoi" ? (
        <Envoi vue={vue} />
      ) : etape === "je-lis" ? (
        <JeLis vue={vue} envoi={liens.envoi} />
      ) : (
        <AvantDeFilmer varianteId={vue.varianteId} materiel={await monMateriel()} suite={{ lire: liens["je-lis"], envoyer: liens.envoi }} />
      )}
    </>
  );
}

/** « Je lis » : le prompteur, ici ou sur la tablette (adresse courte, jamais le texte). */
async function JeLis({ vue, envoi }: { vue: VueEnvoi; envoi: string }) {
  const variante = await depots().variantes.obtenir(vue.varianteId);
  const texte = texteDepuisPrompteur(variante?.prompteur ?? "");
  if (texte) {
    const tablette = `/ecrire/sujets/${variante?.scriptMaitreId}/lire/${vue.varianteId}`;
    return <EtapeJeLis texte={texte} titre={vue.titre} envoi={envoi} adresseTablette={tablette} />;
  }
  return (
    <div className="mx-auto max-w-3xl space-y-3 text-center">
      <p className={`${CADRE} text-lg`}>Pas de texte à lire pour cette vidéo.</p>
      <Bouton asChild taille="xl" pleineLargeur>
        <Link href={envoi}>Envoyer ma vidéo</Link>
      </Bouton>
    </div>
  );
}

/** « J'envoie » : réglages et captures facultatifs ; leur panne n'empêche jamais l'envoi. */
async function Envoi({ vue }: { vue: VueEnvoi }) {
  const ouverts = await ouvertureDesReglages().then(
    (r) => r.ouverts,
    () => [],
  );
  const captures = (await lireReglageFacecam<boolean>("facecam.captures")) === true ? await listerCaptures(vue.varianteId).catch(() => null) : null;
  return <EtapeEnvoi vue={vue} ouverts={ouverts} captures={captures} />;
}

/** Étape « Texte » : commencer, reprendre une version à filmer, ou « J'ai déjà filmé » (droit à l'envoi). */
async function EtapeTexte({ nom }: { nom: string }) {
  const aFilmer = await versionsFacecamAEnvoyer(50);
  return (
    <>
      <FriseParcours nom={nom} courante="texte" />
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className={`${CADRE} text-2xl font-semibold`}>{aFilmer.length ? "À filmer" : "Aucune vidéo à filmer"}</h1>
        {aFilmer.length > 0 && (
          <ul className="space-y-2">
            {aFilmer.map((v) => (
              <li key={v.varianteId}>
                <Link href={`/face-camera?variante=${encodeURIComponent(v.varianteId)}`} className={`${CADRE} flex min-h-14 items-center break-words font-semibold`}>
                  {v.titre}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Bouton asChild taille="xl" pleineLargeur>
          {/* X-14 : `/nouvelle/facecam` renvoie ici, « Commencer » mène donc à l'écriture du texte. */}
          <Link href={lienEcrireTexte({ retour: "/face-camera" })}>Commencer</Link>
        </Bouton>
        <DejaFilme prefixeEnvoi="/face-camera?etape=envoi&variante=" />
      </div>
    </>
  );
}
