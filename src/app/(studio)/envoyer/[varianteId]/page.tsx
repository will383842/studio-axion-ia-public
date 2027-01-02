import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EnvoiIphone } from "@/components/facecam/EnvoiIphone";
import { destinationEnvoi } from "@/domaine/adresses-facecam";
import { vueEnvoiFacecam } from "@/services/envoi-facecam";
import { lireReglageFacecam } from "@/services/reglages-facecam";
import { exigerSession } from "@/services/auth";

export const metadata: Metadata = { title: "Envoyer ma vidéo" };
export const dynamic = "force-dynamic";

/** « Envoyer ma vidéo de : <titre> » (plan facecam v4, § C.3 ; lot D) : depuis l'iPhone, 2 touchers. */
export default async function PageEnvoyer({ params }: { params: Promise<{ varianteId: string }> }) {
  await exigerSession();
  const vue = await vueEnvoiFacecam((await params).varianteId);
  if (!vue) notFound();
  // X-14 : écran unique allumé, l'envoi s'y fait.
  if (await lireReglageFacecam<boolean>("facecam.ecranUnique")) redirect(destinationEnvoi(vue.varianteId));
  return <EnvoiIphone vue={vue} />;
}
