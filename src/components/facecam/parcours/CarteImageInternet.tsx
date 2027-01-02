"use client";

/** X-25b : les images libres proposées. Aucune action serveur : l'écran qui la pose décide quoi faire. */
import type { VueImageInternet } from "@/services/images-internet";

export interface ProprietesCarteImageInternet {
  images: readonly VueImageInternet[];
  enRecherche?: boolean;
  /** Ce qu'a rendu la dernière recherche, quand elle n'a rien proposé. */
  resultat?: "rien" | "echec" | "ferme";
  /** Une réponse qui n'est pas partie : la carte reste en attente. */
  erreur?: { imageId: string; message: string; reponse: "oui" | "non" };
  onRepondre: (imageId: string, reponse: "oui" | "non") => void;
  /** Identifiants (sans préfixe) des images que la version montre. */
  dans?: readonly string[];
  /** Mettre à l'instant du lecteur une image acceptée qui n'est pas encore dans la vidéo. */
  onPoser?: (imageId: string) => void;
}

const BOUTON = "min-h-11 w-full rounded-xl border border-(--charte-noir) bg-(--charte-ivoire) px-4 text-base font-semibold text-(--charte-noir)";
const TEXTE = "text-sm text-(--charte-noir)";
const LIEN = "inline-block min-h-11 py-3 underline";
const SOURCES: Record<string, string> = { pexels: "Pexels", pixabay: "Pixabay" };
const RESULTATS = {
  rien: "Rien trouvé. Essayez d’autres mots.",
  echec: "La recherche n’a pas marché. Réessayez plus tard.",
  ferme: "Les conditions des banques d’images ne sont pas encore relues.",
};

export function CarteImageInternet({ images, enRecherche, resultat, erreur, onRepondre, dans, onPoser }: ProprietesCarteImageInternet) {
  const montrees = images.filter((i) => i.etat !== "ecartee");
  if (!montrees.length && !enRecherche && !resultat) return null;
  const image = (i: VueImageInternet) => {
    if (i.etat === "controle") return <p className={TEXTE}>Nous vérifions l’image.</p>;
    if (i.etat === "refusee") return <p className={TEXTE}>{dans?.includes(i.id) ? "Refusée. Elle sort de la prochaine version ; les versions déjà faites la montrent encore." : "Refusée."}</p>;
    const echec = erreur?.imageId === i.id ? erreur : undefined;
    return (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element -- adresse signée, courte */}
        {i.apercu && <img src={i.apercu} alt="Image proposée" className="w-full rounded-xl" />}
        <p className={TEXTE}>
          {SOURCES[i.source] ?? i.source}
          {i.auteur ? `, par ${i.auteur}` : ""}, licence {i.licence}
        </p>
        <p className={`${TEXTE} flex flex-wrap gap-x-4`}>
          <a className={LIEN} href={i.page} target="_blank" rel="noreferrer">
            Voir la page
          </a>
          <a className={LIEN} href={i.adresseLicence} target="_blank" rel="noreferrer">
            Lire la licence
          </a>
        </p>
        <p className={TEXTE}>Regardez s’il y a un logo ou une marque : nous ne savons pas le détecter. Les personnes et les marques restent sous votre responsabilité.</p>
        {i.etat === "acceptee" ? (
          <>
            <p className={TEXTE}>{dans?.includes(i.id) ? "Elle est dans la vidéo." : "Notée. Elle n’est pas encore dans la vidéo."}</p>
            {onPoser && (
              <>
                {!dans?.includes(i.id) && (
                  <button type="button" className={BOUTON} onClick={() => onPoser(i.id)}>
                    La mettre à l’instant du lecteur
                  </button>
                )}
                <button type="button" className={BOUTON} onClick={() => onRepondre(i.id, "non")}>
                  Finalement non
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <p className={TEXTE}>Sans réponse demain, elle est effacée.</p>
            {echec && (
              <>
                <p className={TEXTE}>{echec.message}</p>
                <button type="button" className={BOUTON} onClick={() => onRepondre(i.id, echec.reponse)}>
                  Réessayer
                </button>
              </>
            )}
            <button type="button" className={BOUTON} onClick={() => onRepondre(i.id, "oui")}>
              Oui, je suis d’accord
            </button>
            <button type="button" className={BOUTON} onClick={() => onRepondre(i.id, "non")}>
              Non
            </button>
          </>
        )}
      </>
    );
  };
  return (
    <section aria-live="polite" className="space-y-3">
      <h2 className="text-base font-semibold text-(--charte-noir)">Images d’Internet</h2>
      {enRecherche && <p className={TEXTE}>Recherche en cours…</p>}
      {!enRecherche && resultat && <p className={TEXTE}>{RESULTATS[resultat]}</p>}
      {montrees.map((i) => (
        <div key={i.id} className="space-y-2 rounded-xl border border-(--charte-noir) p-3">
          {image(i)}
        </div>
      ))}
    </section>
  );
}
