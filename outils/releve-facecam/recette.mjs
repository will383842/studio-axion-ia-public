/**
 * TABLEAU DE RECETTE du face caméra (X-09), sur trois vraies prises, à partir du relevé de `relever.mjs`. Aucune
 * connexion, aucune écriture : le tableau sort à l'écran. Mode d'emploi : `docs/facecam/RECETTE.md`.
 *
 *   node outils/releve-facecam/recette.mjs --travaux <travaux.json> --versions <versions.json> --prises <prises.json> [--montre <montre.json>]
 *
 * Seuls sortent des nombres, des identifiants et des mots d'une liste fermée : jamais de texte dit ni d'adresse.
 * Champ absent : « non mesuré », jamais 0. « Prêt » veut dire que le propriétaire peut regarder, jamais « publiable ».
 */
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { documents, relever } from "./relever.mjs";

export const NOMS_PRISES = ["interieur-hdr", "exterieur-4k", "difficile"];
const QUOI = ["coupe", "son", "sous-titre", "visage", "image", "animation", "ecran"];
const NON = "non mesuré";
/** Étapes que toutes les vidéos n'ont pas : leur absence n'est pas un manque. */
const FACULTATIVES = ["controle"];

export const PHRASE_PRET = "« Prêt » veut dire que le propriétaire peut regarder, jamais que c'est publiable.";
const LIMITE_COUT = "Le coût d'écriture du sujet n'est pas rattaché à la vidéo : il n'est pas dans ce tableau.";

/**
 * @typedef {{ version: string, prete?: boolean, dureeSec: unknown, essais: unknown, dureeParEtape: unknown, picMemoire: unknown, controles: unknown, cout: unknown }} Releve
 * @typedef {{ nom: string, version: string, dureePriseSec: number }} Prise
 * @typedef {{ nom: string, envoiSec?: number, interventions?: number, constats?: { instantSec: number, quoi: string, grave: boolean }[] }} Montre
 * @typedef {{ lignes: { ligne: string, valeurs: string[] }[], pret: boolean, manques: string[] }} Tableau
 */

const nombre = (v) => (Number.isFinite(v) ? String(v) : NON);
const paires = (o) => (o && typeof o === "object" ? Object.entries(o).map(([nom, n]) => `${nom} ${n}`).join(", ") : NON);
const cles = (o) => (o && typeof o === "object" ? Object.keys(o) : []);
const constatsTexte = (l) => (l.length ? l.map((c) => `${c.quoi} à ${c.instantSec} s`).join(", ") : "aucun");

/** Une colonne par prise, dans l'ordre des trois noms. @param {Releve[]} releves @param {Prise[]} prises @param {Montre[]} [montre] @returns {Tableau} */
export function tableauRecette(releves, prises, montre = []) {
  const manques = [];
  // Les étapes essayées comptent aussi : une étape sans temps ne disparaît pas du tableau.
  const vues = releves.filter((r) => prises.some((p) => p.version === r.version));
  const etapes = [...new Set(vues.flatMap((r) => [...cles(r.dureeParEtape), ...cles(r.essais)]))];
  const colonnes = NOMS_PRISES.map((nom) => {
    const prise = prises.find((p) => p.nom === nom);
    const releve = prise && releves.find((r) => r.version === prise.version);
    const vus = montre.filter((m) => m.nom === nom);
    const vu = vus[0];
    if (vus.length > 1) manques.push(`${nom} : parcours noté plusieurs fois`);
    if (!prise) manques.push(`${nom} : prise manquante`);
    else if (!releve) manques.push(`${nom} : aucun relevé pour cette version`);
    else {
      if (!releve.prete) manques.push(`${nom} : vidéo non livrée`);
      if (!Number.isFinite(releve.dureeSec)) manques.push(`${nom} : temps total ${NON}`);
      if (typeof releve.dureeParEtape !== "object") manques.push(`${nom} : temps par étape ${NON}`);
      else
        for (const n of etapes.filter((e) => !FACULTATIVES.includes(e))) {
          const t = releve.dureeParEtape?.[n];
          if (!Number.isFinite(t?.calculSec) || !Number.isFinite(t?.attenteSec)) manques.push(`${nom} : temps de l'étape ${n} ${NON}`);
        }
      if (typeof releve.cout !== "object") manques.push(`${nom} : coût non connu`);
    }
    if (!Number.isFinite(vu?.interventions)) manques.push(`${nom} : parcours non noté (interventions inconnues)`);
    else if (vu.interventions > 0) manques.push(`${nom} : ${vu.interventions} intervention(s)`);
    const graves = (vu?.constats ?? []).filter((c) => c.grave);
    if (graves.length) manques.push(`${nom} : constat grave, ${constatsTexte(graves)}`);
    return { prise, releve, vu, graves };
  });
  const versions = colonnes.flatMap((c) => (c.prise ? [c.prise.version] : []));
  if (new Set(versions).size !== versions.length) manques.push("la même version est donnée pour plusieurs prises");

  const ligne = (titre, valeur) => ({ ligne: titre, valeurs: colonnes.map((c) => valeur(c)) });
  const etape = (titre, nom, champ) => ligne(`${titre} · ${nom} (s)`, (c) => nombre(c.releve?.dureeParEtape?.[nom]?.[champ]));
  const lignes = [
    ligne("vidéo livrée sans intervention", (c) => (!c.releve || !Number.isFinite(c.vu?.interventions) ? NON : c.releve.prete && c.vu.interventions === 0 ? "oui" : "non")),
    ligne("envoi depuis le téléphone (s)", (c) => nombre(c.vu?.envoiSec)),
    ligne("temps total (s)", (c) => nombre(c.releve?.dureeSec)),
    ligne("temps pour une minute de prise (s)", (c) => (Number.isFinite(c.releve?.dureeSec) && c.prise.dureePriseSec > 0 ? String(Math.round((c.releve.dureeSec * 60) / c.prise.dureePriseSec)) : NON)),
    ...(etapes.length ? etapes.flatMap((n) => [etape("calcul", n, "calculSec"), etape("attente", n, "attenteSec")]) : [ligne("temps par étape", () => NON)]),
    ligne("mémoire la plus haute (Mo)", (c) => nombre(c.releve?.picMemoire)),
    ligne("essais par étape", (c) => paires(c.releve?.essais)),
    ligne("contrôle de fin : réussis, avertis, ratés, non faits", (c) => paires(c.releve?.controles)),
    ligne("coût réel", (c) => (typeof c.releve?.cout === "object" ? `${c.releve.cout.centimes} centimes (${c.releve.cout.devise})` : "coût non connu")),
    ligne("constats graves", (c) => (c.vu?.constats ? constatsTexte(c.graves) : NON)),
    ligne("autres constats", (c) => (c.vu?.constats ? constatsTexte(c.vu.constats.filter((x) => !x.grave)) : NON)),
  ];
  return { lignes, pret: manques.length === 0, manques };
}

