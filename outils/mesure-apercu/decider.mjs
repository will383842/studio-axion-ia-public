/**
 * X-22a — un aperçu léger fait-il gagner du temps ? Scénarios, totaux, décision et tableau. Pur : aucun calcul lourd.
 *
 *   node outils/mesure-apercu/decider.mjs <mesures.jsonl> [d'autres fichiers]
 *
 * Une mesure (une ligne JSON) : { etape, taille: "normale" | "reduite", prise: "60s" | "180s", essai: 1 | 2 | 3,
 * dureeSec, picMo, erreur? }.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SEUIL_PART = 0.5;
export const CIBLE_PART = 0.35;
export const PRISES_MESUREES = /** @type {const} */ (["60s", "180s"]);
export const ESSAIS = /** @type {const} */ ([1, 2, 3]);
/** Écart toléré entre le plus court et le plus long essai d'une même étape. */
const DISPERSION_MAX = 0.25;
/** En deçà, l'écart n'est que du bruit (un contrôle de quelques centièmes de seconde). */
const ECART_NEGLIGEABLE_SEC = 1;
/** Pareilles aux deux tailles : mesurées une seule fois (en « normale »), comptées des deux côtés. */
export const ETAPES_COMMUNES = /** @type {const} */ (["texte", "visages", "son", "calage"]);
/** Ce que la taille réduite paie en plus : la copie réduite de la prise, avant la passe image. */
const EN_PLUS_EN_REDUIT = { passe: ["reduction"] };

/**
 * Étapes refaites, lues dans `partiesARefaire` et `etatPourRetouche` (`src/moteurs/montage-facecam/retouche.ts`).
 * Seules les retouches décident : l'aperçu n'existe jamais pour une première vidéo, et un aperçu sans soin du visage ne
 * montre pas ce qu'on change en D.
 */
export const SCENARIOS = {
  A: { nom: "première vidéo", etapes: ["texte", "visages", "son", "passe", "cadrage", "calage", "cartes", "composition", "controle"], decide: false },
  B: { nom: "une coupe changée", etapes: ["son", "cadrage", "calage", "cartes", "composition", "controle"], decide: true },
  C: { nom: "une carte ou un sous-titre changé", etapes: ["cartes", "composition", "controle"], decide: true },
  D: { nom: "le visage ou le teint changé", etapes: ["passe", "cadrage", "composition", "controle"], decide: false },
};

const mediane = (valeurs) => [...valeurs].sort((a, b) => a - b)[Math.floor(valeurs.length / 2)];

/** Médiane de trois essais d'une étape, ou la raison pour laquelle elle ne vaut rien. */
function resumerEtape(mesures, prise, etape, taille) {
  const nom = `${etape} (${taille}, prise de ${prise})`;
  const essais = ESSAIS.map((n) => mesures.findLast((m) => m.prise === prise && m.etape === etape && m.taille === taille && m.essai === n));
  if (essais.some((m) => !m || !Number.isFinite(m.dureeSec) || m.dureeSec < 0)) return { probleme: `essai manquant : ${nom}` };
  if (essais.some((m) => m.erreur)) return { probleme: `essai en erreur : ${nom}` };
  const durees = essais.map((m) => m.dureeSec);
  const min = Math.min(...durees);
  const ecart = Math.max(...durees) - min;
  if (ecart > min * DISPERSION_MAX && ecart >= ECART_NEGLIGEABLE_SEC) return { probleme: `essais qui s'écartent de plus de 25 % : ${nom}` };
  return { dureeSec: mediane(durees), picMo: Math.max(...essais.map((m) => m.picMo ?? 0)) };
}

/** Total d'un scénario à une taille ; `null` s'il manque quoi que ce soit (jamais une étape comptée 0). */
function totaliser(mesures, prise, etapes, taille) {
  let total = 0;
  let pic = 0;
  const problemes = [];
  for (const etape of etapes) {
    const commune = ETAPES_COMMUNES.includes(etape);
    const lues = [resumerEtape(mesures, prise, etape, commune ? "normale" : taille)];
    if (taille === "reduite") for (const plus of EN_PLUS_EN_REDUIT[etape] ?? []) lues.push(resumerEtape(mesures, prise, plus, "reduite"));
    for (const r of lues) {
      if (r.probleme) problemes.push(r.probleme);
      else {
        total += r.dureeSec;
        pic = Math.max(pic, r.picMo);
      }
    }
  }
  return { total: problemes.length ? null : total, pic, problemes };
}

/** @returns {{ verdict: "continuer" | "arreter" | "non-concluant", parScenario: Record<string, Record<string, { normal: number | null, reduit: number | null, part: number | null }>>, raisons: string[] }} */
export function decider(mesures) {
  const parScenario = {};
  const manques = new Set();
  const refus = [];
  for (const prise of PRISES_MESUREES) {
    parScenario[prise] = {};
    for (const [lettre, s] of Object.entries(SCENARIOS)) {
      const normal = totaliser(mesures, prise, s.etapes, "normale");
      const reduit = totaliser(mesures, prise, s.etapes, "reduite");
      const part = normal.total && reduit.total !== null ? reduit.total / normal.total : null;
      parScenario[prise][lettre] = { normal: normal.total, reduit: reduit.total, part };
      if (!s.decide) continue;
      if (part === null) [...normal.problemes, ...reduit.problemes].forEach((p) => manques.add(p));
      else {
        if (part > SEUIL_PART) refus.push(`scénario ${lettre} (${s.nom}), prise de ${prise} : l'aperçu prend plus de la moitié du temps de la vidéo finale`);
        if (reduit.pic > normal.pic) refus.push(`scénario ${lettre}, prise de ${prise} : le pic de mémoire de l'aperçu dépasse celui de la vidéo finale`);
      }
    }
  }
  if (manques.size) return { verdict: "non-concluant", parScenario, raisons: [...manques] };
  return { verdict: refus.length ? "arreter" : "continuer", parScenario, raisons: refus };
}

const nombre = (x, decimales) => (x === null ? "non mesuré" : x.toFixed(decimales).replace(".", ","));

export function tableauMarkdown(mesures) {
  if (!mesures.length) {
    const lignes = Object.entries(SCENARIOS).map(([lettre, s]) => `| ${lettre} : ${s.nom} | ${s.decide ? "oui" : "non"} | mesure non faite |`);
    return ["| Scénario | Décide | Résultat |", "|---|---|---|", ...lignes, "", "Verdict : mesure non faite."].join("\n");
  }
  const r = decider(mesures);
  const lignes = PRISES_MESUREES.flatMap((prise) =>
    Object.entries(SCENARIOS).map(([lettre, s]) => {
      const p = r.parScenario[prise][lettre];
      return `| ${prise} | ${lettre} : ${s.nom} | ${s.decide ? "oui" : "non"} | ${nombre(p.normal, 1)} | ${nombre(p.reduit, 1)} | ${nombre(p.part, 2)} |`;
    }),
  );
  const verdict = { continuer: "continuer", arreter: "arrêter", "non-concluant": "non concluant, à remesurer" }[r.verdict];
  return ["| Prise | Scénario | Décide | Finale (s) | Aperçu (s) | Part |", "|---|---|---|---|---|---|", ...lignes, "", `Verdict : ${verdict}.`, ...r.raisons.map((x) => `- ${x}`)].join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const mesures = process.argv.slice(2).flatMap((f) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)));
  console.log(tableauMarkdown(mesures));
}
