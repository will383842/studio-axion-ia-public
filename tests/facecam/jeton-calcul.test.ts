/**
 * X-07b : un seul gros calcul à la fois. Conteneurs fabriqués, horloge injectée, aucun réseau.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DemandeFacecam, EtatTravailFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam/client";
import { creerFacecamHttp } from "@/fournisseurs/facecam/client";
import { fournisseurFacecam } from "@/fournisseurs/facecam";
import { brancherJeton, choisirSuivant, facecamAvecJeton, fileEnAttente, renduAvecJeton, type PorteJeton } from "@/fournisseurs/jeton";
import { creerServiceRenduHttp, ErreurRendu, suivreRendu } from "@/fournisseurs/rendu/client";
import { lireRenduGarde, type VeilleRendu } from "@/fournisseurs/rendu/garde";
import type { DemandeRendu, EtatRendu, ServiceRendu } from "@/fournisseurs/types";
import { sansVeille, suiviSansEssai } from "@/moteurs/montage-facecam/reprise";
import { tempsParEtape } from "@/moteurs/montage-facecam/temps-calcul";

vi.mock("server-only", () => ({}));

const MIN = 60_000;

/** Bail et horloge fabriqués. */
function porte(options: { actif?: boolean } = {}) {
  const etat = { t: 1_000_000, actif: options.actif ?? true, bail: null as null | { titulaire: string; expire: number }, panne: false };
  const p: PorteJeton = {
    actif: async () => etat.actif,
    async prendre(titulaire) {
      if (etat.panne) throw new Error("base muette");
      if (etat.bail && etat.bail.titulaire !== titulaire && etat.bail.expire > etat.t) return false;
      etat.bail = { titulaire, expire: etat.t + 15 * MIN };
      return true;
    },
    async rendre(titulaire) {
      if (etat.bail?.titulaire === titulaire) etat.bail = null;
    },
    maintenant: () => etat.t,
  };
  return { etat, p };
}

/** studio-aligneur fabriqué : chaque soumission calcule jusqu'à `finir`. */
function aligneur() {
  const travaux = new Map<string, EtatTravailFacecam>();
  const appels: { verbe: string; route: string; id: string; demande?: DemandeFacecam }[] = [];
  const f: FournisseurFacecam = {
    id: "studio-aligneur",
    mode: "reel",
    async soumettre<R extends RouteFacecam>(route: R, demande: DemandeFacecam) {
      appels.push({ verbe: "soumettre", route, id: demande.idTravail, demande });
      travaux.set(demande.idTravail, { statut: "en_cours", progression: 0 });
      return { statut: "en_file" } as EtatTravailFacecam<R>;
    },
    async suivre<R extends RouteFacecam>(route: R, id: string) {
      appels.push({ verbe: "suivre", route, id });
      return (travaux.get(id) ?? { statut: "echec", erreur: { code: "fichier-inaccessible", reessayable: true, message: "inconnu", travailInconnu: true } }) as EtatTravailFacecam<R>;
    },
    async annuler(route, id) {
      appels.push({ verbe: "annuler", route, id });
      travaux.delete(id);
    },
  };
  const finir = (id: string) => travaux.set(id, { statut: "termine", resultat: { fichierCle: `cle-${id}` } });
  const rater = (id: string) => travaux.set(id, { statut: "echec", erreur: { code: "inconnu", reessayable: true, message: "raté" } });
  const enCours = () => [...travaux].filter(([, e]) => e.statut === "en_cours").map(([id]) => id);
  const soumis = () => appels.filter((a) => a.verbe === "soumettre").map((a) => a.id);
  return { f, appels, travaux, finir, rater, enCours, soumis };
}

/** studio-rendu fabriqué. */
function rendu() {
  const travaux = new Map<string, EtatRendu>();
  const appels: string[] = [];
  const s: ServiceRendu = {
    async soumettre(d) {
      appels.push(`soumettre ${d.idRendu}`);
      travaux.set(d.idRendu, { statut: "en_cours", progression: 0 });
      return { idRendu: d.idRendu };
    },
    async etat(id) {
      appels.push(`etat ${id}`);
      return travaux.get(id) ?? { statut: "inconnu" };
    },
  };
  const finir = (id: string) => travaux.set(id, { statut: "termine", sortieCle: `cle-${id}` });
  const enCours = () => [...travaux].filter(([, e]) => e.statut === "en_cours").map(([id]) => id);
  return { s, appels, travaux, finir, enCours };
}

