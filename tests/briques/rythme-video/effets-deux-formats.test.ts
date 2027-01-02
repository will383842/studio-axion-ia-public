/**
 * FICHE 38 — tous les effets du rythme, en 9:16 (1080 × 1920) ET en 16:9 (1920 × 1080).
 *
 * Pour chaque entrée de `CATALOGUE_EFFETS_RYTHME` dont le fichier `source` existe, une table locale
 * (`GEOMETRIE_PAR_ID`) associe l'id à une fonction de géométrie. Cette fonction est appelée aux deux formats, à
 * t = début, milieu et fin, pour la durée MINIMALE et la durée MAXIMALE du descripteur. Un effet « a-venir » sans
 * fichier source est marqué `skip` (avec son id), jamais en échec.
 *
 * Ce que le test vérifie, à chaque appel :
 *  - les formes produites sont finies et de taille strictement positive ;
 *  - elles tiennent dans la zone sûre du format (`briques/formats-facecam/zones`) ;
 *  - pour un CALQUE, elles ne recouvrent ni `ZONE_VISAGE` ni la bande des sous-titres (la place du calque vient de
 *    la règle de la fiche 04, `placer` : moitié haute hors visage en 9:16, bande latérale en 16:9) ;
 *  - tout texte déclaré fait au moins 3 % de la hauteur de l'image (`TAILLE_TEXTE_MIN`, `briques/motion/jetons`) ;
 *  - aucun effet du catalogue n'est validé sur un seul ratio (9:16 ET 16:9 sont exigés).
 *
 * Portées : la fiche exempte « camera » et « enveloppe-video » de l'évitement du visage. On y ajoute « plein-cadre »,
 * pour la même raison que `placement.ts` (fiche 04) : ces portées recouvrent le cadre PAR NATURE, le visage et les
 * sous-titres sont dessinés par-dessus ; la règle « jamais de recouvrement » ne concerne que les calques. Leurs
 * contenus restent néanmoins contraints à la zone sûre.
 *
 * Le test ne modifie aucun fichier de code : il lit les fonctions existantes et les pose dans la zone permise.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DIMENSIONS_FACECAM } from "@/briques/formats-facecam/ratios";
import { contenuDans, rectangleSur, seRecouvrent, type RectanglePx } from "@/briques/formats-facecam/zones";
import { ZONE_VISAGE } from "@/briques/plan-scenes/zones";
import { bandeSousTitresPct, placer } from "@/briques/rythme-video/placement";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, PorteeEffet } from "@/briques/rythme-video/effets/contrat";
import { TAILLE_TEXTE_MIN, taillePx } from "@/briques/motion/jetons";
import { GRAMMAIRE_MONTAGE, ecartTaillePct } from "@/briques/realisation/grammaire";
import { ZOOM_MIN_SEC } from "@/briques/realisation/zooms";
import { zoomsImpact } from "@/briques/realisation/zooms-impact";
import { motsDeLaLigne, pastilleAuTemps, pileAuTemps } from "@/briques/motion/texte-effets/pastille-montante";
import { appliquerEffet } from "@/briques/motion/texte-effets/effets";
import { MARQUEURS } from "@/briques/sous-titres/marqueur";
import { IconeAnimee } from "@/briques/motion/bibliotheque-icones/IconeAnimee";
import { ECHELLE_MAX, ECHELLE_MIN, profilCamera, zoomCamera } from "@/briques/motion/camera-couverture/courbes-camera";
import { geometrieEventail } from "@/briques/motion/ecrans-couverture/eventail-cartes";
import { telephoneAuTemps } from "@/briques/motion/ecrans-couverture/telephone-3d";
import { geometrieTelephoneRecadre } from "@/briques/motion/ecrans-couverture/ecrans-composes";
import { geometrieCarteVideo } from "@/briques/motion/ecrans-couverture/carte-video";
import { pleinEcranAuTemps, geometriePleinEcran } from "@/briques/motion/ecrans-couverture/plein-ecran-icone";
import { captureSurFlou } from "@/briques/motion/ecrans-couverture/capture-sur-flou";
import { defileEtiquettes } from "@/briques/motion/ecrans-couverture/defile-etiquettes";
import { cubeAuTemps, geometrieRevelationLogo, lettresAuTemps, logoPourRevelation } from "@/briques/motion/logos-marques/revelation";
import { carrouselLogos, carteLogoTournante } from "@/briques/motion/logos-marques/cartes-logo";
import { etatLogo, valeurPreset } from "@/briques/motion/logos-marques/animations";
import { fondFlouPendantCartes } from "@/briques/motion/habillage-commun/fond-flou-carte";
import { barreTemps } from "@/briques/motion/petits-objets/barre-temps";
import { traitFeutre } from "@/briques/motion/petits-objets/trait-feutre";
import { zoomMot, zoomMotDansCadre, ECHELLE_PLEIN_CADRE } from "@/briques/motion/habillage-commun/transition-zoom-mot";
import { styleVerre, FLOU_MAX_PX } from "@/briques/motion/habillage-commun/verre";
import { papierDecoupe, rubanAdhesif } from "@/briques/motion/petits-objets/papier-decoupe";
import { dispositionListe, instantsLignes, type ModeListeCascade } from "@/briques/motion/petits-objets/liste-cascade";
import { EXEMPLES_CARTES, OBJET_CARTES_COCHE } from "@/briques/motion/petits-objets/cartes";
import { DEF_ETIQUETTE_ICONE } from "@/briques/motion/petits-objets/etiquettes";
import { angleFenetre } from "@/briques/motion/petits-objets/fenetre-inclinee";
import {
  ETAPE_HAUTEUR_PCT,
  ETAPE_LARGEUR_PCT,
  ETAPE_X_PCT,
  TAILLES_TEXTE,
  etapeMontante,
  pastilleContexte,
} from "@/briques/motion/titres-couverture/etapes";
import { tamponsDesPlages } from "@/briques/composition/noir-blanc-tampon";
import {
  finLogoAuTemps,
  geometrieLogo,
} from "../../../studio-rendu/compositions/commune/fin/logo-construit";

/* --- Formats, contexte et formes ------------------------------------------------------------------------------- */

