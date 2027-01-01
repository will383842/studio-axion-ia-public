/** Le panneau « Filtrer » (section État) dit « Proposée », jamais « Idée de l'IA » ; la valeur du filtre reste « idee ». */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Filtres } from "@/components/calendrier/Filtres";
import { FiltresCalendrier } from "@/components/calendrier/FiltresCalendrier";
import { LIBELLES_ENVOI } from "@/components/calendrier/apercu-reseau";

const criteres = { types: [], etats: [] };

describe("filtre État : « Proposée »", () => {
  it("Filtres (sans table) et FiltresCalendrier nomment Proposée, valeur idee inchangée", () => {
    const bruts = [
      renderToStaticMarkup(<Filtres criteres={criteres} onChanger={() => {}} />),
      renderToStaticMarkup(<Filtres criteres={criteres} onChanger={() => {}} libellesEtat={LIBELLES_ENVOI} />),
      renderToStaticMarkup(<FiltresCalendrier criteres={criteres} base="/calendrier?vue=semaine" />),
    ];
    for (const html of bruts) {
      expect(html).toContain("data-fe=\"idee\"");
      expect(html).toMatch(/data-fe="idee"[^>]*\/?>\s*Proposée/);
      expect(html).not.toContain("Idée de l");
    }
  });
});
