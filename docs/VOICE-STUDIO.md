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

## Voix locale personnalisée (Android et desktop)
Le moteur intégré n'utilise plus SpeechRecognition ni de service distant. Il ne nécessite aucun téléchargement de modèle. Il extrait localement des caractéristiques spectrales et compare leur évolution temporelle aux exemples appris. Les caractéristiques (et non les enregistrements audio) sont conservées dans le navigateur.
1. Dans les connexions, choisir le microphone du téléphone si plusieurs entrées sont disponibles.
2. Activer la voix. Dans le calme, prononcer chaque commande demandée trois fois, en suivant les confirmations : reverb, delay, glitch, naturel. Ne pas jouer pendant l'apprentissage.
3. Jouer et prononcer les mots dans les respirations musicales. Les trois effets basculent ; naturel les coupe. Les intensités restent ajustables manuellement.
4. Si nécessaire, couper le micro, puis choisir « Réapprendre ma voix » dans les connexions.
La fenêtre MIDI relative reste réglable. Le micro ne rejoint jamais la sortie audio et est coupé quand la page est masquée. Le système est expérimental : bruit musical, qualité du micro et latence doivent être évalués sur le matériel réel. Les filtres système ne garantissent pas la séparation de la voix et du piano.

## Points à valider sur matériel
- Fiabilité des quatre mots appris sur Android, pendant la résonance du piano, et mesure de la latence réelle.
- Latence USB MIDI, sortie audio vers les enceintes du Clavinova, qualité de la synthèse.
- Réglages de seuil, commandes courtes, détections accidentelles, export et superpositions longues.
- Le microphone peut être sélectionné quand Android le permet. L'annulation spécifique du piano n'est pas implémentée.
- L'ancien studio est disponible avec ?legacy=1. Cette branche ne remplace pas la branche précédente.
