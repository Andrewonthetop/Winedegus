# Reprendre le projet avec une autre IA

## A. Message à coller au début d'une nouvelle conversation

> Je travaille sur un **musée du vin en 3D** jouable dans le navigateur (Three.js 0.170, modules ES, sans bundler), avec des modèles générés par des **scripts Blender 5.3** et des sons et voix générés avec **ElevenLabs**. Le projet est dans le dossier que je te donne. Lis d'abord **`README.md`**, puis **`REPRENDRE_AVEC_UNE_IA.md`** (architecture, conventions, pièges). Tout le contenu (salles, portes, vins, verres, arômes, prix, notes) est dans **`data/bouteilles.json`**. Avant de modifier, respecte les conventions décrites (pool de lumières à nombre constant, matériaux « riches » seulement pour la vitrine examinée, serveur sans cache). Pour tester sans souris capturée, ouvre `http://localhost:8800/?debug` et utilise `window.__musee` (voir section F). Réponds-moi en français. Voici ce que je veux faire maintenant : …

---

## B. Architecture en bref

- **Page** : `index.html` contient l'importmap Three.js (CDN jsdelivr 0.170.0), le CSS de toute l'interface et les éléments DOM (`#menu`, `#info`, `#notes`, `#aromes`, `#dialog`, `#shop`, `#intro`, `#toast`, `#hint`, `#vignette`, `#ivre`…). Elle charge `js/main.js`.
- **État partagé** : objet `G` dans `js/core.js` (`G.DATA`, `G.rooms`, `G.stations`, `G.colliders`, `G.portals`, `G.parent`, `G.ui`, `G.busy`, `G.active`, `G.dirty`…).
- **`G.ui`** vaut `null` (visite, souris capturée), `'intro'`, `'inspect'` (dégustation), `'dialog'` ou `'shop'`. Quand la souris est libérée et que `G.ui` est `null`, le menu pause s'affiche.
- **Boucle** : `frame(dt)` dans `main.js`. Elle ne redessine pas quand le jeu est en pause, sauf si `G.dirty` est vrai.
- **`G.parent`** : groupe dans lequel `put()` / `addBox()` ajoutent les objets. Chaque salle a son groupe (`room.group`), qu'on masque quand elle n'est pas visible.

### Repères et conventions
- Unités en **mètres**, Y vers le haut. Salles définies par `cx, cz, w, d` dans le JSON ; une salle va de `x0 = cx - w/2` à `x1`, et de `z0` à `z1`.
- Portes : `{"a","b","axe":"x"|"z","x","z"}`. `axe:"x"` veut dire mur perpendiculaire à X (porte sur un mur est/ouest).
- Murs : chaque salle construit **son propre demi-mur** de 0,15 m (`T`), extrudé avec des encoches de portes en arc (`wallShape`). Côtés : `N` = `z0` (fond), `S` = `z1`, `W` = `x0`, `E` = `x1`.
- Voûte : berceau selon X, naissance `SPRING = 3,8 m`, flèche `0,12 × d`.
- Personnages : ils regardent vers **+Z dans Three.js**, soit **−Y dans Blender**.
- Bouteilles : origine au fond de la bouteille, axe Y. Le vin dans la bouteille est coupé par un plan (`s.plane`, `renderer.localClippingEnabled`).

---

## C. Fichiers JS

| Fichier | Rôle | Points clés |
|---|---|---|
| `core.js` | renderer, scène, `MAT`, `roomMaterials(r)`, `canvasTex`, `mbox` (boîte à UV en mètres), `mergeStatic` (fusion par matériau), tweens `anim/moveTo`, sons synthétisés `SND.*`, `playSample` | `renderer.shadowMap.autoUpdate = false` ; `MAX_DPR = 1.5` |
| `monde.js` | `buildRoom`, `furnishWalls` (modules étagère / losanges / cave / boutique), `furnishRoom` (niche, comptoir, hall, boutique), `initLights`/`assignLights`, `buildPortals`/`visibleRooms`, `roomAt` | **pool de 6 lumières ponctuelles et 4 spots avec ombres**, toujours en même nombre (pas de recompilation des shaders) ; culling par portails avec rectangle écran rétréci de porte en porte |
| `degustation.js` | `buildStation`, `setRich`, `enterInspect/exitInspect`, `openBottle/pourGlass/smell/taste/resetAll`, `updateInspect`, `hooks` | matériaux « riches » (transmission) **seulement** pour la vitrine active ; `hooks.onTaste` sert pour l'ivresse |
| `liquide.js` | `createLiquid`, `updateLiquid`, `setLiquidRich`, `liquidEvent('pour'/'swirl'/'reset')`, `liquidPourAt` | volume = tour du bol coupé par un plan monde ; disque de surface orienté dans le monde (matrice manuelle) |
| `pnj.js` | `buildNavGrid` (cellules de 25 cm, obstacles = `G.colliders` + rayon 0,38 m), `findPath` (A\* 8 directions + lissage en ligne droite), classe `Sommelier`, `openGuideDialog`, `openInfoDialog`, `destinationFor`, `arrivalLine` | `say(texte, durée, idVoix)` joue la voix et affiche le sous-titre en bulle |
| `boutique.js` | `priceMaterials`, `initShop`, `nearShop`, `openShop`, `cave()` | achat fictif, `localStorage` |
| `intro.js` | `playIntro` (6 plans `SHOTS`), musique, whoosh, `startAmbiance` | chaque plan dure au moins le temps de la phrase du narrateur |
| `ivresse.js` | `ivresse.glass()`, `ivresse.update()` | tangage appliqué à la caméra **juste pour le rendu**, puis annulé |
| `voix.js` | `parle(id, {pos})`, `texte(id)`, `duree(id)` | une seule réplique à la fois par personnage (`qui` dans `voix.json`) |

