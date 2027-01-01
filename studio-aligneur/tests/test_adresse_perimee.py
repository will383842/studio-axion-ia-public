"""Une adresse signée périmée (403) donne le code `adresse_perimee`, réessayable ; les autres refus ne changent pas."""
import io
import os
import tempfile
import unittest
import urllib.error
from unittest import mock

from aligneur import media


def refus(code):
    return mock.patch.object(media.urllib.request, "urlopen", side_effect=urllib.error.HTTPError("u", code, "x", {}, io.BytesIO()))


class TestAdressePerimee(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="adresse-essai-")
        self.fichier = os.path.join(self.dossier, "f")
        with open(self.fichier, "wb") as f:
            f.write(b"x")

    def depot(self):
        media.deposer_fichier("https://depot.invalid/x", self.fichier)

    def lecture(self):
        media.lire_json_gz("https://depot.invalid/x", self.dossier, "piste")

    def test_403_au_depot_et_a_la_lecture(self):
        for appel in (self.depot, self.lecture):
            with refus(403), self.assertRaises(media.ErreurTravail) as c:
                appel()
            self.assertEqual((c.exception.code, c.exception.message, c.exception.reessayable), ("adresse_perimee", "Adresse de dépôt périmée.", True))

    def test_autres_refus_inchanges(self):
        for appel, code in ((self.depot, "indisponible"), (self.lecture, "fichier-inaccessible")):
            with refus(500), self.assertRaises(media.ErreurTravail) as c:
                appel()
            self.assertEqual(c.exception.code, code)


if __name__ == "__main__":
    unittest.main()