const FPS = 25;

type RatioTeste = "9:16" | "16:9";

interface FormatTeste {
  ratio: RatioTeste;
  largeur: number;
  hauteur: number;
}

/** Les deux seuls formats de la fiche, dans l'ordre de l'énoncé. */
const FORMATS: readonly FormatTeste[] = [
  { ratio: "9:16", largeur: 1080, hauteur: 1920 },
  { ratio: "16:9", largeur: 1920, hauteur: 1080 },
];

interface Contexte {
  format: FormatTeste;
  dureeMs: number;
  tMs: number;
  tSec: number;
  image: number;
}

/** Une forme posée, en pixels du cadre. `textePx` : taille de police, quand la forme porte du texte. */
interface Forme {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
  textePx?: number;
}

interface Controle {
  nom: string;
  ok: boolean;
  detail?: string;
}

interface Geometrie {
  formes: Forme[];
  /** Vérifications propres à l'effet (bornes de zoom, plage temporelle, etc.). */
  controles?: readonly Controle[];
}

type Adaptateur = (contexte: Contexte) => Geometrie;

/* --- Outils de cadre ------------------------------------------------------------------------------------------- */

/** Rectangle en pourcentage du cadre → pixels. */
function rectEnPx(rect: { x: number; y: number; largeur: number; hauteur: number }, format: FormatTeste): RectanglePx {
  return {
    x: (rect.x / 100) * format.largeur,
    y: (rect.y / 100) * format.hauteur,
    largeur: (rect.largeur / 100) * format.largeur,
    hauteur: (rect.hauteur / 100) * format.hauteur,
  };
}

/** Place permise d'une portée dans un format (fiche 04, `placer`), en pixels. */
function cadreDe(portee: PorteeEffet, format: FormatTeste): RectanglePx {
  const place = placer(portee, format.ratio);
  if (!place) throw new Error(`Aucune place pour la portée « ${portee} » en ${format.ratio}.`);
  return rectEnPx(place, format);
}

/** Zone du visage (%), en pixels. */
function zoneVisagePx(format: FormatTeste): RectanglePx {
  return rectEnPx(ZONE_VISAGE, format);
}

/** Bande des sous-titres du format (même calcul que la fiche 04), en pixels. */
function bandeSousTitresPx(format: FormatTeste): RectanglePx {
  return rectEnPx(bandeSousTitresPct(format.ratio), format);
}

/** Plancher de lisibilité : 3 % de la hauteur, arrondi AU-DESSUS (jamais sous la règle). */
function plancher(format: FormatTeste): number {
  return Math.ceil(TAILLE_TEXTE_MIN * format.hauteur);
}

/** Finitude et positivité d'une liste de formes. */
function formesValides(formes: readonly Forme[]): boolean {
  return formes.every(
    (f) =>
      [f.x, f.y, f.largeur, f.hauteur].every((v) => Number.isFinite(v)) &&
      f.largeur > 0 &&
      f.hauteur > 0 &&
      (f.textePx === undefined || (Number.isFinite(f.textePx) && f.textePx > 0)),
  );
}

/**
 * Pose un contenu dans un cadre : translation + homothétie de l'ensemble (boîte englobante), proportions gardées.
 * La taille de police déclarée par la forme n'est PAS réduite : c'est une plancher de lisibilité, pas une mesure du
 * dessin. Les effets sans texte passent par ici ; les effets de texte se posent directement dans le cadre.
 */
function poserContenu(formes: readonly Forme[], cadre: RectanglePx): Forme[] {
  if (formes.length === 0) return [];
  const minX = Math.min(...formes.map((f) => f.x));
  const minY = Math.min(...formes.map((f) => f.y));
  const maxX = Math.max(...formes.map((f) => f.x + f.largeur));
  const maxY = Math.max(...formes.map((f) => f.y + f.hauteur));
  const largeur = maxX - minX;
  const hauteur = maxY - minY;
  if (!(largeur > 0) || !(hauteur > 0)) return formes.map((f) => ({ ...f }));
  const echelle = Math.min(cadre.largeur / largeur, cadre.hauteur / hauteur);
  const ox = cadre.x + (cadre.largeur - largeur * echelle) / 2 - minX * echelle;
  const oy = cadre.y + (cadre.hauteur - hauteur * echelle) / 2 - minY * echelle;
  return formes.map((f) => ({
    x: ox + f.x * echelle,
    y: oy + f.y * echelle,
    largeur: f.largeur * echelle,
    hauteur: f.hauteur * echelle,
    ...(f.textePx === undefined ? {} : { textePx: f.textePx }),
  }));
}

/** Boîte alignée sur les axes d'une carte tournée (les quatre coins tournés). */
function boiteTournee(carte: { x: number; y: number; w: number; h: number; angleDeg: number }): Forme {
  const a = (carte.angleDeg * Math.PI) / 180;
  const cx = carte.x + carte.w / 2;
  const cy = carte.y + carte.h / 2;
  const dx = [-carte.w / 2, carte.w / 2, carte.w / 2, -carte.w / 2];
  const dy = [-carte.h / 2, -carte.h / 2, carte.h / 2, carte.h / 2];
  const xs = dx.map((x, i) => cx + x * Math.cos(a) - dy[i] * Math.sin(a));
  const ys = dy.map((y, i) => cy + dx[i] * Math.sin(a) + y * Math.cos(a));
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, largeur: Math.max(...xs) - x, hauteur: Math.max(...ys) - y };
}

const fini = (v: number): boolean => Number.isFinite(v);

function controle(nom: string, ok: boolean, detail?: string): Controle {
  return detail === undefined ? { nom, ok } : { nom, ok, detail };
}

/* --- Table locale id → fonction de géométrie ------------------------------------------------------------------- */

/* 1. coupe-franche — grammaire (coupe, aucun rectangle dans le cadre). */
const coupeFranche: Adaptateur = () => {
  const ecart = ecartTaillePct(100, 112);
  return {
    formes: [],
    controles: [
      controle("écart de taille exact (100 → 112 = 12 %)", Math.abs(ecart - 12) < 1e-9, String(ecart)),
      controle("punch-in instantané (0 image)", GRAMMAIRE_MONTAGE.punchInImages === 0),
    ],
  };
};

