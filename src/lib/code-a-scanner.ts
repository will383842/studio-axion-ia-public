/**
 * CODE À SCANNER (code carré de la norme ISO/IEC 18004), écrit pour notre seul besoin — PUR, sans dépendance :
 * mode « octets », correction « M », versions 1 à 10 (213 octets au plus), huit masques, le meilleur gardé.
 */

/** Par version 1 à 10, correction « M » : [octets de correction par bloc, octets de données de chaque bloc]. */
const BLOCS: readonly (readonly [number, readonly number[]])[] = [
  [10, [16]],
  [16, [28]],
  [26, [44]],
  [18, [32, 32]],
  [24, [43, 43]],
  [16, [27, 27, 27, 27]],
  [18, [31, 31, 31, 31]],
  [22, [38, 38, 39, 39]],
  [22, [36, 36, 36, 37, 37]],
  [26, [43, 43, 43, 43, 44]],
];

/** Centres des repères d'alignement, par version. */
const ALIGNEMENTS: readonly (readonly number[])[] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const MASQUES: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Produit dans le corps à 256 éléments (polynôme 0x11D). */
function produit(a: number, b: number): number {
  let r = 0;
  for (let i = 7; i >= 0; i--) {
    r = (r << 1) ^ ((r >>> 7) * 0x11d);
    r ^= ((b >>> i) & 1) * a;
  }
  return r;
}

/** Les `n` octets de correction (Reed-Solomon) d'un bloc de données. */
export function correctionReedSolomon(donnees: readonly number[], n: number): number[] {
  // Générateur : produit des (x - 2^i), coefficient de tête (1) sous-entendu.
  const generateur = new Array<number>(n).fill(0);
  generateur[n - 1] = 1;
  let racine = 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) generateur[j] = produit(generateur[j], racine) ^ (generateur[j + 1] ?? 0);
    racine = produit(racine, 2);
  }
  const reste = new Array<number>(n).fill(0);
  for (const octet of donnees) {
    const facteur = octet ^ reste.shift()!;
    reste.push(0);
    for (let j = 0; j < n; j++) reste[j] ^= produit(generateur[j], facteur);
  }
  return reste;
}

/** Suite complète des octets à dessiner : données puis correction, blocs entrelacés. `null` : texte trop long. */
function octetsDuCode(texte: string): { version: number; octets: number[] } | null {
  const utf8 = [...new TextEncoder().encode(texte)];
  const capacite = (v: number) => BLOCS[v - 1][1].reduce((s, t) => s + t, 0);
  const bitsLongueur = (v: number) => (v < 10 ? 8 : 16);
  const version = BLOCS.findIndex((_, i) => 4 + bitsLongueur(i + 1) + utf8.length * 8 <= capacite(i + 1) * 8) + 1;
  if (!version) return null;

  const bits: number[] = [];
  const ajouter = (valeur: number, longueur: number) => {
    for (let i = longueur - 1; i >= 0; i--) bits.push((valeur >>> i) & 1);
  };
  ajouter(0b0100, 4); // mode « octets »
  ajouter(utf8.length, bitsLongueur(version));
  for (const o of utf8) ajouter(o, 8);
  ajouter(0, Math.min(4, capacite(version) * 8 - bits.length));
  ajouter(0, (8 - (bits.length % 8)) % 8);
  const donnees: number[] = [];
  for (let i = 0; i < bits.length; i += 8) donnees.push(Number.parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let i = 0; donnees.length < capacite(version); i++) donnees.push(i % 2 ? 17 : 236);

  const [nCorrection, tailles] = BLOCS[version - 1];
  let debut = 0;
  const blocs = tailles.map((t) => donnees.slice(debut, (debut += t)));
  const corrections = blocs.map((b) => correctionReedSolomon(b, nCorrection));
  const entrelacer = (listes: number[][]) =>
    Array.from({ length: Math.max(...listes.map((l) => l.length)) }, (_, i) => listes.flatMap((l) => (i < l.length ? [l[i]] : []))).flat();
  return { version, octets: [...entrelacer(blocs), ...entrelacer(corrections)] };
}

/** Code BCH : `valeur` suivie de son reste par `generateur` (de degré `degre`). */
function bch(valeur: number, generateur: number, degre: number): number {
  let reste = valeur;
  for (let i = 0; i < degre; i++) reste = (reste << 1) ^ ((reste >>> (degre - 1)) * generateur);
  return (valeur << degre) | reste;
}

