# برومبت الواجهة: نص مسترسل + صورة يعرب الدائمة + حزم متعددة الملفات

```
TASK: (1) Make the story reader show continuous flowing text for ALL stories; (2) pin Ya'rub's majestic portrait in the UI; (3) support the new multi-file pack format. First inspect the reader and the pack loader, keep every existing feature (TTS, lightbox/download, translations, parts/ribbons, notes), and report in 3 lines what you found. Follow CONTENT_RULES.md. Do not change any story text.

A) FLOW READER (applies to every story)
1. Render each part as one continuous text column: no card, border, shadow or big gap per paragraph. Paragraphs are separated only by a first-line indent (1.5em) and a tiny spacing (0.35em); line-height 2; justified text; comfortable width. A "break" block = a centered small ornament (✦) with larger spacing. Blocks of type note = small inline footnote style (muted, smaller, with a thin right/left rule), type wisdom = an indented quote with the label from block.label ("حكمة متخيَّلة"), type quran = the existing Quran marker UI (never type or read the verse text).
2. Part headers: a slim ribbon (not a card) with the part title. Colors: reports = green, context = blue/gray, literary = warm gold. Add a filter chip row in the reader: الكل | الأخبار | الخلفية | الأدبي (hides parts by type, remembers the choice). Parts with disclaimerAuto show the one-line disclaimer under the ribbon.
3. TTS: read a whole chapter as one flow (chunk by sentences internally, never by visual paragraph) and highlight the current sentence with a soft background only; skip note/wisdom labels' meta text; never synthesize quran blocks.
4. Font size and line-height controls stay; add "ثبّت موضع القراءة" (resume position per chapter).

B) PINNED YA'RUB PORTRAIT
5. Entity yarub has alwaysShow:true and heroPortrait:"yarub-hero". When the story yarub-ibn-qahtan is opened: show his portrait as a large hero banner at the top of the story page (face visible, majestic, gradient fade into the background), and inside the reader keep a small circular portrait (48px) pinned at the top corner that stays visible while scrolling; tapping it opens the full image in the lightbox with the download button. Also show his portrait as the story's cover in the library/home. If the image is not uploaded yet show the neutral placeholder card with the text "صورة يعرب قريباً" (no generated or substitute face).
6. In entity pages: faces are shown only for entities with faceAllowed:true. Prophet entities (prophet:true) never get a face; keep the rule.

C) PACK FORMAT v2 (format:"muk-pack-v2")
7. Manifest public/content/packs/yarub-ibn-qahtan.pack.json has: title, banner, display{mode:"flow",partRibbons,pinnedEntity,heroPortrait}, books[{n,title,file}], chapters[] index (id, order, book, status, title, free, words, partWords, entityIds, placeImageIds, mapPoints, contentFile), entities[], imagePrompts[]. The chapter text is NOT in the manifest: load it lazily from public/content/packs/<contentFile> (yarub-content-book1..6.json) only when a chapter is opened, cache it in IndexedDB. Place all 7 files in public/content/packs/ UNCHANGED. Chapters with status:"pending" show "قريباً" and are not clickable. Chapters with free:true are open to everyone; the rest follow the subscription rule.
8. New part type "context" (خلفية تاريخية) and new block type "wisdom" must be supported everywhere (reader, TTS, translation extraction, search). Entities with fictional:true show a small tag "شخصية متخيَّلة".
9. Images: imagePrompts[].id links to uploaded images by the same id (use the existing image-upload tool in /debug or admin). Entities[].images lists their image ids; the first existing one is the portrait. Never reuse one image for two entities.
10. Registry check (existing duplicate rules): entities already in the app (e.g. قحطان, جرهم) must not be duplicated; if found, link them instead of creating new ones (match by Arabic name) and keep my face-rule flags.
11. /debug: add "Pack v2 check": manifest valid, all 6 content files present, chapter/word counts vs manifest, entity/image ids resolved, count of images uploaded vs missing, no quran text present, no prophet face.

At the end tell me only: what you found, what changed, and the /debug "Pack v2 check" result. Do not print file contents.
```
