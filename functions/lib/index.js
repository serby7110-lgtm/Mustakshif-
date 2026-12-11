"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.serveAudio = exports.generateAudio = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const genai_1 = require("@google/genai");
const app_1 = require("firebase-admin/app");
const auth_1 = require("firebase-admin/auth");
const firestore_1 = require("firebase-admin/firestore");
const storage_1 = require("firebase-admin/storage");
const https_1 = require("firebase-functions/v2/https");
const params_1 = require("firebase-functions/params");
const ttsConfig_1 = require("./ttsConfig");
const mp3Encoder_1 = require("./mp3Encoder");
if ((0, app_1.getApps)().length === 0) {
    (0, app_1.initializeApp)();
}
const FIRESTORE_DATABASE_ID = process.env.FIRESTORE_DATABASE_ID ||
    'ai-studio-mustakshif-90a2dbac-fdc5-476a-b2b4-a1eaae4990ff';
const db = FIRESTORE_DATABASE_ID === '(default)'
    ? (0, firestore_1.getFirestore)()
    : (0, firestore_1.getFirestore)(FIRESTORE_DATABASE_ID);
const geminiApiKey = (0, params_1.defineSecret)('GEMINI_API_KEY');
const CONTENT_DIR = node_path_1.default.resolve(__dirname, '../content');
const pronunciationCache = new Map();
function loadPronunciationDict(lang) {
    const cached = pronunciationCache.get(lang);
    if (cached)
        return cached;
    const filePath = node_path_1.default.join(CONTENT_DIR, 'pronunciation', `${lang}.json`);
    if (!node_fs_1.default.existsSync(filePath))
        return {};
    const parsed = JSON.parse(node_fs_1.default.readFileSync(filePath, 'utf8'));
    pronunciationCache.set(lang, parsed);
    return parsed;
}
function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function applyPronunciationDictionary(text, lang) {
    if (!text)
        return '';
    const dict = loadPronunciationDict(lang);
    const entries = Object.entries(dict)
        .filter(([k, v]) => k.trim().length > 0 && typeof v === 'string' && v.length > 0)
        .sort((a, b) => b[0].length - a[0].length);
    let result = text;
    for (const [term, replacement] of entries) {
        const escaped = escapeRegExp(term);
        if (lang === 'ar') {
            const arPattern = new RegExp(`(?<![\\p{L}\\p{M}])([وفبكل])?${escaped}(?![\\p{L}\\p{M}])`, 'gu');
            result = result.replace(arPattern, (_m, prefix) => prefix ? `${prefix}${replacement}` : replacement);
        }
        else if (lang === 'th') {
            result = result.replace(new RegExp(escaped, 'g'), replacement);
        }
        else {
            const latinPattern = new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'giu');
            result = result.replace(latinPattern, replacement);
        }
    }
    return result;
}
function loadStoryMetaServer(storyId) {
    if (!/^[a-z0-9-]+$/.test(storyId))
        return null;
    const metaPath = node_path_1.default.join(CONTENT_DIR, 'stories', storyId, 'meta.json');
    if (!node_fs_1.default.existsSync(metaPath))
        return null;
    return JSON.parse(node_fs_1.default.readFileSync(metaPath, 'utf8'));
}
function loadStoryLangServer(storyId, lang) {
    if (!/^[a-z0-9-]+$/.test(storyId))
        return null;
    const langPath = node_path_1.default.join(CONTENT_DIR, 'stories', storyId, `${lang}.json`);
    if (!node_fs_1.default.existsSync(langPath))
        return null;
    return JSON.parse(node_fs_1.default.readFileSync(langPath, 'utf8'));
}
function buildStoragePath(storyId, lang, voice, chapterId, paragraphIndex) {
    return `audio/${storyId}/${lang}/${voice}/${chapterId}/${paragraphIndex}.mp3`;
}
async function verifyAdminBearerToken(authHeader) {
    if (!authHeader || !authHeader.startsWith('Bearer '))
        return null;
    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken)
        return null;
    try {
        const decoded = await (0, auth_1.getAuth)().verifyIdToken(idToken);
        if (decoded.email === ttsConfig_1.ALLOWED_ADMIN_EMAIL && decoded.email_verified === true) {
            return decoded.email;
        }
        return null;
    }
    catch {
        return null;
    }
}
async function verifySubscriptionEntitlement(req) {
    // 1. Admin Firebase Auth token always authorized
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
    if (await verifyAdminBearerToken(authHeader)) {
        return true;
    }
    // 2. Server-side subscription entitlement token stored in Firestore `subscriptions/{token}`
    const headerToken = req.headers['x-subscription-token'];
    const queryToken = req.query.token;
    const token = typeof headerToken === 'string'
        ? headerToken.trim()
        : typeof queryToken === 'string'
            ? queryToken.trim()
            : '';
    if (!token || !/^[a-zA-Z0-9_.:-]{8,256}$/.test(token)) {
        return false;
    }
    try {
        const doc = await db.collection('subscriptions').doc(token).get();
        if (!doc.exists)
            return false;
        const data = doc.data();
        if (!data?.active)
            return false;
        if (typeof data.expiresAtMs === 'number' && data.expiresAtMs < Date.now()) {
            return false;
        }
        return true;
    }
    catch {
        return false;
    }
}
function extractParagraphJobs(meta, storyLang, storyId, lang, voice, chapterId, onlyParagraphs) {
    const onlySet = onlyParagraphs
        ? new Set(onlyParagraphs.map((item) => `${item.chapterId}::${item.blockIndex}`))
        : null;
    const targetDescriptors = [...(meta.chapters || [])]
        .sort((a, b) => a.order - b.order)
        .filter((ch) => !chapterId || ch.id === chapterId);
    const jobs = [];
    let skippedQuranCount = 0;
    let breakCount = 0;
    for (const desc of targetDescriptors) {
        const chapter = storyLang.chapters?.[desc.id];
        if (!chapter || !Array.isArray(chapter.content))
            continue;
        chapter.content.forEach((block, blockIndex) => {
            if (block.type === 'quran') {
                skippedQuranCount += 1;
                return;
            }
            if (block.type === 'break') {
                breakCount += 1;
                return;
            }
            if (onlySet && !onlySet.has(`${desc.id}::${blockIndex}`)) {
                return;
            }
            const rawText = block.type === 'verse'
                ? (block.lines || [])
                    .map((l) => l.trim())
                    .filter(Boolean)
                    .join('\n')
                : (block.text || '').trim();
            if (!rawText)
                return;
            const preparedText = applyPronunciationDictionary(rawText, lang);
            jobs.push({
                chapterId: desc.id,
                blockIndex,
                preparedText,
                storagePath: buildStoragePath(storyId, lang, voice, desc.id, blockIndex),
            });
        });
    }
    return { targetDescriptors, jobs, skippedQuranCount, breakCount };
}
async function readOrInitManifestFromStorage(bucket) {
    const file = bucket.file('audio/manifest.json');
    const [exists] = await file.exists();
    if (exists) {
        const [buf] = await file.download();
        return JSON.parse(buf.toString('utf8'));
    }
    const staticPath = node_path_1.default.join(CONTENT_DIR, 'audio-manifest.json');
    if (node_fs_1.default.existsSync(staticPath)) {
        return JSON.parse(node_fs_1.default.readFileSync(staticPath, 'utf8'));
    }
    return { version: 1, updatedAt: new Date().toISOString(), stories: {} };
}
async function synthesizeWithGeminiTts(text, voiceName, apiKey) {
    const ai = new genai_1.GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: {
            headers: {
                'User-Agent': 'aistudio-build',
            },
        },
    });
    const response = await ai.models.generateContent({
        model: ttsConfig_1.GEMINI_TTS_MODEL,
        contents: [
            {
                role: 'user',
                parts: [
                    {
                        text,
                        speechMetadata: {
                            style: ttsConfig_1.STORYTELLER_STYLE_INSTRUCTION,
                        },
                    },
                ],
            },
        ],
        config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
                voiceConfig: {
                    prebuiltVoiceConfig: {
                        voiceName,
                    },
                },
            },
        },
    });
    const b64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!b64) {
        throw new Error('Gemini TTS response missing inline audio data');
    }
    const wavBuffer = Buffer.from(b64, 'base64');
    return await (0, mp3Encoder_1.encodeWavBufferToMonoMp3)(wavBuffer, ttsConfig_1.AUDIO_BITRATE_KBPS);
}
/**
 * Admin Cloud Function: generateAudio(storyId, lang, voice, chapterId?)
 * Supports dry-run estimation, live NDJSON progress streaming, skipping existing files,
 * retrying failed paragraphs, explicit no-audio marking, and manifest persistence.
 */
