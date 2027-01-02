/** C-17 : les seuils du bilan de l'image. PUR. Tous les seuils sont ici, et nulle part ailleurs. */
export const SEUILS_IMAGE = Object.freeze({ peau: { vert: 3, orange: 5 }, nettetePct: { vert: 10, orange: 20 }, presencePct: { vert: 98, orange: 90 } });

export type CouleurImage = "vert" | "orange" | "rouge" | "non-verifie";

const auPlus = (x: number, s: { vert: number; orange: number }): CouleurImage => (x <= s.vert ? "vert" : x <= s.orange ? "orange" : "rouge");

export const couleurPeau = (ecart: number): CouleurImage => auPlus(ecart, SEUILS_IMAGE.peau);
export const couleurPerte = (pct: number): CouleurImage => auPlus(pct, SEUILS_IMAGE.nettetePct);
export const couleurPresence = (pct: number): CouleurImage => (pct >= SEUILS_IMAGE.presencePct.vert ? "vert" : pct >= SEUILS_IMAGE.presencePct.orange ? "orange" : "rouge");

type Lab = readonly [number, number, number];

/** CIEDE2000 entre deux couleurs Lab. */
export function ecartE00([L1, a1, b1]: Lab, [L2, a2, b2]: Lab): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const angle = (b: number, a: number) => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  const Cm = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const [ap1, ap2] = [a1 * (1 + G), a2 * (1 + G)];
  const [C1, C2] = [Math.hypot(ap1, b1), Math.hypot(ap2, b2)];
  const [h1, h2] = [angle(b1, ap1), angle(b2, ap2)];
  let dh = C1 * C2 === 0 ? 0 : h2 - h1;
  if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin(rad(dh / 2));
  const Lm = (L1 + L2) / 2;
  const Cp = (C1 + C2) / 2;
  const hm = C1 * C2 === 0 ? h1 + h2 : Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : (h1 + h2 + (h1 + h2 < 360 ? 360 : -360)) / 2;
  const T = 1 - 0.17 * Math.cos(rad(hm - 30)) + 0.24 * Math.cos(rad(2 * hm)) + 0.32 * Math.cos(rad(3 * hm + 6)) - 0.2 * Math.cos(rad(4 * hm - 63));
  const Rt = -Math.sin(rad(60 * Math.exp(-(((hm - 275) / 25) ** 2)))) * 2 * Math.sqrt(Cp ** 7 / (Cp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2);
  const [x, y, z] = [(L2 - L1) / Sl, (C2 - C1) / (1 + 0.045 * Cp), dH / (1 + 0.015 * Cp * T)];
  return Math.sqrt(x * x + y * y + z * z + Rt * y * z);
}
