/**
 * P-12B pièce A : service « tester la retouche » sur une prise (avant / après).
 *
 * Le service interroge la route `image` du conteneur `studio-aligneur` sous un identifiant STABLE dérivé de la prise :
 *  - travail inconnu → UNE soumission (30 images par seconde, sortie déposée sous `studio/<env>/essai-retouche/<id>.mp4`) ;
 *  - en file, en cours, injoignable → « en cours » (jamais de nouvelle soumission) ;
 *  - terminé → les DEUX adresses signées (prise d'origine, prise retouchée) et l'info HDR ;
 *  - autre échec, ou panne du service → « échec » en français simple, jamais une exception.
 * La prise d'origine n'est jamais écrite ni supprimée, aucun réglage n'est touché, la route `son` n'est jamais appelée.
 * Doubles seulement : 0 €, aucun réseau (le stockage et le fournisseur sont doublés par le test).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import type { DemandeFacecam, EtatTravailFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam";
import {
  DUREE_ADRESSE_ESSAI_SEC,
  MESSAGE_ESSAI_RETOUCHE_ECHEC,
  MESSAGE_ESSAI_RETOUCHE_PANNE,
  PREFIXE_ID_ESSAI_RETOUCHE,
  cleSortieEssaiRetouche,
  idTravailEssaiRetouche,
  suivreEssaiRetouche,
  type DependancesEssaiRetouche,
} from "@/services/essai-retouche-prise";

/** Stockage doublé : le service signe ses adresses via `resoudreFournisseur("stockage")` quand rien n'est injecté. */
const stockageFactice = vi.hoisted(() => ({ lectures: [] as { cle: string; secondes: number }[], depots: [] as { cle: string; secondes: number; mime?: string }[] }));
vi.mock("@/fournisseurs", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/fournisseurs")>();
  const stockage = {
    type: "stockage",
    id: "simulation",
    mode: "reel",
    urlLectureDuree: async (cle: string, secondes: number) => {
      stockageFactice.lectures.push({ cle, secondes });
      return `https://r2.exemple/lire/${cle}`;
    },
    urlDepotDuree: async (cle: string, secondes: number, mime?: string) => {
      stockageFactice.depots.push({ cle, secondes, mime });
      return `https://r2.exemple/deposer/${cle}?mime=${mime}`;
    },
  };
  return {
    ...orig,
    resoudreFournisseur: ((type: string, valeurEnBase?: string | null) => (type === "stockage" ? stockage : orig.resoudreFournisseur(type as never, valeurEnBase))) as typeof orig.resoudreFournisseur,
  };
});

const PRISE = "studio/dev/videos/v1/prise.mp4";
const AUTRE_PRISE = "studio/dev/videos/v2/prise.mp4";
const RETOUCHEE = "studio/dev/essai-retouche/sortie-du-conteneur.mp4";
const ENV: Record<string, string | undefined> = { NODE_ENV: "test" };
const lire = (cle: string) => `https://r2.exemple/lire/${cle}`;
const deposer = (cle: string, mime: string) => `https://r2.exemple/deposer/${cle}?mime=${mime}`;
const ID = idTravailEssaiRetouche(PRISE);
const CLE = cleSortieEssaiRetouche("dev", ID);

type EtatImage = EtatTravailFacecam<"image">;

/** Ce que le conteneur répond à un travail inconnu de lui (404 → à resoumettre sous le MÊME identifiant). */
const inconnu = (): EtatImage => ({ statut: "echec", erreur: { code: "fichier-inaccessible", reessayable: true, message: "Travail inconnu.", travailInconnu: true } });
const injoignable = (): EtatImage => ({ statut: "echec", erreur: { code: "indisponible", reessayable: true, message: "Le studio-aligneur ne répond pas.", injoignable: true } });
const refuse = (): EtatImage => ({ statut: "echec", erreur: { code: "refuse", reessayable: false, message: "Demande refusée (422)." } });
const termine = (resultat: { fichierCle: string; hdr?: boolean }): EtatImage => ({ statut: "termine", resultat });

