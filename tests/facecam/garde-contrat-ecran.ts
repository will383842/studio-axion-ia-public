/**
 * Garde du contrat d'écran « Face caméra » (docs/facecam/CONTRAT-ECRAN.md) : fonctions pures.
 *
 * Le code est lu avec le compilateur TypeScript : les commentaires ne comptent donc jamais.
 * Elle ne prouve ni le contraste réel, ni le débordement, ni le clavier : voir la liste à cocher du contrat.
 */
import ts from "typescript";

/** Fichiers ou dossiers (chemins depuis la racine) soumis au contrat. */
export const ECRANS_SUIVIS: readonly string[] = [
  "src/components/facecam/PassagesAVerifier.tsx",
  "src/components/facecam/CompteRendu.tsx",
];

export const COULEURS_ECRAN = { ivoire: "#FAF8F3", encre: "#14100E", mocha: "#2A2520", orange: "#B23F16" } as const;

export const JETONS_ADMIS: readonly string[] = [
  "--charte-orange", "--charte-orange-vif", "--charte-ivoire", "--charte-noir", "--sur-orange",
  "--sauge", "--sauge-doux", "--ambre", "--ambre-doux", "--brique", "--brique-doux",
];

/** « * » en fin de nom = tout ce qui commence ainsi. */
export const JETONS_REFUSES: readonly string[] = [
  "--fond", "--surface-*", "--trait", "--trait-fort", "--trait-champ", "--texte", "--texte-doux", "--texte-faible",
  "--accent", "--accent-doux", "--sur-accent", "--barre-*", "--fam-*", "--res-*", "--statut-*", "--ecran",
  "--ecran-texte", "--toast*", "--squelette", "--orange", "--orange-vif", "--orange-doux",
];

export type DefautEcran = { fichier: string; regle: string; detail: string };

type Signaler = (regle: string, detail: string) => void;

const refuse = (jeton: string) =>
  JETONS_REFUSES.some((r) => (r.endsWith("*") ? jeton.startsWith(r.slice(0, -1)) : jeton === r));

// ─── Couleurs ──────────────────────────────────────────────────────────────────────────────────────────────

