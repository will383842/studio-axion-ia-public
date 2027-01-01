#!/usr/bin/env node
// [X-04] Garde « rien de privé dans le dépôt public ». Sans IA, sans réseau, modules `node:` seuls : la CI lit ce
// fichier SEUL sur la branche principale, pour qu'une demande de fusion ne puisse pas désarmer la garde.
//
//   node rien-de-prive.mjs --base <ref> --tete <ref>
//   Références en entier (refs/remotes/origin/…) ou identifiants de commit : un nom court peut désigner une étiquette.
//   Variables : MOTS_CLIENTS, MOTS_FONDATEUR (secrets : jamais écrits ici ni affichés ; un mot par ligne).
//   Titre et texte de la demande : lus dans le fichier GITHUB_EVENT_PATH ; à défaut, dans TEXTE_PR.
//
// Contrôle les lignes AJOUTÉES, les médias neufs ou renommés et le texte de la demande. Sortie 1 si une fuite rouge.
//
// NON COUVERT (à relire par un humain) :
//  - le contenu des images, des vidéos, des sons, des PDF et de tout fichier binaire (texte en UTF-16 compris) ;
//  - les journaux d'exécution et les pièces produites par les workflows ;
//  - les messages de commit, les commentaires, et l'historique intermédiaire (une valeur ajoutée puis retirée) ;
//  - une demande qui modifie ce script ou son workflow.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const DOSSIERS_MEDIAS_PERMIS = Object.freeze([
  "docs/formats/",
  "docs/captures/",
  "docs/facecam/",
  "docs/facecam-animee-v2/",
  "docs/facecam-animee-v3/",
  "docs/facecam-animee-v4/",
  "docs/vignettes/",
  "tests/cas-concret/temoin/",
  "tests/cas-concret/fidelite-v4/",
  "tests/image-video/sons/",
  "studio-rendu/compositions/",
  "studio-rendu/essais-visuels/",
  "public/demo/",
  "public/bruitages/",
  "public/icones/",
  "src/briques/motion/",
  "src/briques/sous-titres/",
  "outils/maquettes-variete/sortie/",
  "tests/fixtures/banc-coupes/",
]);

// Fichiers dispensés des seuls contrôles « prix écrit » et « média hors dossier » : tarifs techniques déjà admis par la
// garde des règles de fer, et quatre images ou vidéos de remplacement sans visage.
export const EXCEPTIONS_NOMMEES = Object.freeze([
  "src/fournisseurs/claude/tarifs.ts",
  "src/app/(studio)/ecrire/sujets/[id]/page.tsx",
  "src/app/(studio)/ecrire/sujets/actions.ts",
  "src/app/(studio)/reglages/actions-credit-claude.ts",
  "src/app/(studio)/reglages/actions.ts",
  "src/app/(studio)/reglages/page.tsx",
  "src/app/(studio)/styleguide/Vitrine.tsx",
  "src/components/fabrication/EncartCout.tsx",
  "src/components/formats/cas-concret/document/texte.ts",
  "src/components/formats/image-video/vue.ts",
  "src/components/generateur/FicheSujet.tsx",
  "src/components/personnages/OngletVoix.tsx",
  "src/components/prononciations/useEcoute.ts",
  "src/components/reglages/montants-euros.ts",
  "src/components/ui/JaugeBudget.tsx",
  "src/components/ui/index.ts",
  "studio-rendu/compositions/interface-claire/motion-v4/communs/prise-complete-IMG7747.mp4",
  "studio-rendu/compositions/interface-claire/motion-v4/communs/prise-commune-1080x1920.png",
  "studio-rendu/compositions/interface-claire/demo-v2/prise-commune-1080x1920.png",
  "docs/facecam-animee-v2/prise-commune-1080x1920.png",
]);

export const PLAFOND_BANC_COUPES_OCTETS = 6 * 1024 * 1024;

