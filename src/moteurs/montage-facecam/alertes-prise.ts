/**
 * PRÉVENIR TÔT (B-14), partie pure : des mesures du son aux avis de l'encart « Votre prise ».
 * Pas encore branché : la mesure au départ du montage et les deux réponses viendront avec `index.ts` et l'action.
 */
import type { AvisQualitePrise, CleCritere, MesuresPrise } from "@/briques/qualite-prise/types";
import type { ConstatPrise } from "@/domaine/facecam-constats";

export interface EtatAlertesSon {
  statut: "soumis" | "fait" | "non-fait";
  id: string;
  depuis: string;
  mesures?: Record<string, number | boolean | null>;
}

declare module "./chaine" {
  interface EtatChaine {
    alertesSon?: EtatAlertesSon;
  }
}

const NOMBRES = ["partSaturee", "bruitDeFondDb", "ecartVoixFondDb", "retombeeMs", "sonieLufs", "canalMuet"] as const;

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Le résultat de la route (`{ alertes }`) ou l'objet des mesures ; `null` : rien d'exploitable. */
export function mesuresPourAvis(brut: unknown): MesuresPrise | null {
  const lu = objet(objet(brut).alertes ?? brut);
  const mesures: MesuresPrise = {};
  for (const nom of NOMBRES) {
    const v = lu[nom];
    if (typeof v === "number" && Number.isFinite(v)) mesures[nom] = v;
  }
  if (typeof lu.vent === "boolean") mesures.vent = lu.vent;
  return Object.keys(mesures).length ? mesures : null;
}

export const GESTES_AVIS = {
  monter: { id: "prise-monter", libelle: "Monter quand même" },
  refilmer: { id: "prise-refilmer", libelle: "Je refilme" },
} as const;

const ID_PAR_CRITERE: Partial<Record<CleCritere, string>> = {
  "canal-muet": "son-micro-muet",
  crete: "son-sature",
  vent: "son-vent",
  sonie: "son-faible",
  "bruit-fond": "son-bruit",
  echo: "son-echo",
};

/** Deux avis au plus, dans l'ordre de la carte ; le premier seul porte les deux gestes. */
export function constatsSon(avis: AvisQualitePrise): ConstatPrise[] {
  return avis.criteres
    .flatMap((c) => {
      const id = ID_PAR_CRITERE[c.cle];
      return id && c.etat === "a-ameliorer" && c.conseil ? [{ id, message: c.conseil }] : [];
    })
    .slice(0, 2)
    .map((c, i) => ({ ...c, source: "son" as const, gestes: i === 0 ? [GESTES_AVIS.monter, GESTES_AVIS.refilmer] : [] }));
}
