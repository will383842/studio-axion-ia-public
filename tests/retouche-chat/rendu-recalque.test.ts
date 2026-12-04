/**
 * RENDU PARTIEL PAR CHAT — AVOCAT, pièce 1 (fiche RENDU-PARTIEL-CHAT-AVOCAT) : les demandes de recalque (GRATUIT) d'une
 * version avocat retouchée, construites par `demandesRecalque` (services/retouche-chat/rendu-recalque.ts).
 * Outils DOUBLÉS (aucun rendu, aucun réseau, aucune dépense) : la signature des adresses est relevée pour vérifier ce
 * qui est lu (l'image sans texte, jamais la voix) et ce qui est déposé ; le service de rendu ne reçoit RIEN (la pièce
 * ne soumet pas).
 */
import { describe, expect, it } from "vitest";
import type { CommandeFabrication, SegmentSousTitres } from "@/domaine/types";
import { decorsCatalogue } from "@/donnees/decors-catalogue";
import { HABILLAGE_AVOCAT, PROFIL_SON_AVOCAT, STYLE_SOUS_TITRES_AVOCAT } from "@/donnees/elements-avocat";
import { formatAvocat, RECETTE_MONTAGE_AVOCAT } from "@/formats/avocat";
import { RECETTE_COMPOSITION_AVOCAT } from "@/moteurs/montage-avocat/recette-composition";
import type { PlanProduit } from "@/moteurs/types";
import { demandeComposition, type BaseComposition, type OutilsMontage } from "@/briques/composition/montage";
import type { ParametresDemandeComposition } from "@/briques/composition/scene";
import { validerPlan } from "@/briques/plan-scenes/validateur";
import type { PlanValide } from "@/briques/plan-scenes/schema";
import { ErreurRendu } from "@/fournisseurs/rendu/client";
import type { DemandeRendu, ServiceRendu } from "@/fournisseurs/types";
import { demandesRecalque } from "@/services/retouche-chat/rendu-recalque";

const MAINTENANT = "2026-10-04T17:45:00.000Z";
const ID_BASE = "trav-recalque";

function commande(): CommandeFabrication {
  const n1 = decorsCatalogue(MAINTENANT).find((d) => d.id === "decor-n1-halo-orange")!;
  return {
    versionContrat: 2,
    moteurId: "montage-avocat",
    videoId: "v-recalque",
    formatId: "avocat",
    versionFormat: 2,
    profilRenduVersion: 1,
    dureeCibleSec: 9,
    ratios: ["9:16"],
    script: { blocs: [{ id: "b", blocRecette: "preuve", segments: [{ id: "s1", texte: "Trente-cinq heures par semaine sur Excel." }] }], texteComplet: "" },
    distribution: [{ role: "Face caméra", source: "double", modeAngles: "un-angle", visagesResolus: { "trois-quarts": { visageId: "vis-1" } } }],
    styles: {
      lut: { id: "lut-avocat-v1", nom: "Clair-obscur", intensite: 70, cible: ["personnage", "illustrations", "rushs", "decor", "accessoire"], origine: "format" },
      sousTitres: { id: "st-avocat-v1", nom: "Avocat", valeur: STYLE_SOUS_TITRES_AVOCAT },
      habillage: { id: "hab-avocat-v1", nom: "Avocat", valeur: HABILLAGE_AVOCAT },
      profilSon: { id: "ps-avocat-v1", nom: "Avocat", valeur: PROFIL_SON_AVOCAT },
      musique: null,
      decor: { id: n1.id, nom: n1.nom, valeur: n1.valeur as never },
    },
    briques: { "sous-titres": true, etalonnage: true, illustrations: true, son: true, habillage: true, "texte-ecran": true, "mention-ia": false },
    entrees: {},
    reglages: {},
    plans: [],
    prononciations: [],
    mentionIA: { active: false } as never,
    budgetMax: { centimes: 15000, devise: "EUR" },
    accessoires: [],
    profilRealisme: formatAvocat.profilRendu?.realisme,
    profilRendu: formatAvocat.profilRendu,
    recetteMontage: RECETTE_MONTAGE_AVOCAT,
    construiteLe: MAINTENANT,
    sousTitres: { base: "karaoke", intensite: "equilibre" },
    medias: {
      "decor-n1-halo-orange": { cle: "/demo/decors/fond-1-halo-orange.jpg", mime: "image/jpeg" },
      "lut-avocat-v1": { cle: "/luts/axion-buffer-clair-obscur.cube", mime: "application/octet-stream", tailleCube: 65 },
    },
  } as CommandeFabrication;
}