exports.generateAudio = (0, https_1.onRequest)({
    cors: true,
    secrets: [geminiApiKey],
    timeoutSeconds: 540,
    memory: '1GiB',
}, async (req, res) => {
    const adminEmail = await verifyAdminBearerToken(req.headers.authorization);
    if (!adminEmail) {
        res.status(403).json({ error: 'Forbidden: authorized admin account required' });
        return;
    }
    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    const body = (req.body || {});
    const storyId = (body.storyId || '').trim();
    const lang = body.lang;
    const voice = body.voice;
    const chapterId = body.chapterId ? body.chapterId.trim() : undefined;
    if (!storyId || !lang || !['ar', 'en', 'id', 'th'].includes(lang)) {
        res.status(400).json({ error: 'Invalid storyId or lang' });
        return;
    }
    if (voice !== 'male' && voice !== 'female') {
        res.status(400).json({ error: 'Invalid voice (expected male or female)' });
        return;
    }
    const meta = loadStoryMetaServer(storyId);
    const storyLang = loadStoryLangServer(storyId, lang);
    if (!meta || !storyLang) {
        res.status(404).json({ error: `Story or language bundle not found for ${storyId}/${lang}` });
        return;
    }
    const bucket = (0, storage_1.getStorage)().bucket();
    if (body.markNoAudio && chapterId) {
        const manifest = await readOrInitManifestFromStorage(bucket);
        manifest.stories[storyId] ||= { chapters: {} };
        manifest.stories[storyId].chapters[chapterId] ||= {};
        manifest.stories[storyId].chapters[chapterId][lang] ||= {};
        manifest.stories[storyId].chapters[chapterId][lang].noAudio = true;
        manifest.updatedAt = new Date().toISOString();
        await bucket
            .file('audio/manifest.json')
            .save(JSON.stringify(manifest, null, 2), { contentType: 'application/json' });
        await db
            .collection('audioManifest')
            .doc(storyId)
            .set(manifest.stories[storyId], { merge: true });
        res.status(200).json({ ok: true, manifest });
        return;
    }
    const { targetDescriptors, jobs, skippedQuranCount, breakCount } = extractParagraphJobs(meta, storyLang, storyId, lang, voice, chapterId, body.onlyParagraphs);
    const totalChars = jobs.reduce((sum, j) => sum + j.preparedText.length, 0);
    const charsPerToken = lang === 'ar'
        ? ttsConfig_1.GEMINI_TTS_PRICING.arabicCharsPerInputToken
        : ttsConfig_1.GEMINI_TTS_PRICING.latinCharsPerInputToken;
    const estimatedInputTokens = Math.ceil(totalChars / charsPerToken);
    const estimatedAudioSeconds = Math.ceil(totalChars / ttsConfig_1.GEMINI_TTS_PRICING.avgCharsPerSecond);
    const estimatedOutputTokens = estimatedAudioSeconds * ttsConfig_1.GEMINI_TTS_PRICING.audioTokensPerSecond;
    const estimatedUsdCost = Math.round(((estimatedInputTokens / 1_000_000) * ttsConfig_1.GEMINI_TTS_PRICING.inputTextUsdPerMillion +
        (estimatedOutputTokens / 1_000_000) * ttsConfig_1.GEMINI_TTS_PRICING.outputAudioUsdPerMillion) *
        10000) / 10000;
    if (body.dryRun) {
        res.status(200).json({
            dryRun: true,
            model: ttsConfig_1.GEMINI_TTS_MODEL,
            voiceName: ttsConfig_1.TTS_VOICES[lang][voice],
            storyId,
            lang,
            voice,
            chapterId: chapterId ?? null,
            chapterCount: targetDescriptors.length,
            paragraphCount: jobs.length,
            skippedQuranCount,
            breakCount,
            totalChars,
            estimatedInputTokens,
            estimatedAudioSeconds,
            estimatedOutputTokens,
            estimatedUsdCost,
        });
        return;
    }
    const apiKey = geminiApiKey.value() || process.env.GEMINI_API_KEY || '';
    if (!apiKey) {
        res.status(500).json({ error: 'GEMINI_API_KEY secret is not configured' });
        return;
    }
    const skipExisting = body.skipExisting !== false;
    const voiceName = ttsConfig_1.TTS_VOICES[lang][voice];
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Transfer-Encoding', 'chunked');
    const writeEvent = (payload) => {
        res.write(`${JSON.stringify(payload)}\n`);
    };
    writeEvent({
        type: 'start',
        total: jobs.length,
        model: ttsConfig_1.GEMINI_TTS_MODEL,
        voiceName,
        estimatedUsdCost,
    });
    const succeededByChapter = new Map();
    const failed = [];
    for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i];
        const storageFile = bucket.file(job.storagePath);
        try {
            if (skipExisting) {
                const [exists] = await storageFile.exists();
                if (exists) {
                    if (!succeededByChapter.has(job.chapterId)) {
                        succeededByChapter.set(job.chapterId, new Set());
                    }
                    succeededByChapter.get(job.chapterId).add(job.blockIndex);
                    writeEvent({
                        type: 'skip',
                        index: i,
                        total: jobs.length,
                        chapterId: job.chapterId,
                        blockIndex: job.blockIndex,
                        storagePath: job.storagePath,
                    });
                    continue;
                }
            }
            const mp3Buffer = await synthesizeWithGeminiTts(job.preparedText, voiceName, apiKey);
            await storageFile.save(mp3Buffer, {
                contentType: 'audio/mpeg',
                metadata: {
                    cacheControl: 'public, max-age=31536000',
                    metadata: {
                        storyId,
                        lang,
                        voice,
                        chapterId: job.chapterId,
                        blockIndex: String(job.blockIndex),
                        model: ttsConfig_1.GEMINI_TTS_MODEL,
                    },
                },
            });
            if (!succeededByChapter.has(job.chapterId)) {
                succeededByChapter.set(job.chapterId, new Set());
            }
            succeededByChapter.get(job.chapterId).add(job.blockIndex);
            writeEvent({
                type: 'progress',
                index: i,
                total: jobs.length,
                chapterId: job.chapterId,
                blockIndex: job.blockIndex,
                storagePath: job.storagePath,
                bytes: mp3Buffer.length,
            });
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            failed.push({ chapterId: job.chapterId, blockIndex: job.blockIndex, error: msg });
            writeEvent({
                type: 'error',
                index: i,
                total: jobs.length,
                chapterId: job.chapterId,
                blockIndex: job.blockIndex,
                error: msg,
            });
        }
    }
    // Update manifest in Storage + Firestore
    const manifest = await readOrInitManifestFromStorage(bucket);
    manifest.stories[storyId] ||= { chapters: {} };
    const nowIso = new Date().toISOString();
    for (const [chId, blockSet] of succeededByChapter.entries()) {
        manifest.stories[storyId].chapters[chId] ||= {};
        manifest.stories[storyId].chapters[chId][lang] ||= {};
        const langEntry = manifest.stories[storyId].chapters[chId][lang];
        const prevEntry = langEntry[voice] || {};
        const mergedParagraphs = Array.from(new Set([...(prevEntry.paragraphs || []), ...Array.from(blockSet)])).sort((a, b) => a - b);
        langEntry.noAudio = false;
        langEntry[voice] = {
            ready: mergedParagraphs.length > 0,
            status: 'ready',
            paragraphs: mergedParagraphs,
            voiceName,
            updatedAt: nowIso,
        };
    }
    manifest.updatedAt = nowIso;
    await bucket
        .file('audio/manifest.json')
        .save(JSON.stringify(manifest, null, 2), { contentType: 'application/json' });
    await db
        .collection('audioManifest')
        .doc(storyId)
        .set(manifest.stories[storyId], { merge: true });
    writeEvent({
        type: 'complete',
        succeededCount: Array.from(succeededByChapter.values()).reduce((s, set) => s + set.size, 0),
        failed,
        manifest,
    });
    res.end();
});
/**
 * Public/Gated Audio Streaming Cloud Function:
 * - action=manifest returns the runtime audio manifest JSON
 * - free=true chapters stream freely
 * - free=false chapters strictly require server-side subscription verification (or admin ID token)
 */
