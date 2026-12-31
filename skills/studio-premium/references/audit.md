# Mode audit

**Lecture seule** : aucune modification du site ni du code. Dans `docs/`, le seul fichier écrit est le rapport d'audit. Tout le reste (captures, rapport d'inspiration) va sous `.audit/`.

## Entrée
Une URL (locale ou publique) et, si disponible, le dépôt. Sur un site en service, ne soumets aucun formulaire, ne te connecte pas sans compte de test autorisé, ne lance aucun test de charge ni d'intrusion.

## Contrôles
1. **Captures** multi-viewport : skill `audit-design` (il n'accepte que localhost ; pour une URL publique, captures par le navigateur disponible, sinon le noter en « non vérifié »).
2. **Comparaison** à au moins 5 références précises (`inspiration.md`). Réutilise un rapport d'inspiration du jour s'il existe (`.audit/inspiration/` ou `docs/design/`). Sinon, en mode Audit, le rapport va sous `.audit/` : `inspire.mjs … --out .audit/inspiration/inspiration-AAAA-MM-JJ-<kind>.md`.
3. **Accessibilité** : skill `accesslint-audit`, en mode rapport.
4. **Performance** : Lighthouse (skill `web-perf`).
5. **En-têtes de sécurité** : réponse HTTP de la page.
6. **SEO** : skill `seo-audit`.
7. **Dashboard**, s'il y en a un : règles de `dashboard.md`.
8. **Tells** : section ci-dessous.
9. Le reste de `checklist-mise-en-ligne.md`.

Chaque constat a une preuve : capture, mesure ou ligne de code. Ce qui n'a pas pu être contrôlé va dans « Non vérifié ».

## Tells visuels et de copie (obligatoire)
Passe `tells.md` sur les captures et `copy.md` sur le texte affiché. Chaque signe trouvé devient un constat : où, le signe, la correction. Regroupe les occurrences d'un même signe. Si aucun n'est trouvé, écris-le dans le rapport.

## Repli quand un outil manque
Annonce la commande avant de la lancer (elle télécharge depuis npm). Versions exactes, tout sous `.audit/`.

- Lighthouse, si `web-perf` n'est pas utilisable :
  ```text
  npx --yes lighthouse@13.9.1 <url> --output=html --output=json --output-path=.audit/lighthouse/rapport
  ```
- Captures et accessibilité, si Playwright manque ou si `accesslint-audit` n'est pas utilisable :
  ```text
  npm i --prefix .audit/outils --save-exact playwright@1.61.1 @axe-core/playwright@4.13.0 axe-core@4.13.0
  npx --prefix .audit/outils playwright install chromium
  ```
  `inspire.mjs` et `film-check.mjs` les trouvent avec `NODE_PATH` (chemin absolu de `.audit/outils/node_modules`) :
  ```text
  PowerShell : $env:NODE_PATH = "$PWD\.audit\outils\node_modules"
  bash       : export NODE_PATH="$PWD/.audit/outils/node_modules"
  ```

## Page à film
Sur une capture pleine page, un bloc noir à l'emplacement du film est un artefact de capture, pas un constat. Lance `film-check.mjs --url http://127.0.0.1:<port>/ --out .audit/film` (URL locale seulement ; `serve.mjs` sert un dossier statique) et joins `bureau-masque.png` et `mobile-masque.png` au rapport. Sans URL locale possible, note-le dans « Non vérifié ».

## Rapport : `docs/audits/AAAA-MM-JJ-<site>-studio-premium.md`

```markdown
# Audit studio-premium : <site>
- Date : AAAA-MM-JJ
- URL : <url> ; dépôt : <chemin ou « non fourni »>
- Périmètre : <pages, rôles, viewports>

## Synthèse
| Gravité | Nombre |
|---|---:|
| Critique | 0 |
| Élevée | 0 |
| Moyenne | 0 |
| Faible | 0 |

<3 lignes : état général et premières actions>

## Constats (par gravité)
### SP-001 — <titre>
- Gravité : critique | élevée | moyenne | faible
- Domaine : design | copie | accessibilité | performance | sécurité | SEO | RGPD | dashboard | licences
- Preuve : <capture, mesure ou fichier:ligne>
- Impact :
- Recommandation :

## Points positifs
## Inspirations utilisées
| Référence | URL | Ce qu'elle fait mieux |
|---|---|---|

## Non vérifié
```
