/**
 * Une carte sur mesure refusée par les garde-fous revient UNE fois à Claude avec la raison, dans le second essai
 * existant : jamais de troisième appel. Réponses enregistrées, aucun réseau.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ConsigneFacecam } from "@/domaine/facecam";
import { entreesFacecamVides } from "@/domaine/facecam";
import { verifierSurMesure } from "@/briques/motion/sur-mesure";
import { miseEnPage, preparerCarteTous } from "@/briques/motion";
import { cartePosee, cartesDesPassages, demandeRenduCarte } from "@/moteurs/montage-facecam/raccords";
import {
  erreursDesCartes,
  piloterMonteur,
  variableAvecErreurs,
  type EntreeMonteur,
  type ReponseAppel,
} from "@/moteurs/montage-facecam/monteur/agent";
import { lireReglagesMonteur, type EtatMonteur, type PassageMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import type { MotHorodate } from "@/domaine/types";

const MOTS: MotHorodate[] = Array.from({ length: 40 }, (_, i) => ({ mot: `mot${i}`, debutSec: 2 + i * 0.5, finSec: 2.4 + i * 0.5 }));
const consigne: ConsigneFacecam = { id: "k1", origine: "ecrite", texte: "Monteur, montre les étapes", etat: "comprise" };
const etatDepart = (): EtatMonteur => ({ facecam: entreesFacecamVides(), reglages: lireReglagesMonteur({}) });
const entree = (): EntreeMonteur => ({ titre: "Essai", mots: MOTS, dureePriseSec: 24, etat: etatDepart(), consignes: [consigne], plafondAtteint: false });

const code = (police: string) => ({
  html: '<div class="t">Bonjour</div>',
  css: `.t{font-family:${police};font-size:80px;color:var(--axion-creme)}`,
  timeline: "const tl = gsap.timeline({ paused: true });\nAXION.enregistrer(tl);",
});
const BONNE = code("var(--axion-police)");
const POPPINS = code("Poppins, sans-serif");
const carte = (html: unknown, debutMot = 20) => ({ type: "ajouterCarte", debutMot, finMot: debutMot + 2, modele: null, textes: ["Bonjour"], html, disposition: "plein-ecran", description: "Trois étapes", animationGardeeId: null });
const reponse = (operations: unknown[]): ReponseAppel => ({
  ok: true,
  simule: false,
  donnees: { reponse: "Fait.", operations, consignes: [{ consigneId: "k1", comprise: true, resume: "Carte ajoutée", operations: operations.map((_, i) => i) }] },
});

let n = 0;
const deps = (reponses: ReponseAppel[], renvoyerCartes?: boolean) => {
  let i = 0;
  const appeler = vi.fn(async (entreeRole: { variable?: string }) => (void entreeRole, reponses[Math.min(i++, reponses.length - 1)]));
  return { appeler, nouvelId: (p: string) => `${p}-${++n}`, maintenant: () => "2026-10-09T10:00:00.000Z", ...(renvoyerCartes === undefined ? {} : { renvoyerCartes }) };
};
const envoye = (d: ReturnType<typeof deps>, i: number) => d.appeler.mock.calls[i][0].variable!;
const codesDeposes = (r: Awaited<ReturnType<typeof piloterMonteur>>) => r.aDeposer.map((x) => x.contenu.css);
const SIMPLIFIEE = "1 carte a été simplifiée.";

describe("erreursDesCartes", () => {
  it("dit la carte et la raison ; cinq au plus, 200 caractères chacune ; jamais le code", () => {
    const ops = [carte(BONNE), carte(POPPINS), ...Array.from({ length: 6 }, () => carte(POPPINS))];
    const e = erreursDesCartes({ reponse: "", consignes: [], operations: ops as never });
    expect(e).toHaveLength(5);
    expect(e[0]).toBe("carte 2 : police : Manrope seulement (font-family: var(--axion-police))");
    for (const x of e) expect(x.length).toBeLessThanOrEqual(200);
    expect(e.join()).not.toContain("gsap.timeline");
  });

  it("une carte d'un modèle, ou sans code, n'est pas jugée", () => {
    expect(erreursDesCartes({ reponse: "", consignes: [], operations: [carte(null), { ...carte(POPPINS), modele: "liste" }] as never })).toEqual([]);
  });

  it("Poppins écrit entre guillemets ou dans le JavaScript est refusé aussi, pour une carte neuve", () => {
    for (const html of [code('"Poppins"'), { ...BONNE, timeline: `${BONNE.timeline}\ndocument.querySelector(".t").style.fontFamily = "Poppins";` }, { ...BONNE, timeline: `${BONNE.timeline}\ngsap.set(".t", { fontFamily: "Poppins" });` }]) {
      expect(erreursDesCartes({ reponse: "", consignes: [], operations: [carte(html)] as never })).toHaveLength(1);
    }
  });

  const avecJs = (js: string) => ({ ...BONNE, timeline: `${BONNE.timeline}\n${js}` });
  const juger = (c: typeof BONNE) => erreursDesCartes({ reponse: "", consignes: [], operations: [carte(c)] as never });

  it.each([
    'document.querySelector(".t").style["fontFamily"] = "Poppins";',
    'document.querySelector(".t").style.setProperty("font-family", "Poppins");',
    'gsap.set(".t", { "fontFamily": "Poppins" });',
  ])("Poppins écrit ainsi est refusé aussi : %s", (js) => {
    expect(juger(avecJs(js))).toEqual(["carte 1 : police : Manrope seulement (font-family: var(--axion-police))"]);
  });

  it("la police de la charte écrite de ces façons reste acceptée", () => {
    for (const police of ["var(--axion-police)", "Manrope"]) {
      expect(juger(avecJs(`const e = document.querySelector(".t"); e.style["fontFamily"] = "${police}"; e.style.setProperty("font-family", "${police}"); gsap.set(".t", { "fontFamily": "${police}" });`))).toEqual([]);
    }
  });
});

describe("le renvoi", () => {
  it("Poppins puis Manrope : deux appels, la bonne carte part, zéro repli", async () => {
    const d = deps([reponse([carte(POPPINS)]), reponse([carte(BONNE)])], true);
    const r = await piloterMonteur(entree(), d);
    expect(d.appeler).toHaveBeenCalledTimes(2);
    expect(r.appelsClaude).toBe(2);
    expect(envoye(d, 1)).toContain("carte 1 : police : Manrope seulement");
    expect(envoye(d, 1)).not.toContain("opérations illisibles");
    expect(codesDeposes(r)).toEqual([BONNE.css]);
    expect(r.alertes).not.toContain(SIMPLIFIEE);
  });

  it("deux réponses fautives : deux appels, carte simple, alerte", async () => {
    const d = deps([reponse([carte(POPPINS)])], true);
    const r = await piloterMonteur(entree(), d);
    expect(d.appeler).toHaveBeenCalledTimes(2);
    expect(r.aDeposer).toEqual([]);
    expect(r.alertes).toContain(SIMPLIFIEE);
    expect(r.etat.facecam.passages).toHaveLength(1);
  });

  it("opération illisible ET carte fautive : un seul renvoi, les deux raisons dedans", async () => {
    const illisible = { ...reponse([carte(POPPINS)]), ecartees: ["opération 2 : zoom sans mot de début"] } as ReponseAppel;
    const d = deps([illisible, reponse([carte(BONNE)])], true);
    await piloterMonteur(entree(), d);
    expect(d.appeler).toHaveBeenCalledTimes(2);
    const texte = envoye(d, 1);
    expect(texte).toContain("zoom sans mot de début");
    expect(texte).toContain("opérations illisibles");
    expect(texte).toContain("carte 1 : police");
    expect(texte.match(/<erreurs_reponse_precedente>/g)).toHaveLength(1);
  });

  it("le second essai fait pire : la première réponse est gardée", async () => {
    const premiere = reponse([carte(POPPINS), carte(BONNE, 30)]);
    const d = deps([premiere, reponse([carte(POPPINS), carte(POPPINS, 30)])], true);
    const r = await piloterMonteur(entree(), d);
    expect(codesDeposes(r)).toEqual([BONNE.css]);
    expect(r.alertes).toContain(SIMPLIFIEE);
  });

  it("le second essai a moins de cartes : il est refusé, la première réponse reste", async () => {
    const d = deps([reponse([carte(POPPINS), carte(BONNE, 30)]), reponse([carte(BONNE)])], true);
    const r = await piloterMonteur(entree(), d);
    expect(d.appeler).toHaveBeenCalledTimes(2);
    expect(r.etat.facecam.passages).toHaveLength(2);
    expect(r.alertes).toContain(SIMPLIFIEE);
  });

  it("une carte simplifiée est dite une seule fois : pas d'« animation à composer » en plus", async () => {
    const r = await piloterMonteur(entree(), deps([reponse([carte(POPPINS)])], true));
    expect(r.alertes).toContain(SIMPLIFIEE);
    expect(r.alertes.join(" | ")).not.toContain("animation à composer");
    // Une carte arrivée sans code, elle, reste dite à composer.
    const sansCode = await piloterMonteur(entree(), deps([reponse([carte(null)])], true));
    expect(sansCode.alertes.join(" | ")).toContain("animation à composer");
  });

  it("crédit épuisé au second appel : la première réponse sert, la vidéo sort", async () => {
    const d = deps([reponse([carte(POPPINS)]), { ok: false, arret: "en-attente-credit", message: "Limite atteinte." }], true);
    const r = await piloterMonteur(entree(), d);
    expect(d.appeler).toHaveBeenCalledTimes(2);
    expect(r.version).toBe("complete");
    expect(r.mention).toBeUndefined();
    expect(r.etat.facecam.passages).toHaveLength(1);
    expect(r.alertes).toContain(SIMPLIFIEE);
  });
});

describe("éteint : rien ne change", () => {
  it.each([undefined, false])("renvoyerCartes = %s : un seul appel, la carte part comme aujourd'hui", async (reglage) => {
    const d = deps([reponse([carte(POPPINS)])], reglage);
    const r = await piloterMonteur(entree(), d);
    expect(d.appeler).toHaveBeenCalledTimes(1);
    expect(codesDeposes(r)).toEqual([POPPINS.css]);
    expect(r.alertes).not.toContain(SIMPLIFIEE);
  });

  it("sans carte fautive, le texte du renvoi est celui d'aujourd'hui, à l'octet", () => {
    const attendu =
      "v\n<erreurs_reponse_precedente>\n- a\n- b\n</erreurs_reponse_precedente>\nTa réponse précédente avait ces opérations illisibles. Rends la réponse COMPLÈTE corrigée : chaque « parametres » est un objet JSON valide qui suit exactement la signature de son type.";
    expect(variableAvecErreurs("v", ["a", "b"])).toBe(attendu);
    expect(variableAvecErreurs("v", ["a", "b"], [])).toBe(attendu);
  });

  it("une ancienne carte en Poppins est toujours acceptée au rendu et à la retouche", () => {
    expect(verifierSurMesure({ html: POPPINS.html, css: POPPINS.css, js: POPPINS.timeline }, 5).ok).toBe(true);
  });

  it("ancienne carte en Poppins, puis retouche : même demande de rendu", async () => {
    const ancienne = await piloterMonteur(entree(), deps([reponse([carte(POPPINS)])]));
    const retouche = await piloterMonteur({ ...entree(), etat: ancienne.etat }, deps([reponse([carte(BONNE, 30)])], true));
    /** La demande de rendu de la carte la plus ancienne, comme la chaîne la prépare. */
    const demande = (etat: EtatMonteur) => {
      const m = cartesDesPassages(etat.facecam.passages as PassageMonteur[])[0];
      const posee = cartePosee(m, POPPINS)!;
      const r = preparerCarteTous(posee, miseEnPage("9:16", posee.disposition, posee.finSec - posee.debutSec));
      expect(r.repli).toBe(false);
      return demandeRenduCarte({ id: m.id, cle: "cartes/ancienne.mp4", parametres: r.parametres!, repli: r.repli, erreurs: r.erreurs }, "");
    };
    expect(retouche.etat.facecam.passages).toHaveLength(2);
    expect(demande(retouche.etat)).toEqual(demande(ancienne.etat));
    expect(JSON.stringify(demande(retouche.etat).parametres)).toContain("Poppins");
  });
});

describe("le service", () => {
  it("passe le réglage aux deux appels du monteur", () => {
    const service = readFileSync(join(process.cwd(), "src/services/monteur-facecam.ts"), "utf8");
    expect(service.match(/renvoyerCartes: .*"facecam\.animation\.exemples"/g)).toHaveLength(2);
  });
});