interface Banc {
  facecam: FournisseurFacecam;
  suivis: { route: RouteFacecam; idTravail: string }[];
  soumissions: { route: RouteFacecam; demande: DemandeFacecam }[];
}

/** Double du fournisseur : il NOTE chaque appel (route, identifiant, demande) et rend les états prévus par le test. */
function banc(o: { suivre?: EtatImage[]; soumettre?: EtatImage[] } = {}): Banc {
  const suivis: Banc["suivis"] = [];
  const soumissions: Banc["soumissions"] = [];
  const aSuivre = [...(o.suivre ?? [])];
  const aSoumettre = [...(o.soumettre ?? [])];
  const suivant = (file: EtatImage[], quoi: string): EtatImage => {
    const e = file.shift();
    if (!e) throw new Error(`double : ${quoi} non prévu par le test`);
    return e;
  };
  const facecam = {
    id: "studio-aligneur",
    mode: "reel",
    async soumettre(route: RouteFacecam, demande: DemandeFacecam) {
      soumissions.push({ route, demande });
      return suivant(aSoumettre, "soumission");
    },
    async suivre(route: RouteFacecam, idTravail: string) {
      suivis.push({ route, idTravail });
      return suivant(aSuivre, "suivi");
    },
  } as unknown as FournisseurFacecam;
  return { facecam, suivis, soumissions };
}

/** Adresses signées doublées (aucun stockage réel) ; `env` par défaut : ni `prod`, donc clés en `dev`. */
function deps(b: Banc, extra: DependancesEssaiRetouche = {}): DependancesEssaiRetouche {
  return { facecam: b.facecam, signerLecture: async (cle) => lire(cle), signerDepot: async (cle, mime) => deposer(cle, mime), env: ENV, ...extra };
}

beforeEach(() => {
  stockageFactice.lectures.length = 0;
  stockageFactice.depots.length = 0;
});

describe("identifiant de travail : stable, dérivé de la prise", () => {
  it("préfixé, en caractères autorisés, même prise = même identifiant", () => {
    expect(ID.startsWith(PREFIXE_ID_ESSAI_RETOUCHE)).toBe(true);
    expect(ID).toMatch(/^essai-retouche-[A-Za-z0-9_-]+$/);
    expect(idTravailEssaiRetouche(PRISE)).toBe(ID);
    expect(idTravailEssaiRetouche(`${PRISE} `)).not.toBe(ID);
  });

  it("deux prises différentes = deux identifiants différents", () => {
    expect(idTravailEssaiRetouche(AUTRE_PRISE)).not.toBe(ID);
  });

  it("la clé de sortie est `studio/<env>/essai-retouche/<idTravail>.mp4`", () => {
    expect(CLE).toBe(`studio/dev/essai-retouche/${ID}.mp4`);
    expect(CLE).toMatch(/^studio\/dev\/essai-retouche\/essai-retouche-[A-Za-z0-9_-]+\.mp4$/);
    expect(cleSortieEssaiRetouche("prod", ID)).toBe(`studio/prod/essai-retouche/${ID}.mp4`);
  });
});

