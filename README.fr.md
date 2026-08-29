# Carrefour Select

[English](README.md) | Français

Carrefour Select est une extension Chrome Manifest V3 non officielle qui charge progressivement une recherche Carrefour, permet de sélectionner les produits souhaités et copie une synthèse Markdown locale. Elle n’est ni affiliée à Carrefour, ni approuvée ou sponsorisée par Carrefour.

Le projet reste volontairement compact : il utilise l’interface normale de Carrefour, n’a aucune dépendance d’exécution, ne fait aucune requête réseau propre à l’extension et reste inactif tant que l’utilisateur ne le démarre pas explicitement.

## Fonctionnalités

- Charge les lots successifs avec le contrôle public **Produits suivants**.
- Attend une progression réelle du compteur ou de la grille avant de cliquer à nouveau.
- S’arrête sur la fin, une limite finie de temporisation/tentatives, un changement de navigation ou un blocage tel qu’un CAPTCHA.
- Conserve une seule identité logique lorsqu’un même produit apparaît dans plusieurs représentations DOM.
- Ignore les liens de navigation d’avis tels que `?anchor=pdp-customers-reviews` comme cartes et comme différences d’identité.
- Ajoute un contrôle de sélection accessible au clavier par produit unique dans une petite barre en Shadow DOM.
- Propose **Tout charger**, **Tout charger + sélectionner**, **Tout sélectionner**, **Effacer**, **Inverser** et **Copier**.
- Extrait uniquement les informations déjà visibles dans la carte chargée et ne les copie qu’après le clic utilisateur sur **Copier**.

## Pourquoi ce projet existe

Carrefour n’affiche parfois qu’une partie d’une recherche au départ. Carrefour Select remplace les clics manuels répétitifs par une interaction prudente et séquentielle avec le même contrôle public. Il sert à analyser localement la page courante, pas à accéder massivement à une API ni à crawler le site sans surveillance.

## Installation

### Depuis une archive de release

1. Télécharger la dernière archive `carrefour-select-v1.0.1.zip`.
2. La décompresser dans un dossier local.
3. Ouvrir `chrome://extensions` dans Chrome.
4. Activer le **Mode développeur**.
5. Cliquer sur **Charger l’extension non empaquetée**.
6. Sélectionner le dossier décompressé contenant `manifest.json`.
7. Épingler éventuellement Carrefour Select dans la barre d’outils.

L’extension cible uniquement `https://www.carrefour.fr/*`.

### Depuis les sources

Le dépôt n’a aucune dépendance d’exécution à installer. Pour développer, charger directement la racine du dépôt ; pour tester le paquet de release, exécuter `npm run build` puis charger `dist/carrefour-select/`.

## Utilisation

1. Ouvrir une recherche Carrefour, par exemple `https://www.carrefour.fr/s?q=poulet`.
2. Cliquer une fois sur l’icône Carrefour Select. Le badge de l’onglet passe à `ON` et le chargement démarre.
3. Laisser la page ouverte pendant le chargement des lots. La barre affiche le compteur Carrefour et le nombre de produits uniques chargés.
4. Choisir **Tout charger + sélectionner** si tous les produits chargés doivent être sélectionnés automatiquement, ou utiliser les contrôles individuels.
5. Affiner avec **Effacer**, **Inverser** ou les contrôles présents sur les cartes.
6. Cliquer sur **Copier (N)** et coller le Markdown où nécessaire.
7. Cliquer à nouveau sur l’icône Chrome à tout moment pour arrêter immédiatement les futurs chargements. Les sélections existantes sont conservées.

Le premier clic sur l’icône active le chargement automatique. Le second l’arrête. La barre propose les mêmes modes de chargement ainsi que les actions de sélection et de copie lorsqu’une liste est détectée.

Lorsque le nombre brut de cartes Carrefour diffère du nombre de produits logiques, la barre rend la distinction explicite. Par exemple, `229 / 229` résultats chargés, `220 produits uniques` et `9 doublons Carrefour ignorés` signifie que neuf représentations DOM répétées ont été regroupées. Si des cartes sont réellement non détectées, la barre affiche plutôt un avertissement ; elle n’invente jamais de sélections à partir du compteur Carrefour.

## États du badge

| Badge | Signification |
| --- | --- |
| `OFF` | Aucun chargement automatique actif dans cet onglet. |
| `ON` | Le chargement séquentiel est actif. |
| `OK` | Carrefour signale la fin, ou le contrôle suivant a disparu après une progression confirmée. |
| `ERR` | Le chargement a été arrêté par sécurité ; consulter la console de la page. |

L’état est indépendant pour chaque onglet. Une simple visite de Carrefour ne démarre jamais le chargement.

## Identité produit et déduplication

L’extension sépare l’URL de navigation d’un produit et son identité logique.

Pour une URL Carrefour dont le suffixe numérique du produit est fiable, l’identité est `carrefour-product:<id>`. L’ancre connue `anchor=pdp-customers-reviews` est supprimée de l’identité, tandis que les autres paramètres sont conservés car ils peuvent représenter une offre, un vendeur ou une variante. Sans identifiant numérique fiable, l’URL produit canonique est utilisée, puis un identifiant DOM stable et enfin un fallback de contenu.

La détection porte sur les conteneurs de carte, principalement les éléments `article` de la grille `#data-plp_produits`. Un titre, une image, une promotion ou un lien d’avis ne constitue pas une carte à lui seul. Les liens `/p/...` servent seulement à remonter jusqu’à une carte ancêtre. Le lien d’avis reste présent dans le texte visible de la vraie carte, mais ne peut jamais créer une seconde sélection ou une seconde entrée exportée.

Trois protections indépendantes sont appliquées :

