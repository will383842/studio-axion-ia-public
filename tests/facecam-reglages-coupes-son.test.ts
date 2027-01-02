/**
 * Bloc de réglages « coupes et son » : tout est éteint par défaut, la lecture ne lève jamais, et rien ne change dans la
 * vidéo tant qu'aucun champ n'est branché. Doubles de simulation : aucun réseau.
 */
import { describe, expect, it } from "vitest";
import { lireEntreesFacecam, type CoupeFacecam } from "@/domaine/facecam";
import { STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import { empreinte as empreinteCoupes } from "@/domaine/facecam-style/coupes";
import { empreinte as empreinteSon } from "@/domaine/facecam-style/son";
import type { CommandeFabrication, Travail } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import type { DependancesChaine } from "@/moteurs/montage-facecam/chaine";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { coupesActives } from "@/moteurs/montage-facecam/monteur/temps";
import { lireReglagesCoupesSon, REGLAGES_COUPES_SON_PAR_DEFAUT } from "@/moteurs/montage-facecam/reglages-coupes-son";
import { signatureMontage } from "@/moteurs/montage-facecam/retouche";

const DEFAUTS = {
  coupes: { aligneur: "actuel", miseEnTexte: "small", fauxPositifs: false, coupeAuCreux: false, rythmeCoupes: "actuel", reprisesAvecTexte: false, niveauxDeConfiance: false, reprisesClaude: false, reecoute: false, controleRaccords: false },
  son: { profilSon: "actuel", alertesSon: false },
} as const;

const avec = (coupes: Record<string, unknown>, son: Record<string, unknown> = {}) => ({ ...STYLE_NEUTRE, coupes: { ...STYLE_NEUTRE.coupes, ...coupes }, son: { ...STYLE_NEUTRE.son, ...son } }) as StyleVerrouille;

describe("défauts", () => {
  it("valent le comportement d'aujourd'hui, tout éteint", () => {
    expect(REGLAGES_COUPES_SON_PAR_DEFAUT).toStrictEqual(DEFAUTS);
    expect([...Object.values(REGLAGES_COUPES_SON_PAR_DEFAUT.coupes), ...Object.values(REGLAGES_COUPES_SON_PAR_DEFAUT.son)]).not.toContain(true);
    expect(STYLE_NEUTRE.coupes).toStrictEqual(DEFAUTS.coupes);
    expect(STYLE_NEUTRE.son).toStrictEqual(DEFAUTS.son);
  });
});

describe("lecture", () => {
  it("style absent, vide ou mal formé : les défauts", () => {
    for (const style of [undefined, {}, { coupes: null, son: "x" }, { coupes: 3, son: [] }]) {
      expect(lireReglagesCoupesSon(style as unknown as StyleVerrouille)).toStrictEqual(DEFAUTS);
    }
  });

  it("garde les valeurs permises", () => {
    const coupes = { aligneur: "libre", miseEnTexte: "small", fauxPositifs: true, coupeAuCreux: true, rythmeCoupes: "serre", reprisesAvecTexte: true, niveauxDeConfiance: true, reprisesClaude: true, reecoute: true, controleRaccords: true };
    const son = { profilSon: "clair", alertesSon: true };
    expect(lireReglagesCoupesSon(avec(coupes, son))).toStrictEqual({ coupes, son });
    for (const aligneur of ["actuel", "libre", "sans"]) expect(lireReglagesCoupesSon(avec({ aligneur })).coupes.aligneur).toBe(aligneur);
    for (const rythmeCoupes of ["actuel", "serre", "naturel", "pose"]) expect(lireReglagesCoupesSon(avec({ rythmeCoupes })).coupes.rythmeCoupes).toBe(rythmeCoupes);
    for (const profilSon of ["actuel", "clair", "naturel", "aucun"]) expect(lireReglagesCoupesSon(avec({}, { profilSon })).son.profilSon).toBe(profilSon);
  });

  it("valeur inconnue : le défaut de ce champ seulement, champ inconnu écarté", () => {
    const lu = lireReglagesCoupesSon(avec({ aligneur: "autre", rythmeCoupes: 2, fauxPositifs: "true", reecoute: true, inconnu: 1 }, { profilSon: "fort", alertesSon: 1 }));
    expect(lu).toStrictEqual({ coupes: { ...DEFAUTS.coupes, reecoute: true }, son: DEFAUTS.son });
  });

  it("modifier le résultat ne touche pas aux défauts", () => {
    const lu = lireReglagesCoupesSon(undefined);
    lu.coupes.reecoute = true;
    lu.son.alertesSon = true;
    expect(lireReglagesCoupesSon(undefined)).toStrictEqual(DEFAUTS);
  });
});

const DOUTE: CoupeFacecam = { id: "d1", type: "reprise", debutSec: 2, finSec: 3, libelle: "Passage douteux", niveau: "doute", raisons: ["pause courte"] };
const COUPE: CoupeFacecam = { id: "c1", type: "silence", debutSec: 5, finSec: 6 };

describe("coupes douteuses et niveaux", () => {
  const lire = (coupes: Record<string, unknown>) => lireEntreesFacecam({ facecam: { coupes } }).coupes;

  it("les doutes sont relus ; un élément mal formé est écarté", () => {
    const mauvais = [null, 3, { ...DOUTE, id: 4 }, { ...DOUTE, type: "autre" }, { ...DOUTE, debutSec: "2" }, { ...DOUTE, finSec: 1 }, { ...DOUTE, niveau: "peut-être" }, { ...DOUTE, raisons: "x" }, { ...DOUTE, raisons: [1] }, { ...DOUTE, libelle: 5 }];
    expect(lire({ doutes: [DOUTE, ...mauvais, COUPE] }).doutes).toStrictEqual([DOUTE, COUPE]);
    expect(lire({ doutes: [] }).doutes).toStrictEqual([]);
  });

  it("absents : la clé n'est pas écrite", () => {
    expect(lire({ auto: [COUPE] })).toStrictEqual({ auto: [COUPE], retablies: [] });
    expect(lire({ doutes: "x" })).toStrictEqual({ auto: [], retablies: [] });
  });

  it("niveau et raisons restent sur les coupes proposées", () => {
    expect(lire({ auto: [{ ...COUPE, niveau: "probable", raisons: ["a"] }] }).auto).toStrictEqual([{ ...COUPE, niveau: "probable", raisons: ["a"] }]);
  });

  it("un passage douteux n'est jamais retiré de la vidéo", () => {
    const facecam = lireEntreesFacecam({ facecam: { coupes: { auto: [COUPE], doutes: [DOUTE] } } });
    expect(coupesActives(facecam)).toStrictEqual([{ debutSec: 5, finSec: 6 }]);
    const entrees = (coupes: Record<string, unknown>) => ({ facecam: { coupes } });
    expect(signatureMontage(entrees({ auto: [COUPE], doutes: [DOUTE] }))).toStrictEqual(signatureMontage(entrees({ auto: [COUPE] })));
  });
});

describe("empreintes", () => {
  const autre = (v: unknown) => (typeof v === "boolean" ? !v : `${v}-autre`);

  it("chaque champ des coupes et du son change l'empreinte, sauf les alertes sur le son", () => {
    for (const champ of Object.keys(DEFAUTS.coupes)) {
      const s = avec({ [champ]: autre(DEFAUTS.coupes[champ as keyof typeof DEFAUTS.coupes]) });
      expect(empreinteCoupes(s.coupes), champ).not.toBe(empreinteCoupes(STYLE_NEUTRE.coupes));
    }
    expect(empreinteSon(avec({}, { profilSon: "clair" }).son)).not.toBe(empreinteSon(STYLE_NEUTRE.son));
    expect(empreinteSon(avec({}, { alertesSon: true }).son)).toBe(empreinteSon(STYLE_NEUTRE.son));
  });
});

/* ------------------------------------------------------------------ */
/* La chaîne ne lit encore aucun de ces champs                         */
/* ------------------------------------------------------------------ */

const TEXTE = "Bonjour à tous. Aujourd'hui je vous parle de la formation. Beaucoup de dirigeants pensent qu'elle est réservée aux grands groupes. C'est faux.";

function commande(style: StyleVerrouille | undefined): CommandeFabrication {
  return {
    videoId: "v-fc",
    formatId: "facecam",
    moteurId: "montage-facecam",
    ratios: ["9:16"],
    dureeCibleSec: 60,
    script: { blocs: [], texteComplet: TEXTE },
    distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: "studio/prod/rush/v-fc/prise-1.mov", mime: "video/quicktime", dureeSec: 60, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false },
    styles: { lut: null, ...(style ? { styleVerrouille: style } : {}) },
    entrees: { facecam: { passages: [] } },
    reglages: {},
    plans: [],
    prononciations: [],
    sousTitres: { base: "simple", intensite: "equilibre" },
  } as unknown as CommandeFabrication;
}

