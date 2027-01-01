"""C-02a : `image.py` découpé en petits modules.

Trois contrôles : les noms d'avant restent ceux de `aligneur.image` ; les modules neufs se chargent sans OpenCV et
n'importent jamais `image` ; la sortie des fonctions déplacées est celle dont l'empreinte a été relevée AVANT le
déplacement, sur des visages fabriqués (`visage_essai`). Les empreintes qui passent par OpenCV dépendent de sa version :
elles ne sont comparées qu'avec celle qu'épingle `requirements.txt`, sur processeur x86-64.

`python -m tests.test_image_decoupe` réimprime les empreintes.
"""
import ast
import hashlib
import importlib
import importlib.util
import os
import platform
import subprocess
import sys
import unittest

from aligneur import image

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
AVEC_CV2 = importlib.util.find_spec("cv2") is not None
VERSION_CV2 = "4.11.0"
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DEPLACES = {
    "couleurs": ("lab", "delta_e00", "bruit", "luminance"),
    "peau": ("LISSAGE_PEAU_DEFAUT", "poly", "masques_visage", "zone_visage", "facteur_lissage_peau", "poids_lissage_peau"),
    "dents": (),
    "teint": ("CIBLE_VISAGE_Y", "GAIN_GLOBAL_MAX", "GAIN_GLOBAL_MIN", "ASSOMBRI_FOND", "MUR_AB_DEFAUT", "TEINTE_PEAU_DEG",
              "mesurer_image", "TEINTES", "reglages_video"),
    "apercu": ("boite_visage_a",),
}


def _empreinte(*valeurs) -> str:
    import numpy as np

    h = hashlib.sha256()

    def ajouter(v):
        if isinstance(v, np.ndarray):
            h.update(f"{v.dtype}{v.shape}".encode())
            h.update(np.ascontiguousarray(v).tobytes())
        elif isinstance(v, dict):
            for k in sorted(v):
                h.update(str(k).encode())
                ajouter(v[k])
        elif isinstance(v, (list, tuple)):
            h.update(f"[{len(v)}]".encode())
            for x in v:
                ajouter(x)
        elif isinstance(v, (float, np.floating)):
            h.update(f"{float(v):.10g}".encode())
        else:
            h.update(repr(v).encode())

    for v in valeurs:
        ajouter(v)
    return h.hexdigest()[:16]


def _prise(carnation):
    import numpy as np

    from tests.visage_essai import fabriquer_prise

    p = fabriquer_prise(carnation=carnation, bouche="dents", exposition=-0.15, duree_sec=0.4)
    return p, p.images[0].astype(np.float32) / 255.0


def empreintes_sans_cv2() -> dict:
    mesures = [{"peauY": 96.4, "peauLab": [52.0, 14.5, 19.0], "murRgb": [0.71, 0.69, 0.66], "murLab": [72.0, 1.0, 3.5]},
               {"peauY": 101.2, "peauLab": [54.0, 13.5, 21.0], "murRgb": [0.70, 0.69, 0.67], "murLab": [71.0, 0.5, 2.5]}]
    reference = {"peauLab": [60.0, 12.0, 20.0], "murLab": [80.0, 0.5, 2.0]}
    piste = {"echantillons": [{"t": 0.0, "boite": [0.1, 0.2, 0.3, 0.4]}, {"t": 1.0, "boite": [0.2, 0.2, 0.3, 0.4]},
                              {"t": 2.0, "boite": [0.9, 0.9, 0.1, 0.1], "confiance": 0}]}
    sorties = {}
    for carnation in ("claire", "foncee"):
        _, img = _prise(carnation)
        sorties[f"luminance-{carnation}"] = _empreinte(image.luminance(img))
    sorties["delta_e00"] = _empreinte([image.delta_e00((66, 14, 22), autre) for autre in ((78, 10, 16), (40, 14, 20), (66, 0, 0), (0, 0, 0), (50, -20, -30))])
    sorties["reglages_video"] = _empreinte([image.reglages_video(mesures, crans, ref, teinte) for crans, ref, teinte in (
        ({}, None, None), ({"lumiere": 1.4, "couleurs": 0.6}, reference, "plus-chaud"), ({"lumiere": 0.6}, None, "plus-froid"))], image.reglages_video([], {}, None, "plus-chaud"))
    sorties["lissage"] = _empreinte([image.facteur_lissage_peau(v) for v in (None, 0.0, 1.0)],
                                    image.poids_lissage_peau(_prise("claire")[1][..., 0], 1.4, 1.0))
    sorties["boite_visage_a"] = _empreinte([image.boite_visage_a(piste, t) for t in (0.1, 0.9, 2.0, 5.0)])
    return sorties


