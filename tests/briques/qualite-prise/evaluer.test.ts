import { describe, expect, it } from "vitest";

import {
  CLES_CRITERES as TOUTES_LES_CLES,
  evaluerQualitePrise,
  type AvisQualitePrise,
  type CleCritere,
  type CritereQualite,
  type MesuresPrise,
} from "@/briques/qualite-prise";

function critere(avis: AvisQualitePrise, cle: CleCritere): CritereQualite {
  const trouve = avis.criteres.find((c) => c.cle === cle);
  if (!trouve) throw new Error(`critère absent : ${cle}`);
  return trouve;
}

function etat(avis: AvisQualitePrise, cle: CleCritere): string {
  return critere(avis, cle).etat;
}

function conseil(avis: AvisQualitePrise, cle: CleCritere): string | null {
  return critere(avis, cle).conseil;
}

function visage(centreX: number, centreY: number): MesuresPrise {
  return { visage: { centreX, centreY, largeur: 0.3 } };
}

/** Les neuf critères d'une vidéo finie : les trois suivants (B-14) ne servent qu'à la prise brute. */
const CLES_CRITERES: readonly CleCritere[] = [
  "luminosite", "bruit-visage", "couleur-peau", "sonie", "crete", "bruit-fond", "cadrage", "yeux", "hdr",
];

