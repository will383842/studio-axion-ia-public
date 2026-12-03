import { Icone } from "@/components/ui/Icone";
import { ORDRE_RESEAUX } from "./BarreFiltres";
import { MonogrammeReseau, nomReseau, styleReseau } from "./CarteEntreeCalendrier";
import { ORDRE_FORMATS_AFFICHES } from "./formats-visuels";
import { PastilleFormat } from "./PastilleFormat";
import { ETATS_CALENDRIER, PastilleStatutPlan } from "./PastilleStatutPlan";

/**
 * Repères du calendrier : réseaux, formats, états, verrou, créneau attendu. Fermé par défaut (un clic l'ouvre), sans état ni appel.
 * Le sens ne repose jamais sur la couleur seule : chaque repère est écrit.
 */
export function LegendeCalendrier() {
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
        <p data-legende-formats className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <b className="text-texte">Formats</b>
          {ORDRE_FORMATS_AFFICHES.map((f) => (
            <PastilleFormat key={f} format={f} {...(f === "carrousel" ? { visuels: 6 } : f === "reel" ? { duree: "45 s" } : {})} />
          ))}
        </p>
        <p>Pastille foncée avec ▶ : le contenu bouge (vidéo, reel, short, infographie animée). Pastille claire : image fixe.</p>
        <p data-legende-etats className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <b className="text-texte">États</b>
          {ETATS_CALENDRIER.map((e) => (
            <PastilleStatutPlan key={e} etat={e} />
          ))}
          <span className="inline-flex items-center gap-1">
            <Icone nom="cadenas" size={12} />
            déjà partie ou passée
          </span>
          <span>Case en pointillé coloré = créneau attendu, encore vide</span>
        </p>
      </div>
    </details>
  );
}