exports.serveAudio = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    if (req.method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    const action = typeof req.query.action === 'string' ? req.query.action : '';
    const bucket = (0, storage_1.getStorage)().bucket();
    if (action === 'manifest') {
        try {
            const manifest = await readOrInitManifestFromStorage(bucket);
            res.setHeader('Cache-Control', 'public, max-age=60');
            res.status(200).json(manifest);
        }
        catch {
            res.status(200).json({ version: 1, stories: {} });
        }
        return;
    }
    const storyId = typeof req.query.storyId === 'string' ? req.query.storyId.trim() : '';
    const lang = typeof req.query.lang === 'string' ? req.query.lang.trim() : null;
    const voice = typeof req.query.voice === 'string' ? req.query.voice.trim() : null;
    const chapterId = typeof req.query.chapterId === 'string' ? req.query.chapterId.trim() : '';
    const paragraphIndex = Number.parseInt(String(req.query.paragraphIndex ?? ''), 10);
    if (!storyId ||
        !chapterId ||
        !lang ||
        !['ar', 'en', 'id', 'th'].includes(lang) ||
        (voice !== 'male' && voice !== 'female') ||
        !Number.isFinite(paragraphIndex) ||
        paragraphIndex < 0) {
        res.status(400).json({ error: 'Invalid audio query parameters' });
        return;
    }
    const meta = loadStoryMetaServer(storyId);
    if (!meta) {
        res.status(404).json({ error: 'Story not found' });
        return;
    }
    const chapterDescriptor = meta.chapters.find((c) => c.id === chapterId);
    if (!chapterDescriptor) {
        res.status(404).json({ error: 'Chapter not found' });
        return;
    }
    // Enforce server-side access control for non-free chapters
    if (!chapterDescriptor.free) {
        const authorized = await verifySubscriptionEntitlement(req);
        if (!authorized) {
            res.status(403).json({
                error: 'SUBSCRIPTION_REQUIRED',
                message: 'Active subscription required to stream this chapter audio.',
            });
            return;
        }
    }
    const storagePath = buildStoragePath(storyId, lang, voice, chapterId, paragraphIndex);
    const file = bucket.file(storagePath);
    const [exists] = await file.exists();
    if (!exists) {
        res.status(404).json({ error: 'Audio file not found' });
        return;
    }
    const [metadata] = await file.getMetadata();
    const totalSize = Number(metadata.size || 0);
    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : '';
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', chapterDescriptor.free ? 'public, max-age=86400' : 'private, max-age=3600');
    if (rangeHeader && totalSize > 0) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
        if (match) {
            const start = match[1] ? Number.parseInt(match[1], 10) : 0;
            const end = match[2] ? Math.min(totalSize - 1, Number.parseInt(match[2], 10)) : totalSize - 1;
            if (start <= end && start < totalSize) {
                res.status(206);
                res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
                res.setHeader('Content-Length', String(end - start + 1));
                file.createReadStream({ start, end }).pipe(res);
                return;
            }
        }
    }
    if (totalSize > 0) {
        res.setHeader('Content-Length', String(totalSize));
    }
    res.status(200);
    file.createReadStream().pipe(res);
});
