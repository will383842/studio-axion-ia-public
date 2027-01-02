/** X-23a · la carte « écran en grand » dans la chaîne : la référence voyage, jamais l'adresse. Tout est simulé. */
import { describe, expect, it } from "vitest";
import type { Travail } from "@/domaine/types";
import type { DemandeRendu } from "@/fournisseurs/types";
import { avancerReexportFacecam, completerAvecDeclinaisons, etatRepriseFormats } from "@/moteurs/montage-facecam/declinaisons";
import { avancerChaine, etatChaineInitial, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { empreinte } from "@/moteurs/montage-facecam/retouche";
import { avecCaptures } from "@/moteurs/montage-facecam/dependances";
import { cartePosee, cartesDesPassages } from "@/moteurs/montage-facecam/raccords";
import type { PassageMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { commandeEssai, scenarioComplet, TOURS_MAX } from "./aide-chaine";

const passage = (x: Partial<Record<"modele", string>> = {}): PassageMonteur => ({
  id: "pas-1", type: "carte", debutSec: 9, finSec: 14, origine: "demande", ancre: { debutPriseSec: 9, finPriseSec: 14 },
  operation: { type: "ajouterCarte", debutMot: 1, finMot: 5, modele: (x.modele ?? null) as null, textes: [], html: null, disposition: "plein-ecran", description: "Écran en grand : capture « Devis »", animationGardeeId: null },
  expliquer: { sorte: "ecran-en-grand", captureId: "a", largeur: 1180, hauteur: 2556, cote: "gauche" },
});
const CAPTURES = [{ id: "a", cle: "studio/captures/a.png", fichierId: "f", nom: "Devis", phrase: "", largeur: 1180, hauteur: 2556, rienACacher: true, zonesCachees: 0, valideLe: "2026-01-01" }];

type Demande = { d: DemandeRendu; src?: string };

async function passer(o: { captures?: () => Promise<typeof CAPTURES>; premiereCarteRatee?: boolean; etat?: Partial<EtatChaine> } = {}) {
  const m = scenarioComplet();
  m.commande = commandeEssai();
  const envoyees: Demande[] = [];
  const outils = m.deps.habillage!;
  const service = outils.rendu();
  let ratee = false;
  const espion = {
    ...outils,
    rendu: () => ({
      soumettre: async (d: DemandeRendu) => (envoyees.push({ d, src: (d.parametres as { proprietes?: { src?: string } } | undefined)?.proprietes?.src }), service.soumettre(d)),
      etat: async (id: string) => {
        if (o.premiereCarteRatee && !ratee && id.includes("pas-1")) {
          ratee = true;
          return { statut: "echec" as const, erreur: { code: "inconnu" as const, reessayable: true, message: "Panne." } };
        }
        return service.etat(id);
      },
    }),
  };
  const captures = o.captures ?? (async () => CAPTURES);
  m.deps = { facecam: m.deps.facecam, maintenant: () => 0, captures, habillage: avecCaptures(espion, captures, async (cle) => `https://r2.exemple/lire/${cle}`), monteur: async () => ({ cartes: cartesDesPassages([passage()]), passages: [passage()] }) };
  let etat: EtatChaine = { ...etatChaineInitial(), ...o.etat };
  for (let i = 0; i < TOURS_MAX && !etat.fini && !etat.echec; i++) etat = JSON.parse(JSON.stringify(await avancerChaine(etat, m.commande, m.ctx, m.deps))) as EtatChaine;
  return { etat, envoyees, cartes: envoyees.filter((e) => e.src !== undefined) };
}

describe("X-23a · du passage à la carte", () => {
  it("une vignette du côté choisi ; « Changer d'animation » enlève la capture", () => {
    const [c] = cartesDesPassages([passage()]);
    expect(c).toMatchObject({ disposition: "plein-ecran", miseEnPage: { mode: "vignette", cote: "gauche" }, expliquer: { captureId: "a" } });
    expect(cartePosee(c)).toMatchObject({ expliquer: { captureId: "a" }, miseEnPage: { mode: "vignette" } });
    const [autre] = cartesDesPassages([passage({ modele: "chiffre" })]);
    expect(autre.expliquer).toBeUndefined();
    expect(autre.miseEnPage).toBeUndefined();
  });
});

describe("X-23a · la chaîne", () => {
  it("l'envoi porte l'adresse ; l'état du travail ne porte que la référence", async () => {
    const { etat, cartes } = await passer();
    expect(etat.fini).toBe(true);
    expect(cartes).toHaveLength(1);
    expect(cartes[0].src).toBe("https://r2.exemple/lire/studio/captures/a.png");
    const gardee = etat.habillage!.cartes[0].demande.parametres as { proprietes: { src: string } };
    expect(gardee.proprietes.src).toBe("capture:a");
    expect(JSON.stringify(gardee)).not.toContain("http");
    expect(JSON.stringify(etat.habillage!.base)).toContain('"mode":"vignette"');
  });
  it("nouvel essai : la seconde demande a aussi son adresse", async () => {
    const { cartes } = await passer({ premiereCarteRatee: true });
    expect(cartes.map((c) => c.src?.startsWith("https://"))).toEqual([true, true]);
  });
  it("carte déjà rendue par la version d'avant : aucune nouvelle demande", async () => {
    const avant = (await passer()).etat.habillage!.cartes[0].demande;
    const { cartes } = await passer({ etat: { cartesReprises: [{ empreinte: empreinte(JSON.stringify(avant.parametres)), cle: avant.sortie.cle }] } });
    expect(cartes).toHaveLength(0);
  });
  it("capture retirée, d'une autre vidéo, ou lecture en panne : pas de carte, la vidéo sort", async () => {
    for (const captures of [async () => [], async () => [{ ...CAPTURES[0], id: "autre" }], async () => Promise.reject(new Error("panne"))]) {
      const { etat, cartes } = await passer({ captures });
      expect(etat.fini).toBe(true);
      expect(cartes).toHaveLength(0);
    }
  });
  it("référence inconnue à l'envoi : source vide, jamais une adresse inventée", async () => {
    const vu: unknown[] = [];
    const outils = avecCaptures({ rendu: () => ({ soumettre: async (d: DemandeRendu) => (vu.push(d), { idRendu: d.idRendu }), etat: async () => ({ statut: "inconnu" as const }) }) } as never, async () => [], async (c) => `https://r2.exemple/${c}`);
    await outils.rendu().soumettre({ idRendu: "x", operation: "composition", parametres: { composition: "EcranEnGrand", proprietes: { src: "capture:zz" } } } as never);
    expect((vu[0] as { parametres: { proprietes: { src: string } } }).parametres.proprietes.src).toBe("");
  });
});

describe("X-23c · la jauge dans la chaîne", () => {
  const jauge: PassageMonteur = { ...passage(), type: "ecran-partage", operation: { ...passage().operation, disposition: "ecran-partage" } as PassageMonteur["operation"], expliquer: { sorte: "jauge-chiffre", valeur: 40, maximum: 100, unite: "%", source: "test" } };
  const avec = async (texte: string) => {
    const m = scenarioComplet();
    m.commande = { ...commandeEssai(), script: { blocs: [], texteComplet: texte } } as typeof m.commande;
    m.deps = { facecam: m.deps.facecam, maintenant: () => 0, habillage: m.deps.habillage, monteur: async () => ({ cartes: cartesDesPassages([jauge]), passages: [jauge] }) };
    let etat = etatChaineInitial();
    for (let i = 0; i < TOURS_MAX && !etat.fini && !etat.echec; i++) etat = await avancerChaine(etat, m.commande, m.ctx, m.deps);
    return { etat, rendus: JSON.stringify(etat.habillage?.cartes ?? []) };
  };
  /** Un 4:5 ajouté après coup, depuis ce que la fabrication a gardé ; `texteMonte` remplace les mots du montage. */
  async function formatAjoute(etat: EtatChaine, texteMonte: string | null): Promise<string> {
    const m = scenarioComplet();
    const fabrication = completerAvecDeclinaisons(resultatChaine(m.commande, etat, false), etat);
    const chaine = etatRepriseFormats(JSON.parse(JSON.stringify(fabrication.projetMontage)), ["4:5"])!;
    const reprise = chaine.declinaisons!.repriseHabillage!;
    expect(reprise.cartesMonteur?.some((c) => c.expliquer)).toBe(true);
    if (texteMonte) reprise.mots = texteMonte.split(" ").map((mot, i) => ({ mot, debutSec: i, finSec: i + 0.4 }));
    let travail = { id: "t-2", type: "reexport", etapes: [], creeLe: new Date(0).toISOString(), parametres: { chaine } } as unknown as Travail;
    for (let i = 0; i < TOURS_MAX; i++) {
      const r = await avancerReexportFacecam(travail, m.commande, m.deps, i * 5_000);
      travail = r.travail;
      if (r.resultat) return JSON.stringify((travail.parametres!.chaine as EtatChaine).declinaisons);
    }
    throw new Error("format ajouté jamais fini");
  }
  it("chiffre dit : carte en moitié haute ; chiffre absent du montage : aucune carte, la vidéo sort", async () => {
    const dit = await avec("Bonjour à tous. Nous avons mesuré 40 % de temps gagné cette année avec notre méthode. Voilà.");
    expect(dit.rendus).toContain("JaugeChiffre");
    expect(JSON.stringify(dit.etat.habillage!.base.supplements?.ecransPartages)).toContain("pas-1");
    // Le chiffre coupé depuis : un format ajouté après coup ne ramène pas la jauge.
    for (const [texteMonte, attendu] of [[null, true], ["Bonjour à tous.", false]] as const) {
      const rendus = await formatAjoute(dit.etat, texteMonte);
      expect(rendus.includes("JaugeChiffre"), String(texteMonte)).toBe(attendu);
    }
    const absent = await avec("Bonjour à tous. Nous avons gagné beaucoup de temps cette année avec notre méthode. Voilà.");
    expect(absent.etat.fini).toBe(true);
    expect(absent.rendus).not.toContain("JaugeChiffre");
  });
});
