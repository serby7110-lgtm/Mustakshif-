# برومبت الخريطة v2 (تصحيح): ميني-ماب لكل منطقة، تتبدل كالصفحات

تصحيح للنسخة السابقة: أُلغي أسلوب «خريطة لعبة» (مقاطعات Voronoi ملوّنة) وخريطة العالم. الآن: **خريطة تاريخية مرسومة هادئة، كل منطقة صفحة مستقلة.**

```
TASK: Replace the current Map screen with a regional mini-map pager. NO world map and NO game-style colored territories/Voronoi. First inspect the current map code, keep its features (entity cards, search, language, RTL), and report in 3 lines what you found. Follow CONTENT_RULES.md. Do not change story text.

DATA: read public/content/map-regions.json (attached, place UNCHANGED). It lists pagesOrder and regions[{id,name{ar,en},bounds{south,west,north,east},places[{id,name,lat,lng}]}]. Story points come from every pack's chapters[].mapPoints (also in public/content/packs/*.pack.json and, for multi-file packs, the chapters index in the manifest).

1. PAGER: the map screen is a horizontal pager (swipe left/right, RTL-aware) with ONE mini-map page per region: الحجاز، الشام، اليمن، نجد والعراق (order from pagesOrder). Above it: tab chips with the region names + page dots; tapping a chip or swiping switches page with a slide animation. Each page shows ONLY its own region fitted to its bounds (fitBounds with small padding). Never show the whole world; panning is limited to the region bounds (+10%), zoom limited between fit and fit+3.
2. LOOK (historical hand-drawn atlas, calm, not a game): parchment background, land in warm sand tone with a thin ink coastline, sea in soft muted blue with a faint wave pattern, light hand-drawn mountain hints and dune hints placed by fixed seed at medium zoom, a small compass rose and a scale bar per page, and a thin ornamented frame. Dark theme = night parchment with warm gold lines. No province fills, no borders between countries.
3. LAND SHAPE: d3-geo (Mercator) + topojson-client + world-atlas land-50m, clipped to the region bounds, loaded lazily per page and cached; render one page at a time (the neighbor pages pre-render only when idle). Smooth on a mid-range phone: no live SVG filters; the paper texture is generated once on an offscreen canvas.
4. PLACES: each place in the region's places[] is a small labeled pin (Arabic name, UI-language name below in small text, label halo, label collision avoidance by zoom). Places that have stories get a gold book badge.
5. STORY POINTS: every mapPoint whose lat/lng falls inside a region's bounds appears on that page (a point inside two regions appears in both). A point with approximate:true shows a small dashed ring and "موقع تقريبي". Points outside all regions go to a final "أخرى" list sheet, not a map.
6. ROUTES: per story a toggle "إظهار المسار": draws the story's points in chapter order as a dashed gold line with small moving dots, only the part inside the current page; if the route continues on another page show a small arrow badge "يتابع في: <region>" that jumps to that page.
7. TAP a pin/point: a bottom sheet with the place name, approximate note, the stories and chapters that pass through it (cards), and related entities (images). For the Ya'rub story show his majestic portrait (entity "yarub", heroPortrait) as a small circle at the start of his route.
8. SEARCH: searching a place/story/entity switches to the right page and flies to it.
9. /debug "Map checks": for each region list pins and mapPoints with status inside-bounds / outside, points in open sea that are not ports, duplicate coordinates, names missing in the UI language, and render time per page.
10. Everything data-driven: adding a region or a pack must need no code change.

At the end tell me only: what you found in the old map, libraries added, what changed, and the /debug map-checks result. Do not print file contents.
```