const ADMISES = new Set<string>(Object.values(COULEURS_ECRAN));
const HEXA = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi;
const FONCTION_COULEUR = /(?<![a-z-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
const COULEUR_NOMMEE =
  /^(?:white|black|red|blue|green|yellow|orange|pink|purple|gray|grey|cyan|magenta|navy|teal|silver|gold|brown|beige|ivory|maroon|olive|lime|aqua|fuchsia|indigo|violet|coral|salmon|tomato|crimson|turquoise|whitesmoke|lightgr[ae]y|darkgr[ae]y|lightblue|darkblue|steelblue|royalblue|skyblue|dodgerblue)$/i;

const PREFIXE_COULEUR =
  "(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|outline|from|via|to|fill|stroke|divide|placeholder|accent|caret|decoration|shadow)";
const CLASSE_COULEUR = new RegExp(`^${PREFIXE_COULEUR}-(.+)$`);
const PALETTE =
  /^(?:white|black|(?:slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})$/;

const PROPRIETE_COULEUR =
  /^(?:color|background(?:Color|Image)?|border(?:Top|Right|Bottom|Left|Block|Inline)?(?:Color)?|outline(?:Color)?|fill|stroke|caretColor|accentColor|textDecorationColor|columnRuleColor|boxShadow|textShadow|stopColor|floodColor|fillStyle|strokeStyle|shadowColor)$/;
const DECLARATION_COULEUR =
  /(?<![\w-])(?:color|background(?:-color|-image)?|border(?:-(?:top|right|bottom|left))?(?:-color)?|outline(?:-color)?|fill|stroke|caret-color|accent-color|text-decoration-color|box-shadow|text-shadow|stop-color)\s*:[^;{}]*$/;

/** Une classe sans ses préfixes (`hover:`, `md:`), son « ! » ni son opacité. */
function nue(classe: string): string {
  const parties = classe.split(/:(?![^[(]*[\])])/);
  return parties[parties.length - 1].replace(/^!|!$/g, "").replace(/\/(?:\d+(?:\.\d+)?|\[[^\]]*\])$/, "");
}

const classes = (texte: string) => texte.split(/\s+/).filter(Boolean);

function controlerCouleurs(texte: string, propriete: string, signaler: Signaler) {
  for (const [hex] of texte.matchAll(HEXA)) if (!ADMISES.has(hex.toUpperCase())) signaler("couleur", hex);
  const fonction = texte.match(FONCTION_COULEUR);
  if (fonction) signaler("couleur", `${fonction[0]})`);

  const estCouleur = PROPRIETE_COULEUR.test(propriete);
  if (estCouleur) for (const mot of classes(texte)) if (COULEUR_NOMMEE.test(mot)) signaler("couleur", mot);

  for (const classe of classes(texte)) {
    const valeur = nue(classe).match(CLASSE_COULEUR)?.[1];
    if (!valeur) continue;
    const raccourci = valeur.match(/^\((--[\w-]+)\)$/)?.[1];
    if (raccourci) {
      if (!JETONS_ADMIS.includes(raccourci)) signaler("jeton", classe);
    } else if (PALETTE.test(valeur) || COULEUR_NOMMEE.test(valeur.match(/^\[(.+)\]$/)?.[1] ?? "")) {
      signaler("couleur", classe);
    } else if (refuse(`--${valeur}`)) {
      signaler("jeton", classe);
    }
  }

  for (const m of texte.matchAll(/var\(\s*(--[\w-]+)/g)) {
    const jeton = m[1];
    if (JETONS_ADMIS.includes(jeton)) continue;
    const avant = texte.slice(0, m.index);
    const dansClasse = new RegExp(`(?:^|[\\s:!])${PREFIXE_COULEUR}-\\[(?:color:)?$`).test(avant);
    if (refuse(jeton) || estCouleur || dansClasse || DECLARATION_COULEUR.test(avant)) signaler("jeton", `var(${jeton})`);
  }
}

// ─── Tailles et focus ──────────────────────────────────────────────────────────────────────────────────────

/** Taille en pixels d'une valeur « 12 », « 12px » ou « 0.75rem » ; sinon `undefined`. */
function enPixels(valeur: string): number | undefined {
  const m = valeur.trim().match(/^(\d*\.?\d+)(px|rem)?$/);
  return m ? Number(m[1]) * (m[2] === "rem" ? 16 : 1) : undefined;
}

function controlerTailles(texte: string, propriete: string, signaler: Signaler) {
  for (const classe of classes(texte)) {
    const c = nue(classe);
    const arbitraire = c.match(/^text-\[(?:length:)?([^\]]+)\]$/)?.[1];
    if (c === "text-xs" || (enPixels(arbitraire ?? "") ?? 14) < 14) signaler("taille", classe);
  }
  if (propriete === "fontSize" && (enPixels(texte) ?? 14) < 14) signaler("taille", `fontSize ${texte}`);
  for (const m of texte.matchAll(/font-size\s*:\s*(\d*\.?\d+(?:px|rem))/g)) {
    if ((enPixels(m[1]) ?? 14) < 14) signaler("taille", m[0]);
  }
}

const CONTOUR_COUPE = /^outline-(?:none|hidden|0)$/;
const REMPLACEMENT_CLASSE =
  /focus(?:-visible|-within)?:(?:ring(?!-0)|outline(?!-none|-hidden|-0)|border(?!-0|-none)|shadow(?!-none)|bg-)/;
const REMPLACEMENT_CSS = /:focus(?:-visible|-within)?[^{}]*\{[^}]*(?:outline|box-shadow|border)[\w-]*\s*:\s*(?!none|0\b)/;

function controlerFocus(texte: string, propriete: string, voisins: string, signaler: Signaler) {
  const coupe =
    classes(texte).find((c) => CONTOUR_COUPE.test(nue(c))) ??
    (propriete === "outline" && /^(?:none|0)$/.test(texte.trim()) ? "outline: none" : undefined) ??
    texte.match(/outline\s*:\s*(?:none|0)(?![\w.])/)?.[0];
  if (coupe && !REMPLACEMENT_CLASSE.test(voisins) && !REMPLACEMENT_CSS.test(voisins)) signaler("focus", coupe);
}

// ─── Textes affichés ───────────────────────────────────────────────────────────────────────────────────────

const MOTS_INTERDITS: { motif: RegExp; correction: string }[] = [
  { motif: /\bluts?\b/i, correction: "dire « Couleurs »" },
  { motif: /\bhabillages?\b/i, correction: "dire « Titres et cartes »" },
  { motif: /\bdosages?\b/i, correction: "dire « Animations »" },
  { motif: /\bcartes? simples?\b/i, correction: "interdit" },
];
/** Admis seulement avec leur explication : « HDR (…) », « HDR : … » ou « … (HDR) ». */
const TERMES_A_EXPLIQUER = ["HDR", "Log", "ProRes"];

function controlerTexte(texte: string, signaler: Signaler) {
  for (const { motif, correction } of MOTS_INTERDITS) {
    const m = texte.match(motif);
    if (m) signaler("mot", `« ${m[0]} » : ${correction}`);
  }
  for (const terme of TERMES_A_EXPLIQUER) {
    if (!new RegExp(`\\b(?:${terme}|${terme.toUpperCase()})\\b`).test(texte)) continue;
    const explique = new RegExp(`\\b${terme}\\b\\s*[(:]\\s*\\S|\\S\\s*\\(\\s*${terme}\\s*\\)`, "i");
    if (!explique.test(texte)) signaler("mot", `« ${terme} » sans son explication`);
  }
  if (/Axion[-‑ ]IA(?!\.com)/i.test(texte)) signaler("marque", "« Axion-IA » sans « .com »");
}

// ─── Lecture du code ───────────────────────────────────────────────────────────────────────────────────────

const ATTRIBUTS_LISIBLES = /^(?:alt|title|placeholder|label|aria-label|aria-description|aria-placeholder|aria-valuetext)$/;
const PROPRIETES_LISIBLES = /^(?:label|titre|libelle|message|texte|description|aide|sousTitre|placeholder|title|alt)$/;

/** Nom de l'attribut ou de la propriété qui reçoit la valeur (à travers ternaires, gabarits, appels). */
function proprieteDe(noeud: ts.Node): string {
  for (let n = noeud.parent; n; n = n.parent) {
    if (ts.isPropertyAssignment(n)) return n.name.getText().replace(/["']/g, "");
    if (ts.isJsxAttribute(n)) return n.name.getText();
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      return ts.isPropertyAccessExpression(n.left) ? n.left.name.text : "";
    }
    if (ts.isJsxElement(n) || ts.isJsxFragment(n) || ts.isBlock(n)) break;
  }
  return "";
}

/** La chaîne est-elle rendue telle quelle entre deux balises ? */
function estEnfantJsx(noeud: ts.Node): boolean {
  let n = noeud;
  while (
    ts.isConditionalExpression(n.parent) ? n.parent.condition !== n
    : ts.isBinaryExpression(n.parent) ? !/^(?:===?|!==?)$/.test(n.parent.operatorToken.getText())
    : ts.isParenthesizedExpression(n.parent) || ts.isTemplateSpan(n.parent) || ts.isTemplateExpression(n.parent)
  ) n = n.parent;
  return ts.isJsxExpression(n.parent) && !ts.isJsxAttribute(n.parent.parent);
}

function estAffiche(noeud: ts.Node, texte: string): boolean {
  const parent = noeud.parent;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isLiteralTypeNode(parent)) return false;
  if (ts.isCallExpression(parent) && parent.expression.getText().startsWith("console.")) return false;
  const propriete = proprieteDe(noeud);
  if (propriete === "className" || propriete === "style") return false;
  if (ATTRIBUTS_LISIBLES.test(propriete) || PROPRIETES_LISIBLES.test(propriete)) return true;
  // Sinon : ce qui est rendu entre deux balises, ou ce qui ressemble à une phrase.
  return estEnfantJsx(noeud) || /\p{L}{2,}.*\s.*\p{L}{2,}/u.test(texte);
}

/** Toutes les chaînes d'un même élément, attribut ou constante : là où chercher un focus de remplacement. */
function voisinsDe(noeud: ts.Node): string {
  let portee: ts.Node = noeud;
  for (let n = noeud.parent; n; n = n.parent) {
    if (ts.isJsxOpeningLikeElement(n) || ts.isVariableDeclaration(n)) {
      portee = n;
      break;
    }
  }
  const chaines: string[] = [];
  const marche = (n: ts.Node) => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) chaines.push(n.text);
    ts.forEachChild(n, marche);
  };
  marche(portee);
  return chaines.join(" ");
}

