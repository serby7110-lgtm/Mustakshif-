import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  YARUB_HERO_PROMPT_ID,
  YARUB_MIN_INTERVAL_MS,
  YARUB_REF_INSTRUCTION,
  YARUB_WEBP_MAX_SIDE,
  YARUB_WEBP_QUALITY,
  buildServerGenerationText,
  computeYarubImageCheckReport,
  filterYarubPrompts,
  formatPromptForCopy,
  getImageAspectRatio,
  groupYarubPromptsByKind,
  isProphetPrompt,
  isYarubSubjectPrompt,
  normalizePackImagePrompts,
  pickNextMissingUnlockedPrompts,
  resolveChapterPlaceImages,
  resolveEntityFirstReadyImage,
  resolveReferenceRequirement,
  validatePromptSafety,
  type YarubPackLike,
  type YarubStoredImageRecord,
} from '../src/utils/yarubImageRules.ts';

function loadPack(): YarubPackLike {
  const p = path.resolve('public/content/packs/yarub-ibn-qahtan.pack.json');
  return JSON.parse(fs.readFileSync(p, 'utf8')) as YarubPackLike;
}

function makeRecord(
  id: string,
  overrides: Partial<YarubStoredImageRecord> = {}
): YarubStoredImageRecord {
  const approved = overrides.approved ?? true;
  return {
    id,
    kind: 'person',
    dataUrl: `data:image/webp;base64,fake-${id}`,
    mimeType: 'image/webp',
    width: 800,
    height: 1000,
    sizeBytes: 1024,
    hasPeopleFlag: false,
    approved,
    status: overrides.status ?? (approved ? 'approved' : 'generated'),
    source: 'generated',
    createdAt: '2026-12-16T00:00:00.000Z',
    ...overrides,
  };
}

