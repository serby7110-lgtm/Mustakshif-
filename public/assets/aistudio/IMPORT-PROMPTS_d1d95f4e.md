# برومبتات الاستيراد (قصيرة)

الفكرة: القصص الكاملة موجودة داخل ملفات `.pack.json`، والأداة لا تعيد كتابتها بل تنسخها كما هي وتقرأها وقت التشغيل.
هكذا يقلّ استهلاك التوكن كثيراً: برومبت المحمّل مرة واحدة، ثم برومبت صغير لكل قصة.

## الخطوة 1: برومبت المحمّل (مرة واحدة فقط)

```
TASK: Add a generic "story pack loader" so that new stories can be added by dropping ONE JSON file into the project, without retyping any story text. Follow CONTENT_RULES.md. Keep this answer short and do not rewrite existing stories.

PACK FORMAT (packVersion 1), file: public/content/packs/<id>.pack.json, listed in public/content/packs/index.json as [{id,file,title,chapters,words}].
A pack contains: id, type, culture, region, period, title{ar,en,id,th}, tags{ar}, sources[], banner{ar}, partsModel ("single" or "emotional+sira"), artStyleLine, chapters[], entities[], imagePrompts[], pronunciation{ar}, verify[], stats{chapters,words,blocks}.
Each chapter: id, order, free, title{ar,en,id,th}, entityIds[], optionalEntityIds[], mapPoints[{name{ar,en},lat,lng,approximate}], parts[{id,type("reports"|"literary"),title{ar,en,id,th},disclaimerAuto,blocks[]}], stats{words,blocks}.
Block types: {type:"p",text} {type:"break"} {type:"note",text} {type:"quran",ref:"S:A",text:null,textFromSource:true} {type:"verse",id,attribution{ar},sourceHint{ar},summary{ar},lines:null,verified:false} (an empty verse slot: render NOTHING to readers until lines are filled and verified:true; see the verse editor prompt in TRANSLATION-AND-VERSES.md).

IMPLEMENT
1. Loader: at startup read index.json; load a pack file lazily (only when its story opens, or on the library screen read just the metadata from index.json). Cache it in memory and in IndexedDB keyed by id + stats. Never inline pack text into the code.
2. Map every pack story into the SAME internal story model the reader already uses (so library, search, bookmarks, reading progress, audio, translation fallback keep working). Chapter ids stay stable.
3. Parts: when a chapter has more than one part, show a segmented switch (labels from parts[].title in the UI language), remember the last choice per story, default to the first part. A part with type "literary" shows the badge "تخيّل أدبي" and an automatic collapsible banner: "هذا الجزء تخيّل أدبي مبني على إشارات في الأخبار، وليس نقلاً تاريخياً." When a chapter has a single part, hide the switch.
4. Quran blocks: render as a separate framed card with the surah:ayah reference. If text is null, fill it from the project's existing Quran data by reference (if there is none, show only the reference and a small note "يُضاف نص الآية من مصحف موثوق"). Never translate or synthesize the Quran by TTS.
5. Entities: merge pack entities into the entity registry at runtime. For an entity with existing:true, find the existing entity by matchNames (normalize Arabic: remove tashkeel, alef/ya/ta marbuta variants) and only ADD aliases/sources to it, never create a duplicate. For others, run the normal duplicate check (id + names + aliases) before adding, and if a duplicate exists, reuse it and report it. Chapter entityIds resolve through this mapping. optionalEntityIds are linked only if they exist.
6. Map: show chapter mapPoints as markers (mark "approximate" in the popup), and a story route (ordered by chapter) when the story has points.
7. Images: use public/images/stories/<id>/... and public/images/entities/<id>.webp when the file exists, otherwise the neutral placeholder. The /debug screen gets a "Pack images" table: every imagePrompts entry of every pack with its file name, a status (found/missing), and a "Copy prompt" button that copies prompt + artStyleLine.
8. Audio: pronunciation{ar} entries are merged into the Arabic pronunciation dictionary at load. Quran blocks and "note" blocks are skipped by narration. Cache keys include the part id.
9. /debug: a "Packs" section: per pack the numbers from stats vs the loaded numbers (chapters, words, blocks), the count of entities added/reused, the verify list grouped by chapter, and a red warning when numbers differ.
10. Translations: do not translate anything now. Chapters with empty en/id/th titles fall back to Arabic as before.

At the end, tell me only: what files you changed, and the result of the validation in /debug. Do not print story text.
```

## الخطوة 2: لكل قصة (برومبت قصير)

ارفع الملف أولاً في الأداة (إرفاق ملف في المحادثة أو في ملفات المشروع)، ثم الصق:

### ابن بطوطة
```
Install the attached pack file ibn-battuta-rihla.pack.json: put it UNCHANGED at public/content/packs/ibn-battuta-rihla.pack.json (copy the file, do not retype, summarize or re-emit its text) and add its entry to public/content/packs/index.json. Then run the /debug pack validation and tell me only these numbers: chapters (expected 13), words (expected 24213), blocks (expected 335), entities added vs reused (expected 16 total), map points loaded. Do not print story text.
```

### كليب
```
Install the attached pack file kulayb-wail.pack.json: put it UNCHANGED at public/content/packs/kulayb-wail.pack.json (copy the file, do not retype, summarize or re-emit its text) and add its entry to public/content/packs/index.json. If an older story "kulayb-wail" already exists in the project, REPLACE it with this pack (keep bookmarks and progress by chapter id) and remove the old files. Then run the /debug pack validation and tell me only: chapters (expected 6), words (expected 2786), blocks (expected 102, including 3 empty verse slots), entities added vs reused (expected 12 total: muhalhil, taghlib, bakr-shayban and al-harith-ibn-abbad are expected to be REUSED if they already exist). Do not print story text.
```

### التبع اليماني
```
Install the attached pack file tubba-al-yamani.pack.json: put it UNCHANGED at public/content/packs/tubba-al-yamani.pack.json (copy the file, do not retype, summarize or re-emit its text) and add its entry to public/content/packs/index.json. Then run the /debug pack validation and tell me only: chapters (expected 8), words (expected 9429), blocks (expected 142), entities added vs reused (expected 9 total; zarqa-al-yamama, tasm-and-jadis and aws-khazraj are expected to be REUSED if they already exist), the two Quran blocks (44:37 and 50:14) and whether their text was filled from the project's Quran data. Do not print story text.
```

## إذا ما قبلت الأداة رفع الملفات

1. جرّب أولاً بالملف الأصغر (كليب). إذا بدأت الأداة تعيد كتابة النص بدل نسخه، أوقفها.
2. البديل: ارفع ملفات الحزم إلى مستودع GitHub من الهاتف (Add file ثم Upload files)، وقل للأداة: "load packs from this base URL: https://raw.githubusercontent.com/<user>/<repo>/main/packs/ using index.json, instead of local files". النص يُقرأ وقت التشغيل ولا يمرّ عبر الأداة.

## بعد التثبيت

- برومبتات الصور في `image-prompts-<id>.md` (كل واحد جاهز للنسخ، والسطر الموحّد مضاف).
- قوائم المراجعة في `VERIFY-<id>.md` قبل أي نشر عام.
- الترجمة إلى en/id/th: لاحقاً بحزمة ترجمة منفصلة، حتى لا تتضاعف التوكنات.
