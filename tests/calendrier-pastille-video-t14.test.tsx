/** T14 · une vidéo se voit d'un coup d'œil : pastille ▶ « Vidéo » / « Reel » / « Short », durée si connue. Les images restent « Image ». */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteEntreeCalendrier, dureeLisible, libelleVideo, type EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const carte = (o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle: "c", jour: "2026-12-03", reseau: "linkedin", type: "video", etat: "programme", heure: "09:00", ...o });
const html = (e: EntreeCarte) => renderToStaticMarkup(<CarteEntreeCalendrier entree={e} />);

describe("pastille vidéo", () => {
  it("libellés par réseau", () => {
    expect(libelleVideo(carte())).toBe("Vidéo");
    expect(libelleVideo(carte({ reseau: "instagram", reel: true }))).toBe("Reel");
    expect(libelleVideo(carte({ reseau: "youtube-shorts" }))).toBe("Short");
    expect(libelleVideo(carte({ type: "image" }))).toBeNull();
  });
  it("la carte vidéo porte la pastille avec icône lecture et la durée connue", () => {
    const h = html({ ...carte({ reseau: "tiktok" }), media: { dureeSec: 45 } } as EntreeCarte);
    expect(h).toContain('data-video="Vidéo"');
    expect(h).toContain("45 s");
    expect(h).toContain("durée 45 s");
    expect(html(carte({ reseau: "youtube-shorts" }))).toContain('data-video="Short"');
    expect(html(carte({ reseau: "instagram", reel: true }))).toContain('data-video="Reel"');
  });
  it("sans durée connue : rien d'inventé", () => {
    const h = html(carte());
    expect(h).toContain("data-video");
    expect(h).not.toContain("data-duree");
    expect(dureeLisible(0)).toBeNull();
    expect(dureeLisible(65)).toBe("1 min 05");
  });
  it("image et carrousel gardent leur libellé, sans pastille vidéo", () => {
    expect(html(carte({ type: "image" }))).not.toContain("data-video");
    expect(html(carte({ type: "image" }))).toContain("Image");
    expect(html(carte({ type: "carrousel" }))).toContain("Carrousel");
    expect(html(carte({ type: "carrousel" }))).not.toContain("data-video");
  });
});
