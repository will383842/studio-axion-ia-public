/**
 * N-04e (+ partie `types.ts` de N-04d) : le moteur du tableau pose `objets` sur les propriétés d'une scène SEULEMENT si la
 * commande permet des objets. Chemin réel : vraie `fabriquerTableau`, doubles du stockage et du rendu, aucune dépense.
 * Éteint = identique : empreintes de scènes relevées sur master 41fc7e4f AVANT le changement, écrites en dur.
 * Le rendu (`TableauScene.tsx`) ne lit pas encore `objets` : N-04d-b.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fabriquerTableau } from "../../../src/moteurs/montage-tableau/fabriquer";
import type { OutilsFabrication } from "../../../src/moteurs/montage-tableau/fabriquer";
import type { ProprietesTableauScene } from "../../../src/briques/tableau-scene/types";
import { ID } from "../../../src/briques/bibliotheque-video/noms";
import { PROFIL_TABLEAU_ANIME } from "../../../src/briques/bibliotheque-video/profils/tableau-anime";
import type { EntreeBibliotheque } from "../../../src/briques/bibliotheque-video/types";
import { VERSION_BIBLIOTHEQUE } from "../../../src/briques/bibliotheque-video/version";
import { piecesPermisesDesEntrees } from "../../../src/briques/plan-scenes-objets/pieces-permises";
import { auStyleReference } from "../reference-1/fiches";
import { ficheDemonstration } from "../regles/exemples";
import { doubles } from "../fabriquer/doubles";

const FIN = { fin: "Enregistrez cette vidéo pour la refaire" };
/** Clés (nom de fichier) des scènes rendues, relevées sur master 41fc7e4f (page écrite, puis reference/1).
 *  RECALCULÉES le 29/11/2026 (P7-b, décision de Williams du 21/11 : Manrope partout) : la mise en page du tableau
 *  mesure désormais dans Manrope (chasses de `src/briques/stylo/metriques-ecriture.ts`) au lieu des polices d'avant,
 *  donc les pages changent de géométrie et les clés de scènes rendues avec elles. Le contrôle « éteint = identique »
 *  (aucun champ `objets` sans permis) est inchangé : seules les empreintes de référence sont relevées de nouveau. */
const TEMOIN_PAGE = ["7c05060ab07a2d39dd84e265b9ea9cbb.mp4", "f9f0caf85ac8eb9044abd861f3f3773f.mp4", "bc8809ff66f350e6572ca28171207eb0.mp4", "f5ae0a27f66b002f643c2f153c227fad.mp4", "298bc7f063962ba2fca47edd457d6d4c.mp4", "0e455602b285b16ea22faba2e3662c51.mp4", "28a9e6afa71596004d7e2ea25e0641c4.mp4"];
const TEMOIN_REF1 = ["87e9e703e102005d75a521606555edb8.mp4", "8bfdc52c05a282fd9a7e33827c93d26b.mp4", "6b023a52e271435da267eb29f3330c82.mp4", "cfd6b84afb73560b7f7f43707d4442e9.mp4", "d8dd49817f1cedbe7d17871603f6bd72.mp4", "9b6bfd0fb61f14b24d52063fb419cc18.mp4"];

/** Fiche de reference/1 où la 5e scène (s05, page encore vide) commence par dire « 3 clients ». */
function ficheAvecNombre() {
  const f = structuredClone(auStyleReference(ficheDemonstration));
  f.scenes[4]!.texteDit = `On a gagné 3 clients. ${f.scenes[4]!.texteDit}`;
  return f;
}

async function fabriquer(fiche: typeof ficheDemonstration, plus: Partial<OutilsFabrication> = {}) {
  const d = doubles(fiche, FIN);
  await fabriquerTableau({ ...d.outils, ...plus });
  const scenes = d.scenesSoumises();
  return {
    cles: scenes.map((s) => s.sortie.cle.split("/").pop()!),
    proprietes: scenes.map((s) => (s.parametres as unknown as { proprietes: ProprietesTableauScene }).proprietes),
  };
}

