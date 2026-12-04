/**
 * CAL-UX-E · tiroir complet et changement de date partagé : « + » sur un jour à venir (absent d'un jour passé) avec
 * lien vers la vue Jour, « Dupliquer » et « Retirer… » dans le tiroir, libellé de format lisible, aucun défilement
 * automatique de l'agenda. Sans DOM : rendu serveur, données fictives.
 */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(studio)/calendrier/actions/dupliquer", () => ({ dupliquerEntree: vi.fn() }));

const { ApercuPublication, SemaineAvecApercu } = await import("@/components/calendrier/ApercuPublication");
const { libelleFormatVisuel } = await import("@/components/calendrier/apercu-reseau");
type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;

const AUJOURDHUI = "2026-11-11"; // mercredi ; semaine du 9 au 15 novembre
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el).replace(/&#x27;/g, "'");
const entree = (sur: Partial<Entree> = {}): Entree => ({ cle: "publication:pub_1|linkedin", jour: "2026-11-13", reseau: "linkedin", type: "image", etat: "programme", heure: "09:30", texte: "Texte fictif", ...sur });
const tiroir = (e: Entree) => html(<ApercuPublication entree={e} aujourdhui={AUJOURDHUI} onPrecedente={() => 0} onSuivante={() => 0} onFermer={() => 0} onChangerDate={() => 0} />);

describe("CAL-UX-E · « + » de la semaine", () => {
  const semaine = html(<SemaineAvecApercu entrees={[]} semaineDu={AUJOURDHUI} aujourdhui={AUJOURDHUI} suiteJour="&reseaux=linkedin" />);
  it("un jour à venir a son « + », qui ouvre la vue Jour avec le réseau et garde les filtres", () => {
    expect(semaine).toContain("Ajouter sur LinkedIn, ");
    expect(semaine).toContain('href="/calendrier?vue=jour&amp;date=2026-11-13&amp;reseaux=linkedin&amp;ajout=linkedin"');
  });
  it("un jour passé n'a aucun « + »", () => {
    expect(semaine).not.toContain("date=2026-11-09&amp;reseaux=linkedin&amp;ajout=");
    expect(semaine).not.toContain("date=2026-11-10&amp;reseaux=linkedin&amp;ajout=");
  });
  it("le titre d'un jour ouvre la vue Jour avec les filtres", () => {
    expect(semaine).toContain('href="/calendrier?vue=jour&amp;date=2026-11-12&amp;reseaux=linkedin"');
  });
  it("sans suiteJour : ni lien de jour ni « + » (rendu d'avant)", () => {
    const sans = html(<SemaineAvecApercu entrees={[]} semaineDu={AUJOURDHUI} aujourdhui={AUJOURDHUI} />);
    expect(sans).not.toContain("&amp;ajout=");
    expect(sans).not.toContain("Ajouter sur");
  });
});

describe("CAL-UX-E · le tiroir", () => {
  it("« Dupliquer » est visible dans le tiroir", () => {
    expect(tiroir(entree())).toContain("Dupliquer");
  });
  it("les gestes de retrait sont sous un seul bouton « Retirer… » qui explique le choix", () => {
    const m = tiroir(entree());
    expect(m.match(/<summary[^>]*>Retirer…<\/summary>/g)).toHaveLength(1);
    expect(m).toContain("Chaque choix explique ce qui change");
  });
  it("aucun retrait possible : pas de bouton « Retirer… »", () => {
    expect(tiroir(entree({ etat: "publie" }))).not.toContain("Retirer…");
  });
  it("les boutons du haut font 44 px sur téléphone et 38 px sur ordinateur", () => {
    const m = tiroir(entree());
    for (const mot of ["Précédente", "Suivante", "Fermer"]) expect(m).toMatch(new RegExp(`class="[^"]*min-h-11 lg:min-h-\\[38px\\][^"]*"[^>]*>(?:<svg.*?</svg>)? ?${mot}`));
  });
  it("le cadre est dit en mots : « Format vertical (9:16) »", () => {
    const m = tiroir(entree({ media: { genre: "video", ratio: "9:16" } as Entree["media"] }));
    expect(m).toContain("Format vertical (9:16)");
    expect(m).not.toContain("Cadre :");
  });
  it("libellés lisibles pour les autres formats", () => {
    expect(libelleFormatVisuel("1:1")).toBe("Format carré (1:1)");
    expect(libelleFormatVisuel("4:5")).toBe("Format portrait (4:5)");
    expect(libelleFormatVisuel("16:9")).toBe("Format paysage (16:9)");
    expect(libelleFormatVisuel("3:2")).toBe("Format 3:2");
  });
});

describe("CAL-UX-E · l'agenda ne défile pas tout seul", () => {
  const agenda = readFileSync("src/components/calendrier/VueAgenda.tsx", "utf8");
  it("aucun scrollIntoView ni effet de défilement", () => {
    expect(agenda).not.toContain("scrollIntoView");
    expect(agenda).not.toContain("useEffect");
  });
  it("« Aucune publication avec ces filtres » se base sur la liste non filtrée", () => {
    expect(agenda).toMatch(/masque = duJour\.length === 0 && liste\.some/);
  });
});
