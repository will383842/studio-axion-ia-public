/**
 * X-23 · les ordres « expliquer », compris SANS Claude. PUR : aucune lecture, aucun appel. `null` : la demande n'est pas
 * pour ces cartes, la suite du chat décide.
 */
import { placerCaptures, type Cadre01, type CaptureFacecam } from "@/domaine/captures-facecam";
import type { MotHorodate } from "@/domaine/types";
import { nombresDits } from "@/moteurs/montage-facecam-animee/realisateur/mots";
import { cadreCapture } from "../captures-animation";
import { champsJauge, jaugePermise, lireJauge, PHRASE_SOURCE, type JaugeLue } from "./jauge-chiffre";
import type { MessageFil } from "./role";
import { captureCoupee, ECRAN_EN_GRAND, JAUGE_CHIFFRE, TELEPHONE, type CarteExpliquer } from "@/briques/motion/expliquer";
import { REGLES_ECRAN_PARTAGE } from "@/briques/habillage-facecam/ecran-partage";
import type { EtatMonteur, PassageMonteur } from "./appliquer";
import { coupesActives, finPriseDepuisMontee, finVersMontee, horloge, priseVersMontee, type MotMonteur } from "./temps";

export type OrdreExpliquer =
  | { type: "poser"; carte: CarteExpliquer; debutMot: number; finMot: number; nom?: string; remplace?: string; proposerTelephone?: true }
  | { type: "regler"; passageId: string; dureeSec?: 1 | -1; cote?: "gauche" | "droite"; zone?: Cadre01 }
  | { type: "retirer"; passageId: string };

const DUREE_SEC = 5;
const PROCHAINE_FOIS = "arrive avec la prochaine mise à jour.";
const LEGENDE_MOTS = 6;
const [DUREE_MIN, DUREE_MAX] = REGLES_ECRAN_PARTAGE.dureeSec;
/** Passages qui occupent l'image : une capture ne s'y pose pas. */
const OCCUPANTS = new Set(["ajouterCarte", "ecranPartage", "titre", "generique", "miseEnPage"]);
const GUILLEMETS = /«\s*([^»]*?)\s*»|"([^"]*)"|“([^”]*)”/g;

const plat = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ").replace(/-/g, " ").replace(/[.!?,;]+(\s|$)/g, "$1").replace(/\s+/g, " ").trim();
const contient = (texte: string, suite: string) => !!suite && ` ${texte} `.includes(` ${suite} `);

/** Une case sur neuf. « à gauche » seul est un côté, pas une zone. */
export function zoneDite(t: string): Cadre01 | null {
  const s = plat(t);
  const milieu = /\b(au|le) (milieu|centre)\b/.test(s);
  const rang = /\b(en|le) haut\b/.test(s) ? 0 : /\b(en|le) bas\b/.test(s) ? 2 : milieu ? 1 : null;
  if (rang === null) return null;
  const colonne = /\bgauche\b/.test(s) ? 0 : /\bdroite\b/.test(s) ? 2 : 1;
  return { x: colonne / 3, y: rang / 3, l: 1 / 3, h: 1 / 3 };
}

const enHauteur = (c: { largeur: number; hauteur: number }) => c.hauteur / c.largeur >= TELEPHONE.rapportMin;

const captureDe = (c: CarteExpliquer | undefined) => (c && "captureId" in c ? c.captureId : undefined);

const passagesExpliquer = (passages: readonly PassageMonteur[]) => passages.filter((p) => !!p.expliquer);

/** Premier mot monté de la phrase dite. */
function motDe(mots: readonly MotMonteur[], phrase: string): MotMonteur | undefined {
  const dits = mots.filter((m) => m.monteeSec !== null).map((m) => ({ m, n: plat(m.mot).replace(/[^a-z0-9 ]/g, "") })).filter((x) => x.n);
  const cherche = plat(phrase).replace(/[^a-z0-9 ]/g, "").split(" ").filter(Boolean);
  if (!cherche.length) return undefined;
  const joints = dits.map((x) => x.n);
  for (let i = 0; i < joints.length; i++) if (contient(joints.slice(i, i + cherche.length).join(" "), cherche.join(" "))) return dits[i].m;
  return undefined;
}

