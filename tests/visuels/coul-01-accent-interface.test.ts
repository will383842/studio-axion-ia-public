/**
 * COUL-01 : les accents d'interface migrés (notifications, partage) lisent --accent ;
 * il n'y reste que les pastilles orange pleines (un seul orange plein par zone).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RACINE = join(__dirname, "../..");
const lire = (f: string) => readFileSync(join(RACINE, f), "utf-8");
const ORANGE_NON_PLEIN = /(?<![\w-])(?:[a-z0-9[\]:_-]+:)?(?:text|border(?:-[trblxy])?|ring)-orange(?:-vif|-doux)?(?:\/\d+)?(?![\w-])|(?<![\w-])bg-orange-(?:vif|doux)(?![\w-])/g;

describe("COUL-01 : accents d'interface en --accent", () => {
  it.each(["src/components/notifications/ClocheNotifications.tsx", "src/components/partage/PartagerVideo.tsx"])("%s : plus d'orange d'accent hors aplat plein", (f) => {
    expect(lire(f).match(ORANGE_NON_PLEIN) ?? []).toEqual([]);
  });
  it("la cloche garde ses pastilles d'accent", () => {
    expect(lire("src/components/notifications/ClocheNotifications.tsx")).toContain("bg-accent-doux text-accent");
  });
});
