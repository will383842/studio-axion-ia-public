/** SEO/GEO à l'envoi Zernio : fonction pure `appliquerSeoGeo`. Données fictives, aucun réseau. */
import { describe, expect, it, vi } from "vitest";
import { appliquerSeoGeo } from "@/fournisseurs/publication/zernio-seo";
import type { DemandeZernio } from "@/fournisseurs/publication/zernio-corps";

const DOM = "exemple.fr";
const base = (r: Partial<DemandeZernio> = {}): DemandeZernio =>
  ({ reseau: "pinterest", texte: "Description d'exemple pour une épingle utile aux dirigeants.", date: "2026-11-05T10:00:00Z", fichierCle: "x", cible: "acc:pin:111", cleEnvoi: "c".repeat(64), epingle: { titre: "Titre d'exemple", lien: "https://exemple.fr/page" }, ...r }) as DemandeZernio;
const reseau = (rs: string, r: Partial<DemandeZernio> = {}) => base({ reseau: rs, epingle: undefined, texte: "Première ligne d'exemple\nSuite du texte.", ...r } as Partial<DemandeZernio>);

describe("appliquerSeoGeo", () => {
  it("1. cas sans effet : même objet (story, domaine vide, aucun lien)", () => {
    const s = reseau("instagram", { story: true, premierCommentaire: "Voir https://exemple.fr/a" });
    expect(appliquerSeoGeo(s, { domaineSite: DOM })).toBe(s);
    const p = base();
    expect(appliquerSeoGeo(p, { domaineSite: "" })).toBe(p);
    expect(appliquerSeoGeo(p, { domaineSite: undefined })).toBe(p);
    const i = reseau("instagram");
    expect(appliquerSeoGeo(i, { domaineSite: DOM })).toBe(i);
  });
  it("2. Pinterest : UTM sur le lien seulement", () => {
    const d = base();
    const r = appliquerSeoGeo(d, { domaineSite: DOM });
    const u = new URL(r.epingle!.lien);
    expect(u.origin + u.pathname).toBe("https://exemple.fr/page");
    expect(u.searchParams.get("utm_source")).toBe("pinterest");
    expect(u.searchParams.get("utm_medium")).toBe("social");
    expect({ ...r, epingle: { ...r.epingle!, lien: "" } }).toEqual({ ...d, epingle: { ...d.epingle!, lien: "" } });
    expect(r.epingle!.titre).toBe(d.epingle!.titre);
    expect(r.texte).toBe(d.texte);
  });
  it("3. lien hors domaine ou sous-domaine : intact", () => {
    for (const lien of ["https://autre.com/p", "https://blog.exemple.fr/p", "http://exemple.fr/p"]) {
      const d = base({ epingle: { titre: "T", lien } });
      expect(appliquerSeoGeo(d, { domaineSite: DOM })).toBe(d);
    }
  });
  it("4. lien Pinterest au-delà de 2000 : lien d'origine ; sinon ≤ 2000", () => {
    const lien = "https://exemple.fr/p?q=" + "a".repeat(1950);
    const d = base({ epingle: { titre: "T", lien } });
    expect(appliquerSeoGeo(d, { domaineSite: DOM }).epingle!.lien).toBe(lien);
    expect(appliquerSeoGeo(base(), { domaineSite: DOM }).epingle!.lien.length).toBeLessThanOrEqual(2000);
  });
  it("5. commentaire écrit : seuls les liens du site reçoivent les UTM", () => {
    const d = reseau("instagram", { premierCommentaire: "Voir https://exemple.fr/a, ou https://autre.com/b et https://blog.exemple.fr/c." });
    const r = appliquerSeoGeo(d, { domaineSite: DOM });
    expect(r.premierCommentaire).toContain("https://exemple.fr/a?utm_source=instagram&utm_medium=social&utm_campaign=");
    expect(r.premierCommentaire).toContain(", ou https://autre.com/b et https://blog.exemple.fr/c.");
    expect(r.texte).toBe(d.texte);
  });
  it("6. sans commentaire + lienCible : posé, sous les plafonds", () => {
    for (const [rs, max] of [["instagram", 2200], ["facebook", 2000], ["linkedin", 1250]] as const) {
      const r = appliquerSeoGeo(reseau(rs), { domaineSite: DOM, lienCible: "https://exemple.fr/guide" });
      expect(r.premierCommentaire).toContain(`utm_source=${rs}`);
      expect(r.premierCommentaire!.length).toBeLessThanOrEqual(max);
    }
    const hors = reseau("facebook");
    expect(appliquerSeoGeo(hors, { domaineSite: DOM, lienCible: "https://autre.com/x" })).toBe(hors);
    expect(appliquerSeoGeo(base(), { domaineSite: DOM, lienCible: "https://exemple.fr/g" }).premierCommentaire).toBeUndefined();
  });
  it("7. sans lien : rien", () => {
    const d = reseau("linkedin", { premierCommentaire: "Un mot sans lien." });
    expect(appliquerSeoGeo(d, { domaineSite: DOM })).toBe(d);
  });
  it("8. story inchangée", () => {
    const d = reseau("facebook", { story: true });
    expect(appliquerSeoGeo(d, { domaineSite: DOM, lienCible: "https://exemple.fr/g" })).toBe(d);
  });
  it("9. TikTok et YouTube inchangés", () => {
    for (const rs of ["tiktok", "youtube-shorts"]) {
      const d = reseau(rs, { premierCommentaire: "https://exemple.fr/a" });
      expect(appliquerSeoGeo(d, { domaineSite: DOM, lienCible: "https://exemple.fr/g" })).toBe(d);
    }
  });
  it("10. déterminisme ; 31/12 23:30 UTC = 01/01 à Paris ; horloge ignorée", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2030-06-06T12:00:00Z"));
      const d = base({ date: "2026-12-31T23:30:00Z" });
      const a = appliquerSeoGeo(d, { domaineSite: DOM });
      vi.setSystemTime(new Date("2031-02-02T12:00:00Z"));
      const b = appliquerSeoGeo(d, { domaineSite: DOM });
      expect(a).toEqual(b);
      expect(new URL(a.epingle!.lien).searchParams.get("utm_campaign")).toMatch(/^2027-01-01-/);
    } finally {
      vi.useRealTimers();
    }
  });
  it("11. exception du service : demande inchangée", () => {
    const d = base({ date: "pas une date" });
    expect(appliquerSeoGeo(d, { domaineSite: DOM })).toBe(d);
    const e = base();
    Object.defineProperty(e, "texte", { get() { throw new Error("boum"); } });
    expect(appliquerSeoGeo(e, { domaineSite: DOM })).toBe(e);
  });
  it("12. aucune sortie ne contient un terme interdit", () => {
    const d = base({ epingle: { titre: "Grenoble : aucun gain garanti, lui-même, son équipe, Estonie, OÜ", lien: "https://exemple.fr/p" } });
    const sorties = [
      JSON.stringify(appliquerSeoGeo(d, { domaineSite: DOM }).epingle!.lien),
      JSON.stringify(appliquerSeoGeo(reseau("instagram", { texte: "Grenoble : aucun gain garanti, lui-même, son équipe, Estonie, OÜ" }), { domaineSite: DOM, lienCible: "https://exemple.fr/g" }).premierCommentaire),
    ];
    for (const s of sorties) expect(s).not.toMatch(/grenoble|aucun gain garanti|lui-même|son équipe|estonie|OÜ/i);
  });
  it("13. URL suivie de » ou ’ : adresse coupée avant, signe conservé", () => {
    const d = reseau("facebook", { premierCommentaire: "« Voir https://exemple.fr/a» puis https://exemple.fr/b’ et https://exemple.fr/c…" });
    const c = appliquerSeoGeo(d, { domaineSite: DOM }).premierCommentaire!;
    expect(c).toMatch(/https:\/\/exemple\.fr\/a\?utm_source=facebook[^\s»]*»/);
    expect(c).toMatch(/\/b\?utm_source=facebook[^\s’]*’/);
    expect(c).toMatch(/\/c\?utm_source=facebook[^\s…]*…$/);
  });
  it("14. UTM déjà présents : jamais écrasés ; chemin avec terme interdit : rien", () => {
    const deja = reseau("instagram", { premierCommentaire: "https://exemple.fr/a?utm_source=newsletter" });
    expect(appliquerSeoGeo(deja, { domaineSite: DOM })).toBe(deja);
    const pin = base({ epingle: { titre: "T", lien: "https://exemple.fr/a?utm_campaign=x" } });
    expect(appliquerSeoGeo(pin, { domaineSite: DOM })).toBe(pin);
    const gre = reseau("linkedin");
    expect(appliquerSeoGeo(gre, { domaineSite: DOM, lienCible: "https://exemple.fr/pme-grenoble" })).toBe(gre);
    const pg = base({ epingle: { titre: "T", lien: "https://exemple.fr/guide-grenoble" } });
    expect(appliquerSeoGeo(pg, { domaineSite: DOM })).toBe(pg);
  });
  it("15. termes interdits (dont « Williams seul ») : aucune sortie Facebook ni LinkedIn", () => {
    const sale = "Grenoble, aucun gain garanti, lui-même, son équipe, Estonie, OÜ, Williams seul";
    for (const rs of ["facebook", "linkedin"]) {
      const r = appliquerSeoGeo(reseau(rs, { texte: sale }), { domaineSite: DOM, lienCible: "https://exemple.fr/g" });
      expect(r.premierCommentaire).not.toMatch(/grenoble|aucun gain garanti|lui-même|son équipe|estonie|OÜ|williams seul/i);
    }
  });
  it("16. slug utm_campaign « williams-seul » : aucune sortie ne le porte ; chemins finissant par -et / -ou restent utilisables", () => {
    const r = appliquerSeoGeo(reseau("facebook", { texte: "Williams  seul", premierCommentaire: "Voir https://exemple.fr/a" }), { domaineSite: DOM });
    expect(r.premierCommentaire).not.toMatch(/williams[\s-]+seul/i);
    expect(r.premierCommentaire).toContain("utm_campaign=2026-11-05");
    const et = reseau("linkedin");
    expect(appliquerSeoGeo(et, { domaineSite: DOM, lienCible: "https://exemple.fr/pme-et" }).premierCommentaire).toContain("utm_source=linkedin");
    const ou = base({ epingle: { titre: "T", lien: "https://exemple.fr/guide-ou" } });
    expect(appliquerSeoGeo(ou, { domaineSite: DOM }).epingle?.lien).toContain("utm_source=pinterest");
  });
  it("17. titre « Williams, seul » / « Aucun gain : garanti » : slug interdit détecté, utm_campaign = date seule", () => {
    for (const [titre, re] of [
      ["Williams, seul", /williams[\s-]+seul/i],
      ["Aucun gain : garanti", /aucun[\s-]+gain[\s-]+garanti/i],
    ] as const) {
      const r = appliquerSeoGeo(base({ epingle: { titre, lien: "https://exemple.fr/page" } }), { domaineSite: DOM });
      expect(new URL(r.epingle!.lien).searchParams.get("utm_campaign")).toBe("2026-11-05");
      expect(JSON.stringify(r)).not.toMatch(re);
      const f = appliquerSeoGeo(reseau("facebook", { texte: `${titre}\nSuite du texte.`, premierCommentaire: "Voir https://exemple.fr/a" }), { domaineSite: DOM });
      expect(f.premierCommentaire).toMatch(/utm_campaign=2026-11-05$/);
      expect(JSON.stringify(f)).not.toMatch(re);
    }
  });
});
