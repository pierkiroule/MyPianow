# MyPianow — Piano à commande vocale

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

## Voix locale
L'API SpeechRecognition n'est utilisée que si le navigateur confirme le mode local. Le modèle fr-FR peut nécessiter un téléchargement initial. Aucun repli vers un service de reconnaissance distant.
Commandes : reverb, delay, glitch (bascule), reverb forte, delay doux, glitch maximum, stop delay, naturel.
Le MIDI ouvre une fenêtre relative : dernière attaque sous le seuil de vélocité ou délai écoulé depuis celle-ci. Au démarrage de la parole, l'état de cette fenêtre est mémorisé pour valider le résultat. Il ne s'agit pas d'un filtre d'annulation acoustique. Les valeurs initiales 35 et 180 ms sont à calibrer sur le piano réel.

## Points à valider sur matériel
- Support fr-FR hors ligne sur Android et reconnaissance pendant la résonance du piano.
- Latence USB MIDI, sortie audio vers les enceintes du Clavinova, qualité de la synthèse.
- Réglages de seuil, commandes courtes, détections accidentelles, export et superpositions longues.
- La reconnaissance vocale emploie le microphone système par défaut. La sélection de ce micro et la séparation acoustique ne sont pas implémentées.
- L'ancien studio est disponible avec ?legacy=1. Cette branche ne remplace pas la branche précédente.