function regler(s: string, x: { passages: readonly PassageMonteur[] }): { ordre: OrdreExpliquer } | { dire: string } | null {
  const nommee = /\bjauge\b/.test(s) ? true : /\b(capture|ecran)\b/.test(s) ? false : null;
  const poses = passagesExpliquer(x.passages).filter((p) => nommee === null || (p.expliquer!.sorte === "jauge-chiffre") === nommee);
  if (!poses.length) return null;
  const retrait = /^(enleve|retire|supprime)( (la|ca|la capture|cette capture|ma capture|l ecran|la jauge|cette jauge))?( en grand)?$/.test(s);
  const duree = /^((laisse|garde|montre)( la| la capture| la jauge)? )?(plus|moins) longtemps( la jauge)?$/.exec(s);
  const cote = /^((mets|place) (moi|toi|la vignette) )?a (gauche|droite)$/.exec(s);
  const zone = /^(montre|agrandis)( moi)? ((le|la partie|la zone|en|au) )/.test(s) && !/\ben grand\b/.test(s) ? zoneDite(s) : null;
  if (!retrait && !duree && !cote && !zone) return null;
  if (poses.length > 1) return { dire: `Laquelle ? Il y en a à ${poses.map((p) => horloge(p.debutSec)).join(" et à ")}.` };
  const passageId = poses[0].id;
  if (retrait) return { ordre: { type: "retirer", passageId } };
  if (duree) return { ordre: { type: "regler", passageId, dureeSec: duree[4] === "plus" ? 1 : -1 } };
  if (zone) return { ordre: { type: "regler", passageId, zone } };
  return { ordre: { type: "regler", passageId, cote: cote![4] as "gauche" | "droite" } };
}

/** Les champs d'une réponse : un nombre seul après « Sur combien ? » est le maximum, « m:ss » seul est un moment. */
function champsReponse(reponse: string, question: string | undefined): JaugeLue {
  const seul = reponse.trim().replace(/[\s.!]+$/, "");
  if (/^\d{1,2}:\d{2}$/.test(seul)) return champsJauge(`à ${seul}`);
  if (question === "Sur combien ?" && /^\d+([.,]\d+)?$/.test(seul)) return champsJauge(`sur ${seul}`);
  return champsJauge(reponse);
}

/** La réponse à une question de la jauge : la demande d'avant, complétée. Aucune question juste avant : `null`. */
function reponseJauge(demande: string, fil: readonly MessageFil[]): JaugeLue | null {
  const question = /^(Quel chiffre \?|Sur combien \?|Vous le dites .+ fois : )/;
  const posee = (t: string) => t === PHRASE_SOURCE || question.test(t);
  let i = fil.length - 1;
  if (i < 1 || fil[i].de !== "monteur" || !posee(fil[i].texte)) return null;
  // Seuls ces débuts comptent : un « oui » ou un autre ordre ne devient jamais une source.
  const attendu = fil[i].texte;
  const source = /^\s*(?:c['’]est|d['’]après|selon|ça vient de)\s+(.+?)[\s.!]*$/i.exec(demande)?.[1];
  const marque = /^\s*(source\b|sur\s+\d|à\s+\d|\d)/i.test(demande);
  if (!marque && !source) return null;
  if (!marque && attendu !== PHRASE_SOURCE) return null;
  const reponses = [source && !/^(mon chiffre|moi)$/i.test(source) ? { source: source.slice(0, 60) } : champsReponse(demande, attendu)];
  for (; i >= 1 && fil[i].de === "monteur" && posee(fil[i].texte); i -= 2) {
    const avant = fil[i - 1];
    if (avant.de !== "will") return null;
    const lue = lireJauge(avant.texte);
    if (lue) return Object.assign(lue, ...reponses);
    reponses.unshift(champsReponse(avant.texte, fil[i - 2]?.texte));
  }
  return null;
}

function poserJauge(lue: JaugeLue, x: { mots: readonly MotMonteur[]; possibles: ReadonlySet<CarteExpliquer["sorte"]> }): { ordre: OrdreExpliquer } | { dire: string } {
  if (!x.possibles.has("jauge-chiffre")) return { dire: `Pas encore possible : la jauge ${PROCHAINE_FOIS}` };
  const r = jaugePermise({ lue, mots: x.mots });
  return r.ok ? { ordre: { type: "poser", carte: r.carte, debutMot: r.debutMot, finMot: r.finMot } } : { dire: r.dire };
}