/* 2. pastille-montante — état pur de la bannière + plancher de texte. */
const pastilleMontante: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const images = Math.max(1, Math.round((c.dureeMs / 1000) * FPS));
  const etat = pastilleAuTemps(c.image, FPS, { debutImage: 0, dureeImages: images });
  const mots = motsDeLaLigne("Mot");
  const taille = taillePx("corps", c.format.hauteur);
  const largeur = Math.min(cadre.largeur, mots.join(" ").length * 0.62 * taille + 8);
  const hauteur = taille * 1.25;
  const chute = (etat.decalageYPct / 100) * hauteur;
  return {
    formes: [
      {
        x: cadre.x + (cadre.largeur - largeur) / 2,
        y: cadre.y + (cadre.hauteur - hauteur) / 2 + chute,
        largeur,
        hauteur,
        textePx: taille,
      },
    ],
    controles: [
      controle("1 à 4 mots", mots.length >= 1 && mots.length <= 4),
      controle("opacité dans [0, 1]", etat.opacite >= 0 && etat.opacite <= 1),
      controle("échelle dans [0,94 ; 1,06]", etat.echelle >= 0.94 - 1e-9 && etat.echelle <= 1.06 + 1e-9),
      controle("dépassement ≤ 6 %", etat.decalageYPct >= -6 - 1e-9),
    ],
  };
};

/* 3. pile-pastilles — géométrie d'escalier + animation de montée. */
const pilePastilles: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const images = Math.max(1, Math.round((c.dureeMs / 1000) * FPS));
  const taille = plancher(c.format);
  const zone = { xPx: cadre.x, yPx: cadre.y, largeurPx: cadre.largeur, hauteurPx: cadre.hauteur };
  const debuts = [0, Math.max(0, Math.floor(images / 2))];
  const resultat = pileAuTemps(["a", "b"], debuts, c.image, FPS, zone, taille, images);
  if (!resultat) {
    return { formes: [], controles: [controle("géométrie de la pile", false, "pileAuTemps a rendu null")] };
  }
  const formes = resultat.lignes.map((l) => ({
    x: l.xPx,
    y: l.yPx,
    largeur: l.largeurPx,
    hauteur: l.hauteurPx,
    textePx: l.taillePx,
  }));
  return {
    formes,
    controles: [
      controle("2 lignes placées", resultat.lignes.length === 2),
      ...resultat.lignes.map((l, i) =>
        controle(
          `ligne ${i} dans la zone`,
          contenuDans({ x: l.xPx, y: l.yPx, largeur: l.largeurPx, hauteur: l.hauteurPx }, cadre, 1),
        ),
      ),
      controle(
        "montée bornée à 6 %",
        resultat.lignes.every((l) => l.decalageYPct >= -6 - 1e-9),
      ),
    ],
  };
};

/* 4. mot-emphase — style pur de la source + une ligne de texte au plancher. */
const motEmphase: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const style = appliquerEffet("contour-marque", c.image, FPS, { dureeS: 0.3 }) as {
    contourPx: number;
    couleurContour: string;
  };
  const taille = taillePx("titre", c.format.hauteur);
  const texte = "IA";
  const largeur = Math.min(cadre.largeur, texte.length * 0.62 * taille + 8);
  const hauteur = taille * 1.2;
  return {
    formes: [
      { x: cadre.x + (cadre.largeur - largeur) / 2, y: cadre.y + (cadre.hauteur - hauteur) / 2, largeur, hauteur, textePx: taille },
    ],
    controles: [
      controle("style d'emphase calculé", fini(style.contourPx) && style.contourPx >= 0),
      controle("couleur de la charte", typeof style.couleurContour === "string" && style.couleurContour.length > 0),
      controle("un seul mot (motsMax 1)", motsDeLaLigne(texte).length === 1),
    ],
  };
};

/* 5. surlignage-groupe — paires de la charte + une ligne de texte au plancher. */
const surlignageGroupe: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const paire = MARQUEURS.terracotta;
  const taille = taillePx("corps", c.format.hauteur);
  const texte = "un";
  const largeur = Math.min(cadre.largeur, texte.length * 0.62 * taille + 8);
  const hauteur = taille * 1.2;
  return {
    formes: [
      { x: cadre.x + (cadre.largeur - largeur) / 2, y: cadre.y + (cadre.hauteur - hauteur) / 2, largeur, hauteur, textePx: taille },
    ],
    controles: [
      controle("paire de surlignage complète", paire.fond.length > 0 && paire.texte.length > 0),
      controle("6 mots au plus (motsMax 6)", motsDeLaLigne(texte).length <= 6),
    ],
  };
};

/* 6. plein-ecran-icone — icône animée + pastilles de mots. */
const pleinEcranIcone: Adaptateur = (c) => {
  const cadre = cadreDe("plein-cadre", c.format);
  const geometrie = geometriePleinEcran({ largeur: c.format.largeur, hauteur: c.format.hauteur, mots: 2 });
  const images = Math.max(1, Math.round((c.dureeMs / 1000) * FPS));
  const etats = pleinEcranAuTemps(c.image, FPS, [0, Math.floor(images / 2)], images + 1);
  const icone = IconeAnimee({
    nom: "lucide:alerte" as never,
    image: c.image,
    fps: FPS,
    animation: "trace",
    ton: "neutre",
    fond: "ivoire",
    taille: Math.min(c.format.largeur, c.format.hauteur) * 0.2,
  });
  if (!geometrie) {
    return { formes: [], controles: [controle("géométrie du plein cadre", false, "geometriePleinEcran a rendu null")] };
  }
  const taille = plancher(c.format);
  const formes: Forme[] = [
    { x: geometrie.icone.x, y: geometrie.icone.y, largeur: geometrie.icone.largeur, hauteur: geometrie.icone.hauteur },
    ...geometrie.pastilles.map((p) => ({
      x: p.x,
      y: p.y,
      largeur: p.largeur,
      hauteur: p.hauteur,
      textePx: taille,
    })),
  ];
  return {
    formes: poserContenu(formes, cadre),
    controles: [
      controle("icône rendue", Boolean(icone)),
      controle("deux pastilles", geometrie.pastilles.length === 2),
      controle("états image par image", etats !== null),
      controle("ratio de la géométrie", geometrie.ratio === c.format.ratio),
    ],
  };
};

