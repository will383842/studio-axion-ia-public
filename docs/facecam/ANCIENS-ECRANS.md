# Anciens écrans de la face caméra

Ce que devient chaque écran quand le réglage `facecam.ecranUnique` est allumé. Réglage éteint : rien ne change.

Les adresses d'arrivée sont dans `src/domaine/adresses-facecam.ts`. **Les pages ne les appellent pas encore** : ce tableau dit la décision, pas l'état d'aujourd'hui.

| Écran | Décision |
|---|---|
| `/nouvelle/facecam` | redirigé vers l'écran unique ; reste l'assistant pour un vrai brouillon, un modèle, un script ou une idée |
| `/envoyer/<id>` | redirigé vers l'envoi de l'écran unique |
| `/videos/<id>` | en file, en fabrication, en échec ou annulée : redirigée ; prête ou archivée : garde la publication, les corrections passent dans l'écran unique |
| `/face-camera-animee` et ses vidéos | inchangé pour l'instant ; les anciennes vidéos restent lisibles et téléchargeables sur `/videos/<id>` |
| `/demo-facecam` (visage et écran filmé) | à part et masqué ; ses vidéos restent lisibles |
| `/ecrire/tournage`, `/lecture` | gardés : ils servent aux autres formats et au prompteur |
| `/retouche-prise` | gardé, hors du menu ; à revoir plus tard |
| `/aide-chat` | gardé : aide du chat des AUTRES formats, dit en une phrase sur la page |
| « Mon monteur » (Réglages) | gardé pour l'instant |
| `/bibliotheque/animations` | gardé, sans lien avec la face caméra |
| rappel « Envoi en pause » (accueil) | gardé ; mène à l'écran unique par la redirection |
| fiche `/formats/facecam` | gardée ; son bouton de création est redirigé |
| `notificationFacecam` | aucun code ne l'appelle ; les vraies notifications mènent à `/videos/<id>`, donc au bon endroit |
| format par défaut des idées (`services/idees.ts`) | pris par son rang dans la liste des formats actifs ; à nommer avant de masquer un format |
