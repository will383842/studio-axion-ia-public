/**
 * C-15b (partie hors `chaine.ts`) : la cadence du film décidée en un seul endroit, portée par l'export, par les autres
 * formats, par un format ajouté après coup et par les effets posés par le rythme. Tout est simulé.
 */
import { describe, expect, it } from "vitest";
import type { OutilsMontage } from "@/briques/composition/montage";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { CommandeFabrication, Travail } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import type { DemandeRendu } from "@/fournisseurs/types";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import { trouverFormat } from "@/formats";
import { cadenceDeLaReprise, cadenceEffective, commandeALaCadence } from "@/moteurs/montage-facecam/cadence";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { etatRepriseFormats } from "@/moteurs/montage-facecam/declinaisons";
import { preparerEffetsChaine } from "@/moteurs/montage-facecam/effets-chaine";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import { etatPourRetouche, repriseDeLaChaine, signatureMontage } from "@/moteurs/montage-facecam/retouche";

type Cadence = 25 | 30 | "comme-le-film";

const TEXTE = "Bonjour à tous. Aujourd'hui je vous parle de la formation. Beaucoup de dirigeants pensent que l'intelligence artificielle est réservée aux grands groupes. C'est faux.";

function commande(o: { cadence?: Cadence; ratios?: string[] } = {}): CommandeFabrication {
  return {
    videoId: "v-cad",
    formatId: "facecam",
    moteurId: "montage-facecam",
    ratios: o.ratios ?? ["9:16"],
    dureeCibleSec: 60,
    script: { blocs: [], texteComplet: TEXTE },
    distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: "prises/p1.mov", mime: "video/quicktime", dureeSec: 60, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false },
    styles: { lut: null, ...(o.cadence === undefined ? {} : { styleVerrouille: { ...STYLE_NEUTRE, sortie: { exportSoigne: false, cadence: o.cadence } } }) },
    entrees: {},
    reglages: {},
    plans: [],
    prononciations: [],
    sousTitres: { base: "simple", intensite: "equilibre" },
  } as unknown as CommandeFabrication;
}

const travail = (statut: "soumis" | "termine" | "echec", resultat?: Record<string, unknown>) => ({ id: "x", statut, essais: 0, ...(resultat ? { resultat } : {}) }) as unknown as NonNullable<EtatChaine["travaux"]["visages"]>;

describe("cadenceEffective", () => {
  it("style absent, 25 ou 30 : connue tout de suite", () => {
    expect(cadenceEffective(commande(), { travaux: {} })).toBe(25);
    expect(cadenceEffective(commande({ cadence: 25 }), { travaux: {} })).toBe(25);
    expect(cadenceEffective(commande({ cadence: 30 }), { travaux: {} })).toBe(30);
  });

  it("comme le film, analyse en cours : pas encore connue", () => {
    const c = commande({ cadence: "comme-le-film" });
    expect(cadenceEffective(c, { travaux: {} })).toBeNull();
    expect(cadenceEffective(c, { travaux: { visages: travail("soumis") } })).toBeNull();
  });

  it.each([
    [30, 30],
    [60, 30],
    [25, 25],
    [undefined, 25],
  ])("comme le film, analyse finie à %s : %s", (nominale, attendu) => {
    const visages = travail("termine", nominale === undefined ? {} : { cadenceNominale: nominale });
    expect(cadenceEffective(commande({ cadence: "comme-le-film" }), { travaux: { visages } })).toBe(attendu);
  });

  it("comme le film, analyse ratée : 25, rien n'attend", () => {
    expect(cadenceEffective(commande({ cadence: "comme-le-film" }), { travaux: { visages: travail("echec") } })).toBe(25);
  });

  it("une valeur déjà gardée dans l'état ne change plus en route", () => {
    expect(cadenceEffective(commande({ cadence: "comme-le-film" }), { travaux: {}, cadence: 30 })).toBe(30);
    expect(cadenceEffective(commande(), { travaux: {}, cadence: 30 })).toBe(30);
  });
});

