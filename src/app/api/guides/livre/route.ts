import { NextResponse, type NextRequest } from "next/server";
import { sessionApi } from "@/services/auth";
import { lireGuideDuMot, validerGuide } from "@/services/guides-fabrique";

export const dynamic = "force-dynamic";
const SANS_CACHE = { "Cache-Control": "no-store" };

/** Aperçu du livre d'un mot (lecture seule) : `?mot=...`. Session exigée ; interrupteur éteint = refus du geste. */
export async function GET(requete: NextRequest) {
  if (!(await sessionApi())) return NextResponse.json({ erreur: "Connexion requise." }, { status: 401 });
  const mot = requete.nextUrl.searchParams.get("mot") ?? "";
  return NextResponse.json(await lireGuideDuMot(mot), { headers: SANS_CACHE });
}

/** Valide le livre affiché : le client n'envoie que l'empreinte du texte vu ; le serveur compare au brouillon stocké. */
export async function POST(requete: NextRequest) {
  if (!(await sessionApi())) return NextResponse.json({ erreur: "Connexion requise." }, { status: 401 });
  let corps: unknown;
  try {
    corps = await requete.json();
  } catch {
    return NextResponse.json({ erreur: "Demande illisible." }, { status: 400 });
  }
  const o = (corps && typeof corps === "object" ? corps : {}) as Record<string, unknown>;
  if (typeof o.mot !== "string" || typeof o.empreinte !== "string" || typeof o.version !== "number") return NextResponse.json({ erreur: "Demande incomplète." }, { status: 400 });
  const r = await validerGuide({ mot: o.mot, version: o.version, empreinte: o.empreinte, toutLu: o.toutLu === true });
  return NextResponse.json(r, { headers: SANS_CACHE });
}
