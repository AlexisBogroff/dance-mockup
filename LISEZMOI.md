# Dance mockup — prototype cliquable (maquette, pas une app)

Prototype v6 d'une app de danse, construit sur le référentiel de parcours d'OPT-1167 : le prof se rend disponible pour des retours (et peut vendre un cours, premières leçons gratuites), l'élève se filme et demande un retour, avec ou sans cours. Prix et durées affichés : des exemples.
Les personnes sont réelles (Mike, Frédérico, Alexis, Steven) mais tout ce qui se passe à l'écran est inventé ; Nora et les autres élèves sont fictifs. Rien n'est enregistré.

Photos : Mike et Alexis (avatars, et le slide tiré d'une vidéo d'Alexis), fournies par Alexis pour ce prototype. Autres vidéos : « Leap », Gabriel Sanchez, Unsplash, CC0 (https://commons.wikimedia.org/wiki/File:Leap_(Unsplash).jpg), recadrée et teintée.

OptimalFlow, ticket OPT-1117.

## Les outils des coachs (Eoki Tools), publics

À côté du prototype, deux pages que les coachs ouvrent sans compte, tout se passant dans leur navigateur :
- `pov/` : **Analyse POV** (OPT-1604), commenter sa propre vidéo face caméra.
- `montage/` : **Montage** (OPT-1645), v3 du 06/12 : il part de l'analyse brute du coach (Analyse POV, bouton « En faire
  un Reel », ou une vidéo choisie), coupe les blancs (un blanc se garde d'un toucher sur la frise, ou « Garder ce
  blanc » juste après le saut), lui laisse choisir ses moments, nettoie sa voix, écrit ses mots en sous-titres
  (qu'il relit et corrige), et sort un Reel MP4 avec le son, la légende et la ligne de bio. Ni titre ajouté ni carte
  de fin (Alexis, 06/12 : le Reel part sur son propre compte). Il ne rédige ni ne dessine aucune analyse à la place
  du coach (Alexis). Contrôles : `node --test montage/decoupe.test.mjs` (découpe, blancs gardés, sous-titres) et
  `PLAYWRIGHT_CORE=… node montage/controle.mjs <sortie>` (Chrome, fichier choisi puis POV → Montage de bout en bout).
- `commun/` : ce que les outils partagent. `passage.js` passe un fichier d'un outil à l'autre dans le navigateur
  (POV → Montage), `son.js` trouve la parole, coupe les blancs et nettoie la voix, `sous-titres.js` (et son worker
  `transcrire.worker.js`, Whisper base dans le téléphone par transformers.js, ≈ 80 Mo une fois) écrit la voix en
  sous-titres minutés. `eoki-tools.js` porte les polices, le découpage en lignes et **la règle commune** : pas de
  titre ajouté ni de carte de fin, l'appel va dans la légende et la bio.
  `vendor/mediabunny.min.mjs` (1.66.3, MPL-2.0, licence à côté) fabrique les MP4 dans le navigateur.
