/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-side Image Studio generation service backed by @google/genai
 * Interactions API (`ai.interactions.create`).
 * Supports any pack with `imagePrompts`, configurable model name, optional seed,
 * user prompt overrides (preserving pack originals), verbatim prompt transmission,
 * prophet/face/text safety checks, 6s throttling, exponential backoff on 429,
 * daily quota exhaustion detection, refusal reporting, and place people-detection.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { GoogleGenAI } from '@google/genai';
import {
  IMAGE_STUDIO_MODEL_OPTIONS,
  YARUB_IMAGE_MODEL,
  YARUB_MIN_INTERVAL_MS,
  YARUB_PLACE_CHECK_MODEL,
  YARUB_STORY_ID,
  buildServerGenerationText,
  findEntityForPromptId,
  getImageAspectRatio,
  normalizePackImagePrompts,
  validatePromptSafety,
  type YarubImageKind,
  type YarubImagePromptEntry,
  type YarubPackLike,
} from '../utils/yarubImageRules.ts';

interface CachedPackEntry {
  pack: YarubPackLike;
  promptMap: Map<string, YarubImagePromptEntry>;
  mtimeMs: number;
}

const packCache = new Map<string, CachedPackEntry>();
let lastImageRequestAtMs = 0;

const ALLOWED_MODEL_SET = new Set<string>(IMAGE_STUDIO_MODEL_OPTIONS.map((m) => m.id));
const DEPRECATED_MODEL_RE = /gemini-(1\.0|1\.5|2\.0)\b/i;

export interface ImageStudioPackSummary {
  id: string;
  title: string;
  promptCount: number;
  entityCount: number;
}

export function listImageStudioPacks(rootDir: string): ImageStudioPackSummary[] {
  const packsDir = path.resolve(rootDir, 'public/content/packs');
  if (!fs.existsSync(packsDir)) return [];
  const files = fs
    .readdirSync(packsDir)
    .filter((f) => f.endsWith('.pack.json'))
    .sort();
  const out: ImageStudioPackSummary[] = [];
  for (const file of files) {
    try {
      const fullPath = path.join(packsDir, file);
      const pack = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as YarubPackLike;
      const prompts = normalizePackImagePrompts(pack);
      if (prompts.length === 0) continue;
      const titleObj = pack.title;
      const title =
        typeof titleObj === 'string'
          ? titleObj
          : titleObj?.ar || titleObj?.en || pack.id || file.replace(/\.pack\.json$/, '');
      out.push({
        id: pack.id || file.replace(/\.pack\.json$/, ''),
        title,
        promptCount: prompts.length,
        entityCount: Array.isArray(pack.entities) ? pack.entities.length : 0,
      });
    } catch {
      // skip malformed pack
    }
  }
  out.sort((a, b) => {
    if (a.id === YARUB_STORY_ID) return -1;
    if (b.id === YARUB_STORY_ID) return 1;
    return a.id.localeCompare(b.id);
  });
  return out;
}

function resolveSafePackId(rawPackId?: string): string {
  const clean = (rawPackId || YARUB_STORY_ID).trim();
  if (!/^[a-z0-9-]+$/i.test(clean)) return YARUB_STORY_ID;
  return clean;
}

function resolveSafeImageModel(rawModel?: string): { model: string; error?: string } {
  const clean = (rawModel || YARUB_IMAGE_MODEL).trim();
  if (!clean) return { model: YARUB_IMAGE_MODEL };
  if (DEPRECATED_MODEL_RE.test(clean)) {
    return {
      model: YARUB_IMAGE_MODEL,
      error: `Model "${clean}" is deprecated and not allowed. Use ${YARUB_IMAGE_MODEL}.`,
    };
  }
  if (ALLOWED_MODEL_SET.has(clean)) return { model: clean };
  if (/^gemini-[a-z0-9.-]*image[a-z0-9.-]*$/i.test(clean) || /^gemini-nano-banana-[0-9]+$/i.test(clean)) {
    return { model: clean };
  }
  return {
    model: YARUB_IMAGE_MODEL,
    error: `Unsupported image model "${clean}". Choose a valid Gemini image model.`,
  };
}

