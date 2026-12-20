# الترجمة والأبيات

## ما الذي أُضيف في الحزم

- **ثلاث خانات أبيات** في حزمة كليب (`verse` فارغة، بالنسبة والمصدر وملخص المعنى بالنثر): أبيات البسوس، مراثي مهلهل، وبيت الحارث بن عباد. نص الأبيات نفسه ما كتبتوش هنا؛ تلصقه أنت من ديوان محقَّق عبر "محرّر الأبيات" (البرومبت 2 تحت). الخانة الفارغة ما تظهرش للقارئ.
- **`glossary.json`**: 89 مصطلحاً (أماكن وأشخاص ومصطلحات) بالإنجليزية والإندونيسية، والتايلندية للأماكن فقط (تحتاج مراجعة)، وأسماء الأشخاص بالتايلندية فارغة: الأداة تختار تهجئة واحدة عند أول استعمال وتسجلها.
- **نقطة خريطة تقريبية** لنجد في كليب.

## البرومبت 1: ورشة الترجمة (لا تستهلك توكن الأداة في النصوص)

الفكرة: الأداة تبني مرة واحدة شاشة داخل التطبيق (في وضع التطوير فقط) تترجم الحزم عبر Gemini API فصلاً فصلاً، وتحفظ النتيجة، وتصدّرها كملف ترجمة. النصوص لا تمرّ على محادثة الأداة.

```
TASK: Build a dev-only "Translation Workbench" screen at /debug/translate that translates story packs (public/content/packs/*.pack.json) from Arabic into English (en), Indonesian (id) and Thai (th) by calling the Gemini API from inside the app, chapter by chapter. The story text must NEVER pass through this chat. Follow CONTENT_RULES.md. Keep your answer short and do not print any story text.

ACCESS
1. Show the screen only when import.meta.env.DEV is true or a hidden dev flag is on. It must not ship in a production build. The API key stays in the existing dev-only mechanism; never put it in the production bundle.
2. Constant TRANSLATION_MODEL: check the current official Gemini docs and choose a good text model (quality first, not the cheapest). Show the model name, daily request counter and an estimate of requests left.

DATA
3. Load public/content/glossary.json (attached by me; terms with ar/en/id/th and a "type"). Every translation request includes only the glossary terms that actually occur in that chunk.
4. Output format: a translation pack public/content/packs/translations/<packId>.<lang>.json = { packId, lang, status:"needs-review", model, date, chapters:{ <chapterId>:{ title, parts:{ <partId>:{ title, blocks:[ string|null, ... ] } } } }, entities:{ <entityId>:{ name, summary } }, story:{ title, banner } }. blocks[i] corresponds EXACTLY to the Arabic block index i; use null for blocks that must not be translated (break, quran) or that are empty verse slots. Never repeat the Arabic text inside the translation pack.
5. The reader loads the translation pack for the active language (listed in index.json under "translations": [{pack,lang,file}]); any missing or null block falls back to the Arabic block, with a small label "not translated yet" translated into the UI language. Audio narrates the text actually shown.

TRANSLATION RULES (put them in the system prompt of every request)
6. Faithful, complete, literary translation in the same storytelling voice. No summary, no shortening, no additions, no explanations, no modernizing. The number of blocks and their order must be IDENTICAL to the input. Translate "note" blocks too. Do not translate quran blocks; do not translate or invent verse text (skip verse blocks).
7. Use the glossary spellings exactly. For terms not in the glossary, choose ONE consistent spelling, and add it to the glossary (the workbench keeps a list of "new terms" and lets me export an updated glossary.json).
8. Respect: where the Arabic has رضي الله عنه/عنها or ﷺ or عليه السلام, write the matching respectful phrase in the target language (e.g. "(may God be pleased with him)", "ﷺ" kept as is). No mockery of any belief, people or person. Keep folklore labeled as folklore and keep every "[NOTE]" disclaimer.
9. Languages: English = clear literary American English. Indonesian = standard Bahasa Indonesia, literary but clear. Thai = natural written Thai (no spaces inside words, proper punctuation, polite narrative register).
10. Literary-part banners and "تخيّل أدبي" labels must be translated too, not removed.

PROCESS
11. Send each part in request chunks of at most about 6000 characters, cut at block boundaries, as a JSON array [{i,type,text}]; ask for a JSON array with the same length and the same i. Validate: same length, same indexes, no empty string where the source has text. On failure retry up to 3 times with backoff; then mark the chunk "error" and continue.
12. Buttons: Translate this chapter / this story / all missing; Pause and Resume (sequential, rate-limited, respecting the daily quota); Re-translate one chapter. Progress table per pack > chapter > part > language with status missing | done | needs-review | error and the word count.
13. Also translate: story title and banner, chapter titles, part titles, and entity names + summaries (the "entities" in each pack).
14. Persist progress in IndexedDB so a refresh does not lose work. Export buttons: download each translation pack file, and download the updated glossary.json.
15. Quality checks shown in the table after each chapter: block count equal, length ratio target/source within a sane range, any glossary term whose spelling deviates (highlight), any Latin letters inside the Thai text except glossary terms.
16. Mark everything "needs-review". Never mark "done" automatically.

At the end tell me only: what you built, the model you chose, and the validation result on a test run with the smallest chapter of the kulayb-wail pack (one language). Do not print story text.
```

بعد التشغيل: افتح الشاشة، شغّل "كليب" أولاً بلغة واحدة، شوف الجودة، ثم كمّل بقية اللغات والقصص. صدّر ملفات الترجمة وارفعها مع الحزم.

## البرومبت 2: خانات الأبيات ومحرّر الأبيات

```
TASK: Support verse slots in story packs and add a small dev-only "Verse Editor". Follow CONTENT_RULES.md. Do not write or invent any poem text yourself. Keep your answer short.

BLOCK FORMAT: {type:"verse", id, attribution{ar}, sourceHint{ar}, summary{ar}, lines:null | [[hemistich1, hemistich2], ...], verified:false | true}.
1. Reader: a verse block is rendered ONLY when lines is filled AND verified is true. Render each line as two hemistichs (right and left, with a clear gap; stacked on narrow screens), centered, slightly smaller text, a thin side ornament, and the attribution in small text below ("ينسب إلى: ..."). Empty or unverified slots render nothing.
2. Audio: narrate verses at a slightly slower pace if the TTS settings allow, or as normal text otherwise. Add a setting "read verses" (default on).
3. Verse Editor at /debug/verses (dev only): lists all verse slots of all packs with attribution, sourceHint and summary. For each: a text area where I paste the verse text (one line per verse, hemistichs separated by "|"), a field "source I used" (book, edition, page or URL), a checkbox "verified against the source", and a Save button. Store in IndexedDB; Export button downloads public/content/verses.json = { "<verseId>": { lines:[[a,b],...], source, verified:true } }. At runtime the loader merges public/content/verses.json into the pack blocks by id (verses.json overrides the pack).
4. Do not alter the Arabic text of the verses I paste: no auto-correction, no normalization, keep tashkeel as pasted.
5. /debug shows a "Verse slots" table: id, story, chapter, status (empty | filled-unverified | verified).
At the end tell me only what you changed.
```

## كيف تعبّي الأبيات (بدون ما نكتبها نحن)

1. افتح ديواناً أو كتاباً محققاً (ديوان مهلهل بن ربيعة، مجمع الأمثال للميداني، الأغاني).
2. انسخ النص كما هو في المحرّر، مع اسم الكتاب والطبعة.
3. علّم "موثّق" فقط إذا طابقته بنفسك مع الكتاب.