export function ordresExpliquer(
  demande: string,
  x: { mots: readonly MotMonteur[]; captures: readonly CaptureFacecam[]; passages: readonly PassageMonteur[]; possibles: ReadonlySet<CarteExpliquer["sorte"]>; fil?: readonly MessageFil[] },
): { ordre: OrdreExpliquer } | { dire: string } | null {
  const lue = lireJauge(demande) ?? reponseJauge(demande, x.fil ?? []);
  if (lue) return poserJauge(lue, x);
  // Les mots entre guillemets sont à la personne : moment ou légende, jamais lus comme un ordre.
  const cites = [...demande.matchAll(GUILLEMETS)].map((m) => ({ texte: (m[1] ?? m[2] ?? m[3] ?? "").trim(), avant: plat(demande.slice(0, m.index)) }));
  const s = plat(demande.replace(GUILLEMETS, " "));
  const nommes = x.captures.filter((c) => contient(s, plat(c.nom)));
  const verbe = /\b(montre|montrer|affiche|afficher|mets|mettre|agrandis)\b/.test(s);
  const surLaCapture = /\bcaptures?\b/.test(s) || nommes.length > 0;
  const telephone = verbe && /\bdans (un|le) telephone\b/.test(s) && (surLaCapture || /\b(mets|mettre|montre|affiche) (la|ca)\b/.test(s));
  const grand = !telephone && verbe && /\ben grand\b/.test(s) && (surLaCapture || /\b(mon|l|cet|cette) ecran en grand\b/.test(s));
  if (!grand && !telephone) return cites.length ? null : regler(s, x);
  const sorte = telephone ? "capture-telephone" : "ecran-en-grand";
  if (!x.possibles.has(sorte)) return { dire: `Pas encore possible : ${telephone ? "la capture dans un téléphone" : "l'écran en grand"} ${PROCHAINE_FOIS}` };
  if (!x.captures.length) return { dire: "Ajoutez d'abord une capture, dans « J'envoie »." };
  // « mets-la dans un téléphone » : la capture déjà posée en grand, au même moment.
  const momentDit = /\bquand je dis\b|\ba \d{1,2}:\d{2}\b/.test(s);
  const posees = passagesExpliquer(x.passages).filter((p) => p.expliquer!.sorte === "ecran-en-grand");
  const remplacee = telephone && !momentDit && !nommes.length && posees.length === 1 ? posees[0] : undefined;
  const parGuillemets = x.captures.filter((c) => cites.some((q) => plat(q.texte) === plat(c.nom)));
  const choix = remplacee ? x.captures.filter((c) => c.id === captureDe(remplacee.expliquer)) : parGuillemets.length ? parGuillemets : nommes.length ? [...nommes].sort((a, b) => b.nom.length - a.nom.length).slice(0, 1) : x.captures;
  if (choix.length !== 1) return { dire: `Laquelle ? ${x.captures.map((c) => `« ${c.nom} »`).join(", ")}.` };
  const capture = choix[0];
  if (telephone && !(capture.largeur > 1 && capture.hauteur > 1)) return { dire: "Je ne connais pas la taille de cette image : ajoutez-la à nouveau." };
  if (telephone && !enHauteur(capture)) return { dire: x.possibles.has("ecran-en-grand") ? "Cette capture est en largeur : je peux la montrer en grand." : `Pas encore possible : une capture en largeur ne tient pas dans un téléphone, et l'écran en grand ${PROCHAINE_FOIS}` };

  const dit = cites.find((q) => /quand je dis$/.test(q.avant));
  const sansGuillemets = !dit ? /\bquand je dis (.+)$/.exec(s)?.[1] : undefined;
  const instant = /\ba (\d{1,2}):(\d{2})\b/.exec(s);
  let mot: MotMonteur | undefined;
  if (remplacee) {
    mot = x.mots.find((m) => m.monteeSec !== null && m.debutPriseSec >= remplacee.ancre.debutPriseSec);
  } else if (dit || sansGuillemets) {
    const phrase = dit?.texte ?? sansGuillemets!;
    mot = motDe(x.mots, phrase);
    if (!mot) return { dire: `Je n'entends pas « ${phrase} » dans la vidéo.` };
  } else if (instant) {
    const sec = Number(instant[1]) * 60 + Number(instant[2]);
    // Au plus tôt dans la VIDÉO : une phrase déplacée casse l'ordre de la prise.
    mot = x.mots.filter((m) => m.monteeSec !== null && m.monteeSec >= sec).sort((a, b) => a.monteeSec! - b.monteeSec!)[0];
  } else {
    const montes = x.mots.filter((m) => m.monteeSec !== null).map((m) => ({ mot: m.mot, debutSec: m.monteeSec!, finSec: m.monteeSec! + (m.finPriseSec - m.debutPriseSec), m }));
    const placee = placerCaptures([capture], montes).placees[0];
    mot = placee ? montes[placee.mot].m : undefined;
  }
  if (!mot) return { dire: `Dites-moi à quel moment : « montre ma capture ${telephone ? "dans un téléphone" : "en grand"} quand je dis … » ou « à 0:20 ».` };
  const finMot = x.mots.filter((m) => m.monteeSec !== null && m.monteeSec >= mot.monteeSec! && m.monteeSec < mot.monteeSec! + (telephone ? TELEPHONE.dureeSec : DUREE_SEC)).at(-1) ?? mot;

  const moment = s.replace(/\bquand je dis .*$/, "");
  const dite = zoneDite(moment);
  const cote = !dite && /\ba gauche\b/.test(moment) ? "gauche" : "droite";
  // X-23d : sans zone dite, celle dessinée à l'ajout.
  const zone = dite ?? capture.zone;
  const legende = cites.find((q) => q !== dit && q.texte && !x.captures.some((c) => plat(c.nom) === plat(q.texte)))?.texte.split(/\s+/).slice(0, LEGENDE_MOTS).join(" ");
  const commun = { captureId: capture.id, largeur: capture.largeur, hauteur: capture.hauteur, ...(legende ? { legende } : {}) };
  const carte: CarteExpliquer = telephone ? { sorte: "capture-telephone", ...commun } : { sorte: "ecran-en-grand", ...commun, cote, ...(zone ? { zone } : {}) };
  const proposer = grand && enHauteur(capture) && x.possibles.has("capture-telephone");
  return { ordre: { type: "poser", carte, debutMot: mot.index, finMot: finMot.index, nom: capture.nom, ...(remplacee ? { remplace: remplacee.id } : {}), ...(proposer ? { proposerTelephone: true as const } : {}) } };
}

