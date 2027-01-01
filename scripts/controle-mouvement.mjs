#!/usr/bin/env node
// [D-02] Contrôle du mouvement : une plaquette n'invente ni son mouvement ni ses couleurs. Node seul, aucune dépendance.
//
//   node scripts/controle-mouvement.mjs [--racine .] [--dossier <plaquettes>] [--exceptions <json>] [--minimum 26]
//
// Les exceptions comptent des LIGNES par fichier et par règle : plus = rouge, moins = rouge aussi (la liste ne peut que
// baisser). `communs/`, planches, scènes d'essai et mesures ne sont pas lus. Les commentaires sont retirés avant lecture.
import fs from "node:fs";
import path from "node:path";

const REGLES = [
  { nom: "spring(", motif: /\bspring\(/, remede: "entrer() ou ressort() de communs/mouvement" },
  { nom: "Easing.", motif: /\bEasing\./, remede: "les courbes nommées de communs/mouvement" },
  { nom: "cubic-bezier", motif: /cubic-bezier/, remede: "entrer() ou sortir() de communs/mouvement" },
  { nom: "blur(", motif: /\bblur\(/, remede: "entrer() sans flou (communs/mouvement)" },
  { nom: "couleur", motif: /#[0-9a-fA-F]{3,8}\b|\brgba?\(/, remede: "COULEURS ou accents() de communs/briques-v4" },
];
const HORS_CHAMP = /^(Planche|Scenes|Enchainement|mesurer|mots-demo|plan-lot|controle-lot|rendus-|entree-)/;

/** Retire les commentaires en gardant les numéros de ligne ; un `//` écrit dans une chaîne reste. */
export function sansCommentaires(source) {
  return source.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`/g,
    (m) => (m.startsWith("/*") || m.startsWith("//") ? m.replace(/[^\n]/g, "") : m),
  );
}

function fichiersDe(racine, dossier) {
  return fs
    .readdirSync(path.join(racine, dossier), { recursive: true, encoding: "utf8" })
    .map((f) => f.split(path.sep).join("/"))
    .filter((f) => /\.tsx?$/.test(f) && !f.split("/").includes("communs") && !HORS_CHAMP.test(path.posix.basename(f)))
    .map((f) => `${dossier}/${f}`)
    .sort();
}

export function controler({ racine, dossier, exceptions, minimum }) {
  const permis = JSON.parse(fs.readFileSync(path.join(racine, exceptions), "utf8")).fichiers ?? {};
  const fichiers = fichiersDe(racine, dossier);
  const defauts = [];
  if (fichiers.length < minimum) defauts.push(`${dossier} : ${fichiers.length} fichiers lus, ${minimum} au moins attendus`);
  for (const inconnu of Object.keys(permis).filter((f) => !fichiers.includes(f)))
    defauts.push(`${inconnu} : fichier inconnu dans les exceptions, retirez cette exception`);
  for (const fichier of fichiers) {
    const lignes = sansCommentaires(fs.readFileSync(path.join(racine, fichier), "utf8")).split("\n");
    for (const { nom, motif, remede } of REGLES) {
      const vues = lignes.flatMap((l, i) => (motif.test(l) ? [i + 1] : []));
      const droit = permis[fichier]?.[nom] ?? 0;
      if (vues.length > droit)
        for (const n of vues) defauts.push(`${fichier}:${n} [${nom}] (${vues.length} lignes pour ${droit} permises) : employez ${remede}`);
      else if (vues.length < droit)
        defauts.push(`${fichier} [${nom}] : ${vues.length} ligne(s) pour ${droit} permises, retirez cette exception (baissez le nombre)`);
    }
  }
  return { fichiers: fichiers.length, defauts };
}

const options = {
  racine: path.resolve(import.meta.dirname, ".."),
  dossier: "studio-rendu/compositions/interface-claire/motion-v4",
  exceptions: "scripts/controle-mouvement-exceptions.json",
  minimum: 26,
};
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  for (let i = 2; i + 1 < process.argv.length; i += 2) options[process.argv[i].slice(2)] = process.argv[i + 1];
  const { fichiers, defauts } = controler({ ...options, minimum: Number(options.minimum) });
  for (const d of defauts) console.log(d);
  console.log(`contrôle du mouvement : ${fichiers} fichiers lus, ${defauts.length} défaut(s)`);
  process.exit(defauts.length ? 1 : 0);
}
