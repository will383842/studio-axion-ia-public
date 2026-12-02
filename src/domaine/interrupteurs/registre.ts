/**
 * L5-07 · registre PUR des interrupteurs de la publication (existant recensé, rien de neuf n'est allumé).
 * Trois interrupteurs, en français simple : « Envoi automatique », « Premier commentaire » et « Validation automatique ».
 * Le réglage du premier commentaire sert UNIQUEMENT à couper : faux/absent = le premier commentaire part (comportement actuel).
 * Le réglage de validation automatique est FAUX par défaut : rien ne se valide seul tant qu'il n'est pas allumé.
 */
export const CLE_ENVOI_AUTOMATIQUE = "publication.editoriale_active";
export const CLE_PREMIER_COMMENTAIRE_COUPE = "publication.premier_commentaire_coupe";
export const CLE_VALIDATION_AUTO = "publication.validation_auto_active";
/** Contrôle SEO avant le départ d'une épingle : ALLUMÉ par défaut (seule la valeur `false` l'éteint : tout devient avertissement). */
export const CLE_CONTROLE_EPINGLE_ACTIF = "publication.controle_epingle_actif";

/** Infographies sur les pages du site (St-1) : ÉTEINT par défaut (réglage direct : absent = éteint). Rien n'est envoyé au site tant que St-2 n'existe pas. */
export const CLE_INFOGRAPHIES_SITE_ACTIF = "publication.infographies_site_actif";

export type IdInterrupteurPublication = "envoi-automatique" | "premier-commentaire" | "validation-auto" | "controle-epingle" | "infographies-site";

export interface DefinitionInterrupteurPublication {
  id: IdInterrupteurPublication;
  libelle: string;
  cle: string;
  /** « inverse » : le réglage stocké dit « coupé » ; l'interrupteur affiché « allumé » = réglage faux. « defaut-allume » : absent = allumé, seule la valeur `false` éteint. */
  sens: "direct" | "inverse" | "defaut-allume";
  phraseAllume: string;
  phraseEteint: string;
}

export const INTERRUPTEURS_PUBLICATION: readonly DefinitionInterrupteurPublication[] = [
  {
    id: "envoi-automatique",
    libelle: "Envoi automatique",
    cle: CLE_ENVOI_AUTOMATIQUE,
    sens: "direct",
    phraseAllume: "Allumé : le calendrier peut préparer vos publications et les envoyer à l'heure prévue, si les autres réglages d'envoi sont aussi ouverts.",
    phraseEteint: "Éteint : rien ne part tout seul. Aucune publication n'est préparée ni envoyée par le calendrier.",
  },
  {
    id: "premier-commentaire",
    libelle: "Premier commentaire",
    cle: CLE_PREMIER_COMMENTAIRE_COUPE,
    sens: "inverse",
    phraseAllume: "Allumé : le premier commentaire que vous avez écrit part avec la publication (Facebook et LinkedIn).",
    phraseEteint: "Éteint : la publication part sans son premier commentaire.",
  },
  {
    id: "validation-auto",
    libelle: "Validation automatique",
    cle: CLE_VALIDATION_AUTO,
    sens: "direct",
    phraseAllume: "Allumée : les publications complètes et conformes se valident seules. Rien ne part tant que l'envoi n'est pas ouvert.",
    phraseEteint: "Éteinte : chaque publication attend votre validation.",
  },
  {
    id: "controle-epingle",
    libelle: "Contrôle des épingles",
    cle: CLE_CONTROLE_EPINGLE_ACTIF,
    sens: "defaut-allume",
    phraseAllume: "Allumé : une épingle dont la page cible, le titre ou le texte alternatif ne respecte pas les règles SEO est refusée avant son départ.",
    phraseEteint: "Éteint : le contrôle des épingles signale les écarts mais ne retient plus aucune épingle.",
  },
  {
    id: "infographies-site",
    libelle: "Infographies sur le site",
    cle: CLE_INFOGRAPHIES_SITE_ACTIF,
    sens: "direct",
    phraseAllume: "Allumé : les infographies éligibles pourront être présentées sur leur page du site (l'envoi au site viendra dans un lot suivant).",
    phraseEteint: "Éteint : aucune infographie n'est préparée ni envoyée au site. Les épingles restent sur Pinterest.",
  },
];

export const trouverInterrupteurPublication = (id: unknown): DefinitionInterrupteurPublication | undefined => INTERRUPTEURS_PUBLICATION.find((i) => i.id === id);

/** PUR. Seul le booléen exact `true` compte ; toute autre valeur (absente, illisible) = comportement par défaut. */
export function interrupteurAllume(def: DefinitionInterrupteurPublication, brut: unknown): boolean {
  return def.sens === "direct" ? brut === true : def.sens === "defaut-allume" ? brut !== false : brut !== true;
}

/** PUR. Valeur à écrire dans le réglage pour que l'interrupteur affiché prenne l'état voulu. */
export function valeurReglage(def: DefinitionInterrupteurPublication, allume: boolean): boolean {
  return def.sens === "inverse" ? !allume : allume;
}
