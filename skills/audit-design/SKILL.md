---
name: audit-design
description: Audit design d'une interface qui tourne en local : captures multi-viewports (mobile, tablette, bureau, clair/sombre) et métriques objectives (débordement, alt, h1, cibles tactiles, polices, erreurs console), puis constats. Lecture seule, localhost uniquement.
---

# audit-design

## Quand
À la demande de l'utilisateur ou de l'agent principal, pour un audit design/UX/accessibilité visuelle. L'application doit déjà tourner sur `localhost` (tu ne la démarres pas, tu n'installes rien).

## Étapes
1. Demande l'URL locale et les pages à couvrir (3 pages maximum par passage).
2. Lance, depuis la racine du projet :
   `node <dossier-du-skill>/scripts/shoot.mjs --url http://localhost:PORT/ [--url …/page] --out .audit/screens [--dark]`
   - Le script refuse toute URL non locale. Il n'écrit que sous `.audit/screens/` (captures et `metrics.json`).
   - Si Playwright manque : arrête-toi et dis-le (« npm i -D playwright puis npx playwright install chromium »), n'installe rien toi-même.
3. Lis d'abord `metrics.json` (objectif), puis ouvre les captures **si ton modèle sait lire les images**. Sinon, dis-le dans « Non vérifié » et base-toi uniquement sur les métriques et le code.
4. Confronte à `DESIGN.md` : le rendu respecte-t-il la direction, la palette, la typo, les espacements ?
5. Grille de lecture : hiérarchie visuelle ; cohérence typographique (≤ 2 familles, échelle de tailles) ; espacements ; contraste ; états (survol, focus, vide, chargement, erreur) ; adaptation mobile ; mode sombre ; animations (utiles, `prefers-reduced-motion`) ; signaux « IA » (voir skill `ui-stack`) ; accessibilité visible (libellés, focus, cibles ≥ 44 px).

## Rapport
Un constat par ligne : ID, domaine « design », gravité, confiance, emplacement (capture + fichier:ligne si identifiable), preuve (métrique ou capture citée), impact, correction en texte. Une métrique objective (débordement, alt manquant) = confiance haute ; un jugement esthétique = confiance moyenne ou faible.

## Interdits
Ne pas remplir de formulaire, ne pas se connecter, ne pas cliquer sur des actions destructrices, ne pas viser un site distant, ne pas modifier le projet.
