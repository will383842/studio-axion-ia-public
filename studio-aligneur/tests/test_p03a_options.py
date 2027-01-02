"""P-03a : deux options FACULTATIVES sans changer le comportement par défaut.

(a) `/image` passe : `parametres.imagesParSec` (entier 12 à 60), ABSENT → 25 i/s exactement comme avant ;
(b) le même champ à 30 règle la préparation et l'encodeur sur 30 i/s ;
(c) `/son` : `parametres.normaliser=false` retire TOUT `loudnorm` (mesure et passe finale) ;
(d) le champ absent garde la chaîne voix + loudnorm des deux passes.

Les deux options sont éprouvées dans les FONCTIONS PURES de construction de commande ET DANS LES EXÉCUTANTS
(`executer_passe`, `executer_son` / `chaine_pro`, `executer_cadrage`) : FFmpeg y est remplacé par un double qui
enregistre la commande, aucun processus n'est lancé.
"""
import importlib.util
import os
import tempfile
import unittest
from unittest import mock

from aligneur import image, media, son

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None

# Mesure factice au format rendu par `loudnorm …:print_format=json` (aucune passe FFmpeg).
MESURE = {"input_i": "-23.1", "input_tp": "-3.2", "input_lra": "7.1", "input_thresh": "-33.5", "target_offset": "0.1"}


class ImagesParSec(unittest.TestCase):
    """Option `imagesParSec` de l'étape « passe » de `/image`."""

    def _encodeur(self, images_par_sec=None):
        """Commande de l'encodeur, fils fixés à 2 pour ne pas dépendre de l'environnement."""
        with mock.patch.dict(os.environ, {"STUDIO_ALIGNEUR_FILS": "2"}):
            if images_par_sec is None:
                return image.commande_encodeur("x.mp4", 640, 360, "format=yuv420p10le")
            return image.commande_encodeur("x.mp4", 640, 360, "format=yuv420p10le", images_par_sec)

    def test_absente_garde_la_ligne_de_commande_d_origine(self):
        # (a) champ absent : cadence 25 et commande IDENTIQUE à la construction d'avant l'option.
        self.assertEqual(image.images_par_sec({}), media.IMAGES_PAR_SEC)
        self.assertEqual(image.images_par_sec({"parametres": {"etape": "passe"}}), 25)
        self.assertEqual(media.filtre_preparation({"hdr": False}), "fps=25:start_time=0")
        self.assertEqual(media.filtre_preparation({"hdr": False}, images_par_sec=image.images_par_sec({})), "fps=25:start_time=0")
        reference = [
            "ffmpeg", "-v", "error", "-nostdin", "-y", "-filter_threads", "2",
            "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", "640x360", "-r", "25", "-i", "pipe:0",
            "-filter_complex", f"[0:v]format=yuv420p10le,{media.ETIQUETTES_BT709}[v]", "-map", "[v]",
            "-c:v", "libx264", "-preset", "fast", "-crf", "8", "-profile:v", "high10", "-g", "25",
            "-threads", "2", "-rc-lookahead", "10",
            "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
            "-movflags", "+faststart", "x.mp4",
        ]
        self.assertEqual(self._encodeur(), reference)
        self.assertEqual(self._encodeur(25), reference)

    def test_30_regle_la_preparation_et_l_encodeur_sur_30(self):
        # (b) imagesParSec=30 : préparation ET encodeur à 30 i/s.
        self.assertEqual(image.images_par_sec({"parametres": {"imagesParSec": 30}}), 30)
        self.assertIn("fps=30:start_time=0", media.filtre_preparation({"hdr": False}, images_par_sec=30))
        cmd = self._encodeur(30)
        self.assertEqual(cmd[cmd.index("-r") + 1], "30")
        self.assertEqual(cmd[cmd.index("-g") + 1], "30")

    def test_bornes_12_et_60_acceptees(self):
        for valeur in (12, 60):
            self.assertEqual(image.images_par_sec({"parametres": {"imagesParSec": valeur}}), valeur)
            self.assertIn(f"fps={valeur}:start_time=0", media.filtre_preparation({"hdr": False}, images_par_sec=valeur))

    def test_valeur_invalide_refusee(self):
        for valeur in (11, 61, 0, -1, True, False, "30", 12.0):
            with self.assertRaises(media.ErreurTravail) as c:
                image.images_par_sec({"parametres": {"imagesParSec": valeur}})
            self.assertEqual(c.exception.code, "refuse", valeur)
            self.assertFalse(c.exception.reessayable, valeur)