const demande = (idTravail: string, etape?: string): DemandeFacecam => ({ idTravail, source: "https://simulation.invalid/s", ...(etape ? { parametres: { etape } } : {}) });
const demandeRendu = (idRendu: string, file: "courte" | "longue" = "longue"): DemandeRendu => ({ idRendu, operation: "composition", file, entrees: {}, sortie: { urlDepot: "https://simulation.invalid/d", cle: "c" }, parametres: {} });

afterEach(() => {
  brancherJeton(null);
  vi.restoreAllMocks();
});

describe("choisirSuivant", () => {
  const e = (id: string, rang: 0 | 1 | 2, depuis: number, vuLe = 100 * MIN) => ({ id, rang, depuis, vuLe });

  it("le rang le plus court d'abord, puis le plus ancien : la retouche passe devant la nouvelle vidéo", () => {
    const file = [e("nouvelle", 2, 99 * MIN), e("passe", 1, 99.5 * MIN), e("retouche-2", 0, 99.8 * MIN), e("retouche-1", 0, 99.7 * MIN)];
    const ordre: string[] = [];
    let reste = file;
    for (let i = 0; i < 4; i++) {
      const id = choisirSuivant(reste, 100 * MIN)!;
      ordre.push(id);
      reste = reste.filter((x) => x.id !== id);
    }
    expect(ordre).toEqual(["retouche-1", "retouche-2", "passe", "nouvelle"]);
  });

  it("au-delà d'une heure, l'ancienneté passe avant le rang", () => {
    expect(choisirSuivant([e("court", 0, 99 * MIN), e("vieux", 2, 39 * MIN)], 100 * MIN)).toBe("vieux");
  });

  it("une entrée que personne n'a lue depuis 2 min ne compte plus", () => {
    expect(choisirSuivant([e("abandon", 0, 1, 97 * MIN), e("vivant", 2, 2)], 100 * MIN)).toBe("vivant");
    expect(choisirSuivant([], 0)).toBeNull();
  });
});

