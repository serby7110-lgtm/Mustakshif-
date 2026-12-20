/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure layout logic & HTML5 Canvas exporter for shareable myth summary cards.
 * Generates high-DPI PNG images (4:5 Post, 9:16 Story, 1:1 Square) with full
 * RTL/LTR typography, manuscript borders, and zero external image dependencies.
 */

export type CardFormat = 'portrait' | 'story' | 'square';
export type CardTheme = 'manuscript' | 'parchment' | 'emerald';

export interface CardDimensions {
  width: number;
  height: number;
  aspectRatio: string;
}

export const CARD_DIMENSIONS: Record<CardFormat, CardDimensions> = {
  portrait: { width: 1080, height: 1350, aspectRatio: '4 / 5' },
  story: { width: 1080, height: 1920, aspectRatio: '9 / 16' },
  square: { width: 1080, height: 1080, aspectRatio: '1 / 1' },
};

export interface CardThemePalette {
  id: CardTheme;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  panelBg: string;
  frameOuter: string;
  frameInner: string;
  accent: string;
  accentSoft: string;
  titleColor: string;
  bodyColor: string;
  metaColor: string;
  mutedColor: string;
  dividerColor: string;
  vignetteColor: string;
  grainAlpha: number;
  isDark: boolean;
}

export const CARD_THEMES: Record<CardTheme, CardThemePalette> = {
  manuscript: {
    id: 'manuscript',
    bgTop: '#101A2C',
    bgMid: '#0D1524',
    bgBottom: '#080E18',
    panelBg: 'rgba(20, 31, 51, 0.72)',
    frameOuter: 'rgba(214, 173, 96, 0.55)',
    frameInner: 'rgba(214, 173, 96, 0.24)',
    accent: '#DFB971',
    accentSoft: 'rgba(223, 185, 113, 0.16)',
    titleColor: '#F7EFE0',
    bodyColor: '#E4DFD4',
    metaColor: '#CBB894',
    mutedColor: '#98A2B3',
    dividerColor: 'rgba(214, 173, 96, 0.36)',
    vignetteColor: 'rgba(8, 14, 24, 0.86)',
    grainAlpha: 0.045,
    isDark: true,
  },
  parchment: {
    id: 'parchment',
    bgTop: '#F8F5EE',
    bgMid: '#F3EEE3',
    bgBottom: '#EAE2D3',
    panelBg: 'rgba(255, 252, 246, 0.78)',
    frameOuter: 'rgba(118, 88, 42, 0.42)',
    frameInner: 'rgba(14, 92, 77, 0.22)',
    accent: '#0E5C4D',
    accentSoft: 'rgba(14, 92, 77, 0.1)',
    titleColor: '#162C26',
    bodyColor: '#2B3A35',
    metaColor: '#6C542D',
    mutedColor: '#64706B',
    dividerColor: 'rgba(118, 88, 42, 0.32)',
    vignetteColor: 'rgba(22, 44, 38, 0.14)',
    grainAlpha: 0.032,
    isDark: false,
  },
  emerald: {
    id: 'emerald',
    bgTop: '#11332C',
    bgMid: '#0D2923',
    bgBottom: '#071B17',
    panelBg: 'rgba(19, 54, 47, 0.7)',
    frameOuter: 'rgba(127, 209, 174, 0.5)',
    frameInner: 'rgba(127, 209, 174, 0.2)',
    accent: '#7FD1AE',
    accentSoft: 'rgba(127, 209, 174, 0.15)',
    titleColor: '#EFFAF5',
    bodyColor: '#D6EAE2',
    metaColor: '#9EDAC0',
    mutedColor: '#8FB0A5',
    dividerColor: 'rgba(127, 209, 174, 0.34)',
    vignetteColor: 'rgba(7, 27, 23, 0.85)',
    grainAlpha: 0.04,
    isDark: true,
  },
};