class NormaliserLeSon(unittest.TestCase):
    """Option `normaliser` de `/son`."""

    def test_absente_garde_la_ligne_de_commande_d_origine(self):
        # (d) champ absent : chaîne voix + loudnorm des deux passes, commande identique à avant.
        self.assertIs(son.faut_normaliser({}), True)
        self.assertIs(son.faut_normaliser({"parametres": {}}), True)
        cmd = son.commande_chaine_pro("in.wav", "out.flac", mesure=MESURE)
        self.assertEqual(cmd, [
            "ffmpeg", "-v", "error", "-nostdin", "-y", "-i", "in.wav",
            "-af", f"{son.CHAINE_VOIX},loudnorm=I=-14.0:TP=-1.5:LRA=4.0:measured_I=-23.1:measured_TP=-3.2:measured_LRA=7.1:measured_thresh=-33.5:offset=0.1:linear=true,aresample=48000",
            "-c:a", "flac", "-sample_fmt", "s32", "-ar", "48000", "out.flac",
        ])
        self.assertEqual(son.commande_mesure_loudnorm("in.wav", son.CHAINE_VOIX), [
            "ffmpeg", "-v", "info", "-nostdin", "-i", "in.wav",
            "-af", f"{son.CHAINE_VOIX},loudnorm=I=-14.0:TP=-1.5:LRA=4.0:print_format=json",
            "-f", "null", "-",
        ])

    def test_faux_retire_tout_loudnorm(self):
        # (c) normaliser=false : ni mesure ni passe finale ne portent loudnorm.
        self.assertIs(son.faut_normaliser({"parametres": {"normaliser": False}}), False)
        cmd = son.commande_chaine_pro("in.wav", "out.flac", normaliser=False)
        self.assertFalse(any("loudnorm" in argument for argument in cmd))
        self.assertNotIn("loudnorm", son.filtre_chaine_pro(normaliser=False))
        # La chaîne voix et le rééchantillonnage restent, eux.
        filtres = cmd[cmd.index("-af") + 1]
        self.assertIn(son.CHAINE_VOIX, filtres)
        self.assertIn("aresample=48000", filtres)

    def test_vrai_garde_loudnorm(self):
        self.assertIs(son.faut_normaliser({"parametres": {"normaliser": True}}), True)
        self.assertIn("loudnorm", son.filtre_chaine_pro(normaliser=True, mesure=MESURE))

    def test_valeur_invalide_refusee(self):
        for valeur in ("non", 0, 1, [], {}):
            with self.assertRaises(media.ErreurTravail) as c:
                son.faut_normaliser({"parametres": {"normaliser": valeur}})
            self.assertEqual(c.exception.code, "refuse", valeur)
            self.assertFalse(c.exception.reessayable, valeur)


# --------------------------------------------------------------------------------------------------------------------
# Câblage des deux options DANS les exécutants : FFmpeg remplacé par un double qui enregistre la commande.
# --------------------------------------------------------------------------------------------------------------------

SONDE_PASSE = {
    "largeur": 1920, "hauteur": 1080, "duree": 1.0, "hdr": False, "rotation": 0,
    "transfert": "", "primaires": "", "matrice": "", "plage": "", "conversion": "", "son": True,
}


def _faux_executer(commandes: list[list[str]]):
    """Double de `media.executer` : enregistre la commande et crée le fichier de sortie (dernier argument)."""
    def executer(cmd, entree=None, timeout=None):
        commandes.append(list(cmd))
        sortie = cmd[-1]
        if isinstance(sortie, str) and not sortie.startswith(("pipe:", "-")):
            os.makedirs(os.path.dirname(os.path.abspath(sortie)), exist_ok=True)
            with open(sortie, "wb"):
                pass
        return mock.Mock(stdout=b"", returncode=0)

    return executer


def _lire_images_vide(lectures: list[dict]):
    """Double de `media.lire_images` : note le filtre et la fenêtre demandés, ne rend aucune image."""
    def lire_images(source, filtre, largeur, hauteur, debut=0.0, duree=None, profondeur16=False):
        lectures.append({"filtre": filtre, "debut": debut, "duree": duree, "profondeur16": profondeur16})
        return iter(())

    return lire_images


def _encodeur_simule(encodeurs: list[dict]):
    """Double de `image.encodeur` : note la cadence reçue, crée le fichier temporaire, rend un faux processus."""
    def encodeur(chemin, largeur, hauteur, filtre, images_par_sec=media.IMAGES_PAR_SEC):
        encodeurs.append({
            "chemin": chemin,
            "cadence": images_par_sec,
            "commande": image.commande_encodeur(chemin, largeur, hauteur, filtre, images_par_sec),
        })
        with open(chemin, "wb"):
            pass
        faux = mock.Mock()
        faux.returncode = 0
        faux.wait.return_value = 0
        return faux

    return encodeur


