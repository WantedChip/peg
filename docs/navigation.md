# PEG — Navigation & Routing Specification

This document defines the complete site route map, deep-linking rules, URL query/hash parameter specifications, and core user flow walkthroughs for PEG.

---

## 1. Routing Architecture & Philosophy

PEG is built as a client-side Single-Page Application (SPA) powered by React Router, served globally from Cloudflare Workers and Static Assets.

### Core Principles
1. **Clean, Predictable URLs**: Human-readable paths for all major sections of the site.
2. **Deterministic Deep-Linking**: Any venue, filtered search state, or custom itinerary can be directly bookmarked or shared via URL.
3. **Zero-Tracker Privacy**: User location, temporary search filters, and party configurations are maintained strictly in memory or encoded in standard URL query parameters and hash fragments. No tracking parameters (e.g. `utm_*`, `fbclid`, session IDs) are collected or persisted.
4. **On-Device Plan Sharing**: Complex itineraries, budget configurations, and bill split allocations are encoded in compact URL hash fragments (`#plan=...`). Because hash fragments are never sent to the server in HTTP requests, user plans remain 100% private and stored solely on client devices.

---

## 2. Full Site Route Map

The application consists of three main route tiers: Public Editorial/Landing (`/`), Static Informative & Legal Pages (`/about`, `/data`, `/privacy`, `/terms`, `/legal`), and the Product Application Shell (`/app/*`).

```
https://peg.mishrasoham.com/
├── /                     ← Landing Page (editorial presentation, interactive demo, GSAP/Lenis)
├── /app                  ← Product Application Shell (MapLibre vector map + sliding bottom sheet)
│   ├── /app              ← Default Explore view (all zones, active happy hours, search bar)
│   ├── /app/explore      ← Explicit Explore & Spatial Discovery tab
│   ├── /app/venue/:id    ← Direct Venue Detail view (sheet expanded, full menu, timings, tax info)
│   ├── /app/budget       ← Bounded Knapsack Budget Optimizer
│   ├── /app/hop          ← Multi-Stop Hop & Bar Crawl Planner
│   └── /app/split        ← Fair-Share Bill Splitter & Rounding Calculator
├── /about                ← Product mission, scope (16 Mumbai zones), independent methodology
├── /data                 ← Data provenance (S0–S6 pipeline), accuracy standards, community corrections
├── /privacy              ← Cookieless, zero-tracker, zero personal data storage policy
├── /terms                ← Informational use disclaimer, Maharashtra legal drinking age (21/25)
├── /legal                ← Health warnings, responsible drinking, helpline directory, MIT license
└── *                     ← 404 Not Found fallback (with quick links back to / and /app)
```

### Route Definitions & Components

| Route Path | View / Component | Purpose & Description |
| :--- | :--- | :--- |
| `/` | `Landing.tsx` | High-impact editorial landing page with custom typography, brand introduction, interactive sample calculators, feature overview, and CTA buttons to `/app`. Uses isolated Lenis smooth scroll and GSAP animations. |
| `/app` | `AppLayout` (`/app/explore`) | Primary nightlife exploration shell. Dual-layer responsive interface: persistent MapLibre GL map layer below, and draggable bottom sheet (mobile) or split side panel (desktop) containing searchable venue listings and zone filters. |
| `/app/venue/:id` | `VenueDetailModal` | Deep-linked venue view. Expands the bottom sheet to display full verified beverage and food menus, Happy Hour schedule windows, calculated tax-inclusive prices, verified sources, and community correction reporting trigger. |
| `/app/budget` | `BudgetPlannerScreen` | Budget optimization tool. Users enter their total spend target (in INR), group size, and drink/food category preferences; runs an on-device bounded knapsack algorithm to maximize drinks within budget. |
| `/app/hop` | `HopPlannerScreen` | Crawl route optimizer. Computes travel time matrices, route permutations, and optimal stop sequencing across 2 to 5 venues within or across adjacent zones. Provides Google Maps navigation handoff and late-night transit advice. |
| `/app/split` | `BillSplitterScreen` | Fair-share bill splitter. Computes exact per-person contributions from joint orders with Maharashtra tax breakdowns and largest-remainder integer INR rounding. |
| `/about` | `About.tsx` | Explains what PEG is: an independent, non-commercial guide to Mumbai nightlife covering 16 zones. Details the problem with ad-driven aggregator apps and the commitment to verified facts. |
| `/data` | `Data.tsx` | Transparency report documenting the multi-stage ingestion and verification pipeline (S0 through S6), provenance metadata fields, OpenStreetMap attribution, and correction workflows. |
| `/privacy` | `Privacy.tsx` | Formal cookieless privacy policy. Explains zero analytics trackers, on-device client geolocation handling, and URL hash plan privacy. |
| `/terms` | `Terms.tsx` | Terms of service: informational use disclaimer, "as-is" data warranty disclaimer, Maharashtra drinking age compliance (21 for beer/wine, 25 for spirits), and venue right of admission. |
| `/legal` | `Legal.tsx` | Statutory notices: public health warnings against drink-driving, emergency helpline numbers in Mumbai, MIT license attribution, and third-party data credits. |
| `*` | `NotFound.tsx` | Catch-all 404 handler for unknown URLs. Renders friendly error screen with navigation links back to `/` and `/app`. |

