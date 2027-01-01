/**
 * Fiche D-22 : effets interdits en face caméra. Le chat les refuse clairement avant tout appel à Claude, puis avant la
 * pose de chaque opération ; aucune carte payante, aucune dépense.
 */
import { describe, expect, it } from "vitest";
import { COULISSE_V4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";
import { disponibiliteOperation } from "@/moteurs/montage-facecam/monteur/disponibilite";
import { exemplesEffets } from "@/moteurs/montage-facecam/monteur/catalogue";
import {
  INTERDITS_FACECAM,
  MODELES_ABSENTS,
  interditDemande,
  interditOperation,
  reponseInterdit,
  trierDemande,
  type IdInterdit,
} from "@/moteurs/montage-facecam/monteur/interdits";
import { SIGNATURES_OPERATIONS_FACECAM, schemaZoom, type OperationFacecam } from "@/moteurs/montage-facecam/monteur/operations";
import { roleMonteurFacecam } from "@/moteurs/montage-facecam/monteur/role";

const REFUSEES: Record<IdInterdit, [string, string]> = {
  "zoom-progressif": ["fais un zoom lent sur la fin", "zoome doucement quand je dis gratuit"],
  "bandeau-nom": ["mets un bandeau avec mon nom", "affiche mon prénom en bas"],
  "fond-modifie": ["floute le fond", "enlève l'arrière-plan"],
  "decor-ia": ["change le décor", "mets-moi dans un bureau"],
  "ecran-vert": ["mets un fond vert", "incruste un fond derrière moi"],
  musique: ["mets de la musique", "ajoute une chanson calme"],
  avatar: ["remplace-moi par un avatar", "fais un clone de moi"],
  "image-inventee": ["génère une image de bureau", "mets une photo par IA"],
  "effet-realiste": ["ajoute un effet réaliste", "jette ton téléphone, en vrai, vers l'écran"],
  "logo-recolore": ["change la couleur du logo", "mets le logo en orange"],
  "couleurs-film": ["mets des couleurs de film", "fais un étalonnage"],
  "suivi-visage": ["suis mon visage", "fais un suivi de la tête"],
  "calques-exploses": ["fais une vue éclatée", "sépare les calques"],
  orbite: ["tourne autour de moi", "fais une orbite"],
  "modele-absent": ["mets la carte AvisEtoiles", "utilise PageWebDefile"],
};

const PERMISES = [
  "zoome ici",
  "rends l'image plus chaude",
  "zoom à travers l'écran",
  "mets un bruitage",
  "mets mon logo",
  "filme avec plusieurs caméras",
  "enlève la musique de fond",
  "enlève le bruit de fond",
  "mets un téléphone en 3D dans ma main",
  "quand je parle de musique, zoome",
  "écris « avatar » dans les sous-titres",
];

describe("D-22 : la liste des interdits", () => {
  it("15 interdits dans l'ordre, sans doublon", () => {
    expect(INTERDITS_FACECAM.map((i) => i.id)).toEqual(Object.keys(REFUSEES));
  });

  for (const [id, phrases] of Object.entries(REFUSEES)) {
    it(`${id} : deux phrases refusées`, () => {
      for (const p of phrases) expect(interditDemande(p)?.id, p).toBe(id);
    });
  }

  it("les phrases permises ne déclenchent rien", () => {
    for (const p of PERMISES) expect(interditDemande(p), p).toBeNull();
  });

  it("la réponse joint la phrase et son remplacement", () => {
    expect(reponseInterdit(interditDemande("mets de la musique")!)).toBe("Pas de musique dans vos vidéos. Je peux ajouter un bruitage court à la place.");
    expect(reponseInterdit(interditDemande("floute le fond")!)).toBe("Le fond de vos vidéos n'est jamais modifié.");
  });

  it("les modèles absents sont ceux en coulisse, hors texte derrière la tête", () => {
    expect(COULISSE_V4.map((f) => f.id as string).filter((id) => id !== "mot-derriere")).toEqual([...MODELES_ABSENTS]);
  });
});

describe("D-22 : tri d'une demande à plusieurs points", () => {
  it("le point interdit sort, le reste est gardé", () => {
    const t = trierDemande("mets de la musique et zoome ici");
    expect(t.refus.map((i) => i.id)).toEqual(["musique"]);
    expect(t.permis).toBe("zoome ici");
  });

  it("plus rien de permis : null, sans doublon", () => {
    const t = trierDemande("mets de la musique. puis ajoute une chanson");
    expect(t.refus.map((i) => i.id)).toEqual(["musique"]);
    expect(t.permis).toBeNull();
  });

  it("le zoom progressif est ajusté et reste permis ; la demande reste telle quelle", () => {
    const t = trierDemande("fais un zoom lent sur la fin");
    expect(t.ajustes.map((i) => i.id)).toEqual(["zoom-progressif"]);
    expect(t.refus).toEqual([]);
    expect(t.permis).toBe("fais un zoom lent sur la fin");
  });
});

describe("D-22 : fond d'une carte et fond de la vidéo", () => {
  it("le fond d'une carte se change", () => {
    for (const p of ["change la couleur du fond de la carte", "modifie le fond de cette carte", "change le fond des cartes"]) expect(interditDemande(p), p).toBeNull();
  });

  it("le fond de la vidéo reste refusé, même à côté d'une carte", () => {
    for (const p of ["change le fond de la vidéo", "change la couleur du fond", "change le fond derrière la carte", "change le fond de la carte et floute le fond"]) {
      expect(interditDemande(p)?.id, p).toBe("fond-modifie");
    }
  });
});

describe("D-22 : second contrôle, avant la pose", () => {
  const musique: OperationFacecam = { type: "son", action: "musique", precision: null, debutMot: null, finMot: null };
  const carte: OperationFacecam = { type: "modifierCarte", passageId: "p1", modele: "AvisEtoiles" as never };

  it("refuse l'effet réaliste, la musique et un modèle absent, avec la même phrase", () => {
    const effet = { type: "effetRealisteIA" } as OperationFacecam;
    for (const [op, id] of [[effet, "effet-realiste"], [musique, "musique"], [carte, "modele-absent"]] as const) {
      const i = interditOperation(op)!;
      expect(i.id).toBe(id);
      expect(disponibiliteOperation(op)).toEqual({ rendu: false, phrase: reponseInterdit(i) });
    }
  });

  it("laisse passer le zoom, même lent (converti à la pose) ; les anciennes vidéos se relisent", () => {
    const zoom = { type: "zoom", debutMot: 0, finMot: 1, style: "lent", cible: "visage" } as const;
    expect(interditOperation(zoom)).toBeNull();
    expect(schemaZoom.parse(zoom).style).toBe("lent");
    expect(schemaZoom.parse({ ...zoom, style: "flou" }).style).toBe("flou");
  });
});

describe("D-22 : ce qui est proposé", () => {
  it("la consigne ne propose plus la multicaméra ni le zoom progressif, et dit les interdits", () => {
    expect(roleMonteurFacecam.consigne).not.toMatch(/multicam/i);
    expect(roleMonteurFacecam.consigne).not.toContain("zoom lent 3 %/s");
    expect(roleMonteurFacecam.consigne).toContain("Pas de musique dans vos vidéos.");
    expect(SIGNATURES_OPERATIONS_FACECAM).not.toMatch(/"lent"|"flou"/);
  });

  it("les exemples d'effets n'offrent plus l'effet réaliste", () => {
    expect(exemplesEffets().map((e) => e.mention)).not.toContain("réaliste, payant");
    expect(exemplesEffets().length).toBeGreaterThan(0);
  });
});
