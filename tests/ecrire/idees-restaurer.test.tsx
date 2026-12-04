/**
 * V1-J : les idées archivées s'affichent et « Restaurer » est visible (résultat lu) ; l'échec de chargement du bloc Usine est dit.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ restaurer: vi.fn(), succes: vi.fn(), erreur: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/ecrire", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/(studio)/ecrire/actions", () => ({ ajouterIdeeEcrireAction: vi.fn(), archiverIdeeAction: vi.fn(), restaurerIdeeAction: m.restaurer }));
vi.mock("@/components/ui/Toast", () => ({ notifier: { succes: m.succes, erreur: m.erreur, info: vi.fn(), essai: vi.fn() } }));

import { OngletIdees, restaurerIdee } from "@/components/ecrire/OngletIdees";
import { messageChargementUsine } from "@/components/ecrire/BlocIdeesUsine";
import type { Idee } from "@/domaine/types";

const idee = (extra: Partial<Idee>): Idee => ({ id: "i1", texte: "Une idée", creeLe: "2026-12-01T10:00:00Z", etat: "nouvelle", ...extra }) as Idee;
const RACINE = join(__dirname, "../..");

beforeEach(() => vi.clearAllMocks());

describe("V1-J · idées archivées", () => {
  it("une idée archivée est montrée à part, avec un bouton « Restaurer » visible", () => {
    const html = renderToStaticMarkup(<OngletIdees idees={[idee({ id: "a", texte: "Idée active" }), idee({ id: "b", texte: "Idée rangée", etat: "archivee" })]} />);
    expect(html).toContain("Idées archivées");
    expect(html).toContain("Idée rangée");
    expect(html).toContain("Restaurer");
  });

  it("sans idée archivée, pas de rubrique « Idées archivées »", () => {
    expect(renderToStaticMarkup(<OngletIdees idees={[idee({})]} />)).not.toContain("Idées archivées");
  });

  it("restaurer : succès dit, échec dit avec son message", async () => {
    m.restaurer.mockResolvedValue({ ok: true, donnees: {} });
    await restaurerIdee("b");
    expect(m.succes).toHaveBeenCalledWith("Idée restaurée");
    m.restaurer.mockResolvedValue({ ok: false, message: "Cette idée n'existe plus." });
    await restaurerIdee("b");
    expect(m.erreur).toHaveBeenCalledWith("Cette idée n'existe plus.");
  });

  it("la page lit aussi les idées archivées, et le compteur ne compte que les actives", () => {
    const src = readFileSync(join(RACINE, "src/app/(studio)/ecrire/page.tsx"), "utf-8");
    expect(src).toMatch(/listerIdees\(\{\s*inclureArchivees:\s*true\s*\}\)/);
    expect(src).toMatch(/compteur: idees\.filter\(\(i\) => i\.etat !== "archivee"\)\.length/);
  });
});

describe("V1-J · bloc Usine", () => {
  it("un échec de chargement est dit en phrase simple", () => {
    expect(messageChargementUsine({ ok: false, message: "L'usine ne répond pas." })).toBe("L'usine ne répond pas.");
    expect(messageChargementUsine({ ok: true }, { ok: false, message: "Refus." })).toBe("Refus.");
    expect(messageChargementUsine({ ok: true }, { ok: true })).toBeNull();
  });
});