function loadPackById(
  rootDir: string,
  packId: string
): { pack: YarubPackLike; promptMap: Map<string, YarubImagePromptEntry> } | null {
  const safeId = resolveSafePackId(packId);
  const packsDir = path.resolve(rootDir, 'public/content/packs');
  const packPath = path.resolve(packsDir, `${safeId}.pack.json`);
  if (!packPath.startsWith(packsDir + path.sep) || !fs.existsSync(packPath)) {
    return null;
  }
  const stat = fs.statSync(packPath);
  const cached = packCache.get(safeId);
  if (cached && cached.mtimeMs === stat.mtimeMs) {
    return { pack: cached.pack, promptMap: cached.promptMap };
  }
  const raw = fs.readFileSync(packPath, 'utf8');
  const pack = JSON.parse(raw) as YarubPackLike;
  const prompts = normalizePackImagePrompts(pack);
  const promptMap = new Map(prompts.map((p) => [p.id, p]));
  packCache.set(safeId, { pack, promptMap, mtimeMs: stat.mtimeMs });
  return { pack, promptMap };
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const status =
    (err as { status?: number; statusCode?: number })?.status ??
    (err as { statusCode?: number })?.statusCode;
  if (status === 429) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /429|resource_exhausted|quota|rate limit/i.test(msg);
}

function isDailyQuotaExhaustedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /per\s*day|daily|rpd|requests?\s+per\s+day|limit:\s*0\b|billing|quota\s+exceeded.*day/i.test(
    msg
  );
}