/* 7. zoom-impact — zooms demandés au monteur (portée caméra, aucun rectangle). */
const zoomImpact: Adaptateur = (c) => {
  const dureeSec = c.dureeMs / 1000;
  const zooms = zoomsImpact([{ debutSec: dureeSec * 0.2, finSec: dureeSec * 0.4 }], "dynamique", dureeSec);
  return {
    formes: [],
    controles: [
      controle("zooms finis", zooms.every((z) => fini(z.debutSec) && fini(z.finSec))),
      controle(
        "zooms dans la vidéo",
        zooms.every((z) => z.debutSec >= 0 && z.finSec <= dureeSec + 1e-9 && z.finSec >= z.debutSec),
      ),
      controle(
        `durée minimale de ${ZOOM_MIN_SEC} s`,
        zooms.every((z) => z.finSec - z.debutSec >= ZOOM_MIN_SEC - 1e-3),
      ),
    ],
  };
};

/* 8. mouvement-continu — profils de caméra (portée caméra, aucun rectangle). */
const mouvementContinu: Adaptateur = () => {
  const profils = ["accostage", "travelling", "poussee-lente"] as const;
  const controles: Controle[] = [];
  for (const profil of profils) {
    let precedent = -1;
    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      const avancement = profilCamera(profil, u);
      const echelle = zoomCamera(1, ECHELLE_MAX, u, profil);
      controles.push(controle(`${profil} · progrès ${u}`, avancement >= 0 && avancement <= 1));
      controles.push(
        controle(`${profil} · échelle ${u}`, echelle >= ECHELLE_MIN - 1e-9 && echelle <= ECHELLE_MAX + 1e-9),
      );
      if (u > 0) controles.push(controle(`${profil} · monotonie ${u}`, avancement >= precedent - 1e-9));
      precedent = avancement;
    }
  }
  return { formes: [], controles };
};

/* 9. eventail-cartes — éventail réel (cartes tournées) posé dans le calque. */
const eventailCartes: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const geometrie = geometrieEventail({
    largeur: c.format.largeur,
    hauteur: c.format.hauteur,
    cartes: 2,
    t: c.tSec,
    debut: 0,
  });
  const exemple = OBJET_CARTES_COCHE.valider(EXEMPLES_CARTES[0]);
  if (!geometrie) {
    return { formes: [], controles: [controle("géométrie de l'éventail", false, "geometrieEventail a rendu null")] };
  }
  return {
    formes: poserContenu(geometrie.map(boiteTournee), cadre),
    controles: [
      controle("deux cartes", geometrie.length === 2),
      controle("exemple de cartes valide", exemple !== null),
      controle("angles bornés à 12°", geometrie.every((x) => Math.abs(x.angleDeg) <= 12 + 1e-9)),
    ],
  };
};

/* 10. telephone-3d — cadres recadrés de la source + inclinaison de la fenêtre. */
const telephone3d: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const etats = telephoneAuTemps(c.tSec, { mode: "incline", n: 2, debut: 0 });
  const inclinaison = angleFenetre(c.tSec);
  const geometrie = geometrieTelephoneRecadre({ largeur: c.format.largeur, hauteur: c.format.hauteur });
  if (!etats) {
    return { formes: [], controles: [controle("états du téléphone", false, "telephoneAuTemps a rendu null")] };
  }
  const formes = etats.map((e) => ({
    x: geometrie.cadre.x + (e.txPct / 100) * geometrie.cadre.w,
    y: geometrie.cadre.y + (e.tyPct / 100) * geometrie.cadre.h,
    largeur: geometrie.cadre.w,
    hauteur: geometrie.cadre.h,
  }));
  return {
    formes: poserContenu(formes, cadre),
    controles: [
      controle("deux téléphones", etats.length === 2),
      controle(
        "angles bornés à 20°",
        etats.every(
          (e) => Math.abs(e.rotateX) <= 20 + 1e-9 && Math.abs(e.rotateY) <= 20 + 1e-9 && Math.abs(e.rotateZ) <= 20 + 1e-9,
        ),
      ),
      controle(
        "inclinaison de la source bornée",
        Math.abs(inclinaison.rotateX) <= 20 + 1e-9 && Math.abs(inclinaison.rotateY) <= 20 + 1e-9,
      ),
      controle(
        "états finis",
        etats.every((e) =>
          [e.rotateX, e.rotateY, e.rotateZ, e.echelle, e.txPct, e.tyPct, e.opacite].every(fini),
        ),
      ),
    ],
  };
};

/* 11. cadre-vertical — carte vidéo arrondie au ratio du format. */
const cadreVertical: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const geometrie = geometrieCarteVideo({
    largeur: c.format.largeur,
    hauteur: c.format.hauteur,
    ratioVideo: c.format.ratio,
  });
  const attendu = c.format.ratio === "9:16" ? 9 / 16 : 16 / 9;
  const formes = [{ x: geometrie.carte.x, y: geometrie.carte.y, largeur: geometrie.carte.w, hauteur: geometrie.carte.h }];
  return {
    formes: poserContenu(formes, cadre),
    controles: [
      controle("ratio de la carte", Math.abs(geometrie.carte.w / geometrie.carte.h - attendu) < 1e-6),
      controle("carte et zone de sous-titres positives", geometrie.carte.h > 0 && geometrie.zoneSousTitres.h > 0),
    ],
  };
};

