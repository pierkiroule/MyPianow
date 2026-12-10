# Pianow — Studio mains libres

## Démarrage
Ouvrir le studio en HTTPS (ou localhost), puis la roue dentée. Autoriser USB MIDI et choisir le port d'entrée. Sélectionner une sortie audio USB si le navigateur l'expose, sinon configurer la sortie au niveau du système. Activer l'audio avant de jouer.

## Jeu et composition
Le moteur interne synthétise le piano à partir du MIDI. Il ne reproduit pas les échantillons du Clavinova. Pour ne pas entendre deux pianos, vérifier la configuration Local Control du Yamaha et sa capacité à recevoir le retour audio. Aucun signal micro n'est connecté à la sortie.

- Reverb : espace.
- Delay : écho à la croche, au tempo du projet.
- Glitch : répétition du dernier fragment de double croche, par ligne à retard avec maintien.
- Ajouter une piste vide pour enregistrer par-dessus les précédentes, toutes alignées à zéro. Dupliquer, régler le volume ou rendre une piste muette. Pas de bouclage automatique dans cette version.
- Projet JSON : sauvegarde exportable, pas encore de réimport. Sauvegarde automatique locale dans le navigateur.
- WAV 24 bits : rendu stéréo hors ligne à 44,1 kHz avec quatre secondes de queue. Le même moteur traite les notes et automations en direct et hors ligne. Aucune parole n'est enregistrée.

## Module 1 — Commande vocale
Dans la roue dentée, l'atelier vocal permet de définir jusqu'à 12 mots ou sons. Chaque mot possède jusqu'à huit actions : Reverb, Delay, Glitch, remise à zéro, enregistrement, lecture, arrêt, nouvelle piste ou superposition. Les effets sont appliqués ensemble puis les actions de transport dans leur ordre.
Pour chaque mot : trois captures sans piano, puis cinq en jouant. Suivre le signal visuel et prononcer une seule fois par capture. Enregistrer aussi cinq exemples de piano seul pour aider le rejet. Les commandes sont désactivées tant que l'atelier est ouvert. Fermer les paramètres pour jouer.
Aucun modèle externe ni service de transcription. Le moteur compare des caractéristiques spectrales locales par alignement temporel (DTW). Les exemples sont conservés sans PCM dans le navigateur. Les anciens exemples v1 ne sont pas repris : réentraînement nécessaire. La segmentation reste expérimentale et s'appuie sur les respirations MIDI et acoustiques ; le jeu continu fort peut empêcher une détection.

## Points à valider sur matériel
- Fiabilité des quatre mots appris sur Android, pendant la résonance du piano, et mesure de la latence réelle.
- Latence USB MIDI, sortie audio vers les enceintes du Clavinova, qualité de la synthèse.
- Réglages de seuil, commandes courtes, détections accidentelles, export et superpositions longues.
- Le microphone peut être sélectionné quand Android le permet. L'annulation spécifique du piano n'est pas implémentée.
- L'ancien studio est disponible avec ?legacy=1. Cette branche ne remplace pas la branche précédente.