---

## 3. URL Query Parameters & Deep-Linking Rules

State that alters list filtering, map framing, or view modes is encoded in standard search query parameters. This ensures that users can share or bookmark exact search results.

### Query Parameters

| Parameter | Type / Format | Example | Behavior & Constraints |
| :--- | :--- | :--- | :--- |
| `?z=` | String (Zone Slug) | `?z=bandra-west` | Filters the venue listing to the specified zone. Centers and zooms the MapLibre map on the zone polygon centroid. Valid slugs include `bandra-west`, `lower-parel`, `andheri-west`, `colaba`, `juhu`, `bkc`, etc. |
| `?open=1` | Flag (`1` or `0`) | `?open=1` | When set to `1`, filters out venues that are currently closed based on Asia/Kolkata current time, taking into account Indian Standard Time (IST) post-midnight rollover (e.g. venues open until 01:30 AM or 03:00 AM). |
| `?hh=1` | Flag (`1` or `0`) | `?hh=1` | When set to `1`, filters only venues with an active Happy Hour discount or 1+1 deal right now at the current day and minute. |
| `?q=` | String (URI Encoded) | `?q=toit` | Full-text query string. Filters venues whose name, address, brand offerings, or curated tags match the keyword. |
| `?cat=` | String (Category) | `?cat=beer` | Filter by drink category: `beer`, `cocktails`, `whisky`, `gin`, `wine`, or `food`. |
| `?sort=` | Enum | `?sort=price_asc` | Sort ordering for the venue list: `distance` (requires user location), `price_asc` (cheapest pint first), `rating` (curated/verified), or `open_now`. Default is `distance` when location is available, otherwise `price_asc`. |
| `?v=` | String (Venue ID) | `?v=v_toit_lower_parel` | Opens the venue detail bottom sheet directly while preserving the underlying search filters and map state. |

### Query Parameter Combination Rules
- Multiple query parameters can be chained together:
  ```
  /app?z=bandra-west&open=1&hh=1&cat=beer
  ```
  *(Meaning: Venues in Bandra West that are currently open, currently running a Happy Hour, offering craft or commercial beer).*
- Parameter order is normalized alphabetically by client router hooks to avoid redundant cache entries.
- Unknown or invalid parameters are ignored gracefully without throwing runtime errors.

---

## 4. Plan Hash Strings (`#plan=...`)

Complex, multi-variable user states (such as customized knapsack budget baskets, multi-stop hop itineraries, and bill split allocations) are serialized into the URL hash fragment.

### Why Hash Fragments?
- **Zero Server Exposure**: The HTTP specification mandates that browser hash fragments (`#...`) are never transmitted to the host server in HTTP request headers. Cloudflare Workers and access logs never receive user itinerary data or bill splits.
- **Permanent & Portable**: Users can copy the URL and send it to friends over WhatsApp, iMessage, or email. Opening the link instantly hydrates the recipient's local state.

### Serialization Schema
The hash parameter format is:
```
/app/budget#plan=<base64url_payload>
/app/hop#plan=<base64url_payload>
/app/split#plan=<base64url_payload>
```

#### Payload Structure (JSON before compression / base64url encoding):
```json
{
  "t": "hop",                     // Tool type: "budget" | "hop" | "split"
  "v": 1,                         // Schema version
  "z": "bandra-west",             // Zone context
  "s": ["v_subko", "v_effingut"], // Ordered array of venue IDs (stops)
  "b": 3500,                      // Total budget target in INR (optional)
  "p": 4,                         // Party size (optional)
  "i": [                          // Itemized selections (optional)
    { "vid": "v_effingut", "mid": "m_hefe_500", "q": 2 },
    { "vid": "v_effingut", "mid": "m_nachos", "q": 1 }
  ]
}
```

### Deserialization & Error Handling
1. On initial mount of `/app/*`, the router checks `window.location.hash`.
2. If `#plan=` is present, the string is parsed using the `src/core/shareLink.ts` engine.
3. If valid, the state is injected into the corresponding Zustand store (`budgetStore`, `hopStore`, or `splitterStore`), and the active tab opens automatically.
4. If invalid or corrupted, a subtle notification ("Shared plan could not be loaded; displaying default view") is surfaced to the user, and the invalid hash is cleared without crashing the application.

