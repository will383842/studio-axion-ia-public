/** X-06, étape 6 (fiche de la vidéo) : la phrase d'attente remplace le message d'échec, « Reprendre » reste. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AttenteFacecam, PhraseRelance } from "@/components/facecam/AttenteFacecam";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("@/app/(studio)/actions", () => ({ reessayerTravailAction: vi.fn() }));
vi.mock("@/hooks/useTravaux", () => ({ useTravaux: () => ({}) }));
vi.mock("@/components/videos/BoutonAnnuler", () => ({ BoutonAnnuler: () => null }));
vi.mock("@/components/videos/BoutonArreter", () => ({ BoutonArreter: () => null }));

const travail = { id: "t1", type: "fabrication", cibleId: "v1", statut: "echec", etapes: [], erreur: { messagePourWill: "Disque plein." } } as never;
const PHRASE = "Le serveur manque de place. Votre vidéo est gardée, le montage repartira seul.";

describe("attente et relance", () => {
  it("sans relance : le message d'échec d'aujourd'hui", () => {
    expect(renderToStaticMarkup(<AttenteFacecam initial={travail} />)).toContain("Disque plein.");
  });
  it("avec relance : la phrase à la place du message, le bouton reste", () => {
    const h = renderToStaticMarkup(<AttenteFacecam initial={travail} relance={PHRASE} />);
    expect(h).toContain(PHRASE);
    expect(h).not.toContain("Disque plein.");
    expect(h).toContain("<button");
  });
  it("montage jamais parti : la phrase seule, annoncée", () => {
    expect(renderToStaticMarkup(<PhraseRelance phrase={PHRASE} />)).toContain(`role="status"`);
  });
  it("la page lit l'attente (nulle réglage éteint) et la montre", () => {
    const page = readFileSync("src/app/(studio)/videos/[id]/page.tsx", "utf8");
    expect(page).toContain("attenteDeLaVideo(v.id)");
    expect(page).toContain("<PhraseRelance phrase={relance} />");
  });
});
