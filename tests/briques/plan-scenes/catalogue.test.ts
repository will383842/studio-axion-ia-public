import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CATALOGUE_BRIQUES, IDS_PIECES } from "@/briques/plan-scenes/catalogue";
import { RENDUS_BRIQUES } from "@/briques/plan-scenes/briques";
import { CHARTE_AXION, POLICE_AXION, FPS_AXION, adoucir } from "@/briques/jetons-motion";

const ATTENDUES = ["curseur", "zoom-camera", "frappe-clavier", "carte-kpi", "graphique", "tableau-de-bord", "liste-crm", "fenetre-app", "bulle-chat", "legende", "compteur", "jauge", "avant-apres", "barres", "etapes", "liste-au-mot", "citation", "repere"];
// 17/11/2026 BR-OBJETS-a (C9-34b) : les 4 objets inscrits (porte fermée) s'ajoutent volontairement aux 18 briques ; la liste des 18 reste exacte.
const OBJETS_INSCRITS_A = ["objet-gros-chiffre", "objet-etape", "objet-cartes-coche", "objet-coche"];
// 18/11/2026 BR-OBJETS-c (amendement n°1) : 6 objets de plus inscrits (porte fermée) ; la liste exacte passe à 24.
const OBJETS_INSCRITS_C = ["objet-soulignement-droit", "objet-croix", "objet-mot-barre", "objet-compteur-rouleau", "objet-carton-definition", "objet-fleche-main-levee"];
// BR-OBJETS-2027-b : 3 objets de plus (croquis et traits de feutre).
const OBJETS_INSCRITS_2027B = ["objet-croquis", "objet-feutre-entourage", "objet-feutre-soulignement"];
// N-05-v19b : 5 objets de plus (carton magazine, icône qui tourne, particules, panneau de réglages, anneau de données).
const OBJETS_INSCRITS_N05 = ["objet-carton-magazine", "objet-tourne", "objet-particules", "objet-panneau-reglages", "objet-anneau-donnees"];
// VL-10 : 3 pièces 16:9 de la vidéo longue (gardées par PIECES_GARDEES, porte fermée).
const PIECES_VL10 = ["intercalaire-chapitre", "flux-ramifie", "cadre-capture"];
// G4-11b-2 : la courbe à plusieurs séries, inscrite gardée.
const PIECES_G4_11B = ["courbe-series"];
// C9-34-TRAITS-v19c : 6 objets de plus (2 soulignements, surligneur, 3 flèches).
const OBJETS_INSCRITS_TRAITS = ["objet-soulignement-vague", "objet-soulignement-double", "objet-surligneur", "objet-fleche-droite", "objet-fleche-courbe", "objet-fleche-pointillee"];
// C9-34-ETIQUETTES-v20f : 8 objets de plus (pastille, étiquette, badge, tampon, 3 bulles, post-it).
const OBJETS_INSCRITS_ETIQUETTES = ["objet-pastille-icone", "objet-etiquette-icone", "objet-badge", "objet-tampon", "objet-bulle-parole", "objet-bulle-notification", "objet-bulle-pensee", "objet-post-it"];
// C9-34-CADRES-v20b : 6 objets de plus (3 cadres, cercle, ovale, double boucle).
const OBJETS_INSCRITS_CADRES = ["objet-cadre-rectangle", "objet-cadre-coins", "objet-cadre-passage", "objet-cercle", "objet-ovale", "objet-double-boucle"];
// C9-34-SCHEMAS-v20g : 8 objets de plus (6 schémas, fenêtre d'application, terminal).
// C9-34-FIN-v20h : 10 objets de plus (dossier, chrono, barre, étape en segments, 3 appels, frise, pellicule, onde).
const OBJETS_INSCRITS_FIN = ["objet-dossier", "objet-chrono", "objet-barre-progression", "objet-etape-segments", "objet-appel-action", "objet-appel-mot", "objet-appel-rdv", "objet-frise-montage", "objet-pellicule", "objet-onde-motif"];
// N-05-VOLET-d-v20j : 1 objet de plus (le volet avant / après, sans adresse).
const OBJETS_INSCRITS_VOLET = ["objet-volet-avant-apres"];
// C11-C2-b : 1 pièce de plus (l'effet « Étape N qui monte » du chantier 11, gardée, porte fermée).
const OBJETS_INSCRITS_C11_C2 = ["objet-etape-qui-monte"];
const OBJETS_INSCRITS_SCHEMAS = ["objet-schema-flux", "objet-schema-etoile", "objet-icones-reliees", "objet-agents-globe", "objet-grille-pointillee", "objet-vignettes-numerotees", "objet-fenetre-app", "objet-terminal-commande"];
const HEX_CHARTE = new Set(Object.values(CHARTE_AXION).map((c) => c.toLowerCase()));

