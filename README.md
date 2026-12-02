# Musée du Vin 3D

Un musée du vin en 3D qu'on visite à la première personne dans le navigateur (Three.js). Tous les modèles sont fabriqués par scripts Blender, et les voix, la musique et les bruitages sont générés avec ElevenLabs.

---

## 1. Lancer le musée

1. Double-cliquer sur **`lancer_musee.bat`**. Une fenêtre noire s'ouvre (le serveur), puis le navigateur sur `http://localhost:8800/?v=…`.
2. Laisser la fenêtre noire ouverte pendant la visite. La fermer arrête le musée.
3. **Une connexion internet est nécessaire** : la bibliothèque Three.js (version 0.170.0) est chargée depuis le CDN jsdelivr.

`serveur.py` est un petit serveur Python qui **interdit le cache du navigateur** : sans lui, les mises à jour n'apparaissaient pas. Il ouvre une adresse différente à chaque lancement et prend le port suivant si le 8800 est occupé.

### Commandes

| Touche | Action |
|---|---|
| Z Q S D / flèches | marcher (Maj : courir) |
| Souris | regarder |
| **E** | interagir : déguster (vitrine), parler (personnage), ouvrir la boutique |
| **T** | appeler Olivier, le sommelier |
| Échap | pause |
| Espace / Entrée | passer la présentation |
| En dégustation | glisser la souris : tourner la bouteille · molette : zoom |

---

## 2. Ce que contient le musée

### Plan
```
            [Salle III]  ←porte→  [Salle I]  ←porte→  [Salle II]  ←porte→  [Boutique]
          Champagne, Alsace,     Bordeaux         Bourgogne, Rhône,
               Loire                ↑               Provence
                                 [Accueil]  ← on apparaît ici (entrée vitrée)
```
- **Style** inspiré de la photo de référence : voûtes en berceau éclairées par des corniches lumineuses, nervures, pilastres et arcs de portes en mosaïque, appliques, parquet chaud, casiers en bois (étagères, losanges), caves vitrées éclairées, niche lumineuse au fond de chaque salle, vitrines à amphores.
- **Accueil** : banque d'accueil, panneau « Musée du Vin », plan du musée, deux magnums, portes d'entrée vitrées.

