# PEG — System Architecture & Codebase Design

This document details the software architecture, module boundaries, browser execution model, and edge deployment strategy for PEG.

---

## 1. High-Level Architecture Overview

PEG is engineered as a modern, high-performance web application designed for mobile-first nightlife discovery and planning in Mumbai. The platform combines a lightweight Cloudflare Edge backend (Cloudflare Workers + D1 SQLite + Static Assets) with an on-device client application (React 18, React Router v7, MapLibre GL JS, and pure TypeScript algorithmic engines).

```mermaid
graph TD
    User["Mobile / Desktop Browser"]

    subgraph CloudflareEdge["Cloudflare Global Edge Network"]
        Worker["Cloudflare Worker (worker/index.ts)"]
        Assets["Cloudflare Static Assets (dist/)"]
        D1[("Cloudflare D1 SQLite (peg.db)")]
        Turnstile["Cloudflare Turnstile (Anti-Spam)"]
    end

    subgraph ClientBrowser["Client Runtime (src/)"]
        Router["React Router v7"]
        Landing["Landing Page (Isolated GSAP & Lenis)"]
        AppShell["/app Shell (MapLibre GL + Draggable Sheet)"]
        
        subgraph G12Arch["G12 Replaceable UI Architecture"]
            UIPresentation["src/app/ui/ (View Components & Screens)"]
            APIClient["src/app/api/ (TanStack Query Fetchers)"]
            CoreDomain["src/core/ (Pure TypeScript Algorithms)"]
            StateStores["src/app/state/ (Zustand Stores)"]
        end
    end

    User -->|"HTTP GET /*"| Assets
    User -->|"HTTP GET/POST /api/*"| Worker
    Worker -->|"Queries (BOM Colocation)"| D1
    Worker -->|"Verify Token"| Turnstile
    Assets -->|"Serves SPA Bundle"| ClientBrowser

    Router -->|"/"| Landing
    Router -->|"/app/*"| AppShell
    AppShell --> UIPresentation
    UIPresentation <--> StateStores
    UIPresentation --> APIClient
    APIClient -->|"/api/venues, /api/zones"| Worker
    UIPresentation --> CoreDomain
    CoreDomain -->|"Knapsack, Route Solver, Splitter, Tax"| StateStores
```

### Architectural Tenets
1. **Zero Runtime Cost (Free Tier Only)**: Built completely within Cloudflare's free tier limits (Workers, D1, Static Assets, Turnstile) with zero recurring hosting costs.
2. **On-Device Computation**: Heavy algorithmic workloads (knapsack optimization, route permutations, bill splitting) execute entirely on the client's CPU in microseconds, ensuring instantaneous UI feedback with zero server load.
3. **Data Honesty & Provenance**: Strict absence of fabricated data (`null` represents missing information; no guessed prices or hours). Every published fact carries source provenance and verification timestamps.
4. **Strict Isolation of Visual Flair & Product Performance**: Editorial landing animations (GSAP, Lenis) are isolated to `src/pages/Landing.tsx`. The core `/app` experience relies on native touch gestures, hardware-accelerated MapLibre WebGL rendering, and zero scroll-hijacking.

---

## 2. Codebase Directory Layout

The repository enforces strict separation between public application source code, edge workers, data pipelines, and database definitions:

```
root/
├── LICENSE                   ← MIT license, Copyright (C) 2026 WantedChip
├── README.md                 ← Public repo description, scope & license reference
├── .gitignore                ← Ignored: datasets, database binaries, secrets
├── .env.example              ← Checked-in environment template (keys & dummy defaults)
├── package.json              ← Dependencies & build/test/lint scripts
├── tsconfig.json             ← Strict TypeScript compiler configuration (ES2022 / Bundler)
├── vite.config.ts            ← Vite build configuration (base: '/', dev proxy)
├── eslint.config.js          ← ESLint 9 flat configuration with React & Worker globals
├── wrangler.jsonc            ← Cloudflare Workers & D1 deployment schema
├── database/                 ← Database definitions & local artifacts
│   ├── migrations/           ← Schema SQL definitions (0001_init.sql)
│   └── peg.db                ← Local compiled SQLite database (gitignored)
├── dataset/                  ← All raw, scraped & intermediate data (gitignored)
│   ├── raw/                  ← Raw captures per source and date
│   ├── work/                 ← Intermediate candidate files per pipeline stage
│   └── runs/                 ← Pipeline execution logs and stats
├── docs/                     ← Public architecture & navigation documentation
│   ├── navigation.md         ← Full site map, route hierarchy, URL rules & flows
│   └── architecture.md       ← Structural map of codebase modules and boundaries
├── fixtures/                 ← Fake sample data for local testing & development
│   ├── zones.json            ← Mock zones dataset
│   └── venues.json           ← Mock venue details, menus & happy hours
├── pipeline/                 ← Data pipeline code, extractors & schemas (Node/TS)
│   ├── sources.md            ← Source registry maintained by Soham
│   ├── seed.ts               ← Stage S0: Overpass OSM zone query
│   ├── extract.ts            ← Stage S1: Candidate field extraction
│   ├── verify.ts             ← Stage S2: Blind secondary verification
│   ├── reconcile.ts          ← Stage S3: Deterministic candidate reconciler
│   ├── adjudicate.ts         ← Stage S4: Quarantine resolver
│   ├── buildDb.ts            ← Stage S6: SQLite DB builder & integrity checks
│   └── eval.ts               ← Accuracy benchmark against golden set
├── public/                   ← Static browser assets (favicon, og, robots)
├── scripts/                  ← Utility scripts (cross-platform runner, seed helpers)
├── src/                      ← Application frontend source code
│   ├── App.tsx               ← Top-level React Router entry point
│   ├── main.tsx              ← DOM mount & font loader registration
│   ├── vite-env.d.ts         ← Client environment declarations
│   ├── app/                  ← The product application (/app/*)
│   │   ├── api/              ← TanStack Query hooks & client fetchers
│   │   ├── map/              ← MapLibre GL JS wrapper, grey mask & layers
│   │   ├── state/            ← Zustand UI, selection & planner state stores
│   │   └── ui/               ← Replaceable visual components & screens (G12)
│   ├── components/           ← Landing page components (isolated, visually unchanged)
│   ├── core/                 ← Pure TypeScript domain logic & algorithms (unit-tested)
│   │   ├── timing.ts         ← Open-now, closing soon & IST rollover calculations
│   │   ├── tax.ts            ← Maharashtra VAT/GST profiles & effective price engine
│   │   ├── budget.ts         ← Bounded knapsack basket optimization algorithm
│   │   ├── hop.ts            ← Travel time matrix & route permutation solver
│   │   ├── split.ts          ← Equal & fair-share bill splitting algorithms
│   │   ├── shareLink.ts      ← Compact URL hash compression & deserialization
│   │   └── types.ts          ← Canonical TypeScript types & interfaces
│   ├── data/                 ← Landing page illustrative sample data
│   ├── hooks/                ← Shared utility React hooks
│   ├── lib/                  ← Shared libraries (GSAP - landing only)
│   ├── pages/                ← Top-level routed pages
│   │   ├── Landing.tsx       ← Landing page container (isolated Lenis & GSAP)
│   │   ├── About.tsx         ← Product overview & philosophy
│   │   ├── Data.tsx          ← Data methodology, provenance & correction links
│   │   ├── Privacy.tsx       ← Cookieless, zero-tracker privacy policy
│   │   ├── Terms.tsx         ← Terms of service & informational use disclaimer
│   │   ├── Legal.tsx         ← License credits, trademarks & disclaimers
│   │   └── NotFound.tsx      ← 404 handler with return links
│   ├── styles/               ← Global CSS variables & token scales (tokens.css)
│   └── utils/                ← General formatting & math helper utilities
└── worker/                   ← Cloudflare Worker backend
    └── index.ts              ← Static asset handler & D1 /api/* endpoints
```

---

## 3. Module Separation & The G12 UI Replaceability Rule

A fundamental principle of the PEG codebase is **Rule G12: Replaceable UI Architecture**. The application is strictly partitioned into three independent layers:

```mermaid
classDiagram
    class CoreDomainLogic {
        <<src/core/>>
        +timing.ts (IST Rollover, Open-Now)
        +tax.ts (Maharashtra VAT & GST Engine)
        +budget.ts (Bounded Knapsack Solver)
        +hop.ts (Permutation & Matrix Solver)
        +split.ts (Fair-Share Integer Rounder)
        +shareLink.ts (Base64URL Serializer)
        +types.ts (Domain Contracts)
        -- No DOM dependencies --
        -- No React / Hooks --
        -- 100% Unit Test Coverage --
    }

    class APIClientLayer {
        <<src/app/api/>>
        +useVenuesQuery()
        +useZoneDetailQuery()
        +useDryDaysQuery()
        +submitCorrectionMutation()
        -- TanStack Query Fetchers --
        -- Offline Caching & Invalidation --
    }

    class UIPresentationLayer {
        <<src/app/ui/>>
        +ExploreScreen.tsx
        +VenueDetailModal.tsx
        +BudgetPlannerScreen.tsx
        +HopPlannerScreen.tsx
        +BillSplitterScreen.tsx
        +BottomSheet.tsx
        +MapControls.tsx
        -- CSS Modules Styling --
        -- Zero Business Algorithms --
        -- Replaceable View Components --
    }

    class StateStore {
        <<src/app/state/>>
        +useExploreStore (Zustand)
        +useBudgetStore (Zustand)
        +useHopStore (Zustand)
        +useSplitterStore (Zustand)
    }

    UIPresentationLayer --> CoreDomainLogic : Calls Pure Functions
    UIPresentationLayer --> APIClientLayer : Fetches Remote Data
    UIPresentationLayer <--> StateStore : Dispatches & Reads UI State
    APIClientLayer ..> CoreDomainLogic : Shares Schema Contracts
```

### 1. Pure Domain Logic (`src/core/`)
- Contains mathematical engines, pricing calculators, route solvers, and domain type contracts.
- **Strict Isolation**: Must have zero DOM dependencies, zero React hooks, zero JSX, and zero network calls.
- Pure functions take immutable arguments and return deterministic results.
- **100% Unit Test Coverage**: Every calculation engine is exhaustively verified via Vitest suites.
- Key modules:
  - `timing.ts`: Evaluates venue open/closed/closing-soon status against current Asia/Kolkata time, with explicit handling of post-midnight IST rollover (e.g., closing at 01:30 AM next day).
  - `tax.ts`: Calculates effective drink and food pricing applying Maharashtra tax rules (10% VAT on alcohol, 5% GST on food) based on whether listed menu prices are inclusive or exclusive of tax.
  - `budget.ts`: Implements a multi-choice bounded knapsack dynamic programming algorithm to optimize drink and food selections within a user-specified INR budget.
  - `hop.ts`: Solves the Travelling Salesperson Problem (TSP) for 2 to 5 crawl stops using a Haversine/walking distance matrix and timing window feasibility checks.
  - `split.ts`: Calculates individual bill liabilities from shared rounds, allocating joint items and applying the Largest Remainder Method for exact integer INR rounding.
  - `shareLink.ts`: Compresses and unpacks itinerary and budget configurations to/from URL-safe base64 strings.

### 2. Data Fetching & Server State (`src/app/api/`)
- Wraps remote API endpoints with TanStack Query hooks.
- Manages HTTP caching, re-fetching intervals, loading states, error boundaries, and offline caching.
- Exposes typed query and mutation hooks (`useVenuesQuery`, `useZoneDetailQuery`, `useSubmitCorrectionMutation`) used by the UI layer.

### 3. Visual Presentation (`src/app/ui/`)
- Contains all visual components, modal screens, drawer sheets, list cards, and search inputs for `/app/*`.
- **Replaceability**: The entire UI directory can be completely overhauled, re-styled, or swapped for an alternate component library without changing a single line of business logic in `src/core/`.
- Components interact with business logic strictly by importing pure functions from `src/core/` and consuming state from `src/app/state/`.

### 4. Styling Architecture: CSS Modules & Design Tokens
- Styling strictly uses **CSS Modules** (`*.module.css`) tied to global CSS custom properties in `src/styles/tokens.css`.
- Strictly **NO Tailwind CSS**: The project avoids Tailwind utility classes to preserve high maintainability, avoid utility clutter, and enforce strict token usage (`var(--ink)`, `var(--paper)`, `var(--acid)`, `var(--coral)`, `var(--serif)`, `var(--display)`).

---

## 4. Animation & Performance Isolation Architecture

A core architectural guarantee of PEG is the complete isolation of heavy animation libraries from the operational product application.

