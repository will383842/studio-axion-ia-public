import Link from "next/link";
import type { ReactNode } from "react";
import type { IdReseau } from "@/domaine/types";
import { cn } from "@/lib/cn";
import { nomReseau, styleReseau } from "./CarteEntreeCalendrier";
import { PictoReseau } from "./PictoReseau";
import type { FamilleFiltrable } from "./lire-comptes";

/** Les réseaux du calendrier, dans l'ordre de la maquette. Les Shorts suivent YouTube : ils n'ont pas de pastille à eux (voir `PASTILLES_CALENDRIER`). */
export const RESEAUX_CALENDRIER: readonly IdReseau[] = ["linkedin", "instagram", "facebook", "tiktok", "youtube", "youtube-shorts", "pinterest"];

/** Les pastilles de la barre : un réseau par pastille ; « YouTube » allume et éteint aussi les Shorts. */
export const PASTILLES_CALENDRIER: readonly IdReseau[] = RESEAUX_CALENDRIER.filter((r) => r !== "youtube-shorts");

/** Ordre d'affichage de tous les réseaux (filtres, groupes de la grille, bilan, légende, réglages). */
export const ORDRE_RESEAUX: readonly IdReseau[] = ["linkedin", "instagram", "facebook", "tiktok", "youtube", "youtube-shorts", "pinterest"];

/** Allume ou éteint un réseau ; le résultat suit l'ordre de `ordre`. Ne modifie pas la liste reçue. YouTube emmène les Shorts avec lui. */
export function basculerReseau(actifs: readonly IdReseau[], reseau: IdReseau, ordre: readonly IdReseau[] = ORDRE_RESEAUX): IdReseau[] {
  const groupe: IdReseau[] = reseau === "youtube" || reseau === "youtube-shorts" ? ["youtube", "youtube-shorts"] : [reseau];
  const suite = actifs.includes(reseau) ? actifs.filter((r) => !groupe.includes(r)) : [...actifs.filter((r) => !groupe.includes(r)), ...groupe];
  const rang = (r: IdReseau) => (ordre.includes(r) ? ordre.indexOf(r) : ordre.length);
  return [...suite].sort((a, b) => rang(a) - rang(b));
}

/** Ne garde que les entrées des réseaux allumés. */
export function filtrerParReseau<T extends { reseau: IdReseau }>(entrees: readonly T[], actifs: readonly IdReseau[]): T[] {
  return entrees.filter((e) => actifs.includes(e.reseau));
}

export interface ProprietesBarreFiltres {
  /** Réseaux proposés (défaut : `PASTILLES_CALENDRIER`). */
  reseaux?: readonly IdReseau[];
  /** Réseaux allumés. */
  actifs: readonly IdReseau[];
  /** Rendu client : un clic sur une pastille. */
  onBasculer?: (reseau: IdReseau) => void;
  /** Rendu serveur : l'adresse qui allume ou éteint ce réseau. */
  lienReseau?: (reseau: IdReseau) => string;
  /** Nombre d'AUTRES filtres actifs (type, état…) : au-dessus de zéro, « Effacer les filtres (N) » apparaît. */
  nombreFiltres?: number;
  onEffacer?: () => void;
  lienEffacer?: string;
  /** Emplacement pour des filtres supplémentaires, après les pastilles. */
  children?: ReactNode;
  className?: string;
}

const BOUTON_EFFACER = "inline-flex min-h-11 lg:min-h-[38px] items-center rounded-[10px] border border-trait-fort bg-surface-1 px-3 text-sm font-bold text-texte hover:bg-surface-2";

/**
 * Filtre simple par réseau : une pastille par réseau (picto et nom), qu'on allume ou éteint.
 * Les pastilles servent aussi de légende des couleurs de réseau (`--c`, voir `styleReseau`) : pastille de couleur, picto et nom.
 */