### Les 12 vins (tous fictifs : noms, étiquettes et prix sont inventés)
| Salle | Vins |
|---|---|
| I – Bordeaux | Château des Collines (Pauillac 2018), Château Belair-Lagune (Margaux 2015), Clos des Trois Moulins (Saint-Émilion GC 2016), Château La Brume Dorée (Sauternes 2017) |
| II – Bourgogne, Rhône & Provence | Domaine Varenne-Morel (Gevrey-Chambertin 2019), Domaine des Perrières (Meursault 2020), Mas de la Garrigue (Châteauneuf-du-Pape 2019), Bastide Sainte-Lucie (Côtes de Provence rosé 2023) |
| III – Champagne, Alsace & Loire | Delorme-Vallet Brut et Rosé (Champagne), Domaine Kessler-Hauth (Riesling d'Alsace GC 2021), Domaine de la Grange aux Loups (Sancerre 2022) |

**5 formes de bouteille** modélisées (bordelaise, bourguignonne, champenoise, flûte d'Alsace, provençale) et **4 verres** (Bordeaux, Bourgogne, tulipe, flûte).

### Dégustation (touche E devant une vitrine)
1. **Tourner** la bouteille à la souris, avec de l'inertie.
2. **Ouvrir** : la capsule est découpée, le bouchon gravé sort en tournant (« pop »). Pour le champagne, le bouchon champignon saute.
3. **Servir** : la bouteille se penche, un filet de vin translucide ondule en tombant, des cercles d'ondes partent du point d'impact, et le niveau baisse dans la bouteille.
4. **Sentir** : le vin tourne dans le verre, puis des volutes d'arômes colorées montent vers le nez. Le panneau « Au nez » affiche les arômes par famille.
5. **Goûter** : le verre monte aux lèvres et se vide, puis la note de dégustation s'affiche (robe, nez, bouche, accords, service).
6. **Nouvelle bouteille** : la bouteille entamée s'envole, une bouteille neuve scellée redescend et se pose, et le verre revient propre.

**Vin réaliste** dans le verre examiné :
- réfraction physique teintée selon l'épaisseur traversée (rouge rubis, blancs limpides) ;
- surface qui reste horizontale et ballotte quand le verre bouge ;
- double houle animée ;
- ménisque, larmes sur la paroi, mousse pour le champagne ;
- tache de lumière colorée projetée sur le plateau.

**Ivresse** : 3 verres goûtés en moins d'une minute rendent pompette pendant 30 s. L'image tangue, devient floue avec un voile rouge, la marche dévie, des hoquets se font entendre, et Olivier réagit.

### Personnages
- **Olivier**, le sommelier guide (modèle reconstruit depuis une planche de vues). On lui parle avec E, ou on l'appelle avec T. Il marche jusqu'au vin choisi en contournant les obstacles (recherche de chemin A\*), attend si on traîne, puis présente le vin à voix haute.
- **Lucas** à l'accueil : il salue quand on approche et répond à 4 questions à voix haute.
- **Camille** à la boutique.

### Présentation d'arrivée
Six plans de caméra traversent tout le musée, avec bandes noires et légendes. Une musique de chambre accompagne la voix du narrateur ; elle baisse pendant qu'il parle. Un whoosh marque chaque transition.

### Boutique
Panier, quantités et total. L'achat est **fictif, dans le jeu uniquement** : aucun paiement ni coordonnées bancaires. Les achats sont gardés dans le navigateur (`localStorage`, clé `museeDuVin.cave`), et les bouteilles achetées apparaissent dans la caisse du comptoir.

### Sons (ElevenLabs)
- **Bruitages de dégustation** : verser du vin, verser du champagne, humer, boire.
- **Ivresse** : hoquet, tournis, rire, soupir.
- **Ambiance** : ambiance de cave en fond, transition de la présentation, musique de 45 s.
- **35 répliques vocales** : narrateur, Olivier, Lucas, Camille. Les textes sont dans `data/voix.json`.
- Les petits sons de mécanique (capsule, bouchon, tintement) sont synthétisés en direct dans le navigateur.

---

## 3. Structure des fichiers

```
MUSEE IA/
├─ index.html            interface (menus, panneaux, dialogue, boutique, présentation)
├─ lancer_musee.bat      lance le musée
├─ serveur.py            serveur local sans cache
├─ reconstruire_modeles.bat   régénère tous les modèles 3D (Blender)
├─ README.md             ce résumé
├─ REPRENDRE_AVEC_UNE_IA.md   guide technique pour continuer avec une autre IA
├─ js/
│  ├─ main.js        chargement, construction, entrées clavier/souris, boucle, outils de test (?debug)
│  ├─ core.js        rendu, scène, textures procédurales, matériaux, petites animations, sons synthétisés
│  ├─ monde.js       architecture (salles, voûtes, murs à portes en arc, mosaïque, casiers, caves),
│  │                 éclairage (pool de lumières), portails (n'affiche que les salles visibles)
│  ├─ degustation.js vitrines, ouvrir/servir/sentir/goûter/nouvelle bouteille, panneau d'arômes
│  ├─ liquide.js     vin dans le verre (réfraction, surface, vagues, larmes, caustique, mousse)
│  ├─ pnj.js         personnages, grille de navigation + A*, dialogues
│  ├─ boutique.js    boutique et caisse des achats
│  ├─ intro.js       présentation cinématique, musique, ambiance
│  ├─ ivresse.js     effet d'ivresse
│  └─ voix.js        lecture des répliques vocales
├─ data/
│  ├─ bouteilles.json  TOUT le contenu : salles, portes, familles d'arômes, verres, vins (prix, arômes, notes)
│  └─ voix.json        texte de chaque réplique enregistrée
├─ blender/
│  ├─ formes.py               profils des 5 formes de bouteille
│  ├─ etiquettes.py           étiquettes + bouchons gravés + vignettes boutique (Python + Pillow)
│  ├─ construire_bouteilles.py  12 bouteilles (détaillées + légères) + 4 verres + rendu de la collection
│  ├─ construire_pnj.py       ajoute un squelette et une marche au modèle « sommelier » (Lucas, Camille)
│  ├─ construire_olivier.py   reconstruit Olivier depuis models/pnj/olivier/planche.webp
│  └─ textures/               étiquettes et bouchons générés
└─ models/
   ├─ bouteilles/  <id>.glb (détaillée) et <id>_lod.glb (casiers)
   ├─ verres/      bordeaux, bourgogne, tulipe, flute .glb
   ├─ pnj/         olivier.glb, sommelier.glb (+ source), olivier/planche.webp
   ├─ blend/       fichiers Blender de chaque modèle
   ├─ etiquettes/  vignettes pour la boutique
   ├─ sons/        bruitages et musique
   └─ voix/        répliques vocales
```

---

## 4. Outils nécessaires pour modifier

- **Python avec Pillow** (Anaconda) pour `blender/etiquettes.py`.
- **Blender 5.3** : version portable installée dans `%LOCALAPPDATA%\Programs\Blender\blender-5.3.0-windows-x64\blender.exe`.
- Pour tout régénérer : `reconstruire_modeles.bat`.

---

## 5. Historique de ce qui a été fait

1. Une première bouteille bordelaise réaliste dans Blender, et une salle de musée explorable.
2. Dégustation : rotation, ouverture, service, dégustation, niveau qui baisse.
3. 11 vins de plus, 5 formes de bouteille, 4 verres, 2 nouvelles salles.
4. Corrections et optimisation, environ 5 fois plus rapide (portails, pool de lumières, verre réfractif réservé à la vitrine examinée, modèles allégés, textures JPEG, ombres à la demande, précompilation des shaders).
5. Refonte du décor façon photo de référence, hall d'accueil, présentation animée, « Sentir », boutique, sommelier guide avec recherche de chemin.
6. Ivresse, sons ElevenLabs, musique et narration, voix des personnages.
7. Vin fluide et réfractif, vraie animation « nouvelle bouteille », correction du verre qui traversait la table, Augustin renommé Olivier, Lucas à l'accueil.
8. Nouveau modèle d'Olivier reconstruit à partir d'une planche de vues.

**Crédits ElevenLabs utilisés : environ 3 765.**

---

## 6. Limites connues

- Olivier : de profil et de trois-quarts, le visage est un peu étiré, et les mains n'ont pas de doigts séparés. C'est une reconstruction à partir de quelques vues, pas un scan.
- Lucas et Camille utilisent l'ancien modèle de sommelier, qui tient un verre.
- Le vin à l'intérieur de la bouteille ne coule pas vers le goulot quand on la penche.
- 4 vitrines au maximum par salle de dégustation.
- Three.js est chargé depuis internet : pour jouer hors ligne, il faut le copier en local.