---

## 5. User Flow Walkthroughs

### Flow 1: Casual Discovery & Happy Hour Hunting
*Goal: A user wants to find a spot in Lower Parel that is open right now with active happy hours for craft beer.*

```mermaid
flowchart TD
    Landing["Landing Page (/)"] -->|"Click 'Launch App'"| AppShell["/app Explore Shell"]
    AppShell -->|"Select Zone Chip 'Lower Parel'"| FilterZone["URL: /app?z=lower-parel"]
    FilterZone -->|"Toggle 'Open Now' & 'Happy Hour'"| FilterActive["URL: /app?z=lower-parel&open=1&hh=1"]
    FilterActive -->|"Map highlights Lower Parel polygon; List updates"| VenueCard["Click Venue Card"]
    VenueCard -->|"Sheet expands; URL: /app/venue/v_toit_lower_parel"| VenueDetail["Inspect Menu, Tax-Inclusive Pint Prices & Verified Happy Hour Rules"]
    VenueDetail -->|"Find Discrepancy?"| ReportCorrection["Click 'Report Correction' -> Opens Turnstile Form"]
```

1. **Entry**: User visits `https://peg.mishrasoham.com/` and clicks the primary CTA button "Launch App" (or "Explore Mumbai").
2. **Landing to App Navigation**: The browser transitions smoothly to `/app`. MapLibre initializes, framing the 16 Mumbai nightlife zones.
3. **Filtering**:
   - User selects the **"Lower Parel"** zone chip (`?z=lower-parel`).
   - User taps the **"Open Now"** filter button (`&open=1`). The app evaluates the current IST time (e.g. Friday 18:45) against `venue_hours` records.
   - User taps the **"Happy Hour"** filter button (`&hh=1`). The list narrows to venues whose `happy_hours` mask matches Friday between 17:00 and 20:00.
4. **Venue Inspection**: User clicks on "Toit Brewery". The bottom sheet slides up to reveal:
   - Base menu prices vs. effective calculated prices (including Maharashtra 10% VAT on alcohol and 5% GST on food).
   - Exact happy hour window ("Buy 1 Get 1 on all craft brews until 8:00 PM").
   - Data provenance tag: "Verified via physical menu on 2026-11-15".
5. **Action**: User taps "Get Directions", opening the venue location directly in Google Maps.

---

### Flow 2: Strict Budget Planning for a Group
*Goal: A group of 4 friends has a strict pool of ₹5,000 for Friday night drinks and food in Bandra West.*

```mermaid
flowchart TD
    App["/app"] -->|"Navigate to 'Budget' Tab"| BudgetScreen["/app/budget"]
    BudgetScreen -->|"Input Budget: ₹5,000 | Group: 4 | Zone: Bandra West"| InputParams["Set Category Weights: 70% Beer, 30% Finger Food"]
    InputParams -->|"Run Optimizer"| KnapsackAlgo["Core Engine: Bounded Knapsack with Maharashtra Tax"]
    KnapsackAlgo -->|"Output Result"| ItemizedReceipt["Itemized Receipt: 8 Craft Pints + 2 Portions Fries = ₹4,820 incl. tax"]
    ItemizedReceipt -->|"Lock preferred items or re-run"| Adjust["Lock & Adjust Items"]
    Adjust -->|"Click 'Share Plan'"| GenerateShare["Generates /app/budget#plan=..."]
    GenerateShare -->|"Send to WhatsApp Group"| FriendsHydrate["Friends open link -> Exact receipt hydrates on their phones"]
```

1. **Entry**: User taps the **Budget** tab in the bottom navigation bar (`/app/budget`).
2. **Input Parameters**:
   - Budget target: `₹5,000`.
   - Party size: `4 people`.
   - Preferred zone: `Bandra West`.
   - Preference sliders: Drinks (75%), Food (25%).
3. **Computation**: The pure domain engine `src/core/budget.ts` solves a multi-choice bounded knapsack problem:
   - Computes effective prices using `src/core/tax.ts` (adding 10% VAT on alcohol and 5% GST on food).
   - Identifies the combination of drinks and sharing platters that maximizes value without exceeding ₹5,000.
4. **Itemized Receipt**: The UI renders an itemized breakdown:
   - Subtotal: ₹4,300
   - Maharashtra VAT (10% on alcohol): ₹320
   - GST (5% on food): ₹55
   - Total Estimated Bill: **₹4,675** (Leaves ₹325 buffer for service charge or tips).
5. **Sharing**: User clicks "Share Plan". The app encodes the parameters into `/app/budget#plan=...` and invokes `navigator.share` or copies to clipboard for WhatsApp sharing.

---