describe('Image Studio rules & safety checks', () => {
  const pack = loadPack();
  const prompts = normalizePackImagePrompts(pack);

  it('uses required throttle (6s) and WebP compression settings (1600px, q0.85)', () => {
    assert.equal(YARUB_MIN_INTERVAL_MS, 6000);
    assert.equal(YARUB_WEBP_MAX_SIDE, 1600);
    assert.equal(YARUB_WEBP_QUALITY, 0.85);
  });

  it('reads all 177 pack prompts cleanly and preserves order/kinds', () => {
    assert.equal(prompts.length, 177);
    const grouped = groupYarubPromptsByKind(prompts);
    assert.deepEqual(
      grouped.map((g) => [g.kind, g.items.length]),
      [
        ['person', 78],
        ['group', 2],
        ['scene', 8],
        ['place', 89],
      ]
    );
  });

  it('normalizes legacy pack imagePrompts formats cleanly too', () => {
    const legacy = normalizePackImagePrompts({
      id: 'ibn-battuta-rihla',
      imagePrompts: [
        {
          target: 'entity:ibn-battuta',
          file: '/images/entities/ibn-battuta.webp',
          title: 'ابن بطوطة',
          prompt: 'Historical portrait.',
        },
        {
          target: 'place:tangier',
          file: '/images/places/tangier.webp',
          title: 'طنجة',
          prompt: 'Coastal city.',
        },
      ],
    });
    assert.equal(legacy.length, 2);
    assert.equal(legacy[0].id, 'ibn-battuta');
    assert.equal(legacy[0].kind, 'person');
    assert.equal(legacy[1].id, 'tangier');
    assert.equal(legacy[1].kind, 'place');
  });

  it('matches all 80 character/group prompts from uploaded markdown verbatim', () => {
    const mdPath = path.resolve('public/assets/aistudio/image-prompts-characters_276e9b57.md');
    const md = fs.readFileSync(mdPath, 'utf8');
    const packMap = new Map(prompts.map((p) => [p.id, p]));
    const regex = /`id:\s*([^`]+)`\s*\n```\s*\n([\s\S]*?)\n```/g;
    let m: RegExpExecArray | null;
    let count = 0;
    while ((m = regex.exec(md)) !== null) {
      count++;
      const id = m[1].trim();
      const text = m[2].trim();
      const entry = packMap.get(id);
      assert.ok(entry, `Prompt ID ${id} missing from pack`);
      assert.equal(entry.prompt.trim(), text, `Prompt mismatch for ${id}`);
    }
    assert.equal(count, 80);
  });

  it('maps aspect ratios accurately by kind', () => {
    assert.equal(getImageAspectRatio('person'), '4:5');
    assert.equal(getImageAspectRatio('group'), '16:9');
    assert.equal(getImageAspectRatio('scene'), '16:9');
    assert.equal(getImageAspectRatio('place'), '16:9');
  });

  it('identifies yarub-*, y*-yarub-*, and non-place scenes mentioning يعرب as Ya\'rub subjects', () => {
    const sceneChildren = prompts.find((p) => p.id === 'y09-scene-children')!;
    const placeGarden = prompts.find((p) => p.id === 'y16-yarub-house-garden')!;
    assert.equal(isYarubSubjectPrompt(sceneChildren, pack.entities), true);
    assert.equal(isYarubSubjectPrompt(placeGarden, pack.entities), false);
    assert.equal(
      isYarubSubjectPrompt({ id: 'y33-yarub-najran', kind: 'scene' }, pack.entities),
      true
    );
  });

  it('enforces yarub-hero approval lock before unlocking other Ya\'rub portraits and scenes', () => {
    const emptyMap = new Map<string, YarubStoredImageRecord>();
    const heroEntry = prompts.find((p) => p.id === YARUB_HERO_PROMPT_ID)!;
    const throneEntry = prompts.find((p) => p.id === 'yarub-throne')!;
    const childEntry = prompts.find((p) => p.id === 'y02-yarub-child')!;
    const sceneEntry = prompts.find((p) => p.id === 'y09-scene-children')!;

    assert.equal(resolveReferenceRequirement(heroEntry, pack.entities, emptyMap).locked, false);
    assert.equal(resolveReferenceRequirement(throneEntry, pack.entities, emptyMap).locked, true);
    assert.equal(resolveReferenceRequirement(childEntry, pack.entities, emptyMap).locked, true);
    assert.equal(resolveReferenceRequirement(sceneEntry, pack.entities, emptyMap).locked, true);

    const unapprovedHeroMap = new Map<string, YarubStoredImageRecord>([
      [YARUB_HERO_PROMPT_ID, makeRecord(YARUB_HERO_PROMPT_ID, { approved: false, status: 'generated' })],
    ]);
    assert.equal(
      resolveReferenceRequirement(throneEntry, pack.entities, unapprovedHeroMap).locked,
      true
    );

    const approvedHeroMap = new Map<string, YarubStoredImageRecord>([
      [YARUB_HERO_PROMPT_ID, makeRecord(YARUB_HERO_PROMPT_ID, { approved: true, status: 'approved' })],
    ]);
    const throneReq = resolveReferenceRequirement(throneEntry, pack.entities, approvedHeroMap);
    assert.equal(throneReq.locked, false);
    assert.equal(throneReq.referenceId, YARUB_HERO_PROMPT_ID);
    assert.equal(throneReq.instruction, YARUB_REF_INSTRUCTION);
  });

  it('enforces first-APPROVED anchor lock for multi-image entities like Qahtan', () => {
    const emptyMap = new Map<string, YarubStoredImageRecord>();
    const q1 = prompts.find((p) => p.id === 'y01-qahtan')!;
    const q2 = prompts.find((p) => p.id === 'y05-qahtan-elder')!;

    assert.equal(resolveReferenceRequirement(q1, pack.entities, emptyMap).locked, false);
    assert.equal(resolveReferenceRequirement(q2, pack.entities, emptyMap).locked, true);

    const withUnapprovedQ1 = new Map<string, YarubStoredImageRecord>([
      ['y01-qahtan', makeRecord('y01-qahtan', { approved: false, status: 'generated' })],
    ]);
    assert.equal(resolveReferenceRequirement(q2, pack.entities, withUnapprovedQ1).locked, true);

    const withApprovedQ1 = new Map<string, YarubStoredImageRecord>([
      ['y01-qahtan', makeRecord('y01-qahtan', { approved: true, status: 'approved' })],
    ]);
    const q2Req = resolveReferenceRequirement(q2, pack.entities, withApprovedQ1);
    assert.equal(q2Req.locked, false);
    assert.equal(q2Req.referenceId, 'y01-qahtan');
  });

  it('blocks prophet entities, faceAllowed:false, and positive text requests while allowing pack negations', () => {
    const fakeProphet = { id: 'prophet-hud', name: { ar: 'هود' }, prophet: true, images: ['p-hud'] };
    assert.equal(isProphetPrompt([fakeProphet], 'p-hud').blocked, true);
    assert.equal(
      validatePromptSafety({ id: 'p-hud', kind: 'person', name: { ar: 'هود' }, prompt: 'Old man.' }, fakeProphet).allowed,
      false
    );

    const noFace = { id: 'shadow-ent', name: { ar: 'شخص' }, faceAllowed: false, images: ['s1'] };
    assert.equal(
      validatePromptSafety({ id: 's1', kind: 'person', name: { ar: 'شخص' }, prompt: 'Portrait.' }, noFace).allowed,
      false
    );

    const map = new Map<string, YarubStoredImageRecord>([['p-hud', makeRecord('p-hud')]]);
    assert.equal(resolveEntityFirstReadyImage(fakeProphet, map), null);
    assert.equal(
      resolveReferenceRequirement({ id: 'p-hud', kind: 'person' }, [fakeProphet], map).locked,
      true
    );

    // Every real pack prompt must pass safety checks (including y40-hud-valley-grave empty landscape & "no text, no letters, no watermark, no logo")
    for (const p of prompts) {
      const safety = validatePromptSafety(p, null);
      assert.equal(safety.allowed, true, `Unexpected safety block on ${p.id}: ${safety.reason}`);
    }

    // Positive text request MUST be blocked
    assert.equal(
      validatePromptSafety(
        {
          id: 'bad-text',
          kind: 'scene',
          name: { ar: 'مشهد' },
          prompt: 'A scroll with Arabic text and calligraphy headline, no watermark.',
        },
        null
      ).code,
      'TEXT_IN_IMAGE'
    );
  });

  it('only exposes APPROVED images in reader entity/chapter resolvers', () => {
    const ent = { id: 'qahtan', images: ['y01-qahtan'] };
    const draftMap = new Map<string, YarubStoredImageRecord>([
      ['y01-qahtan', makeRecord('y01-qahtan', { approved: false, status: 'generated' })],
      ['y01-euphrates', makeRecord('y01-euphrates', { kind: 'place', approved: false, status: 'generated' })],
    ]);
    assert.equal(resolveEntityFirstReadyImage(ent, draftMap), null);
    assert.equal(resolveChapterPlaceImages(['y01-euphrates'], draftMap).length, 0);

    const approvedMap = new Map<string, YarubStoredImageRecord>([
      ['y01-qahtan', makeRecord('y01-qahtan', { approved: true, status: 'approved' })],
      ['y01-euphrates', makeRecord('y01-euphrates', { kind: 'place', approved: true, status: 'approved' })],
    ]);
    assert.equal(resolveEntityFirstReadyImage(ent, approvedMap)?.id, 'y01-qahtan');
    assert.equal(resolveChapterPlaceImages(['y01-euphrates'], approvedMap).length, 1);
  });

  it('never alters verbatim prompts when no reference is passed', () => {
    const raw = 'Exact prompt text.';
    assert.equal(buildServerGenerationText(raw, null), raw);
    assert.equal(
      buildServerGenerationText(raw, YARUB_REF_INSTRUCTION),
      `${YARUB_REF_INSTRUCTION}\n\n${raw}`
    );
  });

  it('filters, picks unlocked batch prioritizing yarub-hero, and computes expanded /debug check report', () => {
    const emptyMap = new Map<string, YarubStoredImageRecord>();
    const firstBatch = pickNextMissingUnlockedPrompts(prompts, pack.entities, emptyMap, 5);
    assert.equal(firstBatch[0].id, YARUB_HERO_PROMPT_ID);
    assert.equal(firstBatch.length, 5);

    const stored = new Map<string, YarubStoredImageRecord>([
      [YARUB_HERO_PROMPT_ID, makeRecord(YARUB_HERO_PROMPT_ID, { approved: false, status: 'generated', sizeBytes: 2048 })],
      ['y01-euphrates', makeRecord('y01-euphrates', { kind: 'place', approved: true, status: 'approved', hasPeopleFlag: true, peopleNote: 'figure', sizeBytes: 4096 })],
      ['y01-qahtan', makeRecord('y01-qahtan', { approved: false, status: 'rejected', sizeBytes: 1024 })],
      ['stray-orphan-id', makeRecord('stray-orphan-id', { sizeBytes: 512 })],
    ]);

    // Missing filter includes truly missing (174) + rejected (1)
    assert.equal(filterYarubPrompts(prompts, stored, 'missing').length, 175);
    assert.equal(resolveChapterPlaceImages(['y01-euphrates'], stored).length, 1);

    const report = computeYarubImageCheckReport(pack, stored);
    assert.equal(report.totalPrompts, 177);
    assert.equal(report.approvedCount, 1);
    assert.equal(report.generatedCount, 1);
    assert.equal(report.rejectedCount, 1);
    assert.equal(report.missingCount, 174);
    assert.equal(report.readyCount, 3);
    assert.equal(report.missingIds.length, 174);
    assert.deepEqual(report.orphanImageIds, ['stray-orphan-id']);
    assert.equal(report.placesWithPeople.length, 1);
    assert.equal(report.prophetViolations.length, 0);
    assert.equal(report.duplicateLinks.length, 0);
    assert.equal(report.wrongEntityLinks.length, 0);
    assert.equal(report.unapprovedHero, true);
    assert.equal(report.totalSizeBytes, 7680);
    assert.ok(report.entitiesWithoutImage.length > 0);
  });

  it('formats character name and prompt as "اسم الشخصية_ البرومبت الخاص بها"', () => {
    assert.equal(
      formatPromptForCopy('قحطان', 'Portrait of Qahtan, bronze-age Arabia.'),
      'قحطان_ Portrait of Qahtan, bronze-age Arabia.'
    );
    assert.equal(
      formatPromptForCopy('  قحطان شيخا  ', '  Portrait of elderly Qahtan.  '),
      'قحطان شيخا_ Portrait of elderly Qahtan.'
    );
  });
});

