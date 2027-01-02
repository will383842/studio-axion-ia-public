"use client";

/** D-16c : « Inventer une scène ». Aucune action serveur : l'écran qui la pose décide quoi faire. */
import type { VueScene } from "@/moteurs/montage-facecam/monteur/ordres-scene";

export interface ProprietesCarteScene {
  vue: VueScene;
  enRecherche?: boolean;
  /** Le « oui », le « non » ou le retrait est en route. */
  enReponse?: boolean;
  erreur?: string;
  onProposer: () => void;
  onRepondre: (sceneId: string, reponse: "oui" | "non") => void;
  onRetirer: () => void;
}

const BOUTON = "min-h-11 w-full rounded-xl border border-(--charte-noir) bg-(--charte-ivoire) px-4 text-base font-semibold text-(--charte-noir) disabled:opacity-60";
const TEXTE = "text-sm text-(--charte-noir)";

const temps = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec) % 60).padStart(2, "0")}`;

export function CarteScene({ vue, enRecherche, enReponse, erreur, onProposer, onRepondre, onRetirer }: ProprietesCarteScene) {
  const bouton = (libelle: string, action: () => void) => (
    <button type="button" className={BOUTON} disabled={enReponse} onClick={action}>
      {libelle}
    </button>
  );
  const dit = (phrase: string) => <p className={TEXTE}>{phrase}</p>;
  const corps = () => {
    if (enRecherche) return dit("Je cherche une idée, une minute environ…");
    if (vue.etat === "aucune") return bouton("Inventer une scène", onProposer);
    if (vue.etat === "rien") return dit("Vos animations suffisent : je n'ai pas mieux à proposer.");
    if (vue.etat === "echec")
      return (
        <>
          {dit("Je n'ai pas pu préparer la scène.")}
          {bouton("Réessayer", onProposer)}
        </>
      );
    if (vue.etat === "posee")
      return (
        <>
          {dit("La scène est dans votre vidéo.")}
          {bouton("Enlever la scène", onRetirer)}
        </>
      );
    if (vue.etat === "refusee" || vue.etat === "perimee")
      return (
        <>
          {dit(vue.etat === "refusee" ? "Scène écartée : votre vidéo ne change pas." : "La vidéo a changé depuis cette idée.")}
          {bouton("Une autre idée", onProposer)}
        </>
      );
    const id = vue.id;
    return (
      <>
        <div className="grid grid-cols-3 gap-2">
          {(vue.images ?? []).map((adresse) => (
            // eslint-disable-next-line @next/next/no-img-element -- adresse signée, courte
            <img key={adresse} src={adresse} alt={vue.raison ?? "Scène proposée"} className="w-full rounded-lg border border-(--charte-noir)" />
          ))}
        </div>
        {vue.raison && dit(vue.raison)}
        {vue.debutSec !== undefined && vue.finSec !== undefined && dit(`De ${temps(vue.debutSec)} à ${temps(vue.finSec)}`)}
        {vue.remplace && dit("Elle remplace une animation de votre vidéo.")}
        {id && bouton("Oui, mets-la", () => onRepondre(id, "oui"))}
        {id && bouton("Non", () => onRepondre(id, "non"))}
        {bouton("Une autre idée", onProposer)}
      </>
    );
  };
  return (
    <section aria-live="polite" className="space-y-3">
      <h2 className="text-base font-semibold text-(--charte-noir)">Scène inventée</h2>
      {corps()}
      {erreur && dit(erreur)}
    </section>
  );
}
