"use client";

/**
 * Sous la vidéo finie : ce que le contrôle a vu, en une seule liste (à regarder, non vérifié, puis le bon, replié).
 * Une vidéo avec un défaut est livrée : « Publier quand même » coche les cases que le bilan laisse vides et descend à
 * « Avant de publier ». Il ne publie rien.
 */
import Link from "next/link";
import { useVideoFacultatif } from "@/components/publication/ContexteVideo";
import { Icone, type NomIcone } from "@/components/ui/Icone";
import { EVENEMENT_LIRE_FORMAT } from "@/components/videos/LecteurVersions";
import { allerAuTemps } from "@/components/videos/tempsLecture";
import type { EtatLigneBilan, LigneBilan, VueBilan } from "@/domaine/bilan-facecam";
import { cn } from "@/lib/cn";

const ETATS: Record<EtatLigneBilan, { mot: string; icone: NomIcone; couleur: string }> = {
  defaut: { mot: "Défaut", icone: "alerte", couleur: "text-brique" },
  "a-regarder": { mot: "À regarder", icone: "attention", couleur: "text-ambre" },
  "non-verifie": { mot: "Non vérifié", icone: "info", couleur: "text-charte-noir" },
  bon: { mot: "Bon", icone: "coche", couleur: "text-sauge" },
};

const FOCUS = "focus-visible:outline-3 focus-visible:outline-charte-orange";
const VOIR = cn("min-h-11 min-w-11 shrink-0 rounded-carte border border-charte-noir/30 px-3 text-sm font-semibold", FOCUS);
const ACTION = cn("mt-3 flex min-h-14 w-full items-center justify-center rounded-carte border-2 border-charte-orange px-4 text-base font-semibold text-charte-orange", FOCUS);

/** Le format d'abord (le lecteur remonte à l'écran et se recrée), puis le moment, une fois le nouveau lecteur en place. */
function voir(l: LigneBilan) {
  const t = l.instantSec!;
  if (!l.format) return allerAuTemps(t);
  window.dispatchEvent(new CustomEvent(EVENEMENT_LIRE_FORMAT, { detail: { ratio: l.format } }));
  window.setTimeout(() => allerAuTemps(t), 60);
}

const horloge = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function rangee(l: LigneBilan, i: number, avecFormat: boolean) {
  const etat = ETATS[l.etat];
  return (
    <li key={`${l.cle}-${i}`} className="flex items-start gap-2 py-2">
      <Icone nom={etat.icone} size={18} className={cn("mt-0.5 shrink-0", etat.couleur)} />
      <span className="min-w-0 flex-1 text-sm break-words">
        <span className={cn("font-semibold", etat.couleur)}>{etat.mot}</span>
        {l.titre !== l.message && <span className="font-semibold"> · {l.titre}</span>}
        {avecFormat && l.format && <span> · {l.format}</span>}
        <span className="block">{l.message}</span>
      </span>
      {l.instantSec !== undefined && l.etat !== "bon" && (
        <button type="button" onClick={() => voir(l)} aria-label={`Voir ${l.titre} à ${horloge(l.instantSec)}`} className={VOIR}>
          Voir
        </button>
      )}
    </li>
  );
}

/** `enCours` : une nouvelle version se calcule, le bilan montré reste celui de la version actuelle. */
export function BilanFin({ bilan, videoId, enCours = false }: { bilan: VueBilan; videoId: string; enCours?: boolean }) {
  const video = useVideoFacultatif();
  const avecFormat = new Set(bilan.lignes.map((l) => l.format).filter(Boolean)).size > 1;
  const aVoir = bilan.lignes.filter((l) => l.etat !== "bon");
  const bons = bilan.lignes.filter((l) => l.etat === "bon");

  function publierQuandMeme() {
    for (const c of bilan.casesACocher) if (!video?.cases?.[c]) video?.cocher(c, true);
    document.getElementById("avant-publier")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <section aria-label="Contrôle de la vidéo" className="rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4 text-charte-noir">
      <h3 role="status" className="text-base font-semibold">
        {bilan.phrase}
      </h3>
      {enCours && <p className="text-sm">Contrôle de la version actuelle.</p>}
      {aVoir.length > 0 && <ul className="mt-2">{aVoir.map((l, i) => rangee(l, i, avecFormat))}</ul>}
      {bons.length > 0 && (
        <details className="mt-2">
          <summary className={cn("flex min-h-11 cursor-pointer items-center text-sm font-semibold", FOCUS)}>
            {bons.length > 1 ? `${bons.length} points vérifiés` : "1 point vérifié"}
          </summary>
          <ul>{bons.map((l, i) => rangee(l, i, avecFormat))}</ul>
        </details>
      )}
      {bilan.defauts > 0 &&
        (video ? (
          <button type="button" onClick={publierQuandMeme} className={ACTION}>
            Publier quand même
          </button>
        ) : (
          <Link href={`/videos/${videoId}`} className={ACTION}>
            Publier quand même
          </Link>
        ))}
    </section>
  );
}