---

## D. Données (`data/bouteilles.json`)

- `salles[]` : `id, type ('accueil'|'degustation'|'boutique'), cx, cz, w, d, titre, nom, sous, mosaique[couleurs], sol ('bois'|'bois_fonce'|'pierre'), voute, mur, lumiere`.
- `portes[]` : voir plus haut.
- `familles{}` : famille d'arôme → couleur (pastilles et volutes).
- `verres{type}` : `outer[[r,y]]`, `inner[[r,y]]` (du bord vers le fond) et `remplissage`. Ce sont les mêmes profils pour Blender et pour le liquide en JS.
- `bouteilles[]` : `id, salle, forme, verre, nom, millesime, appellation, type, bulles?, verreCouleur, verreDensite, lodCouleur, vin, vinVerre, capsule, capsuleMetal, etiquette{fond, encre, accent, rouge, embleme, police, haut, bas, degre}, notes{robe, nez, bouche, accords, service}, prix, aromes[[nom, famille]]`.

### Ajouter un vin
1. Ajouter une entrée dans `bouteilles` (une salle de dégustation contient **4 vins au maximum** ; positions des socles : `cx + [-6, -2, 2, 6]`).
2. Lancer `python blender/etiquettes.py`, puis `construire_bouteilles.py` (ou `reconstruire_modeles.bat`).
3. Facultatif : une voix `vin_<id>` (ajouter le mp3 dans `models/voix/` et le texte dans `voix.json`). Sans elle, Olivier affiche un texte de secours.

### Ajouter une salle
Ajouter la salle et une porte dans le JSON. Les murs, portes, pilastres, casiers, lumières, portails et la navigation du PNJ s'adaptent tout seuls. Pour une salle de dégustation, il faut aussi lui attribuer des vins (`salle`), et éventuellement ajouter un plan dans `intro.js`.

---

## E. Pipelines Blender

```
python blender\etiquettes.py                      -> blender/textures/*.png + models/etiquettes/*.jpg
blender -b --factory-startup -P blender\construire_bouteilles.py [-- --no-render]
blender -b --factory-startup -P blender\construire_pnj.py [-- --apercu]
blender -b --factory-startup -P blender\construire_olivier.py [-- --apercu]
```
(Blender : `%LOCALAPPDATA%\Programs\Blender\blender-5.3.0-windows-x64\blender.exe`. Tout est dans `reconstruire_modeles.bat`.)

- **`construire_bouteilles.py`** : tour du profil lissé (Catmull-Rom centripète, dans `formes.py`), verre épaissi par Solidify, vin décalé à mi-paroi, capsule en deux pièces (`Capsule` et `Capsule_Haut`), `Bouchon`, `Etiquette` cylindrique. Version légère `_lod` (14 segments, sans texture : JS réutilise celle de la bouteille détaillée). Textures exportées en JPEG.
- **Noms des maillages importants pour le JS** : `Verre`, `Vin`, `Capsule_Haut`, `Bouchon`, `Etiquette` ; matériaux `Verre_Bouteille`, `Verre_LOD`, `Vin`, `Etiquette`, `Capsule_Metal`.
- **`construire_pnj.py`** : prend `sommelier_source.glb` (statique), ajoute un squelette (Racine, Bassin, Buste, Cuisse/Tibia G-D) et des actions NLA **« Marche »** et **« Repos »** (noms attendus par `pnj.js`).
- **`construire_olivier.py`** : détoure `planche.webp` (face, profil, dos sur fond gris), sculpte un volume de voxels de 6 mm (intersection face × profil, sections en super-ellipse, cas particuliers pour épaules, bras, mains et chaussures), puis remaillage, lissage et allègement. La texture est projetée depuis les 4 vues, puis cuite dans Cycles (EMIT). Squelette avec bras et tête, mêmes actions « Marche » / « Repos ».

