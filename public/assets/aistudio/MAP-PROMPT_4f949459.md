# برومبت الخريطة (أسلوب Great Conqueror 2: Shogun)

الملف المرافق: `map-scenes.json` (مشهدان: جزيرة العرب قبل الإسلام: 17 مقاطعة، وعالم ابن بطوطة: 30 مقاطعة).

مهم: الحدود في هذا الأسلوب **تصميمية** (خلايا حول العواصم مقصوصة على اليابسة)، وليست حدوداً تاريخية. لا أملك بيانات حدود تاريخية دقيقة، وحتى لا نرسم حدوداً مختلقة وُسمت كلها "تقريبية". لتطابق أدق مع اللعبة، أرفق في الأداة لقطة شاشة من خريطتها مع البرومبت.

```
TASK: Redesign the Map screen as a stylized 2D painted territory map in the spirit of the campaign map of "Great Conqueror 2: Shogun" (EasyTech): land divided into colored provinces with clear borders, a hand-painted parchment/ink look, city icons with banners, painted sea, and a bottom sheet for each province. If I attach a screenshot of that game's map, match its look as closely as you can (colors, border style, icons, labels); do not copy any of the game's artwork, logo or text. First inspect the current map implementation, keep its existing features (markers, entity cards, search, filters, language, RTL), and report in 3 lines what you found. Follow CONTENT_RULES.md. Do not change any story text.

DATA (do not retype it; read the attached file)
1. Read public/content/map-scenes.json (attached; place it there UNCHANGED). It has: palette[], scenes[{id,name{ar,en},defaultView{lat,lng,zoom},provinces[{id,name{ar,en},capital{name{ar,en},lat,lng},approximate,storyIds[],chapterIds[]}],routes[]}].
2. Story markers and routes come from each pack's chapters[].mapPoints (public/content/packs/*.pack.json). A route for a story = its mapPoints ordered by chapter.order, then by their order inside the chapter, drawn as a dashed gold line with small animated dots; add a "show route" toggle per story.

MAP ENGINE (mobile-first, must stay smooth on a mid-range phone)
3. SVG (or Canvas if SVG is slow) with d3-geo (Mercator for the region views), topojson-client and the world-atlas land data (land-110m by default, load land-50m lazily when zoom > 3). Pan and pinch-zoom with inertia, double-tap zoom, zoom buttons, a "reset view" button. Limit label density by zoom level.
4. Provinces: build a Voronoi diagram (d3-delaunay) from the province capitals in the current scene, clip every cell to the land shape (SVG clipPath with the land path) so that provinces end at the coast. This is intentional and stylized. Color each province from the palette (muted, distinct neighbors, slightly different tone per province), with a thin dark ink border and a thin light inner border (double border). Add a subtle painted texture: pre-render a paper/noise texture once to an offscreen canvas and reuse it (never use heavy live SVG filters).
5. Sea: muted blue-teal with a repeated subtle wave pattern and a soft darker edge near the coast. Land edge: a thin ink coastline with a light shadow. Decorations: small hand-drawn mountain and tree icons scattered by a fixed seed, shown only at medium zoom; keep them out of the way of labels.
6. Frame: a parchment border around the map with corner ornaments, a small compass rose, and a scale bar. Light and dark app themes both supported (dark = night parchment with warm gold lines).
7. Capitals: a castle/city icon with a small banner in the province color; bigger for scene "hero" provinces. Province labels in Arabic with a halo (font: Aref Ruqaa or Reem Kufi for names, loaded with font-display: swap; fallback Noto Naskh Arabic), English or the UI language below in small text. All text follows the app language and RTL rules.
8. Provinces with storyIds/chapterIds get a small book badge; tapping it opens that story/chapter. The approximate flag shows a small "حدود تصميمية تقريبية" tag in the legend and the bottom sheet.

INTERACTION
9. Scene switcher at the top (segmented control or chips): arabia-pre-islam, ibn-battuta-world. Switching animates a quick fly-to to the scene's defaultView.
10. Tap a province: the others dim slightly, the selected one gets a gold glow and a raised look; a bottom sheet slides up with: province name, capital, "approximate" note, linked stories and chapters (cards with covers if available), and related entities found through the packs' chapter entityIds. Swipe down to close.
11. Tap a story marker or route stop: the existing entity card opens. Long-press on the map shows the coordinates only in /debug mode.
12. Search: finding a province, a capital, a story or an entity flies to it and highlights it.
13. Legend sheet: icons, route style, the note that borders are stylized.

QUALITY
14. Cap at 60 fps on pan/zoom: avoid re-rendering the Voronoi on every frame (compute once per scene and cache), use CSS transforms for the zoom layer, hide labels/decorations while a gesture is in progress.
15. /debug: a "Map checks" section: every province capital and every pack mapPoint is listed with a status: inside the visible land/coast area or not (flag points that fall in the open sea unless they are ports), duplicate coordinates, missing names in the UI language. Show a render-time measurement per scene.
16. Do not hardcode the scenes, provinces or points in code; everything is read from the JSON files so that adding a pack or a scene needs no code change.

At the end tell me only: what you found in the old map, the libraries added, what changed, and the /debug map checks result. Do not print file contents.
```
