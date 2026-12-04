/**
 * CALENDRIER · IMPORT MANUEL, essais d'écran de bout en bout (lot 10, scénarios E1 à E28 de l'audit).
 * Studio en SIMULATION (base en mémoire, fournisseurs simulés, aucun appel réel) : rien de réel ne part, jamais.
 * Mobile 390 px puis bureau 1440 px, sur le même serveur.
 *
 * Lancer (serveur de développement en simulation, comme cas-concret.spec.ts) :
 *   STUDIO_SANS_BASE=1 STUDIO_VEILLE=0 SESSION_SECRET=… STUDIO_PASSWORD_HASH_B64=… pnpm exec next dev -p 3100
 *   E2E_MDP=… pnpm test:e2e-ui -- tests/e2e-ui/calendrier-import-manuel.spec.ts
 * Prérequis : `ffmpeg` (fabrique les images et les vidéos d'essai, quelques Ko chacune, dans tests/e2e-ui/fichiers-import/,
 * dossier créé à l'exécution et ignoré par git).
 *
 * Ce que l'écran permet de vérifier : la phrase « Programmé… », la carte « Programmée » dans la vue Jour, le retrait,
 * le retour dans « À placer ». Le brouillon chez le diffuseur simulé n'a pas de lecture à l'écran (interrupteurs d'envoi
 * fermés, aucune route de lecture) : l'envoi n'est donc contrôlé qu'à travers la phrase du Studio.
 * Rejouabilité : chaque scénario prend son propre jour (à partir de J+12), sans supposer le calendrier vide.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

const MDP = process.env.E2E_MDP;
const DOSSIER = join(process.cwd(), "tests/e2e-ui/fichiers-import");

/* ───────────────────────── fichiers d'essai, fabriqués à l'exécution ───────────────────────── */

function ffmpeg(...args: string[]) {
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args], { stdio: "pipe" });
}
const jpeg = (nom: string, l: number, h: number, couleur: string) => ffmpeg("-f", "lavfi", "-i", `color=c=${couleur}:s=${l}x${h}`, "-frames:v", "1", join(DOSSIER, nom));
const mp4 = (nom: string, l: number, h: number, secondes: number, cadence: number) =>
  ffmpeg("-f", "lavfi", "-i", `color=c=teal:s=${l}x${h}:r=${cadence}`, "-t", String(secondes), "-pix_fmt", "yuv420p", "-c:v", "libx264", "-g", "30", join(DOSSIER, nom));