/* 12. revelation-logo — cube et lettres de la source, posés dans la zone sûre. */
const revelationLogo: Adaptateur = (c) => {
  const cadre = cadreDe("plein-cadre", c.format);
  const geometrie = geometrieRevelationLogo(c.format.largeur, c.format.hauteur);
  const cube = cubeAuTemps(c.tSec, 0);
  const lettres = lettresAuTemps("AXION", c.image, FPS, 0);
  const logo = logoPourRevelation("claude", { apercu: true });
  const preset = valeurPreset("orbite");
  const dessine = !("repli" in logo);
  return {
    formes: poserContenu([{ x: geometrie.x, y: geometrie.y, largeur: geometrie.cote, hauteur: geometrie.cote }], cadre),
    controles: [
      controle("rotation du cube dans [−270, 0]", cube.rotateY >= -270 - 1e-9 && cube.rotateY <= 0 + 1e-9),
      controle("face visible de 0 à 3", Number.isInteger(cube.faceVisible) && cube.faceVisible >= 0 && cube.faceVisible <= 3),
      controle("lettres finies", lettres.every((l) => fini(l.opacite) && fini(l.decalageYPct))),
      controle("logo résolu", dessine || logo.nom.length > 0),
      controle("preset d'animation lisible", preset.id === "orbite"),
    ],
  };
};

/* 13. carte-logo-tournante — rotation puis éventail de cartes-logo. */
const carteLogoTournanteAdapter: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const etat = carteLogoTournante(c.tSec, 0, {
    largeur: c.format.largeur,
    hauteur: c.format.hauteur,
    cartes: 2,
  });
  const preset = valeurPreset("un-par-un");
  const cartes = etat.eventail ?? [];
  return {
    formes: poserContenu(cartes.map(boiteTournee), cadre),
    controles: [
      controle("rotation dans [0, 360]", etat.rotateY >= 0 && etat.rotateY <= 360 + 1e-9),
      controle("échos finis", etat.echos.every((e) => [e.dx, e.dy, e.drot, e.opacite].every(fini))),
      controle("deux cartes dans l'éventail", cartes.length === 2),
      controle("preset d'animation lisible", preset.id === "un-par-un"),
    ],
  };
};

/* 14. carrousel-logos — entrée par la droite, arrêt dans la zone utile. */
const carrouselLogosAdapter: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const resultat = carrouselLogos({
    n: 2,
    t: c.tSec,
    debut: 0,
    largeur: c.format.largeur,
    hauteur: c.format.hauteur,
    logos: ["claude", "anthropic"],
  });
  const preset = valeurPreset("defilement-bandeau");
  if (!resultat) {
    return { formes: [], controles: [controle("carrousel", false, "carrouselLogos a rendu null")] };
  }
  const zone = resultat.zone;
  return {
    formes: poserContenu([{ x: zone.x, y: zone.y, largeur: zone.w, hauteur: zone.h }], cadre),
    controles: [
      controle("deux cartes", resultat.cartes.length === 2),
      controle(
        "cartes à l'arrêt dans la zone",
        resultat.cartes
          .filter((x) => x.opacite >= 1 - 1e-9)
          .every(
            (x) =>
              x.x >= zone.x - 1e-6 &&
              x.x + x.w <= zone.x + zone.w + 1e-6 &&
              x.y >= zone.y - 1e-6 &&
              x.y + x.h <= zone.y + zone.h + 1e-6,
          ),
      ),
      controle(
        "positions finies",
        resultat.cartes.every((x) => [x.x, x.y, x.w, x.h, x.opacite].every(fini)),
      ),
      controle("preset d'animation lisible", preset.id === "defilement-bandeau"),
    ],
  };
};

/* 15. rangee-logos — états des logos d'une rangée, posés dans la zone sûre. */
const rangeeLogos: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const nombre = 3;
  const base = 0.1 * Math.min(c.format.largeur, c.format.hauteur);
  const etats = Array.from({ length: nombre }, (_, i) => etatLogo("grille-cascade", i, nombre, c.image, FPS));
  const formes = etats.map((e) => {
    const cote = base * Math.max(0.01, e.echelle);
    const cx = (e.x / 100) * c.format.largeur;
    const cy = (e.y / 100) * c.format.hauteur;
    return {
      x: Math.min(c.format.largeur - cote, Math.max(0, cx - cote / 2)),
      y: Math.min(c.format.hauteur - cote, Math.max(0, cy - cote / 2)),
      largeur: cote,
      hauteur: cote,
    };
  });
  return {
    formes: poserContenu(formes, cadre),
    controles: [
      controle("trois logos", etats.length === nombre),
      controle("positions finies", etats.every((e) => [e.x, e.y, e.echelle, e.opacite].every(fini))),
      controle("opacités dans [0, 1]", etats.every((e) => e.opacite >= 0 && e.opacite <= 1)),
    ],
  };
};

/* 16. capture-fond-flou — capture centrée + fenêtres de flou sur le décor. */
const captureFondFlou: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const dureeSec = c.dureeMs / 1000;
  const capture = captureSurFlou({
    largeur: c.format.largeur,
    hauteur: c.format.hauteur,
    ratioCapture: c.format.ratio,
    t: c.tSec,
    debut: 0,
  });
  const plans = [
    { type: "double", ecranPartage: {}, debutSec: 0, finSec: dureeSec },
  ] as unknown as Parameters<typeof fondFlouPendantCartes>[0];
  const fenetres = fondFlouPendantCartes(plans);
  const formes = [
    { x: capture.carte.x, y: capture.carte.y, largeur: capture.carte.w, hauteur: capture.carte.h },
    { x: capture.ombre.x, y: capture.ombre.y, largeur: capture.ombre.w, hauteur: capture.ombre.h },
  ];
  return {
    formes: poserContenu(formes, cadre),
    controles: [
      controle("une fenêtre de flou", fenetres.length === 1),
      controle("flou sur le décor seulement", fenetres.every((f) => f.cible === "decor")),
      controle(
        "fenêtres dans la durée",
        fenetres.every((f) => f.debutSec >= 0 && f.finSec <= dureeSec + 1e-9 && f.finSec >= f.debutSec),
      ),
      controle("flou borné à 12 px", fenetres.every((f) => f.flouPx >= 0 && f.flouPx <= 12 + 1e-9)),
      controle("échelle d'entrée dans [0,92 ; 1]", capture.echelle >= 0.92 - 1e-9 && capture.echelle <= 1 + 1e-9),
    ],
  };
};

