/**
 * TC1 · l'aperçu d'une entrée de créneau pas encore partie montre le texte et le premier commentaire À CORRIGER (au lieu du
 * premier commentaire en lecture seule). Le premier commentaire n'existe que là où il part chez Zernio. Aucun appel réel.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(studio)/calendrier/actions", () => ({ enregistrerFicheEntreeAction: vi.fn(), lireFicheEntreeAction: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));

const { ApercuPublication } = await import("@/components/calendrier/ApercuPublication");
type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;

const AUJOURDHUI = "2026-11-11";
const entree = (sur: Partial<Entree> = {}): Entree => ({
  cle: "creneau:c1|facebook", jour: "2026-11-12", reseau: "facebook", type: "video", etat: "a_valider", heure: "09:00",
  titre: "Titre fictif", texte: "Texte fictif", premierCommentaire: "Commentaire fictif", media: { genre: "video", url: "https://exemple.fr/v.mp4" },
  ...sur,
});
const panneau = (e: Entree) =>
  renderToStaticMarkup(<ApercuPublication entree={e} aujourdhui={AUJOURDHUI} onPrecedente={() => {}} onSuivante={() => {}} onFermer={() => {}} onChangerDate={() => {}} />);
const TEXTE = /data-champ-texte/;
const COMMENTAIRE = /data-champ-premier-commentaire/;

describe("TC1 · EditerTexteEntree dans l'aperçu", () => {
  it("créneau proposé sur Facebook : champ texte ET champ premier commentaire, avec la phrase de nouvelle validation", () => {
    const h = panneau(entree());
    expect(h).toMatch(TEXTE);
    expect(h).toMatch(COMMENTAIRE);
    expect(h.replace(/&#x27;/g, "'")).toContain("Le texte changé doit être validé de nouveau : rien ne part avant votre clic sur Valider.");
    expect(h).toContain("Enregistrer");
  });

  it("Instagram : les deux champs", () => {
    const h = panneau(entree({ cle: "creneau:c1|instagram", reseau: "instagram" }));
    expect(h).toMatch(TEXTE);
    expect(h).toMatch(COMMENTAIRE);
  });

  it("TikTok, YouTube, Pinterest : le texte, pas de champ premier commentaire", () => {
    for (const reseau of ["tiktok", "youtube", "pinterest"] as const) {
      const h = panneau(entree({ cle: `creneau:c1|${reseau}`, reseau }));
      expect(h, reseau).toMatch(TEXTE);
      expect(h, reseau).not.toMatch(COMMENTAIRE);
    }
  });

  it("entrée publiée, passée, programmée ou née d'une publication : aucun champ", () => {
    expect(panneau(entree({ etat: "publie" }))).not.toMatch(TEXTE);
    expect(panneau(entree({ jour: "2026-11-10" }))).not.toMatch(TEXTE);
    expect(panneau(entree({ etat: "programme" }))).not.toMatch(TEXTE);
    expect(panneau(entree({ cle: "publication:p1|facebook" }))).not.toMatch(TEXTE);
  });
});