```mermaid
flowchart LR
    subgraph LandingScope["Landing Page Boundary (src/pages/Landing.tsx)"]
        LandingComponent["Landing.tsx"]
        LenisScroll["Lenis Smooth Scroll Engine"]
        GSAPLib["GSAP & ScrollTrigger"]
        Physics["Magnetic Cursor Physics"]
    end

    subgraph AppScope["Product Application Boundary (src/pages/App/* & /app/*)"]
        MapLibre["MapLibre GL JS (WebGL Canvas)"]
        BottomSheet["Native Draggable Bottom Sheet"]
        NativeTouch["Native Inertial Touch & Scroll"]
        CleanDOM["Pure DOM & CSS Transitions"]
    end

    LandingScope -.-x|"STRICT BARRIER: Zero Imports Allowed Across Boundary"| AppScope
```

### Why Isolation is Mandatory
1. **MapLibre GL JS Gesture Integrity**: MapLibre GL JS requires direct, unimpeded pointer and touch event processing for 60fps pan, pitch, pinch-to-zoom, and inertia gestures. Smooth-scroll libraries like Lenis hijack the browser's native scroll loop, which corrupts map touch events and degrades frame rates on mobile devices.
2. **Mobile Bottom Sheet Physics**: The `/app` shell uses a multi-snap bottom sheet that responds to native touch drag events (`touchstart`, `touchmove`, `touchend`). Any synthetic scroll wrappers interfere with sheet dragging and sheet snapping.
3. **Bundle Size & Battery Conservation**: Users navigating directly to `/app` (or deep-linked venue URLs) should not bear the computational or battery overhead of running complex GSAP timeline loops.

### Teardown Mechanics
In `src/pages/Landing.tsx`, smooth scrolling and scroll triggers are isolated with an explicit unmount lifecycle cleanup:
```typescript
useEffect(() => {
  // GSAP animations and ScrollTrigger instances initialize here...
  return () => {
    // Kill all ScrollTrigger instances when navigating away from Landing
    ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
  };
}, []);
```
When a user clicks "Launch App" and navigates from `/` to `/app`, all GSAP tickers and Lenis animation frames are immediately terminated. Navigations within `/app` operate under 100% native browser scrolling and pure CSS transitions.

---

## 5. Browser Execution Model & Client State

PEG prioritizes client-side execution to minimize network latency and preserve user privacy.

### Client-Side State Architecture (Zustand)
State is partitioned into focused, lightweight Zustand stores:
- `useExploreStore`: Active zone selection (`zoneId`), spatial search filters (`openNow`, `hasHappyHour`, `category`, `sortMode`), and selected venue ID (`activeVenueId`).
- `useBudgetStore`: Budget target (`budgetInr`), party size (`pax`), drink/food preference ratios, and locked/pinned receipt items.
- `useHopStore`: Stop sequence (`venueIds`), crawl duration target, transit mode preference, and active stop index.
- `useSplitterStore`: Member roster, item assignments, tip percentage, and calculated individual liabilities.

### Privacy-Preserving On-Device Geolocation
- When a user enables "Near Me" sorting (`?sort=distance`), coordinates are fetched via `navigator.geolocation.getCurrentPosition()`.
- Proximity calculations are evaluated **strictly on-device** using the Haversine formula in `src/core/hop.ts`.
- Coordinates are stored only in volatile React/Zustand memory and are **never transmitted** to Cloudflare Workers, edge logs, or database records.

---

## 6. Edge Infrastructure & Cloudflare Platform Integration

PEG is deployed on Cloudflare Workers, Static Assets, and Cloudflare D1.

```mermaid
flowchart TD
    ClientRequest["Inbound HTTP Request"] --> RouterCheck{"Route Path?"}

    RouterCheck -->|"/api/health"| HealthHandler["Fast Health Check (Return JSON { ok: true })"]
    RouterCheck -->|"/api/meta"| MetaHandler["Query D1 meta table (Cache: 1 hour)"]
    RouterCheck -->|"/api/dry-days"| DryDaysHandler["Query D1 dry_days table (Cache: 24 hours)"]
    RouterCheck -->|"/api/zones*"| ZonesHandler["Query D1 zones & venues (Edge Cache: 5 min)"]
    RouterCheck -->|"/api/corrections"| CorrectionsHandler["Verify Turnstile Token -> Insert D1 corrections"]
    RouterCheck -->|"Static / Assets / Routes"| AssetFetcher["env.ASSETS.fetch(request)"]

    AssetFetcher --> SPAFallback{"Asset Exists?"}
    SPAFallback -->|"Yes (JS, CSS, Font, Image)"| ServeAsset["Return Static Asset with Immutable Cache-Control"]
    SPAFallback -->|"No (Client Route: /app, /about, etc.)"| ServeIndex["Fallback to /index.html (SPA Handling)"]
```