/** Les mots dits : une phrase commencée puis reprise, puis un long blanc avant la fin. */
function motsSimules() {
  const mots = TEXTE.split(/\s+/);
  const dits = [...mots.slice(0, 14), ...mots.slice(10)];
  return dits.map((mot, i) => {
    const debutSec = i * 0.4 + (i >= dits.length - 2 ? 5 : 0);
    return { mot, debutSec, finSec: debutSec + 0.35 };
  });
}

/** Fabrique la vidéo : ce qui a été demandé à l'aligneur, et les coupes de la version finie. */
async function fabriquer(c: CommandeFabrication) {
  const facecam = creerFacecamSimule();
  let t = 0;
  const rendu = creerServiceRenduSimule(() => (t += 6_000));
  const deps: DependancesChaine = {
    facecam: { ...facecam, mode: "reel", soumettre: (route, d) => facecam.soumettre(route, route === "transcrire" ? { ...d, parametres: { ...d.parametres, texte: TEXTE } } : d),
      // Le double rend des mots réguliers : on les remplace par des mots avec une reprise et un long blanc.
      suivre: async (route, id) => {
        const etat = await facecam.suivre(route, id);
        return route === "transcrire" && etat.statut === "termine" ? { ...etat, resultat: { ...etat.resultat, mots: motsSimules() } } : etat;
      },
    },
    habillage: {
      rendu: () => ({ soumettre: async (d) => rendu.soumettre(d), etat: (id) => rendu.etat(id) }),
      recette: RECETTE_COMPOSITION_FACECAM,
      signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, cle]) => [n, `https://r2.exemple/lire/${cle}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
      cle: (cmd, nom) => `facecam/${cmd.videoId}/${nom}`,
    },
    lireJsonGz: async (cle) => (cle.includes("transcription") ? { mots: motsSimules() } : null),
  };
  const moteur = creerMoteurMontageFacecam({ chaine: () => deps });
  let travail: Travail = await moteur.lancer(c, { travailId: "t-1", versionId: "ver-1", titre: "Essai", maintenant: 0 });
  let resultat;
  for (let i = 0; i < 80 && !resultat; i++) ({ travail, resultat } = await moteur.avancer(travail, c, 1_000 * i));
  expect(resultat).toBeTruthy();
  const projet = resultat!.projetMontage as { entrees: Record<string, unknown> };
  return { demandes: facecam.soumises.map((s) => ({ route: s.route, parametres: s.demande.parametres })), coupes: lireEntreesFacecam(projet.entrees).coupes };
}

describe("rien ne change dans la vidéo", () => {
  it("sans style ou au style neutre : mêmes demandes ; tout allumé : mêmes coupes, seuls les réglages branchés s'ajoutent", async () => {
    const reference = await fabriquer(commande(undefined));
    expect(reference.demandes.length).toBeGreaterThan(0);
    // Sans coupe trouvée, la comparaison des coupes porterait sur des listes vides.
    expect(reference.coupes.auto.map((c) => c.type)).toEqual(expect.arrayContaining(["silence", "reprise"]));
    expect(reference.coupes.auto.length).toBeGreaterThan(0);
    const allume = avec({ aligneur: "libre", fauxPositifs: true, coupeAuCreux: true, rythmeCoupes: "serre", reprisesAvecTexte: true, niveauxDeConfiance: true, reprisesClaude: true, reecoute: true, controleRaccords: true }, { profilSon: "clair", alertesSon: true });
    expect(await fabriquer(commande(STYLE_NEUTRE))).toStrictEqual(reference);
    // B-16 et B-17 sont branchés : tout allumé ajoute `controleRaccords` au son, la mesure de la synchro livrée et
    // l'écoute de la vidéo finie (et, si elle la fait refaire, son second montage) ; les demandes d'avant restent.
    const tout = await fabriquer(commande(allume));
    expect(tout.demandes.filter((d) => d.route === "son").map((d) => d.parametres?.controleRaccords)).toContain(true);
    expect(tout.demandes.some((d) => d.parametres?.reecoute === true)).toBe(true);
    expect(tout.demandes.some((d) => d.parametres?.etape === "synchro-livree")).toBe(true);
    const sansAjout = tout.demandes
      .filter((d) => d.parametres?.reecoute !== true && d.parametres?.etape !== "synchro-livree")
      .map((d) => {
        const { controleRaccords: _ajout, ...parametres } = d.parametres ?? {};
        void _ajout;
        return { ...d, parametres };
      });
    expect({ ...tout, demandes: sansAjout }).toStrictEqual(reference);
  });
});
