/** B-17 : ce que le bilan dira des lèvres sur la vidéo finie (partie pure, pas encore branchée). */
import { describe, expect, it } from "vitest";
import { jugerSynchro, SYNCHRO_MAX_MS } from "@/moteurs/montage-facecam/synchro-livree";

describe("B-17 · synchro de la vidéo finie", () => {
  it("40 ms ou moins, dans les deux sens : justes", () => {
    expect(SYNCHRO_MAX_MS).toBe(40);
    for (const ms of [0, 40, -40]) expect(jugerSynchro({ ms })).toEqual({ etat: "reussi", message: "Lèvres et voix : justes." });
  });

  it("au-delà : signalée avec son sens, jamais bloquante", () => {
    expect(jugerSynchro({ ms: 80 })).toEqual({ etat: "averti", message: "La voix arrive 80 ms après l'image." });
    expect(jugerSynchro({ ms: -41 })).toEqual({ etat: "averti", message: "La voix arrive 41 ms avant l'image." });
  });

  it("non mesurée : jamais « tout va bien »", () => {
    for (const s of [null, undefined, {}, { ms: Number.NaN }]) expect(jugerSynchro(s).etat).toBe("non-fait");
  });
});