describe("aligneur sous jeton", () => {
  it("deux vidéos : jamais plus d'un calcul en cours, et tout finit", async () => {
    const { p } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    const ids: [RouteFacecam, string][] = [["transcrire", "v1-t"], ["visages", "v1-v"], ["transcrire", "v2-t"], ["visages", "v2-v"]];
    for (const [r, id] of ids) await f.soumettre(r, demande(id));
    expect(a.soumis()).toEqual(["v1-t"]);
    const finis = new Set<string>();
    for (let tour = 0; tour < 20 && finis.size < 4; tour++) {
      for (const [r, id] of ids) if (!finis.has(id) && (await f.suivre(r, id)).statut === "termine") finis.add(id);
      expect(a.enCours().length).toBeLessThanOrEqual(1);
      for (const id of a.enCours()) a.finir(id);
    }
    expect(finis.size).toBe(4);
  });

  it("en attente : le conteneur n'est pas appelé et l'état dit pourquoi", async () => {
    const { p } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    await f.soumettre("son", demande("un"));
    const r = await f.soumettre("transcrire", demande("deux"));
    expect(r).toEqual({ statut: "en_file", attente: { depuis: new Date(1_000_000).toISOString(), rang: 2, raison: "autre-calcul" } });
    expect(await f.suivre("transcrire", "deux")).toMatchObject({ statut: "en_file" });
    expect(a.appels.filter((x) => x.id === "deux")).toEqual([]);
  });

  it("le jeton est rendu : fin, échec, annulation, titulaire disparu", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    await f.soumettre("son", demande("fin"));
    a.finir("fin");
    await f.suivre("son", "fin");
    expect(etat.bail).toBeNull();
    await f.soumettre("son", demande("rate"));
    a.rater("rate");
    await f.suivre("son", "rate");
    expect(etat.bail).toBeNull();
    await f.soumettre("son", demande("annule"));
    await f.annuler!("son", "annule");
    expect(etat.bail).toBeNull();
    await f.soumettre("son", demande("perdu"));
    await f.soumettre("son", demande("suivant"));
    expect(a.soumis()).not.toContain("suivant");
    etat.t += 16 * MIN; // « perdu » n'est plus lu : le bail expire seul
    await f.suivre("son", "suivant");
    expect(a.soumis()).toContain("suivant");
  });

  it("annuler un travail en attente le retire de la file sans toucher au conteneur", async () => {
    const { p } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    await f.soumettre("son", demande("un"));
    await f.soumettre("son", demande("deux"));
    await f.annuler!("son", "deux");
    expect(fileEnAttente()).toEqual([]);
    expect(a.appels.filter((x) => x.id === "deux")).toEqual([]);
  });

  it("le bail est prolongé à chaque lecture", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const f = facecamAvecJeton(aligneur().f);
    await f.soumettre("son", demande("long"));
    etat.t += 10 * MIN;
    await f.suivre("son", "long");
    expect(etat.bail).toEqual({ titulaire: "long", expire: etat.t + 15 * MIN });
  });

  it("studio redémarré : file perdue, bail gardé, un seul calcul", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    await f.soumettre("son", demande("un"));
    await f.soumettre("son", demande("deux"));
    brancherJeton(null); // mémoire du processus effacée
    brancherJeton(p);
    expect(fileEnAttente()).toEqual([]);
    etat.t += 14 * MIN;
    await f.suivre("son", "un"); // le titulaire prolonge
    etat.t += 14 * MIN;
    const perdu = await f.suivre("son", "deux"); // 404 : la chaîne le resoumettra
    expect(perdu).toMatchObject({ statut: "echec", erreur: { travailInconnu: true } });
    await f.soumettre("son", demande("deux"));
    expect(a.enCours()).toEqual(["un"]);
    expect(etat.bail?.titulaire).toBe("un");
    a.finir("un");
    await f.suivre("son", "un");
    expect(etat.bail).toBeNull();
  });

  it("rangs : cadrage 0, passe 1, premières étapes 2 ; images et mesurer sans jeton", async () => {
    const { p } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    await f.soumettre("son", demande("tient"));
    const rang = async (r: RouteFacecam, id: string, etape?: string) => ((await f.soumettre(r, demande(id, etape))) as { attente?: { rang: number } }).attente?.rang;
    expect(await rang("image", "c", "cadrage")).toBe(0);
    expect(await rang("image", "p", "passe")).toBe(1);
    expect(await rang("image", "p2")).toBe(1);
    expect(await rang("segmenter", "s")).toBe(2);
    expect(await rang("image", "i", "images")).toBeUndefined();
    expect(await rang("image", "m", "mesurer")).toBeUndefined();
    expect(a.soumis()).toEqual(["tient", "i", "m"]);
  });

  it("jeton allumé : la mesure du calcul est demandée", async () => {
    const { p } = porte();
    brancherJeton(p);
    const a = aligneur();
    await facecamAvecJeton(a.f).soumettre("son", { ...demande("un"), parametres: { grain: 1 } });
    expect(a.appels[0].demande?.parametres).toEqual({ grain: 1, mesurerCalcul: true });
  });

  it("réglage éteint : les appels d'aujourd'hui, à l'identique", async () => {
    const { p, etat } = porte({ actif: false });
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    const d = demande("un");
    expect(await f.soumettre("son", d)).toEqual({ statut: "en_file" });
    await f.soumettre("son", demande("deux"));
    await f.suivre("son", "un");
    await f.annuler!("son", "deux");
    expect(a.appels.map((x) => `${x.verbe} ${x.id}`)).toEqual(["soumettre un", "soumettre deux", "suivre un", "annuler deux"]);
    expect(a.appels[0].demande).toBe(d);
    expect(etat.bail).toBeNull();
  });

  it("réglage éteint pendant une attente : le travail part au tour suivant, sans mesure", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    await f.soumettre("son", demande("un"));
    const d = demande("deux");
    await f.soumettre("son", d);
    etat.actif = false;
    await f.suivre("son", "deux");
    expect(a.appels.at(-1)?.demande).toBe(d);
    expect(fileEnAttente()).toEqual([]);
  });

  it("base muette : comportement d'aujourd'hui et une ligne de journal", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    etat.panne = true;
    const journal = vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = aligneur();
    const d = demande("un");
    await facecamAvecJeton(a.f).soumettre("son", d);
    expect(a.appels[0].demande).toBe(d);
    expect(journal).toHaveBeenCalledTimes(1);
  });

  it("conteneur injoignable au moment de partir : le travail reste dans la file et le bail est rendu", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    let coupe = false;
    const f = facecamAvecJeton({ ...a.f, soumettre: async (r, d) => (coupe ? { statut: "echec", erreur: { code: "indisponible", reessayable: true, message: "muet", injoignable: true } } : a.f.soumettre(r, d)) });
    await f.soumettre("son", demande("un"));
    await f.soumettre("son", demande("deux"));
    a.finir("un");
    await f.suivre("son", "un");
    coupe = true;
    expect(await f.suivre("son", "deux")).toMatchObject({ statut: "echec", erreur: { injoignable: true } });
    expect(etat.bail).toBeNull();
    coupe = false;
    await f.suivre("son", "deux");
    expect(a.soumis()).toContain("deux");
  });

  /** Le conteneur prend la demande, mais sa réponse n'arrive jamais. */
  function sansReponse() {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    const muet = { actif: false };
    const bailALArret: (string | undefined)[] = [];
    const f = facecamAvecJeton({
      ...a.f,
      soumettre: async (r, d) => {
        const recu = await a.f.soumettre(r, d);
        return muet.actif ? { statut: "echec", erreur: { code: "indisponible", reessayable: true, message: "muet", injoignable: true } } : recu;
      },
      annuler: async (r, id) => {
        bailALArret.push(etat.bail?.titulaire);
        await a.f.annuler!(r, id);
      },
    });
    return { a, f, etat, muet, bailALArret };
  }

  it("envoi sans réponse : arrêt demandé avant de rendre le bail, jamais deux calculs", async () => {
    const { a, f, etat, muet, bailALArret } = sansReponse();
    muet.actif = true;
    await f.soumettre("son", demande("un"));
    expect(bailALArret).toEqual(["un"]);
    expect(etat.bail).toBeNull();
    muet.actif = false;
    await f.soumettre("son", demande("deux")); // « un » attend toujours, devant
    await f.suivre("son", "un");
    expect(a.enCours()).toEqual(["un"]);
    expect(etat.bail?.titulaire).toBe("un");
  });

  it("annuler un envoi resté sans réponse, même remis en attente : le conteneur est rappelé", async () => {
    const { a, f, etat, muet } = sansReponse();
    muet.actif = true;
    await f.soumettre("son", demande("un"));
    etat.bail = { titulaire: "autre", expire: etat.t + 15 * MIN };
    await f.soumettre("son", demande("un")); // « un » repasse en attente
    await f.annuler!("son", "un");
    expect(a.appels.filter((x) => x.verbe === "annuler" && x.id === "un")).toHaveLength(2);
    expect(fileEnAttente()).toEqual([]);
    expect(etat.bail?.titulaire).toBe("autre");
  });

  it("l'enveloppe ne s'applique qu'au client réel", () => {
    expect(fournisseurFacecam({ reel: true }, {}).mode).toBe("simulation");
    expect(fournisseurFacecam({ reel: true }, { STUDIO_ALIGNEUR_URL: "http://aligneur.invalid" }).id).toBe("studio-aligneur");
  });
});

