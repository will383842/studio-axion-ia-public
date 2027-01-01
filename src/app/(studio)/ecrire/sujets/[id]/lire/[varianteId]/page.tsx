import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/ui/EnTetePage";
import { ConteneurPage } from "@/components/ui/ConteneurPage";
import { exigerSession } from "@/services/auth";
import { depots } from "@/services/_commun";
import { DepartIpad } from "@/components/facecam/DepartIpad";
import { CodeAScanner } from "@/components/tournage/CodeAScanner";
import { LecturePrompteur } from "@/components/tournage/LecturePrompteur";
import { texteDepuisPrompteur } from "@/domaine/teleprompteur";

export const metadata: Metadata = { title: "Je lis" };
export const dynamic = "force-dynamic";

/**
 * « Je lis » sur un autre appareil (lot G4, B.4.7) : le vrai prompteur, à ouvrir sur la tablette ou l'ordinateur posé
 * derrière le téléphone qui filme. Le texte vient du serveur, derrière la session.
 */
export default async function PageLire({ params }: { params: Promise<{ id: string; varianteId: string }> }) {
  await exigerSession();
  const { id, varianteId } = await params;
  const v = await depots().variantes.obtenir(varianteId);
  if (!v || v.scriptMaitreId !== id) notFound();
  const sujet = `/ecrire/sujets/${id}`;
  const texte = texteDepuisPrompteur(v.prompteur ?? "");
  if (!texte) {
    return (
      <ConteneurPage largeur="lecture">
        <EnTetePage retour={{ href: sujet, libelle: "Sujet" }} surTitre={v.code} titre="Je lis" />
        <p className="text-lg text-texte">
          <Link href={sujet} className="font-semibold text-orange-vif hover:underline">
            Écrivez d&apos;abord votre texte
          </Link>
        </p>
      </ConteneurPage>
    );
  }
  const facecam = v.formatId === "facecam";
  const prompteur = <LecturePrompteur texte={texte} titre={v.code} retour={facecam ? `/envoyer/${v.id}` : sujet} />;
  if (!facecam) return prompteur;
  // Plan facecam v4 (lot D) : écran de départ (4 pictogrammes, « C'est parti ») pour le face caméra seulement.
  return (
    <>
      {/* Pas sur le téléphone qui filme : il ne sert pas à lire. */}
      <div className="hidden min-[701px]:block">
        <CodeAScanner chemin={`${sujet}/lire/${v.id}`} libelle="Lire sur ma tablette" />
      </div>
      <DepartIpad varianteId={v.id}>{prompteur}</DepartIpad>
    </>
  );
}
