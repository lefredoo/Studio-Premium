# Méthode

Comment passer d'un brief validé à des pages finies.

## Avant la première ligne de code
Vérifie que tu as sous la main :
- le brief : ce que fait l'organisation, ses visiteurs, l'action attendue d'eux ;
- les faits réels à afficher : offre, coordonnées, références, chiffres ;
- le `DESIGN.md`, qui décide des couleurs, des caractères, des espacements et de la mise en page ;
- les références retenues et le détail qui rendra ce site reconnaissable.

Un fait absent se demande. Ne fabrique ni témoignage, ni client, ni statistique : laisse un repère visible et liste-le à la livraison. Sans indication sur les pages, propose accueil, à propos, services et contact.

## Ordre de construction
1. L'accueil seul, en commençant par le premier écran : il donne le ton et le niveau de finition du reste.
2. Captures bureau et mobile, puis accord de l'utilisateur.
3. Les autres pages, avec les mêmes tokens et les mêmes composants.

## Ce qui sépare un site tenu d'un gabarit
- Une typographie choisie et une hiérarchie qu'on lit d'un coup d'œil.
- Des blocs dont la forme suit le contenu. L'enchaînement « bandeau, trois cartes, avis, questions » n'est pas un plan par défaut.
- Des fonds et des compositions qui varient d'une section à la suivante, dans les limites du `DESIGN.md`.
- Des états soignés : survol, focus, chargement, erreur.
- Des pages légères, confortables au téléphone.

## Animation
Chaque mouvement doit avoir un rôle : guider l'œil, confirmer une action, relier deux états. S'il n'en a pas, retire-le. CSS suffit souvent ; GSAP et ScrollTrigger servent aux séquences liées au défilement. Le contenu reste visible et lisible sans animation.

Les photos provisoires de banques libres sont permises faute de mieux : note chacune et remplace-les avant la mise en ligne.

## Corriger
- Pars d'une capture et d'un défaut précis, par exemple « à 375 px, le titre de la section Contact sort de son cadre ».
- Une section à la fois, avec une nouvelle capture après chaque correction.
- Quand les ajouts décoratifs s'accumulent, reviens au `DESIGN.md` et enlève.

## Largeurs à contrôler
375, 768 et 1280 px sur chaque page : marges, débordements, chevauchements, taille des zones tactiles, défilement horizontal non voulu.

## Limites
- Une référence donne un registre. On ne reproduit ni la page ni l'identité d'une marque.
- Ne promets ni valeur marchande du résultat ni origine humaine.
- Ne désactive aucune protection de l'outil pour aller plus vite.
- Hébergement, nom de domaine et mise en production restent à l'utilisateur.
- Les mentions légales que tu rédiges sont des brouillons à faire relire.
- Préfère des adresses sans `.html`.
