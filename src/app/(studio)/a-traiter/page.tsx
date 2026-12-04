import type { Metadata } from "next";
import { FournisseurCopie } from "@/components/a-traiter/CarteATraiter";
import { EcranATraiter } from "@/components/a-traiter/EcranATraiter";
import { EnTetePage } from "@/components/ui/EnTetePage";
import { exigerSession } from "@/services/auth";
import { arreterSansClasser } from "@/services/a-traiter";
import { canauxZernioEnregistres } from "@/services/comptes-envoi-zernio";
import { gesteCarteFaite, gesteCarteIgnorer, gesteCopierMessage, gesteLireATraiter, gesteLireDejaTraitees } from "@/services/a-traiter-gestes";

export const metadata: Metadata = { title: "À traiter" };
export const dynamic = "force-dynamic";

/** À TRAITER À LA MAIN : un commentaire à la fois. Éteint par défaut (A_TRAITER_ENABLED) : la page l'écrit simplement. */
export default async function PageATraiter() {
  await exigerSession();
  const vue = await gesteLireATraiter();
  const dejaTraitees = await gesteLireDejaTraitees();
  // Nom des comptes reliés (copie en base, aucun appel réseau) : la carte montre un nom, jamais un identifiant.
  const nomsComptes = Object.fromEntries(((await canauxZernioEnregistres().catch(() => null))?.canaux ?? []).map((c) => [c.id, c.nom]));
  async function fait(id: string) {
    "use server";
    return gesteCarteFaite(id);
  }
  async function ignorer(id: string) {
    "use server";
    return gesteCarteIgnorer(id);
  }
  async function stop(id: string, compte: string) {
    "use server";
    await exigerSession();
    return arreterSansClasser(id, compte);
  }
  async function copierMessage(id: string) {
    "use server";
    return gesteCopierMessage(id);
  }
  return (
    <div>
      <EnTetePage titre="À traiter à la main" />
      <FournisseurCopie services={{ message: copierMessage }}>
        <EcranATraiter vue={vue} services={{ fait, ignorer, stop }} compte="" dejaTraitees={dejaTraitees} nomsComptes={nomsComptes} />
      </FournisseurCopie>
    </div>
  );
}
