import type { Metadata } from "next";
import Link from "next/link";
import { EnTetePage } from "@/components/ui/EnTetePage";
import { EtatVide } from "@/components/ui/EtatVide";
import { filtrerEntrees, type CriteresFiltre } from "@/domaine/calendrier/regroupement";
import { AlerteCadence } from "@/components/calendrier/AlerteCadence";
import { SectionStories } from "@/components/calendrier/SectionStories";
import { entreeSemaineDepuisPublication } from "@/domaine/cadence/semaine";
import { AlerteProximite } from "@/components/calendrier/AlerteProximite";
import { BandeauAujourdhui } from "@/components/calendrier/BandeauAujourdhui";
import { BandeauEcartDiffuseur } from "@/components/calendrier/BandeauEcartDiffuseur";
import { lireEcartCalendrier } from "@/services/ecart-calendrier";
import type { EcartCalendrier } from "@/services/zernio";
import { VueAgenda } from "@/components/calendrier/VueAgenda";
import { BoutonProposerSemaine } from "@/components/calendrier/BoutonProposerSemaine";
import { BoutonValiderBrouillonsPinterest } from "@/components/calendrier/BoutonValiderBrouillonsPinterest";
import { proposerSemaineAction } from "./actions/proposer-semaine";
import { validerBrouillonsPinterestAction } from "./actions/valider-brouillons-pinterest";
import { VueVide } from "@/components/calendrier/VueVide";
import { SemaineAvecApercu } from "@/components/calendrier/ApercuPublication";
import { suiteFiltres } from "@/components/calendrier/Filtres";
import { LIBELLES_ENVOI } from "@/components/calendrier/apercu-reseau";
import { TYPES_CONTENU, type TypeContenu } from "@/components/calendrier/CarteEntreeCalendrier";
import { ETATS_CALENDRIER } from "@/components/calendrier/PastilleStatutPlan";
import { RESEAUX_CALENDRIER, basculerReseau } from "@/components/calendrier/BarreFiltres";
import { lireReseaux } from "@/components/calendrier/lire-reseaux";
import { libellePeriode } from "@/components/calendrier/BarreVue";
import { EnTeteCalendrier } from "@/components/calendrier/EnTeteCalendrier";
import { BandeauDepart, PanneauAFaire } from "@/components/calendrier/PanneauAFaire";
import { ReserveAPlacer } from "@/components/calendrier/ReserveAPlacer";
import { debutDeTexte } from "@/components/calendrier/VueJour";
import { VueJourAvecFiche, RapatrieesDuMois } from "@/components/calendrier/FicheRapatriees";
import type { IdReseau } from "@/domaine/types";
import { entreeDepuisPublication, erreurSuppressionDe, etatAffiche } from "@/components/calendrier/apercu-reseau";
import { cleJour } from "@/lib/dates";
import { ajouterJoursParis, instantParis } from "@/lib/horloge-paris";
import { adresseVueJour, plageMois, plageSemaine } from "@/lib/calendrier-plages";
import { entreesAvecMedias } from "./charger-medias";
import { chargerPlanDuJour, type CreneauDuJour } from "./charger-plan";
import { comptesCibles } from "./charger-comptes";
import { PlanDuJour } from "@/components/calendrier/PlanDuJour";
import { AjouterDuJour } from "@/components/calendrier/AjouterDuJour";
import { GrilleMois } from "@/components/calendrier/GrilleMois";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { listerAProgrammer, listerCalendrier, type JourCalendrier } from "@/services/publications";
import { exigerSession } from "@/services/auth";
import { lireReglagesCadence } from "@/services/reglages-cadence";
import { lireCiblesFormat } from "@/services/reglages-cibles-format";
import { BilanSemaine } from "@/components/calendrier/BilanSemaine";
import { ReglerCiblesFormat } from "@/components/calendrier/ReglerCiblesFormat";
import { BilanCompact } from "@/components/calendrier/BilanCompact";
import { LegendeCalendrier } from "@/components/calendrier/LegendeCalendrier";
import { annotationsAgenda, bilanDesEntrees, entreeAvecFormat, entreeCompteur } from "@/components/calendrier/rangees-calendrier";
import { enregistrerCiblesFormatAction } from "./actions/cibles-format";
import { usineActive } from "@/services/usine-porte";

