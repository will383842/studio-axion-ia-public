import { Icone } from "@/components/ui/Icone";
import { ORDRE_RESEAUX } from "./BarreFiltres";
import { MonogrammeReseau, PastilleCompte, nomReseau, styleReseau } from "./CarteEntreeCalendrier";
import { ORDRE_FORMATS_AFFICHES } from "./formats-visuels";
import { LIBELLE_PROPOSEE } from "./entrees-proposees";
import { PastilleFormat } from "./PastilleFormat";
import { repereDe, type CanalRepere } from "./comptes-calendrier";
import { Pastille } from "@/components/ui/Pastille";

/**
 * Repères du calendrier : réseaux, formats, et les repères réellement affichés (Manque, À prévoir, 2/4, cadenas). Fermé par défaut (un clic l'ouvre), sans état ni appel.
 * Le sens ne repose jamais sur la couleur seule : chaque repère est écrit.
 */
export function LegendeCalendrier({ canaux }: { canaux?: readonly CanalRepere[] } = {}) {
  // D3 · un repère par compte LinkedIn ou Facebook (même nom, même famille : une seule fois), lus dans les canaux, jamais codés en dur.
  const reperes = new Map<string, NonNullable<ReturnType<typeof repereDe>>>();
  for (const c of canaux ?? []) {
    const r = repereDe(c.id, canaux ?? []);
    if (r && r.famille !== "a-choisir" && !reperes.has(`${r.famille}:${r.nomComplet}`)) reperes.set(`${r.famille}:${r.nomComplet}`, r);
  }
  return (
    <details data-legende className="mb-2 rounded-xl border border-trait bg-surface-1 px-3 py-1.5 text-xs text-texte-doux">
      <summary className="min-h-11 cursor-pointer text-sm font-bold text-texte">Repères : réseaux et formats</summary>
      <div className="flex flex-col gap-2 pb-2">
        <p data-legende-reseaux className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <b className="text-texte">Réseaux</b>
          {ORDRE_RESEAUX.map((r) => (
            <span key={r} data-legende-reseau={r} className="inline-flex items-center gap-1 font-semibold text-texte" style={styleReseau(r)}>
              <MonogrammeReseau reseau={r} taille="sm" />
              {nomReseau(r)}
            </span>
          ))}
        </p>
        {reperes.size > 0 && (
          <p data-legende-comptes className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <b className="text-texte">Comptes</b>
            {[...reperes.values()].map((r) => (
              <span key={r.cle} data-compte-famille={r.famille} className="inline-flex items-center gap-1 font-semibold text-texte">
                <PastilleCompte famille={r.famille as "marque" | "personne"} initiales={r.initiales} />
                {r.nomComplet}
              </span>
            ))}
          </p>
        )}
        <p data-legende-formats className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <b className="text-texte">Formats</b>
          {ORDRE_FORMATS_AFFICHES.map((f) => (
            <PastilleFormat key={f} format={f} {...(f === "carrousel" ? { visuels: 6 } : f === "reel" ? { duree: "45 s" } : {})} />
          ))}
        </p>
        <p data-legende-etats className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <b className="text-texte">Repères</b>
          <span data-legende-proposee className="inline-flex items-center gap-1">
            <Pastille ton="pointille">{LIBELLE_PROPOSEE}</Pastille>
            idée à valider, rien ne part
          </span>
          <span data-legende-bouge className="inline-flex items-center gap-1">
            <span aria-hidden="true">▶</span> animé
          </span>
          <span data-legende-manque className="inline-flex items-center gap-1">
            <Pastille ton="brique">Manque</Pastille>
            créneau vide
          </span>
          <span data-legende-aprevoir className="inline-flex items-center gap-1">
            <Pastille ton="ambre">À prévoir</Pastille>
          </span>
          <span data-legende-compte className="inline-flex items-center gap-1">
            <Pastille ton="contour">2/4</Pastille>
            prévues sur cible
          </span>
          <span data-legende-cadenas className="inline-flex items-center gap-1">
            <Icone nom="cadenas" size={12} />
            partie : plus modifiable
          </span>
          <span data-legende-pas-chez-zernio className="inline-flex items-center gap-1">
            <Pastille ton="ambre">Pas chez Zernio</Pastille>
            non envoyée
          </span>
        </p>
      </div>
    </details>
  );
}