const PLANS: PlanProduit[] = [
  { ordre: 1, debutSec: 0, finSec: 4, texte: "texte", segmentId: "s1", sourceImage: "double", motsEnValeur: [], cadrage: { pointInteret: { x: 0.5, y: 0.38 }, zoom: 1, valeur: "large" }, transition: "coupe", angle: "trois-quarts" },
  { ordre: 2, debutSec: 4, finSec: 9, texte: "texte", segmentId: "s1", sourceImage: "double", motsEnValeur: [], cadrage: { pointInteret: { x: 0.5, y: 0.38 }, zoom: 1.2, valeur: "poitrine" }, transition: "coupe", angle: "trois-quarts" },
];
const SEGMENTS: SegmentSousTitres[] = [{ id: "g1", debutSec: 0.1, finSec: 0.8, mots: [{ mot: "Trente", debutSec: 0.1, finSec: 0.8 }] }];
const MASTER_916 = "studio/prod/videos/v-recalque/master-sans-texte-9x16.mov";
const BASE: BaseComposition = {
  plans: PLANS,
  segments: SEGMENTS,
  dureeSec: 9,
  audioCle: "studio/prod/audio-maitre/v-recalque/voix.wav",
  pistesDouble: { "trois-quarts": "studio/prod/visage/heygen/rendu.webm" },
  masters: { "9:16": MASTER_916 },
};

/** Plan de scènes VALIDE (schéma réel) : une scène niveau 1, cadre 1080 × 1920 (celui que la retouche produit). */
function planDeLaRetouche(): PlanValide {
  const mots = [
    { texte: "Trente-cinq", debutMs: 0, finMs: 400 },
    { texte: "heures", debutMs: 400, finMs: 800 },
  ];
  const brut = {
    version: "plan-scenes-1",
    scenes: [{ id: "s1", version: 1, mots: { premier: 0, dernier: 1 }, debutMs: 0, finMs: 3000, niveau: 1, position: "centre", transition: { entree: "fondu", sortie: "fondu", dureeMs: 400 }, piece: "legende", parametres: { texte: "35 heures", sousTexte: "", style: "titre" } }],
  };
  return validerPlan(brut, { mots, facecam: false, dureeMs: 9000 }).plan;
}

const PLAN = planDeLaRetouche();

/** Outils doublés : la signature est relevée, le service de rendu note toute soumission (elle doit rester vide). */
function outils(): OutilsMontage & { signes: { lectures: Record<string, string>; depots: { cle: string; mime: string }[] }[]; soumises: DemandeRendu[] } {
  const signes: { lectures: Record<string, string>; depots: { cle: string; mime: string }[] }[] = [];
  const soumises: DemandeRendu[] = [];
  return {
    signes,
    soumises,
    rendu: (): ServiceRendu => ({
      soumettre: async (d) => (soumises.push(d), { idRendu: d.idRendu }),
      etat: async () => ({ statut: "en_cours", progression: 0 }),
    }),
    signer: async (lectures, depots) => {
      signes.push({ lectures, depots });
      return {
        lectures: Object.fromEntries(Object.entries(lectures).map(([nom, cle]) => [nom, `https://r2.exemple/lire/${cle}`])),
        depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])),
      };
    },
    cle: (_c, nom) => `studio/prod/videos/v-recalque/${nom}`,
    recette: RECETTE_COMPOSITION_AVOCAT,
  };
}

const parametres = (d: DemandeRendu) => d.parametres as unknown as ParametresDemandeComposition;

