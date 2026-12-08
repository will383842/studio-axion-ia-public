import type { ReactNode } from "react";
import "@/components/calendrier/reperes-comptes.css";
import Link from "next/link";
import type { Metadata } from "next";
import { EnTetePage } from "@/components/ui/EnTetePage";
import { EtatVide } from "@/components/ui/EtatVide";
import { filtrerEntrees, type CriteresFiltre } from "@/domaine/calendrier/regroupement";
import { AlerteCadence } from "@/components/calendrier/AlerteCadence";
import { phraseAlerteFileCollaborateurs } from "@/domaine/cadence/alerte-file-collaborateurs";
import { lireParametre } from "@/services/_commun";
import { SectionStories } from "@/components/calendrier/SectionStories";
import { entreeSemaineDepuisPublication } from "@/domaine/cadence/semaine";
import { AlerteProximite } from "@/components/calendrier/AlerteProximite";
import { BandeauAujourdhui } from "@/components/calendrier/BandeauAujourdhui";
import { BandeauEcartDiffuseur } from "@/components/calendrier/BandeauEcartDiffuseur";
import { RelectureAuChargement } from "@/components/calendrier/RelectureAuChargement";
import { lireEcartCalendrier } from "@/services/ecart-calendrier";
import type { EcartCalendrier } from "@/services/zernio";
import { VueAgenda } from "@/components/calendrier/VueAgenda";
import { BoutonValiderBrouillonsPinterest } from "@/components/calendrier/BoutonValiderBrouillonsPinterest";
import { validerBrouillonsPinterestAction } from "./actions/valider-brouillons-pinterest";
import { VueVide } from "@/components/calendrier/VueVide";
import { SemaineAvecApercu } from "@/components/calendrier/ApercuPublication";
import { suiteFiltres } from "@/components/calendrier/filtres-suite";
import { LIBELLES_ENVOI } from "@/components/calendrier/apercu-reseau";
import { TYPES_CONTENU, type TypeContenu } from "@/components/calendrier/CarteEntreeCalendrier";
import { ETATS_CALENDRIER } from "@/components/calendrier/PastilleStatutPlan";
import { RESEAUX_CALENDRIER, basculerReseau } from "@/components/calendrier/BarreFiltres";
import { lireReseaux } from "@/components/calendrier/lire-reseaux";
import { lireComptes, nomsDesComptes } from "@/components/calendrier/lire-comptes";
import { libellePeriode } from "@/components/calendrier/BarreVue";
import { EnTeteCalendrier } from "@/components/calendrier/EnTeteCalendrier";
import { BandeauDepart, PanneauAFaire } from "@/components/calendrier/PanneauAFaire";
import { ReserveAPlacer } from "@/components/calendrier/ReserveAPlacer";
import { debutDeTexte } from "@/components/calendrier/VueJour";
import { VueJourAvecFiche, RapatrieesDuMois } from "@/components/calendrier/FicheRapatriees";
import type { IdReseau } from "@/domaine/types";
import { avecRepereCompte, entreeDepuisPublication, erreurSuppressionDe, etatAffiche } from "@/components/calendrier/apercu-reseau";
import { cleJour } from "@/lib/dates";
import { ajouterJoursParis, instantParis } from "@/lib/horloge-paris";
import { adresseVueJourOuverte, plageMois, plageSemaine } from "@/lib/calendrier-plages";
import { entreesAvecMedias } from "./charger-medias";
import { chargerCreneauxProposes, chargerPlanDuJour, type CreneauDuJour } from "./charger-plan";
import { comptesCibles, comptesParReseau, reperesComptes } from "./charger-comptes";
import { catalogueDesGuides } from "@/services/guide-du-catalogue";
import { PlanDuJour } from "@/components/calendrier/PlanDuJour";
import { AjouterDuJour } from "@/components/calendrier/AjouterDuJour";
import { PanneauAjout } from "@/components/calendrier/PanneauAjout";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { listerAProgrammer, listerCalendrier, type JourCalendrier } from "@/services/publications";
import { exigerSession } from "@/services/auth";
import { lireReglagesCadence } from "@/services/reglages-cadence";
import { lireCiblesFormat } from "@/services/reglages-cibles-format";
import { MoisAvecDeplacement } from "@/components/calendrier/MoisAvecDeplacement";
import { entreesDuMois } from "./entrees-mois";
import { BilanParCompte, BilanSemaine } from "@/components/calendrier/BilanSemaine";
import { BilanCompact } from "@/components/calendrier/BilanCompact";
import { nombreDePublications, phrasePublications } from "@/components/calendrier/compteurs-publications";
import { LegendeCalendrier } from "@/components/calendrier/LegendeCalendrier";
import { annotationsAgenda, bilanDesEntrees, entreeAvecFormat, entreeCompteur, comptesPourSemaine } from "@/components/calendrier/rangees-calendrier";

