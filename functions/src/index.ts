import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import {
  ALLOWED_ADMIN_EMAIL,
  AUDIO_BITRATE_KBPS,
  GEMINI_TTS_MODEL,
  GEMINI_TTS_PRICING,
  STORYTELLER_STYLE_INSTRUCTION,
  TTS_VOICES,
  type AppLang,
  type NeuralVoiceGender,
} from './ttsConfig';
import { encodeWavBufferToMonoMp3 } from './mp3Encoder';

if (getApps().length === 0) {
  initializeApp();
}

const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID ||
  'ai-studio-mustakshif-90a2dbac-fdc5-476a-b2b4-a1eaae4990ff';
const db =
  FIRESTORE_DATABASE_ID === '(default)'
    ? getFirestore()
    : getFirestore(FIRESTORE_DATABASE_ID);

const geminiApiKey = defineSecret('GEMINI_API_KEY');

const CONTENT_DIR = path.resolve(__dirname, '../content');

interface StoryBlock {
  type: 'p' | 'verse' | 'quran' | 'break';
  text?: string;
  lines?: string[];
}

interface StoryMeta {
  id: string;
  chapters: Array<{
    id: string;
    order: number;
    free: boolean;
  }>;
}

interface StoryLanguageFile {
  id: string;
  language: AppLang;
  chapters: Record<string, { title: string; content: StoryBlock[] }>;
}

const pronunciationCache = new Map<AppLang, Record<string, string>>();

function loadPronunciationDict(lang: AppLang): Record<string, string> {
  const cached = pronunciationCache.get(lang);
  if (cached) return cached;
  const filePath = path.join(CONTENT_DIR, 'pronunciation', `${lang}.json`);
  if (!fs.existsSync(filePath)) return {};
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, string>;
  pronunciationCache.set(lang, parsed);
  return parsed;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function applyPronunciationDictionary(text: string, lang: AppLang): string {
  if (!text) return '';
  const dict = loadPronunciationDict(lang);
  const entries = Object.entries(dict)
    .filter(([k, v]) => k.trim().length > 0 && typeof v === 'string' && v.length > 0)
    .sort((a, b) => b[0].length - a[0].length);

  let result = text;
  for (const [term, replacement] of entries) {
    const escaped = escapeRegExp(term);
    if (lang === 'ar') {
      const arPattern = new RegExp(`(?<![\\p{L}\\p{M}])([وفبكل])?${escaped}(?![\\p{L}\\p{M}])`, 'gu');
      result = result.replace(arPattern, (_m, prefix: string | undefined) =>
        prefix ? `${prefix}${replacement}` : replacement
      );
    } else if (lang === 'th') {
      result = result.replace(new RegExp(escaped, 'g'), replacement);
    } else {
      const latinPattern = new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'giu');
      result = result.replace(latinPattern, replacement);
    }
  }
  return result;
}

function loadStoryMetaServer(storyId: string): StoryMeta | null {
  if (!/^[a-z0-9-]+$/.test(storyId)) return null;
  const metaPath = path.join(CONTENT_DIR, 'stories', storyId, 'meta.json');
  if (!fs.existsSync(metaPath)) return null;
  return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoryMeta;
}

function loadStoryLangServer(storyId: string, lang: AppLang): StoryLanguageFile | null {
  if (!/^[a-z0-9-]+$/.test(storyId)) return null;
  const langPath = path.join(CONTENT_DIR, 'stories', storyId, `${lang}.json`);
  if (!fs.existsSync(langPath)) return null;
  return JSON.parse(fs.readFileSync(langPath, 'utf8')) as StoryLanguageFile;
}

function buildStoragePath(
  storyId: string,
  lang: AppLang,
  voice: NeuralVoiceGender,
  chapterId: string,
  paragraphIndex: number
): string {
  return `audio/${storyId}/${lang}/${voice}/${chapterId}/${paragraphIndex}.mp3`;
}

async function verifyAdminBearerToken(authHeader: string | undefined): Promise<string | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) return null;
  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    if (decoded.email === ALLOWED_ADMIN_EMAIL && decoded.email_verified === true) {
      return decoded.email;
    }
    return null;
  } catch {
    return null;
  }
}