describe("après relecture : jamais deux calculs", () => {
  const muetAligneur = { statut: "echec", erreur: { code: "indisponible", reessayable: true, message: "muet", injoignable: true } } as const;

  it("envoi sans réponse et arrêt non confirmé : le bail est gardé, le suivant attend", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    let muet = true;
    const f = facecamAvecJeton({
      ...a.f,
      soumettre: async (r, d) => {
        const recu = await a.f.soumettre(r, d);
        return muet ? muetAligneur : recu;
      },
      annuler: async () => false,
    });
    await f.soumettre("son", demande("un"));
    expect(etat.bail?.titulaire).toBe("un");
    muet = false;
    await f.soumettre("son", demande("deux"));
    expect(a.soumis()).toEqual(["un"]);
    await f.suivre("son", "un"); // « un » repart sous son identifiant, sans attendre son propre bail
    expect(a.soumis()).toEqual(["un", "un"]);
  });

  it("annuler un calcul parti, arrêt non confirmé : le bail est gardé", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton({ ...a.f, annuler: async () => false });
    await f.soumettre("son", demande("un"));
    expect(await f.annuler!("son", "un")).toBe(false);
    expect(etat.bail?.titulaire).toBe("un");
  });

  it("« Arrêter » pendant l'envoi : le conteneur est arrêté après sa réponse, puis le bail rendu", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    let repondre!: () => void;
    const reponse = new Promise<void>((r) => (repondre = r));
    const f = facecamAvecJeton({
      ...a.f,
      soumettre: async (r, d) => {
        await reponse;
        return a.f.soumettre(r, d);
      },
    });
    const envoi = f.soumettre("son", demande("un"));
    await new Promise((r) => setTimeout(r, 0));
    await f.annuler!("son", "un");
    expect(a.appels).toEqual([]);
    expect(etat.bail?.titulaire).toBe("un");
    repondre();
    await envoi;
    expect(a.appels.map((x) => x.verbe)).toEqual(["soumettre", "annuler"]);
    expect(a.enCours()).toEqual([]);
    expect(etat.bail).toBeNull();
    expect(fileEnAttente()).toEqual([]);
  });

  it("« Arrêter » pendant la prise du jeton : rien ne part", async () => {
    const { p, etat } = porte();
    let accorder!: () => void;
    const accord = new Promise<void>((r) => (accorder = r));
    brancherJeton({ ...p, prendre: async (id) => (await accord, p.prendre(id)) });
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    const envoi = f.soumettre("son", demande("un"));
    await new Promise((r) => setTimeout(r, 0));
    await f.annuler!("son", "un");
    accorder();
    await envoi;
    expect(a.soumis()).toEqual([]);
    expect(etat.bail).toBeNull();
  });

  it("« Arrêter » pendant l'envoi d'un calcul court ou d'une base muette : le conteneur est quand même rappelé", async () => {
    for (const [route, etape, panne] of [["image", "images", false], ["son", undefined, true]] as const) {
      const { p, etat } = porte();
      brancherJeton(null);
      brancherJeton(p);
      etat.panne = panne;
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const a = aligneur();
      let repondre!: () => void;
      const reponse = new Promise<void>((r) => (repondre = r));
      const f = facecamAvecJeton({
        ...a.f,
        soumettre: async (r, d) => {
          await a.f.soumettre(r, d);
          await reponse;
          return { statut: "en_file" };
        },
      });
      const envoi = f.soumettre(route, demande("un", etape));
      await new Promise((r) => setTimeout(r, 0));
      await f.annuler!(route, "un");
      repondre();
      await envoi;
      expect(a.enCours()).toEqual([]);
    }
  });

  it("client réel : l'arrêt n'est confirmé que si le conteneur n'a plus ce calcul", async () => {
    const essai = async (suppression: Response | "coupe", lecture: Response | "coupe") => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const f = creerFacecamHttp("http://aligneur.invalid", {
        fetch: (async (_: string, init?: RequestInit) => {
          const r = init?.method === "DELETE" ? suppression : lecture;
          if (r === "coupe") throw new Error("coupé");
          return r.clone();
        }) as unknown as typeof fetch,
      });
      return f.annuler!("son", "un");
    };
    const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status });
    const enCours = json({ statut: "en_cours", progression: 3 });
    expect(await essai(json({ annule: true }), "coupe")).toBe(true);
    expect(await essai("coupe", "coupe")).toBe(false);
    expect(await essai(json({ annule: false }), enCours)).toBe(false); // calcul en fil
    expect(await essai(json({ annule: false }), json({}, 404))).toBe(true); // absent
    expect(await essai(json({}, 404), enCours)).toBe(false); // ancien conteneur
    expect(await essai(json({ annule: false }), "coupe")).toBe(false);
  });

  it("rendu accepté mais réponse perdue : le bail est gardé", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const r = rendu();
    const a = aligneur();
    const perdu = { code: "indisponible", reessayable: true, message: "muet" } as const;
    let muet = true;
    const s = renduAvecJeton({
      ...r.s,
      soumettre: async (d) => {
        await r.s.soumettre(d);
        if (muet) throw new ErreurRendu(perdu);
        return { idRendu: d.idRendu };
      },
    });
    await expect(s.soumettre(demandeRendu("montage"))).rejects.toThrow();
    expect(etat.bail?.titulaire).toBe("montage");
    await facecamAvecJeton(a.f).soumettre("son", demande("son"));
    expect(a.soumis()).toEqual([]);
    muet = false;
    expect(await s.etat("montage")).toMatchObject({ statut: "en_cours" });
    r.finir("montage");
    await s.etat("montage");
    expect(etat.bail).toBeNull();
  });

  it("arrêt non confirmé : redemandé et bail prolongé au-delà de 15 min, jusqu'à confirmation", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    let confirme = false;
    let demandes = 0;
    const f = facecamAvecJeton({ ...a.f, annuler: async () => (demandes++, confirme) });
    await f.soumettre("son", demande("un"));
    await f.annuler!("son", "un");
    etat.t += 16 * MIN;
    await f.soumettre("son", demande("deux"));
    expect(demandes).toBe(2);
    expect(a.soumis()).toEqual(["un"]);
    expect(etat.bail).toEqual({ titulaire: "un", expire: etat.t + 15 * MIN });
    confirme = true;
    etat.t += MIN;
    await f.suivre("son", "deux");
    expect(a.soumis()).toEqual(["un", "deux"]);
    expect(etat.bail?.titulaire).toBe("deux");
  });

  it("arrêt jamais confirmé : le bail est rendu après 60 min", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton({ ...a.f, annuler: async () => false });
    await f.soumettre("son", demande("un"));
    await f.annuler!("son", "un");
    for (let i = 0; i < 59; i++) {
      etat.t += MIN;
      await f.soumettre("son", demande("deux"));
    }
    expect(a.soumis()).toEqual(["un"]);
    etat.t += MIN;
    await f.soumettre("son", demande("deux"));
    expect(a.soumis()).toEqual(["un", "deux"]);
  });

  it("rendu sorti de la file, service en panne : le bail n'est pas gardé indéfiniment", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    const r = rendu();
    let panne = true;
    const s = renduAvecJeton({
      ...r.s,
      soumettre: async (d) => {
        if (panne) throw new ErreurRendu({ code: "indisponible", reessayable: true, message: "muet" });
        return r.s.soumettre(d);
      },
    });
    await f.soumettre("son", demande("son"));
    await s.soumettre(demandeRendu("montage"));
    a.finir("son");
    await f.suivre("son", "son");
    await expect(s.etat("montage")).rejects.toThrow();
    await f.soumettre("transcrire", demande("suivant"));
    for (let i = 0; i < 15; i++) {
      etat.t += MIN;
      await expect(s.etat("montage")).rejects.toThrow();
      await f.suivre("transcrire", "suivant");
    }
    expect(a.soumis()).toContain("suivant");
    // Le rendu reste en file et part dès que le service revient.
    a.finir("suivant");
    await f.suivre("transcrire", "suivant");
    panne = false;
    expect(await s.etat("montage")).toEqual({ statut: "en_file", rang: 0 });
    expect(r.enCours()).toEqual(["montage"]);
  });

  it("travail renvoyé pendant que son arrêt est redemandé : l'envoi attend la réponse, un seul calcul", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    let repondre!: (confirme: boolean) => void;
    let premier = true;
    const f = facecamAvecJeton({
      ...a.f,
      annuler: async (_, id) => {
        if (premier) return (premier = false);
        // La suppression agit dès la demande, sa réponse arrive plus tard.
        a.travaux.delete(id);
        return new Promise<boolean>((r) => (repondre = r));
      },
    });
    await f.soumettre("son", demande("un"));
    await f.annuler!("son", "un");
    etat.t += MIN;
    const autre = f.soumettre("son", demande("deux"));
    await new Promise((r) => setTimeout(r, 0));
    const renvoi = f.soumettre("son", demande("un"));
    await new Promise((r) => setTimeout(r, 0));
    repondre(true);
    await Promise.all([autre, renvoi]);
    expect(a.enCours()).toHaveLength(1);
    expect(etat.bail?.titulaire).toBe(a.enCours()[0]);
  });

  it("second « Arrêter » puis renvoi : la réponse de l'ancien arrêt ne rend pas le bail du nouveau calcul", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    let repondre!: (confirme: boolean) => void;
    let demandes = 0;
    const f = facecamAvecJeton({ ...a.f, annuler: async () => (++demandes === 2 ? new Promise<boolean>((r) => (repondre = r)) : false) });
    await f.soumettre("son", demande("un"));
    await f.annuler!("son", "un");
    etat.t += MIN;
    const autre = f.soumettre("son", demande("deux"));
    await new Promise((r) => setTimeout(r, 0));
    await f.annuler!("son", "un");
    await f.soumettre("son", demande("un"));
    repondre(true);
    await autre;
    expect(a.soumis()).toEqual(["un", "un"]);
    expect(etat.bail?.titulaire).toBe("un");
  });

  it("renvoyé jeton illisible et accepté : l'ancien arrêt ne tue pas le nouveau calcul", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = aligneur();
    let demandes = 0;
    const f = facecamAvecJeton({ ...a.f, annuler: async (_, id) => ++demandes > 1 && a.travaux.delete(id) });
    await f.soumettre("son", demande("un"));
    await f.annuler!("son", "un");
    etat.panne = true;
    await f.soumettre("son", demande("un"));
    etat.panne = false;
    etat.t += MIN;
    await f.soumettre("son", demande("deux"));
    expect(demandes).toBe(1);
    expect(a.enCours()).toContain("un");
  });

  it("rendu muet : il reprend son tour 15 min plus tard, même si d'autres calculs arrivent toujours", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    const r = rendu();
    let panne = true;
    let essais = 0;
    const s = renduAvecJeton({
      ...r.s,
      soumettre: async (d) => {
        essais++;
        if (panne) throw new ErreurRendu({ code: "indisponible", reessayable: true, message: "muet" });
        return r.s.soumettre(d);
      },
    });
    const montage = () => s.etat("montage").catch(() => null);
    await f.soumettre("son", demande("c0"));
    await s.soumettre(demandeRendu("montage"));
    a.finir("c0");
    await f.suivre("son", "c0");
    // Un calcul toujours en attente derrière celui qui tourne, chaque minute.
    let n = 0;
    const minute = async () => {
      etat.t += MIN;
      await montage();
      for (const id of a.enCours()) {
        a.finir(id);
        await f.suivre("son", id);
      }
      await f.soumettre("son", demande(`c${++n}`));
      await f.soumettre("son", demande(`c${++n}`));
      for (const e of fileEnAttente()) if (e.id !== "montage") await f.suivre("son", e.id);
    };
    for (let i = 0; i < 20; i++) await minute();
    const avant = essais;
    for (let i = 0; i < 15; i++) await minute();
    // Un essai de plus dans le quart d'heure, qui ne garde pas le bail.
    expect(essais).toBe(avant + 1);
    expect(etat.bail?.titulaire).not.toBe("montage");
    panne = false;
    for (let i = 0; i < 16; i++) await minute();
    expect(r.appels).toContain("soumettre montage");
  });

  it("réglage éteint : un second envoi simultané n'est pas avalé", async () => {
    const { p } = porte({ actif: false });
    brancherJeton(p);
    const a = aligneur();
    let repondre!: () => void;
    const reponse = new Promise<void>((r) => (repondre = r));
    const f = facecamAvecJeton({ ...a.f, soumettre: async (r, d) => (await reponse, a.f.soumettre(r, d)) });
    const envois = [f.soumettre("son", demande("un")), f.soumettre("son", demande("un"))];
    await new Promise((r) => setTimeout(r, 0));
    repondre();
    await Promise.all(envois);
    expect(a.soumis()).toEqual(["un", "un"]);
  });

  it("un second branchement garde la file et ne remplace que la porte", async () => {
    const { p } = porte();
    brancherJeton(p);
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    await f.soumettre("son", demande("un"));
    await f.soumettre("son", demande("deux"));
    brancherJeton({ ...p });
    expect(fileEnAttente().map((e) => e.id)).toEqual(["deux"]);
  });
});

