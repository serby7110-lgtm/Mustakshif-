/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Full-stack Express server for Mustakshif:
 * - Serves Vite dev middleware in development and static dist/ in production on port 3000
 * - Exposes POST /api/tts backed by @google/genai (server-side GEMINI_API_KEY only)
 * - Normalizes Gemini TTS audio (WAV or headerless 24kHz PCM-16) and trims startup silence
 */

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  GEMINI_TTS_MODEL,
  formatGeminiStylePrompt,
  normalizeNarrationStyleMode,
} from './src/content/ttsModel.ts';
import { TRANSLATION_MODEL } from './src/content/translationModel.ts';
import {
  base64ToUint8Array,
  normalizeGeminiAudioToWavBytes,
  uint8ArrayToBase64,
} from './src/utils/wavAudioUtils.ts';
import {
  convertImageBufferToStoryWebp,
  getLiveStoryCoverStatuses,
  validateUploadableStoryId,
} from './src/server/storyCoverService.ts';
import {
  generateYarubPackImage,
  listImageStudioPacks,
} from './src/server/yarubImageService.ts';
import {
  IMAGE_STUDIO_MODEL_OPTIONS,
  YARUB_IMAGE_MODEL,
  YARUB_MIN_INTERVAL_MS,
  YARUB_PLACE_CHECK_MODEL,
} from './src/utils/yarubImageRules.ts';

type SupportedLang = 'ar' | 'en' | 'id' | 'th';
type VoiceGender = 'male' | 'female';

