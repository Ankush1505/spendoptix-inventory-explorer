# SpendOptix Inventory Explorer

A working inventory explorer for Indian OTT, CTV, app, and web ad inventory built from the 30-row sample CSV.

## Run Locally (One Command)

```bash
python3 -m http.server 8000 --directory web
```

Then open `http://localhost:8000` (or open `web/index.html` directly in a browser).

To rebuild `data/cleaned_inventory.csv`, `web/data.json`, and `web/data.js` from `data/raw_inventory.csv`:

```bash
python3 scripts/build_inventory.py
```

## Folder Structure

- `data/raw_inventory.csv`: Original 30-row input CSV (kept unchanged).
- `data/cleaned_inventory.csv`: Cleaned, deduplicated, and enriched 25-property CSV.
- `scripts/build_inventory.py`: Python script that merges variants, flags non-Indian/utility rows, applies documented estimation heuristics, and checks that every split sums to 100%.
- `web/index.html`, `web/styles.css`, `web/app.js`, `web/data.json`, `web/data.js`: Static inventory explorer UI (no login required).

## Data Decisions & Heuristics

1. **Deduplication & name variants (30 raw rows -> 25 properties):**
   - `JioHotstar`: merged OTT (₹155, 350M) + CTV (₹220, 35M); deduplicated MAU using max (`350M`).
   - `ZEE5`: merged OTT (₹180, 79M) + CTV (₹235, 7.5M); deduplicated MAU (`79M`).
   - `Aaj Tak`: merged `Hindi News:Aaj Tak Live TV App` (₹110, 15M) + `aajtak.in` (₹70, 70M); deduplicated MAU (`70M`).
   - `JioTV+`: merged `JioTV+: LiveTV & OTTs` (OTT, 18M), `Jiotv+` (CTV capitalization variant, 18M), and `Jio Setup Box` (Set-Top Box typo, 15M).
2. **Non-Indian & utility flags (5 flagged, hidden by default with a "Show flagged" toggle):**
   - `Browser TV Web - BrowseHere` (smart TV web browser utility with ad-blocker, not a content publisher)
   - `Viki: Asian Dramas & Movies` (East Asian dramas with English subtitles; niche in India)
   - `Plex: Find Movies & TV Shows` (global-first FAST app; Indian channels focus on diaspora + `₹265` CPM outlier)
   - `Soda Reels - Drama & show` and `Fun Drama - Watch Short Dramas` (global micro-drama apps with minimal Indian localization and tiny reach)
3. **CPM outliers:**
   - `SAMSUNG TV PLUS` (`₹330`, highest CTV CPM) kept active with a visible `Outlier` badge.
   - `Plex` (`₹265`, highest OTT CPM for 200k MAU) flagged.
   - 8 Web sites share a flat `₹70` placeholder rate card (noted in pricing provenance).
4. **Audience & metro heuristics:**
   - Every property has distinct, category-aligned Gender, Age, Monthly Household Income, Affinities, and Top 8 Metro shares (never copied identically).
   - Every split adds to `100%`, user counts sum cleanly to the filtered reach, `floor_cpm_inr <= cpm_inr`, and every field displays `Known` vs `Estimated`, its method, and `High / Medium / Low` confidence.

## Test Brief Answer

Query: *"Reach women 25–34 in metros, Hindi and English, on premium video, under ₹250 CPM."*

Top matching properties returned (`OTT, CTV` + `Video` + `Top 8 metros` + `Hindi OR English` + `Female` + `25-34` + `CPM <= ₹250`):
1. **JioHotstar** (`₹165`, ~17.56M filtered metro women 25–34): largest pan-India multi-language OTT+CTV video scale under ₹250.
2. **ZEE5** (`₹185`, ~4.37M): strong female-skewing Hindi/English/regional drama and movie library on OTT+CTV.
3. **Aaj Tak** (`₹85`, ~1.74M): high-reach Hindi news video across App, OTT, and Web at efficient CPM.
4. **JioTV+** (`₹160`, ~1.12M): metro-heavy JioFiber/Set-Top Box household TV & OTT reach.
5. **Sun NXT** (`₹245`, ~0.71M): South metro strength (Chennai/Hyderabad/Bengaluru) with Hindi/English coverage just under ₹250.

(`SAMSUNG TV PLUS` at `₹330` is excluded by the ₹250 cap, and `Viki`/`Plex`/`Fun Drama`/`Soda Reels`/`BrowseHere` are excluded by the flagged filter.)