function parseRetryDelayMs(err: unknown, fallbackMs: number): number {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const jsonDelay = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (jsonDelay) {
    const secs = Number(jsonDelay[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(30_000, Math.max(2_000, Math.ceil(secs * 1000)));
    }
  }
  const proseDelay = msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  if (proseDelay) {
    const secs = Number(proseDelay[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(30_000, Math.max(2_000, Math.ceil(secs * 1000)));
    }
  }
  return fallbackMs;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripDataUrlPrefix(input: string): { base64: string; mimeType: string } | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;
  const dataUrlMatch = trimmed.match(
    /^data:(image\/(?:webp|png|jpeg|jpg));base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (dataUrlMatch) {
    return {
      mimeType:
        dataUrlMatch[1].toLowerCase() === 'image/jpg'
          ? 'image/jpeg'
          : dataUrlMatch[1].toLowerCase(),
      base64: dataUrlMatch[2].replace(/\s+/g, ''),
    };
  }
  return null;
}

export interface GenerateYarubImageParams {
  ai: GoogleGenAI;
  rootDir: string;
  packId?: string;
  promptId: string;
  model?: string;
  seed?: number;
  promptOverride?: string;
  referenceImageDataUrl?: string;
  referenceInstruction?: string;
}

export type GenerateYarubImageOutcome =
  | {
      ok: true;
      packId: string;
      promptId: string;
      kind: YarubImageKind;
      aspectRatio: '4:5' | '16:9';
      model: string;
      seed?: number;
      mimeType: string;
      imageBase64: string;
      hasPeopleFlag: boolean;
      peopleNote: string;
      retriedOn429: boolean;
    }
  | {
      ok: false;
      status: number;
      code:
        | 'INVALID_PACK'
        | 'INVALID_PROMPT_ID'
        | 'INVALID_MODEL'
        | 'PROPHET_BLOCKED'
        | 'SAFETY_BLOCKED'
        | 'THROTTLED'
        | 'RATE_LIMITED'
        | 'QUOTA_EXHAUSTED'
        | 'REFUSED'
        | 'API_ERROR';
      error: string;
      retryAfterSeconds?: number;
      refusalReason?: string;
      model: string;
    };

async function detectPeopleInPlaceImage(
  ai: GoogleGenAI,
  imageBase64: string,
  mimeType: string
): Promise<{ hasPeople: boolean; note: string }> {
  try {
    const check = await ai.interactions.create({
      model: YARUB_PLACE_CHECK_MODEL,
      input: [
        {
          type: 'image',
          data: imageBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: 'Does this landscape/place illustration contain any people, human figures, faces, or silhouettes of humans? Reply with strict JSON only: {"hasPeople": boolean, "note": "short reason in Arabic"}.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            hasPeople: { type: 'boolean' },
            note: { type: 'string' },
          },
          required: ['hasPeople', 'note'],
        },
      },
      store: false,
    });

    const textBlock = check.steps
      ?.filter((s) => s.type === 'model_output')
      .flatMap((s) => s.content ?? [])
      .find(
        (b): b is { type: 'text'; text: string } =>
          b.type === 'text' && 'text' in b && typeof b.text === 'string' && b.text.length > 0
      );
    const textOut =
      (check as { output_text?: string }).output_text || textBlock?.text || '';
    if (!textOut) return { hasPeople: false, note: '' };
    const parsed = JSON.parse(textOut) as { hasPeople?: boolean; note?: string };
    return {
      hasPeople: Boolean(parsed.hasPeople),
      note: typeof parsed.note === 'string' ? parsed.note.trim() : '',
    };
  } catch (err) {
    console.warn(
      '[yarubImageService] place people-check failed (non-fatal):',
      err instanceof Error ? err.message : err
    );
    return { hasPeople: false, note: '' };
  }
}

export async function generateYarubPackImage(
  params: GenerateYarubImageParams
): Promise<GenerateYarubImageOutcome> {
  const packId = resolveSafePackId(params.packId);
  const modelCheck = resolveSafeImageModel(params.model);
  if (modelCheck.error) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_MODEL',
      error: modelCheck.error,
      model: YARUB_IMAGE_MODEL,
    };
  }
  const activeModel = modelCheck.model;

  const loaded = loadPackById(params.rootDir, packId);
  if (!loaded) {
    return {
      ok: false,
      status: 404,
      code: 'INVALID_PACK',
      error: `Pack "${packId}" not found.`,
      model: activeModel,
    };
  }

  const cleanId = (params.promptId || '').trim();
  const entry = loaded.promptMap.get(cleanId);
  if (!entry) {
    return {
      ok: false,
      status: 404,
      code: 'INVALID_PROMPT_ID',
      error: `Prompt ID "${cleanId}" not found in ${packId}.pack.json.`,
      model: activeModel,
    };
  }

  const effectivePrompt =
    typeof params.promptOverride === 'string' && params.promptOverride.trim()
      ? params.promptOverride.trim()
      : entry.prompt;
  const linkedEntity = findEntityForPromptId(loaded.pack.entities, entry.id);

  const safety = validatePromptSafety({ ...entry, prompt: effectivePrompt }, linkedEntity);
  if (!safety.allowed) {
    return {
      ok: false,
      status: 403,
      code:
        safety.code === 'PROPHET_ENTITY' || safety.code === 'PROPHET_PROMPT'
          ? 'PROPHET_BLOCKED'
          : 'SAFETY_BLOCKED',
      error: safety.reason || 'Safety rule blocked this image prompt.',
      model: activeModel,
    };
  }

  // Enforce max 1 request every ~6 seconds
  const now = Date.now();
  const elapsed = now - lastImageRequestAtMs;
  if (lastImageRequestAtMs > 0 && elapsed < YARUB_MIN_INTERVAL_MS) {
    const waitMs = YARUB_MIN_INTERVAL_MS - elapsed;
    const retryAfterSeconds = Math.max(1, Math.ceil(waitMs / 1000));
    return {
      ok: false,
      status: 429,
      code: 'THROTTLED',
      retryAfterSeconds,
      error: `الحد الأقصى طلب واحد كل ${Math.round(YARUB_MIN_INTERVAL_MS / 1000)} ثوانٍ. انتظر ${retryAfterSeconds} ثانية ثم أعد المحاولة.`,
      model: activeModel,
    };
  }
  lastImageRequestAtMs = now;

  const aspectRatio = getImageAspectRatio(entry.kind);
  const refParsed = params.referenceImageDataUrl
    ? stripDataUrlPrefix(params.referenceImageDataUrl)
    : null;

  const promptText = buildServerGenerationText(
    effectivePrompt,
    refParsed ? params.referenceInstruction : null
  );

  const interactionInput = refParsed
    ? [
        {
          type: 'image' as const,
          data: refParsed.base64,
          mime_type: refParsed.mimeType,
        },
        {
          type: 'text' as const,
          text: promptText,
        },
      ]
    : promptText;

  const seed =
    typeof params.seed === 'number' && Number.isFinite(params.seed)
      ? Math.max(0, Math.floor(params.seed))
      : undefined;

  let interaction: Awaited<ReturnType<GoogleGenAI['interactions']['create']>> | null = null;
  let retriedOn429 = false;
  const maxAttempts = 3;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      interaction = await params.ai.interactions.create({
        model: activeModel,
        input: interactionInput,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
        },
        ...(seed !== undefined ? { generation_config: { seed } } : {}),
        store: false,
      });
      break;
    } catch (err) {
      if (isDailyQuotaExhaustedError(err)) {
        return {
          ok: false,
          status: 429,
          code: 'QUOTA_EXHAUSTED',
          error:
            'انتهت الحصة اليومية لواجهة Gemini لتوليد الصور. تم حفظ تقدّمك وقائمة الانتظار ويمكنك المتابعة غداً بدون فقدان أي صورة.',
          model: activeModel,
        };
      }
      if (attempt < maxAttempts - 1 && isQuotaOrRateLimitError(err)) {
        retriedOn429 = true;
        const backoffMs = parseRetryDelayMs(err, 6000 * Math.pow(2, attempt));
        await delay(backoffMs);
        lastImageRequestAtMs = Date.now();
        continue;
      }
      if (isQuotaOrRateLimitError(err)) {
        return {
          ok: false,
          status: 429,
          code: 'RATE_LIMITED',
          retryAfterSeconds: 15,
          error:
            'تم تجاوز حد الطلبات المؤقت (429) حتى بعد إعادة المحاولة مع backoff. انتظر قليلاً ثم أعد المحاولة.',
          model: activeModel,
        };
      }
      const message = err instanceof Error ? err.message : 'Image generation failed.';
      return {
        ok: false,
        status: 502,
        code: 'API_ERROR',
        error: message,
        model: activeModel,
      };
    }
  }

  if (!interaction) {
    return {
      ok: false,
      status: 502,
      code: 'API_ERROR',
      error: 'No response from image generation model.',
      model: activeModel,
    };
  }

  const outImage = interaction.output_image;
  const fallbackTexts: string[] = [];
  let imageBase64 = outImage?.data || '';
  let mimeType = outImage?.mime_type || 'image/png';

  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (!imageBase64 && block.type === 'image' && block.data) {
          imageBase64 = block.data;
          mimeType = block.mime_type || 'image/png';
        } else if (block.type === 'text' && block.text) {
          fallbackTexts.push(block.text);
        }
      }
    }
  }

  if (!imageBase64) {
    const refusalReason =
      fallbackTexts.join(' ').trim() ||
      `لم يُرجع النموذج صورة (الحالة: ${interaction.status || 'refused'}).`;
    return {
      ok: false,
      status: 422,
      code: 'REFUSED',
      refusalReason,
      error: refusalReason,
      model: activeModel,
    };
  }

  let hasPeopleFlag = false;
  let peopleNote = '';
  if (entry.kind === 'place') {
    const peopleCheck = await detectPeopleInPlaceImage(params.ai, imageBase64, mimeType);
    hasPeopleFlag = peopleCheck.hasPeople;
    peopleNote = peopleCheck.note;
  }

  return {
    ok: true,
    packId,
    promptId: entry.id,
    kind: entry.kind,
    aspectRatio,
    model: activeModel,
    seed,
    mimeType,
    imageBase64,
    hasPeopleFlag,
    peopleNote,
    retriedOn429,
  };
}
