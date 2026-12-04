"use client";

/**
 * Formulaire d'ajout et d'import du calendrier (L7-11, CAL-26b, import manuel lot 9). Trois blocs : déposer, où et quand, texte,
 * puis une barre collante : « Programmer » (votre validation) et « Garder en proposé ». Il ne publie jamais directement :
 * l'action serveur existante crée le contenu et le créneau, les interrupteurs d'envoi restent ceux du Studio.
 * Cocher N réseaux (ou N comptes) crée N publications ; les fichiers partent UNE fois au stockage. Un réseau impossible pour
 * le contenu est grisé avec sa raison. Anti double clic : les boutons se désactivent pendant l'envoi.
 */
import { useRef, useState } from "react";
import { ajouterEntree, type ResultatAjout } from "@/app/(studio)/calendrier/actions/ajouter";
import { casesEnvoi, type ComptesEnvoi } from "@/domaine/comptes-envoi";
import type { IdReseau } from "@/domaine/types";
import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";
import { ProposerTexte, type PropsProposerTexte, type TexteReseau } from "./ProposerTexte";
import type { TypeImporte } from "@/services/texte-post";
import { envoyerFichier } from "@/lib/envoi-multipart";
import { ChoixCibleMot } from "@/components/mots/ChoixCibleMot";
import { controlerLegendeMot } from "@/domaine/guide-reseau/mot-publication";
import type { ElementCatalogue } from "@/domaine/guide-reseau/cibles-contrat";
import { DepotMedia, envoyerFichierChoisi, envoyerFichiersUneFois, type FichierChoisi, type ResultatEnvoiChoisi } from "./DepotMedia";
import { ChoixReseauxImport, raisonGrisee } from "./ChoixReseauxImport";
import { deviner, formatsPossibles, RESEAUX_IMPORT, type FormatImport, type TypeImport } from "@/domaine/calendrier/import-manuel";
import { nomDuReseau } from "@/reseaux/hors-video";
import { TYPES_CONTENU, type TypeContenu } from "./CarteEntreeCalendrier";
import { FORMATS_AFFICHES } from "./formats-visuels";
import { Icone } from "@/components/ui/Icone";
import { dateLongue, heure as heureLisible } from "@/lib/dates";

/** « jeudi 3 décembre » ; une saisie illisible est rendue telle quelle. */
function jourLisible(jour: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(jour) ? dateLongue(`${jour}T12:00:00Z`) : jour;
}

interface PropsAjouterEntree {
  /** Jour de Paris (AAAA-MM-JJ) déjà rempli dans « Où et quand » ; le « + » d'une case y met le jour de la case. */
  jour: string;
  /** Compte d'envoi par défaut (réseau sans choix de compte, ou aucun compte coché). */
  compteCible: string;
  /** Réseau déjà coché à l'ouverture (le « + » d'une case y met le réseau de la case). */
  reseau?: IdReseau;
  proposer?: PropsProposerTexte["proposer"];
  type?: TypeImporte;
  /** Comptes à cocher par réseau (src/domaine/comptes-envoi.ts) ; aucun n'est coché par défaut. */
  comptesReseau?: ComptesEnvoi;
  /** Guides actifs du catalogue du site (liste du volet « Mot à commenter ») ; absent ou vide : rien à choisir. */
  guides?: readonly ElementCatalogue[];
  /** Identifiant d'un compte coché d'avance (`?compte=` : la rangée d'un compte de la grille) ; sans effet s'il n'est pas dans `comptesReseau`. */
  compteCoche?: string;
  /** Aucun réseau coché à l'ouverture (le bouton « + Ajouter » du haut n'en choisit pas). */
  aucunReseau?: boolean;
  /** Fournie : un bouton « Annuler » et la touche Échap referment le formulaire. */
  onFermer?: () => void;
}

const CARTE = "flex flex-col gap-3 rounded-xl border border-trait bg-surface-1 p-4";
const LEGENDE = "mb-1 px-1 text-sm font-extrabold text-texte";
const CASE = "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-trait-fort bg-surface-1 px-3 text-sm text-texte has-[:checked]:border-orange has-[:checked]:bg-orange-doux has-[:checked]:font-semibold has-[:checked]:text-orange-vif";
const CHAMP = "min-h-11 rounded-lg border border-trait-fort bg-surface-1 px-3 text-sm text-texte";

type Cible = { reseau: IdReseau; compteCible: string };