def _executer_passe_simulee(parametres: dict):
    """`executer_passe` sans FFmpeg : rend (résultat, encodeurs, lectures, commandes)."""
    encodeurs, lectures, commandes = [], [], []
    with tempfile.TemporaryDirectory(prefix="p03a-passe-") as dossier:
        demande = {
            "source": os.path.join(dossier, "prise.mov"),
            "depots": {"image": os.path.join(dossier, "sortie", "image-10bits.mp4")},
            "parametres": {"etape": "passe", "cles": {"image": "facecam/v/ver/image-10bits.mp4"}, **parametres},
        }
        with mock.patch.object(image, "sonder", return_value=SONDE_PASSE), \
                mock.patch.object(image, "lire_images", side_effect=_lire_images_vide(lectures)), \
                mock.patch.object(image, "encodeur", side_effect=_encodeur_simule(encodeurs)), \
                mock.patch.object(image, "executer", side_effect=_faux_executer(commandes)), \
                mock.patch.object(image, "deposer_fichier", return_value=None), \
                mock.patch.object(image, "nettoyer_dossier", return_value=None):
            resultat = image.executer_passe(demande, dossier, lambda _p: None)
    return resultat, encodeurs, lectures, commandes


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class PasseExecuteeImagesParSec(unittest.TestCase):
    """Le câblage de `imagesParSec` dans `executer_passe` (et non seulement dans les fonctions pures)."""

    def test_absent_garde_la_passe_a_25(self):
        resultat, encodeurs, lectures, _ = _executer_passe_simulee({})
        # La cadence employée est rendue avec le résultat (lue par l'étape « cadrage »).
        self.assertEqual(resultat["imagesParSec"], 25)
        # L'encodeur reçoit 25 (et sa ligne de commande l'écrit).
        self.assertEqual(encodeurs[0]["cadence"], 25)
        cmd = encodeurs[0]["commande"]
        self.assertEqual(cmd[cmd.index("-r") + 1], "25")
        self.assertEqual(cmd[cmd.index("-g") + 1], "25")
        # La préparation (lecture de la prise) est réglée sur 25 et la fenêtre d'une image vaut 1/25 s.
        self.assertTrue(lectures[0]["filtre"].startswith("fps=25:start_time=0,"), lectures[0]["filtre"])
        self.assertEqual(lectures[0]["duree"], 1 / 25)

    def test_30_regle_la_passe_et_est_rendu_dans_le_resultat(self):
        resultat, encodeurs, lectures, _ = _executer_passe_simulee({"imagesParSec": 30})
        self.assertEqual(resultat["imagesParSec"], 30)
        # La cadence est bien passée à `executer_passe` : encodeur ET lecture la suivent.
        self.assertEqual(encodeurs[0]["cadence"], 30)
        cmd = encodeurs[0]["commande"]
        self.assertEqual(cmd[cmd.index("-r") + 1], "30")
        self.assertEqual(cmd[cmd.index("-g") + 1], "30")
        self.assertTrue(lectures[0]["filtre"].startswith("fps=30:start_time=0,"), lectures[0]["filtre"])
        self.assertEqual(lectures[0]["duree"], 1 / 30)


# Sonde de 31 s (deux tranches : 30 s puis 1 s) et minuscule (4×2), pour que les images écrites tiennent en quelques
# octets : la boucle image par image est réellement parcourue, à 30 i/s.
SONDE_31_S = {
    "largeur": 4, "hauteur": 2, "duree": 31.0, "hdr": False, "rotation": 0,
    "transfert": "", "primaires": "", "matrice": "", "plage": "", "conversion": "", "son": True,
}


class _PasseDouble:
    """Double de `image.Passe` : note chaque `t` traité et rend l'image reçue (déjà en [0, 1])."""

    def __init__(self):
        self.precedente = None
        self.appels_t: list[float] = []

    def traiter(self, img, t, bouche):
        self.appels_t.append(t)
        return img


class _PointsDouble:
    """Double de `image.Points` : `mesurer_image` étant doublé, l'objet n'est là que pour rendre `P` non nul."""

    def __init__(self, *_args, **_kwargs):
        pass

    def a(self, _t):
        return None

    def presence(self, _t):
        return 1.0