const ROOT_DIR = process.cwd();
function resolvePort(): number {
  const idx = process.argv.indexOf('--port');
  if (idx !== -1 && process.argv[idx + 1]) {
    const cliPort = Number(process.argv[idx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number(process.env.PORT);
  return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
}
const PORT = resolvePort();
const SUPPORTED_LANGS: readonly SupportedLang[] = ['ar', 'en', 'id', 'th'];

function loadVoicesMap(): Record<SupportedLang, Record<VoiceGender, string>> {
  const voicesPath = path.resolve(ROOT_DIR, 'src/content/ttsVoices.json');
  const raw = fs.readFileSync(voicesPath, 'utf8');
  return JSON.parse(raw) as Record<SupportedLang, Record<VoiceGender, string>>;
}

const VOICES_MAP = loadVoicesMap();
const ALLOWED_VOICE_NAMES = new Set<string>(
  Object.values(VOICES_MAP).flatMap((pair) => [pair.male, pair.female])
);

const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const ttsAi = GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const imageAi = GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
      httpOptions: {
        timeout: 120_000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

interface CachedServerTtsEntry {
  audioBase64: string;
  sampleRate: number;
  channels: number;
  voiceName: string;
}

const MAX_SERVER_TTS_CACHE = 120;
const serverTtsCache = new Map<string, CachedServerTtsEntry>();
const inFlightTtsRequests = new Map<string, Promise<CachedServerTtsEntry>>();
let quotaCooldownUntilMs = 0;

function getServerCachedTts(key: string): CachedServerTtsEntry | undefined {
  const hit = serverTtsCache.get(key);
  if (!hit) return undefined;
  serverTtsCache.delete(key);
  serverTtsCache.set(key, hit);
  return hit;
}

function setServerCachedTts(key: string, value: CachedServerTtsEntry): void {
  if (serverTtsCache.has(key)) {
    serverTtsCache.delete(key);
  }
  serverTtsCache.set(key, value);
  while (serverTtsCache.size > MAX_SERVER_TTS_CACHE) {
    const oldestKey = serverTtsCache.keys().next().value;
    if (oldestKey === undefined) break;
    serverTtsCache.delete(oldestKey);
  }
}

function resolveAllowedVoice(
  lang: SupportedLang,
  gender: VoiceGender,
  requestedVoiceName?: string
): string {
  if (requestedVoiceName && ALLOWED_VOICE_NAMES.has(requestedVoiceName)) {
    return requestedVoiceName;
  }
  const pair = VOICES_MAP[lang] ?? VOICES_MAP.ar;
  return gender === 'female' ? pair.female : pair.male;
}

function isQuotaOrRateError(err: unknown): boolean {
  const status = (err as { status?: number; statusCode?: number })?.status ??
    (err as { statusCode?: number })?.statusCode;
  if (status === 429) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /429|resource_exhausted|quota|rate limit/i.test(msg);
}

function parseRetryDelayMs(err: unknown): number {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const jsonDelayMatch = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (jsonDelayMatch) {
    const secs = Number(jsonDelayMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(60_000, Math.max(3_000, Math.ceil(secs * 1000)));
    }
  }
  const proseDelayMatch = msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  if (proseDelayMatch) {
    const secs = Number(proseDelayMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(60_000, Math.max(3_000, Math.ceil(secs * 1000)));
    }
  }
  return 20_000;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      ttsConfigured: Boolean(ttsAi),
      imageConfigured: Boolean(imageAi),
      model: GEMINI_TTS_MODEL,
      imageModel: YARUB_IMAGE_MODEL,
      cooldownSeconds: Math.max(0, Math.ceil((quotaCooldownUntilMs - Date.now()) / 1000)),
    });
  });

  app.get('/api/gemini/image-config', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      configured: Boolean(imageAi),
      model: YARUB_IMAGE_MODEL,
      availableModels: IMAGE_STUDIO_MODEL_OPTIONS,
      placeCheckModel: YARUB_PLACE_CHECK_MODEL,
      minIntervalMs: YARUB_MIN_INTERVAL_MS,
    });
  });

  app.get('/api/gemini/image-packs', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, packs: listImageStudioPacks(ROOT_DIR) });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to list packs.',
      });
    }
  });

  app.post(
    '/api/gemini/generate-image',
    express.json({ limit: '8mb' }),
    async (req: Request, res: Response) => {
      if (!imageAi) {
        res.status(503).json({
          ok: false,
          code: 'MISSING_API_KEY',
          model: YARUB_IMAGE_MODEL,
          error: 'GEMINI_API_KEY is not configured in the server environment.',
        });
        return;
      }

      const body = (req.body ?? {}) as {
        packId?: unknown;
        promptId?: unknown;
        model?: unknown;
        seed?: unknown;
        promptOverride?: unknown;
        referenceImageDataUrl?: unknown;
        referenceInstruction?: unknown;
      };

      const packId = typeof body.packId === 'string' ? body.packId.trim() : undefined;
      if (packId && !/^[a-z0-9-]+$/i.test(packId)) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_PACK',
          model: YARUB_IMAGE_MODEL,
          error: 'Invalid packId.',
        });
        return;
      }

      const promptId = typeof body.promptId === 'string' ? body.promptId.trim() : '';
      if (!promptId || !/^[a-z0-9_-]+$/i.test(promptId)) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_PROMPT_ID',
          model: YARUB_IMAGE_MODEL,
          error: 'Missing or invalid promptId.',
        });
        return;
      }

      const model = typeof body.model === 'string' ? body.model.trim() : undefined;
      const seed =
        typeof body.seed === 'number' && Number.isFinite(body.seed)
          ? Math.max(0, Math.floor(body.seed))
          : undefined;
      const promptOverride =
        typeof body.promptOverride === 'string' ? body.promptOverride.slice(0, 6000) : undefined;
      const referenceImageDataUrl =
        typeof body.referenceImageDataUrl === 'string' ? body.referenceImageDataUrl : undefined;
      const referenceInstruction =
        typeof body.referenceInstruction === 'string' ? body.referenceInstruction.slice(0, 300) : undefined;

      const outcome = await generateYarubPackImage({
        ai: imageAi,
        rootDir: ROOT_DIR,
        packId,
        promptId,
        model,
        seed,
        promptOverride,
        referenceImageDataUrl,
        referenceInstruction,
      });

      if (!outcome.ok) {
        if (outcome.retryAfterSeconds) {
          res.setHeader('Retry-After', String(outcome.retryAfterSeconds));
        }
        res.status(outcome.status).json(outcome);
        return;
      }

      res.json(outcome);
    }
  );

  app.get('/api/debug/story-covers', (_req: Request, res: Response) => {
    try {
      const covers = getLiveStoryCoverStatuses(ROOT_DIR);
      res.json({ ok: true, covers });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to inspect story covers.',
      });
    }
  });

  app.get('/api/debug/pack-images', (_req: Request, res: Response) => {
    try {
      const packsDir = path.resolve(ROOT_DIR, 'public/content/packs');
      const publicDir = path.resolve(ROOT_DIR, 'public');
      if (!fs.existsSync(packsDir)) {
        res.json({ ok: true, images: [] });
        return;
      }
      const files = fs
        .readdirSync(packsDir)
        .filter((f) => f.endsWith('.pack.json'))
        .sort();
      const images: Array<{
        packId: string;
        target: string;
        title: string;
        file: string;
        status: 'found' | 'missing';
        prompt: string;
        artStyleLine: string;
      }> = [];

      for (const fileName of files) {
        const raw = fs.readFileSync(path.join(packsDir, fileName), 'utf8');
        const pack = JSON.parse(raw) as {
          id?: string;
          artStyleLine?: string;
          imagePrompts?: Array<{
            target?: string;
            title?: string;
            file?: string;
            prompt?: string;
          }>;
        };
        const packId = pack.id || fileName.replace(/\.pack\.json$/, '');
        const artStyleLine = typeof pack.artStyleLine === 'string' ? pack.artStyleLine : '';
        for (const entry of pack.imagePrompts || []) {
          const rawFile = typeof entry.file === 'string' ? entry.file.trim() : '';
          const normalizedRel = rawFile.replace(/^\/+/, '').replace(/^public\//, '');
          const absCandidate = path.resolve(publicDir, normalizedRel);
          const insidePublic =
            absCandidate.startsWith(publicDir + path.sep) || absCandidate === publicDir;
          const exists = insidePublic && rawFile.length > 0 && fs.existsSync(absCandidate);
          images.push({
            packId,
            target: entry.target || '',
            title: entry.title || '',
            file: rawFile,
            status: exists ? 'found' : 'missing',
            prompt: typeof entry.prompt === 'string' ? entry.prompt : '',
            artStyleLine,
          });
        }
      }

      res.json({ ok: true, images });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to inspect pack images.',
      });
    }
  });

  app.post('/api/debug/translate', async (req: Request, res: Response) => {
    const devHeader = req.get('x-mustakshif-dev-tools') === '1';
    if (process.env.NODE_ENV === 'production' && !devHeader) {
      res.status(404).json({ ok: false, error: 'Not available in production.' });
      return;
    }
    if (!ttsAi) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        error: 'GEMINI_API_KEY is not configured in the server environment.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      lang?: unknown;
      items?: unknown;
      glossary?: unknown;
    };

    const targetLang =
      body.lang === 'en' || body.lang === 'id' || body.lang === 'th' ? body.lang : null;
    if (!targetLang) {
      res.status(400).json({ ok: false, error: 'Invalid target lang (expected en, id, or th).' });
      return;
    }

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items = rawItems
      .map((item) => {
        const obj = item as { i?: unknown; type?: unknown; text?: unknown };
        return {
          i: typeof obj.i === 'number' ? obj.i : -1,
          type: typeof obj.type === 'string' ? obj.type : 'p',
          text: typeof obj.text === 'string' ? obj.text : '',
        };
      })
      .filter((it) => it.i >= 0 && it.text.trim().length > 0);

    if (items.length === 0) {
      res.status(400).json({ ok: false, error: 'No translatable items provided.' });
      return;
    }

    const glossaryLines = Array.isArray(body.glossary)
      ? body.glossary
          .slice(0, 120)
          .map((g) => {
            const term = g as { ar?: string; target?: string; type?: string };
            if (!term?.ar || !term?.target) return '';
            return `- "${term.ar}" -> "${term.target}"${term.type ? ` (${term.type})` : ''}`;
          })
          .filter(Boolean)
          .join('\n')
      : '';

    const langDirective =
      targetLang === 'en'
        ? 'Clear, literary American English.'
        : targetLang === 'id'
        ? 'Standard Bahasa Indonesia, literary yet clear.'
        : 'Natural written Thai (no spaces inside words, proper punctuation, polite narrative register).';

    const systemInstruction = [
      `You are a literary translator translating Arabic historical/folklore storytelling into ${langDirective}`,
      'RULES (STRICT):',
      '1. Faithful, complete, literary translation in the same storytelling voice. NO summary, NO shortening, NO additions, NO explanations, NO modernizing.',
      '2. Return a JSON array with the EXACT same length, order, and integer "i" values as the input array.',
      '3. Translate every "p", "note", and "meta" item completely. Never return an empty string where the input has text.',
      '4. Do NOT translate Quranic verses or invent poem/verse text.',
      '5. Use the provided glossary spellings EXACTLY wherever those Arabic terms appear. For terms not in the glossary, choose ONE consistent spelling.',
      '6. Respectful phrases: preserve or render matching respectful formulas for رضي الله عنه/عنها ("may God be pleased with him/her"), ﷺ (keep ﷺ as is), عليه السلام ("peace be upon him"). No mockery of any belief, people, or person.',
      '7. Keep folklore framed as folklore and keep every "[NOTE]" or methodological disclaimer intact.',
      '8. Literary-part banners and "تخيّل أدبي" labels must be translated faithfully, never removed.',
      glossaryLines ? `\nGLOSSARY (use EXACT spellings):\n${glossaryLines}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const response = await ttsAi.models.generateContent({
        model: TRANSLATION_MODEL,
        contents: [
          {
            role: 'user',
            parts: [{ text: JSON.stringify(items) }],
          },
        ],
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                i: { type: Type.INTEGER },
                text: { type: Type.STRING },
              },
              required: ['i', 'text'],
            },
          },
        },
      });

      const rawText = response.text || '[]';
      const parsed = JSON.parse(rawText) as Array<{ i?: unknown; text?: unknown }>;
      if (!Array.isArray(parsed)) {
        res.status(502).json({ ok: false, error: 'Model returned non-array JSON.' });
        return;
      }

      const translated = parsed.map((row) => ({
        i: typeof row?.i === 'number' ? row.i : -1,
        text: typeof row?.text === 'string' ? row.text : '',
      }));

      res.json({
        ok: true,
        model: TRANSLATION_MODEL,
        items: translated,
      });
    } catch (err) {
      const isQuota = isQuotaOrRateError(err);
      const message = err instanceof Error ? err.message : 'Translation request failed.';
      console.error('[POST /api/debug/translate] error:', message);
      res.status(isQuota ? 429 : 502).json({
        ok: false,
        code: isQuota ? 'QUOTA_EXCEEDED' : 'TRANSLATION_ERROR',
        error: message,
      });
    }
  });

  app.post(
    '/api/debug/story-cover',
    express.raw({
      type: ['application/octet-stream', 'image/*'],
      limit: '25mb',
    }),
    async (req: Request, res: Response) => {
      const rawStoryId = typeof req.query.storyId === 'string' ? req.query.storyId : '';
      let storyId: string;
      try {
        storyId = validateUploadableStoryId(rawStoryId);
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid storyId.',
        });
        return;
      }

      const rawBody = req.body;
      if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
        res.status(400).json({
          ok: false,
          error: 'Missing binary image payload in request body.',
        });
        return;
      }

      try {
        const result = await convertImageBufferToStoryWebp({
          storyId,
          inputBuffer: rawBody,
          rootDir: ROOT_DIR,
          updateHashesFile: true,
        });
        res.json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to convert story cover to WebP.';
        console.error('[POST /api/debug/story-cover] conversion error:', message);
        res.status(400).json({ ok: false, error: message });
      }
    }
  );

  app.post('/api/tts', async (req: Request, res: Response) => {
    if (!ttsAi) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error: 'GEMINI_API_KEY is not configured in the server environment.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      text?: unknown;
      lang?: unknown;
      voiceGender?: unknown;
      voiceName?: unknown;
      styleMode?: unknown;
    };

    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    if (!rawText) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'Missing text for synthesis.' });
      return;
    }
    if (rawText.length > 5000) {
      res.status(400).json({ code: 'TEXT_TOO_LONG', error: 'Chunk text exceeds 5000 character limit.' });
      return;
    }

    const rawLang = typeof body.lang === 'string' ? body.lang.trim() : 'ar';
    const lang: SupportedLang = (SUPPORTED_LANGS as readonly string[]).includes(rawLang)
      ? (rawLang as SupportedLang)
      : 'ar';
    const voiceGender: VoiceGender = body.voiceGender === 'female' ? 'female' : 'male';
    const requestedVoice = typeof body.voiceName === 'string' ? body.voiceName.trim() : undefined;
    const selectedVoice = resolveAllowedVoice(lang, voiceGender, requestedVoice);
    const styleMode = normalizeNarrationStyleMode(body.styleMode);
    const instructedText = formatGeminiStylePrompt(rawText, styleMode);

    const cacheKey = `${GEMINI_TTS_MODEL}|${lang}|${selectedVoice}|${styleMode}|${instructedText}`;
    const cached = getServerCachedTts(cacheKey);
    if (cached) {
      res.json({
        audioBase64: cached.audioBase64,
        mimeType: 'audio/wav',
        sampleRate: cached.sampleRate,
        channels: cached.channels,
        model: GEMINI_TTS_MODEL,
        voiceName: cached.voiceName,
        styleMode,
        cached: true,
      });
      return;
    }

    const remainingCooldownMs = quotaCooldownUntilMs - Date.now();
    if (remainingCooldownMs > 0) {
      const retryAfterSeconds = Math.max(1, Math.ceil(remainingCooldownMs / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        retryAfterSeconds,
        error: `Gemini TTS rate limit cooldown active. Retry in ${retryAfterSeconds}s.`,
      });
      return;
    }

    try {
      let pending = inFlightTtsRequests.get(cacheKey);
      if (!pending) {
        pending = (async (): Promise<CachedServerTtsEntry> => {
          const response = await ttsAi.models.generateContent({
            model: GEMINI_TTS_MODEL,
            contents: [{ role: 'user', parts: [{ text: instructedText }] }],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: selectedVoice,
                  },
                },
              },
            },
          });

          const parts = response.candidates?.[0]?.content?.parts ?? [];
          const audioPart = parts.find(
            (p) => Boolean(p?.inlineData?.data && p.inlineData.data.length > 0)
          );
          const inlineData = audioPart?.inlineData;

          if (!inlineData?.data) {
            throw Object.assign(new Error('Gemini TTS returned no inline audio data.'), {
              status: 502,
              code: 'EMPTY_AUDIO',
            });
          }

          const rawBytes = base64ToUint8Array(inlineData.data);
          const normalized = normalizeGeminiAudioToWavBytes(rawBytes, inlineData.mimeType);
          const entry: CachedServerTtsEntry = {
            audioBase64: uint8ArrayToBase64(normalized.wavBytes),
            sampleRate: normalized.sampleRate,
            channels: normalized.channels,
            voiceName: selectedVoice,
          };
          setServerCachedTts(cacheKey, entry);
          return entry;
        })().finally(() => {
          inFlightTtsRequests.delete(cacheKey);
        });
        inFlightTtsRequests.set(cacheKey, pending);
      }

      const result = await pending;
      res.json({
        audioBase64: result.audioBase64,
        mimeType: 'audio/wav',
        sampleRate: result.sampleRate,
        channels: result.channels,
        model: GEMINI_TTS_MODEL,
        voiceName: result.voiceName,
        styleMode,
      });
    } catch (err) {
      const quota = isQuotaOrRateError(err);
      if (quota) {
        const retryMs = parseRetryDelayMs(err);
        quotaCooldownUntilMs = Math.max(quotaCooldownUntilMs, Date.now() + retryMs);
        const retryAfterSeconds = Math.max(1, Math.ceil(retryMs / 1000));
        console.warn(`[POST /api/tts] rate-limited by Gemini TTS API; cooling down for ${retryAfterSeconds}s`);
        res.setHeader('Retry-After', String(retryAfterSeconds));
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          retryAfterSeconds,
          error: `Gemini TTS rate limit reached. Retry in ${retryAfterSeconds}s.`,
        });
        return;
      }

      const errCode = (err as { code?: string })?.code;
      const message = err instanceof Error ? err.message : 'Gemini TTS synthesis failed.';
      console.error('[POST /api/tts] synthesis error:', message);
      res.status(502).json({
        code: errCode === 'EMPTY_AUDIO' ? 'EMPTY_AUDIO' : 'API_ERROR',
        error: message,
      });
    }
  });

  let closeVite: (() => Promise<void>) | null = null;

  if (process.env.NODE_ENV !== 'production') {
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    const vitePromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: hmrEnabled,
          ws: hmrEnabled ? undefined : false,
          watch: hmrEnabled ? {} : null,
        },
        appType: 'spa',
      });
      closeVite = () => vite.close();
      return vite;
    })();

    vitePromise.catch((err) => {
      console.error('[Mustakshif server] Vite initialization failed:', err);
    });

    app.use('/images', express.static(path.resolve(ROOT_DIR, 'public/images')));

    app.use((req: Request, res: Response, next) => {
      if (
        req.method === 'GET' &&
        (req.path === '/' || req.path.endsWith('.html') || req.headers.accept?.includes('text/html'))
      ) {
        res.setHeader('Cache-Control', 'no-store');
      }
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Mustakshif server] listening on http://0.0.0.0:${PORT} (model: ${GEMINI_TTS_MODEL})`);
  });

  const shutdown = () => {
    httpServer.close(() => {
      if (closeVite) {
        void closeVite().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('[Mustakshif server] failed to start:', err);
  process.exit(1);
});
