/** X-10 : un arrêt du montage montre ses boutons partout ; `detaille` (page unique) ajoute l'état et « Votre prise ». */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AttenteFacecam } from "@/components/facecam/AttenteFacecam";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("@/app/(studio)/actions", () => ({ reessayerTravailAction: vi.fn() }));
vi.mock("@/app/(studio)/videos/actions-facecam", () => ({}));
vi.mock("@/hooks/useTravaux", () => ({ useTravaux: () => ({}) }));
vi.mock("@/components/videos/BoutonAnnuler", () => ({ BoutonAnnuler: () => null }));
vi.mock("@/components/videos/BoutonArreter", () => ({ BoutonArreter: () => null }));

const travail = (plus: Record<string, unknown>) => ({ id: "t1", type: "fabrication", cibleId: "v1", statut: "echec", etapes: [], erreur: { messagePourWill: "Panne." }, ...plus }) as never;
const arret = travail({ parametres: { chaine: { echec: { motif: "aucune-voix" } } } });
const avis = travail({ statut: "en_cours", parametres: { chaine: { constatsPrise: [{ id: "son-vent", source: "son", message: "Du vent.", gestes: [{ id: "prise-monter", libelle: "Monter quand même" }] }] } } });
const html = (t: never, detaille?: boolean) => renderToStaticMarkup(<AttenteFacecam initial={t} detaille={detaille} />);

describe("attente du montage", () => {
  it("arrêt du montage : ses boutons, même sur la fiche, sans « Reprendre » qui échouerait", () => {
    const h = html(arret);
    expect(h).toContain("Livrer sans montage");
    expect(h).not.toContain("Reprendre");
  });
  it("arrêt sur l'écran détaillé : la phrase une seule fois, et rien ne propose de « reprendre »", () => {
    const h = html(arret, true);
    expect(h.split("Aucune voix entendue")).toHaveLength(2);
    expect(h).not.toContain("Vous pouvez reprendre");
    expect(h).toContain("Choisissez comment continuer avec les boutons ci-dessus.");
  });
  it("panne ordinaire : l'écran d'aujourd'hui", () => {
    const h = html(travail({}));
    expect(h).toContain("Reprendre");
    expect(h).not.toContain("Livrer sans montage");
  });
  it("les avis de la prise n'apparaissent que sur l'écran détaillé", () => {
    expect(html(avis)).not.toContain("Du vent.");
    const h = html(avis, true);
    expect(h).toContain("Du vent.");
    expect(h).toContain("Monter quand même");
    expect(h).toContain(`aria-live="polite"`);
  });
});