export interface MythCardInput {
  id: string;
  name: string;
  latinName?: string;
  typeLabel?: string;
  region?: string;
  period?: string;
  reliabilityLabel?: string;
  summary?: string;
  firstParagraph?: string;
  sourceTitle?: string;
  sourceAuthor?: string;
  sourceYear?: string;
  tags?: string[];
  heroImageUrl?: string;
  imageRestricted?: boolean;
  brandTitle: string;
  brandSubtitle: string;
  sourcePrefix: string;
  dir: 'rtl' | 'ltr';
  lang: 'ar' | 'en' | 'id' | 'th';
}

export interface MythCardOptions {
  format: CardFormat;
  theme: CardTheme;
  showSource: boolean;
  showTags: boolean;
}

export interface MythCardPayload {
  id: string;
  title: string;
  latinName: string;
  metaLine: string;
  summary: string;
  sourceLine: string;
  tags: string[];
  heroImageUrl: string;
  brandTitle: string;
  brandSubtitle: string;
  dir: 'rtl' | 'ltr';
  lang: 'ar' | 'en' | 'id' | 'th';
}

export function getCardDimensions(format: CardFormat): CardDimensions {
  return CARD_DIMENSIONS[format] ?? CARD_DIMENSIONS.portrait;
}

export function sanitizeCardFilename(
  entryId: string,
  title: string,
  format: CardFormat
): string {
  const baseSource = (entryId || title || 'myth-card').toLowerCase().trim();
  const safe = baseSource
    .replace(/[^a-z0-9\u0600-\u06ff\u0e00-\u0e7f_-]+/gi, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  const stem = safe || 'myth-card';
  return `mustakshif-${stem}-${format}.png`;
}

export function truncateCardSummary(text: string, maxChars: number): string {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxChars) return cleaned;
  const slice = cleaned.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxChars * 0.65) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[،,;:.—–-]+$/g, '').trim()}…`;
}

export function wrapCanvasText(
  text: string,
  maxWidth: number,
  measureWidth: (sample: string) => number,
  maxLines: number
): string[] {
  const normalized = (text || '').replace(/\r\n/g, '\n').trim();
  if (!normalized || maxWidth <= 0 || maxLines <= 0) return [];

  const paragraphs = normalized.split('\n').map((p) => p.trim()).filter(Boolean);
  const lines: string[] = [];
  let truncated = false;

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const words = paragraphs[pIdx].split(/\s+/).filter(Boolean);
    let current = '';

    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const word = words[wIdx];
      const candidate = current ? `${current} ${word}` : word;
      if (measureWidth(candidate) <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          if (lines.length === maxLines) {
            truncated = true;
            break;
          }
          current = word;
        } else {
          // Single very long word (e.g., Thai or long URL/token): break by characters
          let chunk = '';
          for (const ch of word) {
            if (measureWidth(`${chunk}${ch}`) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) {
                lines.push(chunk);
                if (lines.length === maxLines) {
                  truncated = true;
                  break;
                }
              }
              chunk = ch;
            }
          }
          if (truncated) break;
          current = chunk;
        }
      }
    }

    if (truncated) break;
    if (current) {
      lines.push(current);
      if (lines.length === maxLines && pIdx < paragraphs.length - 1) {
        truncated = true;
        break;
      }
    }
  }

  if (truncated && lines.length > 0) {
    let last = lines[lines.length - 1].replace(/[،,;:.—–-]+$/g, '').trim();
    while (last.length > 1 && measureWidth(`${last}…`) > maxWidth) {
      last = last.slice(0, -1).trim();
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines.slice(0, maxLines);
}

export function buildMythCardPayload(
  input: MythCardInput,
  options: Pick<MythCardOptions, 'format' | 'showSource' | 'showTags'>
): MythCardPayload {
  const title = (input.name || '').trim() || input.brandTitle;
  const latinName = (input.latinName || '').trim();
  const metaParts = [
    input.typeLabel?.trim(),
    input.region?.trim(),
    input.period?.trim() || input.reliabilityLabel?.trim(),
  ].filter((part): part is string => Boolean(part && part.length > 0));

  const maxSummaryChars =
    options.format === 'story' ? 320 : options.format === 'portrait' ? 240 : 185;
  const rawSummary = (input.summary || '').trim() || (input.firstParagraph || '').trim();
  const summary = truncateCardSummary(rawSummary, maxSummaryChars);

  let sourceLine = '';
  if (options.showSource && input.sourceTitle?.trim()) {
    const parts = [input.sourceTitle.trim()];
    if (input.sourceAuthor?.trim()) parts.push(input.sourceAuthor.trim());
    if (input.sourceYear?.trim()) parts.push(`(${input.sourceYear.trim()})`);
    sourceLine = `${input.sourcePrefix} ${parts.join(' — ')}`;
  }

  const tags = options.showTags
    ? (input.tags || [])
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];

  const heroImageUrl = input.imageRestricted ? '' : (input.heroImageUrl || '').trim();

  const normalizedTitle = title.toLowerCase();
  const normalizedLatin = latinName.toLowerCase();
  const showLatin =
    Boolean(latinName) &&
    normalizedLatin !== normalizedTitle &&
    !normalizedTitle.includes(normalizedLatin);

  return {
    id: input.id || 'myth-card',
    title,
    latinName: showLatin ? latinName : '',
    metaLine: metaParts.slice(0, 3).join(' · '),
    summary,
    sourceLine,
    tags,
    heroImageUrl,
    brandTitle: input.brandTitle,
    brandSubtitle: input.brandSubtitle,
    dir: input.dir,
    lang: input.lang,
  };
}

function getFontStacks(lang: 'ar' | 'en' | 'id' | 'th'): {
  display: string;
  body: string;
  latin: string;
} {
  if (lang === 'th') {
    return {
      display: "'Noto Sans Thai', 'Plus Jakarta Sans', system-ui, sans-serif",
      body: "'Noto Sans Thai', 'Plus Jakarta Sans', system-ui, sans-serif",
      latin: "'EB Garamond', 'Merriweather', Georgia, serif",
    };
  }
  if (lang === 'ar') {
    return {
      display: "'Aref Ruqaa', 'Amiri', 'Cairo', serif",
      body: "'Cairo', 'Tajawal', 'Noto Sans Arabic', sans-serif",
      latin: "'EB Garamond', 'Merriweather', Georgia, serif",
    };
  }
  return {
    display: "'EB Garamond', 'Merriweather', Georgia, serif",
    body: "'Plus Jakarta Sans', 'Cairo', system-ui, sans-serif",
    latin: "'EB Garamond', 'Merriweather', Georgia, serif",
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCornerOrnament(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  flipX: number,
  flipY: number,
  color: string,
  size: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flipX, flipY);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(0, size);
  ctx.lineTo(0, 0);
  ctx.lineTo(size, 0);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(8, size * 0.56);
  ctx.lineTo(8, 8);
  ctx.lineTo(size * 0.56, 8);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(8, 1);
  ctx.lineTo(13, 8);
  ctx.lineTo(8, 15);
  ctx.lineTo(3, 8);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawSubtlePaperGrain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  alpha: number,
  isDark: boolean
): void {
  // Deterministic PRNG so preview and export stay visually identical
  let seed = 133791;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  ctx.save();
  ctx.fillStyle = isDark ? `rgba(255, 245, 220, ${alpha})` : `rgba(80, 62, 32, ${alpha})`;
  const count = 900;
  for (let i = 0; i < count; i++) {
    const px = rand() * width;
    const py = rand() * height;
    const r = rand() < 0.85 ? 1 : 1.75;
    ctx.fillRect(px, py, r, r);
  }
  ctx.restore();
}

function drawOrnamentalDivider(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  y: number,
  halfSpan: number,
  color: string,
  accent: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;

  ctx.beginPath();
  ctx.moveTo(centerX - halfSpan, y);
  ctx.lineTo(centerX - 18, y);
  ctx.moveTo(centerX + 18, y);
  ctx.lineTo(centerX + halfSpan, y);
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(centerX, y - 7);
  ctx.lineTo(centerX + 9, y);
  ctx.lineTo(centerX, y + 7);
  ctx.lineTo(centerX - 9, y);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(centerX - 18, y, 2.2, 0, Math.PI * 2);
  ctx.arc(centerX + 18, y, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGeometricFallbackArtwork(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: CardThemePalette
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.min(w, h) * 0.28;

  const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, Math.max(w, h) * 0.65);
  grad.addColorStop(0, palette.accentSoft);
  grad.addColorStop(1, palette.panelBg);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = palette.frameOuter;
  ctx.lineWidth = 2;

  // Classic 8-point Islamic geometric star emblem
  for (let i = 0; i < 2; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    ctx.strokeRect(-r * 0.68, -r * 0.68, r * 1.36, r * 1.36);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  if (!src || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 6000);
    img.onload = () => {
      clearTimeout(timer);
      finish(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    // Slight top bias so portraits preserve faces cleanly
    sy = (img.naturalHeight - sh) * 0.22;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

export async function renderMythSummaryCardToCanvas(
  canvas: HTMLCanvasElement,
  input: MythCardInput,
  options: MythCardOptions
): Promise<{ width: number; height: number; imageLoaded: boolean }> {
  const { width, height } = getCardDimensions(options.format);
  const palette = CARD_THEMES[options.theme] ?? CARD_THEMES.manuscript;
  const payload = buildMythCardPayload(input, options);
  const fonts = getFontStacks(payload.lang);

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable');
  }

  // Ensure loaded webfonts are ready before measuring and painting text
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1800)),
      ]);
    } catch {
      // Proceed with available fonts
    }
  }

  const loadedImage = payload.heroImageUrl ? await loadImageElement(payload.heroImageUrl) : null;

  // 1. Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, width * 0.25, height);
  bgGrad.addColorStop(0, palette.bgTop);
  bgGrad.addColorStop(0.52, palette.bgMid);
  bgGrad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient glow behind the artwork region
  const glowGrad = ctx.createRadialGradient(
    width / 2,
    height * 0.3,
    40,
    width / 2,
    height * 0.3,
    width * 0.65
  );
  glowGrad.addColorStop(0, palette.accentSoft);
  glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, width, height);

  // Procedural archival grain
  drawSubtlePaperGrain(ctx, width, height, palette.grainAlpha, palette.isDark);

  // 2. Manuscript double hairline frame & corner flourishes
  const outerPad = options.format === 'square' ? 40 : 48;
  const innerPad = outerPad + 14;
  ctx.strokeStyle = palette.frameOuter;
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, outerPad, outerPad, width - outerPad * 2, height - outerPad * 2, 18);
  ctx.stroke();

  ctx.strokeStyle = palette.frameInner;
  ctx.lineWidth = 1.2;
  drawRoundedRectPath(ctx, innerPad, innerPad, width - innerPad * 2, height - innerPad * 2, 12);
  ctx.stroke();

  const cornerSize = 30;
  drawCornerOrnament(ctx, innerPad + 8, innerPad + 8, 1, 1, palette.frameOuter, cornerSize);
  drawCornerOrnament(ctx, width - innerPad - 8, innerPad + 8, -1, 1, palette.frameOuter, cornerSize);
  drawCornerOrnament(ctx, innerPad + 8, height - innerPad - 8, 1, -1, palette.frameOuter, cornerSize);
  drawCornerOrnament(
    ctx,
    width - innerPad - 8,
    height - innerPad - 8,
    -1,
    -1,
    palette.frameOuter,
    cornerSize
  );

  // 3. Layout geometry tuned cleanly per aspect ratio
  const contentX = innerPad + 48;
  const contentW = width - contentX * 2;
  const centerX = width / 2;

  ctx.direction = payload.dir;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  // Top quiet metadata kicker (zero pill clutter)
  let cursorY = options.format === 'story' ? innerPad + 68 : innerPad + 40;
  if (payload.metaLine) {
    const metaSize = options.format === 'square' ? 23 : options.format === 'story' ? 27 : 25;
    ctx.font = `600 ${metaSize}px ${fonts.body}`;
    ctx.fillStyle = palette.metaColor;
    const metaLines = wrapCanvasText(
      payload.metaLine,
      contentW - 16,
      (s) => ctx.measureText(s).width,
      1
    );
    if (metaLines[0]) {
      ctx.fillText(metaLines[0], centerX, cursorY);
      cursorY += options.format === 'story' ? 58 : 48;
    }
  }

  // 4. Framed artwork window
  const footerHeight = options.format === 'story' ? 128 : options.format === 'square' ? 104 : 116;
  const footerLineY = height - innerPad - footerHeight;
  const artworkH =
    options.format === 'story'
      ? 920
      : options.format === 'portrait'
      ? 520
      : 375;
  const artworkX = contentX;
  const artworkY = cursorY + 8;
  const artworkW = contentW;

  ctx.save();
  drawRoundedRectPath(ctx, artworkX, artworkY, artworkW, artworkH, 20);
  ctx.clip();
  if (loadedImage) {
    drawCoverImage(ctx, loadedImage, artworkX, artworkY, artworkW, artworkH);
    const scrim = ctx.createLinearGradient(0, artworkY + artworkH * 0.58, 0, artworkY + artworkH);
    scrim.addColorStop(0, 'rgba(0,0,0,0)');
    scrim.addColorStop(1, palette.vignetteColor);
    ctx.fillStyle = scrim;
    ctx.fillRect(artworkX, artworkY, artworkW, artworkH);
  } else {
    drawGeometricFallbackArtwork(ctx, artworkX, artworkY, artworkW, artworkH, palette);
  }
  ctx.restore();

  ctx.strokeStyle = palette.frameOuter;
  ctx.lineWidth = 1.6;
  drawRoundedRectPath(ctx, artworkX, artworkY, artworkW, artworkH, 20);
  ctx.stroke();

  // Measure lower text block so it balances gracefully between artwork and footer
  const textAreaTop = artworkY + artworkH + (options.format === 'story' ? 48 : options.format === 'portrait' ? 34 : 26);
  const textAreaBottom = footerLineY - (options.format === 'story' ? 36 : 24);
  const maxTextAreaH = Math.max(120, textAreaBottom - textAreaTop);

  const titleFontSize = options.format === 'story' ? 84 : options.format === 'portrait' ? 68 : 54;
  const titleLineH = titleFontSize * 1.22;
  ctx.font = `700 ${titleFontSize}px ${fonts.display}`;
  const titleLines = wrapCanvasText(
    payload.title,
    contentW - 12,
    (s) => ctx.measureText(s).width,
    2
  );

  const latinFontSize = options.format === 'square' ? 24 : options.format === 'story' ? 30 : 27;
  let latinLine = '';
  if (payload.latinName) {
    ctx.direction = 'ltr';
    ctx.font = `600 ${latinFontSize}px ${fonts.latin}`;
    latinLine = wrapCanvasText(
      payload.latinName,
      contentW - 40,
      (s) => ctx.measureText(s).width,
      1
    )[0] || '';
    ctx.direction = payload.dir;
  }

  const dividerGapTop = options.format === 'story' ? 24 : 16;
  const dividerGapBottom = options.format === 'story' ? 44 : 30;

  const bodyFontSize = options.format === 'story' ? 40 : options.format === 'portrait' ? 32 : 27;
  const bodyLineH = bodyFontSize * 1.58;
  ctx.font = `400 ${bodyFontSize}px ${fonts.body}`;

  const tagFontSize = options.format === 'square' ? 22 : options.format === 'story' ? 26 : 24;
  const srcFontSize = options.format === 'square' ? 21 : options.format === 'story' ? 25 : 23;
  const srcLineH = srcFontSize * 1.38;

  const fixedBlockH =
    titleLines.length * titleLineH +
    (latinLine ? latinFontSize * 1.4 + 6 : 0) +
    dividerGapTop +
    dividerGapBottom +
    (payload.tags.length > 0 ? (options.format === 'story' ? 58 : 46) : 0) +
    (payload.sourceLine ? srcLineH * 2 + 16 : 0);

  const maxBodyLines = Math.max(
    2,
    Math.min(
      options.format === 'story' ? 6 : options.format === 'portrait' ? 5 : 4,
      Math.floor((maxTextAreaH - fixedBlockH) / bodyLineH)
    )
  );
  const summaryLines = wrapCanvasText(
    payload.summary,
    contentW - 20,
    (s) => ctx.measureText(s).width,
    maxBodyLines
  );

  let srcLines: string[] = [];
  if (payload.sourceLine) {
    ctx.font = `500 ${srcFontSize}px ${fonts.body}`;
    srcLines = wrapCanvasText(
      payload.sourceLine,
      contentW - 24,
      (s) => ctx.measureText(s).width,
      2
    );
  }

  const totalTextBlockH =
    titleLines.length * titleLineH +
    (latinLine ? latinFontSize * 1.4 + 6 : 0) +
    dividerGapTop +
    dividerGapBottom +
    summaryLines.length * bodyLineH +
    (payload.tags.length > 0 ? (options.format === 'story' ? 54 : 42) : 0) +
    (srcLines.length > 0 ? srcLines.length * srcLineH + 14 : 0);

  cursorY = textAreaTop + Math.max(0, (maxTextAreaH - totalTextBlockH) * 0.44);

  // 5. Title (large editorial display font)
  ctx.font = `700 ${titleFontSize}px ${fonts.display}`;
  ctx.fillStyle = palette.titleColor;
  for (const line of titleLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += titleLineH;
  }

  // Optional Latin subtitle
  if (latinLine) {
    cursorY += 4;
    ctx.direction = 'ltr';
    ctx.font = `600 ${latinFontSize}px ${fonts.latin}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(latinLine, centerX, cursorY);
    cursorY += latinFontSize * 1.4 + 2;
    ctx.direction = payload.dir;
  }

  // 6. Ornamental divider
  cursorY += dividerGapTop;
  drawOrnamentalDivider(
    ctx,
    centerX,
    cursorY,
    Math.min(220, contentW * 0.3),
    palette.dividerColor,
    palette.accent
  );
  cursorY += dividerGapBottom;

  // 7. Summary body text
  ctx.font = `400 ${bodyFontSize}px ${fonts.body}`;
  ctx.fillStyle = palette.bodyColor;
  for (const line of summaryLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += bodyLineH;
  }

  // 8. Optional unboxed tags row separated by middle dots
  if (payload.tags.length > 0) {
    cursorY += options.format === 'story' ? 24 : 16;
    ctx.font = `600 ${tagFontSize}px ${fonts.body}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(payload.tags.join('  ·  '), centerX, cursorY);
    cursorY += options.format === 'story' ? 40 : 32;
  }

  // 9. Optional source citation line
  if (srcLines.length > 0) {
    cursorY += 12;
    ctx.font = `500 ${srcFontSize}px ${fonts.body}`;
    ctx.fillStyle = palette.mutedColor;
    for (const sLine of srcLines) {
      ctx.fillText(sLine, centerX, cursorY);
      cursorY += srcLineH;
    }
  }

  // 10. Footer brand bar
  ctx.strokeStyle = palette.dividerColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(contentX + 20, footerLineY);
  ctx.lineTo(width - contentX - 20, footerLineY);
  ctx.stroke();

  const footerTextY = footerLineY + (options.format === 'story' ? 24 : 20);
  ctx.direction = payload.dir;
  ctx.textBaseline = 'top';
  ctx.font = `700 ${options.format === 'square' ? 28 : options.format === 'story' ? 34 : 30}px ${fonts.display}`;
  ctx.fillStyle = palette.accent;
  ctx.fillText(payload.brandTitle, centerX, footerTextY);

  ctx.font = `500 ${options.format === 'square' ? 20 : options.format === 'story' ? 23 : 21}px ${fonts.body}`;
  ctx.fillStyle = palette.mutedColor;
  ctx.fillText(
    payload.brandSubtitle,
    centerX,
    footerTextY + (options.format === 'square' ? 34 : options.format === 'story' ? 42 : 38)
  );

  return { width, height, imageLoaded: Boolean(loadedImage) };
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Could not encode summary card image'));
        }
      },
      'image/png',
      1.0
    );
  });
}