describe("carte de qualité de la prise", () => {
  it("les clés de la prise brute viennent à la fin", () => {
    expect(TOUTES_LES_CLES).toEqual([...CLES_CRITERES, "vent", "echo", "canal-muet"]);
  });

  it("rend les neuf critères « non-mesure » et aucun conseil pour une entrée vide", () => {
    const avis = evaluerQualitePrise({});
    expect(avis.criteres.map((c) => c.cle)).toEqual([...CLES_CRITERES]);
    expect(avis.criteres).toHaveLength(CLES_CRITERES.length);
    expect(avis.criteres.every((c) => c.etat === "non-mesure")).toBe(true);
    expect(avis.criteres.every((c) => c.conseil === null)).toBe(true);
    expect(avis.resume.length).toBeGreaterThan(0);
    expect(evaluerQualitePrise().criteres.every((c) => c.etat === "non-mesure")).toBe(true);
  });

  it("signale un visage trop sombre sous 0,28 et trop clair au-dessus de 0,82", () => {
    expect(etat(evaluerQualitePrise({ luminanceVisage: 0.27 }), "luminosite")).toBe("a-ameliorer");
    expect(conseil(evaluerQualitePrise({ luminanceVisage: 0.27 }), "luminosite")).toMatch(/trop sombre/);
    expect(etat(evaluerQualitePrise({ luminanceVisage: 0.29 }), "luminosite")).toBe("bon");
    expect(etat(evaluerQualitePrise({ luminanceVisage: 0.81 }), "luminosite")).toBe("bon");
    expect(etat(evaluerQualitePrise({ luminanceVisage: 0.83 }), "luminosite")).toBe("a-ameliorer");
    expect(conseil(evaluerQualitePrise({ luminanceVisage: 0.83 }), "luminosite")).toMatch(/trop clair/);
    // Bornes incluses dans la bonne zone.
    expect(etat(evaluerQualitePrise({ luminanceVisage: 0.28 }), "luminosite")).toBe("bon");
    expect(etat(evaluerQualitePrise({ luminanceVisage: 0.82 }), "luminosite")).toBe("bon");
  });

  it("demande plus de lumière quand le bruit du visage dépasse 0,06", () => {
    expect(etat(evaluerQualitePrise({ bruitVisage: 0.05 }), "bruit-visage")).toBe("bon");
    expect(etat(evaluerQualitePrise({ bruitVisage: 0.06 }), "bruit-visage")).toBe("bon");
    expect(etat(evaluerQualitePrise({ bruitVisage: 0.07 }), "bruit-visage")).toBe("a-ameliorer");
    expect(conseil(evaluerQualitePrise({ bruitVisage: 0.07 }), "bruit-visage")).not.toBeNull();
  });

  it("grade l'écart de couleur de peau à partir de 3 puis de 4", () => {
    expect(etat(evaluerQualitePrise({ ecartCouleurPeau: 2.9 }), "couleur-peau")).toBe("bon");
    expect(etat(evaluerQualitePrise({ ecartCouleurPeau: 3.1 }), "couleur-peau")).toBe("moyen");
    expect(etat(evaluerQualitePrise({ ecartCouleurPeau: 3.9 }), "couleur-peau")).toBe("moyen");
    expect(etat(evaluerQualitePrise({ ecartCouleurPeau: 4.1 }), "couleur-peau")).toBe("a-ameliorer");
  });

  it("inclut les bornes exactes 3 et 4 de l'écart de couleur de peau dans l'état dégradé", () => {
    // Borne 3 : incluse dans « moyen », pas dans « bon ».
    expect(etat(evaluerQualitePrise({ ecartCouleurPeau: 2.99 }), "couleur-peau")).toBe("bon");
    expect(etat(evaluerQualitePrise({ ecartCouleurPeau: 3 }), "couleur-peau")).toBe("moyen");
    expect(conseil(evaluerQualitePrise({ ecartCouleurPeau: 3 }), "couleur-peau")).toBe(
      "Gardez une seule source de lumière : la couleur de la peau reste alors plus stable.",
    );
    expect(etat(evaluerQualitePrise({ ecartCouleurPeau: 3.01 }), "couleur-peau")).toBe("moyen");
    // Borne 4 : incluse dans « a-ameliorer », pas dans « moyen ».
    expect(etat(evaluerQualitePrise({ ecartCouleurPeau: 3.99 }), "couleur-peau")).toBe("moyen");
    expect(etat(evaluerQualitePrise({ ecartCouleurPeau: 4 }), "couleur-peau")).toBe("a-ameliorer");
    expect(conseil(evaluerQualitePrise({ ecartCouleurPeau: 4 }), "couleur-peau")).toBe(
      "Évitez de mélanger une fenêtre et une lampe : la couleur de la peau change trop.",
    );
    expect(etat(evaluerQualitePrise({ ecartCouleurPeau: 4.01 }), "couleur-peau")).toBe("a-ameliorer");
  });

  it("place la sonie entre -16 et -13 LUFS et gradue les quatre autres seuils", () => {
    // Juste en dessous et au-dessus de -16.
    expect(etat(evaluerQualitePrise({ sonieLufs: -16.1 }), "sonie")).toBe("moyen");
    expect(etat(evaluerQualitePrise({ sonieLufs: -15.9 }), "sonie")).toBe("bon");
    // Juste en dessous et au-dessus de -13.
    expect(etat(evaluerQualitePrise({ sonieLufs: -13.1 }), "sonie")).toBe("bon");
    expect(etat(evaluerQualitePrise({ sonieLufs: -12.9 }), "sonie")).toBe("moyen");
    // Juste en dessous et au-dessus de -20.
    expect(etat(evaluerQualitePrise({ sonieLufs: -20.1 }), "sonie")).toBe("a-ameliorer");
    expect(etat(evaluerQualitePrise({ sonieLufs: -19.9 }), "sonie")).toBe("moyen");
    // Juste en dessous et au-dessus de -11.
    expect(etat(evaluerQualitePrise({ sonieLufs: -11.1 }), "sonie")).toBe("moyen");
    expect(etat(evaluerQualitePrise({ sonieLufs: -10.9 }), "sonie")).toBe("a-ameliorer");
    // Le conseil de sonie trop faible donne une distance concrète.
    expect(conseil(evaluerQualitePrise({ sonieLufs: -25 }), "sonie")).toContain("15-20 cm");
  });

  it("inclut les bornes exactes -20, -16, -13 et -11 LUFS dans leur zone", () => {
    // -16 et -13 : incluses dans la zone « bonne ».
    expect(etat(evaluerQualitePrise({ sonieLufs: -16 }), "sonie")).toBe("bon");
    expect(etat(evaluerQualitePrise({ sonieLufs: -13 }), "sonie")).toBe("bon");
    // -20 : incluse dans « moyen » (un peu faible), pas dans « a-ameliorer ».
    expect(etat(evaluerQualitePrise({ sonieLufs: -20 }), "sonie")).toBe("moyen");
    expect(conseil(evaluerQualitePrise({ sonieLufs: -20 }), "sonie")).toBe(
      "Rapprochez un peu le micro : le son reste un peu faible.",
    );
    // -11 : incluse dans « moyen » (un peu fort), pas dans « a-ameliorer ».
    expect(etat(evaluerQualitePrise({ sonieLufs: -11 }), "sonie")).toBe("moyen");
    expect(conseil(evaluerQualitePrise({ sonieLufs: -11 }), "sonie")).toBe(
      "Éloignez un peu le micro : le son est un peu fort.",
    );
  });

  it("rend le conseil exact de chacune des quatre zones de sonie dégradée", () => {
    expect(conseil(evaluerQualitePrise({ sonieLufs: -18 }), "sonie")).toBe(
      "Rapprochez un peu le micro : le son reste un peu faible.",
    );
    expect(conseil(evaluerQualitePrise({ sonieLufs: -12 }), "sonie")).toBe(
      "Éloignez un peu le micro : le son est un peu fort.",
    );
    expect(conseil(evaluerQualitePrise({ sonieLufs: -21 }), "sonie")).toBe(
      "Le son est trop faible : rapprochez le micro à 15-20 cm.",
    );
    expect(conseil(evaluerQualitePrise({ sonieLufs: -10 }), "sonie")).toBe(
      "Le son est trop fort : éloignez le micro ou baissez le niveau d'enregistrement.",
    );
  });

  it("signale une crête au-dessus de -1 dBTP", () => {
    expect(etat(evaluerQualitePrise({ cretedBTP: -1.1 }), "crete")).toBe("bon");
    expect(etat(evaluerQualitePrise({ cretedBTP: -1 }), "crete")).toBe("bon");
    expect(etat(evaluerQualitePrise({ cretedBTP: -0.9 }), "crete")).toBe("a-ameliorer");
  });

  it("signale un bruit de fond au-dessus de -50 dB", () => {
    expect(etat(evaluerQualitePrise({ bruitDeFondDb: -50.1 }), "bruit-fond")).toBe("bon");
    expect(etat(evaluerQualitePrise({ bruitDeFondDb: -50 }), "bruit-fond")).toBe("bon");
    expect(etat(evaluerQualitePrise({ bruitDeFondDb: -49.9 }), "bruit-fond")).toBe("a-ameliorer");
  });

  it("signale un visage décentré au-delà de 0,15 du centre", () => {
    expect(etat(evaluerQualitePrise(visage(0.34, 0.35)), "cadrage")).toBe("a-ameliorer");
    expect(etat(evaluerQualitePrise(visage(0.36, 0.35)), "cadrage")).toBe("bon");
    expect(etat(evaluerQualitePrise(visage(0.64, 0.35)), "cadrage")).toBe("bon");
    expect(etat(evaluerQualitePrise(visage(0.66, 0.35)), "cadrage")).toBe("a-ameliorer");
    // Bornes incluses : 0,35 et 0,65 restent bien centrées.
    expect(etat(evaluerQualitePrise(visage(0.35, 0.35)), "cadrage")).toBe("bon");
    expect(etat(evaluerQualitePrise(visage(0.65, 0.35)), "cadrage")).toBe("bon");
  });

  it("attend le visage entre 0,25 et 0,45 de haut, yeux dans le tiers supérieur", () => {
    expect(etat(evaluerQualitePrise(visage(0.5, 0.24)), "yeux")).toBe("a-ameliorer");
    expect(etat(evaluerQualitePrise(visage(0.5, 0.26)), "yeux")).toBe("bon");
    expect(etat(evaluerQualitePrise(visage(0.5, 0.44)), "yeux")).toBe("bon");
    expect(etat(evaluerQualitePrise(visage(0.5, 0.46)), "yeux")).toBe("a-ameliorer");
    // Bornes incluses.
    expect(etat(evaluerQualitePrise(visage(0.5, 0.25)), "yeux")).toBe("bon");
    expect(etat(evaluerQualitePrise(visage(0.5, 0.45)), "yeux")).toBe("bon");
  });

  it("conseille de désactiver le HDR sans jamais bloquer", () => {
    const avec = evaluerQualitePrise({ hdr: true });
    expect(etat(avec, "hdr")).toBe("a-ameliorer");
    expect(conseil(avec, "hdr")).toContain("HDR");
    expect(conseil(avec, "hdr")).toContain("SDR");
    const sans = evaluerQualitePrise({ hdr: false });
    expect(etat(sans, "hdr")).toBe("bon");
    expect(conseil(sans, "hdr")).toBeNull();
  });

  it("rend un avis utilisable, jamais un refus, même quand tout est à améliorer", () => {
    const avis = evaluerQualitePrise({
      luminanceVisage: 0.1,
      bruitVisage: 0.5,
      ecartCouleurPeau: 9,
      sonieLufs: -30,
      cretedBTP: 0,
      bruitDeFondDb: -30,
      visage: { centreX: 0.05, centreY: 0.9, largeur: 0.2 },
      hdr: true,
    });
    expect(avis.criteres.every((c) => c.etat === "a-ameliorer")).toBe(true);
    expect(avis.resume).toMatch(/utilisable/);
    expect(avis.resume).not.toMatch(/refus|bloqu|interdit/i);
    for (const c of avis.criteres) {
      expect(c.conseil).toBeTypeOf("string");
      expect((c.conseil ?? "").length).toBeLessThanOrEqual(120);
    }
  });

  it("vouvoie dans tous les conseils et ne tutoie jamais", () => {
    const avis = evaluerQualitePrise({
      luminanceVisage: 0.1,
      bruitVisage: 0.5,
      ecartCouleurPeau: 9,
      sonieLufs: -30,
      cretedBTP: 0,
      bruitDeFondDb: -30,
      visage: { centreX: 0.05, centreY: 0.9, largeur: 0.2 },
      hdr: true,
    });
    const textes = avis.criteres.flatMap((c) => (c.conseil ? [c.conseil] : []));
    expect(textes.length).toBeGreaterThan(0);
    for (const texte of textes) {
      expect(texte).not.toMatch(/\b(tu|ton|ta|tes|toi|te)\b/i);
    }
  });

  it("ne lève jamais pour NaN ou Infinity et marque alors chaque critère « non-mesure »", () => {
    const absurdes: MesuresPrise = {
      luminanceVisage: Number.NaN,
      bruitVisage: Number.POSITIVE_INFINITY,
      ecartCouleurPeau: Number.NEGATIVE_INFINITY,
      sonieLufs: Number.NaN,
      cretedBTP: Number.POSITIVE_INFINITY,
      bruitDeFondDb: Number.NEGATIVE_INFINITY,
      visage: { centreX: Number.NaN, centreY: Number.POSITIVE_INFINITY, largeur: Number.NaN },
      hdr: "oui" as unknown as boolean,
    };
    expect(() => evaluerQualitePrise(absurdes)).not.toThrow();
    const avis = evaluerQualitePrise(absurdes);
    expect(avis.criteres.every((c) => c.etat === "non-mesure")).toBe(true);
    expect(avis.criteres.every((c) => c.conseil === null)).toBe(true);
    expect(avis.resume.length).toBeGreaterThan(0);
  });

  it("ne lève pas pour null, undefined, 3, « x » ou [] et rend exactement l'avis « aucune mesure disponible »", () => {
    const attendu: AvisQualitePrise = {
      criteres: CLES_CRITERES.map((cle): CritereQualite => ({ cle, etat: "non-mesure", conseil: null })),
      resume: "Aucune mesure disponible : cet avis ne peut pas encore vous conseiller.",
    };
    for (const entree of [null, undefined, 3, "x", []]) {
      expect(() => evaluerQualitePrise(entree as unknown as MesuresPrise)).not.toThrow();
      const avis = evaluerQualitePrise(entree as unknown as MesuresPrise);
      // L'objet entier (résumé + neuf critères dans l'ordre) est comparé, pas seulement son type.
      expect(avis).toEqual(attendu);
      expect(avis.resume).toBe("Aucune mesure disponible : cet avis ne peut pas encore vous conseiller.");
      expect(avis.criteres).toHaveLength(CLES_CRITERES.length);
      expect(avis.criteres.every((c) => c.etat === "non-mesure" && c.conseil === null)).toBe(true);
    }
  });

  describe("conseils exacts, une seule mesure fournie à la fois", () => {
    it("fige le texte du visage trop sombre, et pas celui du visage trop clair", () => {
      const sombre = evaluerQualitePrise({ luminanceVisage: 0.27 });
      expect(sombre.criteres.filter((c) => c.conseil !== null)).toHaveLength(1);
      expect(conseil(sombre, "luminosite")).toBe(
        "Rapprochez-vous d'une fenêtre : le visage est trop sombre.",
      );
      // L'autre sens, mesuré seul, ne donne jamais ce conseil.
      const clair = evaluerQualitePrise({ luminanceVisage: 0.83 });
      expect(conseil(clair, "luminosite")).not.toBe(
        "Rapprochez-vous d'une fenêtre : le visage est trop sombre.",
      );
      expect(conseil(clair, "luminosite")).not.toContain("trop sombre");
    });

    it("fige le texte du visage trop clair, et pas celui du visage trop sombre", () => {
      const clair = evaluerQualitePrise({ luminanceVisage: 0.83 });
      expect(clair.criteres.filter((c) => c.conseil !== null)).toHaveLength(1);
      expect(conseil(clair, "luminosite")).toBe(
        "Éloignez-vous de la fenêtre ou baissez la lumière : le visage est trop clair.",
      );
      // L'autre sens, mesuré seul, ne donne jamais ce conseil.
      const sombre = evaluerQualitePrise({ luminanceVisage: 0.27 });
      expect(conseil(sombre, "luminosite")).not.toBe(
        "Éloignez-vous de la fenêtre ou baissez la lumière : le visage est trop clair.",
      );
      expect(conseil(sombre, "luminosite")).not.toContain("trop clair");
    });

    it("fige le texte des yeux trop hauts, et pas celui des yeux trop bas", () => {
      // centreX neutre (0,5) : le cadrage reste bon, un seul conseil est rendu.
      const haut = evaluerQualitePrise(visage(0.5, 0.24));
      expect(haut.criteres.filter((c) => c.conseil !== null)).toHaveLength(1);
      expect(conseil(haut, "yeux")).toBe(
        "Descendez un peu la caméra : le visage est trop haut dans le cadre.",
      );
      // L'autre sens, mesuré seul, ne donne jamais ce conseil.
      const bas = evaluerQualitePrise(visage(0.5, 0.46));
      expect(conseil(bas, "yeux")).not.toBe(
        "Descendez un peu la caméra : le visage est trop haut dans le cadre.",
      );
      expect(conseil(bas, "yeux")).not.toContain("trop haut");
    });

    it("fige le texte des yeux trop bas, et pas celui des yeux trop hauts", () => {
      // centreX neutre (0,5) : le cadrage reste bon, un seul conseil est rendu.
      const bas = evaluerQualitePrise(visage(0.5, 0.46));
      expect(bas.criteres.filter((c) => c.conseil !== null)).toHaveLength(1);
      expect(conseil(bas, "yeux")).toBe(
        "Montez la caméra à la hauteur des yeux : le visage est trop bas dans le cadre.",
      );
      // L'autre sens, mesuré seul, ne donne jamais ce conseil.
      const haut = evaluerQualitePrise(visage(0.5, 0.24));
      expect(conseil(haut, "yeux")).not.toBe(
        "Montez la caméra à la hauteur des yeux : le visage est trop bas dans le cadre.",
      );
      expect(conseil(haut, "yeux")).not.toContain("trop bas");
    });

    it("fige le texte de la crête trop forte, et aucun conseil à la borne -1 dBTP", () => {
      const forte = evaluerQualitePrise({ cretedBTP: -0.9 });
      expect(forte.criteres.filter((c) => c.conseil !== null)).toHaveLength(1);
      expect(conseil(forte, "crete")).toBe(
        "Baissez le niveau d'enregistrement : le son sature sur les pics.",
      );
      expect(conseil(evaluerQualitePrise({ cretedBTP: -1 }), "crete")).toBeNull();
    });

    it("fige le texte du bruit de fond, et aucun conseil à la borne -50 dB", () => {
      const bruyant = evaluerQualitePrise({ bruitDeFondDb: -49.9 });
      expect(bruyant.criteres.filter((c) => c.conseil !== null)).toHaveLength(1);
      expect(conseil(bruyant, "bruit-fond")).toBe(
        "Coupez la ventilation ou fermez la fenêtre : le bruit de fond s'entend.",
      );
      expect(conseil(evaluerQualitePrise({ bruitDeFondDb: -50 }), "bruit-fond")).toBeNull();
    });

    it("fige le texte du visage décentré, et aucun conseil quand il est centré", () => {
      const decale = evaluerQualitePrise(visage(0.34, 0.35));
      expect(decale.criteres.filter((c) => c.conseil !== null)).toHaveLength(1);
      expect(conseil(decale, "cadrage")).toBe(
        "Recentrez votre visage dans le cadre : il est décalé sur le côté.",
      );
      expect(conseil(evaluerQualitePrise(visage(0.5, 0.35)), "cadrage")).toBeNull();
    });

    it("fige le texte du bruit du visage, et aucun conseil à la borne 0,06", () => {
      const bruite = evaluerQualitePrise({ bruitVisage: 0.07 });
      expect(bruite.criteres.filter((c) => c.conseil !== null)).toHaveLength(1);
      expect(conseil(bruite, "bruit-visage")).toBe(
        "Éclairez mieux votre visage : la caméra produira moins de grain.",
      );
      expect(conseil(evaluerQualitePrise({ bruitVisage: 0.06 }), "bruit-visage")).toBeNull();
    });

    it("fige le texte du conseil HDR, et aucun conseil quand le HDR est désactivé", () => {
      const avec = evaluerQualitePrise({ hdr: true });
      expect(avec.criteres.filter((c) => c.conseil !== null)).toHaveLength(1);
      expect(conseil(avec, "hdr")).toBe("Désactivez le HDR du téléphone, filmez en SDR.");
      expect(conseil(evaluerQualitePrise({ hdr: false }), "hdr")).toBeNull();
    });
  });

  describe("résumé de l'avis", () => {
    it("dit « aucune mesure disponible » quand rien n'est mesuré", () => {
      const avis = evaluerQualitePrise({});
      expect(avis.resume).toBe("Aucune mesure disponible : cet avis ne peut pas encore vous conseiller.");
      expect(avis.criteres.map((c) => c.cle)).toEqual([...CLES_CRITERES]);
      expect(avis.criteres.every((c) => c.etat === "non-mesure" && c.conseil === null)).toBe(true);
    });

    it("annonce une prise « de bonne qualité » quand toutes les mesures sont bonnes", () => {
      const avis = evaluerQualitePrise({
        luminanceVisage: 0.5,
        bruitVisage: 0.03,
        ecartCouleurPeau: 1,
        sonieLufs: -14.5,
        cretedBTP: -6,
        bruitDeFondDb: -60,
        visage: { centreX: 0.5, centreY: 0.35, largeur: 0.3 },
        hdr: false,
      });
      expect(avis.criteres.every((c) => c.etat === "bon")).toBe(true);
      expect(avis.criteres.every((c) => c.conseil === null)).toBe(true);
      expect(avis.resume).toBe("Votre prise est de bonne qualité. Continuez ainsi !");
    });

    it("annonce aussi « bonne qualité » avec une seule mesure, si elle est bonne", () => {
      const avis = evaluerQualitePrise({ sonieLufs: -14 });
      expect(avis.criteres.filter((c) => c.etat === "bon")).toHaveLength(1);
      expect(avis.criteres.filter((c) => c.etat === "non-mesure")).toHaveLength(8);
      expect(avis.resume).toBe("Votre prise est de bonne qualité. Continuez ainsi !");
    });

    it("compte un seul point à améliorer au singulier", () => {
      const avis = evaluerQualitePrise({ luminanceVisage: 0.1 });
      expect(avis.criteres.filter((c) => c.etat === "a-ameliorer")).toHaveLength(1);
      expect(etat(avis, "luminosite")).toBe("a-ameliorer");
      expect(avis.resume).toBe("Votre prise reste utilisable : 1 point à améliorer pour la prochaine fois.");
    });

    it("compte plusieurs points à améliorer au pluriel", () => {
      const avis = evaluerQualitePrise({ luminanceVisage: 0.1, sonieLufs: -30 });
      expect(avis.criteres.filter((c) => c.etat === "a-ameliorer")).toHaveLength(2);
      expect(avis.resume).toBe("Votre prise reste utilisable : 2 points à améliorer pour la prochaine fois.");
    });

    it("annonce un point à peaufiner au singulier quand rien n'est à améliorer", () => {
      const avis = evaluerQualitePrise({ sonieLufs: -18 });
      expect(etat(avis, "sonie")).toBe("moyen");
      expect(avis.criteres.filter((c) => c.etat === "moyen")).toHaveLength(1);
      expect(avis.resume).toBe("Votre prise est utilisable : 1 point à peaufiner si vous le souhaitez.");
    });

    it("annonce plusieurs points à peaufiner au pluriel", () => {
      const avis = evaluerQualitePrise({ sonieLufs: -18, ecartCouleurPeau: 3.5 });
      expect(avis.criteres.filter((c) => c.etat === "moyen")).toHaveLength(2);
      expect(avis.resume).toBe("Votre prise est utilisable : 2 points à peaufiner si vous le souhaitez.");
    });

    it("privilégie le décompte des points à améliorer quand les deux états coexistent", () => {
      const avis = evaluerQualitePrise({ luminanceVisage: 0.1, sonieLufs: -18 });
      expect(avis.criteres.filter((c) => c.etat === "a-ameliorer")).toHaveLength(1);
      expect(avis.criteres.filter((c) => c.etat === "moyen")).toHaveLength(1);
      expect(avis.resume).toBe("Votre prise reste utilisable : 1 point à améliorer pour la prochaine fois.");
    });

    it("rend le résumé de repli « aucune mesure exploitable » si la lecture de l'entrée lève", () => {
      const piegee = {
        get visage(): never {
          throw new Error("boom");
        },
      } as unknown as MesuresPrise;
      const avis = evaluerQualitePrise(piegee);
      expect(avis.resume).toBe("Aucune mesure exploitable : cet avis ne peut pas encore vous conseiller.");
      expect(avis.criteres).toHaveLength(CLES_CRITERES.length);
      expect(avis.criteres.every((c) => c.etat === "non-mesure" && c.conseil === null)).toBe(true);
    });
  });
});