const BANC = "tests/fixtures/banc-coupes/";
const TEXTE = "texte de la demande";
const REGLAGES = "réglages de GitHub";
const AVERTISSEMENTS = new Set(["image-jointe", "piece-publiee", "secret-absent", "octet-nul"]);
const MEDIA = /\.(?:png|jpe?g|webp|gif|avif|heic|mp4|mov|webm|mkv|wav|mp3|m4a|flac|ogg|pdf)$/i;
// Formats binaires connus : un octet nul y est normal.
const BINAIRE_ATTENDU = /\.(?:woff2?|ttf|otf|eot|ico|zip|gz|tgz|wasm|bin)$/i;
const WORKFLOW = /^\.github\/workflows\/[^/]+\.ya?ml$/;
const IMAGE_JOINTE = /!\[[^\]]*\]\([^)]*\)|<(?:img|video)\b[^>]*>|https:\/\/(?:github\.com\/user-attachments\/(?:assets|files)|(?:private-)?user-images\.githubusercontent\.com)\/[^\s)"'>]+/gi;

// --- Motifs -----------------------------------------------------------------------------------------------------------
const NOM_DE_COMPTE = "[\\p{L}\\p{N}_]";
const CHEMINS = [
  // Disque Windows, barres simples, doubles ou obliques ; formes « /c/… », « /mnt/c/… » et « /cygdrive/c/… » comprises.
  new RegExp(`(?<![\\p{L}])(?:[a-z]:|(?<![\\w.])(?:/mnt|/cygdrive)?/[a-z])[\\\\/]+users[\\\\/]+${NOM_DE_COMPTE}`, "iu"),
  new RegExp(`(?<![\\w.~-])/Users/${NOM_DE_COMPTE}`, "u"),
  // Dispensés : la machine de la CI et le dossier de ce dépôt dans le bac à sable du cloud, sans rien de personnel.
  new RegExp(`(?<![\\w.~-])/home/(?!(?:runner|user/studio-axion-ia-public)(?![\\p{L}\\p{N}_-]))${NOM_DE_COMPTE}`, "u"),
];

