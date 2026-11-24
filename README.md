# Peg — Mumbai Bar Discovery, Hop Planning & Budget Planning

A free, open-source web application for discovering bars, planning multi-stop crawls, and budgeting nights out across 16 zones in Mumbai and the Mumbai Metropolitan Region (MMR).

[![Build Status](https://img.shields.io/badge/build-passing-brightgreen.svg)]()
[![Tests](https://img.shields.io/badge/tests-1%2C225%20passed-brightgreen.svg)]()
[![E2E Tests](https://img.shields.io/badge/e2e-63%20passed%20%7C%20multi--viewport-brightgreen.svg)]()
[![Coverage](https://img.shields.io/badge/coverage-16%20MMR%20Zones-blue.svg)]()
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Cloudflare%20Workers%20%26%20D1-orange.svg)]()
[![Architecture](https://img.shields.io/badge/architecture-100%25%20Free%20Tier%20%7C%20Cookieless-green.svg)]()

---

## About Peg

Peg answers four core questions for a night out in Mumbai:

1. *"Where can I drink near me, open right now?"* — Spatial bar discovery with real-time open-now status, closing times, and Maharashtra dry-day warnings.
2. *"I have ₹2,000. What's the plan?"* — A budget planner applying actual Maharashtra alcohol VAT (10%) and food GST (5%/18%) with a bounded knapsack drink optimizer over verified drink prices.
3. *"Plan a hop for 4 friends across 3 bars."* — An itinerary optimizer computing travel estimates, happy-hour overlaps, and seamless navigation handoffs to Google Maps.
4. *"Split the bill / split the budget."* — Fair-share and equal bill splitting using the largest remainder rounding method so numbers always sum exactly.

Peg operates strictly as an informational guide and planner: it never takes payments, processes orders, or facilitates alcohol delivery. All venue data carries auditable provenance, verified against multiple independent sources, and marked with verification timestamps.

---

## Core Features

### 1. Explore & Spatial Discovery
- **16 MMR Coverage Zones**: Full coverage across Bandra West, Lower Parel, Andheri West, Powai, Colaba, Bandra Kurla Complex (BKC), Juhu, Thane West, Navi Mumbai (Vashi), Dadar, Versova, Malad West, Khar West, Marol, Fort, and Belapur.
- **Live Open-Now & Timing Engine**: Accurate opening hours, happy-hour windows, and next-day closing times evaluated in `Asia/Kolkata` (IST) with midnight rollover handling.
- **Maharashtra Dry-Day Alerts**: Dynamic detection and prominent warning banners on state-mandated dry days (e.g. Republic Day, Independence Day, Gandhi Jayanti, election days).
- **Multi-Filter & Full-Text Search**: Instant search by venue name, category tags (Brewery, Cocktail Bar, Pub, Speakeasy), and happy-hour active status.
- **Interactive Vector Maps**: Seamless spatial exploration powered by MapLibre GL JS and OpenFreeMap vector tiles (100% free, zero third-party API keys required).

### 2. Maharashtra-Aware Budget Planner
- **Bounded Knapsack Drink Optimizer**: Pure algorithmic basket optimization that maximizes drink value and variety within the user's selected budget.
- **Statutory Maharashtra Tax Engine**: Accurately computes statutory 10% Maharashtra Alcohol VAT and 5%/18% Food GST on itemized selections.
- **Dynamic Budget Presets**: Instant configuration for ₹1,000, ₹2,000, and ₹3,000 tiers, or custom budget inputs.
- **Group Budget Modes**: Seamless switching between Per-Person and Total Group budget allocations.
- **Itemized Drinks Receipt**: Live item breakdown showing beverage items, quantities, subtotal, statutory taxes, net total, and remaining balance.

### 3. Hop & Bar Crawl Itinerary Planner
- **Route Permutation Solver**: Optimized stop sequencing minimizing travel time between stops.
- **Travel Time Estimation**: Walking and cab travel duration estimates between venues.
- **Curated Crawl Presets**: Handcrafted crawl itineraries for major nightlife districts.
- **Custom Stop Management**: Add or remove candidate venues to craft personalized crawl routes.
- **Google Maps Handoff**: One-click external navigation link generation with venue directory coordinates.
- **End-of-Night Ride Home**: Deep links to ride-hailing services (Uber and Ola) from the final crawl venue.

### 4. Fair-Share Bill Splitter & Plan Sharing
- **Equal & Fair-Share Splitting**: Split bills equally or by individual consumption.
- **Largest Remainder Rounding**: Utilizes the Hamilton-Hare largest remainder method ensuring per-person shares round to whole rupees and sum exactly to the bill total with zero rounding discrepancy.
- **Stop-by-Stop Budget Allocation**: Automatic distribution of group budgets across itinerary stops with spillover protection.
- **Compact Share Links**: URL hash serialization (`#plan=...`) encoding full crawl itineraries and budget plans for instant, account-free sharing.

### 5. Community Corrections
- **Crowd-Sourced Accuracy**: Report price adjustments, timing updates, or venue closures directly from the venue detail screen.
- **Cloudflare Turnstile Protected**: Spam-resistant submissions secured with cryptographic proof-of-work challenges.

### 6. Progressive Web App (PWA) & Accessibility
- **Installable PWA**: Offline application shell caching via Service Worker.
- **Multi-Viewport Responsive Design**: Optimized across mobile (375px), tablet (768px), and desktop (1280px) viewports with bottom sheets and side panels.
- **WCAG AA Compliant**: Semantic HTML5 landmarks, full keyboard navigation, accessible color contrast, and ARIA screen reader support.

---

## Architecture & Technology Stack

```
Frontend (SPA)              Edge Worker & CDN (Cloudflare)          Database (Serverless)
┌───────────────────────┐   ┌───────────────────────────────────┐   ┌──────────────────────┐
│ React 18 + TypeScript │──▶│ Cloudflare Worker (worker/index)  │──▶│ Cloudflare D1        │
│ Vite + PWA            │   │ - Static Assets Serve (SPA)       │   │ Serverless SQLite    │
│ Zustand + Query       │   │ - API Routes (/api/*)             │   │ Mumbai (BOM) Colocated
│ MapLibre GL JS        │   │ - Cloudflare Turnstile Validation │   └──────────────────────┘
└───────────────────────┘   └───────────────────────────────────┘
```

- **Frontend Framework**: React 18, TypeScript (strict mode), Vite 6.
- **State & Data Fetching**: Zustand (state stores), TanStack Query v5 (client caching & deduplication).
- **Styling Architecture**: Strictly CSS Modules using design tokens (`src/styles/tokens.css`). Strictly **NO Tailwind CSS**.
- **Animation & Performance Isolation**: GSAP and Lenis smooth scrolling are strictly isolated to `src/pages/Landing.tsx`. The product application under `/app` contains zero GSAP or Lenis code to maintain native scroll performance and MapLibre GL touch responsiveness.
- **Edge Backend**: Cloudflare Workers (`worker/index.ts`) routing API requests and serving static assets.
- **Serverless Database**: Cloudflare D1 Serverless SQLite with edge read replication colocated in India.
- **Data Pipeline**: Multi-stage TypeScript pipeline (`seed`, `extract`, `verify`, `reconcile`, `adjudicate`, `buildDb`, `exportSql`, `eval`) with 100% price accuracy verified against golden benchmarks.

---

## Getting Started

### Prerequisites
- **Node.js**: `>= 20.18.0` (Node 22 LTS recommended)
- **npm**: `>= 10.0.0`

### 1. Installation
Clone the repository and install dependencies:
```bash
npm install
```

### 2. Environment Setup
Create a local environment file from the template:
```bash
cp .env.example .env
```
*(The default dummy Turnstile keys configured in `.env.example` always pass verification in local development).*

### 3. Initialize Local Database
Seed your local D1 SQLite database:
```bash
npm run db:seed:local
```

### 4. Start Development Servers
Run the Cloudflare Worker API server and the Vite frontend:

In terminal 1:
```bash
npm run worker:dev
```
*(Worker starts on `http://localhost:8787`)*

In terminal 2:
```bash
npm run dev
```
*(Frontend starts on `http://localhost:5173` with automatic `/api/*` proxying to the Worker)*

---

## Quality & Verification Commands

Peg maintains a comprehensive automated test suite and strict verification tooling:

```bash
# Unit & Integration Tests (1,225 tests across 77 test suites)
npm test

# Code Quality & Linting (ESLint 9 flat config, 0 warnings allowed)
npm run lint

# Production TypeScript Compilation & Vite Build
npm run build

# End-to-End Playwright Automated Tests (63 tests across Desktop, Tablet, Mobile)
npm run test:e2e

# Data Pipeline Integrity Suite (Foreign keys, D1 statement size budget, schema invariants)
npm run pipeline:integrity

# Pipeline Accuracy Benchmark (Evaluated against golden set, 100% price match)
npm run pipeline:eval

# Cloudflare D1 Production SQL Export & Validation
npm run db:export:d1
```

*Note: For Windows environments with NTFS junction traversal limits, use the runner commands (`npm run test:runner`, `npm run build:runner`, `npm run preview:runner`).*

---

## License & Disclaimers

### License
This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

Copyright (c) 2026 WantedChip.

The Peg name, logo, and brand identity are proprietary and are not licensed under the MIT license.

### Informational Use & Legal Disclaimer
Peg is strictly an informational guide, crawl planner, and bill calculation tool. Peg does not sell, order, deliver, or handle transactions for alcohol or food. All pricing, timings, and happy-hour terms are indicative and subject to change by venue management.

Alcohol consumption is subject to statutory regulations. The legal drinking age in the State of Maharashtra is 21 for beer and wine, and 25 for spirits. Please drink responsibly and never drink and drive.