def _executer_passe_a_30_avec_images(progression_valeurs: list[int] | None = None, mesures: list[int] | None = None):
    """`executer_passe` à 30 i/s, images comprises : rend (passes, encodeurs, lectures).

    Le double de `lire_images` rend `round(fenêtre × 30)` images par appel (mesures comprises), comme FFmpeg ; le double
    de `Passe` note les `t` traités ; chaque faux encodeur compte ses écritures (`enc.stdin.write`).

    Si `progression_valeurs` est fourni, il reçoit chaque pourcentage rendu par l'exécutant. Si `mesures` est fourni,
    des points factices rendent `P` non nul (sans eux, `executer_passe` n'appelle jamais `mesurer_image`) et il reçoit
    l'indice `n` de chaque image mesurée (`n in a_mesurer`).
    """
    import numpy as np

    passes, encodeurs, lectures, commandes = [], [], [], []
    passe_courante = None

    def lire_images(source, filtre, largeur, hauteur, debut=0.0, duree=None, profondeur16=False):
        lectures.append({"filtre": filtre, "debut": debut, "duree": duree, "profondeur16": profondeur16})
        nombre = max(0, int(round((duree or 0.0) * 30)))

        def images():
            blob = np.zeros(largeur * hauteur * 3, dtype=np.uint16).tobytes()
            for _ in range(nombre):
                yield blob

        return images()

    def faux_passe(*_args, **_kwargs):
        nonlocal passe_courante
        passe_courante = _PasseDouble()
        passes.append(passe_courante)
        return passe_courante

    def faux_mesurer_image(*_args, **_kwargs):
        # `mesurer_image` est appelée juste après `traiter` de la même image : le dernier `t` noté porte l'indice `n`.
        if mesures is not None and passe_courante is not None:
            mesures.append(len(passe_courante.appels_t) - 1)
        return None

    def progression(pourcentage):
        if progression_valeurs is not None:
            progression_valeurs.append(pourcentage)

    def faux_encodeur(chemin, largeur, hauteur, filtre, images_par_sec=media.IMAGES_PAR_SEC):
        with open(chemin, "wb"):
            pass
        faux = mock.Mock()
        faux.returncode = 0
        faux.wait.return_value = 0
        encodeurs.append(faux)
        return faux

    with tempfile.TemporaryDirectory(prefix="p03a-tranches-") as dossier:
        demande = {
            "source": os.path.join(dossier, "prise.mov"),
            "depots": {"image": os.path.join(dossier, "sortie", "image-10bits.mp4")},
            "parametres": {
                "etape": "passe", "imagesParSec": 30,
                "bande": {"x": 0, "largeur": 4},
                "cles": {"image": "facecam/v/ver/image-10bits.mp4"},
                # Les points ne servent qu'à faire appeler `mesurer_image` (mesures demandées).
                **({"points": os.path.join(dossier, "points.json.gz")} if mesures is not None else {}),
            },
        }
        with mock.patch.object(image, "sonder", return_value=SONDE_31_S), \
                mock.patch.object(image, "lire_images", side_effect=lire_images), \
                mock.patch.object(image, "Passe", side_effect=faux_passe), \
                mock.patch.object(image, "mesurer_image", side_effect=faux_mesurer_image), \
                mock.patch.object(image, "Points", _PointsDouble), \
                mock.patch.object(image, "lire_json_gz", return_value={}), \
                mock.patch.object(image, "encodeur", side_effect=faux_encodeur), \
                mock.patch.object(image, "executer", side_effect=_faux_executer(commandes)), \
                mock.patch.object(image, "deposer_fichier", return_value=None), \
                mock.patch.object(image, "nettoyer_dossier", return_value=None):
            image.executer_passe(demande, dossier, progression)
    return passes, encodeurs, lectures


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class PasseEcritLesTranchesALaCadence(unittest.TestCase):
    """La boucle image par image écrit chaque tranche à 30 i/s, sans les images de preroll de la 2e tranche."""

    def test_30_ecrit_chaque_tranche_a_30_sans_les_images_de_preroll(self):
        passes, encodeurs, lectures = _executer_passe_a_30_avec_images()
        # 31 s → deux tranches (0 s/30 s et 30 s/1 s) : une `Passe` et un encodeur par tranche.
        self.assertEqual(len(passes), 2)
        self.assertEqual(len(encodeurs), 2)
        tranches_lues = [lecture for lecture in lectures if lecture["duree"] is not None and lecture["duree"] > 0.5]
        self.assertEqual(len(tranches_lues), 2)
        # La lecture de chaque tranche est bien réglée sur 30 i/s (et non sur le 25 d'origine).
        for lecture in tranches_lues:
            self.assertTrue(lecture["filtre"].startswith("fps=30:start_time=0,"), lecture["filtre"])
        # 2e tranche : lue depuis debut − 10/30 sur 1 s + 10/30, soit 10 images de preroll en tête.
        self.assertAlmostEqual(tranches_lues[1]["debut"], 30.0 - 10 / 30, places=9)
        self.assertAlmostEqual(tranches_lues[1]["duree"], 1.0 + 10 / 30, places=9)

        seconde = passes[1]
        # 40 images traitées (30 de la tranche + 10 de preroll)…
        self.assertEqual(len(seconde.appels_t), 40)
        # … mais exactement round(longueur × 30) = 30 ÉCRITES : `t >= debut` laisse dehors les 10 de preroll.
        self.assertEqual(encodeurs[1].stdin.write.call_count, round(1.0 * 30))
        self.assertTrue(all(t < 30.0 for t in seconde.appels_t[:10]), seconde.appels_t[:10])
        self.assertAlmostEqual(seconde.appels_t[10], 30.0, places=9)
        # Chaque image reçoit `t = debut − 10/30 + n/30`, à la cadence demandée.
        for n, t in enumerate(seconde.appels_t):
            self.assertAlmostEqual(t, 30.0 - 10 / 30 + n / 30, places=9)

        # 1re tranche : debut = 0, donc aucun preroll et toutes les images (30 × 30) sont écrites.
        self.assertEqual(encodeurs[0].stdin.write.call_count, round(30.0 * 30))

    def test_progression_et_mesures_suivent_la_cadence(self):
        """`total` (progression) et `a_mesurer` (images mesurées) sont figés à 30 i/s, pas seulement à 25.

        Calcul à la main depuis `executer_passe` (sonde 31 s, deux tranches, ECHANTILLONS_MESURE = 12,
        PREROLL_IMAGES = 10, instants t_k = 31 × (k + 0,5) / 12) :

        - Progression dans une tranche : `8 + int(84 × (i + min(1, n/total)) / len(liste))` tous les `n % cadence == 0`,
          puis `8 + int(84 × (i + 1) / len(liste))` en fin de tranche, et `95` à la fin.
          Tranche 0 (0→30 s, total = 30 × 30 = 900, i = 0) : `8 + int(42 × n / 900)` → 9, 10, 12 … 48, 50.
          Tranche 1 (30→31 s, preroll = 10/30, total = round((1 + 10/30) × 30) = 40, i = 1) : n = 30 →
          `8 + int(42 × 1,75)` = 81, puis fin de tranche 92, puis 95.
          À 25 i/s (mutation `× 25` dans `total`) : total vaudrait 750 puis 33 → la tranche 0 donnerait
          9, 11, 13, 14 … 56 puis 50 (n = 900, `min(1, ...)` atteint avant total) et la tranche 1, 88 : la liste
          ci-dessous les refuse.

        - Images mesurées : `a_mesurer` = `{int(round((t_k − (debut − preroll)) × cadence))}`. Les 12 instants sont
          dans la tranche 0 (`t_11 = 29,708 s < 30`), aucun dans la tranche 1 ; à 30 i/s leurs indices sont
          `round(77,5 × (k + 0,5))` = 39, 116, 194, 271, 349, 426, 504, 581, 659, 736, 814, 891.
          À 25 i/s ce serait 32, 97, 161, 226, 291, 355, 420, 484, 549, 614, 678, 743 : aucune valeur commune.
        """
        progressions, mesures = [], []
        _executer_passe_a_30_avec_images(progressions, mesures)

        self.assertEqual(progressions, [
            8,
            9, 10, 12, 13, 15, 16, 17, 19, 20, 22, 23, 24, 26, 27, 29, 30, 31, 33, 34, 36, 37, 38, 40, 41, 43, 44,
            45, 47, 48, 50,
            50,  # fin de la 1re tranche (même pourcentage que la dernière image)
            81,  # unique palier de la 2e tranche : n = 30, total = 40
            92,  # fin de la 2e tranche
            95,  # fin de la passe
        ])
        self.assertEqual(mesures, [39, 116, 194, 271, 349, 426, 504, 581, 659, 736, 814, 891])