describe("travail inconnu : une seule soumission, à la bonne demande", () => {
  it("soumet la route `image` (30 im/s, sortie déposée) puis rend « en cours »", async () => {
    const b = banc({ suivre: [inconnu()], soumettre: [{ statut: "en_file" }] });
    expect(await suivreEssaiRetouche(PRISE, deps(b))).toEqual({ etat: "en_cours" });

    expect(b.suivis).toEqual([{ route: "image", idTravail: ID }]);
    expect(b.soumissions).toHaveLength(1);
    const { route, demande } = b.soumissions[0];
    expect(route).toBe("image");
    // Mot pour mot, comme la retouche de la chaîne : source signée, dépôt vidéo, même clé des deux côtés.
    expect(demande).toEqual({
      idTravail: ID,
      source: lire(PRISE),
      depots: { image: deposer(CLE, "video/mp4") },
      imagesParSec: 30,
      parametres: { cles: { image: CLE } },
    });
  });

  it("inconnu puis soumission en cours : « en cours », sans deuxième soumission", async () => {
    const b = banc({ suivre: [inconnu()], soumettre: [{ statut: "en_cours", progression: 0.4 }] });
    expect(await suivreEssaiRetouche(PRISE, deps(b))).toEqual({ etat: "en_cours" });
    expect(b.soumissions).toHaveLength(1);
  });

  it("inconnu puis soumission injoignable : « en cours » (le travail continue, on rappellera)", async () => {
    const b = banc({ suivre: [inconnu()], soumettre: [injoignable()] });
    expect(await suivreEssaiRetouche(PRISE, deps(b))).toEqual({ etat: "en_cours" });
    expect(b.soumissions).toHaveLength(1);
  });

  it("inconnu puis soumission terminée : « prêt » (deux adresses), sans nouvel appel de suivi", async () => {
    const b = banc({ suivre: [inconnu()], soumettre: [termine({ fichierCle: RETOUCHEE, hdr: true })] });
    expect(await suivreEssaiRetouche(PRISE, deps(b))).toEqual({ etat: "pret", avantUrl: lire(PRISE), apresUrl: lire(RETOUCHEE), hdr: true });
    expect(b.suivis).toHaveLength(1);
  });
});

describe("travail déjà lancé : aucune soumission", () => {
  it.each([["en_file"], ["en_cours"]] as const)("%s → « en cours », aucune soumission", async (statut) => {
    const b = banc({ suivre: [statut === "en_file" ? { statut } : { statut, progression: 0.2 }] });
    expect(await suivreEssaiRetouche(PRISE, deps(b))).toEqual({ etat: "en_cours" });
    expect(b.soumissions).toHaveLength(0);
    expect(b.suivis).toEqual([{ route: "image", idTravail: ID }]);
  });

  it("rappeler ne refait rien : même identifiant, et le travail n'est pas resoumis", async () => {
    const premier = banc({ suivre: [inconnu()], soumettre: [{ statut: "en_file" }] });
    await suivreEssaiRetouche(PRISE, deps(premier));
    const second = banc({ suivre: [{ statut: "en_cours", progression: 0.6 }] });
    expect(await suivreEssaiRetouche(PRISE, deps(second))).toEqual({ etat: "en_cours" });
    expect(second.soumissions).toHaveLength(0);
    expect(premier.suivis[0].idTravail).toBe(second.suivis[0].idTravail);
  });

  it("deux prises différentes : deux identifiants, deux travaux", async () => {
    const un = banc({ suivre: [{ statut: "en_file" }] });
    const deux = banc({ suivre: [{ statut: "en_file" }] });
    await suivreEssaiRetouche(PRISE, deps(un));
    await suivreEssaiRetouche(AUTRE_PRISE, deps(deux));
    expect(un.suivis[0].idTravail).toBe(ID);
    expect(deux.suivis[0].idTravail).toBe(idTravailEssaiRetouche(AUTRE_PRISE));
    expect(deux.suivis[0].idTravail).not.toBe(ID);
  });
});

describe("travail terminé : avant / après", () => {
  it("rend l'adresse de la prise ET celle de la prise retouchée, avec l'info HDR", async () => {
    const b = banc({ suivre: [termine({ fichierCle: RETOUCHEE, hdr: true })] });
    expect(await suivreEssaiRetouche(PRISE, deps(b))).toEqual({ etat: "pret", avantUrl: lire(PRISE), apresUrl: lire(RETOUCHEE), hdr: true });
    expect(b.soumissions).toHaveLength(0);
  });

  it("sans info HDR : `hdr` vaut faux", async () => {
    const b = banc({ suivre: [termine({ fichierCle: RETOUCHEE })] });
    expect(await suivreEssaiRetouche(PRISE, deps(b))).toEqual({ etat: "pret", avantUrl: lire(PRISE), apresUrl: lire(RETOUCHEE), hdr: false });
  });

  it("clé absente de la réponse : l'adresse de la sortie demandée sert d'après", async () => {
    const b = banc({ suivre: [termine({ fichierCle: "" })] });
    expect(await suivreEssaiRetouche(PRISE, deps(b))).toEqual({ etat: "pret", avantUrl: lire(PRISE), apresUrl: lire(CLE), hdr: false });
  });
});

