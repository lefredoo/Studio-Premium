# Brief

First read the project (`DESIGN.md`, `AGENTS.md`, existing content) and do not ask what is already there. Prepare the questions with suggested options, then stop and ask the user; if you are a sub-agent, hand back to the main agent.

## Questions
1. **Business**: what does the organization sell or do, where, since when?
2. **Audience**: who visits, with what need, mostly on which device?
3. **Goal**: one primary action (quote request, booking, purchase, sign-up, information) and at most one secondary.
4. **Pages**: which ones, and which matters most after the home page?
5. **Available content**: text, photos, logo, real testimonials, figures. What is missing?
6. **Tone**: three adjectives, and what the site must not evoke.
7. **Constraints**: languages, imposed stack, existing brand guidelines, deadline, personal data, photo confidentiality.
8. **Dashboard** (if planned): roles (user, admin), tasks of each role, data shown, destructive actions, volume.
9. **References** the user likes or rejects (URLs).
10. **Media**: photos only, or generated images, hero video and 3D?

## Template for `docs/design/brief.md`

```markdown
# Brief: <name>
- Date: YYYY-MM-DD
- Mode: Create | Rebuild | Dashboard
- Approved by the user: no | yes (date)

## Business
## Audience
## Goal (primary action, secondary action)
## Pages
## Available and missing content
## Tone
## Constraints
## Dashboard (roles, tasks, data)
## Liked and rejected references
## Media
## Assumptions to confirm
```
