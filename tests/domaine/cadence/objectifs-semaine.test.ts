import { describe, expect, it } from "vitest";
import {
  CIBLES_OBJECTIF_SEMAINE,
  DUREE_TEST_LINKEDIN_SEMAINES,
  JOURS_SEMAINE,
  OBJECTIF_SEMAINE_AUCUN,
  OBJECTIFS_SEMAINE_DEFAUT,
  REGLAGES_CADENCE_DEFAUT,
  erreursObjectifSemaine,
  lireObjectifSemaine,
  modeleObjectifSemaine,
  normaliserReglagesCadence,
  objectifSemainePour,
  validerObjectifSemaine,
} from "@/domaine/cadence/reglages";

const TOUS_LES_JOURS = [...JOURS_SEMAINE];

describe("objectifs par semaine : valeurs de départ", () => {
  it("LinkedIn profil : 7 posts sur 7, dimanche inclus", () => {
    const o = OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.linkedinProfil];
    expect(o.minParSemaine).toBe(7);
    expect(o.maxParSemaine).toBe(7);
    expect(o.joursAutorises).toEqual(TOUS_LES_JOURS);
    expect(o.joursAutorises).toContain(0); // 0 = dimanche
    expect(o.storiesParJour).toBe(0);
  });

  it("LinkedIn page pro : 7 posts sur 7, dimanche inclus (décision E1, comme le profil)", () => {
    const o = OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.linkedinPage];
    expect([o.minParSemaine, o.maxParSemaine]).toEqual([7, 7]);
    expect(o.joursAutorises).toEqual(TOUS_LES_JOURS);
    expect(o.joursAutorises).toContain(0); // 0 = dimanche
  });

  it("Instagram : 4 à 5, avec une story par jour à part", () => {
    const o = OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.instagram];
    expect([o.minParSemaine, o.maxParSemaine]).toEqual([4, 5]);
    expect(o.storiesParJour).toBe(1);
  });

  it("Facebook : modèle de PAGE seulement, jamais de profil personnel", () => {
    const o = OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.facebookPage];
    expect([o.minParSemaine, o.maxParSemaine]).toEqual([3, 5]);
    expect(OBJECTIFS_SEMAINE_DEFAUT.facebook).toBeUndefined();
    expect(modeleObjectifSemaine("un-compte-sans-page", "facebook")).toBeUndefined();
  });

  it("C5 : aucune cible de cadence ne désigne un profil Facebook perso, la page pro reste", () => {
    const cibles = Object.values(CIBLES_OBJECTIF_SEMAINE);
    // Une seule cible Facebook, et c'est une page pro.
    expect(cibles.filter((c) => c.startsWith("facebook"))).toEqual(["facebook:page"]);
    expect(cibles.some((c) => c.endsWith(":profil") && c.startsWith("facebook"))).toBe(false);
    expect(OBJECTIFS_SEMAINE_DEFAUT["facebook:profil"]).toBeUndefined();
    // La page pro garde son objectif par défaut.
    expect(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.facebookPage]).toBeDefined();
  });

  it("Pinterest reprend la cadence actuelle : 4 épingles par jour, 210 minutes d'écart", () => {
    const o = OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.pinterest];
    expect([o.minParSemaine, o.maxParSemaine]).toEqual([28, 28]);
    expect(o.ecartMinHeures).toBe(3.5);
    expect(o.joursAutorises).toEqual(TOUS_LES_JOURS);
  });

  it("les valeurs par défaut sont toutes valides", () => {
    for (const o of Object.values(OBJECTIFS_SEMAINE_DEFAUT)) expect(validerObjectifSemaine(o)).toBe(true);
  });

  it("LinkedIn porte la plage du dimanche soir 18 h-20 h (décision E1)", () => {
    const profil = OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.linkedinProfil];
    const page = OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.linkedinPage];
    expect(profil.plageDimanche).toEqual({ debut: "18:00", fin: "20:00" });
    expect(page.plageDimanche).toEqual({ debut: "18:00", fin: "20:00" });
  });

  it("le test LinkedIn dure 4 semaines (constante exportée, aucune décision automatique)", () => {
    expect(DUREE_TEST_LINKEDIN_SEMAINES).toBe(4);
  });

  it("la date de début du test LinkedIn est déclarée mais pas décidée : null tant qu'il n'a pas commencé", () => {
    expect(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.linkedinProfil].dateDebutTest).toBeNull();
    expect(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.linkedinPage].dateDebutTest).toBeNull();
  });

  it("aucun autre réseau ne reçoit de plage du dimanche ni de date de test : valeur de départ inchangée", () => {
    for (const [cle, o] of Object.entries(OBJECTIFS_SEMAINE_DEFAUT)) {
      if (cle.startsWith("linkedin")) continue;
      expect(o.plageDimanche).toBeUndefined();
      expect(o.dateDebutTest).toBeUndefined();
    }
  });
});