def _executer_son_simule(parametres: dict):
    """`executer_son` sans FFmpeg : rend (résultat, commandes, appels à la mesure loudnorm)."""
    import numpy as np

    commandes, mesures = [], []

    def mesurer_loudnorm(chemin, chaine, cible=son.CIBLE_LUFS):
        mesures.append({"chemin": chemin, "chaine": chaine, "cible": cible})
        return dict(MESURE)

    with tempfile.TemporaryDirectory(prefix="p03a-son-") as dossier:
        demande = {
            "source": os.path.join(dossier, "prise.mov"),
            "depots": {"son": os.path.join(dossier, "sortie", "son.flac")},
            # Voix non débruitée : le double de `lire_son` suffit, aucun modèle n'est chargé.
            "parametres": {"voix": {"nettoyer": False}, **parametres},
        }
        with mock.patch.object(son, "sonder", return_value={"son": True}), \
                mock.patch.object(son, "lire_son", return_value=np.zeros(son.FREQUENCE, dtype=np.float32)), \
                mock.patch.object(son, "mesurer_loudnorm", side_effect=mesurer_loudnorm), \
                mock.patch.object(son, "mesurer_ebur128", return_value={"lufs": -14.0, "lra": 3.0, "crete": -1.6}), \
                mock.patch.object(son, "executer", side_effect=_faux_executer(commandes)), \
                mock.patch.object(son, "deposer_fichier", return_value=None), \
                mock.patch.object(son, "nettoyer_dossier", return_value=None):
            resultat = son.executer_son(demande, dossier, lambda _p: None)
    return resultat, commandes, mesures


