/** Fiche A-09a : l'opération « facecam-animation » est connue du rendu, lit ses paramètres et refuse tant que la voie n'est pas mesurée. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dureeDemandeeSec } from "../../studio-rendu/src/files";
import { OPERATIONS, ErreurRendu, verifierDemande, type DemandeRendu } from "../../studio-rendu/src/contrat";
import { facecamAnimation, lireParametresAnimation, PISTE_MONTEE, VOIE_RETENUE } from "../../studio-rendu/src/operations/facecam-animation";

const lire = (chemin: string) => readFileSync(join(__dirname, "../..", chemin), "utf8");
const NOM = "facecam-animation";

function union(chemin: string): string[] {
  const texte = lire(chemin);
  const bloc = texte.slice(texte.indexOf("export type OperationRendu =")).split("\n").map((l) => l.replace(/\/\/.*$/, "").trimEnd());
  const fin = bloc.findIndex((l) => l.endsWith(";"));
  return bloc.slice(0, fin + 1).flatMap((l) => [...l.matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]));
}

const PARAMETRES = { dureeSec: 12, cadence: 30, largeur: 1080, hauteur: 1920, plan: { elementsV4: [{ id: "Chrono", debut: 1, fin: 3 }] } };
const demande = (parametres: Record<string, unknown>): DemandeRendu => ({ idRendu: "essai", operation: NOM, file: "longue", entrees: { piste: "https://exemple.test/piste" }, sortie: { urlDepot: "https://exemple.test/depot", cle: "k" }, parametres });
const refus = (parametres: Record<string, unknown>) => {
  try {
    lireParametresAnimation(parametres);
  } catch (e) {
    expect(e).toBeInstanceOf(ErreurRendu);
    expect((e as ErreurRendu).erreur).toMatchObject({ code: "refuse", reessayable: false });
    return (e as ErreurRendu).message;
  }
  return null;
};

describe("A-09a · contrat et aiguillage", () => {
  it("les deux unions et OPERATIONS portent les mêmes noms, dans le même ordre", () => {
    const rendu = union("studio-rendu/src/contrat.ts");
    expect(union("src/fournisseurs/types.ts")).toEqual(rendu);
    expect([...OPERATIONS]).toEqual(rendu);
    expect(rendu.at(-1)).toBe(NOM);
    expect(rendu.at(-2)).toBe("toile-continue");
  });

  it("une demande n'est plus refusée comme « opération inconnue »", () => {
    expect(verifierDemande(demande(PARAMETRES))).toBeNull();
  });

  it("elle est aiguillée, en import dynamique enveloppé", () => {
    const index = lire("studio-rendu/src/index.ts");
    expect(index).toMatch(/"facecam-animation": async[^\n]*charger\("facecam-animation", \(\) => import\("\.\/operations\/facecam-animation\.js"\)/);
    expect(index).not.toMatch(/^import[^\n]*operations\/facecam-animation/m);
  });
});

describe("A-09a · lecture des paramètres", () => {
  it("lit une demande valable, CRF 14 par défaut", () => {
    expect(lireParametresAnimation(PARAMETRES)).toEqual({ ...PARAMETRES, crf: 14 });
    expect(lireParametresAnimation({ ...PARAMETRES, crf: 0 }).crf).toBe(0);
    expect(lireParametresAnimation({ ...PARAMETRES, dureeSec: 600 }).dureeSec).toBe(600);
    expect(PISTE_MONTEE).toBe("piste-montee");
  });

  it("le délai du rendu lit la durée de la demande (`dureeDemandeeSec` lit `dureeSec`)", () => {
    expect(dureeDemandeeSec(demande(PARAMETRES))).toBe(PARAMETRES.dureeSec);
  });

  it("refuse clairement, sans nouvel essai", () => {
    const cas: Record<string, unknown>[] = [
      { plan: undefined },
      { plan: { elementsV4: [] } },
      { plan: { ...PARAMETRES.plan, sons: [[1, "clic", 0.5]] } },
      { cadence: 25 },
      { cadence: undefined },
      { largeur: 1920, hauteur: 1080 },
      { dureeSec: undefined },
      { dureeSec: 0 },
      { dureeSec: 601 },
      { crf: 31 },
      { crf: -1 },
      { plan: { elementsV4: [{ id: "AvantApres", debut: 1, fin: 3 }] } },
    ];
    for (const c of cas) expect(refus({ ...PARAMETRES, ...c }), JSON.stringify(c)).toBeTruthy();
  });

  it("tant que la voie n'est pas mesurée, l'opération refuse sans rien télécharger", async () => {
    expect(VOIE_RETENUE).toBeNull();
    const contexte = { progression: () => {}, dossier: "/inexistant", signal: new AbortController().signal };
    await expect(facecamAnimation(demande(PARAMETRES), contexte)).rejects.toMatchObject({ erreur: { code: "indisponible", reessayable: false } });
    await expect(facecamAnimation(demande({ ...PARAMETRES, cadence: 25 }), contexte)).rejects.toMatchObject({ erreur: { code: "refuse" } });
  });
});
