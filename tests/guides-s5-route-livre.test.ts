/** Guide livre S5 : route /api/guides/livre — session exigée avant tout, corps contrôlé. Service et session simulés, aucun réseau. */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ session: null as unknown, lire: vi.fn(), valider: vi.fn() }));
vi.mock("@/services/auth", () => ({ sessionApi: async () => m.session }));
vi.mock("@/services/guides-fabrique", () => ({ lireGuideDuMot: m.lire, validerGuide: m.valider }));

const { GET, POST } = await import("@/app/api/guides/livre/route");
const post = (corps: string) => new NextRequest("http://studio.test/api/guides/livre", { method: "POST", headers: { "content-type": "application/json" }, body: corps });

beforeEach(() => {
  m.session = null;
  m.lire.mockReset().mockResolvedValue({ ok: true, phrase: "", vue: {} });
  m.valider.mockReset().mockResolvedValue({ ok: true, phrase: "ok", empreinte: "e" });
});

describe("route /api/guides/livre", () => {
  it("GET sans session : 401, le service n'est pas appelé", async () => {
    const r = await GET(new NextRequest("http://studio.test/api/guides/livre?mot=facture"));
    expect(r.status).toBe(401);
    expect(m.lire).not.toHaveBeenCalled();
  });
  it("POST sans session : 401, le service n'est pas appelé (même avec un corps valide)", async () => {
    const r = await POST(post(JSON.stringify({ mot: "facture", version: 1, empreinte: "e", toutLu: true })));
    expect(r.status).toBe(401);
    expect(m.valider).not.toHaveBeenCalled();
  });
  it("avec session : GET lit, POST valide avec l'empreinte", async () => {
    m.session = { id: "s" };
    expect((await GET(new NextRequest("http://studio.test/api/guides/livre?mot=facture"))).status).toBe(200);
    expect(m.lire).toHaveBeenCalledWith("facture");
    expect((await POST(post(JSON.stringify({ mot: "facture", version: 1, empreinte: "e", toutLu: true })))).status).toBe(200);
    expect(m.valider).toHaveBeenCalledWith({ mot: "facture", version: 1, empreinte: "e", toutLu: true });
  });
  it("POST sans empreinte, JSON illisible ou version non numérique : 400, rien n'est validé", async () => {
    m.session = { id: "s" };
    for (const corps of [JSON.stringify({ mot: "facture", version: 1, toutLu: true }), "{pas du json", JSON.stringify({ mot: "facture", version: "1", empreinte: "e", toutLu: true }), "null"]) {
      expect((await POST(post(corps))).status).toBe(400);
    }
    expect(m.valider).not.toHaveBeenCalled();
  });
});
