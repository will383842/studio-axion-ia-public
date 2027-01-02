/**
 * PRÉVENIR TÔT (B-14), partie pure : des mesures du son aux avis de l'encart « Votre prise ».
 * `mesurerAuDepart` : la mesure, PREMIER travail du montage. Réglage `son.alertesSon` (éteint) et capacité `son.mesurer`.
 */
import { evaluerPriseBrute } from "@/briques/qualite-prise/evaluer";
import type { AvisQualitePrise, CleCritere, MesuresPrise } from "@/briques/qualite-prise/types";
import { styleDeLaCommande } from "@/domaine/facecam-style";
import type { ConstatPrise } from "@/domaine/facecam-constats";
import type { CommandeFabrication } from "@/domaine/types";
import { priseDe, type ContexteChaine, type DependancesChaine, type EtatChaine } from "./chaine";
import { lireReglagesCoupesSon } from "./reglages-coupes-son";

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

const DELAI_MESURE_MS = 15 * 60_000;

/**
 * Soumet la mesure au premier tour (avant la mise en texte), puis la suit. Rend un état NEUF, ou celui reçu tel quel
 * quand il n'y a rien à faire. Ne lève jamais et n'attend rien : la chaîne part au même tour.
 */
export async function mesurerAuDepart(x: { etat: EtatChaine; commande: CommandeFabrication; ctx: ContexteChaine; deps: DependancesChaine }): Promise<EtatChaine> {
  const { etat, commande, ctx, deps } = x;
  const suivi = etat.alertesSon;
  if (etat.fini || etat.echec || (suivi && suivi.statut !== "soumis")) return etat;
  const maintenant = deps.maintenant?.() ?? Date.now();

  if (!suivi) {
    // `transcrire` déjà là : retouche ou vidéo plus ancienne, rien n'est mesuré.
    if (etat.travaux.transcrire || !lireReglagesCoupesSon(styleDeLaCommande(commande)).son.alertesSon) return etat;
    const prise = priseDe(commande);
    if (!prise) return etat;
    const id = `${ctx.travailId}-alertes`.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 200);
    const alertesSon: EtatAlertesSon = { statut: "soumis", id, depuis: new Date(maintenant).toISOString() };
    try {
      const { capaciteDisponible } = await import("@/services/capacites-conteneurs");
      if ((await capaciteDisponible("son.mesurer")).etat !== "disponible") return etat;
      const source = deps.facecam.mode === "simulation" || !deps.urlLecture ? `https://simulation.invalid/${prise.cle}` : await deps.urlLecture(prise.cle);
      const r = await deps.facecam.soumettre("son", { idTravail: id, source, parametres: { etape: "mesurer" } });
      if (r.statut === "echec") alertesSon.statut = "non-fait";
    } catch {
      console.warn("[facecam] mesure du son non demandée.");
      alertesSon.statut = "non-fait";
    }
    return { ...etat, alertesSon };
  }

  const tropLong = maintenant - Date.parse(suivi.depuis) > DELAI_MESURE_MS;
  const nonFaite: EtatChaine = { ...etat, alertesSon: { ...suivi, statut: "non-fait" } };
  /** Abandonnée pour lenteur : le calcul est arrêté au serveur, sinon « Arrêter » ne le viserait plus. */
  const abandonner = async () => {
    // Appelée sur le fournisseur, pas détachée.
    await (deps.facecam as { annuler?: (route: "son", id: string) => Promise<void> }).annuler?.("son", suivi.id)?.catch(() => undefined);
    return nonFaite;
  };
  try {
    const r = await deps.facecam.suivre("son", suivi.id);
    if (r.statut === "echec" && !r.erreur.reessayable) return nonFaite;
    if (r.statut !== "termine") return tropLong ? abandonner() : etat;
    const mesures = mesuresPourAvis(r.resultat);
    if (!mesures) return nonFaite;
    const constats = constatsSon(evaluerPriseBrute(mesures));
    return {
      ...etat,
      alertesSon: { ...suivi, statut: "fait", mesures: mesures as EtatAlertesSon["mesures"] },
      // Les constats des autres mesures (image, couleurs) restent.
      ...(constats.length ? { constatsPrise: [...(etat.constatsPrise ?? []).filter((c) => !c.id.startsWith("son-")), ...constats] } : {}),
    };
  } catch {
    return tropLong ? abandonner() : etat;
  }
}
