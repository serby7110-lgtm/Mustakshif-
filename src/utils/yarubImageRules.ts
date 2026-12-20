/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure rules, validation, reference-locking, safety enforcement, linking,
 * and /debug "Image Studio check" logic for pack image generation & review.
 * Safe to import from Node server, browser client, and unit tests.
 */

export const YARUB_STORY_ID = 'yarub-ibn-qahtan' as const;
export const YARUB_HERO_PROMPT_ID = 'yarub-hero' as const;
export const YARUB_IMAGE_MODEL = 'gemini-3.1-flash-lite-image' as const;
export const YARUB_PLACE_CHECK_MODEL = 'gemini-4-hydrogen' as const;
export const YARUB_MIN_INTERVAL_MS = 6000;
export const YARUB_WEBP_MAX_SIDE = 1600;
export const YARUB_WEBP_QUALITY = 0.85;

export const IMAGE_STUDIO_MODEL_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'gemini-3.1-flash-lite-image', label: 'gemini-3.1-flash-lite-image (Default)' },
  { id: 'gemini-nano-banana-3', label: 'gemini-nano-banana-3 (High Quality)' },
  { id: 'gemini-3-pro-image', label: 'gemini-3-pro-image (Pro)' },
] as const;

export const YARUB_REF_INSTRUCTION =
  'Keep the exact same face, beard, circlet and robe as the reference image.' as const;
export const ENTITY_REF_INSTRUCTION =
  'Keep the exact same face, features and likeness as the reference image.' as const;

export type YarubImageKind = 'person' | 'group' | 'scene' | 'place';
export type YarubImageFilter = 'all' | 'missing' | 'person' | 'place' | 'group' | 'scene';
export type ImageStudioStatus = 'pending' | 'generated' | 'approved' | 'rejected';

export const YARUB_KIND_ORDER: readonly YarubImageKind[] = [
  'person',
  'group',
  'scene',
  'place',
] as const;

export interface YarubImagePromptEntry {
  id: string;
  chapter: number | string;
  name: { ar: string; en?: string };
  kind: YarubImageKind;
  prompt: string;
}

export interface YarubEntityLike {
  id: string;
  name?: { ar?: string; en?: string };
  type?: string;
  fictional?: boolean;
  prophet?: boolean;
  faceAllowed?: boolean;
  heroPortrait?: string;
  images?: string[];
}

export interface YarubChapterLike {
  id: string;
  order?: number;
  title?: { ar?: string; en?: string };
  placeImageIds?: string[];
}

export interface YarubPackLike {
  id: string;
  title?: { ar?: string; en?: string } | string;
  entities?: YarubEntityLike[];
  chapters?: YarubChapterLike[];
  imagePrompts?: Array<{
    id?: string;
    chapter?: number | string;
    name?: { ar?: string; en?: string };
    kind?: string;
    prompt: string;
    // Legacy pack schema fields (e.g. ibn-battuta-rihla, kulayb-wail, tubba-al-yamani)
    target?: string;
    file?: string;
    title?: string;
  }>;
}

export interface YarubStoredImageRecord {
  id: string;
  kind: YarubImageKind;
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  hasPeopleFlag: boolean;
  peopleNote?: string;
  approved: boolean;
  status?: ImageStudioStatus;
  packId?: string;
  seed?: number;
  promptOverride?: string;
  model?: string;
  refUsedId?: string | null;
  source: 'generated' | 'uploaded';
  createdAt: string;
}

export interface YarubReferenceRequirement {
  locked: boolean;
  referenceId: string | null;
  instruction: string | null;
  reason: string | null;
  entityId: string | null;
  isYarubAnchor: boolean;
  isEntityAnchor: boolean;
}

export interface PromptSafetyResult {
  allowed: boolean;
  code: 'OK' | 'PROPHET_ENTITY' | 'PROPHET_PROMPT' | 'FACE_NOT_ALLOWED' | 'TEXT_IN_IMAGE';
  reason: string | null;
}

