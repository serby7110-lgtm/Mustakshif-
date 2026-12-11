#!/usr/bin/env node
/**
 * Converts an uploaded/local cover image for any story into:
 *   - public/images/stories/<storyId>.webp (max 800px)
 *   - public/images/stories/full/<storyId>.webp (max 1600px)
 * and updates src/content/entityImageHashes.json automatically.
 *
 * Usage:
 *   npx tsx scripts/convert-story-cover.mjs <storyId> <inputImagePath>
 */

import fs from 'node:fs';
import path from 'node:path';
import { convertImageBufferToStoryWebp } from '../src/server/storyCoverService.ts';

async function main() {
  const [, , storyId, inputPath] = process.argv;
  if (!storyId || !inputPath) {
    console.error('Usage: npx tsx scripts/convert-story-cover.mjs <storyId> <inputImagePath>');
    process.exit(1);
  }

  const resolvedInput = path.resolve(process.cwd(), inputPath);
  if (!fs.existsSync(resolvedInput)) {
    console.error(`Input image file not found: ${resolvedInput}`);
    process.exit(1);
  }

  const buffer = fs.readFileSync(resolvedInput);
  const result = await convertImageBufferToStoryWebp({
    storyId,
    inputBuffer: buffer,
    rootDir: process.cwd(),
    updateHashesFile: true,
  });

  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
