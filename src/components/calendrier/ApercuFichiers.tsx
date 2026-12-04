/**
 * Lot 6 · liste des fichiers déposés : vignettes, ordre modifiable (boutons ET flèches du clavier), pastilles de contrôle par réseau.
 * Sans état : tout vient de DepotMedia. Charte : accent terracotta, cibles de 44 px, jamais la couleur seule (symbole + mot).
 */
import type { KeyboardEvent } from "react";
import { typeDuMime } from "@/domaine/calendrier/formats-media";
import { nomDuReseau } from "@/reseaux/hors-video";
import type { IdReseau } from "@/domaine/types";

export interface FichierAffiche {
  id?: string;
  nom: string;
  mime: string;
  taille: number;
  vignette?: string;
  mesure?: { largeur?: number; hauteur?: number; dureeSec?: number; pages?: number };
}

export interface ControleReseau {
  reseau: IdReseau;
  ok: boolean;
  aConvertir: boolean;
  raisons: string[];
  avertissements: string[];
}

export interface ApercuFichiersProps {
  fichiers: readonly FichierAffiche[];
  controles: readonly ControleReseau[];
  /** Phrase lue par les lecteurs d'écran (ordre, retrait, conversion). */
  annonce: string;
  /** Conversion en cours : retirer et convertir sont désactivés. */
  occupe?: boolean;
  onDeplacer: (index: number, delta: -1 | 1) => void;
  onRetirer: (index: number) => void;
  onConvertir: () => void;
}

const BOUTON = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-trait-fort bg-surface-1 px-2 text-sm font-semibold text-texte hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-orange disabled:opacity-40";
const LIBELLE_TYPE = { image: "Image", video: "Vidéo", pdf: "PDF" } as const;

function poids(octets: number): string {
  return octets >= 1024 * 1024 ? `${(octets / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(octets / 1024))} Ko`;
}

function details(f: FichierAffiche): string {
  const m = f.mesure;
  const bouts: string[] = [];
  if (m?.largeur && m?.hauteur) bouts.push(`${m.largeur}×${m.hauteur}`);
  if (m?.dureeSec) bouts.push(`${Math.round(m.dureeSec)} s`);
  if (m?.pages) bouts.push(`${m.pages} page${m.pages > 1 ? "s" : ""}`);
  bouts.push(poids(f.taille));
  return bouts.join(" · ");
}

/** Après un déplacement au clavier, remet le focus sur la ligne déplacée (repérée par data-cle) une fois la liste redessinée. */
function garderFocus(ligne: HTMLElement | undefined) {
  const parent = ligne?.parentElement;
  const cle = ligne?.dataset?.cle;
  if (!parent || !cle) return;
  const rendre = globalThis.requestAnimationFrame ?? ((f: () => void) => setTimeout(f, 0));
  rendre(() => parent.querySelector<HTMLElement>(`[data-cle="${CSS.escape(cle)}"]`)?.focus());
}

export function ApercuFichiers({ fichiers, controles, annonce, occupe = false, onDeplacer, onRetirer, onConvertir }: ApercuFichiersProps) {
  const n = fichiers.length;
  const touche = (i: number) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "ArrowUp" && i > 0) {
      e.preventDefault();
      onDeplacer(i, -1);
      garderFocus(e.currentTarget);
    } else if (e.key === "ArrowDown" && i < n - 1) {
      e.preventDefault();
      onDeplacer(i, 1);
      garderFocus(e.currentTarget);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <p aria-live="polite" className="sr-only">{annonce}</p>
      {n > 0 && (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {fichiers.map((f, i) => {
            const type = typeDuMime(f.mime);
            return (
              <li
                key={f.id ?? `${f.nom}-${i}`}
                tabIndex={0}
                data-cle={f.id ?? `${f.nom}-${i}`}
                aria-label={`${f.nom}, ${type ? LIBELLE_TYPE[type] : "fichier"}, ${i + 1} sur ${n}. Flèches haut et bas pour changer l'ordre.`}
                aria-describedby={`detail-${f.id ?? i}`}
                onKeyDown={touche(i)}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-trait bg-surface-1 p-2 focus-visible:outline-2 focus-visible:outline-orange sm:flex-nowrap"
              >
                <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-2 text-xs font-bold text-texte-doux" aria-hidden="true">
                  {f.vignette ? (
                    // Adresse locale (blob:) : next/image ne peut pas l'optimiser.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.vignette} alt="" className="size-full object-cover" />
                  ) : type ? LIBELLE_TYPE[type] : "?"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-texte">{i + 1}. {f.nom}</span>
                  <span id={`detail-${f.id ?? i}`} className="block text-xs text-texte-doux">{details(f)}</span>
                </span>
                <span className="flex shrink-0 gap-1">
                  <button type="button" className={BOUTON} disabled={i === 0} aria-label={`Monter ${f.nom}`} onClick={() => onDeplacer(i, -1)}><span aria-hidden="true">↑</span></button>
                  <button type="button" className={BOUTON} disabled={i === n - 1} aria-label={`Descendre ${f.nom}`} onClick={() => onDeplacer(i, 1)}><span aria-hidden="true">↓</span></button>
                  <button type="button" className={BOUTON} disabled={occupe} aria-label={`Retirer ${f.nom}`} onClick={() => onRetirer(i)}><span aria-hidden="true">✕</span></button>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {n > 0 && controles.length > 0 && (
        <div role="status" className="flex flex-col gap-1.5">
          {controles.map((c) => {
            const bon = c.ok && !c.aConvertir;
            const phrases = [...(c.aConvertir ? ["PNG à convertir en JPG."] : []), ...c.raisons, ...c.avertissements];
            return (
              <div key={c.reseau} data-reseau={c.reseau} data-etat={bon ? "bon" : "a-corriger"} className={`rounded-lg border px-3 py-1.5 text-sm text-texte ${bon ? "border-sauge bg-sauge-doux" : "border-orange bg-orange-doux"}`}>
                <span className="font-bold"><span aria-hidden="true">{bon ? "✓" : "!"}</span> {nomDuReseau(c.reseau)}</span>
                <span className="sr-only">{bon ? " : prêt" : " : à corriger"}</span>
                {phrases.length > 0 && <span> : {phrases.join(" ")}</span>}
              </div>
            );
          })}
        </div>
      )}
      {controles.some((c) => c.aConvertir) && (
        <button type="button" disabled={occupe} className={`${BOUTON} self-start border-orange text-orange-vif`} onClick={onConvertir}>Convertir en JPG</button>
      )}
    </div>
  );
}
