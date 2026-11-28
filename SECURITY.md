# Security Policy

## Supported Versions

Security updates and patches are actively applied to the current production release line on `main`:

| Version | Supported | Notes |
| --- | --- | --- |
| `1.0.x` | Yes | Active production release (`https://peg.mishrasoham.com`) |
| `< 1.0.0` | No | Pre-release milestones; upgrade to `1.0.x` |

---

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

If you discover a security issue in Peg (including the React frontend, Cloudflare Worker API, D1 queries, Turnstile integration, or build/CI configuration):

1. **Preferred — GitHub Security Advisories:**
   Open a private report at:
   [https://github.com/WantedChip/peg/security/advisories/new](https://github.com/WantedChip/peg/security/advisories/new)
2. **Include helpful context:**
   - Affected component or endpoint (e.g. `worker/routes/corrections.ts`, `/api/zones/...`, frontend share-link parser `#plan=`).
   - Clear reproduction steps or a minimal proof-of-concept.
   - Potential security impact and any suggested remediation.

### Response Targets
- **Acknowledgment:** Within **48 hours** of receipt.
- **Triage & Initial Assessment:** Within **5 business days**.
- **Fix & Coordinated Disclosure:** Patches are verified locally and deployed to production before a public advisory is published. We ask reporters to allow reasonable time for remediation prior to public disclosure.

---

## Security Architecture & Trust Boundaries

Peg is designed with a minimal attack surface:

- **Cookieless & Account-Free:** No user accounts, passwords, session tokens, or personally identifiable information (PII) are stored on the server. Client state is kept strictly in browser URLs/local storage (`peg_age_gate_accepted`, preferences).
- **Parameterized D1 Queries:** All Cloudflare D1 SQL queries in `worker/routes/` use prepared statements with bound parameters (`stmt.bind(...)`) rather than raw string interpolation.
- **Anti-Spam & Abuse Protection:** Community correction submissions (`POST /api/corrections`) validate payloads with Zod, require Cloudflare Turnstile verification (`TURNSTILE_SECRET_KEY`), and enforce hashed-IP rate limiting.
- **No Secret Leakage in Source Control:** Private operational docs (`.agents/`), environment secrets (`.env*`), local SQLite databases (`database/*.db`), and data pipeline artifacts (`dataset/`, `exports/`) are excluded via `.gitignore` and verified in CI.
- **Static & Isolated Frontend Execution:** GSAP/Lenis animations are isolated to the landing page (`src/pages/Landing.tsx`), while `/app/*` runs strictly without inline script evaluation or third-party ad/analytics trackers.

---

## Out of Scope

The following are generally out of scope for security advisories (please use the appropriate Issue Template instead):
- Venue pricing, opening hours, happy-hour rules, or dry-day accuracy discrepancies (use the **Venue / Data Issue** template or in-app community correction form).
- Vulnerabilities in third-party upstream map tile or font providers (`tile.openstreetmap.org`, `demotiles.maplibre.org`).
- Automated scanner findings that lack a reproducible security impact (e.g., theoretical findings on intentionally public read-only JSON endpoints).
- Denial-of-service / volumetric load testing against `https://peg.mishrasoham.com`.
