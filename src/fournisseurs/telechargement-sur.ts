/**
 * GARDE COMMUNE DES TÉLÉCHARGEMENTS D'UN CONTENU EXTERNE (déménagée de `heygen/telechargement.ts`, règles inchangées) :
 * `https` seulement, port 443, aucun identifiant dans l'adresse, hôte d'une liste blanche, jamais une adresse IP en
 * clair, toutes les adresses DNS publiques, chaque redirection revalidée. Limite connue : entre la vérification DNS et la
 * connexion, un DNS hostile pourrait répondre autrement ; la liste blanche reste la garde principale.
 *
 * `lireImageSure` (fiche X-25a) : lit une image en mémoire sous un plafond COMPTÉ pendant la lecture.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** Nombre de redirections suivies au plus (chacune revalidée). */
export const SAUTS_MAX = 3;

/** Résolution DNS : toutes les adresses d'un nom (tests : doublée, jamais de vrai DNS). */
export type Resoudre = (hote: string) => Promise<string[]>;

export const resoudreDns: Resoudre = async (hote) => (await lookup(hote, { all: true, verbatim: true })).map((a) => a.address);

/** Hôte de la liste blanche (le nom exact ou un sous-domaine). PUR, testé. */
export function hoteAutorise(hote: string, liste: readonly string[]): boolean {
  const h = hote.toLowerCase().replace(/\.$/, "");
  return liste.some((x) => h === x || h.endsWith(`.${x}`));
}

function octetsIpv4(ip: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  return m ? m.slice(1).map(Number) : null;
}

/** Les 8 groupes de 16 bits d'une IPv6 (« :: » et queue pointée développés), ou null si illisible. */
function groupesIpv6(x: string): number[] | null {
  let t = x;
  const q = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(t);
  if (q) {
    const o = q.slice(1).map(Number);
    if (o.some((n) => n > 255)) return null;
    t = t.slice(0, q.index) + ((o[0] << 8) | o[1]).toString(16) + ":" + ((o[2] << 8) | o[3]).toString(16);
  }
  const [tete, queue, ...reste] = t.split("::");
  if (reste.length) return null;
  const a = tete ? tete.split(":") : [];
  const b = queue === undefined ? [] : queue ? queue.split(":") : [];
  if (queue === undefined ? a.length !== 8 : a.length + b.length > 7) return null;
  const tous = queue === undefined ? a : [...a, ...Array(8 - a.length - b.length).fill("0"), ...b];
  const n = tous.map((h) => (/^[0-9a-f]{1,4}$/.test(h) ? parseInt(h, 16) : NaN));
  return n.length === 8 && n.every((v) => !Number.isNaN(v)) ? n : null;
}

/**
 * Adresse IP NON publique : privée, boucle locale, lien local, partagée (CGNAT), multidiffusion, réservée, non
 * spécifiée — en IPv4 comme en IPv6 (y compris IPv4 transposée en IPv6). PUR, testé. Illisible : non publique.
 */
export function ipNonPublique(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const o = octetsIpv4(ip);
    if (!o) return true;
    const [a, b] = o;
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && o[2] === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (v === 6) {
    const x = ip.toLowerCase().replace(/^\[|\]$/g, "");
    // Tout se juge sur les 8 groupes de 16 bits (jamais sur le texte) : forme longue, hexadécimale, pointée ou zéros de tête, c'est la même adresse.
    const g = groupesIpv6(x);
    if (!g) return true;
    const v4 = (h: number, b: number) => `${h >> 8}.${h & 255}.${b >> 8}.${b & 255}`;
    if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return ipNonPublique(v4(g[6], g[7])); // ::ffff:a.b.c.d (IPv4 transposée)
    if (g.slice(0, 4).every((n) => n === 0) && g[4] === 0xffff && g[5] === 0) return ipNonPublique(v4(g[6], g[7])); // ::ffff:0:a.b.c.d (IPv4 traduite, RFC 2765)
    if (g.slice(0, 6).every((n) => n === 0)) return true; // :: , ::1 et ::a.b.c.d (IPv4 « compatible », abandonnée) : refusées.
    if (g[0] === 0x64 && g[1] === 0xff9b) return true; // 64:ff9b::/32 (NAT64, dont 64:ff9b:1::/48) : traduit vers de l'IPv4 interne.
    if (g[0] === 0x2002) return true; // 2002::/16 (6to4) : l'IPv4 y est encodée, refusée.
    // fc00::/7 (privées), fe80::/10 (lien local), ff00::/8 (multidiffusion), 2001:db8::/32 (documentation).
    return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xff00) === 0xff00 || (g[0] === 0x2001 && g[1] === 0x0db8);
  }
  return true;
}