export interface YarubImageCheckReport {
  totalPrompts: number;
  readyCount: number;
  generatedCount: number;
  approvedCount: number;
  rejectedCount: number;
  missingCount: number;
  missingIds: string[];
  orphanImageIds: string[];
  entitiesWithoutImage: Array<{ id: string; name: string }>;
  wrongEntityLinks: Array<{ promptId: string; issue: string; entityIds: string[] }>;
  prophetViolations: Array<{ promptId: string; entityId: string; name: string }>;
  placesWithPeople: Array<{ promptId: string; name: string; note?: string }>;
  duplicateLinks: Array<{ promptId: string; entityIds: string[] }>;
  unapprovedHero: boolean;
  totalSizeBytes: number;
}

/**
 * Resolves the lifecycle status of a stored image record backward-compatibly.
 */
export function resolveRecordStatus(
  record?: Partial<YarubStoredImageRecord> | null
): ImageStudioStatus {
  if (!record || !record.dataUrl) return 'pending';
  if (
    record.status === 'pending' ||
    record.status === 'generated' ||
    record.status === 'approved' ||
    record.status === 'rejected'
  ) {
    return record.status;
  }
  return record.approved ? 'approved' : 'generated';
}

export function isRecordApproved(record?: Partial<YarubStoredImageRecord> | null): boolean {
  return resolveRecordStatus(record) === 'approved';
}

export function normalizeYarubKind(kind?: string): YarubImageKind {
  switch ((kind || '').trim().toLowerCase()) {
    case 'person':
      return 'person';
    case 'group':
      return 'group';
    case 'scene':
      return 'scene';
    case 'place':
    default:
      return 'place';
  }
}

function inferKindFromLegacyItem(item: { target?: string; file?: string; title?: string }): YarubImageKind {
  const file = (item.file || '').toLowerCase();
  const target = (item.target || '').toLowerCase();
  if (file.includes('/entities/') || target.startsWith('entity:')) return 'person';
  if (file.includes('/scenes/') || target.startsWith('scene:')) return 'scene';
  if (target.startsWith('group:')) return 'group';
  return 'place';
}

function deriveLegacyPromptId(item: { file?: string; target?: string }, index: number): string {
  const rawFile = (item.file || '').trim();
  if (rawFile) {
    const stem = rawFile.split('/').pop()?.replace(/\.(webp|png|jpe?g)$/i, '') || '';
    if (stem) return stem.replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  }
  const rawTarget = (item.target || '').trim();
  if (rawTarget) {
    return rawTarget.replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  }
  return `prompt-${index + 1}`;
}

export function normalizePackImagePrompts(pack: YarubPackLike): YarubImagePromptEntry[] {
  const out: YarubImagePromptEntry[] = [];
  const list = pack.imagePrompts || [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const id = (item.id || '').trim() || deriveLegacyPromptId(item, i);
    if (!id) continue;
    const labelAr = item.name?.ar || item.title || id;
    const kind = item.kind ? normalizeYarubKind(item.kind) : inferKindFromLegacyItem(item);
    out.push({
      id,
      chapter: item.chapter ?? 0,
      name: {
        ar: labelAr,
        en: item.name?.en,
      },
      kind,
      prompt: item.prompt,
    });
  }
  return out;
}

/**
 * Required aspect ratios:
 * - person -> 4:5
 * - group, scene, place -> 16:9
 */
export function getImageAspectRatio(kind: YarubImageKind): '4:5' | '16:9' {
  return kind === 'person' ? '4:5' : '16:9';
}

export function findEntityForPromptId(
  entities: YarubEntityLike[] | undefined,
  promptId: string
): YarubEntityLike | null {
  const clean = (promptId || '').trim();
  if (!clean || !Array.isArray(entities)) return null;
  for (const ent of entities) {
    if (ent.heroPortrait === clean) return ent;
    if (Array.isArray(ent.images) && ent.images.includes(clean)) return ent;
  }
  return null;
}

export function findChaptersForPromptId(
  chapters: YarubChapterLike[] | undefined,
  promptId: string
): YarubChapterLike[] {
  const clean = (promptId || '').trim();
  if (!clean || !Array.isArray(chapters)) return [];
  return chapters.filter(
    (ch) => Array.isArray(ch.placeImageIds) && ch.placeImageIds.includes(clean)
  );
}