describe("échec et injoignable", () => {
  it("échec définitif : « échec » avec une phrase en français simple, aucune soumission", async () => {
    const b = banc({ suivre: [refuse()] });
    expect(await suivreEssaiRetouche(PRISE, deps(b))).toEqual({ etat: "echec", message: MESSAGE_ESSAI_RETOUCHE_ECHEC });
    expect(b.soumissions).toHaveLength(0);
  });

  it("conteneur injoignable : « en cours » (ce n'est pas un échec du travail)", async () => {
    const b = banc({ suivre: [injoignable()] });
    expect(await suivreEssaiRetouche(PRISE, deps(b))).toEqual({ etat: "en_cours" });
    expect(b.soumissions).toHaveLength(0);
  });
});

describe("le service ne lève jamais", () => {
  it("adresse de lecture impossible : « échec » en français simple", async () => {
    const b = banc({ suivre: [termine({ fichierCle: RETOUCHEE })] });
    const r = await suivreEssaiRetouche(PRISE, deps(b, { signerLecture: async () => Promise.reject(new Error("stockage non relié")) }));
    expect(r).toEqual({ etat: "echec", message: MESSAGE_ESSAI_RETOUCHE_PANNE });
  });

  it("adresse de dépôt impossible : « échec », aucune exception", async () => {
    const b = banc({ suivre: [inconnu()] });
    const r = await suivreEssaiRetouche(PRISE, deps(b, { signerDepot: async () => Promise.reject(new Error("stockage non relié")) }));
    expect(r).toEqual({ etat: "echec", message: MESSAGE_ESSAI_RETOUCHE_PANNE });
    expect(b.soumissions).toHaveLength(0);
  });

  it("fournisseur qui lève : « échec », aucune exception", async () => {
    const facecam = {
      id: "studio-aligneur",
      mode: "reel",
      async suivre() {
        throw new Error("panne du conteneur");
      },
      async soumettre() {
        throw new Error("panne du conteneur");
      },
    } as unknown as FournisseurFacecam;
    expect(await suivreEssaiRetouche(PRISE, deps({ facecam, suivis: [], soumissions: [] }))).toEqual({ etat: "echec", message: MESSAGE_ESSAI_RETOUCHE_PANNE });
  });
});

describe("défauts : le stockage du studio, adresses de 6 h", () => {
  it("sans signataire injecté : lecture de la prise et dépôt de la sortie signés 6 h", async () => {
    const b = banc({ suivre: [inconnu()], soumettre: [{ statut: "en_file" }] });
    expect(await suivreEssaiRetouche(PRISE, { facecam: b.facecam, env: ENV })).toEqual({ etat: "en_cours" });
    expect(stockageFactice.lectures).toEqual([{ cle: PRISE, secondes: DUREE_ADRESSE_ESSAI_SEC }]);
    expect(stockageFactice.depots).toEqual([{ cle: CLE, secondes: DUREE_ADRESSE_ESSAI_SEC, mime: "video/mp4" }]);
    expect(DUREE_ADRESSE_ESSAI_SEC).toBe(6 * 3600);
  });

  it("terminé : les deux adresses viennent du stockage, la prise d'origine en LECTURE seulement", async () => {
    const b = banc({ suivre: [termine({ fichierCle: RETOUCHEE, hdr: true })] });
    expect(await suivreEssaiRetouche(PRISE, { facecam: b.facecam, env: ENV })).toEqual({ etat: "pret", avantUrl: lire(PRISE), apresUrl: lire(RETOUCHEE), hdr: true });
    expect(stockageFactice.lectures).toEqual([
      { cle: PRISE, secondes: DUREE_ADRESSE_ESSAI_SEC },
      { cle: RETOUCHEE, secondes: DUREE_ADRESSE_ESSAI_SEC },
    ]);
    expect(stockageFactice.depots).toEqual([]);
  });

  it("en production : la sortie est déposée sous `studio/prod/essai-retouche/…`", async () => {
    const b = banc({ suivre: [inconnu()], soumettre: [{ statut: "en_file" }] });
    expect(await suivreEssaiRetouche(PRISE, { facecam: b.facecam, signerLecture: async (cle) => lire(cle), signerDepot: async (cle, mime) => deposer(cle, mime), env: { NODE_ENV: "production" } })).toEqual({ etat: "en_cours" });
    expect(b.soumissions[0].demande.depots).toEqual({ image: deposer(cleSortieEssaiRetouche("prod", ID), "video/mp4") });
    expect(b.soumissions[0].demande.parametres).toEqual({ cles: { image: cleSortieEssaiRetouche("prod", ID) } });
  });
});