function description(c: CarteExpliquer, nom = "sans nom"): string {
  if (c.sorte === "jauge-chiffre") return `Jauge : ${String(c.valeur).replace(".", ",")}${c.unite === "%" ? " %" : ` sur ${c.maximum}`}, source : ${c.source}`;
  return `${c.sorte === "capture-telephone" ? "Téléphone" : "Écran en grand"} : capture « ${nom} »`;
}

export function appliquerExpliquer(
  etat: EtatMonteur,
  o: OrdreExpliquer,
  x: { mots: readonly MotMonteur[]; nouvelId: (p: string) => string },
): { etat: EtatMonteur; phrase: string } | { refus: string } {
  const passages = etat.facecam.passages as PassageMonteur[];
  const avec = (liste: PassageMonteur[]) => ({ ...etat, facecam: { ...etat.facecam, passages: liste } });
  const coupes = coupesActives(etat.facecam, etat.reglages.coupesDemandees);
  const pris = (debutSec: number, finSec: number, sauf?: string) =>
    passages.find((p) => p.id !== sauf && OCCUPANTS.has(p.operation?.type ?? "") && Math.min(p.finSec, finSec) - Math.max(p.debutSec, debutSec) > 0.05);
  const refusPris = (p: PassageMonteur) => ({ refus: `Il y a déjà une carte à ${horloge(p.debutSec)} : enlevez-la ou choisissez un autre moment.` });

  if (o.type === "poser") {
    const mot = x.mots[o.debutMot];
    if (!mot || mot.monteeSec === null) return { refus: "Ce moment a été coupé : choisissez-en un autre." };
    const debutSec = priseVersMontee(mot.debutPriseSec, coupes);
    const telephone = o.carte.sorte === "capture-telephone";
    const jauge = o.carte.sorte === "jauge-chiffre";
    const finPriseSec = finPriseDepuisMontee(debutSec, debutSec + (telephone ? TELEPHONE.dureeSec : jauge ? JAUGE_CHIFFRE.dureeSec : DUREE_SEC), coupes);
    const finSec = finVersMontee(mot.debutPriseSec, finPriseSec, coupes);
    const dejaLa = pris(debutSec, finSec, o.remplace);
    if (dejaLa) return refusPris(dejaLa);
    const texte = description(o.carte, o.nom);
    const passage: PassageMonteur = {
      id: x.nouvelId("pas"),
      type: jauge ? "ecran-partage" : "carte",
      debutSec,
      finSec,
      modele: "sur-mesure",
      texte,
      origine: "demande",
      ancre: { debutPriseSec: mot.debutPriseSec, finPriseSec },
      operation: { type: "ajouterCarte", debutMot: o.debutMot, finMot: o.finMot, modele: null, textes: [], html: null, disposition: jauge ? "ecran-partage" : "plein-ecran", description: texte, animationGardeeId: null },
      expliquer: o.carte,
    };
    const liste = [...passages.filter((q) => q.id !== o.remplace), passage];
    if (o.carte.sorte === "jauge-chiffre") return { etat: avec(liste), phrase: `Je pose la jauge à ${horloge(debutSec)}, avec « Source : ${o.carte.source} ».` };
    if (o.carte.sorte === "capture-telephone") {
      const haut = captureCoupee(o.carte) ? " Je montre le haut de la capture." : "";
      return { etat: avec(liste), phrase: `Je mets votre capture dans un téléphone à ${horloge(debutSec)}.${haut}` };
    }
    const lisible = cadreCapture(o.carte, ECRAN_EN_GRAND).texteLisible;
    const petit = !o.carte.zone && lisible === false ? " Le texte sera trop petit. Dites-moi quelle partie montrer : « en haut à gauche », « au milieu »…" : "";
    const aussi = o.proposerTelephone ? " Je peux la mettre dans un téléphone." : "";
    return { etat: avec(liste), phrase: `Je montre votre capture en grand à ${horloge(debutSec)}, vous en petit à ${o.carte.cote}. Dans les autres formats, la capture est seule.${petit}${aussi}` };
  }

  const p = passages.find((q) => q.id === o.passageId && q.expliquer);
  if (!p?.expliquer) return { refus: "Je ne retrouve pas cette capture dans la vidéo." };
  if (o.type === "retirer") return { etat: avec(passages.filter((q) => q.id !== p.id)), phrase: `J'enlève la ${p.expliquer.sorte === "jauge-chiffre" ? "jauge" : "capture"} de ${horloge(p.debutSec)}.` };

  if (p.expliquer.sorte === "jauge-chiffre" && (o.cote || o.zone)) return { refus: "La jauge reste en haut de l'image." };
  if (p.expliquer.sorte === "capture-telephone" && (o.cote || o.zone)) return { refus: o.cote ? "Le téléphone reste au milieu." : "Le téléphone montre le haut de la capture." };
  let { finSec, ancre } = p;
  if (o.dureeSec) {
    const duree = Math.min(DUREE_MAX, Math.max(DUREE_MIN, Math.round((p.finSec - p.debutSec) * 1000) / 1000 + o.dureeSec));
    ancre = { ...p.ancre, finPriseSec: finPriseDepuisMontee(p.debutSec, p.debutSec + duree, coupes) };
    finSec = finVersMontee(ancre.debutPriseSec, ancre.finPriseSec, coupes);
    const dejaLa = pris(p.debutSec, finSec, p.id);
    if (dejaLa) return refusPris(dejaLa);
  }
  const carte = { ...p.expliquer, ...(o.cote ? { cote: o.cote } : {}), ...(o.zone ? { zone: o.zone } : {}) } as CarteExpliquer;
  const phrase = o.dureeSec ? `La ${p.expliquer.sorte === "jauge-chiffre" ? "jauge" : "capture"} reste ${Math.round(finSec - p.debutSec)} secondes.` : o.cote ? `Vous êtes maintenant à ${o.cote}.` : "Je montre cette partie de la capture.";
  return { etat: avec(passages.map((q) => (q.id === p.id ? { ...p, finSec, ancre, expliquer: carte } : q))), phrase };
}

/**
 * Au montage : une capture retirée (ou d'une autre vidéo, ou lecture en panne) ne sort pas ; une jauge dont le chiffre
 * n'est plus dit après une coupe part avec lui.
 */
export function expliquerEncorePermis<C extends { expliquer?: CarteExpliquer }>(cartes: C[] | undefined, x: { captures?: readonly { id: string }[]; mots: readonly MotHorodate[] }): C[] | undefined {
  if (!cartes?.some((c) => c.expliquer)) return cartes;
  const dits = nombresDits(x.mots.map((m) => ({ w: m.mot, a: m.debutSec, f: m.finSec })));
  return cartes.filter((c) => {
    const e = c.expliquer;
    if (!e) return true;
    if (e.sorte === "jauge-chiffre") return dits.has(Math.abs(e.valeur)) && (e.unite === "%" || dits.has(e.maximum));
    return !!x.captures?.some((v) => v.id === captureDe(e));
  });
}