async function verifySubscriptionEntitlement(req: {
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, unknown>;
}): Promise<boolean> {
  // 1. Admin Firebase Auth token always authorized
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  if (await verifyAdminBearerToken(authHeader)) {
    return true;
  }

  // 2. Server-side subscription entitlement token stored in Firestore `subscriptions/{token}`
  const headerToken = req.headers['x-subscription-token'];
  const queryToken = req.query.token;
  const token =
    typeof headerToken === 'string'
      ? headerToken.trim()
      : typeof queryToken === 'string'
      ? queryToken.trim()
      : '';

  if (!token || !/^[a-zA-Z0-9_.:-]{8,256}$/.test(token)) {
    return false;
  }

  try {
    const doc = await db.collection('subscriptions').doc(token).get();
    if (!doc.exists) return false;
    const data = doc.data() as { active?: boolean; expiresAtMs?: number } | undefined;
    if (!data?.active) return false;
    if (typeof data.expiresAtMs === 'number' && data.expiresAtMs < Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractParagraphJobs(
  meta: StoryMeta,
  storyLang: StoryLanguageFile,
  storyId: string,
  lang: AppLang,
  voice: NeuralVoiceGender,
  chapterId?: string,
  onlyParagraphs?: Array<{ chapterId: string; blockIndex: number }>
) {
  const onlySet = onlyParagraphs
    ? new Set(onlyParagraphs.map((item) => `${item.chapterId}::${item.blockIndex}`))
    : null;

  const targetDescriptors = [...(meta.chapters || [])]
    .sort((a, b) => a.order - b.order)
    .filter((ch) => !chapterId || ch.id === chapterId);

  const jobs: Array<{
    chapterId: string;
    blockIndex: number;
    preparedText: string;
    storagePath: string;
  }> = [];
  let skippedQuranCount = 0;
  let breakCount = 0;

  for (const desc of targetDescriptors) {
    const chapter = storyLang.chapters?.[desc.id];
    if (!chapter || !Array.isArray(chapter.content)) continue;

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

      const rawText =
        block.type === 'verse'
          ? (block.lines || [])
              .map((l) => l.trim())
              .filter(Boolean)
              .join('\n')
          : (block.text || '').trim();

      if (!rawText) return;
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

type StorageBucket = ReturnType<ReturnType<typeof getStorage>['bucket']>;

async function readOrInitManifestFromStorage(bucket: StorageBucket) {
  const file = bucket.file('audio/manifest.json');
  const [exists] = await file.exists();
  if (exists) {
    const [buf] = await file.download();
    return JSON.parse(buf.toString('utf8')) as {
      version: number;
      updatedAt: string;
      stories: Record<string, { chapters: Record<string, Record<string, unknown>> }>;
    };
  }

  const staticPath = path.join(CONTENT_DIR, 'audio-manifest.json');
  if (fs.existsSync(staticPath)) {
    return JSON.parse(fs.readFileSync(staticPath, 'utf8'));
  }

  return { version: 1, updatedAt: new Date().toISOString(), stories: {} };
}

async function synthesizeWithGeminiTts(
  text: string,
  voiceName: string,
  apiKey: string
): Promise<Buffer> {
  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await (ai.models.generateContent as unknown as (args: unknown) => Promise<{
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { data?: string; mimeType?: string };
        }>;
      };
    }>;
  }>)({
    model: GEMINI_TTS_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            speechMetadata: {
              style: STORYTELLER_STYLE_INSTRUCTION,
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
  return await encodeWavBufferToMonoMp3(wavBuffer, AUDIO_BITRATE_KBPS);
}

/**
 * Admin Cloud Function: generateAudio(storyId, lang, voice, chapterId?)
 * Supports dry-run estimation, live NDJSON progress streaming, skipping existing files,
 * retrying failed paragraphs, explicit no-audio marking, and manifest persistence.
 */
export const generateAudio = onRequest(
  {
    cors: true,
    secrets: [geminiApiKey],
    timeoutSeconds: 540,
    memory: '1GiB',
  },
  async (req, res) => {
    const adminEmail = await verifyAdminBearerToken(req.headers.authorization);
    if (!adminEmail) {
      res.status(403).json({ error: 'Forbidden: authorized admin account required' });
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const body = (req.body || {}) as {
      storyId?: string;
      lang?: AppLang;
      voice?: NeuralVoiceGender;
      chapterId?: string;
      dryRun?: boolean;
      skipExisting?: boolean;
      onlyParagraphs?: Array<{ chapterId: string; blockIndex: number }>;
      markNoAudio?: boolean;
    };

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

    const bucket = getStorage().bucket();

    if (body.markNoAudio && chapterId) {
      const manifest = await readOrInitManifestFromStorage(bucket);
      manifest.stories[storyId] ||= { chapters: {} };
      manifest.stories[storyId].chapters[chapterId] ||= {};
      manifest.stories[storyId].chapters[chapterId][lang] ||= {};
      (manifest.stories[storyId].chapters[chapterId][lang] as Record<string, unknown>).noAudio = true;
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

    const { targetDescriptors, jobs, skippedQuranCount, breakCount } = extractParagraphJobs(
      meta,
      storyLang,
      storyId,
      lang,
      voice,
      chapterId,
      body.onlyParagraphs
    );

    const totalChars = jobs.reduce((sum, j) => sum + j.preparedText.length, 0);
    const charsPerToken =
      lang === 'ar'
        ? GEMINI_TTS_PRICING.arabicCharsPerInputToken
        : GEMINI_TTS_PRICING.latinCharsPerInputToken;
    const estimatedInputTokens = Math.ceil(totalChars / charsPerToken);
    const estimatedAudioSeconds = Math.ceil(totalChars / GEMINI_TTS_PRICING.avgCharsPerSecond);
    const estimatedOutputTokens = estimatedAudioSeconds * GEMINI_TTS_PRICING.audioTokensPerSecond;
    const estimatedUsdCost =
      Math.round(
        ((estimatedInputTokens / 1_000_000) * GEMINI_TTS_PRICING.inputTextUsdPerMillion +
          (estimatedOutputTokens / 1_000_000) * GEMINI_TTS_PRICING.outputAudioUsdPerMillion) *
          10000
      ) / 10000;

    if (body.dryRun) {
      res.status(200).json({
        dryRun: true,
        model: GEMINI_TTS_MODEL,
        voiceName: TTS_VOICES[lang][voice],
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
    const voiceName = TTS_VOICES[lang][voice];

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Transfer-Encoding', 'chunked');

    const writeEvent = (payload: Record<string, unknown>) => {
      res.write(`${JSON.stringify(payload)}\n`);
    };

    writeEvent({
      type: 'start',
      total: jobs.length,
      model: GEMINI_TTS_MODEL,
      voiceName,
      estimatedUsdCost,
    });

    const succeededByChapter = new Map<string, Set<number>>();
    const failed: Array<{ chapterId: string; blockIndex: number; error: string }> = [];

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
            succeededByChapter.get(job.chapterId)!.add(job.blockIndex);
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
              model: GEMINI_TTS_MODEL,
            },
          },
        });

        if (!succeededByChapter.has(job.chapterId)) {
          succeededByChapter.set(job.chapterId, new Set());
        }
        succeededByChapter.get(job.chapterId)!.add(job.blockIndex);

        writeEvent({
          type: 'progress',
          index: i,
          total: jobs.length,
          chapterId: job.chapterId,
          blockIndex: job.blockIndex,
          storagePath: job.storagePath,
          bytes: mp3Buffer.length,
        });
      } catch (err) {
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
      const langEntry = manifest.stories[storyId].chapters[chId][lang] as Record<string, unknown>;
      const prevEntry = (langEntry[voice] as { paragraphs?: number[] } | undefined) || {};
      const mergedParagraphs = Array.from(
        new Set([...(prevEntry.paragraphs || []), ...Array.from(blockSet)])
      ).sort((a, b) => a - b);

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
  }
);

/**
 * Public/Gated Audio Streaming Cloud Function:
 * - action=manifest returns the runtime audio manifest JSON
 * - free=true chapters stream freely
 * - free=false chapters strictly require server-side subscription verification (or admin ID token)
 */
export const serveAudio = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const action = typeof req.query.action === 'string' ? req.query.action : '';
  const bucket = getStorage().bucket();

  if (action === 'manifest') {
    try {
      const manifest = await readOrInitManifestFromStorage(bucket);
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.status(200).json(manifest);
    } catch {
      res.status(200).json({ version: 1, stories: {} });
    }
    return;
  }

  const storyId = typeof req.query.storyId === 'string' ? req.query.storyId.trim() : '';
  const lang = typeof req.query.lang === 'string' ? (req.query.lang.trim() as AppLang) : null;
  const voice = typeof req.query.voice === 'string' ? (req.query.voice.trim() as NeuralVoiceGender) : null;
  const chapterId = typeof req.query.chapterId === 'string' ? req.query.chapterId.trim() : '';
  const paragraphIndex = Number.parseInt(String(req.query.paragraphIndex ?? ''), 10);

  if (
    !storyId ||
    !chapterId ||
    !lang ||
    !['ar', 'en', 'id', 'th'].includes(lang) ||
    (voice !== 'male' && voice !== 'female') ||
    !Number.isFinite(paragraphIndex) ||
    paragraphIndex < 0
  ) {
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
  res.setHeader(
    'Cache-Control',
    chapterDescriptor.free ? 'public, max-age=86400' : 'private, max-age=3600'
  );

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
