#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const FUNCTIONS_CONTENT = path.join(ROOT, 'functions', 'content');

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile() && entry.name.endsWith('.json')) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

fs.mkdirSync(FUNCTIONS_CONTENT, { recursive: true });
fs.copyFileSync(
  path.join(ROOT, 'src', 'content', 'ttsVoices.json'),
  path.join(FUNCTIONS_CONTENT, 'ttsVoices.json')
);
fs.copyFileSync(
  path.join(ROOT, 'src', 'content', 'audio-manifest.json'),
  path.join(FUNCTIONS_CONTENT, 'audio-manifest.json')
);
copyDirRecursive(path.join(ROOT, 'src', 'content', 'stories'), path.join(FUNCTIONS_CONTENT, 'stories'));
copyDirRecursive(
  path.join(ROOT, 'src', 'content', 'pronunciation'),
  path.join(FUNCTIONS_CONTENT, 'pronunciation')
);

console.log('[sync-functions-content] Synced stories, pronunciation dictionaries, ttsVoices.json, and audio-manifest.json -> functions/content/');