def _filtre_de_la_passe_finale(commandes: list[list[str]]) -> str:
    """Le filtre `-af` de la commande finale (FLAC), seule à porter `-c:a flac`."""
    finales = [cmd for cmd in commandes if "flac" in cmd]
    assert len(finales) == 1, commandes
    return finales[0][finales[0].index("-af") + 1]


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class SonExecuteNormaliser(unittest.TestCase):
    """Le câblage de `normaliser` dans `executer_son` : mesure loudnorm ET passe finale, ou aucune des deux."""

    def test_absent_lance_la_mesure_et_la_passe_finale(self):
        resultat, commandes, mesures = _executer_son_simule({})
        self.assertEqual(resultat["debruitage"], "aucun")
        # La passe de MESURE loudnorm est bien lancée, une fois, avec la chaîne voix.
        self.assertEqual(len(mesures), 1)
        self.assertEqual(mesures[0]["chaine"], son.CHAINE_VOIX)
        # La passe FINALE porte loudnorm (mesure puis normalisation linéaire).
        filtres = _filtre_de_la_passe_finale(commandes)
        self.assertIn(son.CHAINE_VOIX, filtres)
        self.assertIn("loudnorm", filtres)
        self.assertIn("measured_I=-23.1", filtres)

    def test_faux_ne_lance_aucune_passe_loudnorm(self):
        resultat, commandes, mesures = _executer_son_simule({"normaliser": False})
        self.assertEqual(resultat["debruitage"], "aucun")
        # Aucune passe de MESURE (le piège : « mesure loudnorm toujours lancée »).
        self.assertEqual(mesures, [])
        # Aucune commande FFmpeg ne porte loudnorm, mesure ou passe finale.
        self.assertFalse([argument for cmd in commandes for argument in cmd if "loudnorm" in argument], commandes)
        # La chaîne voix et le rééchantillonnage restent, eux.
        filtres = _filtre_de_la_passe_finale(commandes)
        self.assertIn(son.CHAINE_VOIX, filtres)
        self.assertIn("aresample=48000", filtres)


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class ChaineProNormaliser(unittest.TestCase):
    """`chaine_pro` elle-même : la mesure loudnorm n'est demandée QUE si `normaliser` est vrai."""

    def _chaine_pro(self, normaliser: bool):
        commandes, mesures = [], []

        def mesurer_loudnorm(chemin, chaine, cible=son.CIBLE_LUFS):
            mesures.append(chemin)
            return dict(MESURE)

        with tempfile.TemporaryDirectory(prefix="p03a-chaine-") as dossier:
            sortie = os.path.join(dossier, "son.flac")
            with mock.patch.object(son, "mesurer_loudnorm", side_effect=mesurer_loudnorm), \
                    mock.patch.object(son, "executer", side_effect=_faux_executer(commandes)), \
                    mock.patch.object(son, "mesurer_ebur128", return_value={"lufs": -14.0, "lra": 3.0, "crete": -1.6}):
                son.chaine_pro("in.wav", sortie, normaliser=normaliser)
        return commandes, mesures

    def test_vrai_mesure_puis_normalise(self):
        commandes, mesures = self._chaine_pro(True)
        self.assertEqual(mesures, ["in.wav"])
        self.assertIn("loudnorm", _filtre_de_la_passe_finale(commandes))

    def test_faux_ni_mesure_ni_normalisation(self):
        commandes, mesures = self._chaine_pro(False)
        self.assertEqual(mesures, [])
        self.assertFalse([argument for cmd in commandes for argument in cmd if "loudnorm" in argument], commandes)


# Le plan est calé pour que la cadence CHANGE la commande : à 25 i/s, la première image est la 12e (0,480 s), à
# 30 i/s la 15e (0,500 s) ; le nombre d'images (30 à 30 i/s, 25 à 25 i/s) et le GOP suivent aussi.
PLAN_CADRAGE = {"priseDebutSec": 0.5, "finSec": 1.0, "cadre": {"x": 0, "y": 0, "largeur": 200, "hauteur": 200}}


