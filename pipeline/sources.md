# Data Sources & Provenance Registry — Peg Pipeline

> **Maintainer:** Soham  
> **Status:** Active  
> **Scope:** Multi-stage ingestion pipeline (`pipeline/`) for Mumbai Metropolitan Region (MMR) nightlife discovery.

This registry documents the approved external and digital data sources for the Peg data curation pipeline (Stages S0 through S6). All pipeline stages must adhere strictly to project operating principles:
- **Rule G1 (Never Fabricate Data):** Missing attributes must be stored as explicit `null`. Unverified data is never estimated, averaged, or guessed.
- **Rule G2 (Provenance on All Data):** Every extracted and published fact carries `source_type`, `source_ref`, `verified_at`, and `status`.
- **Rule G4 (Free Tier Only):** Zero paid external APIs; zero credit cards on file.
- **Rule G5 (Data Isolation):** All raw fetches, HTML/JSON captures, and intermediate candidate representations live strictly inside `dataset/` (gitignored). Code and schemas live in `pipeline/`.
- **Roadmap §7.3 (Extraction Contract):** Every candidate fact must carry an auditable evidence snippet with timestamp and confidence score.

---

## 1. Storage Layout & Raw Caching

All data touched by pipeline operations is isolated within `dataset/` per the following structure:

```
dataset/
├── raw/
│   ├── osm/
│   │   └── <YYYY-MM-DD>/          ← Raw Overpass API JSON responses per zone
│   ├── venue_official/
│   │   └── <YYYY-MM-DD>/          ← Raw HTML / menu assets from official venue sources
│   └── directories/
│       └── <YYYY-MM-DD>/          ← Raw directory snapshots for blind cross-verification
├── work/
│   ├── s0_seed.json               ← Stage S0 output: draft venues with ULIDs & OSM IDs
│   ├── s1_candidates.json         ← Stage S1 output: candidate facts (Agent A)
│   ├── s2_candidates.json         ← Stage S2 output: blind verification facts (Agent B)
│   ├── s3_reconciled.json         ← Stage S3 output: agreement set & quarantine queue
│   └── s4_adjudicated.json        ← Stage S4 output: resolved quarantine items
└── runs/
    └── <run_id>/                  ← Execution telemetry, stage timings, and statistics
```

### Raw Caching Policy
1. Every network request made by pipeline stages must check `dataset/raw/<source>/<YYYY-MM-DD>/` first.
2. If a raw capture for the target query exists from the same calendar day (or configurable cache TTL), the cached payload is parsed directly, avoiding redundant network egress.
3. Requests to external public infrastructure must be strictly throttled with respectful delays (minimum 1,000 ms between queries) and exponential backoff on HTTP 429/504 responses.

---

## 2. Approved Data Sources

### Source 1: OpenStreetMap (OSM) via Overpass API

- **Pipeline Stage:** Stage S0 (Geographic Seed & Discovery)
- **Source Type Identifier (`source_type`):** `osm`
- **Primary Endpoint:** `https://overpass-api.de/api/interpreter`
- **Mirror Fallback Endpoints:**
  - `https://maps.mail.ru/osm/tools/overpass/api/interpreter`
  - `https://overpass.kumi.systems/api/interpreter`
- **Licensing:** Open Database License (ODbL) v1.0. Attribution required in public UI (`OpenStreetMap contributors`).
- **Target Amenities:**
  - `amenity=bar`
  - `amenity=pub`
  - `amenity=biergarten`
  - `amenity=nightclub`
  - `brewery=yes` / `craft=brewery` / `microbrewery=yes`
- **Spatial Boundaries:**
  - Filtered by exact boundary polygons defined in `src/app/map/zones.geojson` (e.g. Bandra and Lower Parel for the 2-zone pilot).
