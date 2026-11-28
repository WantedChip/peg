## Summary

<!-- Describe what this PR changes and why. -->

Fixes #<!-- issue number if applicable -->

---

## Type of Change

- [ ] Bug fix (non-breaking change that fixes an issue)
- [ ] Feature (non-breaking change that adds functionality)
- [ ] UI / Styling / Accessibility improvement
- [ ] Cloudflare Worker / D1 API route change
- [ ] Data pipeline / Schema / Migration update
- [ ] Tests, CI/CD, or documentation update
- [ ] Breaking change (explain impact below)

---

## Peg Architecture & Invariants Checklist

- [ ] **CSS & Tokens:** Uses CSS Modules + design tokens (`src/styles/tokens.css`) only — **no Tailwind CSS**.
- [ ] **Animation Isolation:** No GSAP or Lenis code added under `/app` (`src/app/**`).
- [ ] **Domain Math & Time:** Currency uses integer INR (`Math.round` / largest remainder); venue hours use `Asia/Kolkata` minutes.
- [ ] **D1 Constraints (if touching SQL/migrations):** Prepared bound statements only; migrations contain zero `BEGIN`/`COMMIT` statements; single statements stay under 100 KB.
- [ ] **Repo Hygiene:** No `.agents/`, `.env`, `dataset/`, `database/*.db`, `exports/`, or live Turnstile secret keys included.
- [ ] **No Remote Deploys:** No remote Cloudflare changes (`wrangler deploy`, `wrangler d1 ... --remote`) executed by automation.

---

## Verification

Run locally before requesting review:

- [ ] `npm run lint` (0 errors, 0 warnings)
- [ ] `npx tsc --noEmit` (clean TypeScript check)
- [ ] `npm test` (Vitest unit & integration suites pass)
- [ ] `npm run build` (production Vite bundle succeeds)
- [ ] `npm run test:e2e` (if UI, routing, or planner flows changed)

---

## Screenshots / Screen Recordings (UI changes)

<!-- Attach before/after screenshots for Desktop (1280px) and Mobile (375px) if applicable. -->