const IPV4 = /(?<![\w.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w-]|\.\d)/g;
// Ce qui précède un numéro de version à quatre nombres (et non une adresse).
// Dont l'épinglage « paquet==1.2.3.4 », collé des deux côtés.
const AVANT_VERSION = /(?:\bversions?\b["'\s:=]*|[~^]|[<>]=\s*|[\w\]](?:==|~=)|\b(?:Chrome|Chromium|Edg|OPR|Version)\/)$/i;
// Tracé SVG entre guillemets : « M… » puis des commandes et des nombres, où les points se suivent sans être une adresse.
const TRACE_SVG = /(["'])(\s*[Mm](?=[\s,]*[-+]?\.?\d)[MmLlHhVvCcSsQqTtAaZzEe0-9\s,.+-]*)(?=\1|$)/g;
const tracesSvg = (ligne) =>
  [...ligne.matchAll(TRACE_SVG)]
    .filter((m) => (m[2].match(/[MmLlHhVvCcSsQqTtAaZz]/g)?.length ?? 0) >= 2)
    .map((m) => [m.index, m.index + m[0].length]);
function estPrivee([a, b, c]) {
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && (b === 168 || (b === 0 && c === 2)))
    || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
    || (a === 203 && b === 0 && c === 113);
}
function ipPublique(ligne) {
  let traces;
  for (const m of ligne.matchAll(IPV4)) {
    const n = m.slice(1, 5).map(Number);
    if (!n.every((x) => x <= 255) || estPrivee(n)) continue;
    // Fenêtre bornée avant l'adresse : relire toute la ligne à chaque fois prendrait un temps quadratique.
    if (AVANT_VERSION.test(ligne.slice(Math.max(0, m.index - 200), m.index))) continue;
    traces ??= tracesSvg(ligne);
    if (!traces.some(([debut, fin]) => m.index > debut && m.index < fin)) return true;
  }
  return false;
}

const CLES = [
  /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/,
  /(?<![A-Za-z0-9])sk-(?:ant-|proj-|svcacct-)?(?=[A-Za-z_-]{0,300}\d)[A-Za-z0-9_-]{20,}/,
  /(?<![A-Za-z0-9])(?:[sr]k_live_|whsec_)[A-Za-z0-9]{16,}/,
  // Clé en sk_ seule : un segment long avec au moins un chiffre, ce qui épargne les identifiants ordinaires.
  /(?<![A-Za-z0-9_])sk_(?:[A-Za-z0-9]{1,8}_){0,3}(?=[A-Za-z]*\d)[A-Za-z0-9]{16,}/,
  /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|glpat-[A-Za-z0-9_-]{20,})/,
  /(?<![A-Za-z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Za-z0-9])/,
  /(?<![A-Za-z0-9])(?:AIza[A-Za-z0-9_-]{35}|xox[abprs]-[A-Za-z0-9-]{20,}|hf_[A-Za-z0-9]{30,}|npm_[A-Za-z0-9]{36})/,
  // Jeton Telegram (aussi collé à « bot » dans une adresse) et clé SendGrid, avec ou sans guillemets.
  /(?:(?<![A-Za-z0-9])|(?<=bot))\d{8,10}:[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/,
  /(?<![A-Za-z0-9])SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/,
  /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
];
// Jeton long affecté à un nom en KEY, TOKEN ou SECRET. Entre le nom et la valeur : `env["…"]`, une annotation de type
// TypeScript, ou un repli `??` / `||`.
const NOM = "(?<![\\w-])([A-Za-z_][\\w-]*)[\"']?\\]?";
const TYPE = "(?:\\??\\s*:\\s*[A-Za-z_][\\w.<>\\[\\]| &]{0,60}?(?==))?";
const OPERATEUR = "\\s*(:=|\\?\\?=?|\\|\\|=?|[:=])\\s*";
const AFFECTATION = new RegExp(`${NOM}${TYPE}${OPERATEUR}(["'\`]?)([A-Za-z0-9+/_.=~-]{20,})`, "g");
const NOM_SENSIBLE = /(?:KEY|TOKEN|SECRET)(?![a-z])|(?:api|secret|access|private|auth|client|refresh)[_-]?(?:key|token|secret)|(?:token|secret)$/i;
const EN_TETE_BEARER = /\bBearer\s+([A-Za-z0-9._~+/=-]{20,})/g;
// En-tête Basic : « compte:mot de passe » en base 64. Un mot ordinaire ne se décode pas en ce texte-là.
const EN_TETE_BASIC = /\bBasic\s+([A-Za-z0-9+/]{8,}={0,2})/gi;
const basicEcrit = (ligne) =>
  [...ligne.matchAll(EN_TETE_BASIC)].some((m) => {
    const clair = /^([^\p{C}\uFFFD:]*):([^\p{C}\uFFFD]*)$/u.exec(Buffer.from(m[1], "base64").toString("utf8"));
    const secret = clair && (clair[2] || clair[1]);
    return Boolean(secret) && estMotDePasseEcrit(secret);
  });
// Valeur d'exemple évidente, déjà présente dans les essais du dépôt.
const SUITE_EVIDENTE = /abcdefghij|SECRETSECRET/;
// Un identifiant fait de mots et de nombres séparés n'est pas un jeton.
const ressembleAUnJeton = (v) =>
  v.split(/[-_./+=~]/).some((s) => s.length >= 24 || (s.length >= 8 && /\d/.test(s) && /[a-z]/i.test(s)));

// --- Mots de passe ----------------------------------------------------------------------------------------------------
// Le nom est pris d'un bloc (un seul départ par mot, longueur bornée : pas de relecture quadratique d'une longue
// ligne), puis comparé à part.
const NOM_LU = "(?<![\\w-])(mot de passe|[\\w-]{1,80})[\"']?\\]?";
const NOM_DE_MOT_DE_PASSE = /password|passwd|pwd|mot[_ -]?de[_ -]?passe/i;
// Valeur entre guillemets, sans espace.
const MDP_CITE = new RegExp(`${NOM_LU}${TYPE}${OPERATEUR}(["'\`])((?:(?!\\3)\\S){4,})\\3`, "gi");
// Sans guillemets (fichier de réglages, texte) : lettres ET chiffres, sans appel ni référence.
const MDP_NU = new RegExp(`${NOM_LU}(\\s*[:=]\\s*)()([^\\s"'\`$<{(\\[,;]{6,})`, "gi");
// La valeur est lue d'un bloc, et ce qui la suit vérifié ensuite : un `(?=…)` dans l'expression la ferait relire depuis
// chaque nom qu'elle contient (temps quadratique).
const FIN_DE_VALEUR = /^(?:$|[\s,;])/;
// Repli après une lecture d'environnement : `motDePasse = process.env.X ?? "…"`.
const REPLI = /(?:\?\?|\|\|)\s*(["'`])((?:(?!\1)\S){4,})\1/g;
const replisDeMotDePasse = (ligne) =>
  [...ligne.matchAll(REPLI)]
    .filter((m) => NOM_DE_MOT_DE_PASSE.test(ligne.slice(Math.max(0, m.index - 100), m.index).split(/[;,]/).pop()))
    .map((m) => m[2]);
const motsDePasse = (ligne, forme) =>
  [...ligne.matchAll(forme)].filter((m) => NOM_DE_MOT_DE_PASSE.test(m[1]));
// Le nom d'un champ, un remplissage ou un exemple évident ne sont pas un mot de passe.
const FACTICE = /password|passwd|passe|pwd|mdp|exemple|example|changeme|change-me|secret|stub|essai|dummy|fake|factice|^(.)\1*$|^(?:test|xxx+|hunter2)$|^[~^>=<v]*\d+\.\d+\.\d+|^[$<{#/.*%]|\.{3}|…/i;
const estMotDePasseEcrit = (v) => !FACTICE.test(v) && !/^process\.env\b/.test(v);

// --- Adresses de base de données ---------------------------------------------------------------------------------------
const ADRESSE_BASE = /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb|rediss?|amqps?)(?:\+[a-z0-9]+)?:\/\/([^\s/:@"'`]*):([^\s/@"'`]+)@(\[[^\]\s]*\]|[^\s/:?#"'`]+)/gi;
const HOTE_FACTICE = /(?:^|\.)(?:invalid|test|example|exemple)$/i;
const adresseAvecMotDePasse = (ligne) =>
  [...ligne.matchAll(ADRESSE_BASE)].some(([, compte, mdp, hote]) =>
    mdp !== compte && !HOTE_FACTICE.test(hote) && estMotDePasseEcrit(mdp));

function cleTrouvee(ligne) {
  if (CLES.some((r) => r.test(ligne)) || adresseAvecMotDePasse(ligne)) return true;
  for (const m of ligne.matchAll(AFFECTATION)) {
    const [tout, nom, operateur, guillemet, valeur] = m;
    if (!NOM_SENSIBLE.test(nom) || !ressembleAUnJeton(valeur)) continue;
    // Sans guillemets : un repli, un appel ou un accès à une propriété n'est pas une valeur écrite.
    if (!guillemet && (/^[?|]/.test(operateur) || valeur.includes(".") || /^[([]/.test(ligne.slice(m.index + tout.length)))) continue;
    return true;
  }
  if ([...ligne.matchAll(EN_TETE_BEARER)].some((m) => ressembleAUnJeton(m[1]) && !SUITE_EVIDENTE.test(m[1]))) return true;
  if (basicEcrit(ligne)) return true;
  if ([...motsDePasse(ligne, MDP_CITE).map((m) => m[4]), ...replisDeMotDePasse(ligne)].some(estMotDePasseEcrit)) return true;
  return motsDePasse(ligne, MDP_NU).some(({ 0: tout, 4: v, index }) =>
    FIN_DE_VALEUR.test(ligne.charAt(index + tout.length))
    && /\d/.test(v) && /[a-z]/i.test(v) && !v.includes(".") && estMotDePasseEcrit(v));
}

// Un montant écrit, suivi ou précédé de sa monnaie ; les espaces insécables comptent comme les autres. Zéro euro n'est
// pas un prix.
// Entre le nombre et la monnaie : espaces (même doublées) et gras markdown, en nombre borné.
const ESPACE = "(?:[ \\u00a0\\u202f]|\\*\\*|__|&nbsp;|&#160;){0,8}";
// Milliers, millions, milliards : « k€ », « M€ », « Md€ ».
const ORDRE = `(?:${ESPACE}(?:k|M|Md)(?=${ESPACE}(?:€|&euro;|\\$|EUR|USD)))?`;
const NOMBRE = "\\d+(?:(?:[.,]|[ \\u00a0\\u202f](?=\\d{3}(?!\\d)))\\d+)*";
const MONNAIE = "(?:€|&euro;|\\$(?![\\w{(/$])|(?:EUR|USD|euros?|dollars?)(?![\\p{L}\\p{N}_]))";
const PRIX = [
  // Pas de départ au milieu d'un nombre, milliers séparés par une espace compris : sinon le temps devient quadratique.
  new RegExp(`(?<!\\d)(?<!\\d[.,])(?<!\\d[ \\u00a0\\u202f](?=\\d{3}(?!\\d)))(${NOMBRE})${ORDRE}${ESPACE}(${MONNAIE})`, "giu"),
  new RegExp(`(?:€|&euro;)${ESPACE}(${NOMBRE})`, "giu"),
];
// Sans monnaie capturée, le symbole précède : c'est un euro.
// « en euros dès 1 euro », « seuil de 1 € » : la règle d'affichage d'un montant, pas un prix. Seul « 1 » est concerné.
const AVANT_SEUIL = /(?:\ben euros? (?:dès|à partir de) |\ben centimes (?:en dessous de|au-dessous de|sous) |\bseuil(?: d['’]affichage)?(?: de| à| :)? )$/i;
const estUnSeuil = (ligne, m) =>
  m[1] === "1" && /^(?:€|&euro;|eur)/i.test(m[2] ?? "€")
  && AVANT_SEUIL.test(ligne.slice(Math.max(0, m.index - 60), m.index).replace(/\*\*/g, ""));
const prixEcrit = (ligne) =>
  PRIX.some((r) => [...ligne.matchAll(r)].some((m) =>
    (/[1-9]/.test(m[1]) || !/^(?:€|&euro;|eur)/i.test(m[2] ?? "€")) && !estUnSeuil(ligne, m)));
// Dans un nom de fichier, « - » et « _ » tiennent lieu d'espace.
const prixDansNom = (nom) => prixEcrit(nom) || prixEcrit(nom.replace(/[-_]+/g, " "));

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MOT_AVANT = "(?<![\\p{L}\\p{N}])";
const MOT_APRES = "(?![\\p{L}\\p{N}])";
/** Une expression pour la liste de mots (mot entier, casse indifférente), ou null si la liste est vide. */
function motif(mots, avant = MOT_AVANT, drapeaux = "iu") {
  const utiles = (mots ?? []).map((m) => m.normalize("NFC").trim()).filter(Boolean);
  if (!utiles.length) return null;
  const choix = utiles.sort((a, b) => b.length - a.length).map((m) => echapper(m).replace(/\s+/g, "\\s+"));
  return new RegExp(`${avant}(?:${choix.join("|")})${MOT_APRES}`, drapeaux);
}

const estExempteDePrix = (chemin) =>
  chemin.startsWith("tests/") || /\.test\.tsx?$/.test(chemin) || EXCEPTIONS_NOMMEES.includes(chemin);

// --- Contrôle ---------------------------------------------------------------------------------------------------------
export function chercherFuites({ fichiers, textePr, motsClients, motsFondateur }) {
  const client = motif(motsClients);
  const phrase = motif(motsFondateur, `${MOT_AVANT}(?:ordre\\s+de|demandé\\s+par)\\s+`);
  // Dans le journal, un mot des listes est masqué partout, même collé à d'autres ou ses parties séparées autrement.
  const interdits = [...(motsClients ?? []), ...(motsFondateur ?? [])]
    .map((m) => m.normalize("NFC").trim()).filter(Boolean)
    .sort((x, y) => y.length - x.length)
    .map((m) => m.split(/[\s_.-]+/).filter(Boolean).map(echapper).join("[\\s_.-]*"))
    .filter(Boolean);
  const masques = [
    interdits.length ? new RegExp(interdits.join("|"), "giu") : null,
    new RegExp(IPV4.source, "g"),
    ...CLES.map((r) => new RegExp(r.source, "g")),
  ].filter(Boolean);
  // NFC d'abord : un nom écrit en lettres décomposées échapperait au masque. Puis tout segment qui porte encore une
  // adresse, une clé ou un prix est remplacé en entier.
  const masquer = (chemin) =>
    masques.reduce((c, r) => c.replace(r, "…"), chemin.normalize("NFC"))
      .split("/")
      .map((s) => (ipPublique(s) || cleTrouvee(s) || prixDansNom(s) ? "…" : s))
      .join("/");

  const fuites = [];
  const ajouter = (nom, fichier, ligne = null) =>
    fuites.push({ motif: nom, gravite: AVERTISSEMENTS.has(nom) ? "avertissement" : "rouge", fichier, ligne });

  const examiner = (brute, fichier, numero, prixPermis) => {
    const ligne = brute.normalize("NFC");
    if (CHEMINS.some((r) => r.test(ligne))) ajouter("chemin-personnel", fichier, numero);
    if (ipPublique(ligne)) ajouter("adresse-ip", fichier, numero);
    if (cleTrouvee(ligne)) ajouter("cle", fichier, numero);
    if (!prixPermis && prixEcrit(ligne)) ajouter("prix-ecrit", fichier, numero);
    if (client?.test(ligne)) ajouter("nom-client", fichier, numero);
    if (phrase?.test(ligne)) ajouter("phrase-interdite", fichier, numero);
  };

  if (!motsClients?.length) ajouter("secret-absent", REGLAGES);
  if (!motsFondateur?.length) ajouter("secret-absent", REGLAGES);

  let banc = 0;
  for (const f of fichiers) {
    if (f.octets === null) continue; // supprimé
    const nom = masquer(f.chemin);
    if (f.chemin.startsWith(BANC)) banc += f.octets;
    if (f.ajout) {
      if (MEDIA.test(f.chemin) && !EXCEPTIONS_NOMMEES.includes(f.chemin) && !DOSSIERS_MEDIAS_PERMIS.some((d) => f.chemin.startsWith(d))) {
        ajouter("media-hors-dossier", nom);
      }
      const chemin = f.chemin.normalize("NFC");
      if (CHEMINS.some((r) => r.test(chemin))) ajouter("chemin-personnel", nom);
      if (ipPublique(chemin)) ajouter("adresse-ip", nom);
      if (cleTrouvee(chemin)) ajouter("cle", nom);
      if (!estExempteDePrix(f.chemin) && prixDansNom(chemin)) ajouter("prix-ecrit", nom);
      if (client?.test(chemin)) ajouter("nom-client", nom);
      if (phrase?.test(chemin)) ajouter("phrase-interdite", nom);
    }
    if (f.octetNul) ajouter("octet-nul", nom);
    const lignes = f.lignesAjoutees ?? [];
    for (const l of lignes) examiner(l.texte, nom, l.numero, estExempteDePrix(f.chemin));
    if (WORKFLOW.test(f.chemin) && (f.contenu ?? lignes.map((l) => l.texte).join("\n")).includes("upload-artifact")) {
      ajouter("piece-publiee", nom);
    }
  }
  if (banc > PLAFOND_BANC_COUPES_OCTETS) ajouter("media-hors-dossier", BANC);

  String(textePr ?? "").split(/\r?\n/).forEach((ligne, i) => {
    ligne.match(IMAGE_JOINTE)?.forEach(() => ajouter("image-jointe", TEXTE, i + 1));
    examiner(ligne, TEXTE, i + 1, false);
  });
  return fuites;
}

/** Une ligne de journal par fuite : le motif et l'endroit, jamais la valeur. */
export function rediger(fuites) {
  return fuites
    .map((f) => {
      // Un nom de fichier vient de la demande : ni retour à la ligne ni caractère de contrôle dans le journal.
      const fichier = f.fichier.replace(/[\u0000-\u001f\u007f`]/g, "?");
      return `${f.gravite === "rouge" ? "ROUGE" : "AVERTISSEMENT"} ${f.motif} : ${fichier}${f.ligne ? `:${f.ligne}` : ""}`;
    })
    .join("\n");
}

// --- Lecture de la demande --------------------------------------------------------------------------------------------
const git = (...args) =>
  execFileSync("git", ["--literal-pathspecs", ...args], { encoding: "buffer", maxBuffer: 1 << 29 });

const decouper = (brut) => {
  const mots = String(brut ?? "").split(/[,\r\n]+/).map((m) => m.trim()).filter(Boolean);
  return mots.length ? mots : null;
};

/** Lignes ajoutées d'un fichier. `--text` : un attribut git posé par la demande ne doit pas faire taire la lecture. */
function lignesAjoutees(depuis, tete, chemins) {
  const patch = git("diff", "--text", "--no-color", "--no-ext-diff", "--no-textconv", "-U0", "-M", depuis, tete, "--", ...chemins).toString("utf8");
  const lignes = [];
  let numero = 0;
  let dansUnBloc = false;
  for (const l of patch.split("\n")) {
    const bloc = /^@@ -\S+ \+(\d+)/.exec(l);
    if (bloc) { numero = Number(bloc[1]); dansUnBloc = true; }
    else if (l.startsWith("diff --git ")) dansUnBloc = false;
    else if (dansUnBloc && l.startsWith("+")) lignes.push({ numero: numero++, texte: l.slice(1).replace(/\r$/, "") });
  }
  return lignes;
}

export function lireDemande(base, tete) {
  const depuis = git("merge-base", base, tete).toString().trim();
  const champs = git("diff", "--raw", "-z", "-M", "--no-abbrev", depuis, tete).toString("utf8").split("\0");
  const fichiers = [];
  for (let i = 0; i < champs.length - 1;) {
    const [, mode, , sha, statut] = champs[i++].split(" ");
    const deux = /^[RC]/.test(statut);
    const ancien = champs[i++];
    const chemin = deux ? champs[i++] : ancien;
    const ajout = deux || statut === "A";
    if (statut === "D") { fichiers.push({ chemin, ajout: false, octets: null, lignesAjoutees: [] }); continue; }
    if (mode === "160000") { fichiers.push({ chemin, ajout, octets: 0, lignesAjoutees: [] }); continue; } // sous-module
    const blob = git("cat-file", "blob", sha);
    const binaire = MEDIA.test(chemin) || blob.subarray(0, 8000).includes(0);
    const f = { chemin, ajout, octets: blob.length, lignesAjoutees: binaire ? null : lignesAjoutees(depuis, tete, deux ? [ancien, chemin] : [chemin]) };
    if (!MEDIA.test(chemin) && !BINAIRE_ATTENDU.test(chemin) && blob.includes(0)) f.octetNul = true;
    if (WORKFLOW.test(chemin)) f.contenu = blob.toString("utf8");
    fichiers.push(f);
  }
  // Plafond du banc de coupes : les fichiers que la demande ne touche pas comptent aussi.
  const vus = new Set(fichiers.map((f) => f.chemin));
  for (const entree of git("ls-tree", "-r", "-l", "-z", tete, "--", BANC).toString("utf8").split("\0").filter(Boolean)) {
    const tabulation = entree.indexOf("\t");
    const chemin = entree.slice(tabulation + 1);
    const octets = Number(entree.slice(0, tabulation).trim().split(/\s+/)[3]) || 0;
    if (!vus.has(chemin)) fichiers.push({ chemin, ajout: false, octets, lignesAjoutees: [] });
  }
  return fichiers;
}

/** Titre et texte de la demande, lus dans le fichier d'événement de la CI : rien ne passe par le journal, et un texte
 *  long ne dépasse pas la taille permise aux variables d'environnement. */
function lireTexte(env) {
  if (env.GITHUB_EVENT_PATH) {
    let evenement;
    try {
      evenement = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
    } catch {
      // Le message de l'analyseur recopierait un morceau du texte.
      throw new Error("fichier d'événement illisible : la demande n'est pas contrôlée");
    }
    const demande = evenement?.pull_request;
    if (demande) return `${demande.title ?? ""}\n${demande.body ?? ""}`;
  }
  return env.TEXTE_PR;
}

function principal(args, env) {
  const valeur = (nom) => (args.includes(nom) ? args[args.indexOf(nom) + 1] : undefined);
  const base = valeur("--base");
  const tete = valeur("--tete");
  if (!base || !tete) throw new Error("usage : --base <ref> --tete <ref>");
  const motsClients = decouper(env.MOTS_CLIENTS);
  const motsFondateur = decouper(env.MOTS_FONDATEUR);
  const fuites = chercherFuites({ fichiers: lireDemande(base, tete), textePr: lireTexte(env), motsClients, motsFondateur });
  const rouges = fuites.filter((f) => f.gravite === "rouge").length;
  const absents = [!motsClients && "MOTS_CLIENTS", !motsFondateur && "MOTS_FONDATEUR"].filter(Boolean);
  const rapport = [
    rediger(fuites),
    ...absents.map((n) => `Secret ${n} absent : les mots qu'il porte n'ont PAS été contrôlés.`),
    `${rouges} fuite(s) rouge(s), ${fuites.length - rouges} avertissement(s).`,
  ].filter(Boolean).join("\n");
  console.log(rapport);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `## Rien de privé\n\n\`\`\`\n${rapport}\n\`\`\`\n`);
  return rouges ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  process.exit(principal(process.argv.slice(2), process.env));
}
