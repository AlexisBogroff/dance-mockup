# Dance mockup — prototype cliquable (maquette, pas une app)

Prototype v6 d'une app de danse, construit sur le référentiel de parcours d'OPT-1167 : le prof se rend disponible pour des retours (et peut vendre un cours, premières leçons gratuites), l'élève se filme et demande un retour, avec ou sans cours. Prix et durées affichés : des exemples.
Les personnes sont réelles (Mike, Frédérico, Alexis, Steven) mais tout ce qui se passe à l'écran est inventé ; Nora et les autres élèves sont fictifs. Rien n'est enregistré.

Photos : Mike et Alexis (avatars, et le slide tiré d'une vidéo d'Alexis), fournies par Alexis pour ce prototype. Autres vidéos : « Leap », Gabriel Sanchez, Unsplash, CC0 (https://commons.wikimedia.org/wiki/File:Leap_(Unsplash).jpg), recadrée et teintée.

OptimalFlow, ticket OPT-1117.

## Les outils des coachs (Eoki Tools), publics

À côté du prototype, deux pages que les coachs ouvrent sans compte, tout se passant dans leur navigateur :
- `pov/` : **Analyse POV** (OPT-1604), commenter sa propre vidéo face caméra.
- `absurde/` : **Absurde** (OPT-1700, 08/12), pour la série d'Alexis (l'« expert » très sérieux qui analyse un animal).
  **Depuis OPT-1724 (08/12), plus de demande d'élève** (`DEMANDE = false` dans `absurde.js`) : la vidéo, cachée jusqu'à
  l'enregistrement, apparaît seule et Alexis choisit lui-même le sport qu'elle lui évoque ; plus de « Miniature ».
  **Sa vidéo d'abord** (même ticket) : l'accueil ouvre la pellicule (« Ta vidéo ») ; la banque Pexels, « pas drôle », n'est
  plus qu'un second bouton, sans chargement d'office. Une personne filmée ou l'auteur du film donne son « oui » écrit.
  La banque ne contient plus que des **animaux qui essaient de faire quelque chose** (32 vidéos, 1 à 15 Mo) ; `ajouter-videos.py`
  refuse une autre famille et le contrôle le vérifie.
  **Recommencer la prise** (même ticket, Analyse POV et Absurde) : en pleine prise (bouton rouge en haut, touche R), la prise
  est jetée et le décompte repart, vidéo au début ; sur l'écran de fin, « Recommencer la prise (même vidéo) ».
  Pas une copie : `absurde/` renvoie sur `pov/?absurde=1`, et `absurde/absurde.js` ajoute la vidéo tirée au hasard
  dans `absurde/videos.json` (Pexels, jamais une vidéo marquée faite), une demande d'« élève » et un prénom tirés de
  `absurde/questions.js` en évitant les derniers sortis, la carte (style des posts d’@eoki.app, thème clair ou foncé tiré au hasard ; prénoms tirés selon leur fréquence, occidentaux surtout) qui s’affiche au démarrage de
  l'enregistrement et disparaît à la lecture, « Miniature » (la carte seule en PNG, pour la couverture du Reel) et « Vidéo faite » à la fin (mémoire de l’appareil), ou « Annuler : elle reviendra plus tard » (OPT-1724 : l'enregistrement est oublié, la vidéo reste dans la banque, retour à l'accueil d'Absurde). Ajouter des vidéos :
  `python3 -I absurde/ajouter-videos.py lignes.txt` (chaque fichier vérifié). Contrôle :
  `PLAYWRIGHT_CORE=… node absurde/controle.mjs [capture.png]`.
  **OPT-1728 (09/12), l'interface de l'app, le masque, les ratés** (Alexis, d'après Victor) :
  - **Interface de l'app** (`commun/interface-app.js`, bouton téléphone en haut à droite) : la vidéo enregistrée montre
    le plein écran de l'app (`feedback`, `components/Player.tsx` et `globals.css`) : barre d'outils de verre (poignée,
    stylo, micro, caméscope, bulle, couleur, annuler), croix, ✓ (bleu dès qu'un trait est posé), barre du temps et un
    point jaune à chaque instant où il dessine ; traits à la couleur et l'épaisseur de l'app. Marges du Reel : 59 pt en
    haut, 120 pt en bas (sous le texte d'Instagram). Allumée d'office dans Absurde. Si l'app change, on change ce fichier.
  - **Masque** (`commun/masque.js`, bouton masque : flou, pixels, aucun) : la tête du coach floutée dans sa caméra,
    trouvée dans le téléphone par MediaPipe Face Detector (Apache 2.0, jsDelivr, version figée). Tant que la tête
    n'est pas trouvée, toute la caméra est floutée. Allumé d'office dans Absurde.
  - **Les ratés** (premier bouton d'Absurde) : extraits YouTube de 3-4 s coupés sur le Mac par
    `outils/extraits/extraire.py` (Paperclip) et servis à ses seuls appareils par `https://hub.eoki.app/extraits/`
    (Tailscale) ; jamais dans ce dépôt public.
  Contrôle : `absurde/controle.mjs` (avec `VISAGE=<vidéo .y4m>` pour le suivi d'un vrai visage).
- **Sous-titres traduits** (OPT-1724, 08/12) : sur un appareil `?mac=1`, Montage propose « Sous-titres en English » ;
  les phrases dites (`phrasesDe`, `commun/sous-titres.js`) partent au Mac (`POST /traduire`, Claude Sonnet), chaque
  phrase traduite garde le temps de la phrase dite et se corrige à la main. Contrôle : partie 2c de
  `montage/controle-voix.mjs`. Absurde : la miniature s'écrit après la prise (question, prénom, thème).
- `montage/` : **Montage** (OPT-1645), v4 du 06/12 : il part de l'analyse brute du coach (Analyse POV, bouton « En faire
  un Reel », ou une vidéo choisie) et choisit ses **temps forts** pour une durée visée (20, 30 ou 45 s, ou tout) : ses
  phrases notées (ce qu'il dit en dessinant, juste après le mouvement, en peu de mots ; hésitations et salutations
  écartées), chacune gardée avec les secondes de danse qui la précèdent. Il coche ou décoche, corrige ses mots (les
  sous-titres), garde un blanc d'un toucher, et sort un Reel MP4 avec le son nettoyé, la légende et la ligne de bio.
  Ni titre ajouté ni carte de fin (Alexis, 06/12 : le Reel part sur son propre compte). Il ne rédige ni ne dessine
  aucune analyse à la place du coach (Alexis). Contrôles : `node --test montage/decoupe.test.mjs` (découpe, temps
  forts, frise, sous-titres) et `PLAYWRIGHT_CORE=… node montage/controle.mjs <sortie>` (Chrome, fichier choisi puis
  POV → Montage de bout en bout).
  **v5 du 08/12 (OPT-1722), la transcription** : sur l'appareil d'Alexis (activé une fois par `?mac=1`, les cartes du
  hub), sa voix est écoutée **par son Mac**, toute entière, en pleine précision (service `outils/voix` de Paperclip,
  `https://hub.eoki.app/voix/`, Tailscale) ; Mac injoignable, le téléphone reprend. Chaque phrase montre ses mots un
  par un : un toucher fait entendre le mot (la vidéo repart juste avant) et ouvre sa case ; un mot vidé disparaît ;
  les mots douteux pour la machine sont soulignés. Chaque correction apprend ses mots au Mac (« Tes mots à bien
  entendre ») et **se refait toute seule aux écoutes suivantes**, avec le mot d'avant comme contexte (« tirage d'eau »
  → « tirage dos », pas tous les « d'eau ») : « Mes corrections retenues », ✕ pour en oublier une. Contrôle :
  `PLAYWRIGHT_CORE=… node montage/controle-voix.mjs <analyse.mp4> [adresse du service]`.
- `commun/` : ce que les outils partagent. `passage.js` passe un fichier d'un outil à l'autre dans le navigateur
  (POV → Montage : l'enregistrement, son journal et le micro seul), `son.js` trouve la parole, coupe les blancs,
  nettoie la voix et cale le micro seul sur l'analyse, `temps-forts.js` coupe ses mots en phrases, les note et choisit
  les temps forts, `frise.js` est **la frise du temps de tous les outils** (garder le doigt immobile la zoome sur 8 s,
  au dixième près), `sous-titres.js` (et son worker `transcrire.worker.js` : Whisper large-v3-turbo sur la carte
  graphique, ≈ 560 Mo une fois, sinon Whisper small, ≈ 250 Mo ; tout dans le téléphone) écrit la voix en sous-titres
  minutés. `eoki-tools.js` porte les polices, le découpage en lignes et **la règle commune** : pas de titre ajouté ni
  de carte de fin, l'appel va dans la légende et la bio.
  `vendor/mediabunny.min.mjs` (1.66.3, MPL-2.0, licence à côté) fabrique les MP4 dans le navigateur.
