/** « Une phrase qui décrit votre vidéo » : la phrase est correcte pour tous les types. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProposerTexte } from "@/components/calendrier/ProposerTexte";

describe("ProposerTexte : phrase de description", () => {
  it.each([["video", "votre vidéo"], ["carrousel", "votre carrousel"], ["infographie", "votre infographie"], ["image", "votre image"], ["story", "votre story"]] as const)("%s", (type, mot) => {
    const h = renderToStaticMarkup(createElement(ProposerTexte, { type, reseaux: ["linkedin"], proposer: async () => ({}) as never }));
    expect(h).toContain(`Une phrase qui décrit ${mot}`);
    expect(h).not.toContain("décrit de ");
  });
});
