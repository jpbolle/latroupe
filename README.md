# La troupe – jeu de calcul mental

Jeu de course en 3D pour entraîner l'estimation et la comparaison d'opérations
(5e-6e primaire). L'élève guide une troupe de chevaliers, choisit à chaque série
la porte la plus avantageuse, affronte des troupes ennemies et prend le château.

Site statique : aucun compte, aucune installation, aucune donnée collectée,
aucun service externe.

## Essayer sur son ordinateur

Le jeu doit être servi par un petit serveur web (ouvrir `index.html` par un
double-clic ne suffit pas, les navigateurs bloquent alors les modules).

```
python3 -m http.server 8080
```

(à lancer dans le dossier du jeu)

Puis ouvrir http://localhost:8080 dans le navigateur.

## Essayer sur son téléphone

1. L'ordinateur et le téléphone sont sur le même réseau wifi.
2. Lancer le serveur comme ci-dessus.
3. Trouver l'adresse de l'ordinateur sur le réseau (par exemple `192.168.1.23`) :
   `ipconfig` sous Windows, Réglages › Wifi sous macOS, `hostname -I` sous Linux.
4. Sur le téléphone, ouvrir `http://192.168.1.23:8080`.

Sur un réseau d'école qui isole les appareils, cette méthode ne fonctionne pas :
le plus simple est alors de mettre le jeu en ligne (ci-dessous).

## Mettre en ligne

Tout le contenu de ce dépôt se dépose tel quel.

- **GitHub Pages** : dans le dépôt, Settings › Pages › « Deploy from a branch »,
  choisir la branche `main` et le dossier `/ (root)`. Le jeu est alors à l'adresse
  `https://jpbolle.github.io/latroupe/`.
- **Hostinger (ou tout autre hébergeur)** : avec le gestionnaire de fichiers ou
  en FTP, copier les fichiers dans un dossier de `public_html`, par exemple
  `public_html/la-troupe`. Le jeu est alors à l'adresse
  `https://<votre-domaine>/la-troupe/`.

Le dossier `tests/` et le fichier `package.json` ne servent qu'aux tests : ils
peuvent être laissés ou retirés.

## Réglages du professeur

Menu › « Réglages du professeur » : opérations, tables, plage des additions et
soustractions, effectif de départ, nombre de portes, vitesse, nombre de séries,
et les compétences supplémentaires (ordres de grandeur, décimaux, fractions,
pourcentages).

Les réglages sont mémorisés sur l'appareil. Pour les donner aux élèves :

- le **code** (9 caractères, par exemple `RSE-HTN-SVS`) : l'élève touche
  « J'ai un code » dans le menu ;
- ou le **lien** (`https://jpbolle.github.io/latroupe/?code=RSE-HTN-SVS`), à envoyer ou à afficher.

## Commandes

- Téléphone et tablette : glisser le doigt, ou toucher à gauche / à droite.
- Clavier : flèches ← → (ou Q / D), P ou Échap pour la pause.
- Souris : cliquer-glisser, ou cliquer à gauche / à droite.

## Règles d'équilibrage

- Une seule meilleure porte par série, jamais d'égalité ; les résultats sont
  toujours des entiers positifs et les divisions tombent juste.
- L'ennemi vaut entre 60 % (début) et 85 % (fin) de l'effectif obtenu avec la
  meilleure porte de la série.
- L'ennemi est calculé à partir de l'effectif réel du joueur au moment de la
  série : après une vie perdue, la série reste donc toujours gagnable.
- Combat gagné : la troupe perd autant de soldats que l'ennemi en comptait
  (le héros reste toujours debout : l'effectif ne descend jamais sous 1).

## Tests automatiques

```
node --test
```

(Node.js 18 ou plus récent ; aucune dépendance à installer.)

## Organisation

```
index.html          page unique
css/style.css       mise en forme
js/generateur.js    portes et équilibrage (logique pure)
js/partie.js        déroulement : effectif, vies, combats, bilan
js/reglages.js      réglages, mémorisation, code de partage
js/scene.js         rendu 3D (Three.js)
js/audio.js         sons et musique synthétisés
js/jeu.js           commandes, interface, boucle de jeu
lib/                Three.js (copie locale)
tests/              tests du générateur et de l'équilibrage
CREDITS.md          crédits et licences
```