const entree = (permis: boolean): EntreeBibliotheque => ({
  version: VERSION_BIBLIOTHEQUE,
  profil: { ...PROFIL_TABLEAU_ANIME, capacites: { ...PROFIL_TABLEAU_ANIME.capacites, ...Object.fromEntries([ID.objetChiffre, ID.objetEtape, ID.objetMarque].map((id) => [id, { permis, maxParVideo: 1, decision: "test" }])) } },
  recents: [],
  graine: "G",
  figeeLe: "2026-11-20",
});

describe("éteint = identique (empreintes de master 41fc7e4f)", () => {
  it("sans permis : mêmes empreintes de scènes, page écrite et reference/1, aucun champ objets", async () => {
    const page = await fabriquer(ficheDemonstration);
    const ref = await fabriquer(auStyleReference(ficheDemonstration));
    expect(page.cles).toEqual(TEMOIN_PAGE);
    expect(ref.cles).toEqual(TEMOIN_REF1);
    for (const p of [...page.proprietes, ...ref.proprietes]) expect("objets" in p).toBe(false);
  });
  it("permis vide, ou entrée bibliothèque sans `permis: true` : mêmes empreintes, même avec un nombre dit", async () => {
    const sans = await fabriquer(ficheAvecNombre());
    const vide = await fabriquer(ficheAvecNombre(), { objetsPermis: [] });
    expect(vide.cles).toEqual(sans.cles);
    expect([...sans.proprietes, ...vide.proprietes].some((p) => "objets" in p)).toBe(false);
    expect(piecesPermisesDesEntrees({ bibliothequeVideo: entree(false) })).toEqual([]);
    expect(piecesPermisesDesEntrees({ bibliothequeVideo: entree(true) })).toContain("objet-gros-chiffre");
  });
});

// ALLUMER-OBJETS-TABLEAU-v20g : le profil tableau-anime permet désormais les 3 objets ; `entree(false)` les ferme tous (même rigueur, attente déplacée).
describe("avec permis (profil de test objet.chiffre permis)", () => {
  it("un nombre dit : `objets` sur la bonne scène seulement, jamais un champ vide, empreinte de cette scène changée", async () => {
    const permis = [...piecesPermisesDesEntrees({ bibliothequeVideo: entree(true) })];
    const avant = await fabriquer(ficheAvecNombre());
    const apres = await fabriquer(ficheAvecNombre(), { objetsPermis: permis });
    const avec = apres.proprietes.filter((p) => "objets" in p);
    expect(avec).toHaveLength(1);
    expect(avec[0]!.objets!.length).toBeGreaterThan(0);
    expect(avec[0]!.objets![0]!.id).toBe("objet-gros-chiffre");
    expect(avec[0]!.scene.id).toBe("s05");
    for (const p of apres.proprietes) if ("objets" in p) expect(p.objets!.length).toBeGreaterThan(0);
    const changees = apres.cles.filter((c, i) => c !== avant.cles[i]);
    expect(changees).toHaveLength(1);
    expect(apres.cles.indexOf(changees[0]!)).toBe(apres.proprietes.indexOf(avec[0]!));
  });
});

describe("gardes statiques", () => {
  it("le rendu `TableauScene.tsx` lit `objets` (N-04d-b), livré éteint : rien tant qu'aucun objet", () => {
    const src = readFileSync(join(__dirname, "..", "..", "..", "studio-rendu", "compositions", "tableau", "TableauScene.tsx"), "utf8");
    expect(src).toContain("p.objets?.length");
    expect(src.match(/from "\.\/ObjetsTableau"/g)).toHaveLength(1);
  });
  it("index.ts ne branche les pièces permises que si la liste est non vide", () => {
    const src = readFileSync(join(__dirname, "..", "..", "..", "src", "moteurs", "montage-tableau", "index.ts"), "utf8");
    expect(src).toContain("piecesPermisesDesEntrees(commande.entrees)");
    expect(src).toMatch(/p\.length \? \{ objetsPermis: p \} : \{\}/);
  });
});
