## What changed and why


## Checklist (secure SDLC: review, test, release)
- [ ] **Threat check:** does this add a form, third-party script or embed, redirect, new domain, or checkout link? If yes: origin listed below, CSP updated, SRI added for scripts.
- [ ] **Secrets check:** no API keys, tokens, .env files, customer emails or personal data. Only publishable values (Stripe Payment Link URLs, form endpoints) appear in client code.
- [ ] **Paid files:** no paid deliverable is placed at a public path (thanks-<hash>/, dl/<hash>/, downloads/).
- [ ] **Test run:** static-checks is green AND the weekly site check passes for this site (python3 weekly_check.py --only <repo>); result pasted below.
- [ ] **Usability:** viewport meta, title, description, image alt text and a visible call to action are present on every new page; any form that redirects shows a visible confirmation; checked at phone width.
- [ ] **Rollback:** reverting this PR restores the previous site.

### New third-party origins / test evidence
