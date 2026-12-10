# Pianow — Studio mains libres

## Démarrage
Ouvrir le studio en HTTPS (ou localhost), puis la roue dentée. Autoriser USB MIDI et choisir le port d'entrée. Sélectionner une sortie audio USB si le navigateur l'expose, sinon configurer la sortie au niveau du système. Activer l'audio avant de jouer.

## Jeu et composition
Le moteur interne synthétise le piano à partir du MIDI. Il ne reproduit pas les échantillons du Clavinova. Pour ne pas entendre deux pianos, vérifier la configuration Local Control du Yamaha et sa capacité à recevoir le retour audio. Aucun signal micro n'est connecté à la sortie.

- Reverb : espace.
- Delay : écho à la croche, au tempo du projet.
- Glitch : répétition du dernier fragment de double croche, par ligne à retard avec maintien.
- Ajouter une piste vide pour enregistrer par-dessus les précédentes, toutes alignées à zéro. Dupliquer, régler le volume ou rendre une piste muette. Pas de bouclage automatique dans cette version.
- Projet JSON : sauvegarde des pistes MIDI, automations, règles et métadonnées de la bande-son, pas encore de réimport ni de fichier audio incorporé. Sauvegarde automatique locale dans le navigateur.
- WAV 24 bits : rendu stéréo hors ligne à 44,1 kHz avec quatre secondes de queue. Le même moteur traite les notes et automations en direct et hors ligne. Aucun son du microphone de commande n'est enregistré. La bande-son importée peut être incluse ou exclue.

## Commande vocale immédiate
Cliquer sur « Activer la voix », autoriser le microphone et parler en français. Aucune préassignation ni séance d’apprentissage. Commandes : Enregistre, Stop, Superpose, Nouvelle piste, Lis, Reverb, Delay, Glitch, Plus d’espace, Moins d’écho, Coupe le delay, Piano naturel. Le moteur de commandes utilise une grammaire fixe, non un LLM.
La reconnaissance standard du navigateur peut envoyer le signal du microphone à son service et nécessiter Internet. Le microphone ne rejoint jamais le moteur musical ou le WAV. Les pistes, automations et rendus restent locaux. La compatibilité et la latence dépendent du navigateur.
Dans la roue dentée, MIDI, sortie audio USB et réglages FX (intensité par défaut, fade in, fade out). Les durées de transition sont conservées dans les événements FX pour la relecture et le rendu. Le bouton Stop reste un arrêt immédiat du transport. Les outils de scénarios sont facultatifs, repliés par défaut.

## Modules 2 à 4 — Score, MIDI, Sense
Dans la roue dentée, ouvrir Déclencheurs intelligents, choisir le module, créer une règle, puis ajouter les actions souhaitées. Les réglages sont conservés localement. Armer les déclencheurs avant de fermer les paramètres ; ils sont désarmés au prochain chargement pour éviter les déclenchements surprises.
- Score : importer un fichier audio (30 Mo maximum, trois minutes maximum), placer le curseur sur la forme d'onde et ajouter un marqueur. La bande-son est conservée dans IndexedDB. Le volume et l'inclusion dans le WAV sont indépendants. Pendant chaque prise, les marqueurs actifs déclenchent les effets sur la piste jouée selon l'horloge audio. Ils ne sont pas redéclenchés pendant la relecture ou le rendu : les automations réalisées sont enregistrées avec le MIDI. Remplacer la bande-son modifie l'accompagnement du projet, pas les prises existantes.
- MIDI : note exacte, accord exact (ensemble de notes tenues, sans transposition), pédale ou autre contrôleur CC au franchissement de 64. Apprentissage note/accord au clavier dans la configuration. Les messages issus des pistes relues ne déclenchent pas les règles.
- Sense : attaque au-dessus d'un seuil de vélocité, nombre d'attaques par seconde ou respiration sans nouvelle note et avec touches relâchées. Ce sont des mesures MIDI, pas une analyse émotionnelle ni du signal acoustique.
- Actions : effets et opérations non destructives de transport/pistes. Les effets d'un mapping sont appliqués ensemble, puis les actions de transport sont traitées dans leur ordre. Les marqueurs sont volontairement limités aux effets pour éviter une récursion du transport. Un arrêt manuel vide les actions en attente. Un délai de 450 ms protège les règles MIDI/Sense des répétitions. La reconnaissance vocale conserve sa protection propre.
- Le studio demande le maintien de l'écran allumé si le navigateur le permet. L'interruption de la page arrête le transport et le micro. La latence réelle des marqueurs dépend du réveil du planificateur (25 ms nominalement), celle des silences du rafraîchissement MIDI (80 ms nominalement).

## Points à valider sur matériel
- Fiabilité de la reconnaissance standard du navigateur sur Android, pendant la résonance du piano, et mesure de la latence réelle.
- Latence USB MIDI, sortie audio vers les enceintes du Clavinova, qualité de la synthèse.
- Réglages de seuil, commandes courtes, détections accidentelles, export et superpositions longues.
- Le microphone est choisi par le navigateur. L'annulation spécifique du piano n'est pas implémentée.
- L'ancien studio est disponible avec ?legacy=1. Cette branche ne remplace pas la branche précédente.