function rendre(id: (typeof IDS_PIECES)[number], image: number, fond: "ivoire" | "noir" = "ivoire"): string {
  const def = CATALOGUE_BRIQUES[id];
  const Composant = RENDUS_BRIQUES[id];
  return renderToStaticMarkup(createElement(Composant as never, { image, fps: FPS_AXION, dureeImages: 125, fond, parametres: def.exemple }));
}

describe("catalogue de briques (fausse interface logicielle)", () => {
  it("contient les 80 briques (18 demandées + 4 + 6 + 3 + 5 + 6 + 6 + 8 + 8 + 10 + 1 volet objets inscrits + 1 étape montante + 3 pièces 16:9 + 1 courbe à plusieurs séries), chacune avec un rendu", () => {
    expect([...IDS_PIECES].sort()).toEqual([...ATTENDUES, ...OBJETS_INSCRITS_A, ...OBJETS_INSCRITS_C, ...OBJETS_INSCRITS_2027B, ...OBJETS_INSCRITS_N05, ...OBJETS_INSCRITS_TRAITS, ...OBJETS_INSCRITS_CADRES, ...OBJETS_INSCRITS_ETIQUETTES, ...OBJETS_INSCRITS_SCHEMAS, ...OBJETS_INSCRITS_FIN, ...OBJETS_INSCRITS_VOLET, ...OBJETS_INSCRITS_C11_C2, ...PIECES_VL10, ...PIECES_G4_11B].sort());
    for (const id of IDS_PIECES) expect(RENDUS_BRIQUES[id]).toBeTypeOf("function");
  });

  it.each(ATTENDUES)("%s : l'exemple respecte ses paramètres, des paramètres faux sont refusés", (id) => {
    const def = CATALOGUE_BRIQUES[id as (typeof IDS_PIECES)[number]];
    expect(def.schema.safeParse(def.exemple).success).toBe(true);
    expect(def.schema.safeParse({ inconnu: 42, texte: 12 }).success).toBe(false);
    expect(def.nom.length).toBeGreaterThan(2);
    expect(def.toile.largeur).toBeGreaterThan(0);
  });

  it.each(ATTENDUES)("%s : rendu déterministe (même entrée = même image) et qui bouge dans le temps", (id) => {
    const p = id as (typeof IDS_PIECES)[number];
    expect(rendre(p, 30)).toBe(rendre(p, 30));
    expect(rendre(p, 2)).not.toBe(rendre(p, 60));
  });

  it.each(ATTENDUES)("%s : couleurs de la charte seulement, Manrope seule, orange jamais sur fond clair", (id) => {
    const p = id as (typeof IDS_PIECES)[number];
    for (const fond of ["ivoire", "noir"] as const) {
      const html = rendre(p, 40, fond);
      const hex = html.match(/#[0-9a-fA-F]{6}\b/g) ?? [];
      for (const h of hex) expect(HEX_CHARTE.has(h.toLowerCase()), `${id} ${h}`).toBe(true);
      for (const m of html.matchAll(/font-family:([^;"]+)/g)) expect(m[1]).toContain(POLICE_AXION);
      if (fond === "ivoire") expect(html.toLowerCase()).not.toContain(CHARTE_AXION.orange.toLowerCase());
      expect(html).not.toMatch(/rgb\(\s*0\s*,\s*0\s*,\s*255|blue|yellow|green|salmon/i);
    }
  });
});

describe("mouvement doux sans rebond", () => {
  it("la courbe reste entre 0 et 1 et ne recule jamais", () => {
    let avant = 0;
    for (let i = 0; i <= 100; i++) {
      const v = adoucir(i / 100);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(avant);
      avant = v;
    }
    expect(adoucir(-1)).toBe(0);
    expect(adoucir(2)).toBe(1);
  });
});