describe("demandesRecalque · une demande de recalque par format, plan posé", () => {
  it("9:16 : mode « recalque », entrée « master » seule, plan posé tel quel, une signature pour un ratio", async () => {
    const o = outils();
    const demandes = await demandesRecalque(commande(), ["9:16"], BASE, PLAN, ID_BASE, o);

    expect(demandes).toHaveLength(1);
    const { ratio, demande, alertes } = demandes[0];
    expect(ratio).toBe("9:16");
    expect(Array.isArray(alertes)).toBe(true);

    // Une composition en file longue, un identifiant de recalque (le mode fait partie de l'identifiant).
    expect(demande.operation).toBe("composition");
    expect(demande.file).toBe("longue");
    expect(demande.idRendu).toBe(`${ID_BASE}-9x16-recalque`);

    const p = parametres(demande);
    expect(p.mode).toBe("recalque");
    expect(p.ratio).toBe("9:16");
    expect(p.dureeSec).toBe(BASE.dureeSec);

    // L'image sans texte de CE format est lue (et signée) ; la voix, elle, n'est même pas lue.
    expect(o.signes[0].lectures.master).toBe(MASTER_916);
    expect(o.signes[0].lectures).not.toHaveProperty("voix");
    expect(demande.entrees.master).toBe(`https://r2.exemple/lire/${MASTER_916}`);

    // Le master n'est jamais redéposé (recalque gratuit) : la sortie et la vignette seulement.
    expect(o.signes[0].depots.map((d) => d.cle)).toEqual([`studio/prod/videos/v-recalque/${ID_BASE}-9x16.mp4`, `studio/prod/videos/v-recalque/${ID_BASE}-9x16.jpg`]);

    // Le plan de la retouche est posé dans les propriétés de TEXTE, tel quel (même objet), et il est bien en 1080 × 1920.
    expect(p.texte.planScenes).toBe(PLAN);
    expect(p.texte.planScenes).toEqual(PLAN);
    expect(PLAN.format).toEqual({ largeur: 1080, hauteur: 1920, fps: 25 });

    // Une seule signature par ratio, et RIEN n'est soumis (la pièce construit, elle ne lance pas).
    expect(o.signes).toHaveLength(demandes.length);
    expect(o.soumises).toEqual([]);
  });

  it("le plan est la SEULE différence avec la demande de recalque d'origine (deep equal)", async () => {
    const { demande } = (await demandesRecalque(commande(), ["9:16"], BASE, PLAN, ID_BASE, outils()))[0];
    // La demande de référence : exactement ce que fabrique la brique commune, sans plan de scènes.
    const { demande: temoin } = await demandeComposition(commande(), "9:16", BASE, "recalque", ID_BASE, outils());
    const t = parametres(temoin);

    expect(t.texte.planScenes).toBeUndefined();
    expect(demande.idRendu).toBe(temoin.idRendu);
    expect(parametres(demande)).toEqual({ ...t, texte: { ...t.texte, planScenes: PLAN } });
  });
});

describe("demandesRecalque · refus clairs, rien n'est construit", () => {
  it("image sans texte absente : l'erreur de demandeComposition remonte telle quelle, sans aucune signature", async () => {
    const o = outils();
    const sansMaster: BaseComposition = { ...BASE, masters: undefined };
    let leve: unknown;
    try {
      await demandesRecalque(commande(), ["9:16"], sansMaster, PLAN, ID_BASE, o);
    } catch (e) {
      leve = e;
    }
    expect(leve).toBeInstanceOf(ErreurRendu);
    expect((leve as ErreurRendu).message).toBe("Aucune image sans texte pour le format 9:16 : il faut refaire ce format.");
    expect((leve as ErreurRendu).reessayable).toBe(false);
    expect(o.signes).toEqual([]);
    expect(o.soumises).toEqual([]);
  });

  it("le master d'un AUTRE format ne suffit pas : 9:16 manquant, même refus", async () => {
    const o = outils();
    const autre: BaseComposition = { ...BASE, masters: { "4:5": "studio/prod/videos/v-recalque/master-4x5.mov" } };
    await expect(demandesRecalque(commande(), ["9:16"], autre, PLAN, ID_BASE, o)).rejects.toThrow(/Aucune image sans texte pour le format 9:16/);
  });

  it("tout ratio autre que 9:16 est refusé (plan dressé en 1080 × 1920), avant toute construction", async () => {
    for (const ratio of ["4:5", "1:1", "16:9"] as const) {
      const o = outils();
      let leve: unknown;
      try {
        await demandesRecalque(commande(), [ratio], BASE, PLAN, ID_BASE, o);
      } catch (e) {
        leve = e;
      }
      expect(leve).toBeInstanceOf(ErreurRendu);
      expect((leve as ErreurRendu).message).toMatch(/1080 × 1920/);
      expect((leve as ErreurRendu).message).toMatch(/9:16/);
      expect((leve as ErreurRendu).message).toContain(ratio);
      expect((leve as ErreurRendu).reessayable).toBe(false);
      expect(o.signes).toEqual([]);
      expect(o.soumises).toEqual([]);
    }
  });

  it("un 4:5 glissé après un 9:16 refuse TOUT : aucune demande, aucune signature", async () => {
    const o = outils();
    await expect(demandesRecalque(commande(), ["9:16", "4:5"], BASE, PLAN, ID_BASE, o)).rejects.toThrow(/seul le format 9:16/);
    expect(o.signes).toEqual([]);
    expect(o.soumises).toEqual([]);
  });
});
