# Le camping à MJ

Site personnel en français canadien : Noël du campeur, anniversaire, montage HyperFrames, cadeaux, sudokus, dames et jasette partagée.

## Décision actuelle

Cloudflare remplace GitHub Pages à la demande de Yan. Application native Void (Better Auth, Drizzle/D1, courriels et WebSockets/Durable Objects), compilation Vite+ et publication avec `cf`. Le domaine est `camping.christmas`; les DNS sont hébergés chez Cloudflare, le registraire reste Namecheap.

Deux comptes seulement : MJ et Yan. L’inscription publique est désactivée. Les mots de passe sont choisis par liens temporaires; aucun mot de passe ou certificat-cadeau échangeable n’est dans le dépôt.

Décision de Yan du 3 décembre 2026 (remplace la jasette à deux du commit `4d0c594`) : une seule conversation commune MJ + Yan + Et-IA-nne, dans une bulle flottante. Le personnage IA répond uniquement à `@Et-IA-nne`, `@etienne` ou `@étienne`; les réponses et messages partagent le même historique Durable Object. Lecture vocale facultative par synthèse du navigateur, sans clonage de la voix réelle. Les dix derniers messages sont transmis au modèle uniquement lors d’une mention.

Cloudflare AI Gateway `mj-christmas` sert les appels natifs `void/ai`. Pour les sudokus supplémentaires, le modèle choisit un titre, un encouragement et une permutation des chiffres; `sudoku-gen` construit la grille et `sudoku-dlx` en vérifie la solution unique. Les grilles originales et toutes les progressions restent conservées. Les deux fonctions IA ont des limites séparées par utilisateur; aucun secret côté client.

## Rendez-vous privés