export const metadata: Metadata = { title: "Calendrier" };
export const dynamic = "force-dynamic";

const FUSEAU = "Europe/Paris";
const moisAnnee = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: FUSEAU });

/** « AAAA-MM-JJ » réel, ou « AAAA-MM » (→ le 1er) ; sinon null. */
function lireDate(brut: string | undefined): string | null {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(brut ?? "");
  if (!m) return null;
  const jour = `${m[1]}-${m[2]}-${m[3] ?? "01"}`;
  const d = new Date(`${jour}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== jour ? null : jour;
}

const TYPES_CONNUS = Object.keys(TYPES_CONTENU) as TypeContenu[];
const ETATS_CONNUS: readonly string[] = [...ETATS_CALENDRIER, ...Object.keys(LIBELLES_ENVOI)];
const MOT_MAX = 100;

type Brut = string | string[] | undefined;
const liste = (brut: Brut) => (brut === undefined ? [] : (Array.isArray(brut) ? brut.join(",") : brut).split(",").map((v) => v.trim()));

/** Filtres d'après ?types=a,b&etats=a,b&q=mot : valeurs inconnues ignorées, ordre de la maquette, mot borné. Sans réseaux (voir `lireReseaux`). */
function lireFiltres(p: { types?: Brut; etats?: Brut; q?: Brut; comptes?: Brut }): CriteresFiltre {
  const types = new Set(liste(p.types));
  const etats = new Set(liste(p.etats));
  const q = (Array.isArray(p.q) ? p.q[0] : p.q) ?? "";
  return { types: TYPES_CONNUS.filter((t) => types.has(t)), etats: ETATS_CONNUS.filter((e) => etats.has(e)), motCle: q.trim().slice(0, MOT_MAX), comptes: lireComptes(p.comptes) };
}

/** Le texte sur lequel le mot cherché porte, le même dans toutes les vues : titre de la vidéo et texte de la publication. */
const texteRecherche = (p: { video?: { titre?: string | null } | null; texte?: string | null }): string => [p.video?.titre, p.texte].filter(Boolean).join(" ");

/**
 * Filtre les entrées par tous les critères, le mot cherché compris, en cherchant le mot sur `texteRecherche` (et non sur le titre
 * affiché, qui change d'une vue à l'autre). Le titre des entrées rendues n'est pas modifié ; le mot est retiré des critères suivants.
 */
function filtrerParTexte<T extends EntreeCarte>(entrees: readonly T[], textes: readonly string[], criteres: CriteresFiltre): T[] {
  const copies = entrees.map((e, i) => ({ ...e, titre: textes[i], origine: e }));
  return filtrerEntrees(copies, criteres).map((c) => c.origine);
}

/** « &reseaux=… » à ajouter aux adresses quand un filtre est actif ; rien si tous les réseaux de la barre sont allumés. */
function suiteReseaux(actifs: readonly IdReseau[]): string {
  return actifs.length === RESEAUX_CALENDRIER.length ? "" : `&reseaux=${actifs.join(",")}`;
}

/** Ajoute le filtre des réseaux à une adresse du calendrier (rien si tous sont allumés). */
function avecReseaux(base: string, actifs: readonly IdReseau[], filtres = ""): string {
  const suite = suiteReseaux(actifs) + filtres;
  return !suite ? base : base.includes("?") ? `${base}${suite}` : `${base}?${suite.slice(1)}`;
}

/** « + Ajouter » ouvre le formulaire d'ajout dans la vue regardée (Semaine, Mois ou Jour), sans la quitter : `date` = le jour proposé, sinon aujourd'hui. */
const lienAjouter = (vue: "semaine" | "mois" | "jour", jour?: string, reseaux?: readonly IdReseau[]) => avecReseaux(`/calendrier?vue=${vue}&date=${jour ?? cleJour(new Date())}&ajout=1`, reseaux ?? RESEAUX_CALENDRIER);

/** `?ajout=` : une seule valeur, ou rien. */
const lireAjout = (v: Brut | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/**
 * Le formulaire d'ajout des vues Semaine et Mois, au-dessus de la grille (rien sans `?ajout=`). Le jour proposé est `?date=` ou aujourd'hui,
 * jamais un jour passé ; les comptes sont lus en base seulement quand le panneau s'ouvre.
 */
async function panneauAjout(ajout: string | undefined, compte: string | undefined, dateDemandee: string | null, reseauxActifs: IdReseau[]) {
  if (!ajout) return null;
  const aujourdhui = cleJour(new Date());
  const [comptes, comptesReseau, guides] = await Promise.all([comptesCibles(reseauxActifs), comptesParReseau(reseauxActifs), catalogueDesGuides()]);
  const jour = dateDemandee && dateDemandee >= aujourdhui ? dateDemandee : aujourdhui;
  return <PanneauAjout jour={jour} reseaux={reseauxActifs} comptes={comptes} comptesReseau={comptesReseau} guides={guides} compte={compte} ajout={ajout} />;
}

function moisVoisin(mois: string, delta: number): string {
  const d = new Date(`${mois}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

/**
 * CALENDRIER (AV2.4-2) — niveau 3 : semaine par semaine. Mode Agenda (liste par jour) à 860 px et moins,
 * 7 colonnes au-delà, « À programmer » en bas.
 * Les publications « simulation » ne sont JAMAIS montrées comme programmées (pastille Essai).
 */
export default async function PageCalendrier({ searchParams }: { searchParams: Promise<{ semaine?: string; vue?: string; date?: string; reseaux?: string; types?: Brut; etats?: Brut; q?: Brut; comptes?: Brut; ouvrir?: string; ajout?: Brut; compte?: Brut }> }) {
  await exigerSession();
  const params = await searchParams;
  const dateDemandee = lireDate(params.date);
  const reseauxActifs = lireReseaux(params.reseaux);
  const filtres = lireFiltres(params);
  const suiteF = suiteFiltres(filtres);
  // Les adresses gardent réseaux ET filtres ; `base` = la vue sans filtres (le pont y ajoute types, états, mot).
  const suite = suiteReseaux(reseauxActifs) + suiteF;
  // RAP-3 : mesure locale de l'écart avec le diffuseur (bandeau en haut, seulement s'il y a quelque chose à dire).
  const ecart = await lireEcartCalendrier();
  const maintenant = new Date().getTime();
  if (params.vue === "jour") {
    const jour = dateDemandee ?? cleJour(new Date());
    // Journée de Paris, de minuit à minuit (23 h ou 25 h le jour d'un changement d'heure).
    const finIso = new Date(new Date(instantParis(ajouterJoursParis(jour, 1), "00:00")).getTime() - 1).toISOString();
    const [calendrier, plan, proposees, comptes, comptesReseau, guides, canauxRepere] = await Promise.all([listerCalendrier(instantParis(jour, "00:00"), finIso), chargerPlanDuJour(jour, cleJour(new Date())), chargerCreneauxProposes(jour, jour), comptesCibles(reseauxActifs), comptesParReseau(reseauxActifs), lireAjout(params.ajout) ? catalogueDesGuides() : Promise.resolve([]), reperesComptes()]);
    return <PageJour jour={jour} reseauxActifs={reseauxActifs} filtres={filtres} calendrier={calendrier} plan={plan} proposees={proposees} comptes={comptes} comptesReseau={comptesReseau} guides={guides} canauxRepere={canauxRepere} compte={lireAjout(params.compte)} ecart={ecart} maintenant={maintenant} ouvrir={params.ouvrir ?? null} ajout={lireAjout(params.ajout)} />;
  }
  if (params.vue === "mois") {
    const plage = plageMois(dateDemandee ?? cleJour(new Date()));
    const proposees = await chargerCreneauxProposes(plage.jours[0], plage.jours[plage.jours.length - 1]);
    return <VueMois proposees={proposees} panneau={await panneauAjout(lireAjout(params.ajout), lireAjout(params.compte), dateDemandee, reseauxActifs)} plage={plage} repere={dateDemandee ?? cleJour(new Date())} calendrier={await listerCalendrier(plage.debutIso, plage.finIso)} canauxRepere={await reperesComptes()} suite={suite} reseauxActifs={reseauxActifs} filtres={filtres} ecart={ecart} maintenant={maintenant} />;
  }
  const aujourdhuiCle = cleJour(new Date());
  const decalageDemande = Math.max(-52, Math.min(52, Number.parseInt(params.semaine ?? "0", 10) || 0));
  // La semaine est toujours construite en jours de Paris (jamais à l'heure du serveur).
  // ?date= (vue semaine) : la semaine qui contient ce jour ; ?semaine=N reste le décalage relatif (borné à ±52).
  const plage = plageSemaine(dateDemandee ?? ajouterJoursParis(aujourdhuiCle, decalageDemande * 7));
  const lundiCle = plage.jours[0];
  const decalage = Math.round((Date.parse(`${lundiCle}T12:00:00Z`) - Date.parse(`${plageSemaine(aujourdhuiCle).jours[0]}T12:00:00Z`)) / (7 * 86_400_000));
  // Avec ?date=, la navigation reste portée par ?date= (pas de saut si la date dépasse ±52 semaines).
  const lienSemaine = (delta: number) => avecReseaux(dateDemandee ? `/calendrier?vue=semaine&date=${ajouterJoursParis(lundiCle, delta * 7)}` : `/calendrier?semaine=${decalageDemande + delta}`, reseauxActifs, suiteF);
  const jours = plage.jours.map((j) => new Date(`${j}T12:00:00Z`));
  const alerteFileCollab = phraseAlerteFileCollaborateurs(await lireParametre<unknown>("collaborateurs.postsAuto.alerte", null).catch(() => null));
  // Les réglages de cadence (heures proposées, quota par jour, objectifs) servent aux avertissements affichés sous l'alerte de proximité (C2b2) : lecture seule, jamais bloquante.
  const [calendrier, aProgrammer, reglagesCadence, ciblesFormat, canauxRepere, proposeesBrutes] = await Promise.all([listerCalendrier(plage.debutIso, plage.finIso), listerAProgrammer(), lireReglagesCadence(), lireCiblesFormat(), reperesComptes(), chargerCreneauxProposes(plage.jours[0], plage.jours[6])]);
  const parJour = new Map(calendrier.map((j) => [j.jour, j.publications]));
  const aujourdhui = aujourdhuiCle;
  // Brouillons Pinterest des 7 prochains jours (la fenêtre du bouton, pas la semaine affichée) : le bouton se masque à 0 et dit le nombre.
  const finFenetre = ajouterJoursParis(aujourdhuiCle, 7);
  const prochains = (await Promise.resolve(listerCalendrier(instantParis(aujourdhuiCle, "00:00"), instantParis(finFenetre, "00:00"))).catch(() => [])) ?? [];
  const brouillonsPinterest = prochains.flatMap((j) => j.publications).filter((p) => p.reseau === "pinterest" && etatAffiche(p, new Date(maintenant)) === "brouillon" && cleJour(p.date) >= aujourdhuiCle && cleJour(p.date) < finFenetre).length;
  // Les essais (rien n'a été envoyé) ne comptent pas comme des publications : ils sont annoncés à part.
  const semaine = jours.flatMap((j) => parJour.get(cleJour(j)) ?? []);
  const adresseSemaine = dateDemandee ? `/calendrier?vue=semaine&date=${dateDemandee}` : decalageDemande ? `/calendrier?semaine=${decalageDemande}` : "/calendrier";
  // « À faire » : à corriger, à valider, brouillons ; les essais n'y sont pas.
  const aFaire = semaine.filter((p) => p.via !== "simulation").map((p) => {
    const e = entreeDepuisPublication(p, new Date(maintenant));
    // Un brouillon Buffer reste un brouillon à compléter pour le panneau.
    return { cle: e.cle, etat: e.etat === "brouillon_buffer" ? "brouillon" : e.etat, titre: debutDeTexte(p.texte) || e.titre, href: e.lienSource ?? adresseVueJourOuverte(e.jour, e.cle) };
  });
  // Entrées de la semaine et filtres RC-37 : pour l'instant les réseaux allumés (?reseaux=), partagés par la grille et l'agenda.
  // Même état affiché sur ordinateur et sur téléphone : un envoi refusé, à vérifier ou en cours n'est plus « Programmé ».
  const entreesBrutes = (await entreesAvecMedias(semaine, new Date(maintenant))).map((e) => avecRepereCompte(e, canauxRepere)).map(entreeAvecFormat);
  // Tous les réseaux de la barre allumés : aucun filtre (YouTube et les autres réseaux restent visibles).
  const criteresComplets: CriteresFiltre = { ...filtres, reseaux: reseauxActifs.length === RESEAUX_CALENDRIER.length ? undefined : reseauxActifs };
  // Le mot est déjà appliqué ici (sur titre + texte) : la grille et l'Agenda reçoivent des critères SANS mot, sinon ils refiltreraient sur le titre seul.
  const criteres: CriteresFiltre = { ...criteresComplets, motCle: "" };
  const entreesSemaine = filtrerParTexte(entreesBrutes, semaine.map(texteRecherche), criteresComplets);
  const visibles = entreesSemaine;
  // Créneaux « Proposée » : mêmes filtres que la grille (réseaux, type, état, mot sur le titre), montrés à part des publications. Ils n'entrent dans AUCUN compte, bilan ni cadence.
  const proposees = filtrerEntrees(proposeesBrutes, criteresComplets);
  // Les essais (rien n'a été envoyé) ne comptent pas comme des publications, ni pour le bandeau, ni pour l'alerte.
  const visiblesReelles = visibles.filter((e) => e.etat !== "essai");
  // UN SEUL compte (`nombreDePublications`) pour la ligne de période, le bandeau Aujourd'hui, le bilan et les en-têtes de réseau,
  // publications du diffuseur comprises. La ligne de période et le bandeau suivent les filtres (comme la grille) ; le bilan et les
  // en-têtes de réseau portent sur toute la semaine, car leurs cibles ne dépendent pas de ce qu'on regarde.
  const total = nombreDePublications(visibles, { jours: plage.jours });
  const totalSemaine = nombreDePublications(entreesBrutes, { jours: plage.jours });
  // Bilan par format et réseau : toute la semaine, SANS les filtres (les cibles ne dépendent pas de ce qu'on regarde).
  const bilan = bilanDesEntrees(entreesBrutes, ciblesFormat, aujourdhui, lundiCle);
  const entreesCompteurs = entreesBrutes.map(entreeCompteur);
  // D5 : comptes LinkedIn et Facebook avec leur compteur de la semaine (lecture seule, `compterSemaineParCompte`).
  const comptesSemaine = comptesPourSemaine(canauxRepere, entreesCompteurs, { du: plage.jours[0], au: plage.jours[6], reglages: reglagesCadence });
  const essais = entreesBrutes.filter((e) => e.etat === "essai").length;
  const semainePassee = plage.jours[6] < aujourdhui;
  const lienAujourdhui = `/calendrier${suite ? `?${suite.slice(1)}` : ""}`;
  const baseSemaine = avecReseaux(adresseSemaine, reseauxActifs);
  // Une seule mention de la période : le nom relatif et les dates sont dans la barre, pas répétés dessous.
  const datesSemaine = `${moisAnnee.format(jours[0])} – ${moisAnnee.format(jours[6])}`;
  const libelleSemaine = decalage === 0 ? `Cette semaine · ${datesSemaine}` : decalage === 1 ? `Semaine prochaine · ${datesSemaine}` : decalage === -1 ? `Semaine dernière · ${datesSemaine}` : datesSemaine;

  const panneau = await panneauAjout(lireAjout(params.ajout), lireAjout(params.compte), dateDemandee, reseauxActifs);

  return (
    <div data-pleine-largeur>
      <EnTetePage titre="Calendrier" />
      <BandeauEcartDiffuseur ecart={ecart} maintenant={maintenant} />
      <BandeauDepart />
      <RelectureAuChargement ids={semaine.filter((p) => p.via === "zernio" && p.statut === "programmee" && !!p.idExterne && !(!!p.rapatrieeLe && !p.videoId && !p.visuelId)).slice(0, 20).map((p) => p.id)} />
      <EnTeteCalendrier
        vue="semaine"
        periode={libelleSemaine}
        reseauxActifs={reseauxActifs}
        lienReseau={(r) => avecReseaux(adresseSemaine, basculerReseau(reseauxActifs, r), suiteF)}
        lienTout={avecReseaux(adresseSemaine, [...RESEAUX_CALENDRIER], suiteF)}
        filtres={{ criteres: filtres, base: baseSemaine, noms: nomsDesComptes(canauxRepere) }}
        lienAjouter={lienAjouter("semaine", dateDemandee ?? (plage.jours.includes(aujourdhui) ? aujourdhui : lundiCle), reseauxActifs)}
        lienBilan="#bilan-semaine"
        liens={{
          precedent: lienSemaine(-1),
          suivant: lienSemaine(1),
          aujourdhui: `/calendrier${suite ? `?${suite.slice(1)}` : ""}`,
          // « Semaine » garde la date d'une vue datée ; sans date, il reste /calendrier.
          semaine: dateDemandee ? `/calendrier?vue=semaine&date=${dateDemandee}${suite}` : `/calendrier${suite ? `?${suite.slice(1)}` : ""}`,
          // « Mois » : le mois d'aujourd'hui si aujourd'hui est dans la semaine regardée, sinon le mois du lundi affiché.
          mois: `/calendrier?vue=mois&date=${plage.jours.includes(aujourdhui) ? aujourdhui : lundiCle}${suite}`,
        }}
      />
      {panneau}
      <PanneauAFaire entrees={aFaire} />
      <AlerteProximite entrees={visiblesReelles} className="mb-3" />
      {/* Une seule rangée compacte : aujourd'hui, validation Pinterest, pastille Cadence, compteur de la semaine. */}
      <div className="mb-4 flex min-w-0 flex-wrap items-center gap-2">
        {jours.some((j) => cleJour(j) === aujourdhui) && <BandeauAujourdhui entrees={visiblesReelles} aujourdhui={aujourdhui} />}
        <BoutonValiderBrouillonsPinterest valider={validerBrouillonsPinterestAction} nombre={brouillonsPinterest} />
        <AlerteCadence entrees={visiblesReelles} reglages={reglagesCadence} />
        {alerteFileCollab && <p data-alerte-file-collaborateurs className="min-w-0 text-xs text-ambre">{alerteFileCollab}</p>}
        <p className="min-w-0 truncate text-xs tabular-nums text-texte-faible">
          {phrasePublications(total)} cette semaine
          {essais > 0 && ` · ${essais} essai${essais > 1 ? "s" : ""}`}
        </p>
      </div>

      {/* Mobile (860 px et moins) : mode Agenda, la semaine en liste jour par jour (CAL-12b) ; un appui ouvre le tiroir. */}
      <div className="min-[861px]:hidden">
        <LegendeCalendrier canaux={canauxRepere} />
        <VueAgenda entrees={entreesSemaine} semaineDu={lundiCle} aujourdhui={aujourdhui} criteres={criteres} suiteJour={suite} proposees={proposees} {...annotationsAgenda(entreesSemaine)} />
      </div>
      {/* « Libre » seulement quand rien n'est listé, essais compris (E2E-1 n° 16). Sur téléphone l'Agenda le dit déjà jour par jour : ordinateur seulement. */}
      {semaine.length === 0 && proposeesBrutes.length === 0 && (
        <div className="hidden min-[861px]:block">{semainePassee ? <VueVide etat="semaine-passee" lienAujourdhui={lienAujourdhui} /> : <EtatVide compact icone="calendrier" titre="Semaine libre" phrase="Rien de prévu cette semaine." />}</div>
      )}
      {/* Des publications existent mais les filtres les masquent toutes. */}
      {(semaine.length > 0 || proposeesBrutes.length > 0) && visibles.length + proposees.length === 0 && <VueVide etat="filtre-vide" lienTout={adresseSemaine} />}

      {/* Ordinateur : la semaine en couloirs ; un clic sur une carte ouvre l'aperçu à droite, sans quitter le calendrier (RC-36). */}
      {/* La page dit déjà « semaine libre » ou « rien avec ces filtres » : la grille ne répète pas son propre message vide. */}
      <div className={`hidden min-[861px]:block${(semaine.length === 0 && proposeesBrutes.length === 0) || visibles.length + proposees.length === 0 ? " [&_[data-message-vide-grille]]:hidden" : ""}`}>
        <LegendeCalendrier canaux={canauxRepere} />
        <SemaineAvecApercu comptes={comptesSemaine} entrees={entreesSemaine} suiteJour={suite} semaineDu={lundiCle} aujourdhui={aujourdhui} criteres={criteres} cibles={ciblesFormat} entreesSemaine={entreesCompteurs} proposees={proposees} />
      </div>

      {/* Bilan de la semaine par format et réseau (cibles réglables) : ordinateur et téléphone. */}
      <div id="bilan-semaine" className="mt-4 scroll-mt-[calc(65px+env(safe-area-inset-top)+14rem)] sm:scroll-mt-[calc(65px+env(safe-area-inset-top)+8rem)]">
        {/* Téléphone : bilan compact en lignes (pas de tableau à faire défiler) ; ordinateur : le tableau complet. */}
        <div className="min-[861px]:hidden">
          <BilanCompact bilan={bilan} total={totalSemaine} />
          <BilanParCompte comptes={comptesSemaine} />
        </div>
        <div className="max-[860px]:hidden">
          <BilanSemaine bilan={bilan} total={totalSemaine} />
          <BilanParCompte comptes={comptesSemaine} />
        </div>
        <p className="mt-3 text-sm">
          <Link href="/reglages/cadence" className="inline-flex min-h-11 items-center rounded-[10px] border border-orange px-3 font-bold text-orange-vif hover:border-orange">
            Régler dans Cadence
          </Link>
        </p>
      </div>

      {/* Stories Instagram et Facebook : section à part des posts, lecture seule (compteur de la cadence). */}
      <SectionStories entrees={semaine.filter((p) => p.via !== "simulation").map((p) => entreeSemaineDepuisPublication(p, cleJour))} jours={plage.jours} reglages={reglagesCadence} />

      <ReserveAPlacer contenus={aProgrammer.map((v) => ({ id: v.id, titre: v.titre, vignette: v.vignette }))} />
    </div>
  );
}

/**
 * Vue du jour (CAL-02) : heure par heure, publications de tous les réseaux, créneaux libres.
 * Le jour est celui de Paris.
 */
function PageJour({ jour, reseauxActifs, filtres, calendrier, plan, proposees, comptes, comptesReseau, guides, compte, canauxRepere, ecart, maintenant, ouvrir, ajout }: { canauxRepere: Awaited<ReturnType<typeof reperesComptes>>; compte?: string; comptesReseau: Awaited<ReturnType<typeof comptesParReseau>>; guides?: Awaited<ReturnType<typeof catalogueDesGuides>>; ajout?: string; ouvrir?: string | null; ecart?: EcartCalendrier | null; maintenant: number; jour: string; reseauxActifs: IdReseau[]; filtres: CriteresFiltre; calendrier: JourCalendrier[]; plan: CreneauDuJour[]; proposees: EntreeCarte[]; comptes: Partial<Record<IdReseau, string>> }) {
  const aujourdhui = cleJour(new Date());
  // Seules les publications qui tombent vraiment ce jour-là, à l'heure de Paris.
  const duJour = calendrier.flatMap((j) => j.publications).filter((p) => cleJour(p.date) === jour);
  const entrees = filtrerParTexte(
    duJour.map((p) => {
      const e = entreeDepuisPublication(p, new Date(maintenant), canauxRepere);
      return { ...e, titre: debutDeTexte(p.texte) || e.titre };
    }),
    duJour.map(texteRecherche),
    filtres,
  );
  const suiteF = suiteFiltres(filtres);
  const liens = new Map(entrees.map((e) => [e.cle, e.lienSource]));
  const adresse = (vue: "jour" | "semaine" | "mois", date: string, actifs: readonly IdReseau[] = reseauxActifs) => `/calendrier?vue=${vue}&date=${date}${suiteReseaux(actifs)}${suiteF}`;
  return (
    <div data-pleine-largeur>
      <EnTetePage titre="Calendrier" />
      <BandeauEcartDiffuseur ecart={ecart} maintenant={maintenant} />
      <EnTeteCalendrier
        vue="jour"
        periode={libellePeriode("jour", jour)}
        reseauxActifs={reseauxActifs}
        lienReseau={(r) => adresse("jour", jour, basculerReseau(reseauxActifs, r))}
        lienTout={adresse("jour", jour, [...RESEAUX_CALENDRIER])}
        lienAjouter={lienAjouter("jour", jour, reseauxActifs)}
        filtres={{ criteres: filtres, base: `/calendrier?vue=jour&date=${jour}${suiteReseaux(reseauxActifs)}`, noms: nomsDesComptes(canauxRepere) }}
        liens={{ precedent: adresse("jour", ajouterJoursParis(jour, -1)), suivant: adresse("jour", ajouterJoursParis(jour, 1)), aujourdhui: adresse("jour", aujourdhui), semaine: adresse("semaine", jour), mois: adresse("mois", jour) }}
      />
      <VueJourAvecFiche jour={jour} aujourdhui={aujourdhui} entrees={entrees} proposees={filtrerEntrees(proposees, filtres)} suite={suiteReseaux(reseauxActifs) + suiteF} reseaux={reseauxActifs} liens={Object.fromEntries(liens)} ouverteAuDepart={ouvrir ?? null} />
      {jour >= aujourdhui && <AjouterDuJour jour={jour} aujourdhui={aujourdhui} reseaux={reseauxActifs} comptes={comptes} comptesReseau={comptesReseau} guides={guides} compte={compte} ajout={ajout} />}
      <PlanDuJour creneaux={plan} aujourdhui={aujourdhui} />
    </div>
  );
}

/** Vue mois : grille de 6 semaines (lundi d'abord), jours hors mois estompés. */
function VueMois({ proposees, panneau, plage, repere, calendrier, canauxRepere, suite, reseauxActifs, filtres, ecart, maintenant }: { proposees: EntreeCarte[]; panneau?: ReactNode; canauxRepere: Awaited<ReturnType<typeof reperesComptes>>; ecart?: EcartCalendrier | null; maintenant: number; plage: ReturnType<typeof plageMois>; repere: string; calendrier: JourCalendrier[]; suite: string; reseauxActifs: IdReseau[]; filtres: CriteresFiltre }) {
  const parJour = new Map(calendrier.map((j) => [j.jour, j.publications]));
  const aujourdhui = cleJour(new Date());
  // Une entrée par publication, rangée sous la clé du jour déjà calculée (jour de Paris), puis passée aux filtres (types, états, mot).
  // Les essais restent à part : ce ne sont pas des publications.
  const toutes: (EntreeCarte & { essai: boolean })[] = plage.jours.flatMap((j) =>
    (parJour.get(j) ?? []).map((p, i) => ({ cle: `publication:${p.id ?? `${j}-${i}`}|${p.reseau}`, jour: j, reseau: p.reseau as IdReseau, type: p.videoId ? ("video" as const) : ("image" as const), etat: etatAffiche(p, new Date(maintenant)), erreurSuppression: erreurSuppressionDe(p), titre: p.video?.titre, envoyeChezZernio: p.via === "zernio" && p.etatEnvoi === "envoye" && !!p.idExterne ? true : undefined, essai: p.via === "simulation" })),
  );
  const textesMois = plage.jours.flatMap((j) => (parJour.get(j) ?? []).map(texteRecherche));
  // Les pastilles de réseau s'appliquent aussi au mois : même critère que la semaine, et la grille reçoit les mêmes réseaux.
  const criteresMois: CriteresFiltre = { ...filtres, reseaux: reseauxActifs.length === RESEAUX_CALENDRIER.length ? undefined : reseauxActifs };
  const gardees = filtrerParTexte(toutes, textesMois, criteresMois);
  const entrees: EntreeCarte[] = gardees.filter((e) => !e.essai);
  // Total du mois = ce que les pastilles de la grille montrent : même fonction de compte, mêmes réseaux.
  // Tous les réseaux allumés : YouTube et Shorts (absents de la barre) restent visibles dans la grille et comptés.
  const reseauxMois: readonly IdReseau[] = reseauxActifs.length === RESEAUX_CALENDRIER.length ? [...reseauxActifs, "youtube", "youtube-shorts"] : reseauxActifs;
  const total = nombreDePublications(entrees, { mois: plage.mois, reseaux: reseauxMois });
  // Publications reprises du diffuseur : listées sous la grille, chacune ouvre sa fiche (lecture seule).
  const gardeesCles = new Set(entrees.map((e) => e.cle));
  const reprises = plage.jours.flatMap((j) => (parJour.get(j) ?? []).filter((p) => p.via === "zernio" && !!p.rapatrieeLe && typeof p.date === "string").map((p) => entreeDepuisPublication(p, new Date(maintenant)))).filter((e) => e.chezDiffuseur && e.jour.startsWith(plage.mois) && gardeesCles.has(e.cle));
  const essais = gardees.length - entrees.length;
  const lienMois = (delta: number) => `/calendrier?vue=mois&date=${moisVoisin(plage.mois, delta)}${suite}`;
  return (
    <div data-pleine-largeur>
      <EnTetePage titre="Calendrier" />
      <BandeauEcartDiffuseur ecart={ecart} maintenant={maintenant} />
      <EnTeteCalendrier
        vue="mois"
        periode={libellePeriode("mois", plage.mois)}
        reseauxActifs={reseauxActifs}
        lienReseau={(r) => `/calendrier?vue=mois&date=${plage.mois}${suiteReseaux(basculerReseau(reseauxActifs, r))}${suiteFiltres(filtres)}`}
        lienTout={`/calendrier?vue=mois&date=${plage.mois}${suiteFiltres(filtres)}`}
        filtres={{ criteres: filtres, base: `/calendrier?vue=mois&date=${plage.mois}${suiteReseaux(reseauxActifs)}` }}
        lienAjouter={lienAjouter("mois", plage.jours.includes(aujourdhui) ? aujourdhui : repere, reseauxActifs)}
        liens={{
          precedent: lienMois(-1),
          suivant: lienMois(1),
          aujourdhui: `/calendrier?vue=mois${suite}`,
          // « Semaine » garde la date (celle demandée, ou celle d'aujourd'hui) et les filtres.
          semaine: `/calendrier?vue=semaine&date=${repere}${suite}`,
          mois: `/calendrier?vue=mois&date=${plage.mois}${suite}`,
        }}
      />
      {panneau}
      <p className="mb-5 text-center text-xs tabular-nums text-texte-faible">{phrasePublications(total)}</p>
      {/* CAL-05 : chaque jour (même vide, même d'un mois voisin) mène à la vue Jour ; un repère par réseau (picto, nom, nombre). Les essais ne sont pas des publications. */}
      {/* D8 : les publications replanifiables du mois (mêmes filtres que la grille) se glissent vers un autre jour. */}
      <MoisAvecDeplacement mois={plage.mois} aujourdhui={aujourdhui} entrees={entrees} puces={entreesDuMois(calendrier, plage, maintenant, canauxRepere).filter((e) => gardeesCles.has(e.cle) && reseauxMois.includes(e.reseau))} reseaux={reseauxMois} suite={suite} proposees={filtrerEntrees(proposees, criteresMois).filter((e) => reseauxMois.includes(e.reseau))} />
      <RapatrieesDuMois aujourdhui={aujourdhui} entrees={reprises} />
      {essais > 0 && (
        <p className="mt-2 text-center text-xs tabular-nums text-texte-faible">
          {essais} essai{essais > 1 ? "s" : ""} sur cette période (rien n&apos;a été envoyé)
        </p>
      )}
    </div>
  );
}