---

## F. Tester sans souris (important pour une IA)

Ouvrir `http://localhost:8800/?debug`. L'objet `window.__musee` expose :
- `run(secondes)` : avance la simulation par pas de 1/30 s (renvoie une promesse). C'est indispensable quand l'onglet est caché, car le navigateur ralentit alors l'affichage à environ 1 image/s.
- `pause(true|false)` : gèle la boucle normale.
- `inspect(i)` : ouvre la vitrine numéro i sans capturer la souris.
- `openBottle()`, `pourGlass()`, `smell()`, `taste()`, `resetAll()` : renvoient des promesses. **Il faut appeler `run()` pendant qu'on les attend.**
- `guide`, `accueil`, `npcs`, `talkToGuide()`, `callGuide()`, `interact()`, `findPath()`, `destinationFor()`, `collide(p)`, `ivresse`, `renderer`, `scene`, `camera`, `controls`, `G`.
- Pour simuler la visite : `controls.isLocked = true`, puis cacher `#menu`.
- Pour mesurer : `renderer.render(scene, camera); gl.finish()` dans une boucle, puis `renderer.info.render`.

---

## G. Pièges déjà rencontrés (à ne pas refaire)

1. **Cache navigateur** : toujours servir avec `serveur.py` (en-têtes `no-store`). `python -m http.server` laisse le navigateur afficher d'anciennes versions.
2. **Transmission (verre physique)** : elle est très coûteuse. Elle est réservée à la bouteille et au verre examinés (`setRich`). Un objet transmissif ne voit pas les autres objets transmissifs : le vin réfractif est donc visible à travers un cristal **transparent** à effet de Fresnel (`crystalShow`), pas à travers un cristal transmissif.
3. **Nombre de lumières et d'ombres** : il doit rester constant, sinon tous les shaders se recompilent et le jeu saccade. On déplace les lumières du pool au lieu d'en ajouter.
4. **Détourage d'image sur fond gris** : la veste noire éclairée n'est qu'environ 0,05 plus sombre que le fond. Il faut un seuil d'environ 0,028 sur une luminance lissée, et exclure l'ombre au sol.
5. **Profils lissés** : utiliser le Catmull-Rom **centripète** (l'uniforme fait des boucles et des bourrelets), et ne pas appeler `recalc_face_normals` sur une surface de révolution ouverte.
6. **Ordre des sons et voix** : les navigateurs exigent un clic ou une touche avant de jouer du son. La musique démarre donc avec la présentation, après le clic sur « Entrer ».
7. **Pointer lock** : il ne fonctionne qu'après un vrai geste de l'utilisateur. Dans les tests, les erreurs `WrongDocumentError` sont normales.
8. **Densité de pixels qui change en cours de session** : `resize` remet à jour `setPixelRatio`.

---

## H. ElevenLabs (pour régénérer ou ajouter des voix)

- Flow : « Musée du Vin – bruitages ivresse » (id `TD1s7fKwQnznDaO5OuxU`).
- Modèles : voix `eleven_v4`, bruitages `eleven_text_to_sound_v3`, musique `eleven_music_v2_5`.
- Voix :

| Personnage | Voix | `voice_id` |
|---|---|---|
| Narrateur | Micha | `qc5bFdt925ro3yydUrYD` |
| Olivier | Gabriel | `gNwgBBbO9mTi42tP7rsU` |
| Camille | Paula | `r77acJhQ7tAysM3mQTBA` |
| Lucas | Antoine | `n24Kl6ZWrQlkVB6peOGu` |

- Coût : environ 1 crédit par caractère pour une voix, environ 17 par bruitage, environ 900 pour 45 s de musique. **Environ 3 765 crédits déjà utilisés.**
- Après génération, télécharger le mp3 dans `models/voix/<id>.mp3` et ajouter `{ "qui": …, "texte": … }` dans `data/voix.json`.

---

## I. Idées pour la suite

- Remplacer Lucas et Camille par de vrais modèles (même méthode que pour Olivier, avec une planche de vues).
- Faire couler le vin dans la bouteille quand on la penche (plan de coupe horizontal dans le monde).
- Copier Three.js en local pour jouer hors ligne.
- Ajouter une mini-carte, une sauvegarde de la progression (vins goûtés), un « carnet de dégustation ».
- Faire visiter à Olivier tout le musée (visite guidée automatique, d'un vin à l'autre).