1. la détection rejette les nœuds auxiliaires imbriqués ;
2. le gestionnaire de sélection conserve un enregistrement et un contrôle par identité logique ;
3. l’export Markdown applique une dernière déduplication par identité.

Ainsi, deux représentations DOM d’un même produit, par exemple son lien principal et son lien d’avis, ne deviennent pas deux produits exportés. Deux produits de même nom mais d’URLs différentes restent distincts.

## Données et presse-papiers

L’export est construit uniquement à partir de la carte visible. Selon ce que Carrefour affiche, il peut contenir le nom, la marque, la quantité, les prix actuel et précédent, le prix à l’unité, la promotion, le Nutri-Score, les labels, la disponibilité, l’URL et le texte visible complémentaire. Les valeurs absentes sont omises et ne sont pas devinées.

L’extension essaie `navigator.clipboard.writeText()` après le clic utilisateur sur **Copier**, puis utilise si nécessaire un textarea local temporaire avec `execCommand("copy")`. Elle ne lit jamais le presse-papiers et n’envoie jamais son contenu.

## Architecture

L’extension comporte cinq petits modules d’exécution :

- `service-worker.js` : reçoit le clic de l’action Chrome et gère le badge/titre par onglet ;
- `content-script.js` : assemble le chargeur, les outils produit et la barre ;
- `core.js` : chargeur séquentiel à états finis avec attentes annulables, observers, contrôles de progression et limites de sécurité ;
- `product-tools.js` : détection, canonicalisation URL/identité, extraction, sélection, diagnostics et export ;
- `toolbar.js` : interface compacte en Shadow DOM, navigation clavier, labels et statut vocalisable.

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PRODUCT-DETECTION.md](docs/PRODUCT-DETECTION.md) et [docs/DEBUGGING.md](docs/DEBUGGING.md).

## Fonctionnement

Le chargeur ne traite qu’un contrôle Carrefour visible à la fois. Il fait défiler la page jusqu’à **Produits suivants**, clique une fois, observe les mutations DOM et vérifie la progression du compteur ou des identités produit, puis attend une courte stabilisation avant le cycle suivant. Les attentes sont annulables, les délais et limites sont finis, et l’arrêt est immédiat. Le compteur ne sert jamais à fabriquer des produits.

## Sécurité

Carrefour Select n’a ni analytics, ni télémétrie, ni compte, ni code distant, ni endpoint réseau propre. L’extension ne demande pas de permissions larges, ne modifie pas les requêtes, ne change pas le User-Agent, ne contourne pas un CAPTCHA et ne s’accroche pas aux bundles JavaScript de Carrefour. Voir [PRIVACY.md](PRIVACY.md) et [SECURITY.md](SECURITY.md).

## Développement et tests

Prérequis : Node.js 20 ou plus récent. L’extension livrée n’a aucune dépendance npm d’exécution.

```sh
npm test
npm run check
npm run audit
npm run build
npm run verify:dist
```

Ou lancer toute la séquence :

```sh
npm run ci
```

La suite utilise le test runner intégré de Node et des fixtures DOM locales. Elle couvre le parsing du compteur, la détection sémantique du contrôle, les états du chargeur, les régressions des liens d’avis, les représentations DOM dupliquées, les identités canoniques, la réconciliation de sélection, la déduplication d’export, les métadonnées, l’intégrité des icônes et les allowlists de release. Aucun test ne contient une sauvegarde de page Carrefour, de données de compte ou de réponse réseau.

`DEBUG_PRODUCT_DETECTION` vaut `false` par défaut. Pour une investigation locale, activer temporairement le diagnostic dans la console de la page Carrefour :

```js
CarrefourSelectProductTools.setProductDetectionDebug(true)
```

Puis lancer **Tout sélectionner** ou terminer un cycle de chargement. La console affiche les articles bruts, cartes valides, identités uniques, sélections, exports, articles rejetés et collisions d’identité. Le désactiver avec `false`. Le diagnostic ne fait aucun accès réseau.

## Limites

- Carrefour peut modifier son markup, ses libellés, son chargement ou sa politique anti-automatisation. L’extension utilise des fallbacks sémantiques et structurels, mais une refonte peut nécessiter une mise à jour.
- L’extension ne résout pas les CAPTCHA, consentements cookies bloquants ou erreurs serveur ; elle s’arrête et attend une intervention humaine.
- Seuls les produits rendus dans la page de résultats courante peuvent être extraits. Les données absentes de la carte ne sont pas récupérées.
- Les paramètres significatifs d’offre, de vendeur ou de variante restent dans l’identité. C’est volontaire afin d’éviter de fusionner silencieusement deux offres commerciales.
- Le projet est indépendant de Carrefour et doit être utilisé conformément aux conditions du site et aux droits du compte utilisateur.

## Fichiers du projet

Voir [CONTRIBUTING.md](CONTRIBUTING.md), [docs/RELEASING.md](docs/RELEASING.md) et [docs/CHROME-WEB-STORE.md](docs/CHROME-WEB-STORE.md).

## Contribution

Les rapports de bug et pull requests ciblées sont bienvenus. Lire [CONTRIBUTING.md](CONTRIBUTING.md) avant toute modification et préserver la limite locale, le manifeste minimal et les tests de régression.

## Politique de confidentialité

Voir [PRIVACY.md](PRIVACY.md) pour la limite exacte des données traitées.

## Licence

MIT. Voir [LICENSE](LICENSE).

## Marques et affiliation

Carrefour Select est un projet indépendant et non officiel, qui n’est ni affilié à Carrefour, ni approuvé ou sponsorisé par Carrefour. Carrefour et les marques associées appartiennent à leurs détenteurs respectifs. La licence MIT couvre le code du projet, pas les marques tierces.