### Cloudflare Worker (`worker/index.ts`)
- Configured via `wrangler.jsonc` with `run_worker_first: ["/api/*"]`.
- Handles edge API routing and database queries while delegating all static requests to `env.ASSETS.fetch(request)`.
- Automatically responds with `index.html` for deep client-side routes (`not_found_handling: "single-page-application"`).

### Cloudflare D1 (Serverless SQLite)
- Fast, low-latency relational database located at Cloudflare edge points of presence (including Mumbai `BOM` colocation).
- Complete schema migration managed via `database/migrations/0001_init.sql`.
- Indexed for ultra-fast query execution:
  - `idx_venues_zone` on `venues(zone_id, status)` for instant zone filtering.
  - `idx_menu_venue` on `menu_items(venue_id, status)` for menu lookups.
  - Foreign keys enforce relational integrity with cascading deletions on child tables (`venue_hours`, `menu_items`, `happy_hours`, `venue_tags`).
- D1 Operational Constraints:
  - Maximum 100 KB per SQL statement.
  - Transaction statements (`BEGIN TRANSACTION` and `COMMIT`) are omitted from migration files and import scripts because D1 executes batches in managed transactions.

### Edge Caching Strategy

| Resource Type | Cache Location | `Cache-Control` Header | Revalidation Strategy |
| :--- | :--- | :--- | :--- |
| Hashed Bundles (`/assets/*.js`, `*.css`) | Browser & Cloudflare Edge CDN | `public, max-age=31536000, immutable` | Instant cache bust via Vite content hashes. |
| Web Fonts (`/assets/*.woff2`) | Browser & Cloudflare Edge CDN | `public, max-age=31536000, immutable` | Permanent cache. |
| HTML Shell (`/index.html`) | Browser & Cloudflare Edge CDN | `public, max-age=0, must-revalidate` | Cloudflare ETag revalidation on every deploy. |
| Static Metadata (`/api/meta`, `/api/dry-days`) | Cloudflare Edge Cache | `public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400` | Revalidated asynchronously in background. |
| Dynamic Data (`/api/zones`, `/api/venues`) | Cloudflare Edge Cache | `public, max-age=60, s-maxage=300, stale-while-revalidate=600` | Short edge cache with stale-while-revalidate. |
| Write Requests (`/api/corrections`) | No Cache | `no-store, no-cache, must-revalidate` | Executed directly against primary D1 database. |

### Anti-Spam via Cloudflare Turnstile
- The community correction endpoint (`/api/corrections`) is protected by Cloudflare Turnstile.
- Validates a user's verification token with Cloudflare's siteverify API on the edge before persisting correction proposals to D1, preventing automated spam without user-facing CAPTCHAs.

---

## 7. Data Pipeline & Verification Architecture

Data published in PEG undergoes a rigorous 7-stage verification pipeline before reaching the production D1 database:

```mermaid
flowchart LR
    S0["Stage S0: Seed (OSM Overpass)"] --> S1["Stage S1: Extract (Candidate Extraction)"]
    S1 --> S2["Stage S2: Verify (Blind Dual Verification)"]
    S2 --> S3["Stage S3: Reconcile (Deterministic Merge)"]
    S3 --> S4["Stage S4: Adjudicate (Quarantine Resolver)"]
    S4 --> S5["Stage S5: Audit (Automated Anomaly Scan)"]
    S5 --> S6["Stage S6: Build DB (SQLite & Integrity Suite)"]
```

- **S0 (Seed)**: Overpass API queries OpenStreetMap for all hospitality nodes/ways within the 16 MMR zone boundary polygons.
- **S1 (Extract)**: Extracts candidate venue metadata, addresses, and online presences.
- **S2 (Verify)**: Secondary blind extraction from independent physical menus or direct primary sources.
- **S3 (Reconcile)**: Deterministic comparison. If fields match, the candidate is accepted. If fields conflict, the record is flagged for adjudication.
- **S4 (Adjudicate)**: Human-in-the-loop quarantine queue resolved by Soham.
- **S5 (Audit)**: Automated rule-based anomaly scans (e.g. verifying that pint price is between ₹100 and ₹900, verifying opening hours fit 00:00-24:00).
- **S6 (Build DB)**: Compiles verified records into `database/peg.db`, validates foreign key integrity, and produces D1-compliant SQL migration dumps.