/** Types proposés à l'ajout : les 4 de la carte, plus « Infographie animée » (une vidéo MP4 marquée) et « Épingle » (Pinterest seul). `TypeContenu` de la carte n'est pas modifié. */
type TypeAjout = TypeContenu | "infographie-animee" | "epingle";
const TYPES_AJOUT: Readonly<Record<TypeAjout, { libelle: string; icone: (typeof TYPES_CONTENU)[TypeContenu]["icone"] }>> = {
  video: TYPES_CONTENU.video,
  carrousel: TYPES_CONTENU.carrousel,
  infographie: TYPES_CONTENU.infographie,
  "infographie-animee": FORMATS_AFFICHES["infographie-animee"],
  image: TYPES_CONTENU.image,
  epingle: FORMATS_AFFICHES.epingle,
};
const CONTENU_DU_TYPE: Record<TypeImport, TypeContenu> = { image: "image", carrousel: "carrousel", "carrousel-pdf": "carrousel", video: "video" };
const LIBELLE_FORMAT: Record<FormatImport, string> = { fil: "Publication", reel: "Reel", short: "Short", story: "Story" };
const NIVEAUX_TIKTOK = [
  { valeur: "PUBLIC_TO_EVERYONE", libelle: "Tout le monde" },
  { valeur: "MUTUAL_FOLLOW_FRIENDS", libelle: "Amis" },
  { valeur: "FOLLOWER_OF_CREATOR", libelle: "Abonnés" },
  { valeur: "SELF_ONLY", libelle: "Moi seul" },
] as const;
const VOLET = "rounded-lg border border-trait bg-surface-1 p-3";
const RESUME = "flex min-h-11 cursor-pointer items-center text-sm font-semibold text-texte";
const BOUTON_2 = "inline-flex min-h-11 items-center justify-center rounded-lg border border-trait-fort bg-surface-1 px-4 text-sm font-semibold text-texte hover:border-orange disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-orange";

/** Jour de Paris (AAAA-MM-JJ) décalé de n jours, pour les raccourcis « Demain ». */
function jourParisPlus(n: number): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [a, m, d] = p.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** « Épingle » ne va que sur Pinterest : tout autre réseau est grisé avec cette phrase. */
export function raisonEpingle(type: string, r: IdReseau): string | null {
  return type === "epingle" && r !== "pinterest" ? "Une épingle ne va que sur Pinterest" : null;
}