Seuls les comptes vérifiés de Marie-Jade et de Yan peuvent consulter le calendrier et s’inviter. Les liens dans l’en-tête, sur l’accueil et dans les textos pointent toujours vers [/rendez-vous](https://camping.christmas/rendez-vous), qui affiche « Suspendu jusqu’à nouvel ordre » et une vidéo en boucle.

Le calendrier privé des deux personnes se trouve à [/rdv](https://camping.christmas/rdv). Après connexion, la page affiche le rendez-vous en cours ou la prochaine proposition avec la date, la durée, le mot et les réponses privées. Un sélecteur permet de passer aux autres rendez-vous. Dès le début, la consultation reste possible en lecture seule jusqu’à la fin. Sans rendez-vous, le calendrier s’ouvre directement. Choisis une date, puis une durée et une heure de début, coche les deux engagements, réponds à la question « Faut-il prévoir l’utilisation d’un condom? », ajoute un mot au besoin et envoie l’invitation. L’autre compte est toujours le destinataire.

Le serveur associe chaque compte à un numéro canadien fixe. Le formulaire ne permet de choisir ni l’expéditeur ni le destinataire. Connaître un numéro ou recevoir un lien transféré ne donne aucun accès. Les anciens liens privés exigent toujours la session du compte auquel ils sont destinés.

### Vidéo privée

Sur `/rendez-vous`, la connexion précède le chargement de la vidéo. Le serveur vérifie le compte pour le fichier et chaque événement. La vidéo n’est pas un fichier public. Le [journal des lectures](/logs?view=video), réservé à Yan, indique le compte, le début de lecture et le moment où la durée de la vidéo a été lue au premier plan. Le démarrage est automatique et ne prouve pas que la personne a regardé l’écran.

Une ouverture produit au plus une entrée dans `suspension_plays`. La première lecture du compte de Marie-Jade déclenche une seule tentative de texto à Yan si les textos sont activés. Les boucles et les rechargements ne renvoient pas cet avis. Conserver la première ligne de Marie-Jade pour éviter de réarmer cet avis.

### États du rendez-vous

```mermaid
stateDiagram-v2
    state "Réponse de la personne invitée" as Invite
    state "Réponse de l’hôte" as Hote
    state "Confirmé et définitif" as Definitif
    [*] --> Invite : Invitation envoyée
    Invite --> Hote : Autre plage proposée
    Hote --> Invite : Autre plage proposée
    Invite --> Definitif : Acceptation
    Hote --> Definitif : Acceptation
    Definitif --> [*] : Début du rendez-vous
```

### Règles de réservation

- Les départs sont proposés à chaque heure pile, 24 h sur 24, tous les jours, sur 60 jours, heure du Québec. Les durées vont de 4 à 72 h par blocs de 4 h. Les heures sont comptées en temps écoulé, même au changement d’heure.
- Une réservation occupe toute sa durée pour les deux comptes. Deux rendez-vous peuvent se suivre sans pause. La nouvelle proposition peut modifier la durée et doit déplacer le début. Les anciennes réservations gardent leurs 30 minutes jusqu’à un déplacement.
- Chaque personne retrouve ses invitations dans son calendrier après connexion. Seule la personne qui reçoit une proposition peut l’accepter. Décliner exige une nouvelle plage libre. La réservation change en une seule écriture D1. Si la nouvelle plage est prise, la précédente reste réservée.
- Le rappel facultatif part 12 h avant, uniquement si cette échéance est encore à venir. Une nouvelle proposition déplace le rappel.
- La personne qui reçoit la proposition coche les deux engagements et répond à la question du condom. Les deux réponses apparaissent alors côte à côte avec le détail du rendez-vous. « Oui » confirme définitivement la plage. « Non » ouvre le calendrier pour proposer une autre heure. Les choix restent dans le formulaire de cette invitation pendant la recherche. Une autre invitation ou une nouvelle réservation commence avec un formulaire vierge. Les réponses sont possibles jusqu’au début du rendez-vous. Les nouvelles plages doivent commencer dans plus de quatre heures.
- Au retour sur l’onglet du calendrier, la page se recharge si le fichier JavaScript de production a changé. Une ancienne page ou un récapitulatif dont la durée ou la réponse ne correspond plus à la proposition ne peut pas confirmer le rendez-vous.
- Avant de proposer ou de confirmer une plage, chacun s’engage à ne pas poser de questions sur la vie personnelle de l’autre et à ne pas dévoiler de détails sur la sienne. Les deux cases sont obligatoires. Le serveur vérifie les engagements sans les conserver.
- La question du condom est distincte. Les deux réponses permettent de confirmer. Chacun répond avant d’envoyer sa proposition ou de confirmer. Une nouvelle heure exige deux nouvelles réponses. Seuls les deux comptes vérifiés voient les réponses dans leur calendrier ou via leur lien privé. Les textos ne les contiennent jamais.
- Dès la confirmation, les deux calendriers sont bloqués pour la durée convenue et personne ne peut déplacer le rendez-vous. Les rendez-vous déjà confirmés restent définitifs. L’avis final est envoyé dans les quatre heures précédant le début.
- La tâche `crons/booking-reminders.ts` vérifie les avis toutes les cinq minutes. En cas d’échec de la confirmation finale, elle reprend l’envoi seulement pour le destinataire concerné. Elle supprime les réservations 24 h après la fin.

### Profils et avis

Dans **Mon compte → Mon profil de rendez-vous**, Marie-Jade et Yan choisissent le nom et la photo visibles par l’autre personne. Seuls les quatre derniers chiffres de son propre numéro sont affichés. Les textos sont activés par défaut pour les deux rôles et peuvent être désactivés dans le profil. En production, lorsque Telnyx est configuré, « M’envoyer un texto d’essai » envoie un vrai texto au numéro du compte sans créer de rendez-vous.

Les invitations, changements d’heure, confirmations et rappels sont envoyés uniquement par texto, en français. Aucun courriel ne part, même en cas d’échec. Si la personne invitée a désactivé les textos ou si l’envoi de son invitation échoue, la plage est libérée. Un échec ultérieur ne modifie pas le rendez-vous. Telnyx traite les réponses STOP.

### Journal des textos

Le volet [Rendez-vous](https://camping.christmas/logs?view=bookings) affiche les confirmations et les changements d’heure soumis par les participants vérifiés. Il indique le compte, l’heure de soumission, la plage du rendez-vous et le résultat du traitement. Il ne contient ni brouillon, ni réponse aux questions, ni lien privé. Les entrées sont supprimées après 10 jours.

Le compte vérifié de Yan ouvre [le journal des textos](https://camping.christmas/logs) depuis **Mon compte**. Le serveur vérifie le compte à chaque consultation et interdit la mise en cache. Les textos demandant une réponse renvoient au calendrier authentifié sans inclure de jeton.

- **Livraison** consulte les [rapports de Telnyx](https://developers.telnyx.com/api-reference/detail-records/search-detail-records) pour les SMS sortants du numéro du camping vers MJ et Yan sur 1, 7 ou 30 jours. « Actualiser » relit les données. Les [détails du message](https://developers.telnyx.com/api-reference/messages/retrieve-a-message) sont accessibles pendant 10 jours si Telnyx les fournit.
- **Envois** affiche les réponses initiales de l’API, les erreurs et les tentatives sans réponse enregistrées depuis le déploiement. Une acceptation ne garantit pas la livraison. La table D1 `sms_receipts` conserve ces reçus 10 jours, puis la tâche planifiée les supprime. Les numéros sont masqués et les champs sensibles retirés avant enregistrement.
- En développement, **Livraison** affiche les simulations locales. Aucun appel de consultation ne part vers Telnyx.

### Mise en service

- Appliquer les migrations D1 avant de publier. Configurer les secrets `OWNER_EMAIL` et `OWNER_SMS_NUMBER` pour Yan, `MJ_EMAIL` et `MJ_SMS_NUMBER` pour Marie-Jade. Les deux numéros canadiens et les deux courriels doivent être distincts. Une configuration incomplète bloque le calendrier et les avis. Les textos qui demandent une réponse renvoient à `https://camping.christmas/rendez-vous`.
- Fournir `TELNYX_API_KEY` comme secret du Worker. Le numéro dédié par défaut de `TELNYX_FROM_NUMBER` utilise le profil canadien `mj-christmas`. Sans clé, aucune nouvelle invitation ne peut être envoyée en production.
- Avec `vp run dev`, les textos sont interceptés même si une clé Telnyx est configurée. Définir les deux courriels et deux numéros canadiens distincts dans `.env` (par exemple `+15815550123` et `+15145550111`). Dans **Mon compte → Mon profil de rendez-vous**, activer les textos, enregistrer et choisir **Simuler un texto d’essai**.
- Ouvrir `/__dev/sms` sur le serveur local pour voir les avis des deux comptes et leur texte exact. La boîte affiche les quatre derniers chiffres des numéros et conserve en mémoire les 100 derniers textos jusqu’au redémarrage. **Tout effacer** vide la boîte sans toucher aux rendez-vous.
- `vp test tests/bookings.test.ts` utilise SQLite en mémoire et des appels Telnyx simulés. Les tests vérifient qu’aucun courriel de rendez-vous ne part. En développement, Void affiche la commande locale pour déclencher le rappel avec `scheduledTime` en millisecondes.

## Développement

```sh
vp install
vpx void connect --platform cloudflare
vpx void prepare
vp run dev
```

Déclarer `OWNER_EMAIL` et `MJ_EMAIL` dans le fichier local `.env`. La connexion Cloudflare active le binding Workers AI distant : les essais IA locaux utilisent le vrai modèle et le quota du compte. Void intercepte les courriels en développement dans sa boîte locale; il n’envoie pas de courriels réels.

```sh
vp check
vp test
vp run build
cf deploy --prebuilt --mode production --dry-run
cf deploy --prebuilt --mode production
```

`void.config.ts` est la source de configuration native. Void produit le format Cloudflare Build Output dans `.cloudflare/output/v1`, que `cf` publie directement. Ne pas ajouter un second runtime Cloudflare à Vite.

## Données et publication

Générer les migrations avec `vpx void db generate`, examiner les fichiers `db/migrations`, puis les appliquer avec `cf d1 migrations apply` sur la base configurée avant publication. Conserver `void.lock.json` et l’ordre des migrations Durable Objects.

Les secrets de production sont fournis par `cf`, jamais dans le dépôt. `ACCOUNT_SETUP_TOKEN` est temporaire : retirer ce secret après la création des deux comptes et l’envoi de leurs liens de configuration. Les courriels utilisent `cadeaux@camping.christmas`.

La demande de restaurant envoie une date souhaitée à Yan. Il s’occupe de réserver et de payer. Le formulaire et le serveur vérifient que l’heure est à venir au Québec et que la date est dans les deux prochaines années. Si l’envoi reste incertain, réessayer dans le même formulaire sans le modifier conserve la référence de la demande et évite un deuxième courriel. La confirmation d’envoi ne réserve pas la table. Le certificat original La Revanche reste privé.

Chaque sudoku garde les 100 derniers coups en mémoire jusqu’au rechargement ou à la déconnexion. Dans la grille, Ctrl ou ⌘ avec Z annule un coup. Ajouter Maj le rétablit. Les boutons « Annuler » et « Rétablir » font la même chose. Effacer les réponses demande confirmation et s’annule en un seul coup. Les réponses restent sauvegardées indépendamment de cet historique.

Les originaux `photo-mj/` sont ignorés; `public/photos` contient les sélections optimisées sans métadonnées EXIF. L’écran de connexion protège les fonctions privées, pas l’accès direct aux photos publiques.

Les vérifications GitHub s’exécutent sur `main`. La publication Cloudflare est effectuée avec `cf` depuis le poste authentifié; les commits sont conventionnels, directement sur `main`, conformément à la demande de Yan.

## Personnage et animations

Et-IA-nne est un personnage IA fictif inspiré de contenus publics, jamais une représentation officielle. Sources de style et faits : [son profil](https://linktr.ee/etienne.nadeauu), [ses publications de cuisine](https://etiennenadeau.gronda.com/), [sa présentation professionnelle](https://asginfluence.com/etiennenadeau). Le contexte conservateur est dans `server/chef-context.ts`.

Les avatars cartoon disponibles utilisent deux poses générées par l’outil intégré imagegen, enregistrées dans `public/animations/etienne-bonjour.png` et `etienne-degustation.png` (versions WebP pour le site). Prompts : cartoon éditorial reconnaissable d’après une capture publique, casquette noire, t-shirt gris et tablier rayé, fond transparent; pose 1 sourire et pouce levé, pose 2 geste de dégustation et pain doré. La découpe `mj-flying.png` préserve MJ, ses vêtements, les ailes néon et l’auréole en retirant le fond. L’ancien envol HyperFrames/GSAP est remplacé par un mini-jeu natif Canvas pour les 27 ans de MJ, le 3 décembre : attraper 27 bougies avec les flèches, les boutons ou le doigt, sans limite de temps. Tente réaliste générée par imagegen, pause et reprise, meilleure série de la partie.

La réplique vidéo vient du [pain doré public](https://www.facebook.com/reel/1665157101760038/), 56,4 secondes jusqu’à la fin : lecteur Facebook officiel chargé au clic, vraie voix originale. Elle reste distincte de la voix de synthèse du personnage. La lecture dépend des autorisations et disponibilités Facebook. À la demande de Yan, la légende pendant la lecture et le lien externe sous le lecteur sont retirés.

Le cadeau La Revanche reprend le [logo horizontal officiel](https://larevanche.ca/assets/themes/larevanche/img/la-revanche-blanc-horiz.svg), le jaune `#FFCD00`, le noir et le crème du [site du marchand](https://larevanche.ca/). Les modalités du certificat restent inchangées.

Décisions de Yan du 3 décembre 2026 (après `bce4cf8`) : Comic Sans sur toute l’interface et les animations (remplace la demande Times New Roman du commit `6037e23`); nom affiché « Et-IA-nne » y compris l’historique; ton de jasette québécoise plus bref, sans clonage vocal. La note technique sous la jasette est retirée. Le montage joue à 2× (21 secondes) avec une progression exprimée en temps de lecture, et ses photos diffèrent de celles du haut de page.

Six des douze photos affichées après connexion reçoivent désormais un photobomb photographique (`etienne-photo.webp`), détouré avec imagegen depuis le [portrait public ASG](https://images.squarespace-cdn.com/content/v1/5da77963a8dca01c7fd63dac/dc7837aa-8fb4-44cb-926c-b8ff9016bf9f/Etienne%2BNadeau.jpeg). L’avatar de jasette reste cartoon. L’accueil avant connexion rassemble Baby Boy, la photo « Le party continue » et un [second portrait ASG distinct](https://images.squarespace-cdn.com/content/v1/5da77963a8dca01c7fd63dac/846d9c78-0f77-49cb-aac5-7792f90a109b/Etienne%2BNadeau2.jpeg) (`etienne-accueil.webp`). Ce sont des montages ludiques, pas des photos de rencontres réelles.

Retouches du 3 décembre : retrait du bloc anniversaire autonome et de son lecteur Spotify; dédicace « De la part du baby-poverty-boy 😢 » dans le cadeau La Revanche.
Le curseur sur ordinateur est un petit sapin aux yeux rigolos (`public/goofy-cursor.svg`); les champs de texte conservent le curseur de saisie.

Baby Boy a un cadre romantique animé dans l’album (cœurs flottants, halo rose et pause). Deux variantes imagegen conservent les originaux : `bord-de-leau-claim.webp` ajoute CLAIM et une pioche près des jeans; `invite-soir-melancolie.webp` transforme la soirée devant le dépanneur en scène pluvieuse et mélancolique. Elles sont utilisées dans l’album et le montage.

Derniers choix de Yan, 3 décembre (après `5ed0f0a`) : radio Spotify unique dans l’en-tête; dames dans une bulle native Popover en bas à gauche, sans changer la partie partagée; retrait du titre au-dessus du champ de jasette; Entrée envoie, Maj+Entrée conserve un saut de ligne. Le bouton global « Calmer les animations » est retiré et les animations décoratives restent actives selon sa demande. Les lecteurs et le jeu gardent leurs commandes de pause.

La variante `soleil-geante.webp` accentue la taille de MJ avec une perspective de géante; Étienne reste une surimpression dans la vignette et l’album. La balade à vélo combine un fond de rue nettoyé et quatre poses IA transparentes en boucle (`mj-bike-frames.webp`), avec pédalage et léger mouvement d’approche. Les originaux restent conservés.

La voix du chat reste une synthèse système, avec choix et essai des voix françaises disponibles, préférence fr-CA Eddy si proposée, choix mémorisé localement. Le navigateur ne fournit pas de genre fiable pour chaque voix : aucune garantie de voix masculine québécoise sur tous les appareils. La piste du montage est distincte : vrais extraits d’Étienne à vitesse normale (1×), pendant que l’animation reste à 2×. Pause, retour au début, déplacement et coupure du son sont synchronisés.

Sources de la piste `public/audio/etienne-original-montage.mp3` (12,66 s, phrases entières, normalisation du volume et pauses de 180 ms, aucun clonage ni phrase générée) :

- [Vlog public](https://www.facebook.com/reel/1646939813578364/), 0–7,04 s : introduction et préparation du départ dans le bois.
- [Tatin de betteraves](https://www.facebook.com/reel/2087050375269014/), 7,15–9,31 s : taille des betteraves.
- [Sauce bordelaise](https://www.facebook.com/reel/1461535352224531/), 44,98–46,53 s : la « demi-heure ».
- [Pain doré](https://www.facebook.com/reel/1665157101760038/), 56,4 s à la fin : appréciation finale. Le juron original est conservé.

Décision suivante de Yan (après `25150ab`) : retrait de toute la section « L’album du camping / Notre petit best of ». Le lien « Les souvenirs » mène au montage; les photos restent accessibles depuis le collage d’accueil et la navigation de l’album. Le portrait fourni par Yan rejoint l’accueil connecté : un clic affiche « Bonne fête Marie! » et joue le fichier `bonne-fete-marie.mp3`, synthétisé avec la voix système Eddy fr-CA (pas la voix réelle de la personne). Le portrait rebondit pendant la lecture et le bouton permet de réécouter.

Le bouton rouge « Écouter sa phrase » joue désormais directement le court extrait audio original du pain doré (`etienne-bon-manger.mp3`, même extrait final que le montage), au premier clic, sans attendre le lecteur Facebook. Le portrait reste affiché, avec pause, reprise depuis le début et boucle native. Cette décision remplace le lecteur Facebook à deux clics décrit plus haut.

Dernières décisions de Yan (après `3695dd3`) : le portrait devient un conseiller boomer IA fictif. Chaque clic demande un nouveau conseil court et humoristique en français québécois à Workers AI, avec sujet tournant, historique des douze dernières réponses et rejet des répétitions. Accès réservé à MJ/Yan, dix demandes par minute par personne. Lecture système strictement fr-CA, préférence Eddy, débit posé; si aucune voix canadienne n’est installée, le texte et une indication restent disponibles, sans basculer vers une voix anglaise. La voix n’est pas celle de la personne photographiée. Réécoute et arrêt disponibles.

La radio unique de l’en-tête devient [Fréquence 3+ Xmas](https://www.frequence3.com/les-radios-frequence-3/xmas/), flux AAC public officiel `https://stream.frequence3.net/frequence3plus-19.aac`, lecture continue gratuite sans compte. Spotify et ses aperçus sont retirés. Le bouton « Faire jouer la magie », le bouton de pause des cœurs et tout le bloc « Les détails du certificat-cadeau » sont retirés; les cœurs restent animés. Les commandes de voix du chat sont désormais au-dessus des messages; lecture activée par défaut et préférence conservée localement.

Le jeu est une seule partie à cadence constante : victoire à 27 bougies attrapées, défaite à la 38e bougie échappée. Correction explicite de Yan après `2f8644f` : supprimer les trois vagues et le chronomètre/record; le temps ne compte pas. Deux cartes illustrées et deux jauges montrent directement les conditions de victoire et de défaite. Les bougies dérivent et accélèrent en tombant. Un losange doré marque le point de passage à la hauteur de l’auréole. Il faut y être au bon moment. MJ vole à la même vitesse au clavier et au toucher. Les bougies arrivent toutes les demi-secondes, sans jamais viser deux fois de suite le même couloir. Mieux vaut parfois en laisser passer une pour se placer pour la suivante.

La piste originale d’Étienne dure maintenant 20,9 s pour accompagner les 21 s du montage. Les 12,659 premières secondes sont conservées; quatre phrases entières sont ajoutées, à vitesse originale : pain doré 0–1,56 s, sauce bordelaise 6,12–7,72 s, tatin 11,80–13,96 s, pain doré 19,42–21,94 s (mêmes liens sources ci-dessus). Aucun mot nouveau ni clonage vocal.
Les deux lignes « Nourriture et boissons · Accès-jeux en sus / Sous-total minimum de 60 $ » sont aussi retirées de la carte, à la demande de Yan. La suppression de l’affichage ne modifie pas le certificat original.
Le filtre vocal final ne conserve que les variantes masculines fr-CA connues Eddy, Reed et Rocko, représentées par 🧢, 🎙️ et 🤘 sans noms visibles; Grandpa, les voix féminines et les variantes françaises de France sont exclus. Ce filtre reste celui de la jasette; le conseiller boomer utilise maintenant la voix Cloudflare décrite ci-dessous.

Décision de Yan du 3 décembre 2026, après `2f8644f` : le portrait boomer passe de la synthèse du navigateur à une voix masculine paternelle produite par `google/gemini-3.1-flash-tts`, voix Orus, via `ai.run` de `void/ai` et le Gateway `mj-christmas`. Les consignes demandent un accent québécois, un ton chaleureux et taquin et des pauses naturelles. Référence : [modèle Cloudflare](https://developers.cloudflare.com/ai/models/google/gemini-3.1-flash-tts/). Le guide [Cloudflare Voice](https://developers.cloudflare.com/agents/voice/) transmis par Yan concerne les conversations micro/WebSocket; ce portrait reste une interaction au clic, sans microphone. Stack Void + Vite+ conservée.

Le texte s’affiche avant la synthèse. `/api/boomer-voice` exige le compte autorisé, une réplique de 10 à 400 caractères, la même origine et limite les synthèses à dix par minute par compte. La réponse PCM mono 24 kHz est emballée en WAV avec `wavefile`, puis lue par Web Audio, débloqué directement au clic. Réécouter réutilise l’audio décodé sans nouvel appel; Arrêter, changement d’onglet et déconnexion interrompent la lecture. En cas d’erreur, le conseil reste et Réécouter relance la synthèse. Aucun retour automatique à la voix système; la ligne « Personnage IA · voix de synthèse fr-CA » est retirée à la demande explicite de Yan. L’accent et le naturel sont dirigés par le modèle, sans clonage de la personne photographiée.

Le portrait anime aussi sa bouche à partir du volume réellement lu : `AnalyserNode` pilote une déformation légère et localisée des lèvres et de la mâchoire dans un Canvas superposé à la photo originale. Le visage revient au sourire pendant les silences, à la fin, à l’arrêt et à la déconnexion. C’est une animation réactive au son, pas une synchronisation phonétique ou une vidéo générée.

### Notifications des dames et de la jasette (4 décembre 2026)

Les deux bulles affichent maintenant l’activité reçue par les WebSockets Void existants :
compteur de messages non lus dans la jasette et badge « À toi! », « Revanche » ou « Fin »
aux dames. Le titre de l’onglet affiche le total. Ouvrir le panneau (et lire le bas de la
conversation) efface le badge. Les curseurs de lecture sont propres au compte, conservés
sur cet appareil et synchronisés entre onglets. Le premier historique n’émet pas d’alerte;
les messages propres et les répétitions de reconnexion ne créent pas de doublons.

Décision mise à jour : à la demande de Yan, les alertes doivent aussi arriver lorsque
le site est fermé. Cette exigence remplace la première version « site ouvert » livrée
dans `9bd85cc`. On suit [les files d’attente Void](https://void.cloud/guide/queues) et
[Web Push documenté par Cloudflare](https://developers.cloudflare.com/agents/agent-class/communication-channels/webhooks/push-notifications/).

« Activer les alertes » demande la permission uniquement au clic, inscrit le navigateur
avec PushManager/VAPID et conserve son abonnement dans D1, lié au compte et à sa session.
`queues/mj-christmas-push.ts` livre les notifications via la bibliothèque `web-push` (chiffrement et
signature VAPID) et le fetch natif du Worker. Les clés `VAPID_PUBLIC_KEY` et
`VAPID_PRIVATE_KEY` sont des secrets Cloudflare, jamais inscrits au dépôt. La migration
`20261204143509_legal_slyde.sql` crée uniquement la table des abonnements.

Les messages enregistrés (y compris Et-IA-nne) et les changements acceptés aux dames
produisent les alertes. Pas d’envoi à l’auteur, pas d’alerte sur un historique, une sync
ou un coup refusé. Le destinataire et la session encore valide sont vérifiés à l’envoi;
une déconnexion/révocation bloque donc aussi les tâches déjà en attente. Les abonnements
expirés (404/410) sont retirés. La file réessaie les échecs cinq fois et abandonne les
alertes de plus de cinq minutes. Un échec de mise en file est journalisé et ne fait pas
échouer un message ou coup déjà sauvegardé. Il n’y a pas de garantie de réception si
le navigateur, le système ou le service push refuse la livraison.

Le service worker affiche une alerte générique, sans le texte privé du message, et son
clic ouvre la bonne bulle. Il ne met aucune page en cache. Les notifications d’un même
canal se remplacent; les WebSockets gèrent seulement les badges pour éviter un double
envoi. « Tester les alertes » envoie un test à cet appareil dix secondes plus tard;
on peut fermer l’onglet pendant ce délai. Le test utilise le canal de la bulle ouverte
(jasette ou dames), sans publier de message ni jouer de coup. Le Worker active explicitement
`fetch_redirect_error`, requis avec sa date de compatibilité pour refuser les redirections
lors de l’envoi signé. Les diagnostics de livraison masquent les URL et les clés.
« Désactiver » retire l’abonnement côté serveur
et navigateur. Sur iPhone/iPad, ouvrir le site depuis son icône ajoutée à l’écran d’accueil.
Les badges restent disponibles sans permission.

La jasette garde sa zone d’envoi accessible sur mobile, range les voix dans un volet repliable,
conserve la position de lecture lors des reconnexions et se ferme lorsqu’on ouvre les dames.
Les envois, coups et notifications de vérification utilisent des événements simulés en navigateur,
sans ajouter de messages ni déplacer de pions dans la vraie partie.

### Vérifications sur mobile

- Dans WebKit et Chromium, recharger l’accueil à 320, 375 et 430 pixels de large. Le montage doit jouer sans avertissement `ResizeObserver`, sans défilement horizontal et sans masquer la connexion.
- Une fois connecté, tourner le téléphone avec la jasette ouverte. Le clavier doit rester fermé jusqu’à ce qu’on touche le champ. Avec le clavier ouvert, vérifier que le champ, « Envoyer » et la croix restent accessibles, même en paysage.
- Dans une longue conversation, vérifier la rotation au dernier message, puis en lisant plus haut. Le dernier message doit rester visible dans le premier cas. Dans le second, la jasette doit conserver la position de lecture.
- Afficher les deux badges en même temps sur un petit écran. Vérifier que chaque bulle reste accessible, puis essayer la navigation dans les photos, le formulaire du restaurant et les commandes du sudoku.
