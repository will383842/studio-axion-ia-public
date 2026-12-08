/**
 * Lieu tel qu'il s'écrit sur une image ou dans un post (fiches G3 et G4). La garde d'envoi du Studio refuse le mot
 * « Grenoble » (`controles-visuel/texte.ts`) : pour cette ville, le post dit « en Isère ». PUR.
 */
const GRENOBLE = /(?<![\p{L}\p{N}])grenobl(?:e|ois|oise)s?(?![\p{L}\p{N}])/iu;

export function lieuPublic(lieu: string): string {
  const propre = lieu.replace(/\s+/g, " ").trim();
  return GRENOBLE.test(propre.normalize("NFC")) ? "en Isère" : propre;
}
