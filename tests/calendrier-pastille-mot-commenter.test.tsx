import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { entreeDepuisPublication, type PublicationApercu } from "@/components/calendrier/apercu-reseau";
import { pastillesDesEntrees } from "@/components/calendrier/rangees-calendrier";
import { CarteEntreeCalendrier } from "@/components/calendrier/CarteEntreeCalendrier";
import { ApercuPublication } from "@/components/calendrier/ApercuPublication";

const pub = (o: Partial<PublicationApercu> = {}): PublicationApercu => ({ id: "p1", reseau: "instagram", statut: "programme", date: "2026-12-03T10:00:00.000Z", texte: "Texte", ...o });
const pastilleDe = (o: Partial<PublicationApercu>) => {
  const e = entreeDepuisPublication(pub(o));
  return { e, p: pastillesDesEntrees([e]).get(e.cle) };
};

describe("T13 pastille « mot : X »", () => {
  it("présente sur Instagram et Facebook avec un mot lié, sans état du guide", () => {
    for (const reseau of ["instagram", "facebook"]) {
      const { e, p } = pastilleDe({ reseau, motCommentaire: "guide" });
      expect(p?.mot?.etiquette).toBe("mot : GUIDE");
      const html = renderToStaticMarkup(<CarteEntreeCalendrier entree={e} pastilles={p} />);
      expect(html).toContain("mot : GUIDE");
      expect(html).toMatch(/aria-label="[^"]*mot : GUIDE/);
      expect(html).not.toMatch(/prêt|envoyé|allumé|guide trouvé|MANQUANT|à vérifier|Aucun guide associé/);
      expect(html).not.toContain("à vérifier");
    }
  });
  it("absente sans mot, et sur TikTok, Pinterest, YouTube, story", () => {
    expect(pastilleDe({ motCommentaire: undefined }).p?.mot).toBeUndefined();
    for (const reseau of ["tiktok", "pinterest", "youtube"]) expect(pastilleDe({ reseau, motCommentaire: "GUIDE" }).p?.mot).toBeUndefined();
    expect(pastilleDe({ motCommentaire: "GUIDE", story: true }).p?.mot).toBeUndefined();
    for (const o of [{ statut: "echec" }, { via: "simulation" }, { reseau: "facebook", story: true }] as Partial<PublicationApercu>[]) {
      const { e, p } = pastilleDe({ motCommentaire: "GUIDE", ...o });
      expect(e.mot).toBeUndefined();
      expect(p?.mot).toBeUndefined();
    }
    expect(pastilleDe({ motCommentaire: "GUIDE", retireeLe: "2026-12-01T00:00:00.000Z" }).p?.mot).toBeUndefined();
  });
  it("l'aperçu reçoit le mot ; pas de mot : « Aucun mot-clé »", () => {
    const aperçu = (o: Partial<PublicationApercu>) =>
      renderToStaticMarkup(<ApercuPublication entree={entreeDepuisPublication(pub(o))} aujourdhui="2026-12-02" onPrecedente={() => {}} onSuivante={() => {}} onFermer={() => {}} onChangerDate={() => {}} />);
    expect(aperçu({ motCommentaire: "guide" })).toContain("Mot-clé : GUIDE");
    expect(aperçu({ motCommentaire: "guide" })).not.toContain("Aucun guide associé");
    expect(aperçu({ motCommentaire: "guide" })).toContain("Guide : non vérifié");
    expect(aperçu({})).toContain("Aucun mot-clé");
    for (const reseau of ["tiktok", "pinterest", "youtube"]) expect(aperçu({ reseau })).not.toContain("Mot-clé :");
  });
});
