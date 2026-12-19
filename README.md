# مفتاح · Miftah

**Arabic-first listings platform for apartments in Egypt — filters, price-per-sqm comparison per district, saved searches, and alerts when a matching listing appears.**

Live: **https://22joeuni.github.io/miftah-listings/**

> **Data honesty first.** The listings you see are a **clearly-labelled demo dataset** (`is_demo = true`, a «تجريبي» badge on every card, a banner on the site). No Egyptian listings source allows automated access — Aqarmap, OLX and Property Finder all forbid scraping in their terms — so this project does not scrape them. What *is* real: the database, the auth, the saved searches, the alerts, the cron, and the district/site data pulled live from OpenStreetMap and the World Bank. Full breakdown on the site's «شفافية البيانات» page.

---

## What actually runs

| Layer | What it does | Where |
| --- | --- | --- |
| **Database** | Postgres with 7 tables + 2 views, RLS on everything | Supabase (live project) |
| **Auth** | Magic-link sign-in; a visitor can save a search that persists in the DB | Supabase Auth |
| **Collector** | OSM amenity counts per district, World Bank indicators, demo-listing rotation, alert matching | `collector/collect.py` |
| **Schedule** | Every 6 hours + manual dispatch; each run writes a row to `collector_runs` | GitHub Actions (`.github/workflows/collect.yml`) |
| **Front end** | Static HTML/CSS/JS reading Supabase directly with the publishable key under RLS | GitHub Pages |
| **Alerts** | New listing × saved search → row in `alerts` → shown on the dashboard | collector + dashboard |

Nothing on the site reads a committed JSON file: every number comes from a `select` against the live database.

## Pages

- `index.html` — hero, live stats, filter bar (purpose, district, price band, size, rooms, sort), listing grid, price-per-sqm comparison chart, district cards with real OSM amenity counts.
- `listing.html?id=<slug>` — single listing, price-per-sqm vs the district median, district amenities, similar listings.
- `dashboard.html` — saved searches and alerts for the signed-in user (RLS-scoped), plan status.
- `plans.html` — three plans, monthly/yearly toggle; subscribing writes to `subscribers` with `status = 'demo'` (no payment anywhere).
- `data.html` — the honesty page: what is live, what is seeded, the pipeline, and the last collector runs read from the database.

## Schema

```
areas(id, name_ar, city_ar, lat, lon, schools, hospitals, pharmacies, restaurants,
      cafes, banks, supermarkets, parks, metro_stations, osm_updated_at, …)
listings(id, slug, title_ar, purpose, property_type, area_id, price, size_sqm,
         price_per_sqm (generated), rooms, bathrooms, finishing, features[], art_seed,
         source, is_demo, posted_at, status, …)
saved_searches(id, user_id → auth.users, name, purpose, area_id, min_price, max_price,
               min_size, rooms, filters jsonb, alerts_enabled, last_matched_at)
alerts(id, user_id, saved_search_id, listing_id, created_at, read_at, unique(saved_search_id, listing_id))
subscribers(id, user_id, email, plan, billing, status)
collector_runs(id, started_at, finished_at, status, listings_inserted, alerts_created, …)
market_indicators(indicator, name_ar, value, unit, year, source, source_url)
```

Views: `area_market` (median price/sqm, median rent, counts, amenities per district), `public_stats` (counters for the hero).

### Row Level Security

- `areas`, `listings`, `market_indicators`, `collector_runs` → **SELECT for anon + authenticated**, no write policy at all (writes happen as the table owner / service role).
- `saved_searches` → CRUD restricted to `user_id = auth.uid()`.
- `alerts` → SELECT/UPDATE for `user_id = auth.uid()`; inserts only from the collector.
- `subscribers` → INSERT for visitors, SELECT only for your own row.
- The publishable key shipped in `assets/config.js` can therefore only read the catalogue and touch the caller's own rows.

## The collector

```bash
DATABASE_URL="postgresql://…" python collector/collect.py
```

Four real jobs per run:

1. **OpenStreetMap** — one Overpass query per district (23 districts, 1.2–4 km radius) counting schools, universities, hospitals, pharmacies, restaurants, cafés, banks, supermarkets, parks and metro stations. Data © OpenStreetMap contributors, ODbL.
2. **World Bank** — population, urban population share, urban growth, inflation and GDP per capita for Egypt, with the indicator year recorded.
3. **Demo catalogue** — seeds ~150 records once, then adds a handful of new ones every run and archives anything older than 60 days, so the cron is visible in the UI. Every row carries `source = 'demo'`, `is_demo = true`.
4. **Alerts** — for each saved search, finds listings created since `last_matched_at` that match its filters and writes `alerts` rows (idempotent via the unique constraint).

Each run opens and closes a `collector_runs` row with counts, and marks itself `partial` if OSM or the World Bank is unreachable rather than failing silently.

## Tech

Python 3 (stdlib `urllib` + `psycopg2`), Postgres/Supabase, Supabase Auth, GitHub Actions, vanilla HTML/CSS/JS with `supabase-js` v2, GitHub Pages. Cover art is generated as inline SVG from a per-listing seed — no stock photos pretending to be listings.

## Local development

```bash
# any static server works; the front end only needs assets/config.js
python3 -m http.server 8080
```

The Supabase URL and publishable key live in `assets/config.js`. To point at another project, apply `supabase/schema.sql` first, then set both values.

## Roadmap

- Real listings once a source with an API or written permission is available (a broker feed, or a partner with a data agreement).
- Email/Telegram delivery for alerts (the `alerts` table already carries a `channel` column).
- Price history per district instead of a single median.

---

Built by [22joeuni](https://github.com/22joeuni) as a portfolio piece: a second product next to [فرصة](https://github.com/22joeuni/forsa-jobs), sharing the same design system but a different domain and a real backend.