export function isProphetPrompt(
  entities: YarubEntityLike[] | undefined,
  promptId: string
): { blocked: boolean; entity: YarubEntityLike | null } {
  const ent = findEntityForPromptId(entities, promptId);
  if (ent && ent.prophet === true) {
    return { blocked: true, entity: ent };
  }
  return { blocked: false, entity: ent };
}

const PROPHET_NAME_OR_TITLE_RE =
  /\b(prophet|messenger of god|hud|salih|ibrahim|abraham|ismail|ishmael|muhammad|mohammed|noah|nuh|musa|moses|isa|jesus|adam|sulayman|solomon|dawud|david|yusuf|joseph)\b|نبي|رسول|النبي|هود|صالح|إبراهيم|إسماعيل|محمد|نوح|موسى|عيسى|آدم|سليمان|داود|يوسف/i;

const NEGATED_TEXT_PHRASE_RE =
  /\b(?:no|without|free\s+of|zero|avoid)\s+(?:any\s+|visible\s+|embedded\s+|printed\s+|written\s+|added\s+)?(?:text|letters?|writing|words?|captions?|headlines?|typography|calligraphy|inscriptions?|watermarks?|logos?|signatures?|labels?|banners?|subtitles?)(?:\s*,\s*(?:no\s+)?(?:text|letters?|writing|words?|captions?|headlines?|typography|calligraphy|inscriptions?|watermarks?|logos?|signatures?|labels?|banners?|subtitles?))*/gi;

const POSITIVE_TEXT_REQUEST_RE =
  /\b(arabic\s+text|english\s+text|written\s+words?|with\s+text|with\s+letters?|lettering|calligraphy|inscription|inscribed\s+with|write\s+the\s+word|add\s+text|include\s+text|headline|caption|subtitle|logo|watermark|signature)\b|كتابة|خط\s+عربي|حروف|نقش\s+كتابي|شعار|علامة\s+مائية/i;

/**
 * Strips negated text clauses (such as "no text, no letters, no watermark, no logo")
 * so safe pack prompts pass while any positive request asking for writing/letters is caught.
 */
export function stripNegatedTextClauses(prompt: string): string {
  return (prompt || '').replace(NEGATED_TEXT_PHRASE_RE, ' ');
}

/**
 * Enforces content safety rules before sending any prompt to Gemini:
 * 1. Block any entity with `prophet: true`.
 * 2. Block any prompt depicting a prophet as a person/face (allows empty landscape places such as a valley tomb with "no people").
 * 3. Block any entity with `faceAllowed: false` (neutral placeholder only).
 * 4. Block positive requests asking for writing, letters, calligraphy, logos, or watermarks.
 */
export function validatePromptSafety(
  entry: Pick<YarubImagePromptEntry, 'id' | 'kind' | 'name' | 'prompt'>,
  entity?: YarubEntityLike | null
): PromptSafetyResult {
  if (entity?.prophet === true) {
    return {
      allowed: false,
      code: 'PROPHET_ENTITY',
      reason: `ممنوع توليد صورة لنبي (${entity.name?.ar || entity.id}).`,
    };
  }

  if (entity?.faceAllowed === false) {
    return {
      allowed: false,
      code: 'FACE_NOT_ALLOWED',
      reason: `يُعرض رمز محايد فقط لهذه الشخصية (faceAllowed: false).`,
    };
  }

  const combined = `${entry.name?.ar || ''} ${entry.name?.en || ''} ${entry.prompt || ''}`;
  if (PROPHET_NAME_OR_TITLE_RE.test(combined)) {
    const isEmptyPlace =
      entry.kind === 'place' && /\bno\s+people\b|\bempty\b|\buninhabited\b/i.test(entry.prompt || '');
    const depictsPerson =
      entry.kind === 'person' ||
      /\b(portrait\s+of|face\s+of|figure\s+of|standing\s+prophet|seated\s+prophet|depicting\s+(?:the\s+)?prophet)\b/i.test(
        entry.prompt || ''
      );
    if (!isEmptyPlace || depictsPerson) {
      return {
        allowed: false,
        code: 'PROPHET_PROMPT',
        reason: 'تم حظر الطلب لأنه يشير إلى تصوير نبي.',
      };
    }
  }

  const positivePrompt = stripNegatedTextClauses(entry.prompt || '');
  if (POSITIVE_TEXT_REQUEST_RE.test(positivePrompt)) {
    return {
      allowed: false,
      code: 'TEXT_IN_IMAGE',
      reason: 'تم حظر الطلب لأنه يتضمن نصاً أو حروفاً أو شعاراً داخل الصورة.',
    };
  }

  return { allowed: true, code: 'OK', reason: null };
}