describe("cadenceEffective, image déjà lancée sans cadence gardée", () => {
  const image = (imagesParSec?: number) => travail("termine", imagesParSec ? { parametresAppliques: { imagesParSec } } : {});

  it("passe faite à 25, style à 30 : 25", () => {
    expect(cadenceEffective(commande({ cadence: 30 }), { travaux: { passe: image(25) } })).toBe(25);
    expect(cadenceEffective(commande({ cadence: 30 }), { travaux: { passe: image() } })).toBe(25);
    const visages = travail("termine", { cadenceNominale: 30 });
    expect(cadenceEffective(commande({ cadence: "comme-le-film" }), { travaux: { visages, passe: image(25) } })).toBe(25);
  });

  it("passe faite à 30, style redevenu 25 : 30", () => {
    expect(cadenceEffective(commande({ cadence: 25 }), { travaux: { passe: image(30) } })).toBe(30);
  });

  it("passe coupée : le montage gardé décide", () => {
    expect(cadenceEffective(commande({ cadence: 30 }), { travaux: { cadrage: image(25) } })).toBe(25);
  });

  it("passe partie sans cadence gardée, en cours ou ratée : elle est à 25", () => {
    for (const statut of ["soumis", "echec"] as const) expect(cadenceEffective(commande({ cadence: 30 }), { travaux: { passe: travail(statut) } })).toBe(25);
  });
});

describe("commandeALaCadence", () => {
  it("à 25 : le même objet", () => {
    const c = commande();
    expect(commandeALaCadence(c, 25)).toBe(c);
  });

  it("à 30 : tout l'export du format est repris, seule la cadence change", () => {
    const c = commande();
    const export30 = commandeALaCadence(c, 30).profilRendu!.export;
    expect(export30).toEqual({ ...trouverFormat("facecam")!.export!, fps: 30 });
    expect(c.profilRendu).toBeUndefined();
  });

  it("à 30 : le profil figé dans la commande passe avant celui du format", () => {
    const fige = { fps: 25, debitMbpsMin: 18, audio: { codec: "aac" as const, kbps: 192, hz: 48000 } };
    const c = { ...commande(), profilRendu: { version: 3, lutId: "l", export: fige } } as CommandeFabrication;
    expect(commandeALaCadence(c, 30).profilRendu).toEqual({ version: 3, lutId: "l", export: { ...fige, fps: 30 } });
  });
});

describe("cadenceDeLaReprise", () => {
  const applique = (imagesParSec: number) => travail("termine", { parametresAppliques: { imagesParSec } });
  it("la passe d'abord, le montage ensuite, sinon 25", () => {
    expect(cadenceDeLaReprise({ passe: applique(30), cadrage: applique(25) })).toBe(30);
    expect(cadenceDeLaReprise({ passe: applique(25), cadrage: applique(30) })).toBe(25);
    expect(cadenceDeLaReprise({ passe: travail("echec"), cadrage: applique(30) })).toBe(30);
    expect(cadenceDeLaReprise({ cadrage: travail("termine", {}) })).toBe(25);
    expect(cadenceDeLaReprise({})).toBe(25);
  });
});

function outilsRendu(): OutilsMontage & { soumises: DemandeRendu[] } {
  let t = 0;
  const rendu = creerServiceRenduSimule(() => (t += 6_000));
  const soumises: DemandeRendu[] = [];
  return {
    soumises,
    rendu: () => ({ soumettre: async (d) => (soumises.push(d), rendu.soumettre(d)), etat: (id) => rendu.etat(id) }),
    recette: RECETTE_COMPOSITION_FACECAM,
    signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
    cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
  };
}

/** L'état laissé par l'ancienne chaîne : coupes posées à 25, ni plans ni image. */
async function coupesDejaPosees(): Promise<EtatChaine> {
  const facecam = creerFacecamSimule();
  let etat = etatChaineInitial();
  for (let i = 0; i < 40 && !etat.coupes; i++) etat = await avancerChaine(etat, commande(), { travailId: "t", versionId: "ver" }, { facecam });
  delete etat.travaux.passe;
  delete etat.travaux.cadrage;
  delete etat.plans;
  delete etat.declinaisons;
  return etat;
}