describe("objectifs par semaine : validation", () => {
  const valide = { minParSemaine: 4, maxParSemaine: 5, joursAutorises: [1, 2, 3], ecartMinHeures: 3, storiesParJour: 1 };

  it("accepte un objectif correct", () => {
    expect(erreursObjectifSemaine(valide)).toEqual([]);
    expect(validerObjectifSemaine(valide)).toBe(true);
  });

  it("refuse min > max au lieu de le corriger", () => {
    expect(validerObjectifSemaine({ ...valide, minParSemaine: 6, maxParSemaine: 5 })).toBe(false);
    expect(lireObjectifSemaine({ ...valide, minParSemaine: 6, maxParSemaine: 5 })).toBeUndefined();
  });

  it("refuse les valeurs hors bornes", () => {
    for (const mauvais of [
      { ...valide, minParSemaine: -1 },
      { ...valide, maxParSemaine: 101 },
      { ...valide, ecartMinHeures: -1 },
      { ...valide, ecartMinHeures: 169 },
      { ...valide, storiesParJour: -1 },
      { ...valide, storiesParJour: 51 },
    ]) {
      expect(validerObjectifSemaine(mauvais)).toBe(false);
      expect(lireObjectifSemaine(mauvais)).toBeUndefined();
    }
  });

  it("refuse les nombres non entiers pour les posts et les stories (l'écart, lui, peut être décimal)", () => {
    expect(validerObjectifSemaine({ ...valide, minParSemaine: 4.5 })).toBe(false);
    expect(validerObjectifSemaine({ ...valide, maxParSemaine: 5.2 })).toBe(false);
    expect(validerObjectifSemaine({ ...valide, storiesParJour: 1.5 })).toBe(false);
    expect(validerObjectifSemaine({ ...valide, ecartMinHeures: 3.5 })).toBe(true);
  });

  it("refuse les jours hors 0-6, répétés, ou une liste vide avec un objectif non nul", () => {
    expect(validerObjectifSemaine({ ...valide, joursAutorises: [7] })).toBe(false);
    expect(validerObjectifSemaine({ ...valide, joursAutorises: [-1] })).toBe(false);
    expect(validerObjectifSemaine({ ...valide, joursAutorises: [1, 1] })).toBe(false);
    expect(validerObjectifSemaine({ ...valide, joursAutorises: [] })).toBe(false);
    expect(validerObjectifSemaine({ ...valide, joursAutorises: [], minParSemaine: 0, maxParSemaine: 0 })).toBe(true);
  });

  it("refuse une forme incomplète ou absurde", () => {
    for (const mauvais of [null, undefined, "7", [], {}, { ...valide, joursAutorises: undefined }, { ...valide, storiesParJour: undefined }]) {
      expect(validerObjectifSemaine(mauvais)).toBe(false);
    }
  });

  it("l'objectif neutre est valide (aucun jour, aucun post)", () => {
    expect(validerObjectifSemaine(OBJECTIF_SEMAINE_AUCUN)).toBe(true);
  });

  it("accepte une plage du dimanche lisible et une date de début de test, ou leur absence", () => {
    expect(erreursObjectifSemaine({ ...valide, plageDimanche: { debut: "18:00", fin: "20:00" }, dateDebutTest: "2026-12-06" })).toEqual([]);
    expect(validerObjectifSemaine({ ...valide, plageDimanche: { debut: "18:00", fin: "20:00" }, dateDebutTest: null })).toBe(true);
    expect(validerObjectifSemaine(valide)).toBe(true);
  });

  it("refuse une plage du dimanche illisible ou à l'envers, au lieu de la corriger", () => {
    for (const mauvaise of [{ debut: "20:00", fin: "18:00" }, { debut: "8h", fin: "20:00" }, { debut: "18:00" }, { debut: "18:00", fin: "20:00:00" }, "18:00-20:00", []]) {
      expect(validerObjectifSemaine({ ...valide, plageDimanche: mauvaise })).toBe(false);
      expect(lireObjectifSemaine({ ...valide, plageDimanche: mauvaise })).toBeUndefined();
    }
  });

  it("refuse une date de début de test qui n'est pas « AAAA-MM-JJ »", () => {
    expect(validerObjectifSemaine({ ...valide, dateDebutTest: "06/12/2026" })).toBe(false);
    expect(validerObjectifSemaine({ ...valide, dateDebutTest: "2026-12" })).toBe(false);
    expect(validerObjectifSemaine({ ...valide, dateDebutTest: undefined })).toBe(true);
  });
});

