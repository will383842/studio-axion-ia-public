/** Essai de la piste montée : choix de la voie, tableau et lecture des mesures. Sans ffmpeg, sans Docker. */
import { describe, expect, it } from "vitest";
import { schemaPlanFacecamAnimee } from "../../src/domaine/facecam-animee/plan";
import { argumentsConteneur, choisirVoie, commandePiste, ecartCouleurMax, memoireMaxEnMo, planEssai, tableauMarkdown } from "../../outils/banc-facecam/essai-piste.mjs";

type Voie = "directe" | "copie-h264" | "animation-transparente";
const mesure = (voie: Voie, autres: Record<string, unknown> = {}) => ({ voie, pages: 1 as const, tempsSec: 60, memoireMaxMo: 2400, tailleMo: 12, ecartCouleurMax: 2, reussi: true, ...autres });
const voie = (...mesures: ReturnType<typeof mesure>[]) => choisirVoie(mesures).voie;

describe("choisirVoie", () => {
  it("directe à 2 400 Mo : retenue", () => {
    expect(voie(mesure("directe"), mesure("copie-h264"))).toBe("directe");
  });

  it("directe à 2 600 Mo puis copie bonne : copie", () => {
    expect(voie(mesure("directe", { memoireMaxMo: 2600 }), mesure("copie-h264"))).toBe("copie-h264");
    expect(voie(mesure("directe", { memoireMaxMo: 2560 }), mesure("copie-h264"))).toBe("copie-h264");
  });

  it("directe ratée à 1 page et bonne à 2 pages : retenue", () => {
    expect(voie(mesure("directe", { reussi: false }), mesure("directe", { pages: 2 }), mesure("copie-h264"))).toBe("directe");
  });

  it("écart de couleur 4 : refusée ; 3 : permise", () => {
    expect(voie(mesure("directe", { ecartCouleurMax: 4 }), mesure("copie-h264", { ecartCouleurMax: 3 }))).toBe("copie-h264");
  });

  it("seule la transparente passe", () => {
    expect(voie(mesure("directe", { reussi: false }), mesure("copie-h264", { memoireMaxMo: 3000 }), mesure("animation-transparente"))).toBe("animation-transparente");
  });

  it("aucune : arrêt, avec sa raison", () => {
    const r = choisirVoie([mesure("directe", { reussi: false }), mesure("copie-h264", { ecartCouleurMax: 9 })]);
    expect(r.voie).toBe("arret");
    expect(r.raison).toContain("directe");
    expect(choisirVoie([]).voie).toBe("arret");
  });

  it("une valeur absente : mesure non réussie", () => {
    for (const cle of ["tempsSec", "memoireMaxMo", "tailleMo", "ecartCouleurMax", "reussi"]) {
      expect(voie(mesure("directe", { [cle]: undefined })), cle).toBe("arret");
    }
    expect(voie(mesure("directe", { ecartCouleurMax: null }))).toBe("arret");
  });
});

describe("tableauMarkdown", () => {
  it("une ligne par mesure, valeurs absentes en tiret, erreur sur une seule ligne", () => {
    const lignes = tableauMarkdown([mesure("directe"), mesure("copie-h264", { pages: 2, reussi: false, memoireMaxMo: undefined, erreur: "tué | mémoire\npleine" })]).split("\n");
    expect(lignes).toHaveLength(4);
    expect(lignes[0]).toBe("| Voie | Pages | Temps (s) | Mémoire max (Mo) | Taille (Mo) | Écart couleur (/255) | Réussi | Erreur |");
    expect(lignes[2]).toBe("| directe | 1 | 60 | 2400 | 12 | 2 | oui |  |");
    expect(lignes[3]).toBe("| copie-h264 | 2 | 60 | — | 12 | 2 | non | tué / mémoire pleine |");
  });
});

describe("lecture des mesures", () => {
  it("le pic de mémoire lu dans les relevés de docker stats, en Mo (1 024²), sans la limite", () => {
    expect(memoireMaxEnMo(["512MiB / 3GiB", "1.5GiB / 3GiB", "900MiB / 3GiB"])).toBe(1536);
    expect(memoireMaxEnMo(["", "-- / --", "0B / 0B"])).toBeUndefined();
  });

  it("l'écart de couleur est le plus grand sur les pastilles et les trois canaux ; illisible : absent", () => {
    expect(ecartCouleurMax([[10, 20, 30], [200, 200, 200]], [[11, 20, 28], [200, 195, 200]])).toBe(5);
    expect(ecartCouleurMax([[10, 20, 30]], [])).toBeUndefined();
    expect(ecartCouleurMax([], [])).toBeUndefined();
  });

  it("le conteneur de mesure est limité à 2 cœurs et 3 Go, sans réseau, le script monté en lecture seule", () => {
    const a = argumentsConteneur({ image: "studio-rendu:essai", nom: "essai-x", dossierOutils: "/depot/outils/banc-facecam", voie: "directe", pages: 2 }).join(" ");
    for (const morceau of ["--cpus 2", "--memory 3g", "--memory-swap 3g", "--network none", "/depot/outils/banc-facecam:/app/outils/banc-facecam:ro", "studio-rendu:essai", "--interne --voie directe --pages 2"]) {
      expect(a).toContain(morceau);
    }
  });
});

describe("ce qui est rendu", () => {
  it("le plan d'essai est un plan valide : une plaquette, aucun son", () => {
    const plan = schemaPlanFacecamAnimee.parse(planEssai("piste.mov"));
    expect(plan.elementsV4).toHaveLength(1);
    expect(plan.sons).toEqual([]);
    expect(plan.prise.src).toBe("piste.mov");
  });

  it("la piste a les caractéristiques de la piste montée de la classique", () => {
    const c = commandePiste("mire.mp4", "piste.mov").join(" ");
    for (const morceau of ["scale=1080:1920", "format=yuv420p10le", "color_primaries=bt709", "-crf 8", "-r 25", "-c:a pcm_s24le"]) expect(c).toContain(morceau);
  });
});