/** Les autres formats seuls, avec la cadence que `chaine.ts` gardera dans l'état. */
async function autresFormats(cadence?: 30, style?: Cadence) {
  const facecam = creerFacecamSimule();
  const outils = outilsRendu();
  const c = commande({ ratios: ["9:16", "4:5", "1:1", "16:9"], cadence: style });
  const deps: DependancesChaine = { facecam, habillage: outils };
  // Style à 30 sans cadence gardée : un état EN COURS, dont les coupes ont été posées avant (un état neuf la déciderait).
  let etat: EtatChaine = style ? await coupesDejaPosees() : { ...etatChaineInitial(), ...(cadence ? { cadence } : {}) };
  // L'état est relu depuis son texte à chaque tour, comme après un arrêt.
  for (let i = 0; i < 80 && !etat.fini && !etat.echec; i++) etat = JSON.parse(JSON.stringify(await avancerChaine(etat, c, { travailId: "t", versionId: "ver" }, deps))) as EtatChaine;
  expect(etat.fini).toBe(true);
  const cadrages = facecam.soumises.map((s) => s.demande.parametres!).filter((p) => p?.etape === "cadrage" && (p.sortie as { hauteur: number }).hauteur !== 1920);
  const compos = outils.soumises.map((d) => d.parametres as { mode?: string; ratio?: string; export?: Record<string, unknown> }).filter((p) => p.mode === "complet" && p.ratio !== "9:16");
  const passes = facecam.soumises.map((s) => s.demande.parametres!).filter((p) => p?.etape === "passe");
  return { etat, passes, cadrages, compos };
}

describe("autres formats", () => {
  it("à 30 : chaque cadrage porte `imagesParSec: 30` et chaque export sort à 30, au même débit", async () => {
    const a25 = await autresFormats();
    const a30 = await autresFormats(30);
    expect(a25.cadrages).toHaveLength(3);
    for (const p of a25.cadrages) expect(p).not.toHaveProperty("imagesParSec");
    expect(a30.cadrages.map((p) => p.imagesParSec)).toEqual([30, 30, 30]);
    expect(a25.compos.map((p) => p.export!.fps)).toEqual([25, 25, 25]);
    expect(a30.compos.map((p) => p.export)).toEqual(a25.compos.map((p) => ({ ...p.export, fps: 30 })));
  });
});

describe("état en cours créé sans `cadence`", () => {
  it("relu avec un style à 30 : il reste à 25 jusqu'au bout", async () => {
    const a = await autresFormats(undefined, 30);
    expect(a.etat).not.toHaveProperty("cadence");
    expect(a.cadrages).toHaveLength(3);
    for (const p of [...a.passes, ...a.cadrages]) expect(p).not.toHaveProperty("imagesParSec");
    expect(a.compos.map((p) => p.export!.fps)).toEqual([25, 25, 25]);
  });
});

describe("format ajouté après coup", () => {
  async function ajouterApres(imagesParSec?: number) {
    const facecam = creerFacecamSimule();
    const moteur = creerMoteurMontageFacecam({ chaine: () => ({ facecam }) });
    const c = commande();
    let t: Travail = await moteur.lancer(c, { travailId: "t-1", versionId: "ver-1", titre: "Essai" });
    let resultat;
    for (let i = 0; i < 40 && t.statut !== "termine"; i++) ({ travail: t, resultat } = await moteur.avancer(t, c, Date.now()));
    const projet = structuredClone(resultat!.projetMontage) as { repriseFormats: { travaux: Record<string, { resultat?: Record<string, unknown> }> } };
    if (imagesParSec) projet.repriseFormats.travaux.passe!.resultat = { ...projet.repriseFormats.travaux.passe!.resultat, parametresAppliques: { imagesParSec } };
    const avant = facecam.soumises.length;
    const cr = { ...c, ratios: ["16:9"] } as CommandeFabrication;
    let r: Travail = await moteur.reexporter({ commande: cr, contexte: { travailId: "t-2", versionId: "ver-1", titre: "Format" }, cible: { ratio: "16:9" }, parent: { versionId: "ver-1", projetMontage: projet as never, pistes: [] } });
    for (let i = 0; i < 20 && r.statut !== "termine" && r.statut !== "echec"; i++) ({ travail: r } = await moteur.avancer(r, cr, Date.now()));
    expect(r.statut).toBe("termine");
    return { projet, demandes: facecam.soumises.slice(avant).map((s) => s.demande.parametres!) };
  }

  it("vidéo à 30 : passe élargie et cadrage à 30", async () => {
    const { projet, demandes } = await ajouterApres(30);
    expect(etatRepriseFormats(projet as never, ["16:9"])!).toMatchObject({ cadence: 30 });
    expect(demandes.map((p) => [p.etape, p.imagesParSec])).toEqual([
      ["passe", 30],
      ["cadrage", 30],
    ]);
  });

  it("vidéo à 25 ou ancienne : rien de neuf, ni dans l'état ni dans les demandes", async () => {
    const { projet, demandes } = await ajouterApres();
    expect(etatRepriseFormats(projet as never, ["16:9"])).not.toHaveProperty("cadence");
    for (const p of demandes) expect(p).not.toHaveProperty("imagesParSec");
  });
});