export function controlerEcran(source: string, fichier: string): DefautEcran[] {
  const arbre = ts.createSourceFile(fichier, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const defauts: DefautEcran[] = [];
  let imageNext = "";

  const marche = (noeud: ts.Node) => {
    const signaler: Signaler = (regle, detail) => {
      const ligne = arbre.getLineAndCharacterOfPosition(noeud.getStart(arbre)).line + 1;
      defauts.push({ fichier, regle, detail: `ligne ${ligne} : ${detail}` });
    };

    if (ts.isImportDeclaration(noeud) && (noeud.moduleSpecifier as ts.StringLiteral).text === "next/image") {
      imageNext = noeud.importClause?.name?.text ?? "";
    }
    if (ts.isJsxOpeningLikeElement(noeud)) {
      const balise = noeud.tagName.getText(arbre);
      const attributs = noeud.attributes.properties;
      const decrite = attributs.some((a) => ts.isJsxSpreadAttribute(a) || a.name.getText(arbre) === "alt");
      if ((balise === "img" || balise === imageNext) && !decrite) signaler("image", `<${balise}> sans alt`);
    }

    if (ts.isJsxText(noeud)) {
      const texte = noeud.text.replace(/\s+/g, " ").trim();
      if (texte) controlerTexte(texte, signaler);
    } else if (ts.isStringLiteralLike(noeud) || ts.isTemplateHead(noeud) || ts.isTemplateMiddleOrTemplateTail(noeud)) {
      const propriete = proprieteDe(noeud);
      // Une ancre (`href="#bac"`) ressemble à une couleur : ce n'en est pas une.
      if (propriete !== "href") controlerCouleurs(noeud.text, propriete, signaler);
      controlerTailles(noeud.text, propriete, signaler);
      controlerFocus(noeud.text, propriete, voisinsDe(noeud), signaler);
      if (estAffiche(noeud, noeud.text)) controlerTexte(noeud.text, signaler);
    } else if (ts.isNumericLiteral(noeud) && proprieteDe(noeud) === "fontSize") {
      controlerTailles(noeud.text, "fontSize", signaler);
    } else if (ts.isNumericLiteral(noeud) && proprieteDe(noeud) === "outline" && noeud.text === "0") {
      controlerFocus("0", "outline", voisinsDe(noeud), signaler);
    }
    ts.forEachChild(noeud, marche);
  };

  marche(arbre);
  return defauts;
}
