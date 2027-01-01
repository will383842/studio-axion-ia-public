/**
 * D-24 : les ordres de réglage et de version dits au chat. PUR : aucun appel, aucun dépôt. Une demande simple est comprise
 * ici, sans Claude ; une phrase avec autre chose dedans rend `null`. Rien n'est appliqué : les bornes et les champs ouverts
 * sont ceux de l'écran (D-20a), vérifiés par l'appelant. Aucun appelant tant que le chat n'est pas branché.
 */
import type { RatioFacecam } from "@/briques/formats-facecam/ratios";
import type { CleReglage, ReglagesEcran } from "@/domaine/reglages-facecam-ecran";
import type { MotMonteur } from "./temps";

export type OrdreMontage =
  | { sorte: "regler"; valeurs: ReglagesEcran }
  | { sorte: "voisin"; champ: "retouche" | "rythmePlans" | "rythmeCoupes"; sens: "plus" | "moins" }
  | { sorte: "version"; numero: number }
  | { sorte: "format"; retirer: RatioFacecam[] }
  | { sorte: "demander"; phrase: string } // ambigu : on demande, on ne fait rien
  | { sorte: "renvoi"; phrase: string }; // réglable à l'écran seulement, ou pas encore

const pasEncore = (quoi: string) => `Pas encore possible : ${quoi} pas encore.`;

/** Un champ oublié ne compile pas. */
export const ORDRE_DU_CHAMP: Record<CleReglage, { exemple: string } | { renvoi: string }> = {
  niveauAnimation: { exemple: "animations posées" },
  retouche: { exemple: "visage un peu moins bronzé" },
  placeSousTitres: { exemple: "sous-titres au milieu" },
  formats: { exemple: "enlève le carré" },
  rythmeCoupes: { exemple: "coupes plus serrées" },
  profilSon: { exemple: "voix plus nette" },
  rythmePlans: { exemple: "plans plus calmes" },
  look: { renvoi: pasEncore("les couleurs d'ambiance ne se choisissent") },
  cadence: { renvoi: pasEncore("le nombre d'images par seconde ne se règle") },
  lumiereStable: { renvoi: pasEncore("la lumière stable ne se règle") },
  dents: { renvoi: pasEncore("les dents ne se règlent") },
  montrerVisage: { renvoi: pasEncore("la validation du visage avant / après ne se règle") },
  volumeBruitages: { renvoi: pasEncore("le volume des bruitages ne se règle") },
};

/** Mêmes règles de lecture que les ordres d'habillage (D-23). */
const normaliser = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, " ").replace(/(?<=[a-z])-(?=[a-z])/g, " ").replace(/[.!?]+\s*$/g, "").replace(/\s+/g, " ").trim();

const regler = (valeurs: ReglagesEcran): OrdreMontage => ({ sorte: "regler", valeurs });
const voisin = (champ: "retouche" | "rythmePlans" | "rythmeCoupes", sens: "plus" | "moins"): OrdreMontage => ({ sorte: "voisin", champ, sens });
const renvoiDe = (cle: CleReglage): OrdreMontage => ({ sorte: "renvoi", phrase: (ORDRE_DU_CHAMP[cle] as { renvoi: string }).renvoi });

const VISAGE = "(?:(?:mets |je veux )?(?:le |mon )?visage )";
const PEU = "(?:un (?:petit )?peu )?";
const VOIX = "(?:(?:mets |je veux )?(?:la |ma |une )?voix )";

const FORMATS: Record<string, RatioFacecam> = { carre: "1:1", carree: "1:1", "1:1": "1:1", portrait: "4:5", "4:5": "4:5", horizontal: "16:9", horizontale: "16:9", "16:9": "16:9" };