export const metadata: Metadata = { title: "Calendrier" };
export const dynamic = "force-dynamic";

const FUSEAU = "Europe/Paris";
const moisAnnee = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: FUSEAU });

const libelleMois = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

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
function lireFiltres(p: { types?: Brut; etats?: Brut; q?: Brut }): CriteresFiltre {
  const types = new Set(liste(p.types));
  const etats = new Set(liste(p.etats));
  const q = (Array.isArray(p.q) ? p.q[0] : p.q) ?? "";
  return { types: TYPES_CONNUS.filter((t) => types.has(t)), etats: ETATS_CONNUS.filter((e) => etats.has(e)), motCle: q.trim().slice(0, MOT_MAX) };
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

/** « &reseaux=… » à ajouter aux adresses quand un filtre est actif ; rien si les quatre réseaux sont allumés. */
function suiteReseaux(actifs: readonly IdReseau[]): string {
  return actifs.length === RESEAUX_CALENDRIER.length ? "" : `&reseaux=${actifs.join(",")}`;
}

/** Ajoute le filtre des réseaux à une adresse du calendrier (rien si les quatre sont allumés). */
function avecReseaux(base: string, actifs: readonly IdReseau[], filtres = ""): string {
  const suite = suiteReseaux(actifs) + filtres;
  return !suite ? base : base.includes("?") ? `${base}${suite}` : `${base}?${suite.slice(1)}`;
}

/** « + Ajouter » mène à la journée d'aujourd'hui, en attendant le formulaire d'ajout (CAL-26b). */
const lienAjouter = () => `/calendrier?vue=jour&date=${cleJour(new Date())}`;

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
export default async function PageCalendrier({ searchParams }: { searchParams: Promise<{ semaine?: string; vue?: string; date?: string; reseaux?: string; types?: Brut; etats?: Brut; q?: Brut }> }) {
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
    const [calendrier, plan, comptes] = await Promise.all([listerCalendrier(instantParis(jour, "00:00"), finIso), chargerPlanDuJour(jour, cleJour(new Date())), comptesCibles(reseauxActifs)]);
    return <PageJour jour={jour} reseauxActifs={reseauxActifs} filtres={filtres} calendrier={calendrier} plan={plan} comptes={comptes} ecart={ecart} maintenant={maintenant} />;
  }
  if (params.vue === "mois") {
    const plage = plageMois(dateDemandee ?? cleJour(new Date()));
    return <VueMois plage={plage} repere={dateDemandee ?? cleJour(new Date())} calendrier={await listerCalendrier(plage.debutIso, plage.finIso)} suite={suite} reseauxActifs={reseauxActifs} filtres={filtres} ecart={ecart} maintenant={maintenant} />;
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
  // Les réglages de cadence (heures proposées, quota par jour, objectifs) servent aux avertissements affichés sous l'alerte de proximité (C2b2) : lecture seule, jamais bloquante.
  const [calendrier, aProgrammer, reglagesCadence, ciblesFormat] = await Promise.all([listerCalendrier(plage.debutIso, plage.finIso), listerAProgrammer(), lireReglagesCadence(), lireCiblesFormat()]);
  const parJour = new Map(calendrier.map((j) => [j.jour, j.publications]));
  const aujourdhui = aujourdhuiCle;
  // Les essais (rien n'a été envoyé) ne comptent pas comme des publications : ils sont annoncés à part.
  const semaine = jours.flatMap((j) => parJour.get(cleJour(j)) ?? []);
  const adresseSemaine = dateDemandee ? `/calendrier?vue=semaine&date=${dateDemandee}` : decalageDemande ? `/calendrier?semaine=${decalageDemande}` : "/calendrier";
  // « À faire » : à corriger, à valider, brouillons ; les essais n'y sont pas.
  const aFaire = semaine.filter((p) => p.via !== "simulation").map((p) => {
    const e = entreeDepuisPublication(p, new Date(maintenant));
    // Un brouillon Buffer reste un brouillon à compléter pour le panneau.
    return { cle: e.cle, etat: e.etat === "brouillon_buffer" ? "brouillon" : e.etat, titre: debutDeTexte(p.texte) || e.titre, href: e.lienSource ?? adresseVueJour(e.jour) };
  });
  // Entrées de la semaine et filtres RC-37 : pour l'instant les réseaux allumés (?reseaux=), partagés par la grille et l'agenda.
  // Même état affiché sur ordinateur et sur téléphone : un envoi refusé, à vérifier ou en cours n'est plus « Programmé ».
  const entreesBrutes = (await entreesAvecMedias(semaine, new Date(maintenant))).map(entreeAvecFormat);
  // Tous les réseaux de la barre allumés : aucun filtre (YouTube et les autres réseaux restent visibles).
  const criteresComplets: CriteresFiltre = { ...filtres, reseaux: reseauxActifs.length === RESEAUX_CALENDRIER.length ? undefined : reseauxActifs };
  // Le mot est déjà appliqué ici (sur titre + texte) : la grille et l'Agenda reçoivent des critères SANS mot, sinon ils refiltreraient sur le titre seul.
  const criteres: CriteresFiltre = { ...criteresComplets, motCle: "" };
  const entreesSemaine = filtrerParTexte(entreesBrutes, semaine.map(texteRecherche), criteresComplets);
  const visibles = entreesSemaine;
  // Les essais (rien n'a été envoyé) ne comptent pas comme des publications, ni pour le bandeau, ni pour l'alerte.
  const visiblesReelles = visibles.filter((e) => e.etat !== "essai");
  const total = visiblesReelles.length;
  // Bilan par format et réseau : toute la semaine, SANS les filtres (les cibles ne dépendent pas de ce qu'on regarde).
  const bilan = bilanDesEntrees(entreesBrutes, ciblesFormat, aujourdhui, lundiCle);
  const entreesCompteurs = entreesBrutes.map(entreeCompteur);
  const essais = visibles.length - total;
  const semainePassee = plage.jours[6] < aujourdhui;
  const lienAujourdhui = `/calendrier${suite ? `?${suite.slice(1)}` : ""}`;
  const baseSemaine = avecReseaux(adresseSemaine, reseauxActifs);
  const libelleSemaine = decalage === 0 ? "Cette semaine" : decalage === 1 ? "Semaine prochaine" : decalage === -1 ? "Semaine dernière" : `${moisAnnee.format(jours[0])} – ${moisAnnee.format(jours[6])}`;

  return (
    <div data-pleine-largeur>
      <EnTetePage titre="Calendrier" />
      <BandeauEcartDiffuseur ecart={ecart} maintenant={maintenant} />
      <BandeauDepart />
      <EnTeteCalendrier
        vue="semaine"
        periode={libelleSemaine}
        reseauxActifs={reseauxActifs}
        lienReseau={(r) => avecReseaux(adresseSemaine, basculerReseau(reseauxActifs, r), suiteF)}
        lienTout={avecReseaux(adresseSemaine, [...RESEAUX_CALENDRIER], suiteF)}
        filtres={{ criteres: filtres, base: baseSemaine }}
        lienAjouter={lienAjouter()}
        lienBilan="#bilan-semaine"
        liens={{
          precedent: lienSemaine(-1),
          suivant: lienSemaine(1),
          aujourdhui: `/calendrier${suite ? `?${suite.slice(1)}` : ""}`,
          // « Semaine » garde la date d'une vue datée ; sans date, il reste /calendrier.
          semaine: dateDemandee ? `/calendrier?vue=semaine&date=${dateDemandee}${suite}` : `/calendrier${suite ? `?${suite.slice(1)}` : ""}`,
          mois: `/calendrier?vue=mois${dateDemandee ? `&date=${dateDemandee}` : ""}${suite}`,
        }}
      />
      <PanneauAFaire entrees={aFaire} />
      {/* CAL-18 : l'usine propose, le Studio affiche ; la validation se fait dans l'écran « À valider » de l'usine. Rien n'est allumé : sans usine reliée, le bouton reste masqué ; l'adresse de « À valider » est facultative (sans elle, seul le lien manque). key : les cartes d'une semaine ne passent jamais sur une autre. */}
      {usineActive() && <div key={lundiCle} className="mb-3"><BoutonProposerSemaine key={lundiCle} debutSemaine={lundiCle} proposer={proposerSemaineAction} /></div>}
      {/* PARTIE 2 : un clic du fondateur valide les brouillons Pinterest des 7 prochains jours ; rien ne part d'ici vers Zernio. */}
      <BoutonValiderBrouillonsPinterest valider={validerBrouillonsPinterestAction} />
      {jours.some((j) => cleJour(j) === aujourdhui) && <BandeauAujourdhui entrees={visiblesReelles} aujourdhui={aujourdhui} />}
      <AlerteProximite entrees={visiblesReelles} className="mb-3" />
      <AlerteCadence entrees={visiblesReelles} reglages={reglagesCadence} className="mb-3" />
      <p className="mb-5 text-center text-xs tabular-nums text-texte-faible">
        {moisAnnee.format(jours[0])} – {moisAnnee.format(jours[6])} · {total} publication{total > 1 ? "s" : ""}
        {essais > 0 && ` · ${essais} essai${essais > 1 ? "s" : ""}`}
      </p>

      {/* Mobile (860 px et moins) : mode Agenda, la semaine en liste jour par jour (CAL-12b) ; un appui ouvre le tiroir. */}
      <div className="min-[861px]:hidden">
        <LegendeCalendrier />
        <VueAgenda entrees={entreesSemaine} semaineDu={lundiCle} aujourdhui={aujourdhui} criteres={criteres} suiteJour={suite} {...annotationsAgenda(entreesSemaine)} />
      </div>
      {/* « Libre » seulement quand rien n'est listé, essais compris (E2E-1 n° 16). Sur téléphone l'Agenda le dit déjà jour par jour : ordinateur seulement. */}
      {semaine.length === 0 && !jours.some((j) => cleJour(j) === aujourdhui) && (
        <div className="hidden min-[861px]:block">{semainePassee ? <VueVide etat="semaine-passee" lienAujourdhui={lienAujourdhui} /> : <EtatVide compact icone="calendrier" titre="Semaine libre" phrase="Rien de prévu cette semaine." />}</div>
      )}
      {/* Des publications existent mais les filtres les masquent toutes. */}
      {semaine.length > 0 && visibles.length === 0 && <VueVide etat="filtre-vide" lienTout={adresseSemaine} />}

      {/* Ordinateur : la semaine en couloirs ; un clic sur une carte ouvre l'aperçu à droite, sans quitter le calendrier (RC-36). */}
      <div className="hidden min-[861px]:block">
        <LegendeCalendrier />
        <SemaineAvecApercu entrees={entreesSemaine} semaineDu={lundiCle} aujourdhui={aujourdhui} criteres={criteres} cibles={ciblesFormat} entreesSemaine={entreesCompteurs} />
      </div>

      {/* Bilan de la semaine par format et réseau (cibles réglables) : ordinateur et téléphone. */}
      <div id="bilan-semaine" className="mt-4 scroll-mt-[calc(65px+env(safe-area-inset-top)+14rem)] sm:scroll-mt-[calc(65px+env(safe-area-inset-top)+8rem)]">
        {/* Téléphone : bilan compact en lignes (pas de tableau à faire défiler) ; ordinateur : le tableau complet. */}
        <div className="min-[861px]:hidden">
          <BilanCompact bilan={bilan} />
        </div>
        <div className="max-[860px]:hidden">
          <BilanSemaine bilan={bilan} />
        </div>
        <ReglerCiblesFormat valeursInitiales={ciblesFormat} enregistrer={enregistrerCiblesFormatAction} />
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
function PageJour({ jour, reseauxActifs, filtres, calendrier, plan, comptes, ecart, maintenant }: { ecart?: EcartCalendrier | null; maintenant: number; jour: string; reseauxActifs: IdReseau[]; filtres: CriteresFiltre; calendrier: JourCalendrier[]; plan: CreneauDuJour[]; comptes: Partial<Record<IdReseau, string>> }) {
  const aujourdhui = cleJour(new Date());
  // Seules les publications qui tombent vraiment ce jour-là, à l'heure de Paris.
  const duJour = calendrier.flatMap((j) => j.publications).filter((p) => cleJour(p.date) === jour);
  const entrees = filtrerParTexte(
    duJour.map((p) => {
      const e = entreeDepuisPublication(p, new Date(maintenant));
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
        lienAjouter={lienAjouter()}
        filtres={{ criteres: filtres, base: `/calendrier?vue=jour&date=${jour}${suiteReseaux(reseauxActifs)}` }}
        liens={{ precedent: adresse("jour", ajouterJoursParis(jour, -1)), suivant: adresse("jour", ajouterJoursParis(jour, 1)), aujourdhui: adresse("jour", aujourdhui), semaine: adresse("semaine", jour), mois: adresse("mois", jour) }}
      />
      <Link href={adresse("semaine", jour)} className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-texte-doux underline underline-offset-4">
        ← Retour à la semaine
      </Link>
      <VueJourAvecFiche jour={jour} aujourdhui={aujourdhui} entrees={entrees} reseaux={reseauxActifs} liens={Object.fromEntries(liens)} />
      {jour >= aujourdhui && <AjouterDuJour jour={jour} aujourdhui={aujourdhui} reseaux={reseauxActifs} comptes={comptes} />}
      <PlanDuJour creneaux={plan} aujourdhui={aujourdhui} />
    </div>
  );
}

/** Vue mois : grille de 6 semaines (lundi d'abord), jours hors mois estompés. */
function VueMois({ plage, repere, calendrier, suite, reseauxActifs, filtres, ecart, maintenant }: { ecart?: EcartCalendrier | null; maintenant: number; plage: ReturnType<typeof plageMois>; repere: string; calendrier: JourCalendrier[]; suite: string; reseauxActifs: IdReseau[]; filtres: CriteresFiltre }) {
  const parJour = new Map(calendrier.map((j) => [j.jour, j.publications]));
  const aujourdhui = cleJour(new Date());
  // Une entrée par publication, rangée sous la clé du jour déjà calculée (jour de Paris), puis passée aux filtres (types, états, mot).
  // Les essais restent à part : ce ne sont pas des publications.
  const toutes: (EntreeCarte & { essai: boolean })[] = plage.jours.flatMap((j) =>
    (parJour.get(j) ?? []).map((p, i) => ({ cle: `publication:${p.id ?? `${j}-${i}`}|${p.reseau}`, jour: j, reseau: p.reseau as IdReseau, type: p.videoId ? ("video" as const) : ("image" as const), etat: etatAffiche(p, new Date(maintenant)), erreurSuppression: erreurSuppressionDe(p), titre: p.video?.titre, envoyeChezZernio: p.via === "zernio" && p.etatEnvoi === "envoye" && !!p.idExterne ? true : undefined, essai: p.via === "simulation" })),
  );
  const textesMois = plage.jours.flatMap((j) => (parJour.get(j) ?? []).map(texteRecherche));
  const gardees = filtrerParTexte(toutes, textesMois, filtres);
  const entrees: EntreeCarte[] = gardees.filter((e) => !e.essai);
  const total = entrees.filter((e) => e.jour.startsWith(plage.mois)).length;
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
        lienAjouter={lienAjouter()}
        liens={{
          precedent: lienMois(-1),
          suivant: lienMois(1),
          aujourdhui: `/calendrier?vue=mois${suite}`,
          // « Semaine » garde la date (celle demandée, ou celle d'aujourd'hui) et les filtres.
          semaine: `/calendrier?vue=semaine&date=${repere}${suite}`,
          mois: `/calendrier?vue=mois&date=${plage.mois}${suite}`,
        }}
      />
      <p className="mb-5 text-center text-xs tabular-nums text-texte-faible">{total} publication{total > 1 ? "s" : ""}</p>
      {/* CAL-05 : chaque jour (même vide, même d'un mois voisin) mène à la vue Jour ; un repère par réseau (picto, nom, nombre). Les essais ne sont pas des publications. */}
      <GrilleMois mois={plage.mois} aujourdhui={aujourdhui} entrees={entrees} lienJour={(j) => adresseVueJour(j, suite)} />
      <RapatrieesDuMois aujourdhui={aujourdhui} entrees={reprises} />
      {essais > 0 && (
        <p className="mt-2 text-center text-xs tabular-nums text-texte-faible">
          {essais} essai{essais > 1 ? "s" : ""} sur cette période (rien n&apos;a été envoyé)
        </p>
      )}
    </div>
  );
}