/**
 * Matches Ya'rub character & scene prompts that must share the approved `yarub-hero` face reference.
 * Covers `yarub-*`, `y*-yarub-*`, entity `yarub`, and non-place scenes mentioning `يعرب`.
 */
export function isYarubSubjectPrompt(
  entry: Pick<YarubImagePromptEntry, 'id' | 'kind'> & { name?: { ar?: string; en?: string } },
  entities?: YarubEntityLike[]
): boolean {
  if (entry.kind === 'place') return false;
  if (entry.id.startsWith('yarub')) return true;
  if (/^y\d+-yarub-/i.test(entry.id)) return true;
  const linked = findEntityForPromptId(entities, entry.id);
  if (linked?.id === 'yarub') return true;
  if (entry.kind === 'scene' && /يعرب/.test(entry.name?.ar || '')) return true;
  return false;
}

/**
 * Computes face-consistency reference & approval lock state for a prompt:
 * 1. Prophet entities and `faceAllowed: false` entities are permanently blocked.
 * 2. `yarub-hero` is always unlocked (master anchor for all Ya'rub portraits and scenes).
 * 3. Every other Ya'rub image (`yarub-*`, `y*-yarub-*`, scenes mentioning `يعرب`, entity `yarub`)
 *    stays LOCKED until `yarub-hero` is **approved**.
 * 4. Every other multi-image entity (`qahtan`, `jurhum`, `raya`, etc.) locks its secondary variants
 *    until its FIRST image is **approved** (not merely generated!).
 */
