/** St-3 · l'émetteur applique motsInterditsSite ET contientPrix à `legende` et `texteInfographie` AVANT l'envoi : un texte refusé ne part pas, une alerte nomme la raison. */
import { beforeEach, describe, expect, it } from "vitest";
import type { CorpsEpingleEnvoi, CorpsRetraitEnvoi } from "@/domaine/epingles/corps-site";
import type { ClientEpingles } from "@/fournisseurs/site/epingles";
import { entree } from "./fabrique-epingle";

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const f = await import("@/services/envois-epingles-site");

const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
process.env.SESSION_SECRET = "s".repeat(48);
type Notif = { titre: string; message?: string };
const PRIX = ["Audit à partir de 990 €", "Tarif 1490 HT", "Prix : 2000", "Dès 99 euros par mois"];
const MOTS = [["Williams seul répond à chaque dossier", "Williams seul"], ["Une équipe locale à Grenoble", "Grenoble"], ["Cabinet certifié Qualiopi", "Qualiopi"]] as const;
const CHAMPS = ["legende", "texteInfographie"] as const;

function banc() {
  const envoyes: unknown[] = [];
  const notifs: Notif[] = [];
  const client: ClientEpingles = {
    publier: async (c: CorpsEpingleEnvoi) => (envoyes.push(c), { issue: "recu", etat: "publie" }),
    retirer: async (c: CorpsRetraitEnvoi) => (envoyes.push(c), { issue: "recu", etat: "retire" }),
  };
  return { envoyes, notifs, notifier: async (n: Notif) => void notifs.push(n), client };
}

beforeEach(async () => {
  await reinitialiserDepots();
  f.reinitialiserTourEpinglesSite();
  await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
});

describe.each(CHAMPS)("champ %s", (champ) => {
  it.each(PRIX)("prix « %s » : refusé, jamais envoyé, alerte « prix » nommant le champ", async (texte) => {
    const b = banc();
    const r = await f.mettreEnFileEpingle(entree({ [champ]: champ === "legende" ? `Cinq étapes. ${texte}` : texte }), T0, { notifier: b.notifier });
    expect(r.ok).toBe(false);
    const l = (await f.lireEnvoiEpingle("vis_ep-abc123", 0))!;
    expect(l.etat).toBe("refuse");
    expect(l.dernierMotif).toContain(`${champ} : prix interdit`);
    expect(await f.tourEpinglesSite({ client: b.client, maintenant: () => T0 + 60_000, notifier: b.notifier })).toMatchObject({ traites: 0 });
    expect(b.envoyes).toHaveLength(0);
    expect(b.notifs).toHaveLength(1);
    expect(`${b.notifs[0]!.titre} ${b.notifs[0]!.message}`).toContain(`${champ} : prix interdit`);
  });
  it.each(MOTS)("texte « %s » : refusé, jamais envoyé, alerte nommant « %s »", async (texte, mot) => {
    const b = banc();
    const r = await f.mettreEnFileEpingle(entree({ [champ]: champ === "legende" ? `Cinq étapes. ${texte}` : texte }), T0, { notifier: b.notifier });
    expect(r.ok).toBe(false);
    expect((await f.lireEnvoiEpingle("vis_ep-abc123", 0))!.etat).toBe("refuse");
    await f.tourEpinglesSite({ client: b.client, maintenant: () => T0 + 60_000, notifier: b.notifier });
    expect(b.envoyes).toHaveLength(0);
    expect(b.notifs[0]!.message).toContain(champ);
    expect(b.notifs[0]!.message).toContain(mot);
  });
});

it("un texte sain part et ne déclenche aucune alerte", async () => {
  const b = banc();
  expect((await f.mettreEnFileEpingle(entree(), T0, { notifier: b.notifier })).ok).toBe(true);
  await f.tourEpinglesSite({ client: b.client, maintenant: () => T0 + 60_000, notifier: b.notifier });
  expect(b.envoyes).toHaveLength(1);
  expect(b.notifs).toHaveLength(0);
});

it("au tour : une ligne en file dont le texte est refusé n'est pas envoyée et l'alerte nomme la raison", async () => {
  const b = banc();
  await f.mettreEnFileEpingle(entree(), T0, { notifier: b.notifier });
  // La ligne est abîmée après coup (réécriture à la main de la file) : le tour recontrôle avant d'envoyer.
  const { depots } = await import("@/donnees/memoire");
  const p = (await depots().parametres.obtenir(f.PREFIXE_ENVOIS_EPINGLES + "vis_ep-abc123:0"))!;
  const v = p.valeur as { entree: { texteInfographie: string } };
  v.entree.texteInfographie = "Dès 99 euros par mois";
  await depots().parametres.enregistrer({ ...p, valeur: v });
  await f.tourEpinglesSite({ client: b.client, maintenant: () => T0 + 60_000, notifier: b.notifier });
  expect(b.envoyes).toHaveLength(0);
  expect(b.notifs).toHaveLength(1);
  expect(b.notifs[0]!.message).toContain("texteInfographie : prix interdit");
});