describe("objectifs par semaine : migration douce et repli", () => {
  it("un réglage existant sans objectifsSemaine reçoit le registre de départ", () => {
    const r = normaliserReglagesCadence({ reseaux: { linkedin: { quotaParJour: 1 } }, objectifs: { video: { quantite: 2, periode: "jour" } } });
    expect(r.objectifsSemaine).toEqual(REGLAGES_CADENCE_DEFAUT.objectifsSemaine);
    // L'ancienne lecture par réseau n'est pas cassée.
    expect(r.reseaux.linkedin.quotaParJour).toBe(1);
  });

  it("Pinterest reprend les anciennes valeurs réglées : quota par jour × 7 et écart converti", () => {
    const r = normaliserReglagesCadence({ reseaux: { pinterest: { quotaParJour: 2, ecartMinMinutes: 120 } } });
    expect(r.objectifsSemaine[CIBLES_OBJECTIF_SEMAINE.pinterest]).toEqual({
      minParSemaine: 14,
      maxParSemaine: 14,
      joursAutorises: TOUS_LES_JOURS,
      ecartMinHeures: 2,
      storiesParJour: 0,
    });
    expect(r.reseaux.pinterest.quotaParJour).toBe(2);
  });

  it("garde une entrée valide, rejette une entrée invalide sans toucher aux autres", () => {
    const personnalise = { minParSemaine: 2, maxParSemaine: 3, joursAutorises: [2, 4], ecartMinHeures: 5.5, storiesParJour: 2 };
    const r = normaliserReglagesCadence({
      objectifsSemaine: {
        "acc_1:li:profil": personnalise,
        "acc_2:fb:999": { minParSemaine: 9, maxParSemaine: 3, joursAutorises: [1], ecartMinHeures: 4, storiesParJour: 0 },
      },
    });
    expect(r.objectifsSemaine["acc_1:li:profil"]).toEqual(personnalise);
    expect(r.objectifsSemaine["acc_2:fb:999"]).toBeUndefined();
  });

  it("la plage du dimanche et la date de début de test d'un compte enregistré sont relues telles quelles", () => {
    const avecTest = { minParSemaine: 7, maxParSemaine: 7, joursAutorises: TOUS_LES_JOURS, ecartMinHeures: 4, storiesParJour: 0, plageDimanche: { debut: "18:00", fin: "20:00" }, dateDebutTest: "2026-12-06" };
    const r = normaliserReglagesCadence({ objectifsSemaine: { "acc_1:li:profil": avecTest } });
    expect(r.objectifsSemaine["acc_1:li:profil"]).toEqual(avecTest);
  });

  it("une plage du dimanche illisible fait rejeter TOUT l'objectif enregistré, qui retombe sur la valeur de départ", () => {
    const r = normaliserReglagesCadence({
      objectifsSemaine: { "acc_1:li:profil": { minParSemaine: 1, maxParSemaine: 1, joursAutorises: [1], ecartMinHeures: 1, storiesParJour: 0, plageDimanche: { debut: "20:00", fin: "18:00" } } },
    });
    expect(r.objectifsSemaine["acc_1:li:profil"]).toBeUndefined();
    expect(objectifSemainePour(r, "acc_1:li:profil")).toEqual(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.linkedinProfil]);
  });

  it("n'entasse pas les clés vides ou trop longues", () => {
    const r = normaliserReglagesCadence({ objectifsSemaine: { "": { minParSemaine: 1, maxParSemaine: 1, joursAutorises: [1], ecartMinHeures: 1, storiesParJour: 0 } } });
    expect(Object.keys(r.objectifsSemaine)).not.toContain("");
  });
});

