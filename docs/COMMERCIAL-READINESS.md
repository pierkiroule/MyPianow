# Pianow •° — Version candidate commerciale (PWA)

## Promesse
Enregistrer une improvisation au vrai son du piano, piloter les effets au pied, ajouter des percussions, corriger la performance et exporter. Quatre vues seulement : Jouer, Rythme, Retoucher, Créations. Les réglages restent dans Configuration.

## Connexion et sauvegardes
- Chrome/Edge sur ordinateur, Chrome Android : cibles prioritaires. Les périphériques doivent être exposés par le système ET par le navigateur. Les émulations Playwright ne remplacent pas un test physique.
- Audio et MIDI sont indépendants. Si le piano n'offre pas USB Audio, utiliser une interface audio compatible avec sa sortie ligne/casque, en plus du MIDI. Un clavier maître sans moteur sonore n'est pas encore pris en charge comme instrument autonome.
- Choisir une entrée explicite. Aucun basculement automatique vers le microphone intégré. Ne pas confondre MIDI et audio.
- Retour MIDI optionnel : Local Control OFF sur l'instrument, désactiver son retour audio vers USB si disponible. Réserver la pédale apprise aux FX ; elle perd son rôle musical pendant ce mode. Contrôler le canal et le timbre natifs. Pour éviter le double son, préférer un casque sur la sortie traitée. Ne jamais activer le retour audio si la boucle n'est pas maîtrisée.
- L'enregistrement stéréo traité est sauvegardé par blocs en IndexedDB. Journal MIDI/FX/percussions périodique, récupération partielle après interruption. Une fermeture brutale peut perdre les dernières secondes. Une partition partielle n'est pas déclarée intégralement reproductible.
- Les retouches ne modifient pas l'audio original. Le rendu rejoue le MIDI vers le piano et génère une nouvelle prise. Le timbre, les paramètres internes du piano et la latence peuvent modifier le résultat ; le réglage de compensation est manuel.
- Limite de 3 min (standard) ou 10 min (étendue). Rendu limité par une réserve de fin de prise de 2,5 s. Préflight de quota. WAV24, MP3 stéréo 320 kbps à 32/44,1/48 kHz, fichier projet .pianow contenant PCM float32, original/draft, automation et kit. Les autres fréquences sont exportables en WAV.
- Exporter les projets .pianow régulièrement vers un stockage externe. Une PWA installée ne garantit pas la persistance des données ; IndexedDB dépend de l'origine HTTPS. Les URL de preview distinctes ne partagent pas leurs prises. Utiliser une URL stable en production. La fonction de protection locale dépend des décisions du navigateur.

## Gate de livraison — aucun paiement avant validation
| Essai | Critère d'acceptation | État |
| --- | --- | --- |
| Compilation, tests unitaires, tests navigateurs | CI verte sur le commit livré | Vérifier le commit courant |
| Yamaha CLP-825 + Android physique | Audio/MIDI simultanés, 10 min sans décrochage, pas de retour en boucle, notes et pédales correctes | À tester |
| Roland/Kawai/Casio + ordinateur et Android | Une interface USB Audio et un instrument MIDI + interface externe réellement testés | À tester |
| Rendu MIDI | Comparer original et rendu, vérifier sustain, double son, décalage audio/percussions, réverbe de fin | À tester physiquement |
| Installation hors ligne | Charger, installer, quitter, passer hors ligne, rouvrir, enregistrer/exporter | À tester sur appareil |
| Reprise de données | Fermer brutalement pendant capture, réouvrir, exporter les blocs récupérés, transférer projet sur un autre navigateur | Test logiciel + essai matériel |
| Audio | Vérifier niveaux d'entrée, absence de clipping, latence ressentie, fréquence d'échantillonnage, sortie casque et USB | À tester |
| Commercial | URL de production stable, page compatibilité honnête, conditions/mentions/confidentialité/support/remboursement, audit des licences tierces et droit de distribution, parcours de paiement/licence testé | Non livré |

Les commandes de paiement et de licence commerciale ne font pas partie de cette candidate. Le prix de lancement doit être décidé après les essais matériels. Ne pas présenter « universel » comme une certification de compatibilité tous pianos.

## Tests
`npm ci`, `npm test`, `npm run build`, `npm run test:browser`.
Voir `tests/browser` et les tests de `src/voice`. Les sources des workers MP3 et notices tierces sont publiées par le build dans `/licenses/`. Les modes historiques restent accessibles par les paramètres d'URL existants.
