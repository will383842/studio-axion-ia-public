/** D-12 : la table des logos permis, lue au lancement et à chaque retouche. */
import "server-only";
import { createHash } from "node:crypto";
import { controlerEntreeLogo, MANIFESTE_LOGOS } from "@/briques/motion/logos-outils/manifeste";
import { formeEmpreinte, lireDecisions, logoPermis } from "@/briques/motion/logos-outils/permis";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";
import { dessinLogoOutil, LOGO_DES_OUTILS } from "@/briques/sous-titres/logos-des-outils";
import { NOMS_OUTILS } from "@/briques/sous-titres/noms-outils";
import { lireReglageFacecam } from "./reglages-facecam";

/** Réglage `logosOutils.actif` éteint, ou panne : `{}` (aucun logo, jamais un blocage). */
export async function tableLogosPermis(): Promise<Record<string, DessinLogo>> {
  try {
    if ((await lireReglageFacecam<boolean>("logosOutils.actif")) !== true) return {};
    const decisions = lireDecisions(await lireReglageFacecam("logosOutils.decisions"));
    const dejaAcceptes = Object.keys(LOGO_DES_OUTILS);
    const table: Record<string, DessinLogo> = {};
    for (const { id } of NOMS_OUTILS) {
      const dessin = dessinLogoOutil(id);
      if (!dessin) continue;
      const empreinte = createHash("sha256").update(formeEmpreinte(dessin)).digest("hex");
      const entree = MANIFESTE_LOGOS.find((e) => e.outil === id);
      if (logoPermis({ outil: id, dessin, empreinte, entree, fautes: entree ? controlerEntreeLogo(entree) : [], decisions, dejaAcceptes }).ok) table[id] = dessin;
    }
    return table;
  } catch {
    return {};
  }
}