describe("rendu sous jeton", () => {
  it("un rendu long et une passe image : un seul part ; la miniature (file courte) part tout de suite", async () => {
    const { p } = porte();
    brancherJeton(p);
    const a = aligneur();
    const r = rendu();
    await facecamAvecJeton(a.f).soumettre("image", demande("passe", "passe"));
    const s = renduAvecJeton(r.s);
    expect(await s.soumettre(demandeRendu("montage"))).toEqual({ idRendu: "montage" });
    expect(await s.etat("montage")).toMatchObject({ statut: "en_file" });
    expect(r.appels).toEqual([]);
    await s.soumettre(demandeRendu("miniature", "courte"));
    expect(r.enCours()).toEqual(["miniature"]);
    a.finir("passe");
    await facecamAvecJeton(a.f).suivre("image", "passe");
    expect(await s.etat("montage")).toEqual({ statut: "en_file", rang: 0 });
    expect(r.enCours()).toContain("montage");
  });

  it("40 min d'attente : la garde ne compte aucune panne et aucun rendu n'est resoumis", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const r = rendu();
    const s = renduAvecJeton(r.s);
    await s.soumettre(demandeRendu("tient"));
    await s.soumettre(demandeRendu("attend"));
    let veille: VeilleRendu | undefined;
    for (let m = 0; m < 40; m++) {
      etat.t += MIN;
      await s.etat("tient");
      const lu = await lireRenduGarde(s, demandeRendu("attend"), veille, { delaiMs: 5 * MIN, maintenant: () => etat.t });
      expect(lu.etat.statut).toBe("en_file");
      expect(lu.sansNouvelle).toBeFalsy();
      veille = lu.veille;
    }
    expect(r.appels.filter((x) => x.includes("attend"))).toEqual([]);
  });

  it("fin du rendu : jeton rendu ; conteneur redémarré : resoumis sous le même identifiant", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const r = rendu();
    const s = renduAvecJeton(r.s);
    await s.soumettre(demandeRendu("un"));
    r.travaux.delete("un");
    expect(await suivreRendu(s, demandeRendu("un"))).toMatchObject({ resoumis: true });
    expect(r.enCours()).toEqual(["un"]);
    r.finir("un");
    await s.etat("un");
    expect(etat.bail).toBeNull();
  });

  it("refus au moment de partir : échec rendu à l'appelant, file libérée", async () => {
    const { p, etat } = porte();
    brancherJeton(p);
    const r = rendu();
    let refus = false;
    const erreur = { code: "refuse", reessayable: false, message: "refusé" };
    const s = renduAvecJeton({ ...r.s, soumettre: async (d) => (refus ? Promise.reject(Object.assign(new Error("refusé"), { erreur })) : r.s.soumettre(d)) });
    await s.soumettre(demandeRendu("un"));
    await s.soumettre(demandeRendu("deux"));
    r.finir("un");
    await s.etat("un");
    refus = true;
    expect(await s.etat("deux")).toEqual({ statut: "echec", erreur });
    expect(fileEnAttente()).toEqual([]);
    expect(etat.bail).toBeNull();
  });

  it("réglage éteint : les appels d'aujourd'hui", async () => {
    const { p } = porte({ actif: false });
    brancherJeton(p);
    const r = rendu();
    const s = renduAvecJeton(r.s);
    await s.soumettre(demandeRendu("a"));
    await s.soumettre(demandeRendu("b"));
    await s.etat("a");
    expect(r.appels).toEqual(["soumettre a", "soumettre b", "etat a"]);
  });

  it("le client HTTP reste utilisable derrière l'enveloppe, sans porte branchée", async () => {
    const appels: string[] = [];
    const s = renduAvecJeton(creerServiceRenduHttp("http://rendu.invalid", { fetch: (async (u: string) => (appels.push(u), new Response(JSON.stringify({ idRendu: "a" })))) as unknown as typeof fetch }));
    await s.soumettre(demandeRendu("a"));
    expect(appels).toEqual(["http://rendu.invalid/rendus"]);
  });
});