describe("effets posés par le rythme", () => {
  const poses = [
    { effetId: "fin-logo-noir", debutMs: 2000, finMs: 4000, motIndex: 0 },
    { effetId: "feutre", debutMs: 6000, finMs: 8000, motIndex: 0 },
  ];
  const preparer = (imagesParSec?: 25 | 30) =>
    preparerEffetsChaine(
      { passages: [], poses: poses as never, mots: [{ mot: "essai", debutSec: 6, finSec: 7 }], gardes: [{ debutSec: 0, finSec: 20 }], dureeSourceSec: 20, dureeSec: 20, source: { largeur: 3840, hauteur: 2160 }, raccordsSec: [], pisteMonteeCle: "m.mov", prefixe: "p", ...(imagesParSec ? { imagesParSec } : {}) },
      outilsRendu(),
    );
  // Les identifiants comptent la première image : 2 s et 6 s, à la cadence de la vidéo.
  const ids = (r: Awaited<ReturnType<typeof preparer>>) => r.effets.map((x) => x.id);
  const fpsEnveloppe = (r: Awaited<ReturnType<typeof preparer>>) => (r.effets[0]!.demande.parametres as { proprietes: { fps: number } }).proprietes.fps;

  it("à 30 : enveloppe et feutre comptés à 30", async () => {
    const r = await preparer(30);
    expect(ids(r)).toEqual(["enveloppe-fin-logo-noir-60", "feutre-0-180"]);
    expect(fpsEnveloppe(r)).toBe(30);
  });

  it("à 25 ou sans cadence : demandes identiques à l'octet", async () => {
    const sans = await preparer();
    expect(ids(sans)).toEqual(["enveloppe-fin-logo-noir-50", "feutre-0-150"]);
    expect(fpsEnveloppe(sans)).toBe(25);
    expect(JSON.stringify(await preparer(25))).toBe(JSON.stringify(sans));
  });
});

// `chaine.ts` attend A-11c et C-11 : à écrire avec ses lignes.
it.todo("chaîne à 30 : la passe ET le cadrage du 9:16 portent `imagesParSec: 30` (deux demandes), coupes sur la grille à 30");

