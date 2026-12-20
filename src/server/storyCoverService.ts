/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-side & CLI service for converting uploaded story cover images into
 * 800px WebP (public/images/stories/<id>.webp) and 1600px full WebP
 * (public/images/stories/full/<id>.webp), updating entityImageHashes.json,
 * and reporting live disk status for every story.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  STORY_COVER_CARD_MAX_WIDTH,
  STORY_COVER_FULL_MAX_WIDTH,
  getExpectedStoryCoverPaths,
} from '../content/storyCoverPaths.ts';

const execFileAsync = promisify(execFile);

export const STORY_COVER_ALLOWED_IDS = [
  'sinbad',
  'antarah',
  'city-of-brass',
  'zohra-and-the-ghoula',
  'saba-marib',
  'samawal',
  'amr',
  'kulayb-wail',
  'hubal-story',
  'pd-cedar-forest',
  'pd-celestial-spheres',
  'pd-dewi-sri',
  'pd-manohara-kinnari',
] as const;

const ALLOWED_STORY_ID_SET = new Set<string>(STORY_COVER_ALLOWED_IDS);

export interface StoryCoverConversionResult {
  ok: true;
  storyId: string;
  cardPath: string;
  fullPath: string;
  cardDiskPath: string;
  fullDiskPath: string;
  cardWidth: number;
  fullWidth: number;
  cardBytes: number;
  fullBytes: number;
  cardHash: string;
  fullHash: string;
}

export interface LiveStoryCoverDiskStatus {
  storyId: string;
  expectedCardPath: string;
  expectedFullPath: string;
  cardExists: boolean;
  fullExists: boolean;
  cardWidth: number | null;
  fullWidth: number | null;
  cardHashed: boolean;
  fullHashed: boolean;
}

export function validateUploadableStoryId(storyId: string): string {
  const clean = (storyId ?? '').trim();
  if (!/^[a-z0-9-]+$/.test(clean) || !ALLOWED_STORY_ID_SET.has(clean)) {
    throw new Error(`Invalid or unsupported storyId "${storyId}" for story cover upload.`);
  }
  return clean;
}