export function resolveReferenceRequirement(
  entry: Pick<YarubImagePromptEntry, 'id' | 'kind'> & { name?: { ar?: string; en?: string } },
  entities: YarubEntityLike[] | undefined,
  storedMap: ReadonlyMap<string, YarubStoredImageRecord>
): YarubReferenceRequirement {
  const linkedEntity = findEntityForPromptId(entities, entry.id);

  if (linkedEntity?.prophet === true) {
    return {
      locked: true,
      referenceId: null,
      instruction: null,
      reason: 'ممنوع توليد صورة لنبي (prophet: true).',
      entityId: linkedEntity.id,
      isYarubAnchor: false,
      isEntityAnchor: false,
    };
  }

  if (linkedEntity?.faceAllowed === false) {
    return {
      locked: true,
      referenceId: null,
      instruction: null,
      reason: 'يُعرض رمز محايد فقط لهذه الشخصية (faceAllowed: false).',
      entityId: linkedEntity.id,
      isYarubAnchor: false,
      isEntityAnchor: false,
    };
  }

  // Case A: yarub-hero itself is the master anchor
  if (entry.id === YARUB_HERO_PROMPT_ID) {
    return {
      locked: false,
      referenceId: null,
      instruction: null,
      reason: null,
      entityId: linkedEntity?.id ?? 'yarub',
      isYarubAnchor: true,
      isEntityAnchor: true,
    };
  }

  // Case B: Any non-place Ya'rub prompt must wait for APPROVED yarub-hero
  if (isYarubSubjectPrompt(entry, entities)) {
    const heroRec = storedMap.get(YARUB_HERO_PROMPT_ID);
    if (!heroRec || !heroRec.dataUrl) {
      return {
        locked: true,
        referenceId: YARUB_HERO_PROMPT_ID,
        instruction: YARUB_REF_INSTRUCTION,
        reason: 'ولّد صورة yarub-hero أولاً ثم اعتمدها لفتح باقي صور يعرب.',
        entityId: linkedEntity?.id ?? 'yarub',
        isYarubAnchor: false,
        isEntityAnchor: false,
      };
    }
    if (!isRecordApproved(heroRec)) {
      return {
        locked: true,
        referenceId: YARUB_HERO_PROMPT_ID,
        instruction: YARUB_REF_INSTRUCTION,
        reason: 'اعتمد صورة yarub-hero أولاً لضمان ثبات الوجه قبل فتح هذه الصورة.',
        entityId: linkedEntity?.id ?? 'yarub',
        isYarubAnchor: false,
        isEntityAnchor: false,
      };
    }
    return {
      locked: false,
      referenceId: YARUB_HERO_PROMPT_ID,
      instruction: YARUB_REF_INSTRUCTION,
      reason: null,
      entityId: linkedEntity?.id ?? 'yarub',
      isYarubAnchor: false,
      isEntityAnchor: false,
    };
  }

  // Case C: Other multi-image entities require their first APPROVED image as reference
  if (linkedEntity && Array.isArray(linkedEntity.images) && linkedEntity.images.length > 1) {
    const approvedIds = linkedEntity.images.filter((imgId) => isRecordApproved(storedMap.get(imgId)));
    const anchorId = approvedIds[0] ?? linkedEntity.images[0];

    if (approvedIds.length === 0) {
      if (entry.id === anchorId) {
        return {
          locked: false,
          referenceId: null,
          instruction: null,
          reason: null,
          entityId: linkedEntity.id,
          isYarubAnchor: false,
          isEntityAnchor: true,
        };
      }
      const anchorExists = storedMap.has(anchorId);
      return {
        locked: true,
        referenceId: anchorId,
        instruction: ENTITY_REF_INSTRUCTION,
        reason: anchorExists
          ? `اعتمد الصورة المرجعية الأولى (${anchorId}) أولاً لفتح باقي صور الشخصية.`
          : `ولّد واعتمد الصورة المرجعية الأولى (${anchorId}) أولاً لثبات ملامح الشخصية.`,
        entityId: linkedEntity.id,
        isYarubAnchor: false,
        isEntityAnchor: false,
      };
    }

    if (entry.id === anchorId) {
      return {
        locked: false,
        referenceId: null,
        instruction: null,
        reason: null,
        entityId: linkedEntity.id,
        isYarubAnchor: false,
        isEntityAnchor: true,
      };
    }

    return {
      locked: false,
      referenceId: anchorId,
      instruction: ENTITY_REF_INSTRUCTION,
      reason: null,
      entityId: linkedEntity.id,
      isYarubAnchor: false,
      isEntityAnchor: false,
    };
  }

  // Case D: Standalone single-image person, group, scene, or place
  return {
    locked: false,
    referenceId: null,
    instruction: null,
    reason: null,
    entityId: linkedEntity?.id ?? null,
    isYarubAnchor: false,
    isEntityAnchor: false,
  };
}

/**
 * Builds the exact text sent alongside the optional reference image.
 * Never edits/retypes `rawPrompt`.
 */
export function buildServerGenerationText(
  rawPrompt: string,
  referenceInstruction?: string | null
): string {
  const cleanRef = (referenceInstruction || '').trim();
  if (!cleanRef) return rawPrompt;
  return `${cleanRef}\n\n${rawPrompt}`;
}

export function filterYarubPrompts(
  prompts: YarubImagePromptEntry[],
  storedMap: ReadonlyMap<string, YarubStoredImageRecord>,
  filter: YarubImageFilter
): YarubImagePromptEntry[] {
  switch (filter) {
    case 'missing':
      return prompts.filter((p) => {
        const rec = storedMap.get(p.id);
        return !rec || resolveRecordStatus(rec) === 'rejected';
      });
    case 'person':
      return prompts.filter((p) => p.kind === 'person');
    case 'place':
      return prompts.filter((p) => p.kind === 'place');
    case 'group':
      return prompts.filter((p) => p.kind === 'group');
    case 'scene':
      return prompts.filter((p) => p.kind === 'scene');
    case 'all':
    default:
      return prompts;
  }
}