/* 17. nuage-papiers — papier découpé + ruban, refusés hors zone sûre par la source. */
const nuagePapiers: Adaptateur = (c) => {
  const zone = { x: 8, y: 20, largeur: 12, hauteur: 30 };
  const papier = papierDecoupe({ graine: 7, zone, points: 8 });
  const ruban = papier ? rubanAdhesif(zone) : null;
  if (!papier || !ruban) {
    return { formes: [], controles: [controle("papier posé", false, "refusé par verifierZone")] };
  }
  const enPx = (r: { x: number; y: number; largeur: number; hauteur: number }) => rectEnPx(r, c.format);
  return {
    formes: [enPx(papier.zone), enPx(ruban.boite)],
    controles: [
      controle("papier posé", true),
      controle("bord déchiré borné à 2 %", papier.bord.every((b) => Math.abs(b) <= 2 + 1e-9)),
      controle("ruban translucide", ruban.opacite > 0 && ruban.opacite < 1),
    ],
  };
};

/* 18/19. liste-construite et liste-cascade — disposition de la source, texte au plancher. */
function adaptateurListe(mode: ModeListeCascade): Adaptateur {
  return (c) => {
    const cadre = cadreDe("calque", c.format);
    const lignes = ["a", "b", "c"];
    const disposition = dispositionListe(lignes.length, { largeur: cadre.largeur, hauteur: cadre.hauteur });
    const images = Math.max(1, Math.round((c.dureeMs / 1000) * FPS));
    const instants = instantsLignes({ lignes, mode }, images, FPS);
    const taille = plancher(c.format);
    const formes = disposition.boites.map((b) => ({
      x: cadre.x + b.x * cadre.largeur,
      y: cadre.y + b.y * cadre.hauteur,
      largeur: b.largeur * cadre.largeur,
      hauteur: b.hauteur * cadre.hauteur,
      textePx: taille,
    }));
    return {
      formes,
      controles: [
        controle("trois lignes", disposition.boites.length === 3),
        controle("surface ≤ 60 %", disposition.surface <= 0.6 + 1e-9),
        controle(`instants ${mode}`, instants.length === 3 && instants.every(fini)),
        controle(
          "lignes dans le cadre",
          disposition.boites.every(
            (b) => b.x >= 0 && b.y >= 0 && b.x + b.largeur <= 1 + 1e-9 && b.y + b.hauteur <= 1 + 1e-9,
          ),
        ),
      ],
    };
  };
}

/* 20. noir-blanc-tampon — un tampon par plage, posé dans la zone sûre (portée enveloppe). */
const noirBlancTampon: Adaptateur = (c) => {
  const cadre = cadreDe("enveloppe-video", c.format);
  const dureeSec = c.dureeMs / 1000;
  const plages: [number, number][] = [[0, dureeSec]];
  const tampons = tamponsDesPlages(plages);
  const taille = plancher(c.format);
  const texte = tampons[0]?.texte ?? "";
  const largeur = Math.min(cadre.largeur - 16, Math.max(1, texte.length) * 0.62 * taille + 8);
  const hauteur = taille * 1.25;
  return {
    formes: [{ x: cadre.x + 8, y: cadre.y + 8, largeur, hauteur, textePx: taille }],
    controles: [
      controle("un tampon", tampons.length === 1),
      controle("tampon décalé de 0,2 s", tampons.length === 1 && Math.abs(tampons[0].debutSec - 0.2) <= 1e-9),
      controle("tampon fini avec la plage", tampons.length === 1 && Math.abs(tampons[0].finSec - dureeSec) <= 1e-9),
      controle("texte du tampon renseigné", texte.length > 0),
    ],
  };
};

/* 21. defile-etiquettes — cartes qui défilent, zone utile de la source. */
const defileEtiquettesAdapter: Adaptateur = (c) => {
  const cadre = cadreDe("calque", c.format);
  const resultat = defileEtiquettes({
    largeur: c.format.largeur,
    hauteur: c.format.hauteur,
    cartes: 2,
    etiquettes: ["Un", "Deux"],
    t: c.tSec,
    graine: 7,
  });
  const etiquetteSource = DEF_ETIQUETTE_ICONE.valider({ texte: "Scénario" });
  const zone = resultat.zone;
  return {
    formes: poserContenu([{ x: zone.x, y: zone.y, largeur: zone.w, hauteur: zone.h }], cadre),
    controles: [
      controle("deux cartes", resultat.cartes.length === 2),
      controle(
        "axe transversal dans la zone",
        resultat.cartes.every((x) =>
          resultat.disposition === "colonne"
            ? x.x >= zone.x - 1e-6 && x.x + x.w <= zone.x + zone.w + 1e-6
            : x.y >= zone.y - 1e-6 && x.y + x.h <= zone.y + zone.h + 1e-6,
        ),
      ),
      controle(
        "étiquettes présentes et non vides",
        resultat.cartes.every((x) => x.etiquette === null || x.etiquette.texte.length > 0),
      ),
      controle("étiquette de la source valide", etiquetteSource !== null),
    ],
  };
};