export function AjouterEntree({ jour, compteCible, reseau = "linkedin", proposer, type = "video", comptesReseau, guides = [], compteCoche, aucunReseau = false, onFermer }: PropsAjouterEntree) {
  const cle = useRef(crypto.randomUUID());
  const [reseaux, setReseaux] = useState<IdReseau[]>(aucunReseau ? [] : [reseau]);
  const [comptes, setComptes] = useState<Partial<Record<IdReseau, string[]>>>(() => {
    // Le compte de `?compte=` est coché d'avance, sur le réseau qui le porte.
    const reseauDuCompte = compteCoche ? (Object.keys(comptesReseau ?? {}) as IdReseau[]).find((r) => comptesReseau?.[r]?.choix?.some((c) => c.id === compteCoche)) : undefined;
    return reseauDuCompte ? { [reseauDuCompte]: [compteCoche!] } : {};
  });
  const [typeContenu, setTypeContenu] = useState<TypeAjout>(type in TYPES_CONTENU ? (type as TypeContenu) : "video");
  const [jourSaisi, setJourSaisi] = useState(jour);
  const [heure, setHeure] = useState("09:00");
  const [choisi, setChoisi] = useState<FichierChoisi | null>(null);
  const [fichiers, setFichiers] = useState<FichierChoisi[]>([]);
  const [format, setFormat] = useState<FormatImport>("fil");
  const [textes, setTextes] = useState<Record<string, TexteReseau>>({});
  const [tiktok, setTiktok] = useState({ accord: false, confidentialite: "" });
  const [epingle, setEpingle] = useState({ url: "", tableau: "", texteAlternatif: "", contenuIA: false });
  // Épingle vidéo (Pinterest) : image de couverture déposée à part, envoyée une seule fois même si on rappelle.
  const [couverture, setCouverture] = useState<File | null>(null);
  const couvertureEnvoyee = useRef<{ fichier: File; id: string } | null>(null);
  const [mot, setMot] = useState({ mot: "", guideId: "" });
  const [enCours, setEnCours] = useState(false);
  const [nonEnvoye, setNonEnvoye] = useState<string | null>(null);
  const [retour, setRetour] = useState<ResultatAjout | null>(null);
  const [nombre, setNombre] = useState(0);
  const [phrases, setPhrases] = useState<string[]>([]);
  const [departs, setDeparts] = useState<string[]>([]);
  const [versionDepot, setVersionDepot] = useState(0);

  // Confirmations déjà données pour cette saisie (le passé, puis la proximité ou le quota).
  const dejaEnvoye = useRef<Record<string, { fichier: File; envoi: ResultatEnvoiChoisi }>>({});
  const confirme = useRef({ passe: false, proximite: false });
  const intention = useRef(false);

  // Ce que le dépôt permet : type deviné, formats (Reel, Short, Story), réseaux possibles.
  const typeDevine: TypeImport | null = (() => {
    try { return deviner(fichiers.map((f) => ({ mime: f.mime }))); } catch { return null; }
  })();
  const premierMesure = fichiers[0] ? { mime: fichiers[0].mime, taille: fichiers[0].taille, ...(fichiers[0].mesure ?? {}) } : undefined;
  const formatsOfferts: FormatImport[] = typeDevine ? formatsPossibles(typeDevine, premierMesure, reseaux[0] ?? reseau) : ["fil"];
  const formatEffectif: FormatImport = formatsOfferts.includes(format) ? format : "fil";
  const comptesPinterest = comptesReseau?.pinterest?.choix ?? [];
  /** Pourquoi un réseau est grisé : le contenu déposé, ou (Pinterest) l'absence de compte Pinterest relié. */
  const raisonDe = (r: IdReseau): string | null =>
    raisonEpingle(typeContenu, r) ?? raisonGrisee(typeDevine, formatEffectif, r) ?? (r === "pinterest" && comptesPinterest.length === 0 ? "Aucun compte Pinterest relié." : null);
  const raisons: Partial<Record<IdReseau, string>> = {};
  for (const r of RESEAUX_IMPORT) { const x = raisonDe(r); if (x) raisons[r] = x; }
  const reseauxActifs = reseaux.filter((r) => !raisons[r]);
  const aDesFichiers = fichiers.some((f) => !!f.fichier);
  // Mot à commenter : Facebook ou Instagram cochés, jamais pour une story.
  const reseauMot = reseauxActifs.find((r) => r === "facebook" || r === "instagram");
  const motPossible = reseauMot !== undefined && formatEffectif !== "story";
  const motSaisi = mot.mot.trim();
  /** Avertissement en direct : mot absent du texte, ou texte / premier commentaire qui dit « comment… ». */
  const avertissementsMot: string[] = motPossible && motSaisi
    ? controlerLegendeMot({ reseau: reseauMot, story: false, motCommentaire: motSaisi, guideId: mot.guideId || undefined }, textes[reseauMot]?.texte ?? "", textes[reseauMot]?.premierCommentaire ?? "").raisons
    : [];
  /** Un réseau à plusieurs comptes (LinkedIn, Facebook) sans compte coché : « Programmer » attend ce choix. */
  const reseauSansCompte = reseauxActifs.find((r) => r !== "pinterest" && (comptesReseau?.[r]?.choix?.length ?? 0) >= 2 && !(comptesReseau?.[r]?.choix ?? []).some((c) => comptes[r]?.includes(c.id)));
  const messageCompte = reseauSansCompte ? `Choisissez le compte ${nomDuReseau(reseauSansCompte)}.` : null;

  const basculerReseau = (r: IdReseau, coche: boolean) => setReseaux((l) => (coche ? (l.includes(r) ? l : [...l, r]) : l.filter((x) => x !== r)));
  const basculerCompte = (r: IdReseau, id: string, coche: boolean) => setComptes((c) => ({ ...c, [r]: coche ? [...(c[r] ?? []).filter((x) => x !== id), id] : (c[r] ?? []).filter((x) => x !== id) }));

  function surFichiers(liste: FichierChoisi[]) {
    setFichiers(liste);
    setFormat("fil");
    const t = (() => { try { return deviner(liste.map((f) => ({ mime: f.mime }))); } catch { return null; } })();
    // Le type deviné ne défait pas un choix plus précis : une vidéo reste « Infographie animée » ou « Épingle » si c'est ce qui était choisi.
    if (t) setTypeContenu((avant) => ((avant === "infographie-animee" && t === "video") || (avant === "epingle" && (t === "video" || t === "image")) ? avant : CONTENU_DU_TYPE[t]));
  }

  /** Choix d'un type : « Épingle » coche Pinterest seul. */
  function choisirType(t: TypeAjout) {
    setTypeContenu(t);
    if (t === "epingle") setReseaux(["pinterest"]);
  }

  /** Une publication par réseau coché, ou par compte coché pour un réseau à plusieurs comptes. Aucun compte coché : compte par défaut. */
  function cibles(): Cible[] {
    return reseauxActifs.flatMap((r): Cible[] => {
      const cochesDuReseau = (comptesReseau?.[r]?.choix ?? []).filter((c) => comptes[r]?.includes(c.id));
      if (cochesDuReseau.length) return cochesDuReseau.map((c) => ({ reseau: r, compteCible: c.id }));
      // Pinterest : le compte vient toujours d'un compte Pinterest relié, jamais du compte d'un autre réseau.
      if (r === "pinterest") return [{ reseau: r, compteCible: comptesPinterest.find((c) => c.id === compteCible)?.id ?? comptesPinterest[0]!.id }];
      // Jamais le compte d'un autre réseau : le seul compte relié du réseau, sinon `compteCible` pour le réseau d'ouverture, sinon le compte par défaut.
      const choix = comptesReseau?.[r]?.choix ?? [];
      if (choix.length === 1) return [{ reseau: r, compteCible: choix[0]!.id }];
      return [{ reseau: r, compteCible: r === reseau ? compteCible : COMPTE_PAR_DEFAUT }];
    });
  }

  /** Ce qui manque avant d'importer (et avant « Programmer »). Une phrase, ou null. */
  function manque(liste: Cible[], programmer: boolean): string | null {
    const images = fichiers.filter((f) => f.mime.startsWith("image/"));
    for (const { reseau: r } of liste) {
      const nom = nomDuReseau(r);
      if (motPossible && (r === "facebook" || r === "instagram") && motSaisi && !mot.guideId) return "Mot à commenter : choisissez le guide dans la liste.";
      if (r === "pinterest" && typeDevine === "video" && !couverture) return "Pinterest : ajoutez l'image de couverture de la vidéo (verticale 9:16).";
      if (programmer && motPossible && (r === "facebook" || r === "instagram") && motSaisi) return "Le mot à commenter n'est pas encore relié à la réponse automatique : choisissez « Garder en proposé », ou retirez le mot pour programmer.";
      if (!programmer) continue;
      if (r === "pinterest") {
        if (!epingle.url.trim()) return "Pinterest : indiquez le lien du site de l'épingle.";
        if (!epingle.tableau.trim()) return "Pinterest : indiquez le tableau.";
        if (!epingle.texteAlternatif.trim()) return "Pinterest : décrivez l'image pour les malvoyants.";
      }
      if (!(textes[r]?.texte ?? "").trim()) return `${nom} : écrivez ou proposez un texte, puis relisez-le, avant de programmer.`;
      if (r === "tiktok" && (!tiktok.accord || !tiktok.confidentialite)) return "TikTok : cochez votre accord et choisissez qui peut voir la vidéo.";
      if ((r === "instagram" || r === "facebook") && images.length > 0 && !(textes[r]?.texteAlternatif ?? "").trim()) return `${nom} : décrivez l'image pour les malvoyants avant de programmer.`;
    }
    return null;
  }

  async function envoyer(confirmation?: "passe" | "proximite" | "quota", programmer = intention.current) {
    if (enCours) return;
    const liste = cibles();
    if (liste.length === 0) {
      setNombre(0);
      setNonEnvoye(null);
      setRetour({ ok: false, message: reseaux.length > 0 ? "Aucun réseau choisi n'accepte ce fichier : voir les raisons sous les réseaux." : "Cochez au moins un réseau." } as ResultatAjout);
      return;
    }
    const importe = aDesFichiers;
    if (messageCompte) {
      setNombre(0);
      setNonEnvoye(null);
      setRetour({ ok: false, message: messageCompte } as ResultatAjout);
      return;
    }
    const aPrevoir = importe ? manque(liste, programmer) : null;
    if (aPrevoir) {
      setNombre(0);
      setNonEnvoye(null);
      setRetour({ ok: false, message: aPrevoir } as ResultatAjout);
      return;
    }
    intention.current = programmer;
    if (confirmation === "passe") confirme.current.passe = true;
    if (confirmation === "proximite" || confirmation === "quota") confirme.current.proximite = true;
    setEnCours(true);
    try {
      const fichier = choisi?.fichier;
      const messages: string[] = [];
      const avertissements: string[] = [];
      const programmes: string[] = [];
      const departsLe: string[] = [];
      let premierEchec: ResultatAjout | null = null;
      let crees = 0;
      // Import : chaque fichier part UNE fois au stockage, puis se rattache à chaque réseau accepté.
      const envoiFichiers = importe ? await envoyerFichiersUneFois(fichiers, [...new Set(liste.map((c) => c.reseau))], cle.current) : null;
      // Couverture de l'épingle vidéo : un dépôt séparé (hors liste des fichiers), envoyé une fois ; l'identifiant part avec la saisie.
      let couvertureId: string | undefined;
      if (importe && typeDevine === "video" && couverture && liste.some((c) => c.reseau === "pinterest")) {
        try {
          if (couvertureEnvoyee.current?.fichier !== couverture) couvertureEnvoyee.current = { fichier: couverture, id: (await envoyerFichier(couverture, { typeEntite: "entree", entiteId: cle.current })).fichierId };
          couvertureId = couvertureEnvoyee.current.id;
        } catch { messages.push("Pinterest : l'image de couverture n'a pas pu être envoyée, réessayez."); }
      }
      if (envoiFichiers?.nonEnvoye) messages.push(envoiFichiers.nonEnvoye);
      for (const [i, cible] of liste.entries()) {
        const cleCible = liste.length > 1 ? `${cle.current}-${i}` : cle.current;
        const texteCible = textes[cible.reseau];
        let r: ResultatAjout;
        if (envoiFichiers) {
          if (!envoiFichiers.reseauxOk.includes(cible.reseau)) {
            messages.push(`${nomDuReseau(cible.reseau)} : ${(envoiFichiers.refuses[cible.reseau] ?? ["fichier refusé."]).join(" ")}`);
            continue;
          }
          const aLesFichiers = envoiFichiers.fichierIds.length > 0;
          const alt = cible.reseau === "pinterest" ? epingle.texteAlternatif.trim() : (texteCible?.texteAlternatif ?? "").trim();
          const images = fichiers.filter((f) => f.mime.startsWith("image/"));
          r = await ajouterEntree({
            jour: jourSaisi, heure, compteCible: cible.compteCible, reseau: cible.reseau, type: typeContenu, cle: cleCible,
            ...(aLesFichiers ? { fichierIds: envoiFichiers.fichierIds, entiteId: cle.current, format: formatEffectif } : {}),
            ...(aLesFichiers ? { mesures: fichiers.filter((f) => !!f.fichier).map((f) => ({ ...(f.mesure?.largeur ? { largeur: f.mesure.largeur } : {}), ...(f.mesure?.hauteur ? { hauteur: f.mesure.hauteur } : {}), ...(f.mesure?.dureeSec !== undefined ? { dureeSec: f.mesure.dureeSec } : {}) })) } : {}),
            ...(aLesFichiers && alt && images.length > 0 ? { textesAlternatifs: images.map(() => alt) } : {}),
            ...(aLesFichiers && cible.reseau === "pinterest" ? { epingle: { compte: cible.compteCible, jourDepart: jourSaisi, url: epingle.url.trim(), tableau: epingle.tableau.trim(), texteAlternatif: epingle.texteAlternatif.trim(), contenuIA: epingle.contenuIA, ...(couvertureId ? { vignetteFichierId: couvertureId } : {}) } } : {}),
            ...(aLesFichiers && cible.reseau === "tiktok" && tiktok.accord && tiktok.confidentialite ? { tiktok: { consentement: true, confidentialite: tiktok.confidentialite } } : {}),
            ...(Object.values(textes).some((t) => t.texte.trim() || t.premierCommentaire.trim()) ? { textes } : {}),
            ...(motPossible && motSaisi && mot.guideId && (cible.reseau === "facebook" || cible.reseau === "instagram") ? { mot: { mot: motSaisi, guideId: mot.guideId } } : {}),
            ...(aLesFichiers && programmer ? { programmer: true } : {}),
            confirmerPasse: confirme.current.passe, confirmerProximite: confirme.current.proximite,
          });
        } else {
          // Sans fichier à importer : l'ajout simple, comme avant. Un format refusé ou un envoi en échec n'empêche JAMAIS l'ajout.
          const memo = dejaEnvoye.current[cleCible];
          const envoi = fichier && memo?.fichier === fichier ? memo.envoi : await envoyerFichierChoisi(fichier, cible.reseau, `manuel-${cleCible}`);
          if (envoi.ok && fichier && !envoi.nonEnvoye) dejaEnvoye.current[cleCible] = { fichier, envoi };
          if (envoi.nonEnvoye && !messages.includes(envoi.nonEnvoye)) messages.push(envoi.nonEnvoye);
          r = await ajouterEntree({ jour: jourSaisi, heure, compteCible: cible.compteCible, reseau: cible.reseau, type: typeContenu, videoId: envoi.videoId, ...(envoi.visuelId ? { visuelId: envoi.visuelId } : {}), ...(Object.values(textes).some((t) => t.texte.trim() || t.premierCommentaire.trim()) ? { textes } : {}), ...(motPossible && motSaisi && mot.guideId && (cible.reseau === "facebook" || cible.reseau === "instagram") ? { mot: { mot: motSaisi, guideId: mot.guideId } } : {}), cle: cleCible, confirmerPasse: confirme.current.passe, confirmerProximite: confirme.current.proximite });
        }
        if (r.ok) {
          crees += 1;
          if (r.avertissement) avertissements.push(r.avertissement);
          if (r.programme?.libelle) programmes.push(r.programme.libelle);
          if (r.programme?.departDiffuseurLe) departsLe.push(r.programme.departDiffuseurLe);
        } else premierEchec ??= r;
      }
      setNonEnvoye(messages.length ? messages.join(" ") : null);
      setNombre(crees);
      setPhrases(programmes);
      setDeparts([...new Set(departsLe)]);
      setRetour(premierEchec ?? { ok: true, donnees: undefined as never, ...(avertissements.length ? { avertissement: avertissements.join(" ") } : {}) });
      // Succès complet : nouvelles clés, pour qu'un 2e ajout depuis ce formulaire crée bien de nouveaux créneaux.
      if (!premierEchec) {
        cle.current = crypto.randomUUID();
        dejaEnvoye.current = {};
        confirme.current = { passe: false, proximite: false };
        if (importe) {
          // Les fichiers sont partis : le dépôt et les textes repartent à zéro, pour ne rien ajouter deux fois.
          setFichiers([]);
          setChoisi(null);
          setTextes({});
          setVersionDepot((v) => v + 1);
        }
      }
    } catch {
      // Une action qui lève ne doit pas rester muette : rien n'est dit « programmé », l'utilisateur peut réessayer.
      setNombre(0);
      setPhrases([]);
      setNonEnvoye(null);
      setRetour({ ok: false, message: "L'ajout n'a pas abouti. Vérifiez votre connexion puis réessayez : rien n'a été programmé." } as ResultatAjout);
    } finally {
      setEnCours(false);
    }
  }

  const reseauxAvecComptes = reseauxActifs.filter((r) => comptesReseau?.[r]?.choix?.length);
  const pdfLinkedin = typeDevine === "carrousel-pdf" && reseauxActifs.includes("linkedin");
  const typeProposition: TypeImporte = formatEffectif === "story" ? "story" : typeContenu === "infographie-animee" ? "video" : typeContenu === "epingle" ? "image" : typeContenu;

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(e) => { e.preventDefault(); confirme.current = { passe: false, proximite: false }; void envoyer(undefined, aDesFichiers); }}
      aria-label={`Ajouter une entrée le ${jour}`}
      onKeyDown={onFermer ? (e) => { if (e.key === "Escape") { e.stopPropagation(); onFermer(); } } : undefined}
    >
      <div className="flex flex-col gap-1">
        <p className="text-base font-extrabold text-texte">Ajouter pour le {jourLisible(jourSaisi || jour)}</p>
        <p className="text-sm text-texte-doux">Rien ne part sans votre validation : « Programmer » est votre validation. « Garder en proposé » laisse l&apos;entrée « Proposée ».</p>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start">
        <fieldset className={`${CARTE} min-w-0`}>
          <legend className={LEGENDE}>1. Déposer</legend>
          <DepotMedia key={versionDepot} reseau={reseauxActifs[0] ?? reseaux[0] ?? reseau} reseaux={reseauxActifs.length ? reseauxActifs : undefined} onMedia={setChoisi} onFichiers={surFichiers} />
          {typeDevine && <p className="text-sm text-texte-doux">Type reconnu : {TYPES_CONTENU[CONTENU_DU_TYPE[typeDevine]].libelle}{typeDevine === "carrousel-pdf" ? " (PDF)" : ""}.</p>}
          <div role="group" aria-label="Type de contenu" className="flex flex-wrap gap-2">
            {(Object.keys(TYPES_AJOUT) as TypeAjout[]).map((t) => (
              <label key={t} className={CASE}>
                <input type="radio" name="type" value={t} checked={typeContenu === t} onChange={() => choisirType(t)} className="size-5 accent-orange" />
                <Icone nom={TYPES_AJOUT[t].icone} size={18} aria-hidden /> {TYPES_AJOUT[t].libelle}
              </label>
            ))}
          </div>
          {formatsOfferts.length > 1 && (
            <div role="group" aria-label="Où la publier" className="flex flex-wrap gap-2">
              {formatsOfferts.map((f) => (
                <label key={f} className={CASE}>
                  <input type="radio" name="format" value={f} checked={formatEffectif === f} onChange={() => setFormat(f)} className="size-5 accent-orange" /> {LIBELLE_FORMAT[f]}
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <fieldset className={`${CARTE} min-w-0`}>
          <legend className={LEGENDE}>2. Où et quand</legend>
          <ChoixReseauxImport reseaux={reseaux} type={typeDevine} format={formatEffectif} onBasculer={basculerReseau} raisons={raisons} />
          {reseauxAvecComptes.length > 0 && (
            <div role="group" aria-label="Sur quel compte ? (aucun n'est coché d'avance)" className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-texte">Sur quel compte ? <span className="font-normal text-texte-doux">Aucun n&apos;est coché d&apos;avance.</span></p>
              <div className="flex flex-wrap gap-2">
                {reseauxAvecComptes.map((r) =>
                  casesEnvoi([{ reseau: r, nom: nomDuReseau(r) }], comptesReseau).map((c) => (
                    <label key={c.cle} className={CASE}>
                      <input type="checkbox" name={`compte-${r}`} value={c.canalId} checked={!!c.canalId && !!comptes[r]?.includes(c.canalId)} onChange={(e) => c.canalId && basculerCompte(r, c.canalId, e.target.checked)} className="size-5 accent-orange" /> {c.libelle}
                      {c.detail ? ` (${c.detail})` : ""}
                    </label>
                  )),
                )}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm text-texte-doux">Jour <input type="date" name="jour" value={jourSaisi} onChange={(e) => setJourSaisi(e.target.value)} className={CHAMP} /></label>
            <label className="flex flex-col gap-1 text-sm text-texte-doux">Heure (Paris) <input type="time" name="heure" value={heure} onChange={(e) => setHeure(e.target.value)} className={CHAMP} /></label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BOUTON_2} onClick={() => { setJourSaisi(jourParisPlus(1)); setHeure("09:00"); }}>Demain 9:00</button>
            <button type="button" className={BOUTON_2} onClick={() => { setJourSaisi(jourParisPlus(1)); setHeure("18:00"); }}>Demain 18:00</button>
          </div>
          {departs.length > 0 && <p data-depart className="text-xs text-texte-doux">Part chez le diffuseur le {departs.map((d) => `${dateLongue(d)} à ${heureLisible(d)}`).join(", ")}.</p>}
        </fieldset>

        <fieldset className={`${CARTE} min-w-0 lg:col-span-2`}>
          <legend className={LEGENDE}>3. Texte</legend>
          {proposer && <ProposerTexte key={versionDepot} type={typeProposition} format={formatEffectif} reseaux={reseauxActifs.length ? reseauxActifs : [reseau]} proposer={proposer} onChange={setTextes} />}
          {motPossible && (
            <details className={VOLET} data-volet="mot" open>
              <summary className={RESUME}>Mot à commenter et guide (Facebook, Instagram)</summary>
              <div className="flex flex-col gap-3 pt-2">
                <label className="flex flex-col gap-1 text-sm text-texte-doux">Mot à commenter <input type="text" name="mot-commentaire" value={mot.mot} onChange={(e) => setMot((p) => ({ ...p, mot: e.target.value }))} className={CHAMP} /></label>
                <p className="-mt-2 text-xs text-texte-doux">Un seul mot. Il doit être écrit dans le texte du post, sans le mot « commenter ».</p>
                {guides.length > 0
                  ? <ChoixCibleMot catalogue={guides} valeur={mot.guideId || null} onChoisir={(code) => setMot((p) => ({ ...p, guideId: code }))} />
                  : <p className="text-sm text-texte-doux">Aucun guide n&apos;est disponible pour le moment.</p>}
                {motSaisi && !mot.guideId && <p className="text-sm text-texte-doux" role="status">Choisissez le guide qui répond à ce mot.</p>}
                {avertissementsMot.length > 0 && <p className="text-sm font-semibold text-texte" role="status">{avertissementsMot.join(" ")}</p>}
              </div>
            </details>
          )}
          {reseauxActifs.includes("tiktok") && (
            <details className={VOLET} data-volet="tiktok" open>
              <summary className={RESUME}>TikTok : accord et confidentialité</summary>
              <div className="flex flex-col gap-3 pt-2">
                <label className={CASE}>
                  <input type="checkbox" name="tiktok-accord" checked={tiktok.accord} onChange={(e) => setTiktok((t) => ({ ...t, accord: e.target.checked }))} className="size-5 accent-orange" /> Je suis d&apos;accord pour cette publication TikTok
                </label>
                <label className="flex flex-col gap-1 text-sm text-texte-doux">Qui peut voir la vidéo ?
                  <select name="tiktok-confidentialite" value={tiktok.confidentialite} onChange={(e) => setTiktok((t) => ({ ...t, confidentialite: e.target.value }))} className={CHAMP}>
                    <option value="">Choisir…</option>
                    {NIVEAUX_TIKTOK.map((n) => <option key={n.valeur} value={n.valeur}>{n.libelle}</option>)}
                  </select>
                </label>
              </div>
            </details>
          )}
          {reseauxActifs.includes("pinterest") && (
            <details className={VOLET} data-volet="pinterest" open>
              <summary className={RESUME}>Pinterest : lien, tableau et texte pour malvoyants</summary>
              <div className="flex flex-col gap-3 pt-2">
                <label className="flex flex-col gap-1 text-sm text-texte-doux">Lien du site <input type="url" name="epingle-url" value={epingle.url} onChange={(e) => setEpingle((p) => ({ ...p, url: e.target.value }))} className={CHAMP} /></label>
                <label className="flex flex-col gap-1 text-sm text-texte-doux">Tableau <input type="text" name="epingle-tableau" value={epingle.tableau} onChange={(e) => setEpingle((p) => ({ ...p, tableau: e.target.value }))} className={CHAMP} /></label>
                <label className="flex flex-col gap-1 text-sm text-texte-doux">Texte pour malvoyants <input type="text" name="epingle-alt" value={epingle.texteAlternatif} onChange={(e) => setEpingle((p) => ({ ...p, texteAlternatif: e.target.value }))} className={CHAMP} /></label>
                <p className="-mt-2 text-xs text-texte-doux">Cette description vaut pour toutes les images.</p>
                {typeDevine === "video" && (
                  <label className="flex flex-col gap-1 text-sm text-texte-doux">
                    Image de couverture (verticale 9:16)
                    <input type="file" name="epingle-couverture" accept="image/jpeg,image/png,image/webp" onChange={(e) => setCouverture(e.target.files?.[0] ?? null)} className={CHAMP} />
                  </label>
                )}
                <label className={CASE}>
                  <input type="checkbox" name="epingle-ia" checked={epingle.contenuIA} onChange={(e) => setEpingle((p) => ({ ...p, contenuIA: e.target.checked }))} className="size-5 accent-orange" /> Image modifiée par un outil automatique
                </label>
                <p className="text-xs text-texte-doux">Pour Pinterest, le Studio choisit la date de l&apos;épingle.</p>
              </div>
            </details>
          )}
          {pdfLinkedin && (
            <details className={VOLET} data-volet="linkedin-pdf">
              <summary className={RESUME}>LinkedIn : le document PDF</summary>
              <p className="pt-2 text-sm text-texte-doux">LinkedIn affiche le document sous votre texte. Le nom du fichier sert de titre : donnez-lui un nom clair avant de le déposer.</p>
            </details>
          )}
        </fieldset>
      </div>

      <div role="group" aria-label="Valider l'entrée" className="sticky bottom-0 z-10 flex flex-col gap-2 border-t border-trait bg-surface-1 p-3">
        {retour?.ok === false && retour.aConfirmer && (
          <p role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-trait-fort bg-surface-1 p-3 text-sm text-texte">{retour.avertissement} <button type="button" disabled={enCours} className="inline-flex min-h-11 items-center rounded-lg border border-orange px-4 text-sm font-semibold text-orange-vif" onClick={() => void envoyer(retour.aConfirmer)}>Ajouter quand même</button></p>
        )}
        {retour?.ok === false && !retour.aConfirmer && <p role="alert" className="rounded-lg border border-trait-fort bg-surface-1 p-3 text-sm text-texte">{retour.message}</p>}
      {retour?.ok === true && phrases.length > 0 && <p role="status" className="rounded-lg border border-orange bg-orange-doux p-3 text-sm text-texte">{nombre > 1 ? `${nombre} publications programmées. ` : "Programmé. "}{[...new Set(phrases)].join(" ")}{retour.avertissement ? ` ${retour.avertissement}` : ""}{nonEnvoye ? ` ${nonEnvoye}` : ""}</p>}
      {retour?.ok === true && phrases.length === 0 && <p role="status" className="rounded-lg border border-orange bg-orange-doux p-3 text-sm text-texte">{nombre > 1 ? `${nombre} publications ajoutées` : "Ajouté"} en « Proposée ». Vous le verrez dans la semaine, en pointillé. Rien ne part sans votre validation.{retour.avertissement ? ` ${retour.avertissement}` : ""}{nonEnvoye ? ` ${nonEnvoye}` : ""}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={enCours || !aDesFichiers || !!messageCompte} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-orange px-5 text-sm font-extrabold text-sur-orange hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange disabled:opacity-60">Programmer</button>
          <button type="button" disabled={enCours || !!messageCompte} className={BOUTON_2} onClick={() => { confirme.current = { passe: false, proximite: false }; void envoyer(undefined, false); }}>Garder en proposé</button>
          {onFermer && <button type="button" disabled={enCours} className={BOUTON_2} onClick={onFermer}>Annuler</button>}
          {!aDesFichiers && <span className="text-xs text-texte-doux">Déposez un fichier pour programmer.</span>}
          {messageCompte && <span role="status" className="text-xs font-semibold text-texte">{messageCompte}</span>}
        </div>
      </div>
    </form>
  );
}