describe("etatJeton", () => {
  it("branche le bail réel et montre la file ; réglage absent = éteint", async () => {
    const { etatJeton } = await import("@/services/jeton-calcul");
    expect(await etatJeton()).toEqual({ occupe: false, enAttente: [] });
    const a = aligneur();
    const f = facecamAvecJeton(a.f);
    await f.soumettre("son", demande("un"));
    await f.soumettre("son", demande("deux"));
    expect(a.soumis()).toEqual(["un", "deux"]);
  });
});

describe("adresse périmée", () => {
  const perimee: EtatTravailFacecam = { statut: "echec", erreur: { code: "adresse_perimee", reessayable: true, message: "Adresse de dépôt périmée." } };
  const t = { id: "j-son", statut: "soumis" as const, essais: 1 };

  it("même identifiant, aucun essai consommé, 3 fois au plus", () => {
    expect(suiviSansEssai(t, perimee, 0)).toMatchObject({ id: "j-son", essais: 1, memeId: true, relances: 1, statut: "echec", erreur: { code: "adresse_perimee", reessayable: true } });
    expect(suiviSansEssai({ ...t, relances: 3 }, perimee, 0)).toBeNull();
  });

  it("le code du conteneur est lu tel quel", async () => {
    const { lireEtat } = await import("@/fournisseurs/facecam/client");
    expect(lireEtat({ statut: "echec", erreur: { code: "adresse_perimee", reessayable: true, message: "m" } })).toMatchObject({ erreur: { code: "adresse_perimee" } });
  });

  it("un travail qui n'attend plus perd la marque d'attente", () => {
    const avec = { ...t, attente: { depuis: "2027-01-01T00:00:00.000Z", rang: 2, raison: "autre-calcul" } };
    expect(sansVeille(avec)).toEqual(t);
  });
});