describe("la prise d'origine n'est jamais écrite, et seule la route `image` est appelée", () => {
  it("aucun dépôt, aucun appel de route autre que `image` (jamais `son`)", async () => {
    const b = banc({ suivre: [inconnu()], soumettre: [termine({ fichierCle: RETOUCHEE })] });
    await suivreEssaiRetouche(PRISE, deps(b));
    const routes = [...b.suivis.map((x) => x.route), ...b.soumissions.map((x) => x.route)];
    expect(routes).toEqual(["image", "image"]);
    // Le dépôt ne porte QUE la clé de sortie : la prise d'origine n'est jamais écrite.
    expect(Object.values(b.soumissions[0].demande.depots ?? {})).toEqual([deposer(CLE, "video/mp4")]);
    expect(JSON.stringify(b.soumissions[0].demande.depots)).not.toContain(PRISE);
  });
});

describe("reste éteint : aucun appelant, aucun réglage écrit", () => {
  const RACINE = join(process.cwd(), "src");
  const SERVICE = "src/services/essai-retouche-prise.ts";

  /** Tous les fichiers TypeScript de `src`, sauf les tests (un test n'est pas un appelant de la chaîne). */
  function fichiers(dossier: string): string[] {
    return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
      const chemin = join(dossier, e.name);
      if (e.isDirectory()) return fichiers(chemin);
      if (!/\.tsx?$/.test(e.name) || /\.test\.tsx?$/.test(e.name)) return [];
      return [chemin];
    });
  }

  it("aucun fichier de `src` n'importe le service", () => {
    const tous = fichiers(RACINE);
    // Le balayage voit bien le service : sans quoi cette garde ne prouverait rien.
    expect(tous.filter((f) => f.endsWith("services/essai-retouche-prise.ts"))).toHaveLength(1);
    expect(tous.length).toBeGreaterThan(200);
    // Exception P-12B pièce B : l'action de « Tester la retouche » est l'UNIQUE appelant prévu du service, déclenché par un clic.
    const ACTION_ESSAI_RETOUCHE = "app/(studio)/retouche-prise/essai/actions.ts";
    const cheminNormalise = (f: string) => f.split(sep).join("/");
    const fautifs = tous
      .filter((f) => !f.endsWith("services/essai-retouche-prise.ts"))
      .filter((f) => !cheminNormalise(f).endsWith(ACTION_ESSAI_RETOUCHE))
      .filter((f) => readFileSync(f, "utf8").includes("essai-retouche-prise"));
    expect(fautifs).toEqual([]);
  });

  it("le service n'appelle que la route `image` et n'écrit aucun réglage", () => {
    const source = readFileSync(join(process.cwd(), SERVICE), "utf8");
    expect(source).toContain('suivre("image"');
    expect(source).toContain('soumettre("image"');
    expect(source).not.toMatch(/(suivre|soumettre)\("(son|transcrire|visages|segmenter)"/);
    expect(source).not.toContain("ecrireParametre");
  });
});