### Flow 3: Multi-Stop Hop (Bar Crawl) Planning
*Goal: 3 colleagues want a 3-stop craft beer crawl across Bandra West on Saturday night without backtracking.*

```mermaid
flowchart TD
    App["/app"] -->|"Navigate to 'Hop' Tab"| HopScreen["/app/hop"]
    HopScreen -->|"Select Zone: Bandra West | Duration: 4 Hours"| HopConfig["Select Venues or Click 'Surprise Me' (Curated Preset)"]
    HopConfig -->|"Select 3 Venues: Doolally -> Effingut -> Toto's Garage"| Solver["Route Permutation Engine (src/core/hop.ts)"]
    Solver -->|"Calculates Walking/Cab Matrix"| OptimizedTimeline["Timeline: Stop 1 (19:00) -> Stop 2 (20:30) -> Stop 3 (22:15)"]
    OptimizedTimeline -->|"Interactive Map Preview"| RouteMap["MapLibre displays numbered pins and route polyline"]
    RouteMap -->|"Transit Handoff"| OutboundLink["'Navigate Next Stop' launches Google Maps turn-by-turn directions"]
```

1. **Entry**: User selects the **Hop** tab (`/app/hop`).
2. **Configuration**:
   - Zone: `Bandra West`.
   - Target stops: `3 stops`.
   - Preset selector: "Craft Beer Crawl" or manual selection of venues from the map.
3. **Route Optimization**: The algorithm (`src/core/hop.ts`):
   - Computes the distance matrix between candidate venues.
   - Evaluates opening hours to ensure each venue is open during its scheduled visit window.
   - Arranges the order to minimize total travel time (e.g. Stop 1: Subko Crafters, Stop 2: Doolally Taproom, Stop 3: Toto's Garage).
4. **Route Schedule & Map View**:
   - Displays timeline cards indicating arrival time, dwell time (e.g. 75 minutes), and estimated transit time between stops (e.g. 8-minute walk or 4-minute auto-rickshaw).
   - MapLibre renders numbered sequence pins with connection polylines.
5. **Execution**: At each stop, the user taps "Next Stop", which triggers an external deep link: `https://www.google.com/maps/dir/?api=1&destination=lat,lng`.

---

### Flow 4: Fair-Share Bill Splitting
*Goal: After a night out across 2 stops, 5 friends need to split the bill fairly. Two people only drank beer, one had cocktails, and two shared food.*

```mermaid
flowchart TD
    App["/app"] -->|"Navigate to 'Split' Tab"| SplitScreen["/app/split"]
    SplitScreen -->|"Select Hop Plan or Enter Custom Totals"| BillInput["Enter Stop 1 & Stop 2 Final Amounts"]
    BillInput -->|"Add Members: Alice, Bob, Charlie, Dan, Eve"| AssignItems["Assign Items / Rounds to Specific People"]
    AssignItems -->|"Run Split Engine (src/core/split.ts)"| RoundingEngine["Largest Remainder Integer INR Rounding Engine"]
    RoundingEngine -->|"Generate Summary"| OutputSummary["Alice: ₹1,120 | Bob: ₹1,120 | Charlie: ₹1,640 | Dan: ₹860 | Eve: ₹860 = Total ₹5,600"]
    OutputSummary -->|"Click 'Copy WhatsApp Summary'"| Clipboard["Copies formatted text summary + link back to app"]
```

1. **Entry**: User navigates to `/app/split`. If coming from a Hop plan, venue stops and estimated totals pre-populate automatically.
2. **Bill Input**:
   - Venue 1 bill: ₹3,200.
   - Venue 2 bill: ₹2,400.
   - Total group spend: ₹5,600.
3. **Allocation**:
   - Group members: Alice, Bob, Charlie, Dan, Eve.
   - Dan and Eve drank only mocktails/soft drinks and shared appetizers.
   - Charlie had premium single malts.
   - Alice and Bob drank draft beers.
4. **Computation & Fair Rounding**:
   - Pure domain logic in `src/core/split.ts` calculates proportionate shares including shared taxes and optional tips.
   - Applies the **Largest Remainder Method** to ensure every person owes an integer rupee amount, guaranteeing `sum(individual_shares) === total_bill` with zero rounding loss or floating-point discrepancy.
5. **Summary Generation**:
   - Generates a neat, readable breakdown for messaging apps:
     ```text
     🍻 PEG Bill Split — Friday Night Bandra
     Total Bill: ₹5,600 across 2 stops

     • Alice:   ₹1,120
     • Bob:     ₹1,120
     • Charlie: ₹1,640
     • Dan:     ₹860
     • Eve:     ₹860

     Check the full breakdown here:
     https://peg.mishrasoham.com/app/split#plan=...
     ```
   - User taps "Copy Summary" or "Share to WhatsApp".