/** PDF de `pages` pages, valide (table des références calculée). */
function pdf(nom: string, pages: number) {
  const objets: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${3 + i} 0 R`).join(" ")}] /Count ${pages} >>`];
  for (let i = 0; i < pages; i++) objets.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>");
  let corps = "%PDF-1.4\n";
  const decalages: number[] = [];
  objets.forEach((o, i) => { decalages.push(corps.length); corps += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const debutXref = corps.length;
  corps += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${decalages.map((d) => `${String(d).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${debutXref}\n%%EOF\n`;
  writeFileSync(join(DOSSIER, nom), corps);
}

const F = {
  jpeg: join(DOSSIER, "image-1080x1350.jpg"),
  png: join(DOSSIER, "image-1080x1350.png"),
  jpegStory: join(DOSSIER, "image-1080x1920.jpg"),
  douze: Array.from({ length: 12 }, (_, i) => join(DOSSIER, `page-${String(i + 1).padStart(2, "0")}.jpg`)),
  pdf: join(DOSSIER, "document-3-pages.pdf"),
  vertical: join(DOSSIER, "video-9x16-10s.mp4"),
  horizontal: join(DOSSIER, "video-16x9-10s.mp4"),
  longue: join(DOSSIER, "video-9x16-200s.mp4"),
  infographie: join(DOSSIER, "infographie-animee-9x16-10s.mp4"),
};

test.beforeAll(() => {
  test.skip(!MDP, "E2E_MDP manquant");
  mkdirSync(DOSSIER, { recursive: true });
  writeFileSync(join(DOSSIER, ".gitignore"), "*\n");
  if (existsSync(F.longue)) return;
  jpeg("image-1080x1350.jpg", 1080, 1350, "orange");
  ffmpeg("-f", "lavfi", "-i", "color=c=purple:s=1080x1350", "-frames:v", "1", F.png);
  jpeg("image-1080x1920.jpg", 1080, 1920, "brown");
  F.douze.forEach((f, i) => jpeg(f.split("/").pop()!, 1080, 1350, ["red", "green", "blue", "yellow", "cyan", "magenta", "gray", "olive", "navy", "maroon", "lime", "silver"][i]!));
  pdf("document-3-pages.pdf", 3);
  mp4("video-9x16-10s.mp4", 270, 480, 10, 5);
  mp4("video-16x9-10s.mp4", 480, 270, 10, 5);
  mp4("infographie-animee-9x16-10s.mp4", 270, 480, 10, 5);
  mp4("video-9x16-200s.mp4", 108, 192, 200, 1); // vraie durée de 200 s, image par seconde : quelques Ko
});

/* ───────────────────────── aides ───────────────────────── */

async function seConnecter(page: Page) {
  await page.goto("/connexion");
  await page.getByLabel("Mot de passe", { exact: true }).fill(MDP!);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/connexion"), { timeout: 30_000 }), page.getByRole("button", { name: "Entrer" }).click()]);
}

/** Jour de Paris (AAAA-MM-JJ) décalé de `n` jours. */
function jourParis(n: number): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(Date.now() + n * 86_400_000));
}

/** Un jour par scénario et par taille d'écran : jamais deux essais sur la même journée. */
const jourDe = (numero: number, info: TestInfo) => jourParis(12 + numero * 2 + (info.project.name === "mobile" ? 0 : 1));

const formulaire = (page: Page) => page.getByRole("form", { name: /Ajouter une entrée/ });
const pastille = (page: Page, reseau: string) => formulaire(page).locator(`input[name="reseau"][value="${reseau}"]`);
const raison = (page: Page, reseau: string) => formulaire(page).locator(`[data-raison="${reseau}"]`);
const bouton = (page: Page, nom: string | RegExp) => formulaire(page).getByRole("button", { name: nom, exact: typeof nom === "string" });

/** Ouvre le formulaire d'ajout du jour, sans réseau supposé coché. */
async function ouvrir(page: Page, jour: string) {
  await page.goto(`/calendrier?vue=jour&date=${jour}`);
  await page.getByRole("button", { name: "+ Ajouter ce jour-là" }).click();
  await formulaire(page).waitFor();
}

async function deposer(page: Page, fichiers: string | string[]) {
  const liste = Array.isArray(fichiers) ? fichiers : [fichiers];
  await formulaire(page).locator('input[type="file"]').setInputFiles(liste);
  await expect(formulaire(page).getByText(new RegExp(`${liste.length} en tout`))).toBeVisible({ timeout: 30_000 });
}

/** Coche exactement ces réseaux (les autres sont décochés). */
async function choisirReseaux(page: Page, reseaux: string[]) {
  for (const r of ["linkedin", "instagram", "facebook", "tiktok", "pinterest", "youtube"]) {
    const c = pastille(page, r);
    const voulu = reseaux.includes(r);
    if ((await c.isChecked()) !== voulu) await c.setChecked(voulu, { force: true });
  }
  for (const r of reseaux) await expect(pastille(page, r)).toBeChecked();
}

/** Onglet du réseau dans « Texte », puis le texte (et, s'il y a lieu, le premier commentaire). */
async function ecrire(page: Page, reseau: string, nom: string, texte: string, premierCommentaire?: string, alt?: string) {
  const onglet = formulaire(page).getByRole("tab", { name: nom, exact: true });
  if ((await onglet.count()) && (await onglet.getAttribute("aria-selected")) !== "true") await onglet.click();
  await formulaire(page).getByRole("textbox", { name: `Texte du post (${nom})`, exact: true }).fill(texte);
  if (premierCommentaire !== undefined) await formulaire(page).getByRole("textbox", { name: `Premier commentaire (${nom})`, exact: true }).fill(premierCommentaire);
  if (alt) await texteAlternatif(page, nom, alt);
}

async function texteAlternatif(page: Page, nom: string, texte: string) {
  const champ = formulaire(page).getByRole("textbox", { name: `Texte pour malvoyants (${nom})`, exact: true });
  if (!(await champ.isVisible())) await formulaire(page).getByText("Texte pour malvoyants", { exact: true }).click();
  await champ.fill(texte);
}

/** La phrase de résultat du formulaire (le dépôt a aussi ses propres « status » : « ✓ … prêt »). */
const resultat = (page: Page) => formulaire(page).getByRole("status").filter({ hasText: /Programmé|programmées|Ajouté|ajoutées/ });
const message = (page: Page) => resultat(page).or(formulaire(page).getByRole("alert")).first();

/** Clique « Programmer » ; confirme la proximité si le formulaire la demande. Rend la phrase affichée, ou échoue avec la phrase de refus. */
async function programmer(page: Page): Promise<string> {
  const alerte = formulaire(page).getByRole("alert");
  const avant = (await alerte.count()) ? (await alerte.first().innerText()).trim() : "";
  await bouton(page, "Programmer").click();
  const confirmer = formulaire(page).getByRole("button", { name: "Ajouter quand même" });
  const fini = async () => {
    if (await confirmer.isVisible()) { await confirmer.click(); return false; }
    if (await resultat(page).count()) return true;
    const maintenant = (await alerte.count()) ? (await alerte.first().innerText()).trim() : "";
    // Un refus identique à l'ancien est un vrai refus si le bouton est de nouveau libre.
    return !!maintenant && (maintenant !== avant || (await bouton(page, "Programmer").isEnabled()));
  };
  await expect.poll(fini, { timeout: 60_000, intervals: [400] }).toBe(true);
  if (await resultat(page).count()) return (await resultat(page).innerText()).trim();
  throw new Error(`Le formulaire a refusé : ${(await alerte.first().innerText()).trim()}`);
}

/** Après « Programmer » : la phrase dit « Programmé » (aucun format refusé), et rien ne part tant que l'envoi est fermé. */
async function attendreProgramme(page: Page, nombre = 1) {
  const phrase = await programmer(page);
  expect(phrase).toMatch(nombre > 1 ? new RegExp(`${nombre} publications programmées`) : /^Programmé/);
  expect(phrase).not.toMatch(/n'a pas été envoyé|refus/i);
  return phrase;
}

/**
 * Après « Programmer » : l'entrée est dans le « Plan du jour » de sa journée (avec son texte, son réseau et son heure).
 * Studio en simulation et envoi fermé : aucune carte « Programmée » n'est tracée dans la grille (elle naît du brouillon chez le diffuseur,
 * créé dans les 6 jours et seulement quand l'envoi est ouvert) ; le retrait « depuis la carte » n'est donc pas jouable ici (voir le test.fixme du Retrait).
 */
async function verifierAuPlan(page: Page, jour: string, code: string, nombre = 1) {
  await page.goto(`/calendrier?vue=jour&date=${jour}`);
  const plan = page.getByRole("region", { name: /Plan du jour/ }).or(page.locator("section", { has: page.getByText("Plan du jour", { exact: true }) })).first();
  // Au moins `nombre` lignes : le serveur de simulation garde les essais précédents tant qu'il n'est pas relancé.
  await expect.poll(() => plan.getByText(new RegExp(`essai ${code}\\b`)).count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(nombre);
}

/** Aucun défilement horizontal (page entière) et le bouton « Programmer » collant visible. */
async function sansDebordement(page: Page) {
  const dep = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(dep, "la page défile en largeur").toBeLessThanOrEqual(1);
  await expect(bouton(page, "Programmer")).toBeInViewport();
}

test.describe("Calendrier · import manuel (simulation)", () => {
  test.beforeEach(async ({ page }) => {
    await seConnecter(page);
  });

  /* ───── images seules ───── */

  test.fixme("Retrait · « Retirer la programmation » depuis la carte, retour dans « À placer »", async () => {
    // Non jouable en simulation, envoi fermé : une entrée programmée à plus de 6 jours n'a aucune carte dans Semaine, Mois ni Jour
    // (seulement une ligne du « Plan du jour » avec « Décaler »), donc aucun bouton « Retirer la programmation » à cliquer.
  });

  test("E1 · 1 JPEG sur LinkedIn : programmé, premier commentaire", async ({ page }, info) => {
    const jour = jourDe(1, info);
    await ouvrir(page, jour);
    await deposer(page, F.jpeg);
    await choisirReseaux(page, ["linkedin"]);
    await ecrire(page, "linkedin", "LinkedIn", "Un texte d'essai E1.", "Un premier commentaire E1.");
    await expect(formulaire(page).getByRole("textbox", { name: "Premier commentaire (LinkedIn)" })).toHaveValue("Un premier commentaire E1.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E1");
  });

  test.fixme("E2 · 1 JPEG sur Instagram : texte alternatif exigé, puis premier commentaire", async ({ page }, info) => {
    // Défaut : « Programmer » est refusé (« dimensions/durée n'ont pas pu être lues ») car l'action ajouterEntree ne transmet pas les mesures prises dans le navigateur au service d'import (src/services/import-manuel-calendrier.ts, `d.mesures`).
    const jour = jourDe(2, info);
    await ouvrir(page, jour);
    await deposer(page, F.jpeg);
    await choisirReseaux(page, ["instagram"]);
    await ecrire(page, "instagram", "Instagram", "Un texte d'essai E2.", "Un premier commentaire E2.");
    await bouton(page, "Programmer").click();
    await expect(formulaire(page).getByRole("alert")).toContainText("décrivez l'image pour les malvoyants");
    await texteAlternatif(page, "Instagram", "Un fond orange uni.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E2");
  });

  test("E2 · partie écran, avant « Programmer »", async ({ page }, info) => {
    const jour = jourDe(2, info);
    await ouvrir(page, jour);
    await deposer(page, F.jpeg);
    await choisirReseaux(page, ["instagram"]);
    await ecrire(page, "instagram", "Instagram", "Un texte d'essai E2.", "Un premier commentaire E2.");
    await bouton(page, "Programmer").click();
    await expect(formulaire(page).getByRole("alert")).toContainText("décrivez l'image pour les malvoyants");
    await texteAlternatif(page, "Instagram", "Un fond orange uni.");
  });

  test.fixme("E3 · 1 PNG sur Instagram : « à convertir », puis programmé en JPEG", async ({ page }, info) => {
    // Défaut : « Programmer » est refusé (« dimensions/durée n'ont pas pu être lues ») car l'action ajouterEntree ne transmet pas les mesures prises dans le navigateur au service d'import (src/services/import-manuel-calendrier.ts, `d.mesures`).
    const jour = jourDe(3, info);
    await ouvrir(page, jour);
    await deposer(page, F.png);
    await choisirReseaux(page, ["instagram"]);
    await expect(formulaire(page).getByText(/à convertir/i).first()).toBeVisible();
    await formulaire(page).getByRole("button", { name: /Convertir/i }).first().click();
    await expect(formulaire(page).getByText(/\.jpe?g/i).first()).toBeVisible({ timeout: 30_000 });
    await ecrire(page, "instagram", "Instagram", "Un texte d'essai E3.", "Un premier commentaire E3.");
    await texteAlternatif(page, "Instagram", "Un fond violet uni.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E3");
  });

  test("E3 · partie écran, avant « Programmer »", async ({ page }, info) => {
    const jour = jourDe(3, info);
    await ouvrir(page, jour);
    await deposer(page, F.png);
    await choisirReseaux(page, ["instagram"]);
    await expect(formulaire(page).getByText(/à convertir/i).first()).toBeVisible();
    await formulaire(page).getByRole("button", { name: /Convertir/i }).first().click();
    await expect(formulaire(page).getByText(/\.jpe?g/i).first()).toBeVisible({ timeout: 30_000 });
    await ecrire(page, "instagram", "Instagram", "Un texte d'essai E3.", "Un premier commentaire E3.");
    await texteAlternatif(page, "Instagram", "Un fond violet uni.");
  });

  test("E4 · 1 JPEG sur Facebook : programmé, premier commentaire", async ({ page }, info) => {
    const jour = jourDe(4, info);
    await ouvrir(page, jour);
    await deposer(page, F.jpeg);
    await choisirReseaux(page, ["facebook"]);
    await ecrire(page, "facebook", "Facebook", "Un texte d'essai E4.", "Un premier commentaire E4.");
    await texteAlternatif(page, "Facebook", "Un fond orange uni.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E4");
  });

  test("E5 · 1 JPEG sur Pinterest : sans compte relié en simulation, la pastille est grisée avec sa raison", async ({ page }, info) => {
    // Le parcours complet (titre, lien, tableau, pas de premier commentaire) demande un compte Pinterest relié : la simulation n'en a aucun.
    await ouvrir(page, jourDe(5, info));
    await deposer(page, F.jpeg);
    await expect(raison(page, "pinterest")).toHaveText("Aucun compte Pinterest relié.");
    await expect(pastille(page, "pinterest")).toHaveAttribute("aria-disabled", "true");
  });

  test.fixme("E5 (parcours complet) · Pinterest programmé avec lien, tableau, sans premier commentaire", async () => {
    // Non jouable : le Studio en simulation n'a aucun compte Pinterest relié (comptes lus au dernier « Tester » chez Zernio, null en simulation).
  });

  test("E6 · 1 JPEG : TikTok et YouTube grisés, raison lue à l'écran", async ({ page }, info) => {
    await ouvrir(page, jourDe(6, info));
    await deposer(page, F.jpeg);
    await expect(raison(page, "tiktok")).toContainText("photos TikTok");
    await expect(raison(page, "youtube")).toBeVisible();
    await expect(pastille(page, "tiktok")).toHaveAttribute("aria-disabled", "true");
    await expect(pastille(page, "youtube")).toHaveAttribute("aria-disabled", "true");
  });

  /* ───── carrousels ───── */

  test.fixme("E7 · 12 JPEG sur Instagram : programmé, 12 images dans l'ordre choisi", async ({ page }, info) => {
    // Défaut : « Programmer » est refusé (« dimensions/durée n'ont pas pu être lues ») car l'action ajouterEntree ne transmet pas les mesures prises dans le navigateur au service d'import (src/services/import-manuel-calendrier.ts, `d.mesures`).
    const jour = jourDe(7, info);
    await ouvrir(page, jour);
    await deposer(page, F.douze);
    await choisirReseaux(page, ["instagram"]);
    // L'ordre choisi : la dernière image est remontée une fois (flèche ↑), puis on relit la liste.
    const lignes = formulaire(page).getByRole("listitem").filter({ hasText: /page-\d\d\.jpg/ });
    await expect(lignes).toHaveCount(12);
    await lignes.nth(11).getByRole("button", { name: /↑|Monter|plus haut/i }).click();
    await expect(lignes.nth(10)).toContainText("page-12.jpg");
    await ecrire(page, "instagram", "Instagram", "Un texte d'essai E7.", "Un premier commentaire E7.");
    await texteAlternatif(page, "Instagram", "Douze aplats de couleur.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E7");
  });

  test("E7 · partie écran, avant « Programmer »", async ({ page }, info) => {
    const jour = jourDe(7, info);
    await ouvrir(page, jour);
    await deposer(page, F.douze);
    await choisirReseaux(page, ["instagram"]);
    // L'ordre choisi : la dernière image est remontée une fois (flèche ↑), puis on relit la liste.
    const lignes = formulaire(page).getByRole("listitem").filter({ hasText: /page-\d\d\.jpg/ });
    await expect(lignes).toHaveCount(12);
    await lignes.nth(11).getByRole("button", { name: /↑|Monter|plus haut/i }).click();
    await expect(lignes.nth(10)).toContainText("page-12.jpg");
    await ecrire(page, "instagram", "Instagram", "Un texte d'essai E7.", "Un premier commentaire E7.");
    await texteAlternatif(page, "Instagram", "Douze aplats de couleur.");
  });

  test("E8 · 12 JPEG sur Facebook : refus clair « 10 images au plus » avant « Programmer »", async ({ page }, info) => {
    await ouvrir(page, jourDe(8, info));
    await deposer(page, F.douze);
    await choisirReseaux(page, ["facebook"]);
    await expect(formulaire(page).getByText(/10 images au plus/)).toBeVisible();
    await expect(formulaire(page).getByText(/Programmé/)).toHaveCount(0);
  });

  test("E9 · 12 JPEG sur LinkedIn : programmé, 12 images", async ({ page }, info) => {
    const jour = jourDe(9, info);
    await ouvrir(page, jour);
    await deposer(page, F.douze);
    await choisirReseaux(page, ["linkedin"]);
    await ecrire(page, "linkedin", "LinkedIn", "Un texte d'essai E9.", "Un premier commentaire E9.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E9");
  });

  /* ───── PDF ───── */

  test("E10 · PDF 3 pages sur LinkedIn : titre du document, programmé en document", async ({ page }, info) => {
    const jour = jourDe(10, info);
    await ouvrir(page, jour);
    await deposer(page, F.pdf);
    await choisirReseaux(page, ["linkedin"]);
    await formulaire(page).getByText("LinkedIn : le document PDF").click();
    await expect(formulaire(page).getByText(/Le nom du fichier sert de titre/)).toBeVisible();
    await ecrire(page, "linkedin", "LinkedIn", "Un texte d'essai E10.", "Un premier commentaire E10.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E10");
  });

  test("E11 · PDF : Instagram et Facebook grisés, « déposez les pages en JPG »", async ({ page }, info) => {
    await ouvrir(page, jourDe(11, info));
    await deposer(page, F.pdf);
    await expect(raison(page, "instagram")).toContainText("déposez les pages en JPG");
    await expect(raison(page, "facebook")).toContainText("déposez les pages en JPG");
  });

  /* ───── vidéos ───── */

  /** Vidéo verticale de 10 s ; `format` = case « Où la publier » à cocher (Reel, Short, Story) ; `nom` = nom d'affichage du réseau. */
  async function videoSur(page: Page, jour: string, reseaux: string[], format?: string) {
    await ouvrir(page, jour);
    await deposer(page, F.vertical);
    const choixFormat = formulaire(page).getByRole("group", { name: "Où la publier" });
    // Les cases « Où la publier » dépendent du premier réseau coché ; YouTube n'est ouvert qu'une fois « Short » choisi.
    if (reseaux[0] === "youtube") await choixFormat.getByLabel(format!, { exact: true }).check();
    await choisirReseaux(page, reseaux);
    if (format && reseaux[0] !== "youtube") await choixFormat.getByLabel(format, { exact: true }).check();
    await choisirReseaux(page, reseaux);
  }

  test.fixme("E12 · MP4 9:16 sur Instagram (Reel) : programmé, premier commentaire", async ({ page }, info) => {
    // Défaut : « Programmer » est refusé (« dimensions/durée n'ont pas pu être lues ») car l'action ajouterEntree ne transmet pas les mesures prises dans le navigateur au service d'import (src/services/import-manuel-calendrier.ts, `d.mesures`).
    const jour = jourDe(12, info);
    await videoSur(page, jour, ["instagram"], "Reel");
    await ecrire(page, "instagram", "Instagram", "Un texte d'essai E12.", "Un premier commentaire E12.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E12");
  });

  test.fixme("E13 · MP4 9:16 sur Facebook (Reel) : programmé", async ({ page }, info) => {
    // Défaut : « Programmer » est refusé (« dimensions/durée n'ont pas pu être lues ») car l'action ajouterEntree ne transmet pas les mesures prises dans le navigateur au service d'import (src/services/import-manuel-calendrier.ts, `d.mesures`).
    const jour = jourDe(13, info);
    await videoSur(page, jour, ["facebook"], "Reel");
    await ecrire(page, "facebook", "Facebook", "Un texte d'essai E13.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E13");
  });

  test.fixme("E14 · MP4 9:16 sur YouTube Shorts : programmé, aucun champ de premier commentaire", async ({ page }, info) => {
    // Défaut : le contrôle côté écran (controlerFichiers, DepotMedia.tsx) vérifie toujours le format « fil » et ignore Reel, Short et Story choisis ; le fichier est refusé et l'entrée tombe en « Proposée » sans fichier.
    const jour = jourDe(14, info);
    await videoSur(page, jour, ["youtube"], "Short");
    await ecrire(page, "youtube", "YouTube", "Un texte d'essai E14.");
    await expect(formulaire(page).getByRole("textbox", { name: /Premier commentaire/ })).toHaveCount(0);
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E14");
  });

  test.fixme("E15 · MP4 9:16 sur TikTok : accord et confidentialité, refus sans accord, programmé avec", async ({ page }, info) => {
    // Défaut : « Programmer » est refusé (« dimensions/durée n'ont pas pu être lues ») car l'action ajouterEntree ne transmet pas les mesures prises dans le navigateur au service d'import (src/services/import-manuel-calendrier.ts, `d.mesures`).
    const jour = jourDe(15, info);
    await ouvrir(page, jour);
    await deposer(page, F.vertical);
    await choisirReseaux(page, ["tiktok"]);
    await ecrire(page, "tiktok", "TikTok", "Un texte d'essai E15.");
    await bouton(page, "Programmer").click();
    await expect(formulaire(page).getByRole("alert")).toContainText("TikTok : cochez votre accord");
    await formulaire(page).getByLabel(/Je suis d'accord pour cette publication TikTok/).check();
    await formulaire(page).getByLabel("Qui peut voir la vidéo ?").selectOption("SELF_ONLY");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E15");
  });

  test("E15 · partie écran, avant « Programmer »", async ({ page }, info) => {
    const jour = jourDe(15, info);
    await ouvrir(page, jour);
    await deposer(page, F.vertical);
    await choisirReseaux(page, ["tiktok"]);
    await ecrire(page, "tiktok", "TikTok", "Un texte d'essai E15.");
    await bouton(page, "Programmer").click();
    await expect(formulaire(page).getByRole("alert")).toContainText("TikTok : cochez votre accord");
    await formulaire(page).getByLabel(/Je suis d'accord pour cette publication TikTok/).check();
    await formulaire(page).getByLabel("Qui peut voir la vidéo ?").selectOption("SELF_ONLY");
  });

  test("E16 · MP4 9:16 sur Pinterest : sans compte relié en simulation, la pastille est grisée avec sa raison", async ({ page }, info) => {
    await ouvrir(page, jourDe(16, info));
    await deposer(page, F.vertical);
    await expect(raison(page, "pinterest")).toHaveText("Aucun compte Pinterest relié.");
  });

  test.fixme("E16 (parcours complet) · épingle vidéo programmée", async () => {
    // Non jouable : aucun compte Pinterest relié en simulation.
  });

  test.fixme("E17 · MP4 9:16 sur LinkedIn : vidéo programmée, premier commentaire", async ({ page }, info) => {
    // Défaut : « Programmer » est refusé (« dimensions/durée n'ont pas pu être lues ») car l'action ajouterEntree ne transmet pas les mesures prises dans le navigateur au service d'import (src/services/import-manuel-calendrier.ts, `d.mesures`).
    const jour = jourDe(17, info);
    await ouvrir(page, jour);
    await deposer(page, F.vertical);
    await choisirReseaux(page, ["linkedin"]);
    await ecrire(page, "linkedin", "LinkedIn", "Un texte d'essai E17.", "Un premier commentaire E17.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E17");
  });

  test.fixme("E18 · MP4 9:16 sur Instagram + Facebook (Story) : pas de premier commentaire, programmé en story", async ({ page }, info) => {
    // Défaut : le Studio répond « Les stories ne sont pas ouvertes dans le Studio » alors que l'écran propose la case Story.
    const jour = jourDe(18, info);
    await videoSur(page, jour, ["instagram", "facebook"], "Story");
    await expect(formulaire(page).getByText("Pas de premier commentaire sur une story.")).toBeVisible();
    await ecrire(page, "instagram", "Instagram", "Un texte d'essai E18.");
    await ecrire(page, "facebook", "Facebook", "Un texte d'essai E18.");
    await attendreProgramme(page, 2);
    await verifierAuPlan(page, jour, "E18", 2);
  });

  test.fixme("E19 · JPEG 1080×1920 sur Instagram (Story) : story image programmée", async ({ page }, info) => {
    // Défaut : le contrôle côté écran (controlerFichiers, DepotMedia.tsx) vérifie toujours le format « fil » et ignore Reel, Short et Story choisis ; le fichier est refusé et l'entrée tombe en « Proposée » sans fichier.
    const jour = jourDe(19, info);
    await ouvrir(page, jour);
    await deposer(page, F.jpegStory);
    await choisirReseaux(page, ["instagram"]);
    await formulaire(page).getByRole("group", { name: "Où la publier" }).getByLabel("Story", { exact: true }).check();
    await ecrire(page, "instagram", "Instagram", "Un texte d'essai E19.");
    await texteAlternatif(page, "Instagram", "Un fond brun uni.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E19");
  });

  test.fixme("E20 · MP4 16:9 : Story ou Short refusé, « vertical (9:16) »", async ({ page }, info) => {
    // Défaut : l'écran ne dit rien du refus attendu ; la case du format (Story, Short) n'est tout simplement pas proposée, sans phrase qui l'explique.
    await ouvrir(page, jourDe(20, info));
    await deposer(page, F.horizontal);
    await choisirReseaux(page, ["instagram"]);
    const ou = formulaire(page).getByRole("group", { name: "Où la publier" });
    if (await ou.count()) await ou.getByLabel("Story", { exact: true }).check();
    await expect(formulaire(page).getByText(/vertical \(9:16\)|format vertical 9:16/i).first()).toBeVisible();
  });

  test.fixme("E21 · MP4 9:16 de 200 s sur YouTube Shorts : refus clair « 3 minutes au plus »", async ({ page }, info) => {
    // Défaut : l'écran ne dit rien du refus attendu ; la case du format (Story, Short) n'est tout simplement pas proposée, sans phrase qui l'explique.
    await ouvrir(page, jourDe(21, info));
    await deposer(page, F.longue);
    await choisirReseaux(page, ["youtube"]);
    await formulaire(page).getByRole("group", { name: "Où la publier" }).getByLabel("Short", { exact: true }).check();
    await expect(formulaire(page).getByText(/3 minutes au plus/i).first()).toBeVisible();
  });

  test("E22 · MP4 16:9 : YouTube long grisé, « pas encore possible »", async ({ page }, info) => {
    await ouvrir(page, jourDe(22, info));
    await deposer(page, F.horizontal);
    await expect(pastille(page, "youtube")).toHaveAttribute("aria-disabled", "true");
    await expect(raison(page, "youtube")).toContainText("pour l'instant");
  });

  test.fixme("E23 · infographie animée (MP4) : mêmes attentes que E12 à E17 sur les réseaux possibles", async ({ page }, info) => {
    // Défaut : « Programmer » est refusé (« dimensions/durée n'ont pas pu être lues ») car l'action ajouterEntree ne transmet pas les mesures prises dans le navigateur au service d'import (src/services/import-manuel-calendrier.ts, `d.mesures`).
    const jour = jourDe(23, info);
    await ouvrir(page, jour);
    await deposer(page, F.infographie);
    await expect(formulaire(page).getByText("Type reconnu : Vidéo.")).toBeVisible();
    await expect(raison(page, "youtube")).toBeVisible();
    await choisirReseaux(page, ["linkedin"]);
    await ecrire(page, "linkedin", "LinkedIn", "Un texte d'essai E23.", "Un premier commentaire E23.");
    await attendreProgramme(page);
    await verifierAuPlan(page, jour, "E23");
  });

  /* ───── comportements du formulaire ───── */

  test.fixme("E24 · texte vide : « Programmer » propose le texte, puis « Programmer avec ce texte »", async ({ page }, info) => {
    // Défaut : « Programmer » avec un texte vide affiche « écrivez ou proposez un texte… » mais aucun bouton « Programmer avec ce texte » ni texte proposé.
    await ouvrir(page, jourDe(24, info));
    await deposer(page, F.jpeg);
    await choisirReseaux(page, ["linkedin"]);
    await bouton(page, "Programmer").click();
    await expect(formulaire(page).getByRole("button", { name: "Programmer avec ce texte" })).toBeVisible({ timeout: 30_000 });
  });

  test.fixme("E25 · 1 JPEG sur 3 réseaux : 3 publications, fichier envoyé une fois", async ({ page }, info) => {
    // Défaut : « Programmer » est refusé (« dimensions/durée n'ont pas pu être lues ») car l'action ajouterEntree ne transmet pas les mesures prises dans le navigateur au service d'import (src/services/import-manuel-calendrier.ts, `d.mesures`).
    const jour = jourDe(25, info);
    await ouvrir(page, jour);
    let envois = 0;
    page.on("request", (r) => { if (r.method() === "POST" && /\/api\/(medias|visuels|import|mes-images)/.test(new URL(r.url()).pathname)) envois += 1; });
    await deposer(page, F.jpeg);
    await choisirReseaux(page, ["linkedin", "instagram", "facebook"]);
    for (const [r, n] of [["linkedin", "LinkedIn"], ["instagram", "Instagram"], ["facebook", "Facebook"]] as const) await ecrire(page, r, n, `Un texte d'essai E25 ${n}.`, `Un premier commentaire E25 ${n}.`, r === "linkedin" ? undefined : "Un fond orange uni.");
    await attendreProgramme(page, 3);
    expect(envois, "le fichier part une seule fois au stockage").toBeLessThanOrEqual(1);
    await verifierAuPlan(page, jour, "E25", 3);
  });

  test("E26 · « Garder en proposé » : carte « Proposée », aucun brouillon", async ({ page }, info) => {
    const jour = jourDe(26, info);
    await ouvrir(page, jour);
    await deposer(page, F.jpeg);
    await choisirReseaux(page, ["linkedin"]);
    await ecrire(page, "linkedin", "LinkedIn", "Un texte d'essai E26.");
    await bouton(page, "Garder en proposé").click();
    await expect(resultat(page)).toContainText(/Proposée/);
    await expect(resultat(page)).not.toContainText(/Programmé/);
    await page.goto(`/calendrier?vue=jour&date=${jour}`);
    await verifierAuPlan(page, jour, "E26");
  });

  test("E27 · 1 JPEG dans 20 minutes : avertissement « trop proche » avant d'ajouter", async ({ page }) => {
    const dans20 = new Date(Date.now() + 20 * 60_000);
    const jour = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(dans20);
    const heure = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(dans20).replace("h", ":");
    await ouvrir(page, jour);
    await deposer(page, F.jpeg);
    await choisirReseaux(page, ["linkedin"]);
    await formulaire(page).locator('input[name="jour"]').fill(jour);
    await formulaire(page).locator('input[name="heure"]').fill(heure);
    await ecrire(page, "linkedin", "LinkedIn", "Un texte d'essai E27.");
    // Une autre publication du même jour peut demander d'abord une confirmation d'écart (« Ajouter quand même ») : programmer() la donne.
    const phrase = await programmer(page);
    expect(phrase).toMatch(/moins de 30 minutes/);
    expect(phrase).toMatch(/Choisissez une heure au moins 30 minutes plus tard/);
  });

  test("E28 · aucun défilement horizontal, bouton collant visible (formulaire rempli)", async ({ page }, info) => {
    await ouvrir(page, jourDe(28, info));
    await deposer(page, [...F.douze, F.pdf].slice(0, 12));
    await choisirReseaux(page, ["linkedin", "instagram"]);
    await ecrire(page, "linkedin", "LinkedIn", "Un texte d'essai E28 assez long pour vérifier que rien ne déborde, ".repeat(6));
    await sansDebordement(page);
    await page.mouse.wheel(0, 3000);
    await sansDebordement(page);
  });
});
