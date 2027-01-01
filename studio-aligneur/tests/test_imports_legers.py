"""X-39 : les modules de l'aligneur s'importent avec numpy seul ; les bibliothèques lourdes restent dans les fonctions.

Le contrôle tourne dans un processus NEUF : un autre essai qui aurait déjà chargé une bibliothèque ne le fausse pas.
Un import lourd protégé par `try` en tête de module est vu aussi, même si la bibliothèque n'est pas installée.
"""
import importlib.util
import json
import os
import subprocess
import sys
import unittest

AVEC_NUMPY = importlib.util.find_spec("numpy") is not None
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SONDE = """
import importlib, json, pkgutil, sys

LOURDES = ("torch", "torchaudio", "cv2", "mediapipe", "faster_whisper", "df")
demandees = set()


class Guetteur:
    def find_spec(self, nom, chemin=None, cible=None):
        if nom.split(".")[0] in LOURDES:
            demandees.add(nom.split(".")[0])
        return None


sys.meta_path.insert(0, Guetteur())
import aligneur

modules = [m.name for m in pkgutil.walk_packages(aligneur.__path__, "aligneur.")]
for nom in modules:
    importlib.import_module(nom)
chargees = [n for n in LOURDES if n in sys.modules]
print(json.dumps({"modules": modules, "lourdes": sorted(demandees.union(chargees))}))
"""


@unittest.skipUnless(AVEC_NUMPY, "numpy absent")
class TestImportsLegers(unittest.TestCase):
    def test_aucun_module_ne_charge_une_bibliotheque_lourde_en_tete(self):
        r = subprocess.run([sys.executable, "-c", SONDE], cwd=RACINE, capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stderr)
        vu = json.loads(r.stdout.strip().splitlines()[-1])
        self.assertIn("aligneur.calage", vu["modules"])
        self.assertIn("aligneur.son", vu["modules"])
        self.assertEqual(vu["lourdes"], [])


if __name__ == "__main__":
    unittest.main()