/** @param {Tableau} tableau */
export function enMarkdown(tableau) {
  const rang = (cellules) => `| ${cellules.join(" | ")} |`;
  return [
    rang(["", ...NOMS_PRISES]),
    rang(["---", ...NOMS_PRISES.map(() => "---")]),
    ...tableau.lignes.map((l) => rang([l.ligne, ...l.valeurs])),
    "",
    PHRASE_PRET,
    LIMITE_COUT,
    "",
    `Prêt à être regardé : ${tableau.pret ? "oui" : "non"}`,
    ...tableau.manques.map((m) => `- ${m}`),
  ].join("\n");
}

/** Refus sans jamais recopier le contenu du fichier. */
class Refus extends Error {}

function verifierPrises(prises) {
  const bonnes =
    prises.length === NOMS_PRISES.length &&
    NOMS_PRISES.every((nom) => prises.filter((p) => p?.nom === nom).length === 1) &&
    prises.every((p) => /^[A-Za-z0-9._:-]{1,80}$/.test(p.version) && p.dureePriseSec > 0);
  if (!bonnes) throw new Refus(`prises : il en faut trois, nommées ${NOMS_PRISES.join(", ")}, chacune avec sa version et sa durée`);
  return prises;
}

function verifierMontre(montre) {
  const constat = (c) => Number.isFinite(c?.instantSec) && QUOI.includes(c.quoi) && typeof c.grave === "boolean";
  const bonne = montre.every(
    (m) => NOMS_PRISES.includes(m?.nom) && [m.envoiSec, m.interventions].every((x) => x === undefined || Number.isFinite(x)) && (m.constats === undefined || (Array.isArray(m.constats) && m.constats.every(constat))),
  );
  if (new Set(montre.map((m) => m?.nom)).size !== montre.length) throw new Refus("montre : une seule ligne par prise");
  if (!bonne) throw new Refus(`montre : noms des prises, nombres, et « quoi » parmi ${QUOI.join(", ")} ; aucune phrase libre`);
  return montre;
}

function principal() {
  const args = process.argv.slice(2);
  const option = (nom) => {
    const i = args.indexOf(nom);
    return i === -1 ? undefined : args[i + 1];
  };
  const [travaux, versions, prises, montre] = ["--travaux", "--versions", "--prises", "--montre"].map(option);
  if (!travaux || !versions || !prises) {
    console.error("usage : node recette.mjs --travaux <fichier.json> --versions <fichier.json> --prises <fichier.json> [--montre <fichier.json>]");
    process.exit(2);
  }
  try {
    const docs = documents(versions);
    const releves = relever(documents(travaux), docs).map((r) => ({ ...r, prete: docs.find((v) => v?.id === r.version)?.statut === "prete" }));
    console.log(enMarkdown(tableauRecette(releves, verifierPrises(documents(prises)), montre ? verifierMontre(documents(montre)) : [])));
  } catch (e) {
    // Jamais le contenu du fichier (texte dit possible) : seulement la nature de l'erreur.
    console.error(`ÉCHEC : ${e instanceof Refus ? e.message : `fichier illisible (${e?.code ?? e?.name ?? "erreur"})`}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) principal();
