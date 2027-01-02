/** B-17 : la mesure « lèvres et voix » du fichier livré (accroche avant le contrôle). Aligneur simulé. */
import { describe, expect, it } from "vitest";
import type { ContexteAccroche } from "@/moteurs/montage-facecam/accroches";
import { etatChaineInitial, livraisonChaine, VERSION_CONTROLES, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { mesurerSynchro } from "@/moteurs/montage-facecam/synchro-livree";
import { commandeEssai } from "./aide-chaine";

const livre = (fichierCle = "un.mp4", plus: Partial<EtatChaine> = {}): EtatChaine =>
  ({ ...etatChaineInitial(), controleRaccords: true, plans: [{ debutSec: 0, finSec: 5, priseDebutSec: 1, priseFinSec: 6 }], habillage: { sortie: { fichierCle } }, ...plus }) as EtatChaine;

function aligneur(statut: "en_file" | "echec" = "en_file") {
  const soumis: { id: string; source: string; etape: unknown }[] = [];
  let temps = 0;
  const deps = {
    maintenant: () => temps,
    facecam: {
      mode: "simulation",
      soumettre: async (_route: string, d: { idTravail: string; source: string; parametres: Record<string, unknown> }) => {
        soumis.push({ id: d.idTravail, source: d.source, etape: d.parametres.etape });
        return statut === "echec" ? { statut, erreur: { code: "panne", message: "Panne.", reessayable: true } } : { statut };
      },
    },
  };
  const passer = (etat: EtatChaine) => mesurerSynchro({ etat, commande: commandeEssai(), deps, ctx: { travailId: "t-1", versionId: "v" } } as unknown as ContexteAccroche);
  return { soumis, passer, avancer: (ms: number) => void (temps += ms) };
}

describe("B-17 · synchro du fichier livré", () => {
  it("éteint, ou sans habillage : aucune demande, aucun champ de plus", async () => {
    for (const etat of [livre("un.mp4", { controleRaccords: undefined }), livre("un.mp4", { habillage: undefined })]) {
      const a = aligneur();
      const avant = structuredClone(etat);
      expect(await a.passer(etat)).toBe("continuer");
      expect(a.soumis).toEqual([]);
      expect(etat).toEqual(avant);
    }
  });

  it("allumé : une demande sur le fichier livré, puis on attend", async () => {
    const a = aligneur();
    const etat = livre();
    expect(await a.passer(etat)).toBe("attendre");
    expect(await a.passer(etat)).toBe("attendre");
    expect(a.soumis).toEqual([{ id: expect.any(String), source: "https://simulation.invalid/un.mp4", etape: "synchro-livree" }]);
  });

  it("deux échecs : la vidéo sort", async () => {
    const a = aligneur("echec");
    const etat = livre();
    const issues = [];
    for (let i = 0; i < 4; i++) issues.push(await a.passer(etat));
    expect(issues.at(-1)).toBe("continuer");
    expect(a.soumis).toHaveLength(2);
  });

  it("plus de 10 min : la vidéo sort", async () => {
    const a = aligneur();
    const etat = livre();
    await a.passer(etat);
    a.avancer(10 * 60_000 + 1);
    expect(await a.passer(etat)).toBe("continuer");
  });

  it("second tour : le fichier a changé, la mesure est refaite", async () => {
    const a = aligneur();
    const etat = livre();
    await a.passer(etat);
    etat.habillage!.sortie!.fichierCle = "deux.mp4";
    etat.tour = 1;
    expect(await a.passer(etat)).toBe("attendre");
    expect(a.soumis.map((s) => s.source)).toEqual(["https://simulation.invalid/un.mp4", "https://simulation.invalid/deux.mp4"]);
    expect(a.soumis[1].id).not.toBe(a.soumis[0].id);
  });

  it("décalage de la piste montée : bloquant tant que le fichier livré n'a pas été mesuré", () => {
    const cadrage = { id: "c", statut: "termine" as const, essais: 0, resultat: { fichierCle: "m.mov", dureeSec: 5, controles: { version: VERSION_CONTROLES, decalageSynchroImages: 4 } } };
    const gravite = (travaux: EtatChaine["travaux"]) => livraisonChaine({ ...livre(), travaux }).alertes.find((x) => x.code === "synchronisation")?.gravite;
    const mesure = (resultat: Record<string, unknown>) => ({ cadrage, "synchro-livree": { id: "s", statut: "termine" as const, essais: 0, resultat } });
    expect(gravite({ cadrage })).toBe("bloquant");
    expect(gravite(mesure({}))).toBe("bloquant");
    expect(gravite(mesure({ synchro: null }))).toBe("bloquant");
    expect(gravite(mesure({ synchro: { ms: 12 } }))).toBe("attention");
  });
});
