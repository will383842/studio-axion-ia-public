/**
 * Carte de qualité de la prise : évalue des mesures déjà faites et rend un AVIS en français simple. PUR.
 * Une mesure absente, NaN ou infinie ne lève jamais d'exception : le critère devient « non-mesure », sans conseil.
 * Aucun critère ne bloque : le résumé dit toujours que la prise reste utilisable.
 */
import type { AvisQualitePrise, CleCritere, CritereQualite, EtatCritere, MesuresPrise } from "./types";
import {
  BRUTE_ECART_VOIX_FOND_MIN_DB,
  BRUTE_PART_SATUREE_MAX,
  BRUTE_RETOMBEE_MAX_MS,
  BRUTE_SONIE_MIN,
  BRUIT_FOND_MAX_DB,
  BRUIT_VISAGE_MAX,
  CRETE_MAX_DBTP,
  ECART_COULEUR_A_AMELIORER,
  ECART_COULEUR_MOYEN,
  LUMINOSITE_MAX,
  LUMINOSITE_MIN,
  MARGE_ERREUR_CALCUL,
  SONIE_BONNE_MAX,
  SONIE_BONNE_MIN,
  SONIE_MOYENNE_MAX,
  SONIE_MOYENNE_MIN,
  VISAGE_CENTRE_X,
  VISAGE_ECART_X_MAX,
  YEUX_CENTRE_Y_MAX,
  YEUX_CENTRE_Y_MIN,
} from "./seuils";

/** Les neuf critères d'une vidéo finie. */
const CLES_FINIE: readonly CleCritere[] = Object.freeze([
  "luminosite",
  "bruit-visage",
  "couleur-peau",
  "sonie",
  "crete",
  "bruit-fond",
  "cadrage",
  "yeux",
  "hdr",
]);

/** Ordre fixe de toutes les clés : les neuf d'une vidéo finie, puis celles de la prise brute. */
export const CLES_CRITERES: readonly CleCritere[] = Object.freeze([...CLES_FINIE, "vent", "echo", "canal-muet"]);

/** Une mesure n'est exploitable que si c'est un nombre fini (ni NaN, ni Infinity). */
function nombreFini(valeur: unknown): valeur is number {
  return typeof valeur === "number" && Number.isFinite(valeur);
}

function critere(cle: CleCritere, etat: EtatCritere, conseil: string | null = null): CritereQualite {
  return { cle, etat, conseil };
}

function evaluerLuminosite(valeur: unknown): CritereQualite {
  if (!nombreFini(valeur)) return critere("luminosite", "non-mesure");
  if (valeur < LUMINOSITE_MIN) {
    return critere("luminosite", "a-ameliorer", "Rapprochez-vous d'une fenêtre : le visage est trop sombre.");
  }
  if (valeur > LUMINOSITE_MAX) {
    return critere("luminosite", "a-ameliorer", "Éloignez-vous de la fenêtre ou baissez la lumière : le visage est trop clair.");
  }
  return critere("luminosite", "bon");
}

function evaluerBruitVisage(valeur: unknown): CritereQualite {
  if (!nombreFini(valeur)) return critere("bruit-visage", "non-mesure");
  if (valeur > BRUIT_VISAGE_MAX) {
    return critere("bruit-visage", "a-ameliorer", "Éclairez mieux votre visage : la caméra produira moins de grain.");
  }
  return critere("bruit-visage", "bon");
}

function evaluerCouleurPeau(valeur: unknown): CritereQualite {
  if (!nombreFini(valeur)) return critere("couleur-peau", "non-mesure");
  if (valeur >= ECART_COULEUR_A_AMELIORER) {
    return critere("couleur-peau", "a-ameliorer", "Évitez de mélanger une fenêtre et une lampe : la couleur de la peau change trop.");
  }
  if (valeur >= ECART_COULEUR_MOYEN) {
    return critere("couleur-peau", "moyen", "Gardez une seule source de lumière : la couleur de la peau reste alors plus stable.");
  }
  return critere("couleur-peau", "bon");
}

function evaluerSonie(valeur: unknown): CritereQualite {
  if (!nombreFini(valeur)) return critere("sonie", "non-mesure");
  if (valeur >= SONIE_BONNE_MIN && valeur <= SONIE_BONNE_MAX) return critere("sonie", "bon");
  if (valeur >= SONIE_MOYENNE_MIN && valeur < SONIE_BONNE_MIN) {
    return critere("sonie", "moyen", "Rapprochez un peu le micro : le son reste un peu faible.");
  }
  if (valeur > SONIE_BONNE_MAX && valeur <= SONIE_MOYENNE_MAX) {
    return critere("sonie", "moyen", "Éloignez un peu le micro : le son est un peu fort.");
  }
  if (valeur < SONIE_MOYENNE_MIN) {
    return critere("sonie", "a-ameliorer", "Le son est trop faible : rapprochez le micro à 15-20 cm.");
  }
  return critere("sonie", "a-ameliorer", "Le son est trop fort : éloignez le micro ou baissez le niveau d'enregistrement.");
}

function evaluerCrete(valeur: unknown): CritereQualite {
  if (!nombreFini(valeur)) return critere("crete", "non-mesure");
  if (valeur > CRETE_MAX_DBTP) {
    return critere("crete", "a-ameliorer", "Baissez le niveau d'enregistrement : le son sature sur les pics.");
  }
  return critere("crete", "bon");
}

function evaluerBruitFond(valeur: unknown): CritereQualite {
  if (!nombreFini(valeur)) return critere("bruit-fond", "non-mesure");
  if (valeur > BRUIT_FOND_MAX_DB) {
    return critere("bruit-fond", "a-ameliorer", "Coupez la ventilation ou fermez la fenêtre : le bruit de fond s'entend.");
  }
  return critere("bruit-fond", "bon");
}