export function groupYarubPromptsByKind(
  prompts: YarubImagePromptEntry[]
): Array<{ kind: YarubImageKind; items: YarubImagePromptEntry[] }> {
  const buckets = new Map<YarubImageKind, YarubImagePromptEntry[]>();
  for (const kind of YARUB_KIND_ORDER) {
    buckets.set(kind, []);
  }
  for (const item of prompts) {
    buckets.get(item.kind)?.push(item);
  }
  return YARUB_KIND_ORDER.map((kind) => ({
    kind,
    items: buckets.get(kind) || [],
  })).filter((g) => g.items.length > 0);
}

/**
 * Returns the first **approved** stored image for an entity (`heroPortrait` / `entity.images[0]` priority).
 * Never returns unapproved drafts, rejected images, prophet images, or `faceAllowed === false`.
 */
export function resolveEntityFirstApprovedImage(
  entity: YarubEntityLike | null | undefined,
  storedMap: ReadonlyMap<string, YarubStoredImageRecord>
): YarubStoredImageRecord | null {
  if (!entity) return null;
  if (entity.prophet === true || entity.faceAllowed === false) return null;
  const candidates: string[] = [];
  if (entity.heroPortrait) candidates.push(entity.heroPortrait);
  if (Array.isArray(entity.images)) {
    for (const imgId of entity.images) {
      if (imgId && !candidates.includes(imgId)) candidates.push(imgId);
    }
  }
  for (const imgId of candidates) {
    const rec = storedMap.get(imgId);
    if (rec?.dataUrl && isRecordApproved(rec)) return rec;
  }
  return null;
}

/**
 * Kept as a named export for existing callers; strictly returns **approved** images only.
 */
export const resolveEntityFirstReadyImage = resolveEntityFirstApprovedImage;

export function resolveChapterPlaceImages(
  placeImageIds: string[] | undefined,
  storedMap: ReadonlyMap<string, YarubStoredImageRecord>
): YarubStoredImageRecord[] {
  if (!Array.isArray(placeImageIds) || placeImageIds.length === 0) return [];
  const out: YarubStoredImageRecord[] = [];
  for (const id of placeImageIds) {
    const rec = storedMap.get(id);
    if (rec?.dataUrl && rec.kind === 'place' && isRecordApproved(rec)) {
      out.push(rec);
    }
  }
  return out;
}

/**
 * Picks up to `count` missing unlocked prompts eligible for sequential generation,
 * prioritizing `yarub-hero` first and skipping prophet / face-disallowed / unsafe prompts.
 */
export function pickNextMissingUnlockedPrompts(
  prompts: YarubImagePromptEntry[],
  entities: YarubEntityLike[] | undefined,
  storedMap: ReadonlyMap<string, YarubStoredImageRecord>,
  count = 5,
  promptOverrides?: Readonly<Record<string, string>>
): YarubImagePromptEntry[] {
  const ordered = prompts.slice().sort((a, b) => {
    if (a.id === YARUB_HERO_PROMPT_ID) return -1;
    if (b.id === YARUB_HERO_PROMPT_ID) return 1;
    return 0;
  });

  const picked: YarubImagePromptEntry[] = [];
  for (const entry of ordered) {
    if (picked.length >= count) break;
    const existing = storedMap.get(entry.id);
    if (existing && resolveRecordStatus(existing) !== 'rejected') continue;
    const req = resolveReferenceRequirement(entry, entities, storedMap);
    if (req.locked) continue;
    const entity = findEntityForPromptId(entities, entry.id);
    const effectivePrompt = promptOverrides?.[entry.id] ?? entry.prompt;
    const safety = validatePromptSafety({ ...entry, prompt: effectivePrompt }, entity);
    if (!safety.allowed) continue;
    picked.push(entry);
  }
  return picked;
}

/**
 * Computes the /debug "Image Studio check" report:
 * total prompts, generated, approved, rejected, missing, entities without any approved image,
 * images linked to the wrong entity (duplicates or missing prompt refs), orphans,
 * prophets with images (must be 0), places flagged with people, hero approval state, and total size.
 */