- **Extracted Attributes:**
  - `osm_type`: Element type (`node`, `way`, `relation`).
  - `osm_id`: Integer identifier.
  - `name`: Venue title (normalized from `tags.name` or `tags['name:en']`).
  - `lat` & `lng`: Coordinates (node point or way/relation centroid).
  - `address`: Normalized street, suburb, house number, and postal code.
  - `website`: Official website URL from `tags.website` or `tags['contact:website']`.
  - `instagram`: Social profile handle/URL from `tags['contact:instagram']` or `tags.instagram`.
  - `tags`: Outdoor seating, rooftop, wheelchair accessibility, microbrewery hints.
- **Reliability Assessment:** High for spatial coordinates and physical existence; baseline for draft entity creation. Prices and menus are never sourced from OSM.

---

### Source 2: Venue Official Channels (Primary Extraction)

- **Pipeline Stage:** Stage S1 (Field Extraction — Agent A)
- **Source Type Identifier (`source_type`):** `venue_official`
- **Channels:**
  - Official venue websites and direct digital menus (e.g. `/menu`, PDF menus, hosted QR code ordering menus).
  - Official verified Instagram profiles (`instagram.com/<handle>`), highlight stories, and posted menu cards.
  - Official Facebook/Meta pages and direct announcements.
- **Extracted Attributes:**
  - Operating hours per day of week (in local Asia/Kolkata minutes from 00:00).
  - Indicative drink prices: Domestic lager pint, craft draft, draught pitchers, spirits (30ml / 60ml pegs), classic cocktails, mocktails.
  - Food menu prices: Bar snacks, appetizers, signature dishes.
  - Happy Hour windows: Start/end minutes, day of week bitmask (1..127), rule structure (`bogo`, `percent_off`, `flat_price`).
  - Tax profile indicators: Inclusive vs exclusive VAT/GST notices, statutory service charge policies.
- **Reliability Assessment:** Highest authoritative truth for menus, pricing, and operating hours.

---

### Source 3: Public Listing & Discovery Directories (Blind Verification)

- **Pipeline Stage:** Stage S2 (Blind Secondary Verification — Agent B)
- **Source Type Identifier (`source_type`):** `listing_directory`
- **Approved Directories:**
  - Zomato (public venue listing & user-uploaded menu photographs).
  - Swiggy Dineout (public dining portal & offer terms).
  - EazyDiner (public deal and menu directory).
  - Google Maps & Google Places (public links, verified operating hours, address details).
- **Extracted Attributes:**
  - Independent operating hour blocks.
  - Cost for two estimate (`cost_for_two_inr`).
  - Corroborating menu prices for key benchmark items (pint, peg30, cocktails).
  - Happy hour discount policies.
- **Reliability Assessment:** Secondary corroboration. Must be fetched independently by Agent B without prior exposure to Agent A's values (Blind Dual Verification).

---

## 3. Extraction & Evidence Contract

Every candidate value emitted by extractors must adhere to the Roadmap §7.3 JSON schema:

```json
{
  "venue_ref": "osm:node/123456",
  "fields": [
    {
      "field": "menu_item",
      "value": {
        "category": "beer",
        "name": "Toit Basmati Blonde Pint",
        "serving": "pint",
        "volume_ml": 473,
        "price_inr": 350,
        "includes_tax": null
      },
      "evidence": {
        "kind": "url",
        "ref": "https://example.com/menu",
        "snippet": "Toit Basmati Blonde (Pint 473ml) - Rs. 350 (Taxes extra)",
        "captured_at": "2026-11-23T12:00:00Z"
      },
      "confidence": 0.95
    }
  ],
  "unknowns": ["happy_hours"]
}
```

### Non-Negotiable Extraction Rules:
1. **Digit-for-digit Price Fidelity:** Prices must be transcribed exact-digit from evidence. No currency conversions, rounding, or GST estimation during extraction.
2. **Unsupported Fields in `unknowns`:** If an attribute cannot be substantiated by direct text/image evidence, it must be declared in `unknowns` and set to `null`.
3. **Dual Agreement Publish Gate:** Any price must be corroborated by two independent agreeing sources, or the venue's own official menu plus blind verification, or human sign-off (`verified_by = 'human'`). Disputed facts are quarantined in Stage S3.
