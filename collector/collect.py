#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
مفتاح (Miftah) — collector
==========================

Runs on a GitHub Actions cron (.github/workflows/collect.yml) and does four
real jobs against the live Supabase database:

1. Refreshes every district's amenity counts from OpenStreetMap through the
   Overpass API (ODbL, automated access allowed with attribution).
2. Refreshes Egypt market indicators from the World Bank open API.
3. Maintains the demo listing set: it seeds it once, adds a few new records on
   every run so the refresh is visible, and archives stale ones. Every row it
   writes is marked `is_demo = true` and `source = 'demo'`; the site labels
   those rows and never presents them as live listings.
4. Turns saved searches into alerts: any listing that matches a saved search
   since that search last ran gets an `alerts` row, which the dashboard shows.

Writes go straight to Postgres (the project's connection string) so the
collector can insert into tables that have no public write policy at all.

Environment
-----------
DATABASE_URL    postgres connection string (GitHub Actions secret)
GITHUB_SHA      optional, recorded on the run row
TRIGGER_SOURCE  optional: cron | manual | local

Exit code 0 for ok/partial, 1 for failed.
"""

from __future__ import annotations

import hashlib
import json
import os
import random
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

import psycopg2
import psycopg2.extras

DATABASE_URL = os.environ.get("DATABASE_URL", "")
GITHUB_SHA = os.environ.get("GITHUB_SHA", "")
TRIGGER_SOURCE = os.environ.get("TRIGGER_SOURCE", "cron")

USER_AGENT = "MiftahCollector/1.0 (portfolio demo; +https://github.com/22joeuni/miftah-listings)"
OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
WORLD_BANK = "https://api.worldbank.org/v2/country/EGY/indicator/{code}?format=json&per_page=5"

# --------------------------------------------------------------------------- #
# Districts. Coordinates are district centroids; the collector counts OSM
# amenities inside osm_radius_m of each one.
# --------------------------------------------------------------------------- #
AREAS = [
    # id,            name_ar,        name_en,        city_ar,   lat,      lon,     radius
    ("nasr-city",     "مدينة نصر",     "Nasr City",     "القاهرة", 30.0511, 31.3656, 2200),
    ("maadi",         "المعادي",       "Maadi",         "القاهرة", 29.9603, 31.2569, 2000),
    ("heliopolis",    "مصر الجديدة",   "Heliopolis",    "القاهرة", 30.0911, 31.3326, 2000),
    ("zamalek",       "الزمالك",       "Zamalek",       "القاهرة", 30.0606, 31.2197, 1200),
    ("downtown",      "وسط البلد",     "Downtown",      "القاهرة", 30.0444, 31.2357, 1400),
    ("new-cairo",     "التجمع الخامس", "New Cairo",     "القاهرة", 30.0074, 31.4913, 3000),
    ("shorouk",       "الشروق",        "Shorouk",       "القاهرة", 30.1453, 31.6225, 2500),
    ("obour",         "العبور",        "Obour",         "القاهرة", 30.2158, 31.4706, 2500),
    ("helwan",        "حلوان",         "Helwan",        "القاهرة", 29.8414, 31.3008, 2500),
    ("shubra",        "شبرا الخيمة",   "Shubra",        "القاهرة", 30.1286, 31.2422, 2200),
    ("rehab",         "الرحاب",        "Rehab",         "القاهرة", 30.0611, 31.4919, 1800),
    ("sheikh-zayed",  "الشيخ زايد",    "Sheikh Zayed",  "الجيزة",  30.0167, 30.9667, 2800),
    ("october",       "٦ أكتوبر",      "6th of October", "الجيزة", 29.9720, 30.9440, 2800),
    ("haram",         "الهرم",         "Haram",         "الجيزة",  29.9900, 31.1800, 2200),
    ("dokki",         "الدقي",         "Dokki",         "الجيزة",  30.0380, 31.2100, 1400),
    ("mohandessin",   "المهندسين",     "Mohandessin",   "الجيزة",  30.0596, 31.2019, 1500),
    ("smouha",        "سموحة",         "Smouha",        "الإسكندرية", 31.2156, 29.9553, 1800),
    ("sidi-gaber",    "سيدي جابر",     "Sidi Gaber",    "الإسكندرية", 31.2192, 29.9450, 1500),
    ("agami",         "العجمي",        "Agami",         "الإسكندرية", 31.1000, 29.7800, 3000),
    ("montazah",      "المنتزه",       "Montazah",      "الإسكندرية", 31.2889, 30.0167, 2500),
    ("el-alamein",    "العلمين الجديدة", "New Alamein",  "مطروح",   30.8400, 28.9500, 3500),
    ("ain-sokhna",    "العين السخنة",  "Ain Sokhna",    "السويس",  29.6000, 32.3300, 4000),
    ("new-admin",     "العاصمة الإدارية", "New Capital", "القاهرة", 30.0131, 31.7445, 3500),
]

# EGP per square metre for a sale, and the monthly-rent multiple of the sale price
PRICE_BANDS = {
    "nasr-city": (24000, 40000), "maadi": (30000, 58000), "heliopolis": (28000, 52000),
    "zamalek": (60000, 105000), "downtown": (32000, 62000), "new-cairo": (36000, 75000),
    "shorouk": (20000, 33000), "obour": (14000, 23000), "helwan": (9000, 16000),
    "shubra": (11000, 19000), "rehab": (26000, 42000), "sheikh-zayed": (34000, 64000),
    "october": (22000, 40000), "haram": (14000, 24000), "dokki": (36000, 62000),
    "mohandessin": (42000, 72000), "smouha": (22000, 40000), "sidi-gaber": (19000, 32000),
    "agami": (14000, 32000), "montazah": (26000, 46000), "el-alamein": (32000, 78000),
    "ain-sokhna": (18000, 38000), "new-admin": (28000, 60000),
}

FINISHINGS = ["سوبر لوكس", "لوكس", "نصف تشطيب", "تشطيب كامل", "متشطبة بالكامل"]
FEATURES = [
    "أسانسير", "جاراج", "أمن 24 ساعة", "بلكونة", "مطبخ مجهز", "تكييف",
    "دش مركزي", "حديقة خاصة", "غرفة خدم", "إنتركم", "سطح خاص", "مسبح",
    "جيم", "قريب من المترو", "فيو مفتوح", "عداد كهرباء مستقل",
]
DESC_OPENERS = [
    "شقة بحالة ممتازة في موقع حيوي، قريبة من الخدمات والمواصلات.",
    "وحدة جاهزة للسكن فورًا، تشطيب حديث وإضاءة طبيعية طول اليوم.",
    "عقار في كمبوند هادئ، أمن على مدار الساعة ومساحات خضراء.",
    "شقة عملية مناسبة للأسرة، غرف واسعة ومطبخ مجهز.",
    "وحدة في برج حديث بأسانسير، قريبة من المدارس والمراكز التجارية.",
]
DESC_CLOSERS = [
    "المعاينة متاحة بموعد مسبق.",
    "السعر قابل للتفاوض لجدية الشراء.",
    "الوحدة خالية وجاهزة للتسليم.",
    "مناسبة للسكن أو الاستثمار طويل الأمد.",
    "البيانات تجريبية وتُستخدم لعرض شكل المنصة.",
]


def log(*parts):
    print("[miftah]", *parts, flush=True)


def http_get(url, timeout=45):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


# --------------------------------------------------------------------------- #
# 1. OpenStreetMap amenity counts
# --------------------------------------------------------------------------- #
AMENITY_QUERY = """[out:json][timeout:60];
(
  node(around:{r},{lat},{lon})[amenity~"^(school|university|college|hospital|clinic|pharmacy|restaurant|cafe|bank|marketplace|park|kindergarten)$"];
  node(around:{r},{lat},{lon})[shop=supermarket];
  node(around:{r},{lat},{lon})[leisure=park];
  node(around:{r},{lat},{lon})[railway=station][station=subway];
);
out tags;"""


def osm_counts(lat, lon, radius):
    query = AMENITY_QUERY.format(r=radius, lat=lat, lon=lon)
    payload = urllib.parse.urlencode({"data": query}).encode()
    last_error = None
    for endpoint in OVERPASS_ENDPOINTS:
        try:
            req = urllib.request.Request(
                endpoint, data=payload,
                headers={"User-Agent": USER_AGENT, "Content-Type": "application/x-www-form-urlencoded"},
            )
            with urllib.request.urlopen(req, timeout=90) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            counts = {"schools": 0, "universities": 0, "hospitals": 0, "pharmacies": 0,
                      "restaurants": 0, "cafes": 0, "banks": 0, "supermarkets": 0,
                      "parks": 0, "metro_stations": 0}
            for el in data.get("elements", []):
                tags = el.get("tags", {})
                amenity = tags.get("amenity")
                if amenity == "school" or amenity == "kindergarten":
                    counts["schools"] += 1
                elif amenity in ("university", "college"):
                    counts["universities"] += 1
                elif amenity in ("hospital", "clinic"):
                    counts["hospitals"] += 1
                elif amenity == "pharmacy":
                    counts["pharmacies"] += 1
                elif amenity == "restaurant":
                    counts["restaurants"] += 1
                elif amenity == "cafe":
                    counts["cafes"] += 1
                elif amenity == "bank":
                    counts["banks"] += 1
                elif tags.get("shop") == "supermarket" or amenity == "marketplace":
                    counts["supermarkets"] += 1
                elif amenity == "park" or tags.get("leisure") == "park":
                    counts["parks"] += 1
                elif tags.get("railway") == "station" and tags.get("station") == "subway":
                    counts["metro_stations"] += 1
            return counts
        except Exception as exc:  # noqa: BLE001 - try the next mirror
            last_error = exc
            log("overpass mirror failed:", endpoint, repr(exc)[:120])
    raise RuntimeError(f"all overpass mirrors failed: {last_error!r}")


# --------------------------------------------------------------------------- #
# 2. World Bank indicators
# --------------------------------------------------------------------------- #
INDICATORS = [
    ("SP.POP.TOTL", "عدد السكان", "Population, total", "نسمة"),
    ("SP.URB.TOTL.IN.ZS", "نسبة سكان الحضر", "Urban population (% of total)", "%"),
    ("SP.URB.GROW", "نمو سكان الحضر", "Urban population growth (annual)", "%"),
    ("EG.CPI.TOTL.ZG", "التضخم السنوي", "Inflation, consumer prices (annual)", "%"),
    ("NY.GDP.PCAP.CD", "الناتج المحلي للفرد", "GDP per capita (current US$)", "US$"),
]


def world_bank_rows():
    rows = []
    for code, name_ar, name_en, unit in INDICATORS:
        try:
            payload = None
            for attempt in range(4):
                try:
                    payload = http_get(WORLD_BANK.format(code=code))
                    break
                except Exception:
                    time.sleep(4 + attempt * 3)   # the World Bank API 502s in bursts
            if payload is None:
                raise RuntimeError("world bank unavailable")
            series = payload[1] if isinstance(payload, list) and len(payload) > 1 else []
            latest = next((p for p in series if p.get("value") is not None), None)
            if not latest:
                log("no value for", code)
                continue
            rows.append((
                code, name_ar, name_en, float(latest["value"]), unit, int(latest["date"]),
                "World Bank", f"https://data.worldbank.org/indicator/{code}?locations=EG",
            ))
        except Exception as exc:  # noqa: BLE001
            log("world bank failed for", code, repr(exc)[:120])
    return rows


# --------------------------------------------------------------------------- #
# 3. Demo listings
# --------------------------------------------------------------------------- #
def listing_slug(area_id, purpose, seed):
    return f"{area_id}-{purpose}-{seed}"


def make_listing(rng, area, purpose, posted_at):
    area_id, name_ar, _name_en, city_ar, lat, lon, _radius = area
    lo, hi = PRICE_BANDS[area_id]
    property_type = rng.choices(
        ["apartment", "apartment", "apartment", "duplex", "penthouse", "studio"],
        weights=[60, 15, 10, 6, 4, 5],
    )[0]
    if property_type == "studio":
        size = rng.choice([45, 52, 58, 65, 70])
        rooms, baths = 1, 1
    elif property_type == "duplex":
        size = rng.randrange(170, 300, 5)
        rooms, baths = rng.choice([3, 4]), rng.choice([2, 3])
    elif property_type == "penthouse":
        size = rng.randrange(160, 280, 5)
        rooms, baths = rng.choice([3, 4]), rng.choice([2, 3])
    else:
        size = rng.randrange(75, 200, 5)
        rooms = 2 if size < 110 else (3 if size < 165 else 4)
        baths = 1 if rooms == 2 else rng.choice([2, 3])

    sqm = rng.randint(lo, hi)
    if purpose == "sale":
        price = int(round(size * sqm / 5000.0)) * 5000
    else:
        monthly = size * sqm * rng.uniform(0.0028, 0.0042)
        price = int(round(monthly / 500.0)) * 500
        price = max(price, 4500)

    finishing = rng.choice(FINISHINGS)
    furnished = purpose == "rent" and rng.random() < 0.35
    floor = rng.choice([0, 1, 2, 3, 4, 5, 6, 8, 10, 12])
    delivery = None if purpose == "rent" else rng.choice([None, None, 2026, 2027])

    type_ar = {"apartment": "شقة", "duplex": "دوبلكس", "penthouse": "بنتهاوس", "studio": "استوديو"}[property_type]
    title = f"{type_ar} {size} م² في {name_ar} — {rooms} {'غرفة' if rooms == 1 else 'غرف'} — {finishing}"

    feats = rng.sample(FEATURES, rng.randint(3, 5))
    if furnished:
        feats.append("مفروشة")
    desc = " ".join([
        rng.choice(DESC_OPENERS),
        f"المساحة {size} متر مربع، {rooms} {'غرفة' if rooms == 1 else 'غرف'} و{baths} حمام، الدور {floor if floor else 'الأرضي'}.",
        rng.choice(DESC_CLOSERS),
    ])

    seed = rng.randrange(100000, 999999)
    return {
        "slug": listing_slug(area_id, purpose, seed),
        "title_ar": title,
        "purpose": purpose,
        "property_type": property_type,
        "area_id": area_id,
        "area_name_ar": name_ar,
        "city_ar": city_ar,
        "price": price,
        "size_sqm": size,
        "rooms": rooms,
        "bathrooms": baths,
        "floor": floor,
        "finishing": finishing,
        "furnished": furnished,
        "delivery_year": delivery,
        "description_ar": desc,
        "features": feats,
        "art_seed": seed,
        "lat": round(lat + rng.uniform(-0.012, 0.012), 5),
        "lon": round(lon + rng.uniform(-0.012, 0.012), 5),
        "source": "demo",
        "is_demo": True,
        "posted_at": posted_at,
        "status": "active",
    }


INSERT_LISTING = """
insert into public.listings
  (slug, title_ar, purpose, property_type, area_id, area_name_ar, city_ar, price,
   size_sqm, rooms, bathrooms, floor, finishing, furnished, delivery_year,
   description_ar, features, art_seed, lat, lon, source, is_demo, posted_at, status)
values %s
on conflict (slug) do nothing
"""

LISTING_COLS = ("slug", "title_ar", "purpose", "property_type", "area_id", "area_name_ar",
                "city_ar", "price", "size_sqm", "rooms", "bathrooms", "floor", "finishing",
                "furnished", "delivery_year", "description_ar", "features", "art_seed",
                "lat", "lon", "source", "is_demo", "posted_at", "status")


def insert_listings(cur, rows):
    if not rows:
        return 0
    values = [tuple(r[c] for c in LISTING_COLS) for r in rows]
    psycopg2.extras.execute_values(cur, INSERT_LISTING, values, page_size=100)
    return len(values)


# --------------------------------------------------------------------------- #
# 4. Alerts from saved searches
# --------------------------------------------------------------------------- #
MATCH_SQL = """
select l.id
from public.listings l
where l.status = 'active'
  and l.created_at > coalesce(%(since)s, now() - interval '1 day')
  and (%(purpose)s is null or l.purpose = %(purpose)s)
  and (%(area_id)s is null or l.area_id = %(area_id)s)
  and (%(min_price)s is null or l.price >= %(min_price)s)
  and (%(max_price)s is null or l.price <= %(max_price)s)
  and (%(min_size)s is null or l.size_sqm >= %(min_size)s)
  and (%(max_size)s is null or l.size_sqm <= %(max_size)s)
  and (%(rooms)s is null or l.rooms >= %(rooms)s)
order by l.created_at desc
limit 12
"""


def generate_alerts(cur):
    cur.execute("""
        select id, user_id, purpose, area_id, min_price, max_price, min_size, max_size,
               rooms, filters, last_matched_at, created_at
        from public.saved_searches
        where alerts_enabled
        order by id
    """)
    searches = cur.fetchall()
    created = 0
    for (sid, user_id, purpose, area_id, min_price, max_price, min_size, max_size,
         rooms, filters, last_matched_at, created_at) in searches:
        since = last_matched_at or created_at
        cur.execute(MATCH_SQL, {
            "since": since, "purpose": purpose, "area_id": area_id,
            "min_price": min_price, "max_price": max_price,
            "min_size": min_size, "max_size": max_size, "rooms": rooms,
        })
        ids = [r[0] for r in cur.fetchall()]
        for listing_id in ids:
            cur.execute("""
                insert into public.alerts (user_id, saved_search_id, listing_id)
                values (%s, %s, %s)
                on conflict (saved_search_id, listing_id) do nothing
            """, (user_id, sid, listing_id))
            created += cur.rowcount
        cur.execute("update public.saved_searches set last_matched_at = now() where id = %s", (sid,))
    return created


# --------------------------------------------------------------------------- #
# main
# --------------------------------------------------------------------------- #
def main():
    if not DATABASE_URL:
        log("DATABASE_URL is not set")
        return 1

    conn = psycopg2.connect(DATABASE_URL)
    conn.autocommit = False
    cur = conn.cursor()

    cur.execute("""
        insert into public.collector_runs (trigger_source, commit_sha, status)
        values (%s, %s, 'running') returning id
    """, (TRIGGER_SOURCE, GITHUB_SHA or None))
    run_id = cur.fetchone()[0]
    conn.commit()
    log("run", run_id, "started")

    status, note_parts = "ok", []
    areas_updated = 0
    indicators = 0
    inserted = 0
    archived = 0
    alerts_created = 0

    # -- districts -----------------------------------------------------------
    psycopg2.extras.execute_values(cur, """
        insert into public.areas (id, name_ar, name_en, city_ar, lat, lon, osm_radius_m)
        values %s
        on conflict (id) do update set
          name_ar = excluded.name_ar, name_en = excluded.name_en,
          city_ar = excluded.city_ar, lat = excluded.lat, lon = excluded.lon,
          osm_radius_m = excluded.osm_radius_m
    """, [(a[0], a[1], a[2], a[3], a[4], a[5], a[6]) for a in AREAS])
    conn.commit()

    skip_osm = os.environ.get("SKIP_OSM") == "1"
    osm_delay = float(os.environ.get("OSM_DELAY", "6"))
    for area in AREAS:
        if skip_osm:
            note_parts.append("osm skipped")
            break
        area_id, name_ar, _en, _city, lat, lon, radius = area
        counts = None
        try:
            counts = osm_counts(lat, lon, radius)
        except Exception:
            # Overpass rate-limits bursts; one patient retry per district
            time.sleep(25)
            try:
                counts = osm_counts(lat, lon, radius)
            except Exception as exc:  # noqa: BLE001
                status = "partial"
                note_parts.append(f"osm {area_id}: {repr(exc)[:60]}")
        if counts is not None:
            try:
                cur.execute("""
                    update public.areas set
                      schools = %s, universities = %s, hospitals = %s, pharmacies = %s,
                      restaurants = %s, cafes = %s, banks = %s, supermarkets = %s,
                      parks = %s, metro_stations = %s, osm_updated_at = now()
                    where id = %s
                """, (counts["schools"], counts["universities"], counts["hospitals"],
                      counts["pharmacies"], counts["restaurants"], counts["cafes"],
                      counts["banks"], counts["supermarkets"], counts["parks"],
                      counts["metro_stations"], area_id))
                areas_updated += 1
                log("osm", area_id, counts)
            except Exception as exc:  # noqa: BLE001
                status = "partial"
                note_parts.append(f"osm db {area_id}: {repr(exc)[:80]}")
        conn.commit()
        time.sleep(osm_delay)  # be polite to the Overpass API

    # -- market indicators ---------------------------------------------------
    rows = world_bank_rows()
    if rows:
        psycopg2.extras.execute_values(cur, """
            insert into public.market_indicators
              (indicator, name_ar, name_en, value, unit, year, source, source_url, updated_at)
            values %s
            on conflict (indicator) do update set
              value = excluded.value, year = excluded.year,
              updated_at = excluded.updated_at
        """, [r + (datetime.now(timezone.utc),) for r in rows], page_size=20)
        indicators = len(rows)
    else:
        status = "partial"
        note_parts.append("world bank returned nothing")
    conn.commit()

    # -- demo listings -------------------------------------------------------
    cur.execute("select count(*) from public.listings where status = 'active'")
    active = cur.fetchone()[0]
    now = datetime.now(timezone.utc)
    rng = random.Random(hashlib.sha256(now.strftime("%Y-%m-%d").encode()).hexdigest())

    batch = []
    if active < 90:
        target = 150 - active
        log("seeding", target, "demo listings")
        for i in range(target):
            area = AREAS[i % len(AREAS)]
            purpose = "sale" if i % 3 else "rent"
            posted = now - timedelta(days=rng.uniform(0, 42), hours=rng.uniform(0, 24))
            batch.append(make_listing(rng, area, purpose, posted))
    else:
        # a handful of fresh records every run, so the cron is visible on the site
        for i in range(6):
            area = AREAS[(now.toordinal() + i) % len(AREAS)]
            purpose = "sale" if i % 3 else "rent"
            batch.append(make_listing(rng, area, purpose, now - timedelta(minutes=rng.randint(1, 50))))

    inserted = insert_listings(cur, batch)

    cur.execute("""
        update public.listings set status = 'archived'
        where status = 'active' and posted_at < now() - interval '60 days'
    """)
    archived = cur.rowcount
    conn.commit()
    log("listings inserted", inserted, "archived", archived)

    # -- alerts --------------------------------------------------------------
    try:
        alerts_created = generate_alerts(cur)
        conn.commit()
    except Exception as exc:  # noqa: BLE001
        conn.rollback()
        status = "partial"
        note_parts.append(f"alerts: {repr(exc)[:120]}")
    log("alerts", alerts_created)

    # -- close the run -------------------------------------------------------
    cur.execute("""
        update public.collector_runs set
          finished_at = now(), status = %s, listings_inserted = %s,
          listings_archived = %s, alerts_created = %s, areas_updated = %s,
          indicators = %s, note = %s
        where id = %s
    """, (status, inserted, archived, alerts_created, areas_updated, indicators,
          "; ".join(note_parts)[:900] or None, run_id))
    conn.commit()
    cur.close()
    conn.close()
    log("run", run_id, "finished:", status)
    return 0 if status in ("ok", "partial") else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # noqa: BLE001
        log("fatal:", repr(exc))
        sys.exit(1)
