# Avis

Code source visible, aucun droit d'utilisation accordé sans accord écrit d'Axion-IA.

Les polices Inter et Montserrat (ainsi que les polices embarquées dans `studio-rendu/compositions/commune/polices/`) sont sous licence OFL, sauf une : Permanent Marker est sous licence Apache 2.0 (texte dans le même dossier).
Les sons et les visuels de cette version sont synthétiques.

Les polices Manrope et JetBrains Mono sont également sous licence OFL (textes copiés dans `studio-rendu/compositions/commune/polices/`).

Remotion, qui sert à produire les vidéos, est utilisé sous sa licence propre (gratuite pour une personne seule ou une entreprise d'au plus 3 personnes ; licence entreprise au-delà). Constat daté du 16/11/2026 : une seule personne travaille sur les vidéos. Licence à relire en ligne : remotion.dev/license.

## Modèles livrés dans l'image de l'aligneur

| Modèle | Rôle | Licence |
|---|---|---|
| Whisper `small` (OpenAI, converti pour faster-whisper) | mise en texte | MIT |
| Silero VAD (livré avec faster-whisper) | repérage des silences | MIT |
| MediaPipe, modèles de visage et de mains | visage et mains | Apache 2.0 |
| DeepFilterNet 3 | débruitage du son | MIT ou Apache 2.0 |
| `VOXPOPULI_ASR_BASE_10K_FR` (torchaudio) | calage des mots | CC BY-NC 4.0 (pas d'usage commercial), retrait prévu |
