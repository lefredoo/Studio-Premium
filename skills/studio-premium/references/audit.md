# Audit mode

**Read-only**: no change to the site or the code. In `docs/`, the only file written is the audit report. Everything else (screenshots, inspiration report) goes under `.audit/`.

## Input
A URL (local or public) and, if available, the repository. On a live site, submit no form, do not log in without an authorized test account, run no load or intrusion test.

## Checks
1. Multi-viewport **screenshots**: `audit-design` skill (it only accepts localhost; for a public URL, take screenshots with the available browser, otherwise list it as "not verified").
2. **Comparison** with at least 5 precise references (`inspiration.md`). Reuse an inspiration report from the same day if there is one (`.audit/inspiration/` or `docs/design/`). Otherwise, in Audit mode, the report goes under `.audit/`: `inspire.mjs … --out .audit/inspiration/inspiration-YYYY-MM-DD-<kind>.md`.
3. **Accessibility**: `accesslint-audit` skill, in report mode.
4. **Performance**: Lighthouse (`web-perf` skill).
5. **Security headers**: the page's HTTP response.
6. **SEO**: `seo-audit` skill.
7. **Dashboard**, if there is one: rules of `dashboard.md`.
8. **Tells**: section below.
9. The rest of `checklist-mise-en-ligne.md`.

Every finding has evidence: screenshot, measurement or line of code. What could not be checked goes under "Not verified".

## Visual and copy tells (mandatory)
Run `tells.md` on the screenshots and `copy.md` on the displayed text. Each sign found becomes a finding: where, the sign, the fix. Group the occurrences of the same sign. If none is found, say so in the report.

## Fallback when a tool is missing
Announce the command before running it (it downloads from npm). Exact versions, everything under `.audit/`.

- Lighthouse, if `web-perf` cannot be used:
  ```text
  npx --yes lighthouse@13.9.1 <url> --output=html --output=json --output-path=.audit/lighthouse/report
  ```
- Screenshots and accessibility, if Playwright is missing or `accesslint-audit` cannot be used:
  ```text
  npm i --prefix .audit/tools --save-exact playwright@1.61.1 @axe-core/playwright@4.13.0 axe-core@4.13.0
  npx --prefix .audit/tools playwright install chromium
  ```
  `inspire.mjs` and `film-check.mjs` find them through `NODE_PATH` (absolute path of `.audit/tools/node_modules`):
  ```text
  PowerShell : $env:NODE_PATH = "$PWD\.audit\tools\node_modules"
  bash/zsh   : export NODE_PATH="$PWD/.audit/tools/node_modules"
  ```

## Film pages
On a full-page screenshot, a black block where the film sits is a capture artifact, not a finding. Run `film-check.mjs --url http://127.0.0.1:<port>/ --out .audit/film` (local URL only; `serve.mjs` serves a static folder) and attach `desktop-masked.png` and `mobile-masked.png` to the report. If no local URL is possible, list it under "Not verified".

## Report: `docs/audits/YYYY-MM-DD-<site>-studio-premium.md`

```markdown
# studio-premium audit: <site>
- Date: YYYY-MM-DD
- URL: <url>; repository: <path or "not provided">
- Scope: <pages, roles, viewports>

## Summary
| Severity | Count |
|---|---:|
| Critical | 0 |
| High | 0 |
| Medium | 0 |
| Low | 0 |

<3 lines: overall state and first actions>

## Findings (by severity)
### SP-001 — <title>
- Severity: critical | high | medium | low
- Domain: design | copy | accessibility | performance | security | SEO | GDPR | dashboard | licenses
- Evidence: <screenshot, measurement or file:line>
- Impact:
- Recommendation:

## Strengths
## Inspirations used
| Reference | URL | What it does better |
|---|---|---|

## Not verified
```