describe("objectifs par semaine : lecture par cible", () => {
  it("résout les formes de cible du calendrier", () => {
    const r = REGLAGES_CADENCE_DEFAUT;
    expect(objectifSemainePour(r, "acc_1:li:profil")).toEqual(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.linkedinProfil]);
    expect(objectifSemainePour(r, "acc_1:li:123")).toEqual(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.linkedinPage]);
    expect(objectifSemainePour(r, "acc_1:fb:456")).toEqual(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.facebookPage]);
    expect(objectifSemainePour(r, "acc_1:pin:789")).toEqual(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.pinterest]);
  });

  it("un compte nu est résolu par le réseau déclaré (Instagram, TikTok, YouTube)", () => {
    const r = REGLAGES_CADENCE_DEFAUT;
    expect(objectifSemainePour(r, "acc_instagram", "instagram")).toEqual(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.instagram]);
    expect(objectifSemainePour(r, "acc_tiktok", "tiktok")).toEqual(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.tiktok]);
    expect(objectifSemainePour(r, "acc_youtube", "youtube")).toEqual(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.youtube]);
  });

  it("l'entrée exacte d'un compte réel l'emporte sur le modèle", () => {
    const personnalise = { minParSemaine: 1, maxParSemaine: 2, joursAutorises: [3], ecartMinHeures: 12, storiesParJour: 0 };
    const r = normaliserReglagesCadence({ objectifsSemaine: { "acc_1:li:profil": personnalise } });
    expect(objectifSemainePour(r, "acc_1:li:profil")).toEqual(personnalise);
    // Un autre profil n'est pas affecté.
    expect(objectifSemainePour(r, "acc_2:li:profil")).toEqual(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.linkedinProfil]);
  });

  it("Facebook et LinkedIn sans page/profil explicite ne retombent jamais sur un objectif personnel", () => {
    const r = REGLAGES_CADENCE_DEFAUT;
    expect(objectifSemainePour(r, "acc_1", "facebook")).toEqual(OBJECTIF_SEMAINE_AUCUN);
    expect(objectifSemainePour(r, "acc_1", "linkedin")).toEqual(OBJECTIF_SEMAINE_AUCUN);
  });

  it("C5 : une cible Facebook qui nomme un profil perso n'est jamais traitée comme une page", () => {
    const r = REGLAGES_CADENCE_DEFAUT;
    expect(modeleObjectifSemaine("acc_1:fb:profil")).toBeUndefined();
    expect(modeleObjectifSemaine("acc_1:fb:profil", "facebook")).toBeUndefined();
    expect(objectifSemainePour(r, "acc_1:fb:profil", "facebook")).toEqual(OBJECTIF_SEMAINE_AUCUN);
    // La page pro du même compte garde son objectif : la règle ne touche qu'au profil perso.
    expect(objectifSemainePour(r, "acc_1:fb:456", "facebook")).toEqual(OBJECTIFS_SEMAINE_DEFAUT[CIBLES_OBJECTIF_SEMAINE.facebookPage]);
  });

  it("les stories restent à part du quota de posts", () => {
    const instagram = objectifSemainePour(REGLAGES_CADENCE_DEFAUT, "acc_instagram", "instagram");
    expect(instagram.maxParSemaine).toBe(5);
    expect(instagram.storiesParJour).toBe(1);
  });
});