export function getWebpWidthFromBuffer(buf: Buffer): number {
  if (buf.length < 30) return 0;
  if (buf.subarray(0, 4).toString('ascii') !== 'RIFF') return 0;
  if (buf.subarray(8, 12).toString('ascii') !== 'WEBP') return 0;
  const chunk = buf.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    return 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
  }
  if (chunk === 'VP8 ') {
    return buf.readUInt16LE(26) & 0x3fff;
  }
  if (chunk === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return (b & 0x3fff) + 1;
  }
  return 0;
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function resolveProjectPath(rootDir: string, relPath: string): string {
  return path.resolve(rootDir, relPath.replace(/^\//, ''));
}

export async function convertImageBufferToStoryWebp(opts: {
  storyId: string;
  inputBuffer: Buffer;
  rootDir?: string;
  updateHashesFile?: boolean;
}): Promise<StoryCoverConversionResult> {
  const storyId = validateUploadableStoryId(opts.storyId);
  const inputBuffer = opts.inputBuffer;
  if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length === 0) {
    throw new Error('Uploaded image file is empty.');
  }

  const rootDir = opts.rootDir ?? process.cwd();
  const updateHashesFile = opts.updateHashesFile ?? true;
  const expected = getExpectedStoryCoverPaths(storyId);

  const cardDest = resolveProjectPath(rootDir, expected.cardDiskPath);
  const fullDest = resolveProjectPath(rootDir, expected.fullDiskPath);

  fs.mkdirSync(path.dirname(cardDest), { recursive: true });
  fs.mkdirSync(path.dirname(fullDest), { recursive: true });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mustakshif-cover-'));
  const tmpInput = path.join(tmpDir, 'upload-input');
  const tmpCard = path.join(tmpDir, `${storyId}-800.webp`);
  const tmpFull = path.join(tmpDir, `${storyId}-1600.webp`);

  try {
    fs.writeFileSync(tmpInput, inputBuffer);

    await execFileAsync('convert', [
      tmpInput,
      '-auto-orient',
      '-strip',
      '-resize',
      `${STORY_COVER_CARD_MAX_WIDTH}x>`,
      '-quality',
      '88',
      `webp:${tmpCard}`,
    ]);

    await execFileAsync('convert', [
      tmpInput,
      '-auto-orient',
      '-strip',
      '-resize',
      `${STORY_COVER_FULL_MAX_WIDTH}x>`,
      '-quality',
      '90',
      `webp:${tmpFull}`,
    ]);

    const cardBuf = fs.readFileSync(tmpCard);
    const fullBuf = fs.readFileSync(tmpFull);

    const cardWidth = getWebpWidthFromBuffer(cardBuf);
    const fullWidth = getWebpWidthFromBuffer(fullBuf);

    if (cardWidth <= 0 || cardWidth > STORY_COVER_CARD_MAX_WIDTH) {
      throw new Error(`Converted card WebP width (${cardWidth}px) is out of bounds.`);
    }
    if (fullWidth <= 0 || fullWidth > STORY_COVER_FULL_MAX_WIDTH) {
      throw new Error(`Converted full WebP width (${fullWidth}px) is out of bounds.`);
    }

    fs.writeFileSync(cardDest, cardBuf);
    fs.writeFileSync(fullDest, fullBuf);

    const cardHash = sha256Hex(cardBuf);
    const fullHash = sha256Hex(fullBuf);

    if (updateHashesFile) {
      const hashesPath = resolveProjectPath(rootDir, 'src/content/entityImageHashes.json');
      let existing: Record<string, string> = {};
      if (fs.existsSync(hashesPath)) {
        existing = JSON.parse(fs.readFileSync(hashesPath, 'utf8')) as Record<string, string>;
      }
      existing[expected.cardPath] = cardHash;
      existing[expected.fullPath] = fullHash;
      fs.writeFileSync(hashesPath, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
    }

    return {
      ok: true,
      storyId,
      cardPath: expected.cardPath,
      fullPath: expected.fullPath,
      cardDiskPath: expected.cardDiskPath,
      fullDiskPath: expected.fullDiskPath,
      cardWidth,
      fullWidth,
      cardBytes: cardBuf.length,
      fullBytes: fullBuf.length,
      cardHash,
      fullHash,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function getLiveStoryCoverStatuses(rootDir: string = process.cwd()): LiveStoryCoverDiskStatus[] {
  const hashesPath = resolveProjectPath(rootDir, 'src/content/entityImageHashes.json');
  let hashes: Record<string, string> = {};
  if (fs.existsSync(hashesPath)) {
    try {
      hashes = JSON.parse(fs.readFileSync(hashesPath, 'utf8')) as Record<string, string>;
    } catch {
      hashes = {};
    }
  }

  return STORY_COVER_ALLOWED_IDS.map((storyId) => {
    const expected = getExpectedStoryCoverPaths(storyId);
    const cardDisk = resolveProjectPath(rootDir, expected.cardDiskPath);
    const fullDisk = resolveProjectPath(rootDir, expected.fullDiskPath);

    const cardExists = fs.existsSync(cardDisk);
    const fullExists = fs.existsSync(fullDisk);

    const cardWidth = cardExists ? getWebpWidthFromBuffer(fs.readFileSync(cardDisk)) : null;
    const fullWidth = fullExists ? getWebpWidthFromBuffer(fs.readFileSync(fullDisk)) : null;

    return {
      storyId,
      expectedCardPath: expected.cardPath,
      expectedFullPath: expected.fullPath,
      cardExists,
      fullExists,
      cardWidth,
      fullWidth,
      cardHashed: Boolean(hashes[expected.cardPath]),
      fullHashed: Boolean(hashes[expected.fullPath]),
    };
  });
}
