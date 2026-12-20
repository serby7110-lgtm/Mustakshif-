# Mustakshif Content & Entity Governance Rules

> **SAFETY RULE:** Never delete, move or overwrite any directory or any file under `app/`, `public/content/` or `src/` unless the user names that exact path in their message. When cleaning a temporary file you created, delete only that single file by its exact path. Before any deletion, list the paths and wait for user confirmation. Never run recursive deletes (`rm -rf`, `rmdir`, `rimraf`) on a folder.

These rules keep the encyclopedia database, illustrations, translations, and deep links consistent and duplicate-free.

## 1. One Entity = One Record
Every character, creature, deity, place, object, or concept has a single canonical entry in `src/content/entities.json`. Do not create duplicate records under alternate spellings or legacy prefixes (such as `people-of-*`, `myth-*`, or `being-*`).

## 2. Always Check Before Adding & Use `addEntity()`
Before adding a new entity:
1. Search `src/content/entities.json` and `src/content/id-redirects.json` in `ar`, `en`, `id`, and `th`.
2. Register or validate new records through `addEntity(record)` in `src/content/entities.ts`.
3. `addEntity()` automatically rejects:
   - Duplicate IDs or IDs listed as retired keys in `src/content/id-redirects.json`
   - Any normalized name or alias (`ar`, `en`, `id`, `th`) matching an existing entity of the same `type`
   - Any image path or SHA-256 hash already used by another entity

## 3. Never Merge Cross-Cultural Parallels
Entities from different cultural traditions that share a motif—such as `rukh`, `anqa`, `simurgh`, `phoenix`, and `bennu`, or `humbaba` and `island-ogre`—must remain **separate records** and link to each other through `"related": [...]`.

## 4. Image Asset & Type Separation Rules
- Every entity with artwork must have **one unique image file per entity, named `<id>.webp`, never reused**, across two resolutions:
  - **Regular / thumbnail**: `/images/entities/<id>.webp` under `public/images/entities/` (maximum width **800px**, WebP, loaded lazily with `loading="lazy"` and `decoding="async"`).
  - **Full resolution**: `/images/entities/full/<id>.webp` under `public/images/entities/full/` (maximum width **1600px**, WebP, loaded only when the `<ImageViewer>` lightbox opens, and cached by the service worker only after the user opens it).
- Story illustrations follow the same convention at `/images/stories/<story-id>.webp` (max 800px) and `/images/stories/full/<story-id>.webp` (max 1600px).
- Both regular and full-resolution hashes should be recorded in `src/content/entityImageHashes.json`. Missing `full/` versions emit a **warning (not a blocking error)** in validation and `/debug`, while the viewer silently falls back to the regular image.
- A `place` and a `creature` (or a story and an entity) must **never** share an image file or hash.
- Entities without dedicated artwork must leave `"image": ""` so the UI renders the neutral gradient card + type icon (`EntityMedia`). Neutral placeholders are never clickable to open the image viewer.

## 5. Never Delete Old IDs Silently
Whenever an entity or story card ID is consolidated or retired:
1. Archive the full removed record in `src/content/_merged-backup.json`.
2. Add `<oldId> -> <canonicalId>` to `src/content/id-redirects.json` (and `CANONICAL_ID_ALIASES` in `src/data/types.ts` for story/myth IDs).
3. Update story `entityIds` references to point to the canonical ID.

## 6. Glossary Spelling, Arabic Text Integrity & Validation
- Use `src/content/glossary.json` (`Al-Rukh`, `Sinbad`, `Antarah`, `Al-Anqa`, `Al-Ghul`, `Al-Jinn`, `Dhul-Qarnayn`, `Sulayman`, `Bilqis`, `Juha`, `Aad`, `Thamud`, `Iram`, `Waqwaq`) for primary titles and names across `ar`, `en`, `id`, and `th`. Put older variants in `aliases`.
- Never rewrite published Arabic story chapter prose during catalog cleanups.
- Before committing content changes, run `npm test` (`tsx --test src/**/*.test.ts`) and check `/debug` (or dev startup console warnings) for zero blocking errors and inspect any advisory warnings.

## 7. Single-Instance Story Sections
- Each section type (such as historical reading) exists once per story, in one field only; the component renders it from that field and nowhere else.
- Never render a shared section helper (such as `renderDualNarrativeSection()`) from multiple branches in the same component; render it once in its canonical position (after story content/quotes and before timeline/sources/related entities).

## 8. Gemini TTS Audio Narration & Quran Exclusion
- Narration uses **on-demand Gemini Text-to-Speech** (`@google/genai` server-side via `/api/tts`) grouped into continuous **whole-chapter chunks** (`CHUNK_CHARS = 2000`, always ending at paragraph boundaries) with a Man or Woman narrator voice per language (`src/content/ttsVoices.json`).
- **Prompt purity & style mode**: Never include `"Read the following text in ..."` meta-instructions, language names, labels, or numbers in synthesis text. Default **Mode A** (`NARRATION_STYLE_PREFIX.A = ""`) sends pure sanitized prose/verse; **Mode B** (`"Say in a calm, warm storytelling voice: "`) can be tested in `/debug`.
- **Whole-chapter cache & limit**: Completed chapters merge all chunks into **one canonical `.wav` file** (24kHz mono PCM-16) cached in IndexedDB for instant seekable playback. Daily generation budget is capped at **`DAILY_GEMINI_TTS_LIMIT = 40` chunks/day**.
- **No mid-chapter Web Speech fallback**: Transient API failures retry with exponential backoff; persistent errors pause cleanly with a **Retry** banner instead of switching voices mid-chapter.
- **Strictly skip `{ "type": "quran" }` blocks**: Story narration skips Quran blocks automatically and inserts an audible `~1500ms` pause (`QURAN_SKIP_PAUSE_MS`) where skipped, `~650ms` at `{ "type": "break" }` dividers, and `~450ms` before `{ "type": "note" }` blocks.
- Any **new proper names** (characters, places, tribes, deities, or artifacts) added to stories or entries **must also be added to `src/content/pronunciation/{ar,en,id,th}.json`** with diacritics or phonetic spellings. Pronunciation substitutions are applied right before sending text to synthesis without altering displayed story text.