describe("tempsParEtape", () => {
  it("lit les durées mesurées ; un travail sans mesure est ignoré", () => {
    const travaux = {
      son: { id: "a", statut: "termine" as const, essais: 0, resultat: { fichierCle: "x", calcul: { dureeSec: 90, attenteSec: 30, picMo: null } } },
      passe: { id: "b", statut: "termine" as const, essais: 0, resultat: { calcul: { dureeSec: 600, attenteSec: 0, picMo: 4200 } } },
      visages: { id: "c", statut: "termine" as const, essais: 0, resultat: {} },
    };
    expect(tempsParEtape(travaux, 180)).toEqual([
      { etape: "son", calculSec: 90, attenteSec: 30, parMinuteDePrise: 30, picMo: null },
      { etape: "passe", calculSec: 600, attenteSec: 0, parMinuteDePrise: 200, picMo: 4200 },
    ]);
    expect(tempsParEtape(travaux, 0)[0].parMinuteDePrise).toBe(0);
  });
});

describe("chargement par les raccords du face caméra", () => {
  it("les raccords branchent la porte du jeton ; réglage éteint, aucun bail pris", async () => {
    for (const allume of [true, false]) {
      vi.resetModules();
      const prendreBail = vi.fn(async () => true);
      vi.doMock("@/donnees/memoire", async (original) => ({ ...(await original<object>()), prendreBail, rendreBail: async () => {} }));
      vi.doMock("@/services/reglages-facecam", () => ({ lireReglageFacecam: async (cle: string) => (cle === "rendu.jetonCommun" ? allume : false) }));
      await import("@/services/facecam-branchements");
      const jeton = await import("@/fournisseurs/jeton");
      const { f } = aligneur();
      await jeton.facecamAvecJeton(f).soumettre("son", { idTravail: "t-jeton", source: "https://exemple.invalide/s" } as DemandeFacecam);
      expect(prendreBail).toHaveBeenCalledTimes(allume ? 1 : 0);
      jeton.brancherJeton(null);
    }
  });
});