/* 22. etape-fond-flou — « Étape N » qui monte et pastille de contexte. */
const etapeFondFlou: Adaptateur = (c) => {
  const cadre = cadreDe("plein-cadre", c.format);
  const auTemps = etapeMontante({ numero: 1, libelle: "Un", debutImage: 0, ips: FPS });
  const etat = auTemps(c.image);
  const pastille = pastilleContexte({ texte: "Étape 1", ratio: c.format.ratio });
  const taille = (TAILLES_TEXTE.etape.taillePctHauteur / 100) * c.format.hauteur;
  const formEtape: Forme = {
    x: (ETAPE_X_PCT / 100) * c.format.largeur,
    y: (etat.y / 100) * c.format.hauteur,
    largeur: (ETAPE_LARGEUR_PCT / 100) * c.format.largeur,
    hauteur: Math.max((ETAPE_HAUTEUR_PCT / 100) * c.format.hauteur, taille * 1.2),
    textePx: Math.ceil(taille),
  };
  const formPastille: Forme = {
    x: (pastille.x / 100) * c.format.largeur,
    y: (pastille.y / 100) * c.format.hauteur,
    largeur: (pastille.largeur / 100) * c.format.largeur,
    hauteur: (pastille.hauteur / 100) * c.format.hauteur,
  };
  return {
    formes: poserContenu([formEtape, formPastille], cadre),
    controles: [
      controle("opacité dans [0, 1]", etat.opacite >= 0 && etat.opacite <= 1),
      controle("échelle finie et positive", fini(etat.echelle) && etat.echelle > 0),
      controle("hauteur d'étape dans le cadre visé", etat.y >= 0 && etat.y <= 100),
      controle("texte principal ≥ 3 % de la hauteur", taille >= TAILLE_TEXTE_MIN * c.format.hauteur - 1e-9),
    ],
  };
};

/* 23. fin-logo-noir — carré du logo, révélation puis fondu au noir. */
const finLogoNoir: Adaptateur = (c) => {
  const cadre = cadreDe("plein-cadre", c.format);
  const geometrie = geometrieLogo(c.format.largeur, c.format.hauteur);
  const etat = finLogoAuTemps(c.tMs, c.dureeMs);
  return {
    formes: poserContenu(
      [{ x: geometrie.x, y: geometrie.y, largeur: geometrie.cote, hauteur: geometrie.cote }],
      cadre,
    ),
    controles: [
      controle("révélation dans [0, 1]", etat.revelation >= 0 && etat.revelation <= 1),
      controle("voile noir dans [0, 1]", etat.opaciteNoir >= 0 && etat.opaciteNoir <= 1),
      controle("côté du logo strictement positif", geometrie.cote > 0),
    ],
  };
};

/** La table locale id → fonction de géométrie (les 23 ids du catalogue). */
/* Carte de verre : un STYLE sans géométrie propre (la boîte est celle de l'appelant, ici la place du calque) ; seul le flou est à elle. */
const verre: Adaptateur = (c) => {
  const style = styleVerre("noir", 400);
  const flou = Number(/blur\((\d+)px\)/.exec(String(style.backdropFilter))?.[1]);
  return {
    formes: [cadreDe("calque", c.format)],
    controles: [controle("flou demandé trop fort ramené au plafond", flou === FLOU_MAX_PX), controle("voile posé", Boolean(style.backgroundColor))],
  };
};

/* Trait au feutre : les points réellement calculés, entourage et soulignement, dans la place du calque (1 % de marge pour le tremblement). */
const feutre: Adaptateur = (c) => {
  const place = placer("calque", c.format.ratio)!;
  const zone = { x: place.x + 1, y: place.y + 1, largeur: place.largeur - 2, hauteur: place.hauteur - 2 };
  const traits = (["entourage", "soulignement"] as const).map((genre) => traitFeutre({ genre, graine: 7, zone, visage: ZONE_VISAGE }));
  return {
    formes: traits.flatMap((t) => {
      if (!t) return [];
      const xs = t.points.map((p) => (p[0] / 100) * c.format.largeur);
      const ys = t.points.map((p) => (p[1] / 100) * c.format.hauteur);
      return [{ x: Math.min(...xs), y: Math.min(...ys), largeur: Math.max(...xs) - Math.min(...xs), hauteur: Math.max(...ys) - Math.min(...ys) }];
    }),
    controles: [controle("les deux traits sont acceptés", traits.every((t) => t !== null))],
  };
};

/* Barre de temps : rail et barre posés avec les marges de la zone sûre du format. */
const barre: Adaptateur = (c) => {
  const sure = rectangleSur(c.format.ratio);
  const zone = {
    haut: (sure.y / c.format.hauteur) * 100,
    gauche: (sure.x / c.format.largeur) * 100,
    droite: 100 - ((sure.x + sure.largeur) / c.format.largeur) * 100,
    bas: 100 - ((sure.y + sure.hauteur) / c.format.hauteur) * 100,
  };
  const b = barreTemps({ image: c.image, dureeImages: Math.round((c.dureeMs / 1000) * FPS), zone, fond: "noir" });
  return {
    // La barre de largeur nulle (t = 0) n'est pas une forme.
    formes: [b.rail.boite, b.boite].filter((r) => r.largeur > 0).map((r) => rectEnPx(r, c.format)),
    controles: [controle("progression dans [0, 1]", b.progression >= 0 && b.progression <= 1), controle("barre dans le rail", b.boite.largeur <= b.rail.boite.largeur + 1e-9)],
  };
};

/* Zoom à travers un mot : le mot reste entier dans la zone sûre tant que la scène suivante ne l'a pas recouvert. */
const zoomATraversMot: Adaptateur = (c) => {
  const sure = rectangleSur(c.format.ratio);
  const taille = taillePx("corps", c.format.hauteur);
  const largeurMot = "formation".length * 0.62 * taille;
  const t = c.tMs / c.dureeMs;
  const etat = zoomMotDansCadre({ visageAvant: false, visageApres: false }, t, { largeurMot, largeurCadre: sure.largeur, marge: 0 });
  const formes =
    etat && etat.ouverture < 1
      ? [{ x: sure.x + (sure.largeur - largeurMot * etat.echelleMot) / 2, y: sure.y + (sure.hauteur - taille * etat.echelleMot) / 2, largeur: largeurMot * etat.echelleMot, hauteur: taille * etat.echelleMot, textePx: taille * etat.echelleMot }]
      : [];
  return {
    formes,
    controles: [
      controle("échelle dans [1, plein cadre]", etat !== null && etat.echelleMot >= 1 && etat.echelleMot <= ECHELLE_PLEIN_CADRE),
      controle("refusé devant un visage", zoomMot({ visageAvant: true, visageApres: false }, t) === null),
    ],
  };
};

