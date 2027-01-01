/** D-17 : étape courante du parcours face caméra et rafraîchissement de ses écrans. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EtatFacecam } from "@/domaine/facecam";
import { ETAPES_PARCOURS, etapeCourante, etatDeLaVideo, type EtapeParcours } from "@/domaine/facecam-parcours";
import type { StatutVideo } from "@/domaine/types";

const { chemins, issue } = vi.hoisted(() => ({
  chemins: [] as string[],
  issue: { courante: { ok: true, donnees: {} } as unknown },
}));
vi.mock("next/cache", () => ({ revalidatePath: (chemin: string) => void chemins.push(chemin) }));
// L'issue de chaque action est imposée : aucun service n'est appelé.
vi.mock("@/services/_commun", async (original) => ({ ...(await original<typeof import("@/services/_commun")>()), essayer: async () => issue.courante }));

import * as envoi from "@/app/(studio)/envoyer/actions";
import { rafraichirFaceCamera } from "@/app/(studio)/face-camera/rafraichir";
import * as facecam from "@/app/(studio)/videos/actions-facecam";
import * as formats from "@/app/(studio)/videos/actions-formats-facecam";

beforeEach(() => {
  chemins.length = 0;
});

describe("les six étapes", () => {
  it("sont dans l'ordre, avec leur libellé", () => {
    expect(ETAPES_PARCOURS.map((e) => [e.id, e.libelle])).toEqual([
      ["texte", "Texte"],
      ["avant-de-filmer", "Avant de filmer"],
      ["je-lis", "Je lis"],
      ["envoi", "J'envoie"],
      ["montage", "Montage"],
      ["ma-video", "Ma vidéo"],
    ]);
  });
});

describe("etapeCourante", () => {
  const PAR_ETAT: Record<EtatFacecam, EtapeParcours> = {
    [EtatFacecam.EnvoiEnCours]: "envoi",
    [EtatFacecam.EnvoiCoupe]: "envoi",
    [EtatFacecam.FichierReduitIos]: "envoi",
    [EtatFacecam.HdrOuLog]: "envoi",
    [EtatFacecam.Montage]: "montage",
    [EtatFacecam.TexteNonRetrouve]: "montage",
    [EtatFacecam.VisageIntrouvable]: "montage",
    [EtatFacecam.PlafondAtteint]: "montage",
    [EtatFacecam.EffetRate]: "ma-video",
    [EtatFacecam.ConsigneNonComprise]: "ma-video",
    [EtatFacecam.Prete]: "ma-video",
    [EtatFacecam.Publiee]: "ma-video",
    [EtatFacecam.MiseEnTexteRatee]: "montage",
    [EtatFacecam.AucuneVoix]: "montage",
    [EtatFacecam.PriseIllisible]: "montage",
    [EtatFacecam.SousTitresManquants]: "ma-video",
    [EtatFacecam.EnFile]: "montage",
    [EtatFacecam.Annulee]: "montage",
    [EtatFacecam.EnvoiRefuse]: "envoi",
    [EtatFacecam.ControleNonFait]: "ma-video",
    [EtatFacecam.PriseSignalee]: "ma-video",
    [EtatFacecam.AVerifier]: "ma-video",
    [EtatFacecam.LogConverti]: "ma-video",
    [EtatFacecam.ReecouteEnCours]: "montage",
    [EtatFacecam.AnimationsEnCours]: "montage",
    [EtatFacecam.AnimationRepliee]: "ma-video",
    [EtatFacecam.ApercuPret]: "ma-video",
  };

  it.each(Object.entries(PAR_ETAT))("%s mène à %s, texte validé ou non", (etat, etape) => {
    for (const texteValide of [true, false]) expect(etapeCourante({ etat: etat as EtatFacecam, texteValide })).toBe(etape);
  });

  it.each([null, "inconnu" as EtatFacecam, "toString" as EtatFacecam])("sans état reconnu (%s), le texte décide", (etat) => {
    expect(etapeCourante({ etat, texteValide: false })).toBe("texte");
    expect(etapeCourante({ etat, texteValide: true })).toBe("avant-de-filmer");
  });
});

describe("etatDeLaVideo", () => {
  const PAR_STATUT: Record<StatutVideo, EtatFacecam | null> = {
    brouillon: null,
    maquette: null,
    en_file: EtatFacecam.Montage,
    en_fabrication: EtatFacecam.Montage,
    echec: EtatFacecam.Montage,
    annulee: EtatFacecam.Montage,
    prete: EtatFacecam.Prete,
    archivee: EtatFacecam.Prete,
  };

  it.each(Object.entries(PAR_STATUT))("%s", (statut, etat) => {
    expect(etatDeLaVideo({ statut: statut as StatutVideo })).toBe(etat);
  });

  it("publiée ne compte que pour une vidéo prête ou archivée", () => {
    expect(etatDeLaVideo({ statut: "prete", etapeEditoriale: "publiee" })).toBe(EtatFacecam.Publiee);
    expect(etatDeLaVideo({ statut: "archivee", etapeEditoriale: "publiee" })).toBe(EtatFacecam.Publiee);
    expect(etatDeLaVideo({ statut: "prete", etapeEditoriale: "programmee" })).toBe(EtatFacecam.Prete);
    expect(etatDeLaVideo({ statut: "en_file", etapeEditoriale: "publiee" })).toBe(EtatFacecam.Montage);
    expect(etatDeLaVideo({ statut: "brouillon", etapeEditoriale: "publiee" })).toBeNull();
  });
});

describe("rafraichirFaceCamera", () => {
  it("rafraîchit les listes et les deux pages de la vidéo", () => {
    rafraichirFaceCamera("v1");
    expect(chemins).toEqual(["/videos", "/videos/v1", "/face-camera", "/face-camera/v1"]);
  });

  it("sans vidéo, rafraîchit les deux listes", () => {
    rafraichirFaceCamera();
    expect(chemins).toEqual(["/videos", "/face-camera"]);
  });
});

describe("les actions face caméra", () => {
  type Action = (...args: unknown[]) => Promise<unknown>;
  const VIDEO = ["/videos", "/videos/v1"];
  const NOUVEAU = ["/videos", "/videos/v1", "/face-camera", "/face-camera/v1"];
  const SANS_VIDEO = ["/videos", "/face-camera"];
  /** Par action : rafraîchissements d'avant, ceux faits même après un échec, et le nouveau (après réussite seulement). */
  const ATTENDUS: Record<string, { toujours: string[]; reussite?: string[]; nouveau: string[] }> = {
    discuterAvecMonteurAction: { toujours: VIDEO, nouveau: NOUVEAU },
    annulerConsigneAction: { toujours: VIDEO, nouveau: NOUVEAU },
    basculerCoupeAction: { toujours: VIDEO, nouveau: NOUVEAU },
    retoucherImageAction: { toujours: VIDEO, nouveau: NOUVEAU },
    validerMonLookAction: { toujours: VIDEO, nouveau: NOUVEAU },
    revenirVersionAvantAction: { toujours: VIDEO, nouveau: NOUVEAU },
    garderAnimationAction: { toujours: ["/bibliotheque"], nouveau: SANS_VIDEO },
    renommerAnimationAction: { toujours: ["/bibliotheque"], nouveau: SANS_VIDEO },
    retirerAnimationAction: { toujours: ["/bibliotheque"], nouveau: SANS_VIDEO },
    ajouterHabitudeAction: { toujours: ["/reglages"], nouveau: SANS_VIDEO },
    retirerHabitudeAction: { toujours: ["/reglages"], nouveau: SANS_VIDEO },
    retirerPassageAction: { toujours: VIDEO, nouveau: NOUVEAU },
    retirerCarteAutoAction: { toujours: VIDEO, nouveau: NOUVEAU },
    remettreCarteAutoAction: { toujours: VIDEO, nouveau: NOUVEAU },
    deplacerCarteAction: { toujours: VIDEO, nouveau: NOUVEAU },
    changerTexteCarteAction: { toujours: VIDEO, nouveau: NOUVEAU },
    changerAnimationCarteAction: { toujours: VIDEO, nouveau: NOUVEAU },
    reessayerEffetAction: { toujours: VIDEO, nouveau: NOUVEAU },
    releverPlafondAction: { toujours: ["/reglages"], nouveau: SANS_VIDEO },
    changerFormatsFacecamAction: { toujours: VIDEO, nouveau: NOUVEAU },
    recevoirVideoFacecamAction: { toujours: ["/videos", "/"], nouveau: NOUVEAU },
    creerVersionDejaFilmeeAction: { toujours: [], reussite: ["/"], nouveau: SANS_VIDEO },
  };
  const ACTIONS = { ...facecam, ...formats, ...envoi } as unknown as Record<string, Action>;

  it("sont toutes couvertes par cet essai", () => {
    expect(Object.keys(ACTIONS).sort()).toEqual(Object.keys(ATTENDUS).sort());
  });

  it.each(Object.entries(ATTENDUS))("%s : après une réussite", async (nom, a) => {
    issue.courante = { ok: true, donnees: { videoId: "v1" } };
    await expect(ACTIONS[nom]("v1", "x")).resolves.toBe(issue.courante);
    expect(chemins).toEqual([...a.toujours, ...(a.reussite ?? []), ...a.nouveau]);
  });

  it.each(Object.entries(ATTENDUS))("%s : après un échec", async (nom, a) => {
    issue.courante = { ok: false, code: "ERREUR", message: "Échec." };
    await expect(ACTIONS[nom]("v1", "x")).resolves.toBe(issue.courante);
    expect(chemins).toEqual(a.toujours);
  });
});
