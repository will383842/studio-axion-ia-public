/** Repère de compte du calendrier (pur, utilisable côté client et côté serveur). Seuls LinkedIn et Facebook en reçoivent un. */
import type { FamilleCompte } from "@/domaine/plan-editorial/types";
import type { IdReseau } from "@/domaine/types";

export interface CanalRepere {
  id: string;
  nom: string;
  service: string;
  genre?: string;
}

export interface RepereCompte {
  cle: string;
  famille: FamilleCompte;
  initiales: string;
  nomCourt: string;
  nomComplet: string;
  genre: "Profil" | "Page";
}

const COMPTE_A_CHOISIR = "compte-studio";
const SERVICES_MULTI_COMPTES: readonly string[] = ["linkedin", "facebook"];

const simplifier = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr-FR").trim();

/** Premières lettres des deux premiers mots, en majuscules (« Axion IA » → « AI »). */
const initialesDe = (nom: string) =>
  nom
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((m) => [...m][0]?.toLocaleUpperCase("fr-FR") ?? "")
    .join("");

/**
 * Le repère d'un compte. Règle unique : nom contenant « axion » → marque ; sinon toute page ou profil → personne ;
 * identifiant absent ou « compte-studio » → a-choisir. Réseau sans plusieurs comptes : rien.
 * `reseau` : le réseau de la carte ; absent, on lit le service du canal.
 */
export function repereDe(compteId: string | undefined, canaux: readonly CanalRepere[], reseau?: IdReseau): RepereCompte | undefined {
  const canal = compteId ? canaux.find((c) => c.id === compteId) : undefined;
  const service = reseau ?? canal?.service;
  if (service !== undefined && !SERVICES_MULTI_COMPTES.includes(service)) return undefined;
  if (!compteId || compteId === COMPTE_A_CHOISIR || !canal) {
    return { cle: compteId ?? COMPTE_A_CHOISIR, famille: "a-choisir", initiales: "", nomCourt: "Compte à choisir", nomComplet: "Compte à choisir", genre: "Page" };
  }
  const profil = compteId.includes(":li:profil") || canal.genre === "profile";
  const genre = profil ? "Profil" : "Page";
  const famille: FamilleCompte = simplifier(canal.nom).includes("axion") ? "marque" : "personne";
  return { cle: compteId, famille, initiales: initialesDe(canal.nom), nomCourt: `${canal.nom} · ${genre}`, nomComplet: canal.nom, genre };
}

/** Raccourci : la famille seule (undefined hors LinkedIn et Facebook). */
export function familleDe(compteId: string | undefined, reseau: IdReseau, canaux: readonly CanalRepere[]): FamilleCompte | undefined {
  return repereDe(compteId, canaux, reseau)?.famille;
}