/** Pourquoi une adresse est refusée : « adresse » (forme ou IP interne), « hote » (hors liste), « dns » (illisible). */
export class ErreurAdresse extends Error {
  constructor(
    public readonly motif: "adresse" | "hote" | "dns",
    public readonly hote = "",
  ) {
    super(`Adresse refusée (${motif}).`);
    this.name = "ErreurAdresse";
  }
}

/** Valide UNE adresse de téléchargement (le départ, puis chaque redirection). */
export async function verifierAdresse(adresse: string, liste: readonly string[], resoudre: Resoudre = resoudreDns): Promise<URL> {
  let u: URL;
  try {
    u = new URL(adresse);
  } catch {
    throw new ErreurAdresse("adresse");
  }
  const hote = u.hostname.replace(/^\[|\]$/g, "");
  if (u.protocol !== "https:" || (u.port && u.port !== "443") || u.username || u.password) throw new ErreurAdresse("adresse");
  if (isIP(hote) || octetsIpv4(hote) || hote.includes(":")) throw new ErreurAdresse("adresse");
  if (!hoteAutorise(hote, liste)) throw new ErreurAdresse("hote", hote);
  let ips: string[];
  try {
    ips = await resoudre(hote);
  } catch {
    throw new ErreurAdresse("dns");
  }
  if (!ips.length || ips.some(ipNonPublique)) throw new ErreurAdresse("adresse");
  return u;
}

/** Le message ne porte jamais l'adresse (elle peut contenir une signature). */
export class ErreurImage extends Error {
  constructor(public readonly raison: "adresse" | "trop-lourde" | "panne") {
    super(`Image non lue (${raison}).`);
    this.name = "ErreurImage";
  }
}

export interface OptionsImage {
  hotes: readonly string[];
  plafondOctets: number;
  delaiMs: number;
  appeler?: typeof fetch;
  resoudre?: Resoudre;
}

/** Lit une image externe : chaque saut revalidé AVANT d'être appelé, lecture arrêtée au-delà du plafond. */
export async function lireImageSure(adresse: string, o: OptionsImage): Promise<Uint8Array> {
  const appeler = o.appeler ?? fetch;
  const signal = AbortSignal.timeout(o.delaiMs);
  let suivante = adresse;
  for (let saut = 0; saut <= SAUTS_MAX; saut++) {
    let u: URL;
    try {
      u = await verifierAdresse(suivante, o.hotes, o.resoudre);
    } catch (e) {
      throw new ErreurImage(e instanceof ErreurAdresse && e.motif !== "dns" ? "adresse" : "panne");
    }
    let r: Response;
    try {
      r = await appeler(u.href, { redirect: "manual", signal });
    } catch {
      throw new ErreurImage("panne");
    }
    const annule = () => r.body?.cancel().catch(() => undefined);
    if (r.status >= 300 && r.status < 400) {
      const ailleurs = r.headers.get("location");
      await annule();
      if (!ailleurs) throw new ErreurImage("panne");
      try {
        suivante = new URL(ailleurs, u).href;
      } catch {
        throw new ErreurImage("adresse");
      }
      continue;
    }
    if (!r.ok || !r.body) {
      await annule();
      throw new ErreurImage("panne");
    }
    // Une taille annoncée trop grande suffit à refuser ; annoncée ou non, c'est le compteur qui fait foi.
    if (Number(r.headers.get("content-length")) > o.plafondOctets) {
      await annule();
      throw new ErreurImage("trop-lourde");
    }
    const morceaux: Uint8Array[] = [];
    let total = 0;
    const lecteur = r.body.getReader();
    for (;;) {
      let lu: Awaited<ReturnType<typeof lecteur.read>>;
      try {
        lu = await lecteur.read();
      } catch {
        throw new ErreurImage("panne");
      }
      if (lu.done) break;
      total += lu.value.byteLength;
      if (total > o.plafondOctets) {
        await lecteur.cancel().catch(() => undefined);
        throw new ErreurImage("trop-lourde");
      }
      morceaux.push(lu.value);
    }
    return Buffer.concat(morceaux);
  }
  throw new ErreurImage("adresse");
}