def _executer_cadrage_simule(parametres: dict, decor: dict | None = None):
    """`executer_cadrage` sans FFmpeg : rend (résultat, commandes)."""
    commandes = []
    with tempfile.TemporaryDirectory(prefix="p03a-cadrage-") as dossier:
        parametres_effectifs = {"etape": "cadrage", "plans": [dict(PLAN_CADRAGE)], "bande": {"x": 0},
                                "sortie": {"largeur": 108, "hauteur": 192}, **parametres}
        if decor is not None:
            parametres_effectifs["decor"] = decor
        demande = {
            "source": os.path.join(dossier, "prise.mov"),
            "depots": {"montage": os.path.join(dossier, "sortie", "montage.mov")},
            "parametres": parametres_effectifs,
        }
        with mock.patch.object(image, "sonder", return_value={"largeur": 1000, "hauteur": 1000, "duree": 1.0, "hdr": False}), \
                mock.patch.object(image, "controles_machine", return_value={}), \
                mock.patch.object(image, "executer", side_effect=_faux_executer(commandes)), \
                mock.patch.object(image, "deposer_fichier", return_value=None), \
                mock.patch.object(image, "nettoyer_dossier", return_value=None):
            resultat = image.executer_cadrage(demande, dossier, lambda _p: None)
    return resultat, commandes


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class CadrageSuitLaCadenceDeLaPasse(unittest.TestCase):
    """L'étape « cadrage » lit l'intermédiaire à la cadence RÉELLE de la passe, plus au 25 en dur."""

    def _commande_du_plan(self, parametres: dict) -> list[str]:
        resultat, commandes = _executer_cadrage_simule(parametres)
        # La première commande FFmpeg est la découpe du plan (concat et mux suivent).
        self.assertAlmostEqual(resultat["dureeSec"], 1.0, places=6)
        return commandes[0]

    def test_apres_une_passe_a_30_utilise_30(self):
        passe, _, _, _ = _executer_passe_simulee({"imagesParSec": 30})
        self.assertEqual(passe["imagesParSec"], 30)
        cmd = self._commande_du_plan({"imagesParSec": passe["imagesParSec"]})
        self.assertEqual(cmd[cmd.index("-ss") + 1], "0.500")
        self.assertEqual(cmd[cmd.index("-frames:v") + 1], "30")
        self.assertEqual(cmd[cmd.index("-g") + 1], "30")

    def test_sans_cle_reste_le_25_d_origine(self):
        cmd = self._commande_du_plan({})
        self.assertEqual(cmd[cmd.index("-ss") + 1], "0.480")
        self.assertEqual(cmd[cmd.index("-frames:v") + 1], "25")
        self.assertEqual(cmd[cmd.index("-g") + 1], "25")

    def test_executer_cadrage_transmet_la_cadence_aux_controles(self):
        # Le câblage (et non le seul calcul) : `executer_cadrage` passe 30 à `controles_machine` en DERNIER argument.
        commandes = []
        with tempfile.TemporaryDirectory(prefix="p03a-cadrage-cadence-") as dossier:
            demande = {
                "source": os.path.join(dossier, "prise.mov"),
                "depots": {"montage": os.path.join(dossier, "sortie", "montage.mov")},
                "parametres": {
                    "etape": "cadrage", "imagesParSec": 30, "plans": [dict(PLAN_CADRAGE)],
                    "bande": {"x": 0}, "sortie": {"largeur": 108, "hauteur": 192},
                },
            }
            with mock.patch.object(image, "sonder", return_value={"largeur": 1000, "hauteur": 1000, "duree": 1.0, "hdr": False}), \
                    mock.patch.object(image, "controles_machine", return_value={}) as controles, \
                    mock.patch.object(image, "executer", side_effect=_faux_executer(commandes)), \
                    mock.patch.object(image, "deposer_fichier", return_value=None), \
                    mock.patch.object(image, "nettoyer_dossier", return_value=None):
                image.executer_cadrage(demande, dossier, lambda _p: None)
        self.assertEqual(controles.call_count, 1)
        # Signature : (chemin, plans, piste, dossier, avec_son, prise, sortie_px, images_par_sec).
        self.assertEqual(controles.call_args.args[-1], 30)
        self.assertEqual(controles.call_args.args[-2:], ((108, 192), 30))