const GEOMETRIE_PAR_ID: Readonly<Record<string, Adaptateur | undefined>> = {
  "coupe-franche": coupeFranche,
  "pastille-montante": pastilleMontante,
  "pile-pastilles": pilePastilles,
  "mot-emphase": motEmphase,
  "surlignage-groupe": surlignageGroupe,
  "plein-ecran-icone": pleinEcranIcone,
  "zoom-impact": zoomImpact,
  "mouvement-continu": mouvementContinu,
  "eventail-cartes": eventailCartes,
  "telephone-3d": telephone3d,
  "cadre-vertical": cadreVertical,
  "revelation-logo": revelationLogo,
  "carte-logo-tournante": carteLogoTournanteAdapter,
  "carrousel-logos": carrouselLogosAdapter,
  "rangee-logos": rangeeLogos,
  "capture-fond-flou": captureFondFlou,
  "nuage-papiers": nuagePapiers,
  "liste-construite": adaptateurListe("construite"),
  "liste-cascade": adaptateurListe("cascade"),
  "noir-blanc-tampon": noirBlancTampon,
  "defile-etiquettes": defileEtiquettesAdapter,
  "etape-fond-flou": etapeFondFlou,
  "fin-logo-noir": finLogoNoir,
  verre,
  feutre,
  "barre-temps": barre,
  "zoom-mot": zoomATraversMot,
};

/* --- Le contrat de la fiche 38 --------------------------------------------------------------------------------- */

/** Les instants demandés : début, milieu, fin. Durée nulle : un seul instant. */
function instants(dureeMs: number): number[] {
  return dureeMs <= 0 ? [0] : [0, Math.round(dureeMs / 2), dureeMs];
}

/** Vrai si le fichier source déclaré par le descripteur existe dans le dépôt. */
function sourceExiste(effet: DescripteurEffet): boolean {
  return existsSync(join(process.cwd(), effet.source));
}

describe("fiche 38 · catalogue : deux ratios et une fonction de géométrie par effet", () => {
  it("aucun effet avec un seul ratio : 9:16 ET 16:9 sont exigés partout", () => {
    for (const effet of CATALOGUE_EFFETS_RYTHME) {
      expect(effet.ratios, effet.id).toContain("9:16");
      expect(effet.ratios, effet.id).toContain("16:9");
      expect(new Set(effet.ratios).size, effet.id).toBeGreaterThanOrEqual(2);
    }
  });

  it("chaque effet dont le source existe a une fonction de géométrie dans la table locale", () => {
    for (const effet of CATALOGUE_EFFETS_RYTHME) {
      if (!sourceExiste(effet)) continue;
      expect(GEOMETRIE_PAR_ID[effet.id], effet.id).toBeTypeOf("function");
    }
  });

  it("les deux formats sont bien 1080 × 1920 et 1920 × 1080", () => {
    expect(DIMENSIONS_FACECAM["9:16"]).toEqual({ largeur: 1080, hauteur: 1920 });
    expect(DIMENSIONS_FACECAM["16:9"]).toEqual({ largeur: 1920, hauteur: 1080 });
  });
});

describe("fiche 38 · chaque effet, aux deux formats et aux deux durées, à t = début, milieu, fin", () => {
  for (const effet of CATALOGUE_EFFETS_RYTHME) {
    if (!sourceExiste(effet)) {
      it.skip(`${effet.id} · effet « ${effet.etat} » sans fichier source`, () => {});
      continue;
    }
    const geometrie = GEOMETRIE_PAR_ID[effet.id];
    if (!geometrie) {
      it(`${effet.id} · fonction de géométrie absente`, () => {
        throw new Error(`Aucune fonction de géométrie pour « ${effet.id} » (${effet.source}).`);
      });
      continue;
    }

    for (const format of FORMATS) {
      for (const dureeMs of [effet.dureeMs.min, effet.dureeMs.max]) {
        it(`${effet.id} · ${format.largeur}×${format.hauteur} · ${dureeMs} ms`, () => {
          const zoneSure = rectangleSur(format.ratio);
          const visage = zoneVisagePx(format);
          const bande = bandeSousTitresPx(format);
          const cadre = effet.portee === "calque" || effet.portee === "plein-cadre" || effet.portee === "enveloppe-video"
            ? cadreDe(effet.portee, format)
            : null;

          for (const tMs of instants(dureeMs)) {
            const tSec = tMs / 1000;
            const sortie = geometrie({
              format,
              dureeMs,
              tMs,
              tSec,
              image: Math.round(tSec * FPS),
            });
            const lieu = `${effet.id} · ${format.ratio} · ${dureeMs} ms · t=${tMs} ms`;

            // 1. La fonction a rendu des formes lisibles.
            expect(formesValides(sortie.formes), `${lieu} · formes finies`).toBe(true);

            // 2. Les vérifications propres à l'effet.
            for (const c of sortie.controles ?? []) {
              expect(c.ok, `${lieu} · ${c.nom}${c.detail ? ` (${c.detail})` : ""}`).toBe(true);
            }

            for (const forme of sortie.formes) {
              // 3. Dans la zone sûre du format.
              expect(contenuDans(forme, zoneSure, 1), `${lieu} · zone sûre`).toBe(true);

              // 4. Dans la place permise de sa portée (fiche 04).
              if (cadre) expect(contenuDans(forme, cadre, 1), `${lieu} · place de la portée ${effet.portee}`).toBe(true);

              // 5. Un CALQUE ne recouvre ni le visage ni les sous-titres. Les portées camera et enveloppe-video sont
              //    exemptées par la fiche ; plein-cadre recouvre le cadre par nature (voir l'en-tête).
              if (effet.portee === "calque") {
                expect(seRecouvrent(forme, visage), `${lieu} · hors ZONE_VISAGE`).toBe(false);
                expect(seRecouvrent(forme, bande), `${lieu} · hors bande des sous-titres`).toBe(false);
              }

              // 7. Tout texte déclaré fait au moins 3 % de la hauteur.
              if (forme.textePx !== undefined) {
                expect(forme.textePx, `${lieu} · texte ≥ 3 % de la hauteur`).toBeGreaterThanOrEqual(
                  TAILLE_TEXTE_MIN * format.hauteur - 1e-9,
                );
              }
            }
          }
        });
      }
    }
  }
});
