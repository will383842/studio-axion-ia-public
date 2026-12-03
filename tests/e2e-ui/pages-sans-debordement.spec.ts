/**
 * PAGES SANS DÉBORDEMENT (simulation : base en mémoire, aucun appel réel).
 * Chaque page de la console, à 7 largeurs (du 17 pouces au mobile), ne doit avoir :
 *  - aucun défilement horizontal du document ;
 *  - aucun texte plus large que sa boîte (hors points de suspension voulus, line-clamp et zones à défilement) ;
 *  - aucun élément qui sort de son parent (hors éléments positionnés et zones à défilement).
 * Pas le calendrier ni /mots (zones d'autres routines).
 * Lancer : E2E_MDP=… pnpm test:e2e-ui -- tests/e2e-ui/pages-sans-debordement.spec.ts
 * (le projet « bureau » du fichier de config suffit ; la largeur est fixée dans chaque test).
 */
import { expect, test, type Page } from "@playwright/test";

const MDP = process.env.E2E_MDP;

const LARGEURS = [
  { l: 1920, h: 1080 },
  { l: 1536, h: 864 },
  { l: 1440, h: 900 },
  { l: 1366, h: 768 },
  { l: 1280, h: 800 },
  { l: 768, h: 1024 },
  { l: 390, h: 844 },
];

const PAGES = ["/", "/nouvelle", "/ecrire", "/ecrire/voix", "/videos", "/videos/v-03", "/carrousels", "/infographies", "/a-publier", "/a-traiter", "/mesures", "/personnages", "/bibliotheque", "/reglages"];

type Probleme = { genre: string; element: string; detail: string };

/** Exécuté dans la page : liste les débordements. */
function mesurer(): Probleme[] {
  const problemes: Probleme[] = [];
  const vue = window.innerWidth;
  const doc = document.documentElement;
  if (doc.scrollWidth > vue) problemes.push({ genre: "document", element: "html", detail: `scrollWidth ${doc.scrollWidth} > ${vue}` });

  const decrire = (e: Element) => {
    const t = (e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    const cls = typeof e.className === "string" ? e.className.split(/\s+/).slice(0, 4).join(".") : "";
    return `${e.tagName.toLowerCase()}${cls ? "." + cls : ""} « ${t} »`;
  };
  const defile = (cs: CSSStyleDeclaration) => /(auto|scroll)/.test(cs.overflowX);
  const coupe = (cs: CSSStyleDeclaration) => defile(cs) || cs.overflowX === "hidden" || cs.overflowX === "clip";

  const tous = [...document.body.querySelectorAll("*")];
  for (const e of tous) {
    if (e.closest("script,style,svg,noscript,[aria-hidden='true'],[inert],.sr-only,next-route-announcer,nextjs-portal")) continue;
    const el = e as HTMLElement;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || cs.display === "contents") continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    // Texte réservé aux lecteurs d'écran (sr-only à partir d'un seuil) ou contenu d'un <details> refermé : non visibles.
    if (el.clientWidth <= 1 && el.clientHeight <= 1) continue;
    const details = el.closest("details");
    if (details && !details.open && !el.closest("summary")) continue;
    // Dans une zone fixe ou un défilement horizontal voulu : on ne juge pas.
    let ignore = false;
    for (let a: HTMLElement | null = el; a && a !== document.body; a = a.parentElement) {
      const c = getComputedStyle(a);
      if (c.position === "fixed" || c.position === "sticky") {
        // fixe/collant : jugé seulement s'il est visible dans la vue (menu replié hors écran = ignoré)
        const ra = a.getBoundingClientRect();
        if (ra.right <= 0 || ra.left >= vue || c.opacity === "0" || c.pointerEvents === "none") ignore = true;
      }
      if (a !== el && defile(c)) ignore = true;
      if (a.hasAttribute("data-debordement-ok")) ignore = true;
    }
    if (ignore) continue;

    // 1) Texte plus large que sa boîte.
    const aDuTexte = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "");
    if (aDuTexte && el.scrollWidth > el.clientWidth + 1 && !defile(cs) && cs.display !== "inline") {
      // Seuls les points de suspension sur UNE ligne sont voulus ; un line-clamp ne coupe pas un mot trop long (il faut break-words).
      const points = cs.textOverflow === "ellipsis";
      if (!points) problemes.push({ genre: "texte-deborde", element: decrire(el), detail: `scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}` });
    }
    // 2) Sort de l'écran.
    if (aDuTexte && (r.right > vue + 1 || r.left < -1)) problemes.push({ genre: "hors-ecran", element: decrire(el), detail: `gauche ${Math.round(r.left)} droite ${Math.round(r.right)} (vue ${vue})` });
    // 3) Sort de son parent.
    const p = el.parentElement;
    if (p && p !== document.body && !defile(cs) && cs.position !== "absolute" && cs.position !== "fixed" && cs.position !== "sticky") {
      const cp = getComputedStyle(p);
      if (!coupe(cp) && cp.display !== "contents") {
        let rp = p.getBoundingClientRect();
        // Marge négative voulue DANS une carte (zone de survol qui rogne le rembourrage) : on juge par rapport à la carte.
        if (parseFloat(cs.marginLeft) < 0 || parseFloat(cs.marginRight) < 0) {
          for (let a: HTMLElement | null = p; a && a !== document.body; a = a.parentElement) {
            const ca = getComputedStyle(a);
            if (parseFloat(ca.borderLeftWidth) > 0 || ca.backgroundColor !== "rgba(0, 0, 0, 0)" || coupe(ca)) {
              rp = a.getBoundingClientRect();
              break;
            }
          }
        }
        if (rp.width > 0 && (r.right > rp.right + 1 || r.left < rp.left - 1)) problemes.push({ genre: "sort-du-parent", element: decrire(el), detail: `enfant ${Math.round(r.left)}→${Math.round(r.right)} parent ${Math.round(rp.left)}→${Math.round(rp.right)}` });
      }
    }
  }
  return problemes;
}

async function seConnecter(page: Page) {
  test.skip(!MDP, "E2E_MDP manquant");
  await page.goto("/connexion");
  await page.getByLabel("Mot de passe", { exact: true }).fill(MDP!);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/connexion"), { timeout: 30_000 }), page.getByRole("button", { name: "Entrer" }).click()]);
}

test.describe("pages sans débordement", () => {
  test.beforeEach(async ({ page }) => {
    await seConnecter(page);
  });

  for (const { l, h } of LARGEURS) {
    test(`${l}×${h}`, async ({ page }) => {
      test.setTimeout(420_000);
      await page.setViewportSize({ width: l, height: h });
      const bilan: string[] = [];
      for (const chemin of PAGES) {
        await page.goto(chemin, { waitUntil: "load" });
        await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => {});
        await page.waitForTimeout(400);
        const problemes = await page.evaluate(mesurer);
        for (const p of problemes) bilan.push(`${chemin} [${p.genre}] ${p.element} — ${p.detail}`);
      }
      expect(bilan, `Débordements à ${l} px :\n${bilan.join("\n")}`).toEqual([]);
    });
  }

  test("mobile 390 px : le menu replié ne fait pas défiler la page et les boutons de l'en-tête sont assez grands", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const petits = await page.evaluate(() => {
      const res: string[] = [];
      for (const e of document.querySelectorAll("header button, header a, nav a, nav button")) {
        const r = (e as HTMLElement).getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.height < 43.5 || r.width < 43.5) res.push(`${e.tagName} ${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 30)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      return res;
    });
    expect(petits).toEqual([]);
  });
});
