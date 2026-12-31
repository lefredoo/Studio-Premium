# Règles dashboard

Références de composants : shadcn blocks (https://ui.shadcn.com/blocks/dashboard), skill `fluid-functionalism`.

## Avant de dessiner
Pour chaque rôle (user, admin) : les tâches, les données, les actions, la fréquence d'usage. Une vue répond à une tâche.

## Tableaux
Repère NN/g (https://www.nngroup.com/articles/data-tables/). Un tableau doit permettre de trouver une ligne, comparer des lignes, voir ou éditer une ligne, agir sur plusieurs lignes.
- Chiffres tabulaires alignés à droite ; texte à gauche.
- En-tête fixe ; première colonne identifiante.
- `aria-sort` sur la colonne triée.
- Tri et filtres conservés (URL ou préférence) après navigation et rechargement.
- Sur mobile : colonnes prioritaires ou défilement horizontal explicite.

## États
Chaque vue a son état vide (avec l'action suivante), de chargement (squelette à la forme du contenu) et d'erreur (cause et reprise). Conçois-les avec la vue, pas après.

## Interface
- Navigation latérale ; densité adaptée au rôle, admin plus dense.
- Data viz : préférer la position et la longueur (points, barres, lignes) aux angles et aux surfaces ; légendes et unités explicites ; la couleur n'est jamais le seul repère.
- Thèmes clair et sombre réglés et vérifiés séparément.
- Cibles tactiles d'au moins 24 × 24 px (WCAG 2.2, 2.5.8, niveau AA) ; 44 px comme choix maison.
- INP ≤ 200 ms (web.dev) : pagination ou virtualisation pour les grands volumes.

## Sécurité
- Les actions destructrices sont confirmées et nomment leur cible.
- Les rôles user et admin sont séparés dans l'interface **et** contrôlés côté serveur à chaque requête. Masquer un bouton ne protège rien.
- Aucune clé ni donnée d'un autre utilisateur envoyée au navigateur.