describe("la chaîne à la cadence de la vidéo (C-15b, lignes de `chaine.ts`)", () => {
  async function chaine(c: CommandeFabrication, o: { cadenceNominale?: number; depart?: EtatChaine; tours?: number } = {}) {
    const facecam = creerFacecamSimule();
    const ordre: { visagesFinis: boolean; coupes: boolean }[] = [];
    const deps: DependancesChaine = {
      maintenant: () => 0,
      facecam: {
        ...facecam,
        suivre: (async (route: Parameters<typeof facecam.suivre>[0], id: string) => {
          const r = await facecam.suivre(route, id);
          return route === "visages" && r.statut === "termine" && o.cadenceNominale ? { ...r, resultat: { ...(r.resultat as object), cadenceNominale: o.cadenceNominale } } : r;
        }) as typeof facecam.suivre,
      },
    };
    let etat = o.depart ?? etatChaineInitial();
    for (let i = 0; i < (o.tours ?? 40) && !etat.fini && !etat.echec; i++) {
      etat = JSON.parse(JSON.stringify(await avancerChaine(etat, c, { travailId: "t-1", versionId: "ver-1" }, deps))) as EtatChaine;
      ordre.push({ visagesFinis: etat.travaux.visages?.statut === "termine", coupes: !!etat.coupes });
    }
    const images = facecam.soumises.filter((s) => s.route === "image" && s.demande.parametres?.etape !== "images").map((s) => s.demande.parametres!);
    return { etat, images, ordre };
  }

  it("style à 30 : passe, cadrage et coupes à 30, cadence gardée dans l'état", async () => {
    const r = await chaine(commande({ cadence: 30 }));
    expect(r.images.map((p) => [p.etape, p.imagesParSec])).toEqual([["passe", 30], ["cadrage", 30]]);
    expect(r.etat.cadence).toBe(30);
    for (const g of r.etat.coupes!.gardes) for (const t of [g.debutSec, g.finSec]) expect(Math.abs(t * 30 - Math.round(t * 30))).toBeLessThan(0.05);
  });

  it("à 25, absent : rien n'est écrit ni demandé", async () => {
    const sans = await chaine(commande());
    const a25 = await chaine(commande({ cadence: 25 }));
    expect(a25.etat).toStrictEqual(sans.etat);
    expect(a25.images).toStrictEqual(sans.images);
    expect(JSON.stringify(sans.etat)).not.toContain('"cadence"');
    expect(JSON.stringify(sans.images)).not.toContain("imagesParSec");
  });

  it("comme le film : les coupes attendent l'analyse du visage, puis 30", async () => {
    const r = await chaine(commande({ cadence: "comme-le-film" }), { cadenceNominale: 30 });
    expect(r.ordre.filter((o) => o.coupes && !o.visagesFinis)).toEqual([]);
    expect(r.etat.cadence).toBe(30);
    expect(r.images.map((p) => p.imagesParSec)).toEqual([30, 30]);
  });

  it("un état en cours créé sans cadence, relu avec un style à 30, reste à 25", async () => {
    // L'ancienne chaîne : coupes posées à 25, image pas encore demandée.
    let tours = 1;
    const depart = (await chaine(commande(), { tours })).etat;
    while (!depart.coupes) Object.assign(depart, (await chaine(commande(), { tours: ++tours })).etat);
    delete depart.travaux.passe;
    delete depart.travaux.cadrage;
    delete depart.plans;
    const r = await chaine(commande({ cadence: 30 }), { depart });
    expect(r.etat).not.toHaveProperty("cadence");
    expect(JSON.stringify(r.images)).not.toContain("imagesParSec");
  });

  it("retouche : la cadence suit la reprise ; « image » refaite, elle est décidée de nouveau", async () => {
    const fait = (await chaine(commande({ cadence: 30 }))).etat;
    const reprise = repriseDeLaChaine(fait, signatureMontage({}, undefined), 30);
    expect(reprise.cadence).toBe(30);
    expect(etatPourRetouche(reprise, { entrees: {} }, new Set(["assemblage"]), []).cadence).toBe(30);
    const refait = etatPourRetouche(reprise, { entrees: {} }, new Set(["image", "plans"]), []);
    expect(refait).not.toHaveProperty("cadence");
    const r = await chaine(commande({ cadence: 25 }), { depart: refait });
    expect(r.etat).not.toHaveProperty("cadence");
    expect(r.etat).not.toHaveProperty("cadenceARevoir");
    expect(JSON.stringify(r.images)).not.toContain("imagesParSec");
    const vers30 = etatPourRetouche(repriseDeLaChaine((await chaine(commande())).etat, signatureMontage({}, undefined), 30), { entrees: {} }, new Set(["image", "plans"]), []);
    const s = await chaine(commande({ cadence: 30 }), { depart: vers30 });
    expect(s.etat.cadence).toBe(30);
    expect(s.images.map((p) => p.imagesParSec)).toEqual([30, 30]);
  });
});
