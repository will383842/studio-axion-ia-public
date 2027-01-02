/**
 * Une seule fonction décide de la cadence, et l'envoi est lu par le conteneur (`parametres.imagesParSec`). La cadence
 * effective de la chaîne reste 25 tant que l'habillage final encode à 25 : les demandes sont celles d'aujourd'hui.
 */
import { describe, expect, it } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { CADENCE_CHAINE_FACECAM, cadenceDeLaCommande, parametresCadence } from "@/domaine/facecam-style/sortie";
import type { CommandeFabrication } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import type { DemandeFacecam, RouteFacecam } from "@/fournisseurs/facecam/client";
import { avancerChaine, etatChaineInitial, type DependancesChaine } from "@/moteurs/montage-facecam/chaine";
import { effetEnveloppeChaine, effetFeutreChaine, enveloppesRythme, feutresRythme } from "@/moteurs/montage-facecam/enveloppes-rythme";

type Cadence = 25 | 30 | "comme-le-film";

const commandeAvec = (cadence?: Cadence): CommandeFabrication =>
  ({ styles: { styleVerrouille: { ...STYLE_NEUTRE, sortie: { exportSoigne: false, ...(cadence === undefined ? {} : { cadence }) } } } }) as unknown as CommandeFabrication;

describe("cadenceDeLaCommande", () => {
  it("sans style, ou sans cadence : 25", () => {
    expect(cadenceDeLaCommande({ styles: {} } as unknown as CommandeFabrication)).toBe(25);
    expect(cadenceDeLaCommande(commandeAvec())).toBe(25);
    expect(cadenceDeLaCommande(commandeAvec(), 60)).toBe(25);
  });

  it("25 ou 30 : tel quel", () => {
    expect(cadenceDeLaCommande(commandeAvec(25), 30)).toBe(25);
    expect(cadenceDeLaCommande(commandeAvec(30))).toBe(30);
  });

  it.each([
    [25, 25],
    [30, 30],
    [60, 30],
    [24, 25],
    [50, 25],
    [0, 25],
    [undefined, 25],
  ])("comme le film à %s : %s", (film, attendu) => {
    expect(cadenceDeLaCommande(commandeAvec("comme-le-film"), film as number | undefined)).toBe(attendu);
  });
});

/** Message commun avec l'essai Python (`studio-aligneur/tests/test_cadrage.py`) : recopié en clair des deux côtés. */
const MESSAGE_CONTRAT = '{"etape":"cadrage","imagesParSec":30}';

describe("envoi au conteneur", () => {
  it("rien à 25 ; `imagesParSec` sinon, au format que le conteneur lit", () => {
    expect(parametresCadence(25)).toEqual({});
    expect(JSON.stringify({ etape: "cadrage", ...parametresCadence(30) })).toBe(MESSAGE_CONTRAT);
  });

  /** Fait tourner la chaîne en simulation et garde les demandes envoyées à la route `image`. */
  async function demandesImage(cadence?: Cadence): Promise<DemandeFacecam[]> {
    const simule = creerFacecamSimule();
    const envois: { route: RouteFacecam; demande: DemandeFacecam }[] = [];
    const deps: DependancesChaine = {
      facecam: {
        ...simule,
        soumettre: (route, d) => {
          envois.push({ route, demande: structuredClone(d) });
          return simule.soumettre(route, route === "transcrire" ? { ...d, parametres: { ...d.parametres, texte: "Bonjour à tous. Voici une phrase complète." } } : d);
        },
      },
    };
    const commande = {
      videoId: "v-1",
      format: "reel",
      script: { titre: "Essai", segments: [], texteComplet: "Bonjour à tous. Voici une phrase complète." },
      prises: [{ id: "p-1", cleStockage: "prises/p-1.mp4", dureeSec: 20, mime: "video/mp4" }],
      entrees: {},
      briques: {},
      styles: cadence === undefined ? {} : commandeAvec(cadence).styles,
    } as unknown as CommandeFabrication;
    let etat = etatChaineInitial();
    for (let n = 0; n < 40 && !etat.fini && !etat.echec; n++) etat = await avancerChaine(etat, commande, { travailId: "t-1", versionId: "ver-1" }, deps);
    return envois.filter((e) => e.route === "image" && e.demande.parametres?.etape !== "images").map((e) => e.demande);
  }

  it("un style à 30 : la passe et le cadrage envoyés sont à 30, sans lui ceux d'aujourd'hui", async () => {
    expect(CADENCE_CHAINE_FACECAM).toBe(25);
    const sans = await demandesImage();
    expect(sans.map((d) => d.parametres?.etape)).toEqual(["passe", "cadrage"]);
    expect(JSON.stringify(sans)).not.toContain("imagesParSec");
    expect((await demandesImage(30)).map((d) => d.parametres?.imagesParSec)).toEqual([30, 30]);
  });
});

describe("enveloppes et feutre : la cadence est facultative, 25 par défaut", () => {
  const pose = (effetId: string) => ({ effetId, debutMs: 2000, finMs: 4000, motIndex: 0 });
  const base = { ratio: "9:16", dureeSec: 10, prefixe: "p" };
  const enveloppe = (imagesParSec?: number, effetId = "fin-logo-noir") => enveloppesRythme({ ...base, sourceCle: "s.mp4", poses: [pose(effetId)] as never, ...(imagesParSec ? { imagesParSec } : {}) });
  const feutre = (imagesParSec?: number) => feutresRythme({ ...base, poses: [pose("feutre")] as never, mots: [{ mot: "essai" }], ...(imagesParSec ? { imagesParSec } : {}) });

  it("absente à l'entrée : absente de la demande, images à 1/25 s", () => {
    const [e] = enveloppe().demandes;
    const [f] = feutre().demandes;
    expect(e).not.toHaveProperty("imagesParSec");
    expect(f).not.toHaveProperty("imagesParSec");
    expect([e.debutSec, e.finSec, e.parametres.proprietes.fps]).toEqual([2, 4, 25]);
    expect(effetEnveloppeChaine(e, "u").id).toBe("enveloppe-fin-logo-noir-50");
    expect(effetFeutreChaine(f, "u").id).toBe("feutre-0-50");
  });

  it("à 30 : plages, propriétés et identifiants comptés à 30", () => {
    const [e] = enveloppe(30).demandes;
    const [f] = feutre(30).demandes;
    expect([e.imagesParSec, f.imagesParSec]).toEqual([30, 30]);
    expect([e.debutSec, e.finSec, e.parametres.proprietes.fps, e.parametres.proprietes.dureeMs]).toEqual([2, 4, 30, 2000]);
    expect([f.debutSec, f.finSec]).toEqual([2, 4]);
    expect(e.cle).toContain("-60.mp4");
    expect(effetEnveloppeChaine(e, "u").id).toBe("enveloppe-fin-logo-noir-60");
    expect(effetFeutreChaine(f, "u").id).toBe("feutre-0-60");
  });

  it("à 30, un effet spécial retire sa plage à la même cadence", () => {
    const r = enveloppesRythme({ ...base, sourceCle: "s.mp4", poses: [pose("fin-logo-noir")] as never, occupees: [{ debutSec: 2, finSec: 3 }], imagesParSec: 30 });
    expect(r.demandes[0].debutSec).toBe(3);
  });
});
