/**
 * D-13 : cache les zones choisies DANS LE NAVIGATEUR, par des aplats opaques, et rend une copie neuve : ni métadonnées,
 * ni lieu, ni nom d'appareil, ni nom de fichier d'origine. Seule cette copie est envoyée.
 */
import { CHARTE_2027 } from "@/briques/charte/charte-2027";
import type { Cadre01 } from "@/domaine/captures-facecam";

export const COTE_MAX = 2160;
export const MARGE_PX = 4;
export const PNG_MAX = 6 * 1024 * 1024;
export const MESSAGE_ILLISIBLE = "Ce format n'est pas lu ici. Faites une capture d'écran, puis réessayez.";

/** Zone en pixels, agrandie de 4 px de chaque côté, bornée à l'image. */
export function zoneEnPixels(z: Cadre01, largeur: number, hauteur: number): { x: number; y: number; l: number; h: number } {
  const net = (v: number) => Math.round(v * 1e6) / 1e6; // 0,3 × 1000 ne doit pas donner 301
  const x = Math.max(0, Math.floor(net(z.x * largeur)) - MARGE_PX);
  const y = Math.max(0, Math.floor(net(z.y * hauteur)) - MARGE_PX);
  return { x, y, l: Math.min(largeur, Math.ceil(net((z.x + z.l) * largeur)) + MARGE_PX) - x, h: Math.min(hauteur, Math.ceil(net((z.y + z.h) * hauteur)) + MARGE_PX) - y };
}

const exporter = (toile: HTMLCanvasElement, type: string, qualite?: number) =>
  new Promise<Blob>((ok, ko) => toile.toBlob((b) => (b ? ok(b) : ko(new Error(MESSAGE_ILLISIBLE))), type, qualite));

export async function masquerCapture(fichier: File, zones: readonly Cadre01[]): Promise<{ copie: File; largeur: number; hauteur: number }> {
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  } catch {
    throw new Error(MESSAGE_ILLISIBLE);
  }
  const k = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
  const largeur = Math.max(1, Math.round(image.width * k));
  const hauteur = Math.max(1, Math.round(image.height * k));
  const toile = document.createElement("canvas");
  toile.width = largeur;
  toile.height = hauteur;
  const dessin = toile.getContext("2d");
  if (!dessin) throw new Error(MESSAGE_ILLISIBLE);
  dessin.drawImage(image, 0, 0, largeur, hauteur);
  image.close();
  dessin.fillStyle = CHARTE_2027.couleurs.encre;
  for (const z of zones) {
    const p = zoneEnPixels(z, largeur, hauteur);
    dessin.fillRect(p.x, p.y, p.l, p.h);
  }
  let blob = await exporter(toile, "image/png");
  const lourd = blob.size > PNG_MAX;
  if (lourd) blob = await exporter(toile, "image/jpeg", 0.9);
  return { copie: new File([blob], lourd ? "capture-1.jpg" : "capture-1.png", { type: lourd ? "image/jpeg" : "image/png" }), largeur, hauteur };
}
