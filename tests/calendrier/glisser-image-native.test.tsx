/** V1-A · image native : le navigateur ne doit pas lancer son propre glisser d'image dans une carte. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VignetteDiffuseur } from "@/components/calendrier/VignetteDiffuseur";

describe("V1-A · vignette", () => {
  it("l'image n'est pas glissable par le navigateur", () => {
    expect(renderToStaticMarkup(<VignetteDiffuseur src="/m.jpg" alt="x" />)).toContain('draggable="false"');
    expect(renderToStaticMarkup(<VignetteDiffuseur src="/m.jpg" alt="x" grande />)).toContain('draggable="false"');
  });
});