# Décor appliqué : le morceau est encodé à 25 i/s (decor.py) et couvre 0,400 s → 0,800 s. Le plan (PLAN_CADRAGE) lit
# 0,500 s → 1,500 s de la prise, monté sur 1,000 s : à 30 i/s la borne du décor tombe à l'image 24, à 25 i/s à la 20.
DECOR_CADRAGE = {
    "decorApplique": True,
    "fenetre": {"x": 0, "y": 0, "largeur": 1080, "hauteur": 1920},
    "morceaux": [{"source": "decor", "adresse": "decor-local.mp4", "debutSec": 0.4, "finSec": 0.8}],
}


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class CadrageDecorEtSecours(unittest.TestCase):
    """Décor (25 i/s) et secours `preparer` : la cadence de la passe est respectée ; une cadence invalide retombe à 25."""

    def test_decor_a_30_est_ramene_a_30_avant_la_decoupe(self):
        # Le morceau de décor (25 i/s) est d'abord ramené à 30 i/s : `-frames:v` compte alors des images de 30 i/s.
        _, commandes = _executer_cadrage_simule({"imagesParSec": 30}, decor=DECOR_CADRAGE)
        decor_cmd = commandes[0]
        vf = decor_cmd[decor_cmd.index("-vf") + 1]
        self.assertTrue(vf.startswith("fps=30,crop="), vf)
        # Découpe au décor calculée à 30 i/s : borne 0,800 s → image 24 ; départ 15/30 − 0,400 = 0,100 s ; 9 images.
        self.assertEqual(decor_cmd[decor_cmd.index("-ss") + 1], "0.100")
        self.assertEqual(decor_cmd[decor_cmd.index("-frames:v") + 1], "9")
        self.assertEqual(decor_cmd[decor_cmd.index("-g") + 1], "30")
        # La découpe suivante, dans la prise, garde la préparation d'origine (aucun `fps` ajouté).
        prise_cmd = commandes[1]
        self.assertFalse(prise_cmd[prise_cmd.index("-vf") + 1].startswith("fps="), prise_cmd)
        self.assertEqual(prise_cmd[prise_cmd.index("-frames:v") + 1], "21")

    def test_decor_a_25_garde_la_commande_d_origine(self):
        # À 25 i/s, aucun filtre n'est ajouté aux morceaux de décor : commande exactement celle d'avant.
        _, commandes = _executer_cadrage_simule({}, decor=DECOR_CADRAGE)
        decor_cmd = commandes[0]
        vf = decor_cmd[decor_cmd.index("-vf") + 1]
        self.assertTrue(vf.startswith("crop="), vf)
        self.assertNotIn("fps=", vf)
        self.assertEqual(decor_cmd[decor_cmd.index("-ss") + 1], "0.080")
        self.assertEqual(decor_cmd[decor_cmd.index("-frames:v") + 1], "8")
        self.assertEqual(decor_cmd[decor_cmd.index("-g") + 1], "25")

    def test_secours_preparer_a_30_regle_la_preparation_sur_30(self):
        # Repli `preparer` : la prise est préparée directement à la cadence de la passe (et non au 25 en dur).
        _, commandes = _executer_cadrage_simule({"imagesParSec": 30, "preparer": True})
        cmd = commandes[0]
        vf = cmd[cmd.index("-vf") + 1]
        self.assertTrue(vf.startswith("fps=30:start_time=0,crop="), vf)
        self.assertEqual(cmd[cmd.index("-ss") + 1], "0.500")
        self.assertEqual(cmd[cmd.index("-frames:v") + 1], "30")
        self.assertEqual(cmd[cmd.index("-g") + 1], "30")

    def test_cadence_invalide_retombe_sur_25(self):
        # Valeur absente, nulle, négative, non entière ou non numérique : 25 i/s, comportement d'origine.
        for valeur in ({}, 0, -1, "30", 30.0, None, True, False):
            with self.subTest(valeur=valeur):
                _, commandes = _executer_cadrage_simule(valeur if isinstance(valeur, dict) else {"imagesParSec": valeur})
                cmd = commandes[0]
                self.assertEqual(cmd[cmd.index("-ss") + 1], "0.480")
                self.assertEqual(cmd[cmd.index("-frames:v") + 1], "25")
                self.assertEqual(cmd[cmd.index("-g") + 1], "25")
                self.assertNotIn("fps=", cmd[cmd.index("-vf") + 1])


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class ControlesALaCadenceDeLaPasse(unittest.TestCase):
    """`controles_machine` et `decalage_synchro` comptent en images de la cadence de la passe, plus au 25 en dur."""

    def test_controles_a_30_comptent_en_images_de_30(self):
        import numpy as np

        # (1) Image isolée : un plan de 0,100 s vaut 2,5 images à 25 i/s (< 3, donc isolé) et 3 images à 30 i/s (non isolé).
        plans = [{"debutSec": 0.0, "finSec": 0.1, "priseDebutSec": 0.0}]
        with mock.patch.object(image, "detections", return_value=[]):
            a_25 = image.controles_machine("x.mov", plans, None, "/tmp", False)
            a_25_explicite = image.controles_machine("x.mov", plans, None, "/tmp", False, None, None, 25)
            a_30 = image.controles_machine("x.mov", plans, None, "/tmp", False, None, None, 30)
        # À 25 i/s (défaut ET explicite), comportement d'origine : 0,100 s = 2,5 images < 3.
        self.assertEqual(a_25["imagesIsolees"], [0])
        self.assertEqual(a_25_explicite["imagesIsolees"], [0])
        # À 30 i/s, 0,100 s = 3 images : le plan n'est plus « isolé ».
        self.assertEqual(a_30["imagesIsolees"], [])

        # (2) Synchro : son parfaitement aligné (k = 0) mais départ image 0,130 s après le son → −0,130 s.
        # À 25 i/s : round(−0,130 × 25) = −3 ; à 30 i/s : round(−0,130 × 30) = −4 : la conversion suit la cadence.
        n = 400
        signal = np.sin(np.arange(n) * 0.37) + np.cos(np.arange(n) * 1.13)
        plans_synchro = [{"debutSec": 0.0, "finSec": n / image.ENVELOPPE_HZ, "priseDebutSec": 0.0}]
        with mock.patch.object(son, "lire_son", return_value=signal), \
                mock.patch.object(image, "enveloppe_son", return_value=signal), \
                mock.patch.object(image, "decalage_flux", return_value=0.13):
            synchro_25 = image.decalage_synchro("x.mov", plans_synchro, "prise.mov")
            synchro_30 = image.decalage_synchro("x.mov", plans_synchro, "prise.mov", 30)
        self.assertEqual(synchro_25["images"], -3)
        self.assertEqual(synchro_30["images"], -4)

    def test_controles_machine_transmet_la_cadence_a_decalage_synchro(self):
        # Le câblage (et non le seul calcul) : `controles_machine` passe 30 à `decalage_synchro` en DERNIER argument.
        plans = [{"debutSec": 0.0, "finSec": 1.0, "priseDebutSec": 0.0}]
        with mock.patch.object(image, "detections", return_value=[]), \
                mock.patch.object(son, "mesurer_ebur128", return_value={"lufs": -14.0, "crete": -1.6}), \
                mock.patch.object(image, "decalage_synchro", return_value={"images": 4}) as decalage:
            resultat = image.controles_machine("x.mov", plans, None, "/tmp", True, "prise.mov", None, 30)
        self.assertEqual(decalage.call_count, 1)
        # Signature : (chemin, plans, prise, images_par_sec).
        self.assertEqual(decalage.call_args.args[-1], 30)
        self.assertEqual(decalage.call_args.args, ("x.mov", plans, "prise.mov", 30))
        self.assertEqual(resultat["decalageSynchroImages"], 4)


if __name__ == "__main__":
    unittest.main()