/** Chaque règle lit la partie ENTIÈRE : un mot de trop la laisse à Claude. */
const REGLES: readonly [RegExp, (m: RegExpExecArray) => OrdreMontage | null][] = [
  [new RegExp(`^${VISAGE}?${PEU}(moins|plus) (?:bronze|maquille|retouche)$`), (m) => voisin("retouche", m[1] as "plus" | "moins")],
  // « plus naturel » sans « visage » peut parler de la voix : Claude décide.
  [new RegExp(`^${VISAGE}${PEU}plus naturel$`), () => voisin("retouche", "moins")],
  [new RegExp(`^${VISAGE}(aucun|sans retouche|naturel|soigne)$`), (m) => regler({ retouche: m[1] === "soigne" ? "soigne" : m[1] === "naturel" ? "naturel" : "aucun" })],
  [/^garde ce teint$/, () => ({ sorte: "renvoi", phrase: "Le teint se garde dans l'écran « Mon style »." })],
  [/^(?:plus|moins) de rythme$/, () => ({ sorte: "demander", phrase: "Les animations, les plans ou les coupes ?" })],
  [/^(?:les |des )?(?:plans )?(?:plus )?(?:lents?|calmes?|poses?)$/, (m) => (/plus|plans/.test(m[0]) ? voisin("rythmePlans", "moins") : null)],
  [/^(?:les |des )?(?:plans )?plus (?:rapides?|dynamiques?)$/, () => voisin("rythmePlans", "plus")],
  [/^(?:les |des )?coupes (plus|moins) serrees$/, (m) => voisin("rythmeCoupes", m[1] as "plus" | "moins")],
  [/^(?:les |des )?coupes (naturelles|posees|comme d habitude)$/, (m) => regler({ rythmeCoupes: m[1] === "naturelles" ? "naturel" : m[1] === "posees" ? "pose" : "actuel" })],
  [new RegExp(`^${VOIX}plus (?:nette|claire)$`), () => regler({ profilSon: "clair" })],
  [new RegExp(`^${VOIX}plus naturelle$`), () => regler({ profilSon: "naturel" })],
  [/^laisse ma voix(?: telle quelle| comme elle est)?$/, () => regler({ profilSon: "aucun" })],
  [/^(?:mets )?(?:les )?sous titres (au milieu|sous la bouche|en bas)$/, (m) => regler({ placeSousTitres: m[1] === "au milieu" ? "milieu" : "bas" })],
  [/^(?:mets |je veux )?(?:les |des )?animations (posees|rythmees|intenses)$/, (m) => regler({ niveauAnimation: m[1] === "posees" ? "sobre" : m[1] === "rythmees" ? "equilibre" : "dynamique" })],
  [/^(?:enleve|retire|supprime) (?:le |la |l )?(?:(?:version|format) )?(carree?|portrait|horizontale?|1:1|4:5|16:9)$/, (m) => ({ sorte: "format", retirer: [FORMATS[m[1]]] })],
  [/^(?:(?:reviens|retourne) a|remets|reprends|je prefere|je veux) la version (\d+)$/, (m) => ({ sorte: "version", numero: Number(m[1]) })],
  [/^(?:en |mets )?\d+ images (?:par|a la) seconde$/, () => renvoiDe("cadence")],
  [/^(?:mets )?(?:la )?lumiere stable$/, () => renvoiDe("lumiereStable")],
];

function lirePartie(partie: string): OrdreMontage | null {
  for (const [motif, lire] of REGLES) {
    const m = motif.exec(partie);
    if (m) return lire(m);
  }
  return null;
}

/** `null` : Claude décide. Une seule partie non comprise suffit. `x.mots` : réservé aux ordres sur les coupes et les plans. */
export function ordresMontage(demande: string, x: { mots: readonly MotMonteur[] }): OrdreMontage[] | null {
  void x;
  // Une question n'est jamais un ordre : elle referait la vidéo.
  if (/\?[\s!.]*$/.test(demande)) return null;
  const ordres = normaliser(demande).split(" et ").map(lirePartie);
  return ordres.every((o): o is OrdreMontage => o !== null) ? ordres : null;
}