export function computeYarubImageCheckReport(
  pack: YarubPackLike,
  storedMap: ReadonlyMap<string, YarubStoredImageRecord>
): YarubImageCheckReport {
  const prompts = normalizePackImagePrompts(pack);
  const promptMap = new Map(prompts.map((p) => [p.id, p]));
  const entities = pack.entities || [];

  const missingIds: string[] = [];
  let generatedCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;

  for (const p of prompts) {
    const rec = storedMap.get(p.id);
    if (!rec) {
      missingIds.push(p.id);
      continue;
    }
    const status = resolveRecordStatus(rec);
    if (status === 'approved') approvedCount++;
    else if (status === 'rejected') rejectedCount++;
    else if (status === 'generated') generatedCount++;
    else missingIds.push(p.id);
  }

  const orphanImageIds: string[] = [];
  const prophetViolations: Array<{ promptId: string; entityId: string; name: string }> = [];
  const placesWithPeople: Array<{ promptId: string; name: string; note?: string }> = [];
  let totalSizeBytes = 0;

  for (const [id, rec] of storedMap.entries()) {
    totalSizeBytes += rec.sizeBytes || 0;
    const p = promptMap.get(id);
    if (!p) {
      orphanImageIds.push(id);
    }
    const check = isProphetPrompt(entities, id);
    if (check.blocked && check.entity) {
      prophetViolations.push({
        promptId: id,
        entityId: check.entity.id,
        name: check.entity.name?.ar || check.entity.id,
      });
    }
    if ((p?.kind === 'place' || rec.kind === 'place') && rec.hasPeopleFlag) {
      placesWithPeople.push({
        promptId: id,
        name: p?.name?.ar || id,
        note: rec.peopleNote,
      });
    }
  }

  // Verify no image ID is ever reused across two entities, and entity links exist in prompts
  const linkMap = new Map<string, string[]>();
  const wrongEntityLinks: Array<{ promptId: string; issue: string; entityIds: string[] }> = [];
  const entitiesWithoutImage: Array<{ id: string; name: string }> = [];

  for (const ent of entities) {
    const ids = new Set<string>(ent.images || []);
    if (ent.heroPortrait) ids.add(ent.heroPortrait);

    for (const imgId of ids) {
      const list = linkMap.get(imgId) || [];
      list.push(ent.id);
      linkMap.set(imgId, list);
      if (prompts.length > 0 && !promptMap.has(imgId)) {
        wrongEntityLinks.push({
          promptId: imgId,
          issue: 'missing_prompt_id',
          entityIds: [ent.id],
        });
      }
    }

    if (ent.prophet !== true && ent.faceAllowed !== false) {
      const hasApproved = Array.from(ids).some((imgId) => isRecordApproved(storedMap.get(imgId)));
      if (!hasApproved) {
        entitiesWithoutImage.push({
          id: ent.id,
          name: ent.name?.ar || ent.name?.en || ent.id,
        });
      }
    }
  }

  const duplicateLinks: Array<{ promptId: string; entityIds: string[] }> = [];
  for (const [promptId, entityIds] of linkMap.entries()) {
    if (entityIds.length > 1) {
      duplicateLinks.push({ promptId, entityIds });
      wrongEntityLinks.push({
        promptId,
        issue: 'duplicate_across_entities',
        entityIds,
      });
    }
  }

  const heroRec = storedMap.get(YARUB_HERO_PROMPT_ID);
  const unapprovedHero = Boolean(heroRec && !isRecordApproved(heroRec));

  return {
    totalPrompts: prompts.length,
    readyCount: approvedCount + generatedCount + rejectedCount,
    generatedCount,
    approvedCount,
    rejectedCount,
    missingCount: missingIds.length,
    missingIds,
    orphanImageIds,
    entitiesWithoutImage,
    wrongEntityLinks,
    prophetViolations,
    placesWithPeople,
    duplicateLinks,
    unapprovedHero,
    totalSizeBytes,
  };
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * Formats a character/subject name and its prompt as:
 * "اسم الشخصية_ البرومبت الخاص بها"
 */
export function formatPromptForCopy(name: string, prompt: string): string {
  const cleanName = (name || '').trim();
  const cleanPrompt = (prompt || '').trim();
  if (!cleanName) return cleanPrompt;
  if (!cleanPrompt) return cleanName;
  return `${cleanName}_ ${cleanPrompt}`;
}

