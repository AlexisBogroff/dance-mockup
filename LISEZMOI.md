# Dance mockup — prototype cliquable (maquette, pas une app)

Prototype v6 d'une app de danse, construit sur le référentiel de parcours d'OPT-1167 : le prof se rend disponible pour des retours (et peut vendre un cours, premières leçons gratuites), l'élève se filme et demande un retour, avec ou sans cours. Prix et durées affichés : des exemples.
Les personnes sont réelles (Mike, Frédérico, Alexis, Steven) mais tout ce qui se passe à l'écran est inventé ; Nora et les autres élèves sont fictifs. Rien n'est enregistré.

Photos : Mike et Alexis (avatars, et le slide tiré d'une vidéo d'Alexis), fournies par Alexis pour ce prototype. Autres vidéos : « Leap », Gabriel Sanchez, Unsplash, CC0 (https://commons.wikimedia.org/wiki/File:Leap_(Unsplash).jpg), recadrée et teintée.

OptimalFlow, ticket OPT-1117.

## Les outils des coachs (Eoki Tools), publics

À côté du prototype, deux pages que les coachs ouvrent sans compte, tout se passant dans leur navigateur :
- `pov/` : **Analyse POV** (OPT-1604), commenter sa propre vidéo face caméra.
- `montage/` : **Montage** (OPT-1645), v2 du 05/12 : il part de l'analyse brute du coach (Analyse POV, bouton « En faire
  un Reel », ou une vidéo choisie), coupe les blancs, lui laisse choisir ses moments, nettoie sa voix, pose son titre
  et la carte de fin, et sort un Reel MP4 avec le son, la légende et la ligne de bio. Il ne rédige ni ne dessine
  aucune analyse à la place du coach (Alexis). Contrôles : `node --test montage/decoupe.test.mjs` (la découpe) et
  `PLAYWRIGHT_CORE=… node montage/controle.mjs <sortie>` (Chrome, fichier choisi puis POV → Montage de bout en bout).
- `commun/` : ce que les outils partagent. `passage.js` passe un fichier d'un outil à l'autre dans le navigateur
  (POV → Montage), `son.js` trouve la parole, coupe les blancs et nettoie la voix. `eoki-tools.js` porte **la carte de fin commune** (« Envoie-moi ta vidéo »,
  le visage du coach, son Instagram, la petite bulle Eoki) : un nouvel outil l'importe au lieu de la redessiner.
  `vendor/mediabunny.min.mjs` (1.66.3, MPL-2.0, licence à côté) fabrique les MP4 dans le navigateur.