def empreintes_cv2() -> dict:
    import numpy as np

    from aligneur.visages import INDICES_POINTS, OVALE

    sorties = {}
    for carnation in ("claire", "moyenne", "foncee"):
        p, img = _prise(carnation)
        donnees = {"indices": INDICES_POINTS, "t": p.piste["t"], "points": p.piste["points"], "confiance": p.piste["trouve"]}
        P = image.Points(donnees, img.shape[1], img.shape[0], 0)
        pts = P.a(0.0)
        zone = image.zone_visage(pts, P, img.shape)
        y = image.luminance(img)
        masques = image.masques_visage(img.shape[:2], P, pts, (0, 0))
        mesure = image.mesurer_image(img, P, pts)
        reglages = image.reglages_video([mesure], {}, None)
        passe = image.Passe(P, {**reglages, "decalagePeau": [2.0, -1.5]}, {"mine": 1.4, "lumiere": 1.0}, img.shape[:2])
        # Quatre images, bouche ouverte puis fermée : le fondu des dents sur 3 images est dans l'empreinte.
        visages = [passe.visage(img.copy(), pts, bouche) for bouche in (1.0, 1.0, 0.0, 0.0)]
        passe = image.Passe(P, reglages, {}, img.shape[:2], 1.0)
        chaine = [passe.traiter(img.copy(), t, 1.0).copy() for t in (0.0, 0.04)]
        sorties[f"couleurs-{carnation}"] = _empreinte(image.lab(img), image.bruit(y, masques["peau"]), image.bruit(y, np.zeros_like(y)))
        sorties[f"masques-{carnation}"] = _empreinte(zone, image.poly(img.shape[:2], P.liste(pts, OVALE), 2.0, 3), masques)
        sorties[f"mesure-{carnation}"] = _empreinte(mesure, reglages)
        sorties[f"lumiere-{carnation}"] = _empreinte(image.Passe(P, reglages, {}, img.shape[:2]).lumiere(img.copy(), pts),
                                                     image.Passe(P, reglages, {}, img.shape[:2]).lumiere(img.copy(), None))
        sorties[f"visage-{carnation}"] = _empreinte(visages)
        sorties[f"chaine-{carnation}"] = _empreinte(chaine)
    return sorties


EMPREINTES_SANS_CV2: dict = {
    "luminance-claire": "f61ea621a249c999",
    "luminance-foncee": "ac27b8b0d7c1e4f2",
    "delta_e00": "ec5d12c6f49be27f",
    "reglages_video": "600aa762bb449c01",
    "lissage": "4b075d0a79cd960b",
    "boite_visage_a": "7f17a087feeb57f1",
}
EMPREINTES_CV2: dict = {
    "couleurs-claire": "c911741c2dad9f7e",
    "masques-claire": "f8b0c38c5bc0c282",
    "mesure-claire": "b1526643031ba1db",
    "lumiere-claire": "cf3e7fdd172b2ed0",
    "visage-claire": "50d839c4727fb675",
    "chaine-claire": "912e166d74794ed7",
    "couleurs-moyenne": "a4773eb6a2099655",
    "masques-moyenne": "f8b0c38c5bc0c282",
    "mesure-moyenne": "700250e398657756",
    "lumiere-moyenne": "3c9a2cd418357fd0",
    "visage-moyenne": "45c8caf337efe464",
    "chaine-moyenne": "1d2ed67fb5a712f6",
    "couleurs-foncee": "d747e45a690dbbbd",
    "masques-foncee": "f8b0c38c5bc0c282",
    "mesure-foncee": "472428fabdcd1fa1",
    "lumiere-foncee": "c5f52b872ea9a3de",
    "visage-foncee": "47cb055867cdc4a7",
    "chaine-foncee": "b28110d3c1598058",
}


class Decoupe(unittest.TestCase):
    def test_les_noms_deplaces_restent_ceux_de_image(self):
        for module, noms in DEPLACES.items():
            source = importlib.import_module(f"aligneur.{module}")
            for nom in noms:
                with self.subTest(module=module, nom=nom):
                    self.assertIs(getattr(image, nom), getattr(source, nom))

    def test_les_modules_neufs_se_chargent_sans_opencv(self):
        code = "import sys; sys.modules['cv2'] = None\n" + "".join(f"import aligneur.{m}\n" for m in DEPLACES)
        r = subprocess.run([sys.executable, "-c", code], cwd=RACINE, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_aucun_module_neuf_n_importe_image(self):
        for module in DEPLACES:
            with open(os.path.join(RACINE, "aligneur", f"{module}.py"), encoding="utf-8") as f:
                arbre = ast.parse(f.read())
            noms = []
            for n in ast.walk(arbre):
                if isinstance(n, ast.ImportFrom):
                    noms += [n.module or ""] + [a.name for a in n.names]
                elif isinstance(n, ast.Import):
                    noms += [a.name for a in n.names]
            self.assertFalse([x for x in noms if x.split(".")[-1] == "image"], module)


class MemeSortie(unittest.TestCase):
    maxDiff = None

    @unittest.skipUnless(AVEC_NUMPY, "numpy absent")
    def test_fonctions_sans_opencv(self):
        self.assertEqual(empreintes_sans_cv2(), EMPREINTES_SANS_CV2)

    @unittest.skipUnless(AVEC_NUMPY and AVEC_CV2, "numpy ou OpenCV absent")
    def test_fonctions_avec_opencv(self):
        import cv2

        if cv2.__version__ != VERSION_CV2 or platform.machine() not in ("x86_64", "AMD64"):
            self.skipTest(f"empreintes relevées avec OpenCV {VERSION_CV2} sur x86-64")
        self.assertEqual(empreintes_cv2(), EMPREINTES_CV2)


if __name__ == "__main__":
    import pprint

    pprint.pprint(empreintes_sans_cv2(), width=120)
    pprint.pprint(empreintes_cv2(), width=120)