/** Note d'un dessin (plus petite = plus facile à lire) : les quatre règles de la norme. */
function penalite(m: boolean[][]): number {
  const n = m.length;
  let total = 0;
  const lignes = [...m, ...m.map((_, x) => m.map((ligne) => ligne[x]))];
  for (const ligne of lignes) {
    let suite = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && ligne[i] === ligne[i - 1]) suite++;
      else {
        if (suite >= 5) total += suite - 2;
        suite = 1;
      }
    }
    const motif = ligne.map((c) => (c ? "1" : "0")).join("");
    total += 40 * (`0000${motif}0000`.match(/(?=00001011101|10111010000)/g)?.length ?? 0);
  }
  let noirs = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (m[y][x]) noirs++;
      if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) total += 3;
    }
  }
  return total + 10 * Math.floor(Math.abs((noirs * 100) / (n * n) - 50) / 5);
}

/** Dessin du code : `taille` modules de côté, sans la marge. `null` : texte trop long. */
export function codeAScanner(texte: string): { taille: number; noir: (x: number, y: number) => boolean } | null {
  const suite = octetsDuCode(texte);
  if (!suite) return null;
  const { version, octets } = suite;
  const n = 17 + 4 * version;
  const base = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const reserve = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const poser = (x: number, y: number, noir: boolean) => {
    base[y][x] = noir;
    reserve[y][x] = true;
  };

  // Lignes de cadence, puis les trois repères des coins (avec leur séparation) et les repères d'alignement.
  for (let i = 0; i < n; i++) {
    poser(6, i, i % 2 === 0);
    poser(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        if (cx + dx >= 0 && cx + dx < n && cy + dy >= 0 && cy + dy < n) poser(cx + dx, cy + dy, d !== 2 && d !== 4);
      }
    }
  }
  const centres = ALIGNEMENTS[version - 1];
  const dernier = centres[centres.length - 1];
  for (const cx of centres) {
    for (const cy of centres) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === dernier) || (cx === dernier && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) poser(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  if (version >= 7) {
    const info = bch(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const noir = ((info >>> i) & 1) === 1;
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      poser(a, b, noir);
      poser(b, a, noir);
    }
  }

  /** Information de format (niveau « M » = 00, puis le masque), écrite en deux exemplaires. */
  const ecrireFormat = (m: boolean[][], masque: number) => {
    const info = bch(masque, 0x537, 10) ^ 0x5412;
    const bit = (i: number) => ((info >>> i) & 1) === 1;
    const premier: [number, number][] = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
    premier.forEach(([x, y], i) => (m[y][x] = bit(i)));
    for (let i = 0; i < 8; i++) m[8][n - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) m[n - 15 + i][8] = bit(i);
    m[n - 8][8] = true; // module toujours noir
  };
  // Place de l'information de format, écrite pour chaque masque essayé.
  for (let i = 0; i < 9; i++) {
    reserve[i][8] = true;
    reserve[8][i] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserve[8][n - 1 - i] = true;
    reserve[n - 1 - i][8] = true;
  }

  // Les octets montent et descendent par colonnes de deux, de droite à gauche, hors des zones réservées.
  let rang = 0;
  for (let droite = n - 1; droite >= 1; droite -= 2) {
    if (droite === 6) droite = 5;
    const monte = ((droite + 1) & 2) === 0;
    for (let i = 0; i < n; i++) {
      const y = monte ? n - 1 - i : i;
      for (const x of [droite, droite - 1]) {
        if (reserve[y][x]) continue;
        if (rang < octets.length * 8) base[y][x] = ((octets[rang >>> 3] >>> (7 - (rang & 7))) & 1) === 1;
        rang++;
      }
    }
  }

  let meilleur: boolean[][] = [];
  let note = Number.POSITIVE_INFINITY;
  for (let masque = 0; masque < MASQUES.length; masque++) {
    const essai = base.map((ligne, y) => ligne.map((c, x) => (reserve[y][x] ? c : c !== MASQUES[masque](x, y))));
    ecrireFormat(essai, masque);
    const p = penalite(essai);
    if (p < note) {
      note = p;
      meilleur = essai;
    }
  }
  return { taille: n, noir: (x, y) => meilleur[y]?.[x] === true };
}