function evaluerCadrage(centreX: unknown): CritereQualite {
  if (!nombreFini(centreX)) return critere("cadrage", "non-mesure");
  if (Math.abs(centreX - VISAGE_CENTRE_X) > VISAGE_ECART_X_MAX + MARGE_ERREUR_CALCUL) {
    return critere("cadrage", "a-ameliorer", "Recentrez votre visage dans le cadre : il est décalé sur le côté.");
  }
  return critere("cadrage", "bon");
}

function evaluerYeux(centreY: unknown): CritereQualite {
  if (!nombreFini(centreY)) return critere("yeux", "non-mesure");
  if (centreY < YEUX_CENTRE_Y_MIN) {
    return critere("yeux", "a-ameliorer", "Descendez un peu la caméra : le visage est trop haut dans le cadre.");
  }
  if (centreY > YEUX_CENTRE_Y_MAX) {
    return critere("yeux", "a-ameliorer", "Montez la caméra à la hauteur des yeux : le visage est trop bas dans le cadre.");
  }
  return critere("yeux", "bon");
}

function evaluerHdr(valeur: unknown): CritereQualite {
  if (valeur === true) {
    return critere("hdr", "a-ameliorer", "Désactivez le HDR du téléphone, filmez en SDR.");
  }
  if (valeur === false) return critere("hdr", "bon");
  return critere("hdr", "non-mesure");
}

/** Phrase de synthèse : toujours un avis, jamais un refus ni un blocage. */
function resumeDe(criteres: CritereQualite[]): string {
  const mesures = criteres.filter((c) => c.etat !== "non-mesure").length;
  if (mesures === 0) return "Aucune mesure disponible : cet avis ne peut pas encore vous conseiller.";
  const aAmeliorer = criteres.filter((c) => c.etat === "a-ameliorer").length;
  const aPeaufiner = criteres.filter((c) => c.etat === "moyen").length;
  if (aAmeliorer > 0) {
    return `Votre prise reste utilisable : ${aAmeliorer} point${aAmeliorer > 1 ? "s" : ""} à améliorer pour la prochaine fois.`;
  }
  if (aPeaufiner > 0) {
    return `Votre prise est utilisable : ${aPeaufiner} point${aPeaufiner > 1 ? "s" : ""} à peaufiner si vous le souhaitez.`;
  }
  return "Votre prise est de bonne qualité. Continuez ainsi !";
}

/**
 * Évalue une prise à partir de ses mesures. Une entrée vide rend neuf critères « non-mesure ».
 * Ne lève jamais : les valeurs absurdes (NaN, Infinity, mauvais type) rendent le critère « non-mesure ».
 */
export function evaluerQualitePrise(mesures: MesuresPrise = {}): AvisQualitePrise {
  try {
    const m: MesuresPrise = mesures && typeof mesures === "object" ? mesures : {};
    const visage = m.visage;
    const criteres: CritereQualite[] = [
      evaluerLuminosite(m.luminanceVisage),
      evaluerBruitVisage(m.bruitVisage),
      evaluerCouleurPeau(m.ecartCouleurPeau),
      evaluerSonie(m.sonieLufs),
      evaluerCrete(m.cretedBTP),
      evaluerBruitFond(m.bruitDeFondDb),
      evaluerCadrage(visage?.centreX),
      evaluerYeux(visage?.centreY),
      evaluerHdr(m.hdr),
    ];
    return { criteres, resume: resumeDe(criteres) };
  } catch {
    const criteres = CLES_FINIE.map((cle) => critere(cle, "non-mesure"));
    return { criteres: [...criteres], resume: "Aucune mesure exploitable : cet avis ne peut pas encore vous conseiller." };
  }
}

/** `null` : pas de mesure ; `true` : le souci est là. */
function souci(cle: CleCritere, present: boolean | null, conseil: string): CritereQualite {
  if (present === null) return critere(cle, "non-mesure");
  return present ? critere(cle, "a-ameliorer", conseil) : critere(cle, "bon");
}

/**
 * Carte d'une prise BRUTE (B-14), dans l'ordre d'importance. Un micro coupé dit tout à lui seul ; le vent explique le
 * bruit et la résonance.
 */
export function evaluerPriseBrute(mesures: MesuresPrise): AvisQualitePrise {
  const m = mesures;
  const muet = m.canalMuet === 2;
  const vent = m.vent === true;
  const juger = (valeur: number | undefined, mauvais: (v: number) => boolean, tu = false) =>
    !tu && !muet && nombreFini(valeur) ? mauvais(valeur) : null;
  const criteres = [
    souci("canal-muet", nombreFini(m.canalMuet) ? muet : null, "On ne vous entend presque pas : le micro était peut-être coupé."),
    souci("crete", juger(m.partSaturee, (v) => v > BRUTE_PART_SATUREE_MAX), "Le son sature : il grésille quand vous parlez fort. Éloignez un peu le micro."),
    souci("vent", muet || typeof m.vent !== "boolean" ? null : vent, "Il y a du vent dans le micro. Mettez-vous à l'abri ou ajoutez une protection."),
    souci("sonie", juger(m.sonieLufs, (v) => v < BRUTE_SONIE_MIN), "Votre voix est très faible : rapprochez le micro."),
    souci("bruit-fond", juger(m.ecartVoixFondDb, (v) => v < BRUTE_ECART_VOIX_FOND_MIN_DB, vent), "Il y a beaucoup de bruit autour de vous."),
    souci("echo", juger(m.retombeeMs, (v) => v > BRUTE_RETOMBEE_MAX_MS, vent), "La pièce résonne. Une pièce avec des tissus ira mieux."),
  ];
  return { criteres, resume: resumeDe(criteres) };
}
