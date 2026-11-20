# Peg — Mumbai Bar Discovery, Hop Planning & Budget Planning

A free, open-source web application for discovering bars, planning multi-stop crawls, and budgeting nights out across 16 zones in Mumbai and the Mumbai Metropolitan Region (MMR).

[![Build Status](https://img.shields.io/badge/build-passing-brightgreen.svg)]()
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Cloudflare%20Workers-orange.svg)]()
[![Stack](https://img.shields.io/badge/stack-React%2018%20%7C%20TypeScript%20%7C%20Vite%20%7C%20D1-blue.svg)]()

---

## About Peg

Peg answers four core questions for a night out in Mumbai:
1. *"Where can I drink near me, open right now?"* — Fast spatial exploration with live open-now status, closing times, and dry-day warnings.
2. *"I have ₹2,000. What's the plan?"* — A budget planner applying actual Maharashtra alcohol VAT (10%) and food GST (5%/18%) with a bounded knapsack optimizer over verified drink prices.
3. *"Plan a hop for 4 friends across 3 bars."* — An itinerary optimizer computing travel estimates, happy-hour overlaps, and seamless navigation handoffs to Google Maps.
4. *"Split the bill / split the budget."* — Fair-share and equal bill splitting using the largest remainder rounding method so numbers always sum exactly.

Peg operates strictly as an informational guide and planner: it never takes payments, processes orders, or facilitates alcohol delivery. All data is backed by strict provenance, verified against multiple independent sources, and marked with verification timestamps.

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

The Peg name and brand identity are not covered by the MIT license.
