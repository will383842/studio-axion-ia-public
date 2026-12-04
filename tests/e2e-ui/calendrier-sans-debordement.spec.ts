/**
 * CALENDRIER — RIEN NE DÉBORDE (simulation : base en mémoire, aucun appel réel).
 * Vues Semaine et Mois, aux sept largeurs d'écran (de 17 pouces à téléphone), avec des publications aux textes très longs
 * et un mot géant sans espace. Le test ÉCHOUE si :
 *  - la page défile en largeur ;
 *  - un texte est plus large que sa boîte (hors points de suspension voulus et zones qui défilent exprès) ;
 *  - un élément sort de la boîte qui le contient (hors zones qui défilent).
 * Lancer : `E2E_MDP=… pnpm exec playwright test -c playwright.ui.config.ts calendrier-sans-debordement --project=bureau`
 * (les largeurs sont fixées par le test lui-même, le projet ne sert qu'à choisir le navigateur).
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

const TEXTE_LONG = "Ce qu'un apporteur d'affaires reçoit quand il recommande un service à son entourage, expliqué simplement et sans jargon pour tout le monde.";
const MOT_GEANT = "Supercalifragilisticexpialidocious".repeat(4);

async function seConnecter(page: Page) {
  test.skip(!MDP, "E2E_MDP manquant");
  await page.goto("/connexion");
  await page.getByLabel("Mot de passe", { exact: true }).fill(MDP!);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/connexion"), { timeout: 30_000 }), page.getByRole("button", { name: "Entrer" }).click()]);
}

/** Jour de Paris (AAAA-MM-JJ) décalé de `n` jours. */
function jourParis(n: number): string {
  const d = new Date(Date.now() + n * 86_400_000);
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(d);
}

/** Ajoute (vue Jour) une publication « Proposée » dont le texte est long, avec un mot géant. Les réseaux d'essai : un par appel. */
async function ajouterAvecTexteLong(page: Page, jour: string, reseau: string, texte: string) {
  await page.goto(`/calendrier?vue=jour&date=${jour}`);
  await page.getByRole("button", { name: "+ Ajouter ce jour-là" }).click();
  await page.getByRole("radio", { name: reseau, exact: true }).check();
  await page.getByRole("button", { name: "Proposer le texte et le premier commentaire" }).click();
  const zone = page.locator("form textarea").first();
  await zone.waitFor({ timeout: 30_000 });
  await zone.fill(texte);
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  // Deux publications proches : le formulaire demande une confirmation, on la donne.
  const confirmer = page.getByRole("button", { name: "Ajouter quand même" });
  await confirmer.or(page.getByRole("status").filter({ hasText: /Ajouté|ajoutées/ })).first().waitFor({ timeout: 30_000 });
  if (await confirmer.isVisible()) await confirmer.click();
  await expect(page.getByRole("status").filter({ hasText: /Ajouté|ajoutées/ })).toBeVisible({ timeout: 30_000 });
}

/** Mesures dans la page (exécutées dans le navigateur). Renvoie la liste des anomalies, vide si tout tient. */
function mesurer(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const anomalies: string[] = [];
    const racine = document.querySelector("main") as HTMLElement;
    const largeurFenetre = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > largeurFenetre) anomalies.push(`document : défile en largeur (${document.documentElement.scrollWidth} > ${largeurFenetre})`);

    const nom = (el: Element) => `${el.tagName.toLowerCase()}${(el as HTMLElement).dataset.carte ? `[carte]` : ""}.${[...el.classList].slice(0, 3).join(".")} « ${(el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)} »`;
    const defile = (el: Element) => {
      const s = getComputedStyle(el);
      return /(auto|scroll)/.test(s.overflowX);
    };
    const aTexteDirect = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "");

    for (const el of racine.querySelectorAll<HTMLElement>("*")) {
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden" || s.display === "contents") continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      // 1. Texte plus large que sa boîte.
      if (aTexteDirect(el) && el.scrollWidth > el.clientWidth + 1 && s.display !== "inline" && !defile(el)) {
        const volontaire = s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none" && s.webkitLineClamp !== "";
        if (!volontaire && !el.closest(".sr-only")) anomalies.push(`texte plus large que sa boîte : ${nom(el)} (${el.scrollWidth} > ${el.clientWidth})`);
      }
      // 2. Élément qui sort de la boîte qui le contient.
      // Marge négative voulue (zone de toucher élargie) : pas un débordement.
      if (parseFloat(s.marginLeft) < 0 || parseFloat(s.marginRight) < 0) continue;
      if (s.position === "absolute" || s.position === "fixed" || el.closest(".sr-only")) continue;
      let parent = el.parentElement;
      while (parent && getComputedStyle(parent).display === "contents") parent = parent.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) continue;
      // Le contenu d'une zone qui défile exprès (tableau de la semaine) peut dépasser de sa zone ; ses enfants, eux, doivent tenir dans leur propre boîte.
      if (defile(parent)) continue;
      const p = parent.getBoundingClientRect();
      if (r.right > p.right + 1.5 || r.left < p.left - 1.5) anomalies.push(`sort de son parent : ${nom(el)} (${Math.round(r.left)}→${Math.round(r.right)} dans ${Math.round(p.left)}→${Math.round(p.right)}) parent ${nom(parent)}`);
    }
    return [...new Set(anomalies)].slice(0, 30);
  });
}

test.describe("Calendrier : aucun texte ne déborde", () => {
  test.beforeEach(async ({ page }) => {
    await seConnecter(page);
  });

  test("Semaine et Mois aux sept largeurs, avec des textes très longs", async ({ page }) => {
    test.setTimeout(600_000);
    // Données d'essai : des textes longs sur plusieurs réseaux (jours à venir : l'ajout dans le passé est refusé).
    await page.setViewportSize({ width: 1440, height: 900 });
    await ajouterAvecTexteLong(page, jourParis(1), "LinkedIn", `${MOT_GEANT} ${TEXTE_LONG} ${TEXTE_LONG}`);
    await ajouterAvecTexteLong(page, jourParis(2), "Instagram", `${TEXTE_LONG} ${MOT_GEANT}`);

    const bilan: string[] = [];
    for (const { l, h } of LARGEURS) {
      await page.setViewportSize({ width: l, height: h });
      for (const [vue, adresse] of [["Semaine", "/calendrier"], ["Mois", "/calendrier?vue=mois"]] as const) {
        await page.goto(adresse);
        await page.waitForLoadState("networkidle");
        await expect(page.locator("main")).toBeVisible();
        const anomalies = await mesurer(page);
        if (anomalies.length) {
          await page.screenshot({ path: `test-results/calendrier-${vue}-${l}.png`, fullPage: true });
          bilan.push(`${vue} ${l} px : ${anomalies.length} anomalie(s)\n   - ${anomalies.join("\n   - ")}`);
        }
      }
    }
    expect(bilan, bilan.join("\n")).toEqual([]);
  });

  test("« À relancer » aux sept largeurs", async ({ page }) => {
    const bilan: string[] = [];
    for (const { l, h } of LARGEURS) {
      await page.setViewportSize({ width: l, height: h });
      await page.goto("/calendrier/a-relancer");
      await page.waitForLoadState("networkidle");
      const anomalies = await mesurer(page);
      if (anomalies.length) bilan.push(`À relancer ${l} px : ${anomalies.join(" | ")}`);
    }
    expect(bilan, bilan.join("\n")).toEqual([]);
  });
});
