/**
 * Carte visuelle du bilan d'un réseau : grand chiffre « programmé / cible », barre d'état bornée à 100 %, une ligne par format.
 * Composant serveur pur : consomme un groupe déjà calculé par `regrouperBilan`, ne recalcule aucun chiffre.
 */
import { Icone } from "@/components/ui/Icone";
import type { IdReseau } from "@/domaine/types";
import type { LigneBilanFormat } from "@/domaine/calendrier/format-editorial";
import { formatDeLigne, pourcentage, type GroupeBilan } from "./bilan-par-reseau";
import { MonogrammeReseau, nomReseau as nomReseauConnu, reseauConnu, styleReseau } from "./CarteEntreeCalendrier";
import { FORMATS_AFFICHES, iconeFormat } from "./formats-visuels";

/** Nom du réseau ; un réseau inconnu garde son nom brut (rien d'inventé). */
export const nomReseau = (r: string): string => (reseauConnu(r) ? nomReseauConnu(r) : r);

const JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

/** « 2026-11-11 » devient « mer. 11/11 » (jour de la semaine calculé en UTC, sans fuseau). */
export function jourLisible(j: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j)) return j;
  const [a, m, d] = j.split("-").map(Number);
  const rang = (new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay() + 6) % 7;
  return `${JOURS[rang]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

export type EtatBilan = "atteint" | "en-cours" | "rien";

/** État d'une barre : cible atteinte, en cours, ou rien de programmé alors que des jours sont déjà passés. */
export function etatBilan(programme: number, cible: number, joursPasses: boolean): EtatBilan {
  if (cible <= 0 || programme >= cible) return "atteint";
  return programme === 0 && joursPasses ? "rien" : "en-cours";
}

const COULEUR_ETAT: Record<EtatBilan, string> = { atteint: "bg-sauge", "en-cours": "bg-ambre", rien: "bg-brique" };

/** Badge « +2 » : ce qui dépasse la cible (la barre, elle, reste bornée à 100 %). */
export function BadgeDepassement({ programme, cible }: { programme: number; cible: number }) {
  if (cible <= 0 || programme <= cible) return null;
  return (
    <span data-depassement="" title={`${programme - cible} de plus que la cible`} className="inline-flex shrink-0 items-center rounded-full bg-sauge-doux px-1.5 text-xs font-extrabold tabular-nums text-sauge">
      +{programme - cible}
    </span>
  );
}

/** Barre de progression épaisse, bornée à 100 %, avec couleur d'état. Le chiffre est toujours écrit à côté. */
export function BarreProgression({ programme, cible, etat, nom, epaisseur = "h-2" }: { programme: number; cible: number; etat: EtatBilan; nom: string; epaisseur?: string }) {
  const largeur = pourcentage(programme, cible);
  return (
    <span role="progressbar" aria-label={nom} aria-valuemin={0} aria-valuenow={Math.min(programme, cible)} aria-valuemax={cible} data-etat={etat} className={`block ${epaisseur} w-full min-w-0 overflow-hidden rounded-full bg-surface-3`}>
      <span className={`block h-full rounded-full ${COULEUR_ETAT[etat]}`} style={{ width: `${largeur}%` }} />
    </span>
  );
}

function LigneFormat({ l, passe }: { l: LigneBilanFormat; passe: boolean }) {
  const f = formatDeLigne(l);
  const { libelle } = FORMATS_AFFICHES[f];
  const manque = l.autorise && l.manque > 0;
  const jours = l.autorise ? l.joursManques.map(jourLisible).join(", ") : "";
  const etat = !l.autorise ? "sans objet" : manque ? `manque ${l.manque}` : "complet";
  const nom = `${nomReseau(l.reseau)}, ${libelle}`;
  return (
    <li
      data-ligne-bilan=""
      data-manque={manque ? "oui" : "non"}
      aria-label={`${nom} : cible ${l.cible}, programmé ${l.programme}, ${etat}${jours ? `, jours manqués ${jours}` : ""}`}
      title={jours ? `Jours manqués : ${jours}` : !l.autorise ? "Format non permis sur ce réseau" : undefined}
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm"
    >
      <span data-format={f} className="flex min-w-0 basis-28 items-center gap-1.5 font-semibold text-texte">
        <Icone nom={iconeFormat(f, null)} size={14} aria-hidden="true" className="shrink-0 text-texte-doux" />
        <span className="truncate">{libelle}</span>
      </span>
      {l.autorise ? (
        <>
          <span className="min-w-12 flex-1">
            <BarreProgression programme={l.programme} cible={l.cible} etat={etatBilan(l.programme, l.cible, passe && manque)} nom={nom} epaisseur="h-1.5" />
          </span>
          <span className="flex shrink-0 items-center gap-1 tabular-nums text-texte-doux">
            {l.programme}/{l.cible}
            <BadgeDepassement programme={l.programme} cible={l.cible} />
            {manque ? (
              <span className="rounded-full bg-brique-doux px-1.5 text-xs font-bold text-brique">manque {l.manque}</span>
            ) : (
              <Icone nom="coche" size={14} aria-hidden="true" className="text-sauge" />
            )}
          </span>
          {jours && (
            <details data-jours-manques="" className="w-full text-xs text-texte-doux">
              <summary className="cursor-pointer">Jours manqués ({l.joursManques.length})</summary>
              {jours}
            </details>
          )}
        </>
      ) : (
        <span className="text-xs text-texte-doux">Sans objet</span>
      )}
    </li>
  );
}

export function CarteBilanReseau({ groupe }: { groupe: GroupeBilan }) {
  const g = groupe;
  const joursPasses = g.lignes.some((l) => l.autorise && l.joursManques.length > 0);
  const etat = etatBilan(g.programme, g.cible, joursPasses);
  const nom = nomReseau(g.reseau);
  return (
    <section data-groupe-bilan={g.reseau} aria-label={`Bilan ${nom}`} style={styleReseau(g.reseau)} className="flex min-w-0 flex-col gap-3 rounded-xl border border-trait bg-surface-1 p-3">
      <div className="flex min-w-0 items-center gap-2">
        {reseauConnu(g.reseau) && <MonogrammeReseau reseau={g.reseau as IdReseau} />}
        <h3 className="m-0 min-w-0 flex-1 truncate text-base font-extrabold text-texte">{nom}</h3>
        <BadgeDepassement programme={g.programme} cible={g.cible} />
        <span className="shrink-0 text-2xl font-extrabold tabular-nums text-texte">
          {g.programme}
          <span className="text-base font-bold text-texte-doux"> / {g.cible}</span>
        </span>
      </div>
      <BarreProgression programme={g.programme} cible={g.cible} etat={etat} nom={`Progression ${nom}`} />
      <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
        {g.lignes.map((l, i) => (
          <LigneFormat key={`${l.format}-${l.reseau}-${i}`} l={l} passe={joursPasses} />
        ))}
      </ul>
    </section>
  );
}