export function BarreFiltres({ reseaux = PASTILLES_CALENDRIER, actifs, onBasculer, lienReseau, nombreFiltres = 0, onEffacer, lienEffacer, children, className }: ProprietesBarreFiltres) {
  const libelleEffacer = `Effacer les filtres (${nombreFiltres})`;
  return (
    <div role="group" aria-label="Réseaux affichés" className={cn("my-2 flex flex-wrap items-center gap-1.5", className)}>
      {reseaux.map((reseau) => {
        const actif = actifs.includes(reseau);
        const nom = nomReseau(reseau);
        const classes = cn(
          "inline-flex min-h-11 lg:min-h-[34px] items-center gap-1.5 rounded-full border-[1.5px] border-[color:var(--c)] py-1 pl-[5px] pr-[11px] text-sm font-bold",
          // Éteinte : pointillé, fond et texte plus doux ; jamais d'opacité (la pastille est un bouton actif, le texte garde 4,5:1).
          actif ? "bg-surface-1 text-texte" : "border-dashed bg-surface-2 text-texte-doux",
        );
        const contenu = (
          <>
            <span aria-hidden="true" data-pastille-couleur={reseau} className="size-2.5 shrink-0 rounded-full bg-[color:var(--c)]" />
            <PictoReseau reseau={reseau} />
          </>
        );
        if (lienReseau) {
          return (
            <Link key={reseau} href={lienReseau(reseau)} aria-label={`${nom}, ${actif ? "affiché" : "masqué"}`} data-reseau={reseau} style={styleReseau(reseau)} className={classes}>
              {contenu}
            </Link>
          );
        }
        return (
          <button key={reseau} type="button" aria-label={nom} aria-pressed={actif} data-reseau={reseau} style={styleReseau(reseau)} className={classes} onClick={onBasculer ? () => onBasculer(reseau) : undefined}>
            {contenu}
          </button>
        );
      })}
      {children}
      {nombreFiltres > 0 &&
        (lienEffacer ? (
          <Link href={lienEffacer} aria-label={libelleEffacer} className={BOUTON_EFFACER}>
            {libelleEffacer}
          </Link>
        ) : onEffacer ? (
          <button type="button" aria-label={libelleEffacer} onClick={onEffacer} className={BOUTON_EFFACER}>
            {libelleEffacer}
          </button>
        ) : null)}
    </div>
  );
}

export interface ProprietesGroupeCompte {
  /** Noms lus dans les canaux ; une famille sans nom n'a pas de puce. */
  noms: Partial<Record<FamilleFiltrable, string>>;
  /** Familles allumées (vide : « Tous »). */
  actifs: readonly FamilleFiltrable[];
  /** L'adresse de la vue avec ce seul compte (`undefined` : tous). Elle garde vue, date, réseaux et autres filtres. */
  lien: (famille: FamilleFiltrable | undefined) => string;
}

/** Puces « Tous · <marque> · <personne> ». Terracotta pour la marque, moka pour la personne, par jetons (jamais de bleu). */
export function GroupeCompte({ noms, actifs, lien }: ProprietesGroupeCompte) {
  const puces: { cle: FamilleFiltrable | undefined; nom: string; couleur?: string }[] = [
    { cle: undefined, nom: "Tous" },
    ...(["marque", "personne"] as const).flatMap((f) => (noms[f] ? [{ cle: f, nom: noms[f] as string, couleur: `var(--compte-${f})` }] : [])),
  ];
  return (
    <div role="group" aria-label="Compte affiché" className="mb-2.5 mt-1.5 flex flex-wrap gap-1.5">
      {puces.map((p) => {
        const actif = p.cle === undefined ? actifs.length === 0 : actifs.includes(p.cle);
        return (
          <Link
            key={p.cle ?? "tous"}
            href={lien(p.cle)}
            data-compte-puce={p.cle ?? "tous"}
            aria-pressed={actif}
            style={p.couleur ? { borderColor: p.couleur } : undefined}
            className={cn("inline-flex min-h-11 lg:min-h-[34px] items-center rounded-full border-[1.5px] border-trait-fort px-3 text-sm font-bold", actif ? "bg-surface-1 text-texte" : "border-dashed bg-surface-2 text-texte-doux")}
          >
            {p.nom}
          </Link>
        );
      })}
    </div>
  );
}
