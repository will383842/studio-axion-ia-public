/** « Votre vidéo » : bilan (X-11) et compte rendu (X-20) posés. Sans ces données, l'écran reste celui d'avant. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { VotreVideoFacecam } from "@/components/facecam/VotreVideoFacecam";
import { controlerEcran, ECRANS_SUIVIS } from "./garde-contrat-ecran";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/videos/v1" }));
vi.mock("@/app/(studio)/videos/actions-facecam", () => ({}));
vi.mock("@/components/facecam/FilMonteur", () => ({ FilMonteur: () => null }));
vi.mock("@/components/facecam/FormatsFacecam", () => ({ FormatsFacecam: () => null }));
vi.mock("@/components/facecam/CartesVideoFacecam", () => ({ CartesVideoFacecam: () => null }));

const bilan = { phrase: "Tout est vérifié.", lignes: [{ cle: "duree", etat: "bon", titre: "Durée", message: "La durée est bonne." }], defauts: 0, casesACocher: [] };
const compteRendu = { coupe: null, ajoute: [], pasPuFaire: [], inconnu: [], aSurveiller: [], cout: "Cette vidéo a coûté environ 8 centimes.", phrase: "3 passages coupés." };
const vue = (plus: Record<string, unknown> = {}) =>
  ({
    resumeCoupes: { phrase: "3 passages retirés", details: [] },
    coupes: [],
    consignes: [],
    image: { lumiere: "juste", couleurs: "juste", mine: "juste", dents: "juste" },
    passages: [{ id: "p1", type: "effet", debutSec: 0, finSec: 1, effetRate: true }],
    cartes: [],
    fil: [],
    exemples: [],
    exemplesEffets: [],
    avecVersionAvant: false,
    lookAValider: false,
    phraseCout: "Cette vidéo a coûté environ 8 centimes.",
    ...plus,
  }) as never;
const html = (v: Record<string, unknown> = {}, possible = true) => renderToStaticMarkup(<VotreVideoFacecam videoId="v1" vue={vue(v)} possible={possible} />);

describe("pose du bilan et du compte rendu", () => {
  it("sans bilan ni compte rendu : résumé des coupes, effet raté et coût comme avant", () => {
    const h = html();
    expect(h).not.toContain("Contrôle de la vidéo");
    expect(h).not.toContain("Compte rendu du montage");
    expect(h).toContain("3 passages retirés");
    expect(h).toContain("Effet non réussi");
    expect(h).toContain("8 centimes");
  });

  it("le bilan est au-dessus du résumé des coupes ; en fabrication, il le dit", () => {
    const h = html({ bilan });
    expect(h.indexOf("Tout est vérifié.")).toBeLessThan(h.indexOf("3 passages retirés"));
    expect(h).not.toContain("Contrôle de la version actuelle.");
    expect(html({ bilan }, false)).toContain("Contrôle de la version actuelle.");
  });

  it("compte rendu : sous le bilan, et rien n'est dit deux fois", () => {
    const h = html({ bilan, compteRendu });
    expect(h.indexOf("Tout est vérifié.")).toBeLessThan(h.indexOf("3 passages coupés."));
    expect(h).not.toContain("3 passages retirés");
    expect(h).not.toContain("Effet non réussi");
    expect(h.split("8 centimes")).toHaveLength(2);
  });

  it("le bilan est sous le contrat d'écran ; la page cache l'ancienne carte qualité quand il existe", () => {
    const f = "src/components/facecam/BilanFin.tsx";
    expect(ECRANS_SUIVIS).toContain(f);
    expect(controlerEcran(f, readFileSync(f, "utf8"))).toEqual([]);
    expect(readFileSync("src/app/(studio)/videos/[id]/page.tsx", "utf8")).toContain("{d.noteQualite && !facecam?.bilan && <CarteQualite note={d.noteQualite} />}");
  });
});
